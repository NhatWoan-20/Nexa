/**
 * Nexa — Server-side authentication & request hardening.
 *
 * Owns everything the API must never trust a browser with: password hashing,
 * session tokens, login throttling, upload validation and HTTP Range parsing.
 * No secret and no password hash ever leaves this module.
 */
const crypto = require('crypto');

const SCRYPT_PREFIX = 'scrypt';
const SCRYPT_KEYLEN = 32;
const SCRYPT_COST = 16384;
const SCRYPT_BLOCK_SIZE = 8;
const SCRYPT_PARALLEL = 1;

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 8;
const LOGIN_LOCK_MS = 15 * 60 * 1000;

const MAGIC_BYTES = [
  { mime: 'image/jpeg', bytes: [0xff, 0xd8, 0xff] },
  { mime: 'image/png', bytes: [0x89, 0x50, 0x4e, 0x47] },
  { mime: 'image/gif', bytes: [0x47, 0x49, 0x46, 0x38] },
  { mime: 'image/webp', bytes: [0x52, 0x49, 0x46, 0x46], extraAt: 8, extra: [0x57, 0x45, 0x42, 0x50] },
  { mime: 'video/mp4', scan: 'ftyp' },
  { mime: 'video/webm', bytes: [0x1a, 0x45, 0xdf, 0xa3] },
  { mime: 'audio/mpeg', bytes: [0x49, 0x44, 0x33] },
  { mime: 'audio/mpeg', bytes: [0xff, 0xfb] }
];

const MIME_EXTENSION = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'audio/mpeg': '.mp3'
};

function scryptAsync(password, salt, keylen, options) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, options, (err, derived) => {
      if (err) reject(err);
      else resolve(derived);
    });
  });
}

/**
 * Hash a password with a per-user random salt.
 * Stored form: scrypt$<cost>$<salt b64>$<hash b64>
 */
async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const derived = await scryptAsync(String(password), salt, SCRYPT_KEYLEN, {
    N: SCRYPT_COST,
    r: SCRYPT_BLOCK_SIZE,
    p: SCRYPT_PARALLEL,
    maxmem: 64 * 1024 * 1024
  });
  return [SCRYPT_PREFIX, SCRYPT_COST, salt.toString('base64'), derived.toString('base64')].join('$');
}

function isScryptHash(stored) {
  return typeof stored === 'string' && stored.startsWith(`${SCRYPT_PREFIX}$`);
}

/** SHA-256 hex, only to verify legacy hashes during migration. */
function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex');
}

/**
 * Verify a password against whatever is stored.
 * Returns { ok, needsUpgrade } so callers can transparently migrate
 * legacy SHA-256 and plaintext passwords to scrypt on a successful login.
 * The comparison result never depends on an early return that would leak
 * which scheme matched through a timing side channel.
 */
async function verifyPassword(stored, plain) {
  const value = String(stored || '');
  const candidate = String(plain || '');
  if (!value || !candidate) return { ok: false, needsUpgrade: false };

  if (isScryptHash(value)) {
    const parts = value.split('$');
    if (parts.length !== 4) return { ok: false, needsUpgrade: false };
    const [, costRaw, saltB64, hashB64] = parts;
    const cost = Number(costRaw);
    let salt;
    let expected;
    try {
      salt = Buffer.from(saltB64, 'base64');
      expected = Buffer.from(hashB64, 'base64');
    } catch {
      return { ok: false, needsUpgrade: false };
    }
    if (!cost || !salt.length || expected.length !== SCRYPT_KEYLEN) {
      return { ok: false, needsUpgrade: false };
    }
    const derived = await scryptAsync(candidate, salt, expected.length, {
      N: cost,
      r: SCRYPT_BLOCK_SIZE,
      p: SCRYPT_PARALLEL,
      maxmem: 64 * 1024 * 1024
    });
    const ok = derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
    return { ok, needsUpgrade: false };
  }

  // Legacy SHA-256 (unsalted) and plaintext, both compared in constant time
  // against fixed-length digests so the stored length never leaks.
  const legacyHash = sha256Hex(candidate);
  const hashMatch = timingSafeEqualText(legacyHash, value);
  const plainDigest = sha256Hex(candidate);
  const storedDigest = sha256Hex(value);
  const plainMatch = timingSafeEqualText(plainDigest, storedDigest) && candidate === value;
  const ok = hashMatch || plainMatch;
  return { ok, needsUpgrade: ok };
}

function timingSafeEqualText(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) {
    // Compare against itself so the call still takes the same time, then fail.
    crypto.timingSafeEqual(left, left);
    return false;
  }
  return crypto.timingSafeEqual(left, right);
}

/* -------------------------------------------------------------------------- */
/* Session tokens (HMAC-SHA256, stateless)                                    */
/* -------------------------------------------------------------------------- */

function signToken(payload, secret, ttlSeconds) {
  const body = Buffer.from(JSON.stringify({
    u: payload.username,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds
  })).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${signature}`;
}

function verifyToken(token, secret) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [body, signature] = token.split('.');
  if (!body || !signature) return null;
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const given = Buffer.from(signature);
  const want = Buffer.from(expected);
  if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) return null;
  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!payload || typeof payload.u !== 'string' || typeof payload.exp !== 'number') return null;
  if (payload.exp < Math.floor(Date.now() / 1000)) return null;
  return { username: payload.u, exp: payload.exp };
}

function readBearer(req) {
  const header = req.headers['authorization'];
  if (typeof header !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

/* -------------------------------------------------------------------------- */
/* Login throttling (fixed window, keyed by IP + account)                    */
/* -------------------------------------------------------------------------- */

function createLoginLimiter() {
  const attempts = new Map();

  function keyFor(ip, identifier) {
    return `${ip}|${String(identifier || '').toLowerCase()}`;
  }

  function state(key) {
    const now = Date.now();
    let entry = attempts.get(key);
    if (!entry || now - entry.windowStart > LOGIN_WINDOW_MS) {
      entry = { windowStart: now, failures: 0, lockedUntil: 0 };
      attempts.set(key, entry);
    }
    return entry;
  }

  return {
    /** Seconds the caller must wait, or 0 when the attempt is allowed. */
    retryAfter(ip, identifier) {
      const entry = state(keyFor(ip, identifier));
      const remain = entry.lockedUntil - Date.now();
      return remain > 0 ? Math.ceil(remain / 1000) : 0;
    },
    recordFailure(ip, identifier) {
      const entry = state(keyFor(ip, identifier));
      entry.failures += 1;
      if (entry.failures >= LOGIN_MAX_FAILURES) {
        entry.lockedUntil = Date.now() + LOGIN_LOCK_MS;
        entry.failures = 0;
      }
    },
    recordSuccess(ip, identifier) {
      attempts.delete(keyFor(ip, identifier));
    },
    /** Drop expired entries so the map cannot grow without bound. */
    sweep() {
      const now = Date.now();
      for (const [key, entry] of attempts) {
        if (now - entry.windowStart > LOGIN_WINDOW_MS && entry.lockedUntil < now) {
          attempts.delete(key);
        }
      }
    }
  };
}

/* -------------------------------------------------------------------------- */
/* Upload validation                                                          */
/* -------------------------------------------------------------------------- */

function startsWith(buffer, bytes, offset = 0) {
  if (buffer.length < offset + bytes.length) return false;
  for (let i = 0; i < bytes.length; i++) {
    if (buffer[offset + i] !== bytes[i]) return false;
  }
  return true;
}

/**
 * Detect the real media type from content, ignoring whatever the client claimed.
 * Returns one of the supported MIME types, or null when the bytes match none.
 */
function detectMediaType(buffer) {
  for (const signature of MAGIC_BYTES) {
    if (signature.scan) {
      // MP4 boxes start with a 4-byte size; the 'ftyp' marker sits at offset 4.
      if (buffer.length >= 12 && buffer.slice(4, 8).toString('ascii') === signature.scan) {
        return signature.mime;
      }
      continue;
    }
    if (!startsWith(buffer, signature.bytes)) continue;
    if (signature.extra && !startsWith(buffer, signature.extra, signature.extraAt)) continue;
    return signature.mime;
  }
  return null;
}

function extensionForMime(mime) {
  return MIME_EXTENSION[mime] || null;
}

/* -------------------------------------------------------------------------- */
/* HTTP Range parsing                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Parse a single `bytes=` range against a known file size.
 * Returns { start, end } clamped inside the file, or null when the range
 * cannot be satisfied (the caller should answer 416).
 */
function parseByteRange(rangeHeader, fileSize) {
  if (!rangeHeader || fileSize <= 0) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(rangeHeader).trim());
  if (!match) return null;
  const [, startRaw, endRaw] = match;

  if (startRaw === '' && endRaw === '') return null;

  if (startRaw === '') {
    const suffix = Number(endRaw);
    if (!Number.isFinite(suffix) || suffix <= 0) return null;
    const length = Math.min(suffix, fileSize);
    return { start: fileSize - length, end: fileSize - 1 };
  }

  const start = Number(startRaw);
  if (!Number.isInteger(start) || start < 0 || start >= fileSize) return null;
  let end = endRaw === '' ? fileSize - 1 : Number(endRaw);
  if (!Number.isInteger(end) || end < start) return null;
  end = Math.min(end, fileSize - 1);
  return { start, end };
}

/** Best-effort client address, safe to use as a throttle key. */
function clientIp(req) {
  const remote = req.socket && req.socket.remoteAddress;
  return remote ? String(remote) : 'unknown';
}

module.exports = {
  hashPassword,
  verifyPassword,
  isScryptHash,
  signToken,
  verifyToken,
  readBearer,
  createLoginLimiter,
  detectMediaType,
  extensionForMime,
  parseByteRange,
  clientIp,
  LOGIN_MAX_FAILURES
};
