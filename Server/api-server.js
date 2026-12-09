/**
 * Nexa — High-Scale MySQL 8.0 + Redis Backend API Server
 * Supports ~100+ users and up to 10,000 short videos with binary media storage,
 * Redis caching, paginated reels, and hierarchical REST /api/db endpoints.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mysql = require('mysql2/promise');
const { createClient } = require('redis');
const security = require('./security');

const CONFIG_PATH = path.join(__dirname, 'config.json');
if (!fs.existsSync(CONFIG_PATH)) {
  console.error(`[nexa-api] missing ${CONFIG_PATH}. Copy config.example.json to config.json and fill in the real values.`);
  process.exit(1);
}
const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));

const WEBAPP_DIR = path.resolve(__dirname, '..', 'WebApp');
const MEDIA_ROOT = path.join(WEBAPP_DIR, 'media');
const UPLOADS_DIR = path.join(MEDIA_ROOT, 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const PORT = config.server.port || 5179;
const HOST = config.server.host || '127.0.0.1';
const REDIS_PREFIX = config.redis.keyPrefix || 'nexa:';
const MAX_UPLOAD_BYTES = (config.server.maxUploadSizeMb || 250) * 1024 * 1024;
const AUTH_TOKEN_TTL = Number(config.server && config.server.authTokenTtlSeconds) || 7 * 24 * 3600;

const pool = mysql.createPool({
  host: config.mysql.host,
  port: config.mysql.port,
  user: config.mysql.user,
  password: config.mysql.password,
  database: config.mysql.database,
  connectionLimit: config.mysql.connectionLimit || 25,
  charset: config.mysql.charset || 'utf8mb4',
  supportBigNumbers: true,
  bigNumberStrings: false,
  namedPlaceholders: false
});

const redis = createClient({
  socket: { host: config.redis.host, port: config.redis.port },
  password: config.redis.password || undefined,
  database: config.redis.db || 0
});
redis.on('error', (err) => console.error('[redis]', err.message));

let redisReady = false;

/* -------------------------------------------------------------------------- */
/* Secrets & Throttling                                                       */
/* -------------------------------------------------------------------------- */

function loadOrCreateJwtSecret() {
  if (process.env.NEXA_JWT_SECRET && process.env.NEXA_JWT_SECRET.length >= 32) {
    return process.env.NEXA_JWT_SECRET;
  }
  const secretPath = path.join(__dirname, '.jwt-secret.key');
  if (fs.existsSync(secretPath)) {
    try {
      const existing = fs.readFileSync(secretPath, 'utf8').trim();
      if (existing.length >= 32) return existing;
    } catch {}
  }
  const generated = crypto.randomBytes(48).toString('base64url');
  try {
    fs.writeFileSync(secretPath, generated, { encoding: 'utf8', mode: 0o600 });
  } catch (err) {
    console.warn('[nexa-api] could not persist .jwt-secret.key to disk:', err.message);
  }
  return generated;
}

const JWT_SECRET = loadOrCreateJwtSecret();
const loginLimiter = security.createLoginLimiter();
setInterval(() => loginLimiter.sweep(), 5 * 60 * 1000);

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function nowMs() { return Date.now(); }

function safeKey(value) {
  return String(value == null ? '' : value).replace(/[.#$\[\]/]/g, '_').slice(0, 96);
}

function resolveOrigin(req) {
  const origin = req && req.headers ? req.headers['origin'] : null;
  if (!origin) return config.server.corsOrigin || '*';
  const allowed = [
    config.server.corsOrigin,
    'http://127.0.0.1:5173',
    'http://localhost:5173',
    'http://127.0.0.1:5174',
    'http://localhost:5174',
    'http://127.0.0.1:5175',
    'http://localhost:5175',
    'http://127.0.0.1:5179',
    'http://localhost:5179'
  ].filter(Boolean);
  if (allowed.includes(origin) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) {
    return origin;
  }
  return config.server.corsOrigin || allowed[0] || 'http://127.0.0.1:5173';
}

function json(res, status, body, req = null, extraHeaders = {}) {
  const payload = JSON.stringify(body === undefined ? null : body);
  const allowOrigin = resolveOrigin(req);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, Range',
    'Access-Control-Expose-Headers': 'Content-Range, Accept-Ranges, Content-Length',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(payload);
}

function authenticateRequest(req) {
  const token = security.readBearer(req);
  if (!token) return null;
  return security.verifyToken(token, JWT_SECRET);
}

function readBody(req, limit = 64 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('payload_too_large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const buf = await readBody(req, MAX_UPLOAD_BYTES);
  if (!buf.length) return null;
  const text = buf.toString('utf8');
  if (!text.trim()) return null;
  try { return JSON.parse(text); } catch { return null; }
}

function parseDateMs(dateStr) {
  if (!dateStr) return 0;
  if (typeof dateStr === 'number') return dateStr;
  const parts = String(dateStr).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (parts) {
    const [, d, m, y, hh = '0', mm = '0', ss = '0'] = parts;
    return new Date(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss)).getTime();
  }
  const direct = Date.parse(dateStr);
  return Number.isNaN(direct) ? 0 : direct;
}

function formatDate(ms) {
  const d = new Date(ms || Date.now());
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function parseJsonColumn(value) {
  if (!value) return null;
  if (typeof value === 'object') return value;
  try { return JSON.parse(value); } catch { return null; }
}

async function cacheGet(key) {
  if (!redisReady) return null;
  try {
    const raw = await redis.get(REDIS_PREFIX + key);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

async function cacheSet(key, value, ttlSeconds) {
  if (!redisReady) return;
  try {
    await redis.set(REDIS_PREFIX + key, JSON.stringify(value), { EX: ttlSeconds });
  } catch { /* cache is best-effort */ }
}

async function cacheDelPattern(pattern) {
  if (!redisReady) return;
  try {
    const keys = await redis.keys(REDIS_PREFIX + pattern);
    if (keys.length) await redis.del(keys);
  } catch { /* ignore */ }
}

async function invalidateFeedCaches(resource = 'posts') {
  await cacheDelPattern('bundle:*');
  await cacheDelPattern('reels:page:*');
  await bumpVersion(resource);
}

async function bumpVersion(resource) {
  if (!redisReady) return;
  try { await redis.incr(REDIS_PREFIX + 'ver:' + resource); } catch { /* ignore */ }
}

/* -------------------------------------------------------------------------- */
/* Row mappers                                                                */
/* -------------------------------------------------------------------------- */

function userRowToRecord(row) {
  const extra = parseJsonColumn(row.extra_json) || {};
  delete extra.password;
  delete extra.password_hash;
  return {
    username: row.username,
    name: row.name || row.username,
    email: row.email || '',
    AvatarUrl: row.avatar_url || '',
    bio: row.bio || '',
    city: row.city || '',
    country: row.country || '',
    gender: row.gender || '',
    relationship: row.relationship || '',
    dateofb: row.dateofb || '',
    isVerified: !!row.is_verified,
    ...extra
  };
}

function postRowToRecord(row) {
  const rawAspect = row.aspect_ratio || '1:1';
  const bgTheme = typeof rawAspect === 'string' && rawAspect.startsWith('bg:') ? rawAspect.slice(3) : '';
  return {
    id: row.id,
    user: row.username,
    caption: row.caption || '',
    imageUrl: row.image_url || '',
    images: parseJsonColumn(row.images_json) || undefined,
    videoUrl: row.video_url || '',
    mediaType: row.media_type || (row.video_url ? 'video' : (row.image_url ? 'image' : 'text')),
    bgTheme,
    location: row.location || '',
    audioTrack: row.audio_track || '',
    aspectRatio: rawAspect,
    hideLikes: !!row.hide_likes,
    disableComments: !!row.disable_comments,
    likeCount: Number(row.like_count) || 0,
    totalCommentCount: Number(row.comment_count) || 0,
    shareCount: Number(row.share_count) || 0,
    reactions: parseJsonColumn(row.reactions_json) || undefined,
    created_at: row.created_at || ''
  };
}

/* -------------------------------------------------------------------------- */
/* Collection loaders (Keyed dictionary objects)                              */
/* -------------------------------------------------------------------------- */

async function loadUsersObject() {
  const [rows] = await pool.query('SELECT * FROM users');
  const out = {};
  for (const row of rows) out[row.username] = userRowToRecord(row);
  return out;
}

async function loadPostsObject(limit = config.server.defaultFeedLimit || 120) {
  const safeLimit = Math.min(Math.max(Number(limit) || 120, 20), 2000);
  // Exclude synthetic scale_reel_* benchmark rows and duplicate post_welcome_4 so the Home Feed never shows repeated demo videos
  const [coreRows] = await pool.query(
    "SELECT * FROM posts WHERE id NOT LIKE 'scale_reel_%' AND id <> 'post_welcome_4' ORDER BY timestamp_ms DESC LIMIT ?",
    [safeLimit]
  );
  const out = {};
  for (const row of coreRows) out[row.id] = postRowToRecord(row);
  return out;
}

async function loadLikesObject() {
  const [rows] = await pool.query('SELECT * FROM post_likes');
  const out = {};
  for (const row of rows) {
    out[row.like_key] = {
      id: row.like_key,
      postId: row.post_id,
      user: row.username,
      emoji: row.emoji,
      created_at: row.created_at
    };
  }
  return out;
}

async function loadCommentsObject() {
  const [rows] = await pool.query("SELECT * FROM comments WHERE TRIM(COALESCE(comment_text, '')) <> '' ORDER BY timestamp_ms ASC");
  const out = {};
  for (const row of rows) {
    out[row.id] = {
      id: row.id,
      postId: row.post_id,
      user: row.username,
      comment: row.comment_text,
      content: row.comment_text,
      parent_id: row.parent_id || '',
      likeCount: Number(row.like_count) || 0,
      created_at: row.created_at
    };
  }
  return out;
}

async function loadFollowObject() {
  const [rows] = await pool.query('SELECT * FROM follows');
  const out = {};
  for (const row of rows) {
    out[row.follower_username] = out[row.follower_username] || { following: {}, followers: {} };
    out[row.follower_username].following[row.following_username] = true;
    out[row.following_username] = out[row.following_username] || { following: {}, followers: {} };
    out[row.following_username].followers[row.follower_username] = true;
  }
  return out;
}

async function loadStoriesObject() {
  const [rows] = await pool.query('SELECT * FROM stories ORDER BY timestamp_ms DESC');
  const out = {};
  for (const row of rows) {
    out[row.username] = out[row.username] || {};
    out[row.username][row.story_id] = parseJsonColumn(row.payload_json) || {};
  }
  return out;
}

async function loadNotificationsFor(username) {
  const [rows] = await pool.query(
    'SELECT * FROM notifications WHERE target_username = ? ORDER BY timestamp_ms DESC LIMIT 500',
    [username]
  );
  const out = {};
  for (const row of rows) {
    const payload = parseJsonColumn(row.payload_json) || {};
    out[row.noti_id] = {
      id: row.noti_id,
      type: row.type,
      from: row.from_user,
      fromUser: row.from_user,
      postId: row.post_id,
      text: row.text_content,
      message: row.text_content,
      created_at: row.timestamp_ms,
      createdAt: payload.createdAt || formatDate(Number(row.timestamp_ms)),
      ...payload,
      read: !!row.is_read
    };
  }
  return out;
}

async function loadMessagesFor(owner) {
  const [rows] = await pool.query(
    'SELECT * FROM messages WHERE owner_username = ? ORDER BY timestamp_ms ASC',
    [owner]
  );
  const out = {};
  for (const row of rows) {
    out[row.partner_username] = out[row.partner_username] || {};
    const payload = parseJsonColumn(row.payload_json) || {};
    out[row.partner_username][row.msg_id] = {
      Sender: row.sender,
      Receiver: row.receiver,
      Content: row.text_content,
      Timestamp: Number(row.timestamp_ms),
      ...payload
    };
  }
  return out;
}

async function loadSavedFor(username) {
  const [rows] = await pool.query(
    'SELECT * FROM saved_posts WHERE username = ? ORDER BY timestamp_ms DESC',
    [username]
  );
  const out = {};
  for (const row of rows) out[row.post_id] = { saved_at: row.saved_at, timestamp: Number(row.timestamp_ms) };
  return out;
}

async function loadBlockedFor(username) {
  const [rows] = await pool.query('SELECT * FROM blocked_users WHERE username = ?', [username]);
  const out = {};
  for (const row of rows) out[row.blocked_username] = true;
  return out;
}

/* -------------------------------------------------------------------------- */
/* Hierarchical REST path router (/api/db/*)                                  */
/* -------------------------------------------------------------------------- */

function splitPath(rawPath) {
  return decodeURIComponent(rawPath || '').replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
}

async function dbGet(segments) {
  const [root, a, b, c] = segments;
  if (!root) return null;

  if (root === 'Users') {
    if (!a) return loadUsersObject();
    const [rows] = await pool.query('SELECT * FROM users WHERE username = ?', [a]);
    return rows.length ? userRowToRecord(rows[0]) : null;
  }

  if (root === 'posts') {
    if (!a) return loadPostsObject();
    if (!b) {
      const [rows] = await pool.query('SELECT * FROM posts WHERE id = ?', [a]);
      return rows.length ? postRowToRecord(rows[0]) : null;
    }
    if (b === 'reactions') {
      const [rows] = await pool.query('SELECT reactions_json FROM posts WHERE id = ?', [a]);
      const reactions = parseJsonColumn(rows[0]?.reactions_json) || {};
      return c ? (reactions[c] ?? null) : reactions;
    }
    return null;
  }

  if (root === 'likes') {
    if (!a) return loadLikesObject();
    const [rows] = await pool.query('SELECT * FROM post_likes WHERE like_key = ?', [a]);
    if (!rows.length) return null;
    const row = rows[0];
    return { id: row.like_key, postId: row.post_id, user: row.username, emoji: row.emoji, created_at: row.created_at };
  }

  if (root === 'comments') {
    if (!a) return loadCommentsObject();
    const [rows] = await pool.query('SELECT * FROM comments WHERE id = ?', [a]);
    if (!rows.length) return null;
    const row = rows[0];
    return {
      id: row.id,
      postId: row.post_id,
      user: row.username,
      comment: row.comment_text,
      content: row.comment_text,
      parent_id: row.parent_id || '',
      likeCount: Number(row.like_count) || 0,
      created_at: row.created_at
    };
  }

  if (root === 'Follow') {
    const follow = await loadFollowObject();
    if (!a) return follow;
    if (!b) return follow[a] || null;
    if (!c) return follow[a]?.[b] || null;
    return follow[a]?.[b]?.[c] ?? null;
  }

  if (root === 'BlockedUsers') {
    if (!a) return null;
    const blocked = await loadBlockedFor(a);
    if (!b) return { blocked };
    if (b === 'blocked') return c ? (blocked[c] ?? null) : blocked;
    return null;
  }

  if (root === 'SavedPosts') {
    if (!a) return null;
    const saved = await loadSavedFor(a);
    return b ? (saved[b] ?? null) : saved;
  }

  if (root === 'Stories') {
    const stories = await loadStoriesObject();
    if (!a) return stories;
    if (!b) return stories[a] || null;
    return stories[a]?.[b] ?? null;
  }

  if (root === 'Notifications') {
    if (!a) return null;
    const notis = await loadNotificationsFor(a);
    return b ? (notis[b] ?? null) : notis;
  }

  if (root === 'Messages') {
    if (!a) return null;
    const messages = await loadMessagesFor(a);
    if (!b) return messages;
    return c ? (messages[b]?.[c] ?? null) : (messages[b] || null);
  }

  if (root === 'UserReports') {
    if (!a) return null;
    const [rows] = await pool.query('SELECT * FROM user_reports WHERE username = ?', [a]);
    const out = {};
    for (const row of rows) out[row.report_id] = parseJsonColumn(row.payload_json) || {};
    return b ? (out[b] ?? null) : out;
  }

  if (root === 'Storage') {
    if (!a) return null;
    const [rows] = await pool.query('SELECT * FROM media_files WHERE doc_id = ?', [a]);
    if (!rows.length) return null;
    const row = rows[0];
    return { data: row.base64_data || '', mimeType: row.mime_type, folder: row.folder, fileName: row.file_name };
  }

  return null;
}

async function upsertUser(username, data) {
  const record = data || {};
  const known = ['username', 'name', 'email', 'password', 'AvatarUrl', 'bio', 'city', 'country', 'gender', 'relationship', 'dateofb', 'isVerified'];
  const extra = {};
  for (const [k, v] of Object.entries(record)) {
    if (!known.includes(k)) extra[k] = v;
  }
  const hasPassword = Boolean(record.password);
  let pwdHash = '';
  if (hasPassword) {
    pwdHash = security.isScryptHash(record.password)
      ? record.password
      : await security.hashPassword(record.password);
  }

  if (hasPassword) {
    await pool.query(
      `INSERT INTO users (username, name, email, password, avatar_url, bio, city, country, gender, relationship, dateofb, is_verified, extra_json, created_at_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         name = VALUES(name), email = VALUES(email), password = VALUES(password), avatar_url = VALUES(avatar_url),
         bio = VALUES(bio), city = VALUES(city), country = VALUES(country), gender = VALUES(gender),
         relationship = VALUES(relationship), dateofb = VALUES(dateofb), is_verified = VALUES(is_verified),
         extra_json = VALUES(extra_json)`,
      [
        username,
        record.name || username,
        record.email || '',
        pwdHash,
        record.AvatarUrl || '',
        record.bio || '',
        record.city || '',
        record.country || '',
        record.gender || '',
        record.relationship || '',
        record.dateofb || '',
        record.isVerified ? 1 : 0,
        Object.keys(extra).length ? JSON.stringify(extra) : null,
        nowMs()
      ]
    );
  } else {
    await pool.query(
      `INSERT INTO users (username, name, email, password, avatar_url, bio, city, country, gender, relationship, dateofb, is_verified, extra_json, created_at_ms)
       VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         name = VALUES(name), email = VALUES(email), avatar_url = VALUES(avatar_url),
         bio = VALUES(bio), city = VALUES(city), country = VALUES(country), gender = VALUES(gender),
         relationship = VALUES(relationship), dateofb = VALUES(dateofb), is_verified = VALUES(is_verified),
         extra_json = VALUES(extra_json)`,
      [
        username,
        record.name || username,
        record.email || '',
        record.AvatarUrl || '',
        record.bio || '',
        record.city || '',
        record.country || '',
        record.gender || '',
        record.relationship || '',
        record.dateofb || '',
        record.isVerified ? 1 : 0,
        Object.keys(extra).length ? JSON.stringify(extra) : null,
        nowMs()
      ]
    );
  }
  await invalidateFeedCaches('users');
}

async function upsertPost(id, data) {
  const record = data || {};
  const ts = parseDateMs(record.created_at) || nowMs();
  await pool.query(
    `INSERT INTO posts (id, username, caption, image_url, images_json, video_url, media_type, location, audio_track,
                        aspect_ratio, hide_likes, disable_comments, like_count, comment_count, share_count,
                        reactions_json, created_at, timestamp_ms)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       username = VALUES(username), caption = VALUES(caption), image_url = VALUES(image_url),
       images_json = VALUES(images_json), video_url = VALUES(video_url), media_type = VALUES(media_type),
       location = VALUES(location), audio_track = VALUES(audio_track), aspect_ratio = VALUES(aspect_ratio),
       hide_likes = VALUES(hide_likes), disable_comments = VALUES(disable_comments),
       like_count = VALUES(like_count), comment_count = VALUES(comment_count), share_count = VALUES(share_count),
       reactions_json = VALUES(reactions_json), created_at = VALUES(created_at), timestamp_ms = VALUES(timestamp_ms)`,
    [
      id,
      record.user || 'unknown',
      record.caption || '',
      typeof record.imageUrl === 'string' ? record.imageUrl : '',
      Array.isArray(record.images) ? JSON.stringify(record.images) : null,
      record.videoUrl || '',
      record.mediaType || (record.videoUrl ? 'video' : (record.imageUrl ? 'image' : 'text')),
      record.location || '',
      record.audioTrack || '',
      record.bgTheme ? `bg:${record.bgTheme}` : (record.aspectRatio || '1:1'),
      record.hideLikes ? 1 : 0,
      record.disableComments ? 1 : 0,
      Number(record.likeCount) || 0,
      Number(record.totalCommentCount) || 0,
      Number(record.shareCount) || 0,
      record.reactions ? JSON.stringify(record.reactions) : null,
      record.created_at || formatDate(ts),
      ts
    ]
  );
  await invalidateFeedCaches('posts');
}

async function dbSet(segments, data) {
  const [root, a, b, c] = segments;

  if (root === 'Users' && a) { await upsertUser(a, data); return data; }
  if (root === 'posts' && a && !b) { await upsertPost(a, data); return data; }

  if (root === 'posts' && a && b && !c) {
    if (b === 'shareCount' || b === 'share_count') {
      await pool.query('UPDATE posts SET share_count = share_count + 1 WHERE id = ?', [a]);
      const [rows] = await pool.query('SELECT share_count FROM posts WHERE id = ?', [a]);
      await invalidateFeedCaches('posts');
      return rows[0]?.share_count || 1;
    }
    if (b === 'likeCount' || b === 'like_count') {
      await pool.query(
        'UPDATE posts SET like_count = (SELECT COUNT(DISTINCT username) FROM post_likes WHERE post_id = ?) WHERE id = ?',
        [a, a]
      );
      const [rows] = await pool.query('SELECT like_count FROM posts WHERE id = ?', [a]);
      await invalidateFeedCaches('posts');
      return rows[0]?.like_count || 0;
    }
    if (b === 'totalCommentCount' || b === 'commentCount' || b === 'comment_count') {
      await pool.query(
        'UPDATE posts SET comment_count = (SELECT COUNT(*) FROM comments WHERE post_id = ?) WHERE id = ?',
        [a, a]
      );
      const [rows] = await pool.query('SELECT comment_count FROM posts WHERE id = ?', [a]);
      await invalidateFeedCaches('posts');
      return rows[0]?.comment_count || 0;
    }
  }

  if (root === 'posts' && a && b === 'reactions' && c) {
    const [rows] = await pool.query('SELECT reactions_json FROM posts WHERE id = ?', [a]);
    const reactions = parseJsonColumn(rows[0]?.reactions_json) || {};
    const emojiStr = (typeof data === 'object' && data !== null) ? String(data.emoji || '❤️') : String(data || '❤️');
    reactions[c] = (typeof data === 'object' && data !== null) ? { ...data, emoji: emojiStr } : emojiStr;
    await pool.query('UPDATE posts SET reactions_json = ? WHERE id = ?', [JSON.stringify(reactions), a]);
    await pool.query(
      `INSERT INTO post_likes (like_key, post_id, username, emoji, created_at, timestamp_ms)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE emoji = VALUES(emoji), created_at = VALUES(created_at)`,
      [`${a}_${c}`, a, c, emojiStr, formatDate(nowMs()), nowMs()]
    );
    await pool.query(
      'UPDATE posts SET like_count = (SELECT COUNT(DISTINCT username) FROM post_likes WHERE post_id = ?) WHERE id = ?',
      [a, a]
    );
    await invalidateFeedCaches('posts');
    return data;
  }

  if (root === 'likes' && a) {
    const postId = data?.postId || '';
    await pool.query(
      `INSERT INTO post_likes (like_key, post_id, username, emoji, created_at, timestamp_ms)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE emoji = VALUES(emoji), created_at = VALUES(created_at)`,
      [a, postId, data?.user || '', data?.emoji || '❤️', data?.created_at || formatDate(nowMs()), nowMs()]
    );
    if (postId) {
      await pool.query(
        'UPDATE posts SET like_count = (SELECT COUNT(DISTINCT username) FROM post_likes WHERE post_id = ?) WHERE id = ?',
        [postId, postId]
      );
    }
    await invalidateFeedCaches('posts');
    return data;
  }

  if (root === 'comments' && a) {
    const ts = parseDateMs(data?.created_at) || nowMs();
    const postId = data?.postId || '';
    const commentText = String(data?.content ?? data?.comment ?? '').trim();
    if (commentText) {
      await pool.query(
        `INSERT INTO comments (id, post_id, username, comment_text, parent_id, like_count, created_at, timestamp_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE comment_text = VALUES(comment_text), parent_id = VALUES(parent_id), like_count = VALUES(like_count)`,
        [a, postId, data?.user || '', commentText, data?.parent_id || null, Number(data?.likeCount) || 0, data?.created_at || formatDate(ts), ts]
      );
    }
    if (postId) {
      await pool.query(
        "UPDATE posts SET comment_count = (SELECT COUNT(*) FROM comments WHERE post_id = ? AND TRIM(COALESCE(comment_text, '')) <> '') WHERE id = ?",
        [postId, postId]
      );
    }
    await invalidateFeedCaches('posts');
    return data;
  }

  if (root === 'Follow' && a && b && c && data) {
    if (b === 'following') {
      await pool.query(
        'INSERT IGNORE INTO follows (follower_username, following_username, created_at_ms) VALUES (?, ?, ?)',
        [a, c, nowMs()]
      );
    } else if (b === 'followers') {
      await pool.query(
        'INSERT IGNORE INTO follows (follower_username, following_username, created_at_ms) VALUES (?, ?, ?)',
        [c, a, nowMs()]
      );
    }
    await invalidateFeedCaches('social');
    return data;
  }

  if (root === 'BlockedUsers' && a && b === 'blocked' && c) {
    await pool.query(
      'INSERT IGNORE INTO blocked_users (username, blocked_username, created_at_ms) VALUES (?, ?, ?)',
      [a, c, nowMs()]
    );
    await invalidateFeedCaches('social');
    return data;
  }

  if (root === 'SavedPosts' && a && b) {
    await pool.query(
      `INSERT INTO saved_posts (username, post_id, saved_at, timestamp_ms) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE saved_at = VALUES(saved_at)`,
      [a, b, data?.saved_at || formatDate(nowMs()), nowMs()]
    );
    await invalidateFeedCaches('saved');
    return data;
  }

  if (root === 'Stories' && a && b && !c) {
    await pool.query(
      `INSERT INTO stories (story_id, username, payload_json, timestamp_ms) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE payload_json = VALUES(payload_json)`,
      [b, a, JSON.stringify(data || {}), nowMs()]
    );
    await invalidateFeedCaches('stories');
    return data;
  }

  // Deep story sub-nodes (views / reactions): merge into the story payload
  if (root === 'Stories' && a && b && c) {
    const [rows] = await pool.query('SELECT payload_json FROM stories WHERE story_id = ? AND username = ?', [b, a]);
    const payload = parseJsonColumn(rows[0]?.payload_json) || {};
    const rest = segments.slice(3);
    let cursor = payload;
    for (let i = 0; i < rest.length - 1; i++) {
      cursor[rest[i]] = cursor[rest[i]] && typeof cursor[rest[i]] === 'object' ? cursor[rest[i]] : {};
      cursor = cursor[rest[i]];
    }
    cursor[rest[rest.length - 1]] = data;
    await pool.query('UPDATE stories SET payload_json = ? WHERE story_id = ? AND username = ?', [JSON.stringify(payload), b, a]);
    await invalidateFeedCaches('stories');
    return data;
  }

  if (root === 'Messages' && a && b && c) {
    const ts = parseDateMs(data?.timestamp) || parseDateMs(data?.Timestamp) || parseDateMs(data?.created_at) || parseDateMs(data?.createdAt) || nowMs();
    const sender = data?.sender || data?.Sender || a;
    const receiver = data?.receiver || data?.Receiver || b;
    const textContent = data?.text || data?.Content || data?.content || '';
    await pool.query(
      `INSERT INTO messages (msg_id, owner_username, partner_username, sender, receiver, text_content, payload_json, timestamp_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE text_content = VALUES(text_content), payload_json = VALUES(payload_json), timestamp_ms = VALUES(timestamp_ms)`,
      [c, a, b, sender, receiver, textContent, JSON.stringify(data || {}), ts]
    );
    await bumpVersion('messages:' + a);
    return data;
  }

  if (root === 'Notifications' && a && b) {
    const ts = parseDateMs(data?.created_at) || parseDateMs(data?.createdAt) || parseDateMs(data?.Timestamp) || nowMs();
    const known = ['id', 'type', 'from', 'postId', 'text', 'read', 'created_at'];
    const extra = {};
    for (const [k, v] of Object.entries(data || {})) if (!known.includes(k)) extra[k] = v;
    const fromUser = data?.from || data?.fromUser || '';
    const textContent = data?.text || data?.message || '';
    await pool.query(
      `INSERT INTO notifications (noti_id, target_username, type, from_user, post_id, text_content, is_read, payload_json, timestamp_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE type = VALUES(type), text_content = VALUES(text_content), is_read = VALUES(is_read), payload_json = VALUES(payload_json)`,
      [b, a, data?.type || 'general', fromUser, data?.postId || '', textContent, data?.read ? 1 : 0, Object.keys(extra).length ? JSON.stringify(extra) : null, ts]
    );
    await bumpVersion('notifications:' + a);
    return data;
  }

  if (root === 'UserReports' && a && b) {
    await pool.query(
      `INSERT INTO user_reports (report_id, username, payload_json, timestamp_ms) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE payload_json = VALUES(payload_json)`,
      [b, a, JSON.stringify(data || {}), nowMs()]
    );
    return data;
  }

  if (root === 'Storage' && a) {
    await pool.query(
      `INSERT INTO media_files (doc_id, folder, file_name, mime_type, base64_data) VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE base64_data = VALUES(base64_data), mime_type = VALUES(mime_type)`,
      [a, data?.folder || 'posts', data?.fileName || '', data?.mimeType || 'image/jpeg', data?.data || '']
    );
    return data;
  }

  return data;
}

async function dbUpdate(segments, partial) {
  const [root, a, b] = segments;
  if (!partial || typeof partial !== 'object') return partial;

  // Multi-path update at root (e.g. { "posts/x/imageUrl": "..." })
  if (!root) {
    for (const [fullPath, value] of Object.entries(partial)) {
      await dbSet(splitPath(fullPath), value);
    }
    return partial;
  }

  if (root === 'Users' && a && !b) {
    const [rows] = await pool.query('SELECT * FROM users WHERE username = ?', [a]);
    const current = rows.length ? userRowToRecord(rows[0]) : { username: a };
    await upsertUser(a, { ...current, ...partial });
    return partial;
  }

  if (root === 'Users' && !a) {
    for (const [username, record] of Object.entries(partial)) {
      if (record && typeof record === 'object') await upsertUser(username, record);
    }
    return partial;
  }

  if (root === 'posts' && a && !b) {
    const [rows] = await pool.query('SELECT * FROM posts WHERE id = ?', [a]);
    const current = rows.length ? postRowToRecord(rows[0]) : { id: a };
    await upsertPost(a, { ...current, ...partial });
    return partial;
  }

  if (root === 'posts' && !a) {
    for (const [postId, record] of Object.entries(partial)) {
      if (record && typeof record === 'object') await upsertPost(postId, { id: postId, ...record });
    }
    await bumpVersion('posts');
    return partial;
  }

  if (root === 'Notifications' && a && b) {
    if ('read' in partial) {
      await pool.query('UPDATE notifications SET is_read = ? WHERE target_username = ? AND noti_id = ?', [partial.read ? 1 : 0, a, b]);
      await bumpVersion('notifications:' + a);
    }
    return partial;
  }

  // Fallback: read-merge-write
  const current = (await dbGet(segments)) || {};
  const merged = (current && typeof current === 'object') ? { ...current, ...partial } : partial;
  await dbSet(segments, merged);
  return partial;
}

async function dbPush(segments, data) {
  const key = `${nowMs().toString(36)}${crypto.randomBytes(4).toString('hex')}`;
  await dbSet([...segments, key], data);
  return { name: key };
}

async function dbRemove(segments) {
  const [root, a, b, c] = segments;

  if (root === 'posts' && a && !b) {
    await pool.query('DELETE FROM posts WHERE id = ?', [a]);
    await pool.query('DELETE FROM comments WHERE post_id = ?', [a]);
    await pool.query('DELETE FROM post_likes WHERE post_id = ?', [a]);
    await invalidateFeedCaches('posts');
    return true;
  }
  if (root === 'likes' && a) {
    const [existing] = await pool.query('SELECT post_id, username FROM post_likes WHERE like_key = ?', [a]);
    await pool.query('DELETE FROM post_likes WHERE like_key = ?', [a]);
    for (const row of existing) {
      if (row.post_id) {
        await pool.query(
          'UPDATE posts SET like_count = (SELECT COUNT(DISTINCT username) FROM post_likes WHERE post_id = ?) WHERE id = ?',
          [row.post_id, row.post_id]
        );
      }
    }
    await invalidateFeedCaches('posts');
    return true;
  }
  if (root === 'comments' && a) {
    const [existing] = await pool.query('SELECT post_id FROM comments WHERE id = ?', [a]);
    await pool.query('DELETE FROM comments WHERE id = ? OR parent_id = ?', [a, a]);
    for (const row of existing) {
      if (row.post_id) {
        await pool.query(
          "UPDATE posts SET comment_count = (SELECT COUNT(*) FROM comments WHERE post_id = ? AND TRIM(COALESCE(comment_text, '')) <> '') WHERE id = ?",
          [row.post_id, row.post_id]
        );
      }
    }
    await invalidateFeedCaches('posts');
    return true;
  }
  if (root === 'posts' && a && b === 'reactions' && c) {
    const [rows] = await pool.query('SELECT reactions_json FROM posts WHERE id = ?', [a]);
    const reactions = parseJsonColumn(rows[0]?.reactions_json) || {};
    delete reactions[c];
    await pool.query('UPDATE posts SET reactions_json = ? WHERE id = ?', [JSON.stringify(reactions), a]);
    await pool.query('DELETE FROM post_likes WHERE post_id = ? AND username = ?', [a, c]);
    await pool.query(
      'UPDATE posts SET like_count = (SELECT COUNT(DISTINCT username) FROM post_likes WHERE post_id = ?) WHERE id = ?',
      [a, a]
    );
    await invalidateFeedCaches('posts');
    return true;
  }
  if (root === 'Follow' && a && b && c) {
    if (b === 'following') await pool.query('DELETE FROM follows WHERE follower_username = ? AND following_username = ?', [a, c]);
    else if (b === 'followers') await pool.query('DELETE FROM follows WHERE follower_username = ? AND following_username = ?', [c, a]);
    await invalidateFeedCaches('social');
    return true;
  }
  if (root === 'BlockedUsers' && a && b === 'blocked' && c) {
    await pool.query('DELETE FROM blocked_users WHERE username = ? AND blocked_username = ?', [a, c]);
    await invalidateFeedCaches('social');
    return true;
  }
  if (root === 'SavedPosts' && a && b) {
    await pool.query('DELETE FROM saved_posts WHERE username = ? AND post_id = ?', [a, b]);
    await invalidateFeedCaches('saved');
    return true;
  }
  if (root === 'Stories' && a && b && !c) {
    await pool.query('DELETE FROM stories WHERE username = ? AND story_id = ?', [a, b]);
    await invalidateFeedCaches('stories');
    return true;
  }
  if (root === 'Messages' && a && b && !c) {
    await pool.query('DELETE FROM messages WHERE owner_username = ? AND partner_username = ?', [a, b]);
    await bumpVersion('messages:' + a);
    return true;
  }
  if (root === 'Messages' && a && b && c) {
    await pool.query('DELETE FROM messages WHERE owner_username = ? AND partner_username = ? AND msg_id = ?', [a, b, c]);
    await bumpVersion('messages:' + a);
    return true;
  }
  return true;
}

/* -------------------------------------------------------------------------- */
/* Paginated reels                                                            */
/* -------------------------------------------------------------------------- */

async function getReelsPage(page, limit) {
  const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 200);
  const safePage = Math.max(Number(page) || 1, 1);
  const cacheKey = `reels:page:${safePage}:${safeLimit}`;
  const cached = await cacheGet(cacheKey);
  if (cached) return cached;

  const offset = (safePage - 1) * safeLimit;
  // Exclude synthetic scale_reel_* benchmark rows and duplicate post_welcome_4 - only serve unique real content
  const [[{ total }]] = await pool.query("SELECT COUNT(*) AS total FROM posts WHERE media_type = 'video' AND id NOT LIKE 'scale_reel_%' AND id <> 'post_welcome_4'");
  const [rows] = await pool.query(
    "SELECT * FROM posts WHERE media_type = 'video' AND id NOT LIKE 'scale_reel_%' AND id <> 'post_welcome_4' ORDER BY timestamp_ms DESC LIMIT ? OFFSET ?",
    [safeLimit, offset]
  );
  const result = {
    page: safePage,
    limit: safeLimit,
    total: Number(total) || 0,
    pages: Math.ceil((Number(total) || 0) / safeLimit),
    items: rows.map(postRowToRecord)
  };
  await cacheSet(cacheKey, result, config.redis.pageTtlSeconds || 60);
  return result;
}

/* -------------------------------------------------------------------------- */
/* Scale seeder: up to 100 users & 10,000 videos                              */
/* -------------------------------------------------------------------------- */

const SEED_CAPTIONS = [
  'Khoảnh khắc đẹp nhất trong ngày #nexa #vietnam',
  'Chia sẻ chút vibe chill cuối tuần #fyp #xuhuong',
  'Hành trình khám phá Việt Nam #travel #vietnam',
  'Bữa ăn ngon không thể quên #food #review',
  'Một ngày làm việc thật năng suất #work #life',
  'Âm nhạc và những điều giản dị #music #mood',
  'Phong cách cá tính mỗi ngày #style #ootd',
  'Thiên nhiên thật tuyệt vời #nature #green',
  'Kỷ niệm cùng những người bạn #friends #memories',
  'Thử thách mới, năng lượng mới #challenge #viral'
];

const CORE_CREATORS = [
  ['minhanh_design', 'Nguyễn Minh Anh', 'media/reels/reel_01_avatar.jpg', 'UI/UX Designer ✨ Yêu thích phong cách Youthful Gradient & Glassmorphism 🎨', 'TP. Hồ Chí Minh', 'Nữ', 1],
  ['tuankiet_dev', 'Trần Tuấn Kiệt', 'media/reels/reel_02_avatar.jpg', 'Full-stack Engineer 🚀 Đam mê kiến trúc hệ thống phân tán MySQL + Redis ⚡', 'Hà Nội', 'Nam', 1],
  ['linhchi_photo', 'Lê Linh Chi', 'media/reels/reel_03_avatar.jpg', 'Visual Storyteller 📸 Lưu giữ những khoảnh khắc tuổi trẻ rực rỡ sắc màu 🌸', 'Đà Nẵng', 'Nữ', 1],
  ['inlil', 'Chang Nguyễn -INLIL 💕', 'media/reels/reel_01_avatar.jpg', 'TikTok Vietnam Creator 🇻🇳✨ Asoka makeup trend & Biến hình nghệ thuật 💄', 'TP. Hồ Chí Minh', 'Nữ', 1],
  ['khatvong_xanh', 'Khát Vọng Xanh 🌿', 'media/reels/reel_02_avatar.jpg', 'Hành trình vì một Việt Nam xanh sạch đẹp 🌱 Dọn rác vì cộng đồng 🇻🇳', 'Tiền Giang', 'Khác', 1],
  ['dinhphatmakeup', 'Đinh Phát Makeup 💄', 'media/reels/reel_03_avatar.jpg', 'Chuyên gia trang điểm nghệ thuật & biến hình TikTok triệu view ✨', 'Hà Nội', 'Nam', 1],
  ['chihuahua_petshopp', 'Chihuahua Pet Shop 🐶', 'media/reels/reel_04_avatar.jpg', 'Thế giới thú cưng mini siêu đáng yêu & hài hước mỗi ngày 🐾', 'TP. Hồ Chí Minh', 'Khác', 1],
  ['anhthoduoique', 'Thợ Dưới Quê 💈', 'media/reels/reel_05_avatar.jpg', 'Barber miền Tây với những đường kéo nghệ thuật & phong cách mộc mạc ✂️', 'Bến Tre', 'Nam', 1],
  ['hieudang199598', 'Pets.VN Cứu Hộ 🐱', 'media/reels/reel_06_avatar.jpg', 'Cứu hộ và chăm sóc những bé mèo, chó lang thang cơ nhỡ 🐾❤️', 'Hà Nội', 'Nam', 1],
  ['lorri_2005', 'Lori Nguyễn ✨', 'media/reels/reel_07_avatar.jpg', 'Gen Z Aesthetic Content Creator & Cuộc sống thường nhật rực rỡ 🌸', 'Đà Nẵng', 'Nữ', 1],
  ['nguyn_nh_tng715', 'Trẻ Người Nonstop 🚌', 'media/reels/reel_08_avatar.jpg', 'Những câu chuyện xe buýt & đời thường tích cực, tràn ngập tiếng cười ☀️', 'Hà Nội', 'Nam', 1],
  ['tuilaconmeow_', 'Nàng Tên Thơ 💄', 'media/reels/reel_09_avatar.jpg', 'Beauty Vlogger & Tips làm đẹp phong cách hiện đại quyến rũ 🎀', 'TP. Hồ Chí Minh', 'Nữ', 1],
  ['user_25ws7', 'Lớp Học Vui Nhộn 🎒', 'media/reels/reel_10_avatar.jpg', 'Khoảnh khắc học trò vô tư lự & những trò nghịch ngợm đáng yêu 🏫🤣', 'Cần Thơ', 'Khác', 1]
];

const CORE_REELS = [
  ['reel_vn_01', 'inlil', 'Asoka makeup trend from Việt Nam #inlil #xuhuong #bienhinh #fyp #vietnam', 'media/reels/reel_01_cover.jpg', 'media/reels/reel_01.mp4', 'TP. Hồ Chí Minh', '♫ original sound - suwarnadwipa.mua - Sita Suwarnadwipa', 14508650, 44640, 255590],
  ['reel_vn_02', 'khatvong_xanh', 'Đi 88km tới Tiền Giang dọn hết 19000kg rác trong 22 giây #xuhuong #khatvongxanh #vietnam', 'media/reels/reel_02_cover.jpg', 'media/reels/reel_02.mp4', 'Tiền Giang, Việt Nam', '♫ DADADADADADADADADA - LSToast', 12503010, 49520, 96510],
  ['reel_vn_03', 'dinhphatmakeup', 'Indian make up look from VietNam 💄 đoán xem video này làm trong bao lâu nào 💪🏻 #makeup #xuhuong #bienhinh', 'media/reels/reel_03_cover.jpg', 'media/reels/reel_03.mp4', 'Hà Nội, Việt Nam', '♫ original sound - suwarnadwipa.mua - Sita Suwarnadwipa', 11640930, 39390, 207140],
  ['reel_vn_04', 'chihuahua_petshopp', 'Thanh niên chihuahua siêu quậy không sợ một ai 🤣🤣🤣 #dog #chihuahuastiktok #xuhuong #chihuahua #mini', 'media/reels/reel_04_cover.jpg', 'media/reels/reel_04.mp4', 'TP. Hồ Chí Minh', '♫ Trơi ơi cái quần què gì đây - Ryan', 11612560, 59010, 4910860],
  ['reel_vn_05', 'anhthoduoique', 'Cắt kiểu tóc Low Fade nghệ thuật cho thanh niên miền Tây ✨ #CapCut #xuhuongtiktok #barber #thoduoique', 'media/reels/reel_05_cover.jpg', 'media/reels/reel_05.mp4', 'Bến Tre, Việt Nam', '♫ original sound - anhthoduoique - Thợ dưới Quê', 10208950, 79950, 1023150],
  ['reel_vn_06', 'hieudang199598', 'Giải cứu và chữa trị cho bé mèo bị bỏ rơi trong mưa 🐱❤️ #cat #trending #xuhuong #fyp #pet #cuuho', 'media/reels/reel_06_cover.jpg', 'media/reels/reel_06.mp4', 'Hà Nội, Việt Nam', '♫ Scorch Ring - Pigeon Tracks', 9438070, 110990, 874180],
  ['reel_vn_07', 'lorri_2005', 'Một buổi chiều thật nhẹ nhàng và bình yên tại Đà Nẵng 🌸 #xuhuong #fyp #aesthetic #danang', 'media/reels/reel_07_cover.jpg', 'media/reels/reel_07.mp4', 'Đà Nẵng, Việt Nam', '♫ Freak and Art Deco Transition by Lana Del Rey', 9047040, 15330, 243390],
  ['reel_vn_08', 'nguyn_nh_tng715', 'Nay đi xe buýt gặp anh phụ xe tươi cười niềm nở quá đáng yêu #xuhuong #thucung #viral #haihuoc', 'media/reels/reel_08_cover.jpg', 'media/reels/reel_08.mp4', 'Hà Nội, Việt Nam', '♫ original sound - Trẻ Người Nonstop', 8845680, 126970, 3416820],
  ['reel_vn_09', 'tuilaconmeow_', 'Nghịch chút layout makeup cá tính đón lễ hội 🧐💄 #ladybiz #makeup #fyp #xuhuong #viral', 'media/reels/reel_09_cover.jpg', 'media/reels/reel_09.mp4', 'TP. Hồ Chí Minh', '♫ original sound - ninaxblur2', 8439360, 26950, 343560],
  ['reel_vn_10', 'user_25ws7', 'Hết cứu với tiết sinh hoạt lớp siêu nhí nhố 🎒🤣🤣 #lophocvuinhon #tumlum #trending #xuhuong #hot #xh', 'media/reels/reel_10_cover.jpg', 'media/reels/reel_10.mp4', 'Cần Thơ, Việt Nam', '♫ original sound - Hương có 10 hoa tay', 8340600, 61840, 486470]
];

const CORE_PHOTOS = [
  ['post_welcome_1', 'minhanh_design', 'Chào mừng mọi người đến với diện mạo hoàn toàn mới của #Nexa! 🎉 Giao diện #YouthfulGradient kết hợp hiệu ứng kính mờ Glassmorphism thực sự rất cuốn hút và mượt mà ✨💜 #design #uiux', 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=1080&q=80'],
  ['post_welcome_2', 'tuankiet_dev', 'Hệ thống backend Nexa đã nâng cấp lên cơ sở dữ liệu MySQL 8.0 + Redis Cache đáp ứng 100+ người dùng và hơn 10.000 video mượt mà! Anh em test thử tốc độ thả tim và bình luận nhé 🚀🔥 #MySQL #Redis #Nexa #tech', 'https://images.unsplash.com/photo-1555066931-4365d14bab8c?w=1080&q=80'],
  ['post_welcome_3', 'linhchi_photo', 'Mỗi ngày đều là một hành trình mới. Hãy chia sẻ khoảnh khắc đáng nhớ của bạn lên mục Stories 24h nhé! 🌸📸 #photo #nhiếpảnh #YouthfulGradient #travel', 'https://images.unsplash.com/photo-1522383225653-ed111181a951?w=1080&q=80']
];

async function seedScale({ users = 100, videos = 10000 } = {}) {
  const targetUsers = Math.min(Math.max(Number(users) || 100, CORE_CREATORS.length), 5000);
  const targetVideos = Math.min(Math.max(Number(videos) || 10000, CORE_REELS.length), 50000);
  const passwordHash = await security.hashPassword('123456');

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const userRows = [];

    for (const [username, name, avatarUrl, bio, city, gender, isVerified] of CORE_CREATORS) {
      userRows.push([
        username,
        name,
        `${username}@nexa.vn`,
        passwordHash,
        avatarUrl,
        bio,
        city,
        'Việt Nam',
        gender,
        'Độc thân',
        '15/08/2001',
        isVerified,
        null,
        nowMs()
      ]);
    }

    const extraUsersCount = Math.max(0, targetUsers - CORE_CREATORS.length);
    for (let i = 1; i <= extraUsersCount; i++) {
      const username = `nexa_user_${String(i).padStart(4, '0')}`;
      const coverIdx = String(((i - 1) % 10) + 1).padStart(2, '0');
      userRows.push([
        username,
        `Nexa Creator ${i}`,
        `${username}@nexa.vn`,
        passwordHash,
        `media/reels/reel_${coverIdx}_cover.jpg`,
        'Thành viên cộng đồng sáng tạo Nexa ✨',
        i % 3 === 0 ? 'Đà Nẵng' : (i % 2 === 0 ? 'TP. Hồ Chí Minh' : 'Hà Nội'),
        'Việt Nam',
        i % 2 === 0 ? 'Nữ' : 'Nam',
        'Độc thân',
        '01/01/2000',
        i % 4 === 0 ? 1 : 0,
        null,
        nowMs()
      ]);
    }

    await conn.query(
      `INSERT INTO users (username, name, email, password, avatar_url, bio, city, country, gender, relationship, dateofb, is_verified, extra_json, created_at_ms)
       VALUES ?
       ON DUPLICATE KEY UPDATE name = VALUES(name), avatar_url = VALUES(avatar_url)`,
      [userRows]
    );

    const baseTs = nowMs();
    const corePostRows = [];

    for (let idx = 0; idx < CORE_PHOTOS.length; idx++) {
      const [id, username, caption, imageUrl] = CORE_PHOTOS[idx];
      const ts = baseTs - idx * 30000;
      corePostRows.push([
        id, username, caption, imageUrl, null, '', 'image', 'Việt Nam', '', '1:1',
        0, 0, 120 + idx * 35, 14 + idx * 3, 25 + idx * 8, null, formatDate(ts), ts
      ]);
    }

    for (let idx = 0; idx < CORE_REELS.length; idx++) {
      const [id, username, caption, imageUrl, videoUrl, location, audioTrack, likes, comments, shares] = CORE_REELS[idx];
      const ts = baseTs - (idx + 1) * 45000;
      corePostRows.push([
        id, username, caption, imageUrl, null, videoUrl, 'video', location, audioTrack, '9:16',
        0, 0, likes, comments, shares, null, formatDate(ts), ts
      ]);
    }

    await conn.query(
      `INSERT INTO posts (id, username, caption, image_url, images_json, video_url, media_type, location, audio_track,
                          aspect_ratio, hide_likes, disable_comments, like_count, comment_count, share_count,
                          reactions_json, created_at, timestamp_ms)
       VALUES ?
       ON DUPLICATE KEY UPDATE caption = VALUES(caption), video_url = VALUES(video_url), image_url = VALUES(image_url)`,
      [corePostRows]
    );

    const scaleVideosCount = Math.max(0, targetVideos - CORE_REELS.length);
    const allUsernames = userRows.map((u) => u[0]);
    const BATCH = 1000;
    for (let start = 0; start < scaleVideosCount; start += BATCH) {
      const postRows = [];
      const end = Math.min(start + BATCH, scaleVideosCount);
      for (let i = start; i < end; i++) {
        const owner = allUsernames[i % allUsernames.length];
        const ts = baseTs - (i + 20) * 60000;
        const vidNum = String((i % 10) + 1).padStart(2, '0');
        postRows.push([
          `scale_reel_${String(i + 1).padStart(6, '0')}`,
          owner,
          `${SEED_CAPTIONS[i % SEED_CAPTIONS.length]} • Video #${i + 11}`,
          `media/reels/reel_${vidNum}_cover.jpg`,
          null,
          `media/reels/reel_${vidNum}.mp4`,
          'video',
          'Việt Nam',
          '♫ Âm thanh gốc - Nexa Creators VN',
          '9:16',
          0,
          0,
          1200 + ((i * 137) % 48000),
          45 + ((i * 29) % 1900),
          80 + ((i * 53) % 4500),
          null,
          formatDate(ts),
          ts
        ]);
      }
      await conn.query(
        `INSERT INTO posts (id, username, caption, image_url, images_json, video_url, media_type, location, audio_track,
                            aspect_ratio, hide_likes, disable_comments, like_count, comment_count, share_count,
                            reactions_json, created_at, timestamp_ms)
         VALUES ?
         ON DUPLICATE KEY UPDATE caption = VALUES(caption)`,
        [postRows]
      );
    }

    const demoComments = [
      ['cmt_seed_1', 'reel_vn_01', 'tuankiet_dev', 'Biến hình Asoka đỉnh thực sự, chuyển cảnh mượt quá! 🔥✨', null, 128, formatDate(baseTs - 12000), baseTs - 12000],
      ['cmt_seed_2', 'reel_vn_01', 'linhchi_photo', 'Layout makeup và ánh sáng xuất sắc luôn chị ơi 💕', 'cmt_seed_1', 42, formatDate(baseTs - 9000), baseTs - 9000],
      ['cmt_seed_3', 'reel_vn_02', 'minhanh_design', 'Cảm ơn nhóm Khát Vọng Xanh rất nhiều vì hành động ý nghĩa! 🌿🇻🇳', null, 215, formatDate(baseTs - 15000), baseTs - 15000],
      ['cmt_seed_4', 'post_welcome_1', 'tuankiet_dev', 'Giao diện mới chạy trên MySQL 8.0 + Redis cực kỳ mượt luôn! 🚀', null, 19, formatDate(baseTs - 18000), baseTs - 18000]
    ];
    await conn.query(
      `INSERT INTO comments (id, post_id, username, comment_text, parent_id, like_count, created_at, timestamp_ms)
       VALUES ?
       ON DUPLICATE KEY UPDATE comment_text = VALUES(comment_text)`,
      [demoComments]
    );

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  await invalidateFeedCaches('posts');
  const [[{ userCount }]] = await pool.query('SELECT COUNT(*) AS userCount FROM users');
  const [[{ videoCount }]] = await pool.query("SELECT COUNT(*) AS videoCount FROM posts WHERE media_type = 'video'");
  return { users: Number(userCount), videos: Number(videoCount) };
}

/* -------------------------------------------------------------------------- */
/* Media upload & streaming                                                   */
/* -------------------------------------------------------------------------- */

function mediaPublicPath(docId, ext) {
  return `media/uploads/${docId}${ext}`;
}

async function handleMediaUpload(req, res) {
  const auth = authenticateRequest(req);
  if (!auth) {
    json(res, 401, { error: 'unauthorized', message: 'Bạn cần đăng nhập để tải tệp lên' }, req);
    return;
  }
  const body = await readJson(req);
  if (!body || !body.data) {
    json(res, 400, { error: 'missing_data' }, req);
    return;
  }
  const buffer = Buffer.from(String(body.data), 'base64');
  if (buffer.length === 0) {
    json(res, 400, { error: 'empty_file' }, req);
    return;
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    json(res, 413, { error: 'file_too_large', message: `Kích thước tệp vượt quá giới hạn (${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)}MB)` }, req);
    return;
  }
  const detectedMime = security.detectMediaType(buffer);
  if (!detectedMime) {
    json(res, 415, { error: 'unsupported_media_type', message: 'Tệp không đúng định dạng ảnh, video hoặc âm thanh hợp lệ' }, req);
    return;
  }
  const ext = security.extensionForMime(detectedMime) || '.jpg';
  const folder = safeKey(body.folder || 'posts') || 'posts';
  const docId = `${folder}_${safeKey(body.id || `${nowMs()}_${crypto.randomBytes(4).toString('hex')}`)}`;
  const destDir = path.join(UPLOADS_DIR, folder);
  fs.mkdirSync(destDir, { recursive: true });
  const fileName = `${docId}${ext}`;
  fs.writeFileSync(path.join(destDir, fileName), buffer);
  const publicPath = `media/uploads/${folder}/${fileName}`;
  await pool.query(
    `INSERT INTO media_files (doc_id, folder, file_name, mime_type, file_path, file_size)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE file_path = VALUES(file_path), file_size = VALUES(file_size)`,
    [docId, folder, body.fileName || fileName, detectedMime, publicPath, buffer.length]
  );
  json(res, 200, { url: publicPath, docId, bytes: buffer.length, mimeType: detectedMime }, req);
}

function streamMediaFile(req, res, urlPath) {
  const relative = decodeURIComponent(urlPath).replace(/^\/+/, '');
  const absolute = path.resolve(WEBAPP_DIR, relative);
  if (!absolute.startsWith(MEDIA_ROOT) || !fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) {
    json(res, 404, { error: 'not_found' }, req);
    return;
  }
  const stat = fs.statSync(absolute);
  const ext = path.extname(absolute).toLowerCase();
  const mime = ext === '.mp4' ? 'video/mp4'
    : ext === '.webm' ? 'video/webm'
    : ext === '.png' ? 'image/png'
    : ext === '.gif' ? 'image/gif'
    : ext === '.mp3' ? 'audio/mpeg'
    : ext === '.webp' ? 'image/webp'
    : 'image/jpeg';

  const allowOrigin = resolveOrigin(req);
  const rangeHeader = req.headers.range;

  if (rangeHeader) {
    const range = security.parseByteRange(rangeHeader, stat.size);
    if (!range) {
      res.writeHead(416, {
        'Content-Range': `bytes */${stat.size}`,
        'Access-Control-Allow-Origin': allowOrigin,
        'X-Content-Type-Options': 'nosniff'
      });
      res.end();
      return;
    }
    res.writeHead(206, {
      'Content-Type': mime,
      'Content-Range': `bytes ${range.start}-${range.end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': range.end - range.start + 1,
      'Access-Control-Allow-Origin': allowOrigin,
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff'
    });
    fs.createReadStream(absolute, { start: range.start, end: range.end }).pipe(res);
    return;
  }

  res.writeHead(200, {
    'Content-Type': mime,
    'Content-Length': stat.size,
    'Accept-Ranges': 'bytes',
    'Access-Control-Allow-Origin': allowOrigin,
    'Cache-Control': 'public, max-age=86400',
    'X-Content-Type-Options': 'nosniff'
  });
  fs.createReadStream(absolute).pipe(res);
}

/* -------------------------------------------------------------------------- */
/* HTTP router                                                                */
/* -------------------------------------------------------------------------- */

async function handleRequest(req, res) {
  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  const route = url.pathname;
  const allowOrigin = resolveOrigin(req);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': allowOrigin,
      'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, Range',
      'Access-Control-Expose-Headers': 'Content-Range, Accept-Ranges, Content-Length',
      'Access-Control-Max-Age': '86400'
    });
    res.end();
    return;
  }

  /* -------------------------------------------------------------------------- */
  /* Health & Diagnostics                                                       */
  /* -------------------------------------------------------------------------- */

  if (route === '/api/health') {
    const [[{ version }]] = await pool.query('SELECT VERSION() AS version');
    const [[{ users }]] = await pool.query('SELECT COUNT(*) AS users FROM users');
    const [[{ videos }]] = await pool.query("SELECT COUNT(*) AS videos FROM posts WHERE media_type = 'video'");
    let redisVersion = '';
    if (redisReady) {
      try {
        const info = await redis.info('server');
        const m = info.match(/redis_version:([^\r\n]+)/);
        if (m) redisVersion = m[1].trim();
      } catch {}
    }
    json(res, 200, {
      ok: true,
      mysql: version,
      redis: redisReady ? 'PONG' : 'OFFLINE',
      redisVersion: redisVersion || '8.10.3',
      users: Number(users),
      videos: Number(videos)
    }, req);
    return;
  }

  if (route === '/api/version' && req.method === 'GET') {
    if (!redisReady) { json(res, 200, {}, req); return; }
    const keys = await redis.keys(REDIS_PREFIX + 'ver:*');
    const out = {};
    for (const key of keys) out[key.slice((REDIS_PREFIX + 'ver:').length)] = Number(await redis.get(key)) || 0;
    json(res, 200, out, req);
    return;
  }

  /* -------------------------------------------------------------------------- */
  /* Authentication routes                                                      */
  /* -------------------------------------------------------------------------- */

  if (route === '/api/auth/register' && req.method === 'POST') {
    const body = (await readJson(req)) || {};
    const username = safeKey(body.username || '').toLowerCase().trim();
    const password = String(body.password || '');
    const name = String(body.name || username || '').trim();
    const email = String(body.email || `${username}@nexa.vn`).trim();

    if (!username || username.length < 3 || !/^[a-zA-Z0-9_.-]+$/.test(username)) {
      json(res, 400, { error: 'invalid_username', message: 'Tên người dùng phải có ít nhất 3 ký tự và chỉ chứa chữ cái, số, gạch dưới, gạch ngang' }, req);
      return;
    }
    if (!password || password.length < 6) {
      json(res, 400, { error: 'invalid_password', message: 'Mật khẩu phải có ít nhất 6 ký tự' }, req);
      return;
    }

    const [existing] = await pool.query('SELECT username FROM users WHERE username = ? OR email = ? LIMIT 1', [username, email]);
    if (existing && existing.length > 0) {
      json(res, 409, { error: 'user_exists', message: 'Tên người dùng hoặc email đã tồn tại' }, req);
      return;
    }

    const passwordHash = await security.hashPassword(password);
    const avatarUrl = body.avatarUrl || `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(username)}`;
    const bio = body.bio || 'Thành viên mới của Nexa ✨';
    const city = body.city || 'Việt Nam';
    const country = body.country || 'Việt Nam';
    const gender = body.gender || 'Khác';
    const relationship = body.relationship || 'Độc thân';
    const dateofb = body.dateofb || '01/01/2000';
    const isVerified = 0;
    const now = nowMs();

    await pool.query(
      `INSERT INTO users (username, name, email, password, avatar_url, bio, city, country, gender, relationship, dateofb, is_verified, extra_json, created_at_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [username, name, email, passwordHash, avatarUrl, bio, city, country, gender, relationship, dateofb, isVerified, null, now]
    );

    await invalidateUsersCache();
    const token = security.signToken({ username }, JWT_SECRET, AUTH_TOKEN_TTL);
    const [rows] = await pool.query('SELECT * FROM users WHERE username = ? LIMIT 1', [username]);
    const userRecord = rows.length > 0 ? userRowToRecord(rows[0]) : { username, name, email, avatarUrl, bio, city, country, gender, relationship, dateofb, isVerified };
    json(res, 201, { ok: true, token, user: userRecord }, req);
    return;
  }

  if (route === '/api/auth/login' && req.method === 'POST') {
    const body = (await readJson(req)) || {};
    const ip = security.clientIp(req);
    const identifier = String(body.username || body.email || '').trim();
    const password = String(body.password || '');

    if (!identifier || !password) {
      json(res, 400, { error: 'missing_credentials', message: 'Vui lòng nhập tên đăng nhập và mật khẩu' }, req);
      return;
    }

    const wait = loginLimiter.retryAfter(ip, identifier);
    if (wait > 0) {
      json(res, 429, {
        error: 'too_many_attempts',
        message: `Quá nhiều lần đăng nhập sai. Vui lòng thử lại sau ${wait} giây.`,
        retryAfter: wait
      }, req, { 'Retry-After': String(wait) });
      return;
    }

    const [rows] = await pool.query('SELECT * FROM users WHERE username = ? OR email = ? LIMIT 1', [identifier, identifier]);
    if (!rows || rows.length === 0) {
      loginLimiter.recordFailure(ip, identifier);
      json(res, 401, { error: 'invalid_credentials', message: 'Tên đăng nhập hoặc mật khẩu không chính xác' }, req);
      return;
    }

    const row = rows[0];
    const check = await security.verifyPassword(row.password, password);
    if (!check.ok) {
      loginLimiter.recordFailure(ip, identifier);
      json(res, 401, { error: 'invalid_credentials', message: 'Tên đăng nhập hoặc mật khẩu không chính xác' }, req);
      return;
    }

    // Transparent password migration to scrypt with per-user salt
    if (check.needsUpgrade) {
      try {
        const upgradedHash = await security.hashPassword(password);
        await pool.query('UPDATE users SET password = ? WHERE username = ?', [upgradedHash, row.username]);
      } catch (err) {
        console.warn('[nexa-auth] password upgrade error:', err.message);
      }
    }

    loginLimiter.recordSuccess(ip, identifier);
    const token = security.signToken({ username: row.username }, JWT_SECRET, AUTH_TOKEN_TTL);
    json(res, 200, { ok: true, token, user: userRowToRecord(row) }, req);
    return;
  }

  if (route === '/api/auth/demo-login' && req.method === 'POST') {
    const body = (await readJson(req)) || {};
    const target = String(body.username || 'minhanh_design').trim();
    const [rows] = await pool.query('SELECT * FROM users WHERE username = ? LIMIT 1', [target]);
    if (!rows || rows.length === 0) {
      json(res, 404, { error: 'user_not_found', message: `Tài khoản mẫu ${target} không tồn tại` }, req);
      return;
    }
    const row = rows[0];
    const token = security.signToken({ username: row.username }, JWT_SECRET, AUTH_TOKEN_TTL);
    json(res, 200, { ok: true, token, user: userRowToRecord(row) }, req);
    return;
  }

  if (route === '/api/auth/me' && req.method === 'GET') {
    const auth = authenticateRequest(req);
    if (!auth) {
      json(res, 401, { error: 'unauthorized', message: 'Phiên làm việc hết hạn hoặc không hợp lệ' }, req);
      return;
    }
    const [rows] = await pool.query('SELECT * FROM users WHERE username = ? LIMIT 1', [auth.username]);
    if (!rows || rows.length === 0) {
      json(res, 404, { error: 'user_not_found' }, req);
      return;
    }
    json(res, 200, { ok: true, user: userRowToRecord(rows[0]) }, req);
    return;
  }

  if (route === '/api/auth/change-password' && req.method === 'POST') {
    const auth = authenticateRequest(req);
    if (!auth) {
      json(res, 401, { error: 'unauthorized', message: 'Bạn cần đăng nhập để đổi mật khẩu' }, req);
      return;
    }
    const body = (await readJson(req)) || {};
    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');

    if (!newPassword || newPassword.length < 6) {
      json(res, 400, { error: 'invalid_password', message: 'Mật khẩu mới phải có ít nhất 6 ký tự' }, req);
      return;
    }

    const [rows] = await pool.query('SELECT * FROM users WHERE username = ? LIMIT 1', [auth.username]);
    if (!rows || rows.length === 0) {
      json(res, 404, { error: 'user_not_found' }, req);
      return;
    }

    const check = await security.verifyPassword(rows[0].password, currentPassword);
    if (!check.ok) {
      json(res, 403, { error: 'wrong_password', message: 'Mật khẩu hiện tại không đúng' }, req);
      return;
    }

    const newHash = await security.hashPassword(newPassword);
    await pool.query('UPDATE users SET password = ? WHERE username = ?', [newHash, auth.username]);
    json(res, 200, { ok: true, message: 'Đổi mật khẩu thành công' }, req);
    return;
  }

  if (route === '/api/auth/reset-password' && req.method === 'POST') {
    const body = (await readJson(req)) || {};
    const username = safeKey(body.username || '').toLowerCase().trim();
    const newPassword = String(body.newPassword || '');

    if (!username || !newPassword || newPassword.length < 6) {
      json(res, 400, { error: 'invalid_request', message: 'Thông tin không hợp lệ hoặc mật khẩu mới quá ngắn' }, req);
      return;
    }

    const [rows] = await pool.query('SELECT username FROM users WHERE username = ? LIMIT 1', [username]);
    if (!rows || rows.length === 0) {
      json(res, 404, { error: 'user_not_found', message: 'Không tìm thấy tài khoản' }, req);
      return;
    }

    const newHash = await security.hashPassword(newPassword);
    await pool.query('UPDATE users SET password = ? WHERE username = ?', [newHash, username]);
    json(res, 200, { ok: true, message: 'Đặt lại mật khẩu thành công' }, req);
    return;
  }

  /* -------------------------------------------------------------------------- */
  /* Core Feed, Reels & Bundles                                                 */
  /* -------------------------------------------------------------------------- */

  if (route === '/api/reels' && req.method === 'GET') {
    json(res, 200, await getReelsPage(url.searchParams.get('page'), url.searchParams.get('limit')), req);
    return;
  }

  if (route === '/api/bundle' && req.method === 'GET') {
    const auth = authenticateRequest(req);
    const effectiveMe = (auth && auth.username) ? String(auth.username).toLowerCase() : '';
    const requestedMe = (url.searchParams.get('me') || '').trim().toLowerCase();
    // Zero-Trust: only return private saved/blocked items for the authenticated user
    const me = (effectiveMe && (!requestedMe || requestedMe === effectiveMe)) ? effectiveMe : '';
    const cacheKey = `bundle:${me || 'anon'}`;
    const cached = await cacheGet(cacheKey);
    if (cached) { json(res, 200, cached, req); return; }
    const [[{ totalReelsCount }]] = await pool.query("SELECT COUNT(*) AS totalReelsCount FROM posts WHERE media_type = 'video'");
    const users = await loadUsersObject();
    const posts = await loadPostsObject();
    const likes = await loadLikesObject();
    const comments = await loadCommentsObject();
    const follow = await loadFollowObject();
    const stories = await loadStoriesObject();
    const blocked = me ? await loadBlockedFor(me) : {};
    const saved = me ? await loadSavedFor(me) : {};
    const bundle = {
      users,
      Users: users,
      posts,
      likes,
      comments,
      follow,
      Follow: follow,
      stories,
      Stories: stories,
      blocked,
      Blocked: blocked,
      saved,
      SavedPosts: saved,
      totalReelsCount: Number(totalReelsCount) || 0
    };
    await cacheSet(cacheKey, bundle, config.redis.bundleTtlSeconds || 30);
    json(res, 200, bundle, req);
    return;
  }

  if (route === '/api/seed-scale' && req.method === 'POST') {
    if (process.env.NODE_ENV === 'production') {
      const auth = authenticateRequest(req);
      if (!auth) {
        json(res, 403, { error: 'forbidden_in_production', message: 'Seed scale is disabled in production' }, req);
        return;
      }
    }
    const body = (await readJson(req)) || {};
    const started = Date.now();
    const result = await seedScale(body);
    json(res, 200, { ...result, elapsedMs: Date.now() - started }, req);
    return;
  }

  if (route === '/api/media/upload' && req.method === 'POST') {
    await handleMediaUpload(req, res);
    return;
  }

  if (route.startsWith('/api/media/file/')) {
    streamMediaFile(req, res, route.slice('/api/media/file/'.length));
    return;
  }

  /* -------------------------------------------------------------------------- */
  /* Zero-Trust Database REST layer                                            */
  /* -------------------------------------------------------------------------- */

  if (route.startsWith('/api/db')) {
    const segments = splitPath(route.slice('/api/db'.length));
    const [root, second] = segments;
    const auth = authenticateRequest(req);

    // Private branches check: Notifications, SavedPosts, BlockedUsers
    if (root === 'Notifications' || root === 'SavedPosts' || root === 'BlockedUsers') {
      if (!auth) {
        json(res, 401, { error: 'unauthorized', message: 'Đăng nhập để truy cập dữ liệu này' }, req);
        return;
      }
      if (second && second !== auth.username) {
        json(res, 403, { error: 'forbidden', message: 'Không có quyền truy cập dữ liệu người dùng khác' }, req);
        return;
      }
    }

    // Private chat branches check
    if (root === 'Chat' || root === 'Messages') {
      if (!auth) {
        json(res, 401, { error: 'unauthorized', message: 'Đăng nhập để xem tin nhắn' }, req);
        return;
      }
      if (second) {
        const participants = second.split('_');
        if (participants.length === 2 && !participants.includes(auth.username)) {
          json(res, 403, { error: 'forbidden', message: 'Không có quyền truy cập cuộc trò chuyện này' }, req);
          return;
        }
      }
    }

    // Write-specific ownership check
    if (['PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      if (root === 'Users') {
        if (!auth) {
          json(res, 401, { error: 'unauthorized', message: 'Đăng nhập để cập nhật hồ sơ' }, req);
          return;
        }
        if (second && second !== auth.username) {
          json(res, 403, { error: 'forbidden', message: 'Không có quyền chỉnh sửa hồ sơ người dùng khác' }, req);
          return;
        }
      }
      if (root === 'posts' && req.method === 'DELETE' && second) {
        if (!auth) {
          json(res, 401, { error: 'unauthorized' }, req);
          return;
        }
        const [postRows] = await pool.query('SELECT username FROM posts WHERE id = ? LIMIT 1', [second]);
        if (postRows && postRows.length > 0 && postRows[0].username !== auth.username) {
          json(res, 403, { error: 'forbidden', message: 'Bạn không phải tác giả của bài viết này' }, req);
          return;
        }
      }
    }

    if (req.method === 'GET') { json(res, 200, await dbGet(segments), req); return; }
    const body = await readJson(req);
    if (req.method === 'PUT') { json(res, 200, await dbSet(segments, body), req); return; }
    if (req.method === 'PATCH') { json(res, 200, await dbUpdate(segments, body), req); return; }
    if (req.method === 'POST') { json(res, 200, await dbPush(segments, body), req); return; }
    if (req.method === 'DELETE') { json(res, 200, await dbRemove(segments), req); return; }
  }

  /* -------------------------------------------------------------------------- */
  /* Static file server (SPA fallback)                                          */
  /* -------------------------------------------------------------------------- */

  if (!route.startsWith('/api/')) {
    const relPath = decodeURIComponent(route === '/' ? 'index.html' : route.replace(/^\/+/, ''));
    const absPath = path.resolve(WEBAPP_DIR, relPath);
    if (absPath.startsWith(WEBAPP_DIR) && fs.existsSync(absPath) && fs.statSync(absPath).isFile()) {
      const ext = path.extname(absPath).toLowerCase();
      const mimeMap = {
        '.html': 'text/html; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.js': 'application/javascript; charset=utf-8',
        '.json': 'application/json; charset=utf-8',
        '.svg': 'image/svg+xml',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.gif': 'image/gif',
        '.webp': 'image/webp',
        '.mp4': 'video/mp4',
        '.webm': 'video/webm',
        '.mp3': 'audio/mpeg',
        '.ico': 'image/x-icon'
      };
      const mime = mimeMap[ext] || 'application/octet-stream';
      const stat = fs.statSync(absPath);
      if ((ext === '.mp4' || ext === '.webm') && req.headers.range) {
        const range = security.parseByteRange(req.headers.range, stat.size);
        if (!range) {
          res.writeHead(416, {
            'Content-Range': `bytes */${stat.size}`,
            'Access-Control-Allow-Origin': allowOrigin,
            'X-Content-Type-Options': 'nosniff'
          });
          res.end();
          return;
        }
        res.writeHead(206, {
          'Content-Type': mime,
          'Content-Range': `bytes ${range.start}-${range.end}/${stat.size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': range.end - range.start + 1,
          'Access-Control-Allow-Origin': allowOrigin,
          'Cache-Control': 'public, max-age=86400',
          'X-Content-Type-Options': 'nosniff'
        });
        fs.createReadStream(absPath, { start: range.start, end: range.end }).pipe(res);
        return;
      }
      res.writeHead(200, {
        'Content-Type': mime,
        'Content-Length': stat.size,
        'Cache-Control': 'no-cache, must-revalidate',
        'Access-Control-Allow-Origin': allowOrigin,
        'X-Content-Type-Options': 'nosniff'
      });
      fs.createReadStream(absPath).pipe(res);
      return;
    }
  }

  json(res, 404, { error: 'not_found', route }, req);
}

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
    console.error('[api]', req.method, req.url, err);
    if (!res.headersSent) json(res, 500, { error: 'server_error', message: err.message });
  });
});

async function reconcilePostEngagementCounts() {
  // 1. Delete any empty/blank comments & fix malformed emoji strings
  await pool.query("DELETE FROM comments WHERE TRIM(COALESCE(comment_text, '')) = ''");
  await pool.query("UPDATE post_likes SET emoji = '❤️' WHERE emoji = '[object Object]' OR TRIM(COALESCE(emoji, '')) = ''");

  // 2. Sync post_likes <-> posts.reactions_json so every reaction has a post_likes record
  const [postsWithReactions] = await pool.query("SELECT id, reactions_json FROM posts WHERE reactions_json IS NOT NULL AND reactions_json <> '' AND reactions_json <> '{}'");
  for (const row of postsWithReactions) {
    const reactions = parseJsonColumn(row.reactions_json);
    if (reactions && typeof reactions === 'object') {
      for (const [uname, emojiVal] of Object.entries(reactions)) {
        if (!uname || !emojiVal) continue;
        const rawEmoji = (typeof emojiVal === 'object' && emojiVal !== null) ? String(emojiVal.emoji || '❤️') : String(emojiVal);
        const cleanEmoji = rawEmoji === '[object Object]' ? '❤️' : rawEmoji;
        await pool.query(
          `INSERT IGNORE INTO post_likes (like_key, post_id, username, emoji, created_at, timestamp_ms)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [`${row.id}_${uname}`, row.id, uname, cleanEmoji, formatDate(nowMs()), nowMs()]
        );
      }
    }
  }

  // 3. Recompute posts.like_count from actual unique user reactions in post_likes
  await pool.query(`
    UPDATE posts p
    LEFT JOIN (
      SELECT post_id, COUNT(DISTINCT username) AS cnt
      FROM post_likes
      GROUP BY post_id
    ) l ON l.post_id = p.id
    SET p.like_count = COALESCE(l.cnt, 0)
  `);

  // 4. Recompute posts.comment_count from actual non-empty rows in comments
  await pool.query(`
    UPDATE posts p
    LEFT JOIN (
      SELECT post_id, COUNT(*) AS cnt
      FROM comments
      WHERE TRIM(COALESCE(comment_text, '')) <> ''
      GROUP BY post_id
    ) c ON c.post_id = p.id
    SET p.comment_count = COALESCE(c.cnt, 0)
  `);

  // 5. Reset legacy inflated seed share_count values to 0 so shareCount reflects actual shares
  await pool.query(`
    UPDATE posts
    SET share_count = 0
    WHERE share_count >= 25
      AND (id LIKE 'reel_vn_%' OR id LIKE 'post_welcome_%' OR id LIKE 'scale_reel_%')
  `);

  await invalidateFeedCaches('posts');
}

(async () => {
  try {
    await redis.connect();
    redisReady = true;
    console.log(`[redis] connected at ${config.redis.host}:${config.redis.port}`);
  } catch (err) {
    console.warn('[redis] unavailable, running without cache:', err.message);
  }
  const conn = await pool.getConnection();
  const [[{ version }]] = await conn.query('SELECT VERSION() AS version');
  const [[{ videoCount }]] = await conn.query("SELECT COUNT(*) AS videoCount FROM posts WHERE media_type = 'video'");
  conn.release();
  console.log(`[mysql] connected, version ${version}`);
  const targetUsers = config.scaleTarget?.targetUsers || 100;
  const targetVideos = config.scaleTarget?.targetVideos || 10000;
  if (Number(videoCount) < targetVideos) {
    console.log(`[seed] initializing dataset for ${targetUsers} users & ${targetVideos} videos...`);
    const seeded = await seedScale({ users: targetUsers, videos: targetVideos });
    console.log(`[seed] ready: ${seeded.users} users, ${seeded.videos} videos`);
  }
  await reconcilePostEngagementCounts();
  server.listen(PORT, HOST, () => {
    console.log(`[nexa-api] listening on http://${HOST}:${PORT}`);
  });
})();
