/**
 * Nexa — TikTok-Style Vertical Short-Video Reels Player Module
 */

import { FirebaseService } from '../backend-service.js';
import { AppState } from '../core/state.js';
import { refreshIcons, showToast, escapeHtml, renderCaptionWithHashtags, bindAvatar, formatCompactNumber, relativeTime } from '../core/dom-utils.js';
import { switchTab } from './navigation.js';
import { togglePostReaction, toggleSavePost, incrementPostShareCount } from './post-interactions.js';
import { toggleFollowUser, renderSuggestions, rankPostsForFeed } from './explore-search.js';
import { DEMO_REEL_COMMENTS } from '../services/social-bundle.js';

export let reelsList = [];
export let reelsListForYou = [];
export let reelsListFollowing = [];
export let currentReelIndex = 0;
export let currentReelFeed = 'foryou'; // 'foryou' or 'following'
export let reelsMuted = false;
export let reelsVolume = 1.0;
export let reelsAutoScroll = false; // Auto-scroll is OFF by default; users opt in via the 3-dots menu
let lastNonZeroVolume = 1.0; // Remembered level so unmuting restores the previous volume instead of jumping to 100%
export let reelsWheelCooldown = false;
export let isReelTransitioning = false;

let currentVideoEl = null;
let lastTapTime = 0;
let lastTapX = 0;
let lastTapY = 0;
let currentDrawerReelId = null;
let loadedReelPage = 0;
let totalReelsInDb = 0;
let isFetchingReelsPage = false;
// Furthest index in reelsList already reached in the current viewing session.
// All indices in [0 .. maxReachedReelIndex] are locked in place so scrolling up & back down
// always replays the exact same sequence of videos, just like TikTok.
let maxReachedReelIndex = 0;

// Watched state tracking (dual-layer: localStorage + MySQL/Redis user record)
let watchedReelsSet = null;
let watchedReelsOwner = null;
let watchedPersistTimer = null;

// ============================================================================
// TIKTOK-STYLE WATCH TELEMETRY & RECOMMENDATION ENGINE
// ============================================================================
const REELS_STOPWORDS = new Set([
  'của', 'và', 'các', 'những', 'một', 'trong', 'được', 'cho', 'với', 'này',
  'khi', 'đã', 'đang', 'sẽ', 'không', 'rất', 'như', 'cũng', 'thì', 'mà',
  'tại', 'về', 'từ', 'lại', 'hay', 'hoặc', 'nếu', 'vì', 'để', 'đến',
  'the', 'and', 'for', 'with', 'this', 'that', 'from', 'have', 'are', 'was'
]);

let reelsTelemetryCache = null;
let reelsTelemetryOwner = null;
let activeWatchSession = null; // { reelId, reel, startedAtMs, maxProgressRatio, loops, accumulatedSec, lastVideoTime }

function getReelsTelemetryKey() {
  const me = AppState.currentUser?.username;
  return me ? `nexa_reels_telemetry_${me}` : 'nexa_reels_telemetry_anon';
}

function loadReelsTelemetry() {
  const me = AppState.currentUser?.username || 'anon';
  if (reelsTelemetryCache && reelsTelemetryOwner === me) {
    return reelsTelemetryCache;
  }
  const defaultState = {
    byReel: {},      // reelId -> { watchSec, maxRatio, completions, loops, fastSkips, likes, comments, saves, shares, lastTs }
    tagWeights: {},  // hashtag -> score delta from watch behavior
    wordWeights: {}, // keyword -> score delta from watch behavior
    audioWeights: {},// audioKey -> score delta
    creatorWeights: {} // username -> score delta
  };
  try {
    const raw = localStorage.getItem(getReelsTelemetryKey());
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        reelsTelemetryCache = {
          byReel: parsed.byReel && typeof parsed.byReel === 'object' ? parsed.byReel : {},
          tagWeights: parsed.tagWeights && typeof parsed.tagWeights === 'object' ? parsed.tagWeights : {},
          wordWeights: parsed.wordWeights && typeof parsed.wordWeights === 'object' ? parsed.wordWeights : {},
          audioWeights: parsed.audioWeights && typeof parsed.audioWeights === 'object' ? parsed.audioWeights : {},
          creatorWeights: parsed.creatorWeights && typeof parsed.creatorWeights === 'object' ? parsed.creatorWeights : {}
        };
        reelsTelemetryOwner = me;
        return reelsTelemetryCache;
      }
    }
  } catch {}
  reelsTelemetryCache = defaultState;
  reelsTelemetryOwner = me;
  return reelsTelemetryCache;
}

function saveReelsTelemetry() {
  if (!reelsTelemetryCache) return;
  try {
    localStorage.setItem(getReelsTelemetryKey(), JSON.stringify(reelsTelemetryCache));
  } catch {}
}

function extractReelFeatures(reel) {
  const hashtags = new Set();
  const keywords = new Set();
  const text = `${reel?.caption || ''} ${reel?.location || ''}`.toLowerCase();

  const tagMatches = text.match(/#[\p{L}\p{N}_]+/gu);
  if (tagMatches) {
    for (const tag of tagMatches) {
      if (tag.length > 1) hashtags.add(tag);
    }
  }

  const cleaned = text
    .replace(/#[\p{L}\p{N}_]+/gu, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ');
  for (const token of cleaned.split(/\s+/)) {
    if (token.length >= 3 && !REELS_STOPWORDS.has(token) && !/^\d+$/.test(token)) {
      keywords.add(token);
    }
  }

  const rawAudio = String(reel?.audioTrack || '').trim().toLowerCase();
  const isDefaultOriginal = !rawAudio || rawAudio.includes('âm thanh gốc');
  const audioKey = rawAudio || `original:@${reel?.user || 'unknown'}`;

  return {
    hashtags: [...hashtags],
    keywords: [...keywords],
    audioKey,
    isCustomAudio: !isDefaultOriginal,
    creator: reel?.user || ''
  };
}

function applyTelemetryDeltaToFeatures(reel, delta) {
  if (!reel || !delta) return;
  const telemetry = loadReelsTelemetry();
  const { hashtags, keywords, audioKey, isCustomAudio, creator } = extractReelFeatures(reel);

  for (const tag of hashtags) {
    telemetry.tagWeights[tag] = Math.max(-25, Math.min(80, (telemetry.tagWeights[tag] || 0) + delta * 1.35));
  }
  for (const word of keywords.slice(0, 12)) {
    telemetry.wordWeights[word] = Math.max(-15, Math.min(45, (telemetry.wordWeights[word] || 0) + delta * 0.65));
  }
  if (audioKey) {
    const audioMul = isCustomAudio ? 1.2 : 0.5;
    telemetry.audioWeights[audioKey] = Math.max(-15, Math.min(50, (telemetry.audioWeights[audioKey] || 0) + delta * audioMul));
  }
  if (creator) {
    telemetry.creatorWeights[creator] = Math.max(-25, Math.min(75, (telemetry.creatorWeights[creator] || 0) + delta * 1.15));
  }
}

function startReelWatchSession(reel) {
  if (!reel || !reel.id) return;
  flushActiveReelWatchSession();
  activeWatchSession = {
    reelId: String(reel.id),
    reel,
    startedAtMs: Date.now(),
    maxProgressRatio: 0,
    loops: 0,
    accumulatedSec: 0,
    lastVideoTime: 0
  };
}

function updateActiveReelWatchProgress(videoEl, didLoop = false) {
  if (!activeWatchSession || !videoEl) return;
  const dur = Number(videoEl.duration);
  const cur = Number(videoEl.currentTime) || 0;
  if (dur > 0 && isFinite(dur)) {
    const ratio = Math.max(0, Math.min(1, cur / dur));
    if (ratio > activeWatchSession.maxProgressRatio) {
      activeWatchSession.maxProgressRatio = ratio;
    }
  }
  if (cur >= activeWatchSession.lastVideoTime) {
    activeWatchSession.accumulatedSec += (cur - activeWatchSession.lastVideoTime);
  }
  activeWatchSession.lastVideoTime = cur;
  if (didLoop) {
    activeWatchSession.loops += 1;
    activeWatchSession.maxProgressRatio = 1;
    activeWatchSession.lastVideoTime = 0;
  }
}

export function flushActiveReelWatchSession() {
  if (!activeWatchSession) return;
  const session = activeWatchSession;
  activeWatchSession = null;

  const wallSec = Math.max(0, (Date.now() - session.startedAtMs) / 1000);
  const watchedSec = Math.max(session.accumulatedSec, Math.min(wallSec, 180));
  const ratio = session.maxProgressRatio;
  const loops = session.loops;

  // Ignore accidental 0-ms teardown during initial DOM mount
  if (wallSec < 0.35 && ratio === 0 && loops === 0) return;

  const telemetry = loadReelsTelemetry();
  const entry = telemetry.byReel[session.reelId] || {
    watchSec: 0,
    maxRatio: 0,
    completions: 0,
    loops: 0,
    fastSkips: 0,
    likes: 0,
    comments: 0,
    saves: 0,
    shares: 0,
    lastTs: 0
  };

  entry.watchSec = Number((entry.watchSec + watchedSec).toFixed(2));
  entry.maxRatio = Math.max(entry.maxRatio || 0, Number(ratio.toFixed(3)));
  entry.loops = (entry.loops || 0) + loops;
  entry.lastTs = Date.now();

  let affinityDelta = 0;
  const completed = ratio >= 0.82 || loops >= 1 || watchedSec >= 10;
  const engagedPartial = !completed && (ratio >= 0.45 || watchedSec >= 4.2);
  const fastSkipped = !completed && !engagedPartial && wallSec < 2.4 && ratio < 0.25 && !session.reel?.isLiked && !session.reel?.isSaved;

  if (loops >= 1) {
    entry.completions = (entry.completions || 0) + 1;
    affinityDelta += 6.5 + Math.min(loops, 3) * 3.5; // Rewatching/looping is TikTok's strongest implicit positive signal
  } else if (completed) {
    entry.completions = (entry.completions || 0) + 1;
    affinityDelta += 5.0; // Watched to completion
  } else if (engagedPartial) {
    affinityDelta += 2.0; // Moderate watch retention
  } else if (fastSkipped) {
    entry.fastSkips = (entry.fastSkips || 0) + 1;
    affinityDelta -= 3.2; // Swiped away in under 2.4s -> demote similar content
  }

  telemetry.byReel[session.reelId] = entry;
  if (affinityDelta !== 0) {
    applyTelemetryDeltaToFeatures(session.reel, affinityDelta);
  }
  saveReelsTelemetry();
  return { completed, fastSkipped, affinityDelta };
}

function recordReelExplicitFeedback(reel, actionType, positive = true) {
  if (!reel || !reel.id) return;
  const telemetry = loadReelsTelemetry();
  const reelId = String(reel.id);
  const entry = telemetry.byReel[reelId] || {
    watchSec: 0,
    maxRatio: 0,
    completions: 0,
    loops: 0,
    fastSkips: 0,
    likes: 0,
    comments: 0,
    saves: 0,
    shares: 0,
    lastTs: Date.now()
  };

  const weights = {
    share: 8.5,
    save: 7.5,
    comment: 6.5,
    like: 4.8,
    follow: 9.0
  };
  const baseDelta = weights[actionType] || 3.0;
  const signedDelta = positive ? baseDelta : -baseDelta * 0.7;

  if (actionType === 'like') entry.likes = Math.max(0, (entry.likes || 0) + (positive ? 1 : -1));
  if (actionType === 'comment') entry.comments = (entry.comments || 0) + 1;
  if (actionType === 'save') entry.saves = Math.max(0, (entry.saves || 0) + (positive ? 1 : -1));
  if (actionType === 'share') entry.shares = (entry.shares || 0) + 1;
  entry.lastTs = Date.now();

  telemetry.byReel[reelId] = entry;
  applyTelemetryDeltaToFeatures(reel, signedDelta);
  saveReelsTelemetry();

  // Dynamically re-rank upcoming unwatched Reels in queue based on updated interest profile
  rerankUpcomingReelsInPlace();
}

/**
 * Get the localStorage key for watched reels for a user
 */
function getWatchedReelsKey() {
  const me = AppState.currentUser?.username;
  return me ? `nexa_watched_reels_${me}` : 'nexa_watched_reels_anon';
}

/**
 * Load watched reels set from both localStorage and MySQL/Redis user profile
 */
function loadWatchedReelsSet() {
  const me = AppState.currentUser?.username || 'anon';
  const key = getWatchedReelsKey();
  const merged = new Set();

  try {
    const stored = localStorage.getItem(key);
    if (stored) {
      const arr = JSON.parse(stored);
      if (Array.isArray(arr)) {
        arr.forEach(id => {
          if (id) merged.add(String(id));
        });
      }
    }
  } catch {}

  // Merge server-side watchedReels persisted in MySQL/Redis Users/{me}
  const bundleUser = me !== 'anon' ? AppState.socialBundle?.usersMap?.get(me) : null;
  const serverWatched = bundleUser?.watchedReels || AppState.currentUser?.watchedReels;
  if (Array.isArray(serverWatched)) {
    serverWatched.forEach(id => {
      if (id) merged.add(String(id));
    });
  }

  watchedReelsSet = merged;
  watchedReelsOwner = me;

  try {
    localStorage.setItem(key, JSON.stringify([...watchedReelsSet]));
  } catch {}
}

/**
 * Save watched reels set to localStorage and sync to MySQL/Redis Users/{username}
 */
function saveWatchedReelsSet() {
  if (!watchedReelsSet) return;
  const key = getWatchedReelsKey();
  const list = [...watchedReelsSet];

  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch {}

  const owner = AppState.currentUser?.username;
  if (owner) {
    if (AppState.currentUser) {
      AppState.currentUser.watchedReels = list;
      try {
        localStorage.setItem('nexa_user', JSON.stringify(AppState.currentUser));
      } catch {}
    }
    const bundleUser = AppState.socialBundle?.usersMap?.get(owner);
    if (bundleUser) {
      bundleUser.watchedReels = list;
    }

    if (watchedPersistTimer) clearTimeout(watchedPersistTimer);
    watchedPersistTimer = setTimeout(() => {
      FirebaseService.update(`Users/${owner}`, { watchedReels: list }).catch(() => {});
    }, 150);
  }
}

/**
 * Check if a reel has been watched
 */
function isReelWatched(reelId) {
  const me = AppState.currentUser?.username || 'anon';
  if (!watchedReelsSet || watchedReelsOwner !== me) loadWatchedReelsSet();
  return watchedReelsSet.has(String(reelId));
}

/**
 * Mark a reel as watched
 */
function markReelAsWatched(reelId) {
  if (!reelId) return;
  const me = AppState.currentUser?.username || 'anon';
  if (!watchedReelsSet || watchedReelsOwner !== me) loadWatchedReelsSet();
  const strId = String(reelId);
  if (!watchedReelsSet.has(strId)) {
    watchedReelsSet.add(strId);
    saveWatchedReelsSet();
  }
}

/**
 * Parse publication timestamp from a reel object (prioritizing DD/MM/YYYY HH:mm:ss format)
 */
function parseReelDateMs(reel) {
  if (!reel) return 0;
  if (reel.created_at) {
    const str = String(reel.created_at).trim();
    // Match DD/MM/YYYY HH:mm:ss FIRST so V8 does not misinterpret DD/MM/YYYY as MM/DD/YYYY
    const dmhyMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/);
    if (dmhyMatch) {
      const [, day, month, year, hour = '0', min = '0', sec = '0'] = dmhyMatch;
      return new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(min), Number(sec)).getTime();
    }
    const ts = Date.parse(str);
    if (!isNaN(ts)) return ts;
  }
  if (reel.timestampMs) return Number(reel.timestampMs);
  if (reel.timestamp_ms) return Number(reel.timestamp_ms);
  return 0;
}

/**
 * Compare reels by date descending (newest first)
 */
function compareReelsByDateDesc(a, b) {
  const tsA = parseReelDateMs(a);
  const tsB = parseReelDateMs(b);
  return tsB - tsA;
}

/**
 * Build the user's multi-signal TikTok interest & relationship profile from:
 * 1. Explicit interactions across all posts/reels (shares, saves, comments, reactions/likes)
 * 2. Implicit Reels watch telemetry (watch duration, completion rate, loops/replays, fast skips < 2.4s)
 * 3. Active hashtag filter & social graph (following, followers, mutuals)
 */
function buildTikTokUserAffinityProfile() {
  const me = AppState.currentUser?.username || '';
  const posts = AppState.socialBundle?.posts || [];
  const commentsByPost = AppState.socialBundle?.commentsByPost;
  const followingSet = AppState.socialBundle?.followingSet || new Set();
  const followersSet = AppState.socialBundle?.followersSet || new Set();
  const telemetry = loadReelsTelemetry();

  const tagWeights = new Map();
  const wordWeights = new Map();
  const audioWeights = new Map();
  const creatorWeights = new Map();
  const audioUsageCounts = new Map();

  const addWeight = (map, key, delta) => {
    if (!key || !delta) return;
    map.set(key, (map.get(key) || 0) + delta);
  };

  // Seed from persisted implicit watch telemetry (loops, completions, watch time, fast skips)
  for (const [tag, w] of Object.entries(telemetry.tagWeights || {})) {
    addWeight(tagWeights, tag, Number(w) || 0);
  }
  for (const [word, w] of Object.entries(telemetry.wordWeights || {})) {
    addWeight(wordWeights, word, Number(w) || 0);
  }
  for (const [audio, w] of Object.entries(telemetry.audioWeights || {})) {
    addWeight(audioWeights, audio, Number(w) || 0);
  }
  for (const [creator, w] of Object.entries(telemetry.creatorWeights || {})) {
    addWeight(creatorWeights, creator, Number(w) || 0);
  }

  // Boost active hashtag if user clicked one
  if (AppState.activeHashtag) {
    const activeTag = String(AppState.activeHashtag).toLowerCase();
    addWeight(tagWeights, activeTag.startsWith('#') ? activeTag : `#${activeTag}`, 16);
  }

  // Scan social bundle posts for explicit interactions & trending sound popularity
  for (const p of posts) {
    if (!p) continue;
    const { hashtags, keywords, audioKey, isCustomAudio, creator } = extractReelFeatures(p);
    if (isCustomAudio && audioKey) {
      audioUsageCounts.set(audioKey, (audioUsageCounts.get(audioKey) || 0) + 1);
    }

    let explicitWeight = 0;
    if (p.isSaved) explicitWeight += 7.5;
    if (p.isLiked || p.myReaction) explicitWeight += 4.8;

    const flatComments = commentsByPost?.get(p.id) || [];
    let myComments = 0;
    for (const c of flatComments) {
      if (c && c.user === me) myComments++;
    }
    if (myComments > 0) {
      explicitWeight += Math.min(myComments, 3) * 6.0;
    }

    const teleEntry = p.id ? telemetry.byReel?.[String(p.id)] : null;
    if (teleEntry?.shares > 0) {
      explicitWeight += Math.min(teleEntry.shares, 2) * 8.5;
    }

    if (explicitWeight > 0) {
      for (const tag of hashtags) addWeight(tagWeights, tag, explicitWeight * 1.4);
      for (const kw of keywords.slice(0, 12)) addWeight(wordWeights, kw, explicitWeight * 0.65);
      if (audioKey) addWeight(audioWeights, audioKey, explicitWeight * (isCustomAudio ? 1.15 : 0.45));
      if (creator && creator !== me) addWeight(creatorWeights, creator, explicitWeight * 1.25);
    }
  }

  return {
    me,
    followingSet,
    followersSet,
    tagWeights,
    wordWeights,
    audioWeights,
    creatorWeights,
    audioUsageCounts,
    telemetryByReel: telemetry.byReel || {}
  };
}

/**
 * Compute TikTok-style recommendation score for a single Reel.
 * Combines:
 * 1. Personalized Watch-Time & Content Affinity (Hashtags, Keywords, Audio track, Creator watch retention vs fast-skip penalty)
 * 2. Viral Engagement Pool & Velocity (Shares * 6 + Saves * 5 + Comments * 4.5 + Likes * 1.5, weighted by hourly velocity)
 * 3. Social Graph & Relationship (Mutual friends, Followed creators, Followers)
 * 4. Freshness Decay (Smooth recency curve favoring newly published videos)
 * 5. Cold-Start / Exploration Boost (Surfacing high-quality unseen creators so the feed stays diverse)
 */
function scoreReelForTikTok(reel, profile, mode = 'foryou', nowMs = Date.now()) {
  if (!reel) return -Infinity;
  const { hashtags, keywords, audioKey, isCustomAudio, creator } = extractReelFeatures(reel);

  // 1. Content & Watch-Behavior Affinity (TikTok's primary personalization pillar)
  let tagScore = 0;
  for (const tag of hashtags) {
    tagScore += profile.tagWeights.get(tag) || 0;
  }
  let wordScore = 0;
  for (const kw of keywords) {
    wordScore += profile.wordWeights.get(kw) || 0;
  }
  const audioAffinity = (profile.audioWeights.get(audioKey) || 0) * (isCustomAudio ? 1.25 : 0.6);
  const creatorAffinity = profile.creatorWeights.get(creator) || 0;

  // Cap positive/negative affinity components smoothly so one signal doesn't saturate
  const topicAffinityScore = Math.max(-35, Math.min(75, tagScore * 2.2 + wordScore * 1.1));
  const soundAffinityScore = Math.max(-20, Math.min(40, audioAffinity * 1.8));
  const creatorBehaviorScore = Math.max(-40, Math.min(65, creatorAffinity * 1.9));

  // Per-video watch telemetry adjustment (if user previously looped or fast-skipped this exact video)
  const reelTele = profile.telemetryByReel[String(reel.id)];
  let perVideoBehaviorBonus = 0;
  if (reelTele) {
    if (reelTele.loops > 0) perVideoBehaviorBonus += Math.min(reelTele.loops, 3) * 8;
    if (reelTele.completions > 0) perVideoBehaviorBonus += 6;
    if (reelTele.fastSkips > 0 && !reel.isLiked && !reel.isSaved) {
      perVideoBehaviorBonus -= Math.min(reelTele.fastSkips, 3) * 18;
    }
  }

  const totalPersonalAffinity = topicAffinityScore + soundAffinityScore + creatorBehaviorScore + perVideoBehaviorBonus;

  // 2. Viral Engagement Quality & Velocity (TikTok completion/share/comment/save hierarchy)
  const likes = Math.max(0, Number(reel.likeCount) || 0);
  const comments = Math.max(0, Number(reel.commentCount) || 0);
  const shares = Math.max(0, Number(reel.shareCount) || 0);
  const savedBonus = reel.isSaved ? 5 : 0;

  // High-intent actions (share, comment, save) carry significantly higher weight than passive likes
  const weightedInteractions = (shares * 6.0) + (comments * 4.5) + savedBonus + (likes * 1.5);
  const ts = parseReelDateMs(reel);
  const ageHours = ts > 0 ? Math.max(0.5, (nowMs - ts) / 3600000) : 72;

  // Viral velocity (interactions per hour on a damped time denominator) + logarithmic volume
  const velocityRate = weightedInteractions / Math.pow(ageHours + 2, 0.68);
  const viralVolumeScore = Math.min(42, Math.log1p(weightedInteractions) * 9.5);
  const viralVelocityScore = Math.min(36, Math.log1p(velocityRate) * 12.5);
  const trendingSoundBonus = isCustomAudio
    ? Math.min(10, Math.max(0, (profile.audioUsageCounts.get(audioKey) || 1) - 1) * 3.5)
    : 0;
  const viralScore = viralVolumeScore + viralVelocityScore + trendingSoundBonus;

  // 3. Social Graph Signal
  const isMe = profile.me && creator === profile.me;
  const isFollowing = profile.followingSet.has(creator);
  const isFollower = profile.followersSet.has(creator);

  let socialScore = 0;
  if (mode === 'following') {
    // In "Đang Follow" tab: prioritize close/engaged followed creators and mutuals
    if (isFollowing && isFollower) socialScore = 36;
    else if (isFollowing) socialScore = 28;
    else if (isMe) socialScore = 20;
  } else {
    // In "Đề xuất (For You)" tab: TikTok prioritizes interest & viral quality first, with a calibrated social boost
    if (isMe && ageHours <= 2) socialScore = 35;
    else if (isFollowing && isFollower) socialScore = 18;
    else if (isFollowing) socialScore = 12;
    else if (isFollower) socialScore = 6;
  }

  // 4. Freshness & Recency Decay
  let freshnessScore = 0;
  if (ts > 0) {
    if (ageHours <= 3) freshnessScore = 34 - ageHours * 2;
    else if (ageHours <= 24) freshnessScore = 28 - ((ageHours - 3) / 21) * 10;
    else if (ageHours <= 72) freshnessScore = 18 - ((ageHours - 24) / 48) * 8;
    else if (ageHours <= 168) freshnessScore = 10 - ((ageHours - 72) / 96) * 6;
    else freshnessScore = Math.max(1, 4 * Math.exp(-(ageHours - 168) / 360));
  }

  // 5. Cold-Start Discovery / Exploration Bonus (for unfollowed creators with strong engagement)
  let explorationBonus = 0;
  if (mode === 'foryou' && !isFollowing && !isMe && creatorAffinity === 0 && weightedInteractions >= 6) {
    explorationBonus = Math.min(14, Math.log1p(weightedInteractions) * 3.8);
  }

  if (mode === 'following') {
    // Following feed weights: Freshness + Creator Affinity + Viral Engagement
    return (freshnessScore * 1.45) + (totalPersonalAffinity * 0.95) + (viralScore * 0.65) + socialScore;
  }

  // For You feed weights: Personal Interest & Watch Behavior + Viral Velocity/Quality + Freshness + Social + Discovery
  return (totalPersonalAffinity * 1.25) + (viralScore * 1.1) + (freshnessScore * 0.9) + socialScore + explorationBonus;
}

/**
 * TikTok Creator & Sound Diversity Interleaver:
 * Prevents consecutive videos from the exact same creator (and avoids clustering identical audio tracks back-to-back)
 * while preserving the highest-ranked order as closely as possible.
 */
function applyTikTokCreatorDiversity(sortedReels) {
  if (!Array.isArray(sortedReels) || sortedReels.length <= 2) {
    return Array.isArray(sortedReels) ? [...sortedReels] : [];
  }

  const remaining = [...sortedReels];
  const result = [];

  while (remaining.length > 0) {
    const prev1 = result[result.length - 1];
    const prev2 = result[result.length - 2];

    // Look ahead within a top candidate window to avoid placing the same creator back-to-back
    let chosenIdx = 0;
    if (prev1) {
      const windowLimit = Math.min(remaining.length, 8);
      let foundNonRepeating = -1;
      for (let i = 0; i < windowLimit; i++) {
        const candidate = remaining[i];
        const sameAsPrev1 = candidate.user && candidate.user === prev1.user;
        const sameAsPrev2 = prev2 && candidate.user && candidate.user === prev2.user;
        if (!sameAsPrev1 && !sameAsPrev2) {
          foundNonRepeating = i;
          break;
        }
      }
      if (foundNonRepeating === -1) {
        // Fallback: at least avoid immediate back-to-back (prev1) if possible
        for (let i = 0; i < remaining.length; i++) {
          if (!remaining[i].user || remaining[i].user !== prev1.user) {
            foundNonRepeating = i;
            break;
          }
        }
      }
      if (foundNonRepeating !== -1) {
        chosenIdx = foundNonRepeating;
      }
    }

    result.push(remaining.splice(chosenIdx, 1)[0]);
  }

  return result;
}

/**
 * Deduplicate and rank a list of Reels using the TikTok recommendation pipeline.
 */
function rankReelsTikTokStyle(rawReels, mode = 'foryou') {
  if (!Array.isArray(rawReels) || rawReels.length === 0) return [];

  // 1. Deduplicate by ID and by (user + videoUrl)
  const seenIds = new Set();
  const seenMediaKeys = new Set();
  const uniqueReels = [];

  for (const r of rawReels) {
    if (!r || !r.videoUrl) continue;
    const idKey = r.id ? String(r.id).trim() : '';
    if (idKey && seenIds.has(idKey)) continue;
    const mediaKey = `${r.user || ''}::${String(r.videoUrl).trim()}`;
    if (seenMediaKeys.has(mediaKey)) continue;

    if (idKey) seenIds.add(idKey);
    seenMediaKeys.add(mediaKey);
    uniqueReels.push(r);
  }

  if (uniqueReels.length <= 1) return uniqueReels;

  // 2. Score each candidate Reel against user's TikTok affinity profile
  const profile = buildTikTokUserAffinityProfile();
  const nowMs = Date.now();

  const scored = uniqueReels.map((reel, idx) => {
    const tiktokScore = scoreReelForTikTok(reel, profile, mode, nowMs);
    const ts = parseReelDateMs(reel);
    reel._tiktokScore = tiktokScore;
    return { reel, tiktokScore, ts, idx };
  });

  scored.sort((a, b) => {
    if (Math.abs(b.tiktokScore - a.tiktokScore) > 0.05) {
      return b.tiktokScore - a.tiktokScore;
    }
    if (b.ts !== a.ts) return b.ts - a.ts;
    return a.idx - b.idx;
  });

  // 3. Apply TikTok creator diversity spacing so the same creator doesn't appear back-to-back
  return applyTikTokCreatorDiversity(scored.map(s => s.reel));
}

/**
 * Partition reels into unwatched-first (top, ranked by TikTok algorithm with creator diversity)
 * and watched-below (bottom, ranked by TikTok score & recency).
 * When all videos in the feed have been watched, resets watched flags and starts a fresh TikTok-ranked cycle.
 */
function partitionReelsByWatched(reels, mode = currentReelFeed) {
  if (!reels || reels.length === 0) return { unwatched: [], watched: [], all: [] };

  const rankedAll = rankReelsTikTokStyle(reels, mode);
  const unwatched = [];
  const watched = [];

  for (const reel of rankedAll) {
    if (isReelWatched(reel.id)) {
      watched.push(reel);
    } else {
      unwatched.push(reel);
    }
  }

  // Apply creator diversity inside the unwatched queue and watched queue separately
  const diverseUnwatched = applyTikTokCreatorDiversity(unwatched);
  const diverseWatched = applyTikTokCreatorDiversity(watched);

  // If the user has watched EVERY video in this feed, start a fresh watch cycle ordered by TikTok ranking
  if (diverseUnwatched.length === 0 && diverseWatched.length > 0) {
    for (const r of diverseWatched) {
      watchedReelsSet.delete(String(r.id));
    }
    saveWatchedReelsSet();
    return { unwatched: diverseWatched, watched: [], all: [...diverseWatched] };
  }

  return {
    unwatched: diverseUnwatched,
    watched: diverseWatched,
    all: [...diverseUnwatched, ...diverseWatched]
  };
}

/**
 * Dynamically re-ranks the upcoming unseen Reels strictly beyond `maxReachedReelIndex` in real time
 * whenever the user exhibits strong feedback (like, comment, save, share, follow, or fast-skip/loop),
 * without altering the currently playing Reel or any Reel already visited in this session (`0 .. maxReachedReelIndex`).
 */
function rerankUpcomingReelsInPlace() {
  const lockEndIndex = Math.max(currentReelIndex, maxReachedReelIndex);
  if (!Array.isArray(reelsList) || reelsList.length <= lockEndIndex + 2) return;

  const lockedHead = reelsList.slice(0, lockEndIndex + 1);
  const upcomingTail = reelsList.slice(lockEndIndex + 1);

  const upcomingUnwatched = [];
  const upcomingWatched = [];
  for (const r of upcomingTail) {
    if (isReelWatched(r.id)) {
      upcomingWatched.push(r);
    } else {
      upcomingUnwatched.push(r);
    }
  }

  // Only re-rank genuinely unwatched upcoming candidates; keep watched tail in stable order
  if (upcomingUnwatched.length <= 1) return;

  const rerankedUnwatched = rankReelsTikTokStyle(upcomingUnwatched, currentReelFeed);

  // Ensure the very first upcoming video doesn't share the same creator as the last locked video if avoidable
  const lastLockedCreator = lockedHead[lockedHead.length - 1]?.user;
  if (lastLockedCreator && rerankedUnwatched.length > 1 && rerankedUnwatched[0]?.user === lastLockedCreator) {
    const swapIdx = rerankedUnwatched.findIndex(r => r.user !== lastLockedCreator);
    if (swapIdx > 0) {
      const [picked] = rerankedUnwatched.splice(swapIdx, 1);
      rerankedUnwatched.unshift(picked);
    }
  }

  reelsList = [...lockedHead, ...rerankedUnwatched, ...upcomingWatched];
}

async function prefetchMoreReelsIfNeeded() {
  if (isFetchingReelsPage || currentReelFeed !== 'foryou') return;
  if (totalReelsInDb > 0 && reelsListForYou.length >= totalReelsInDb) return;
  isFetchingReelsPage = true;
  try {
    const nextPage = loadedReelPage + 1;
    const pageData = await FirebaseService.fetchReelsPage?.(nextPage, 40);
    if (pageData && Array.isArray(pageData.items) && pageData.items.length > 0) {
      loadedReelPage = nextPage;
      totalReelsInDb = Number(pageData.total) || totalReelsInDb;
      const existingIds = new Set(reelsListForYou.map(r => r.id));
      const activeListIds = new Set(reelsList.map(r => r.id));
      for (const p of pageData.items) {
        if (!p || !p.id || p.id.startsWith('scale_reel_') || existingIds.has(p.id)) continue;
        existingIds.add(p.id);
        const bundlePost = AppState.socialBundle?.posts?.find(bp => bp.id === p.id);
        const bundleComments = AppState.socialBundle?.commentsByPost?.get(p.id);
        const mapped = {
          id: p.id,
          user: p.user,
          caption: p.caption || '',
          videoUrl: p.videoUrl,
          imageUrl: p.imageUrl || '',
          likeCount: bundlePost ? (Array.isArray(bundlePost.likes) ? bundlePost.likes.length : (bundlePost.likeCount || 0)) : (p.likeCount || 0),
          commentCount: bundleComments ? bundleComments.length : (bundlePost ? (bundlePost.totalCommentCount || 0) : (p.totalCommentCount || p.commentCount || 0)),
          shareCount: Math.max(0, Number(bundlePost?.shareCount ?? p.shareCount) || 0),
          audioTrack: p.audioTrack || `♫ Âm thanh gốc - @${p.user}`,
          created_at: p.created_at,
          isLiked: bundlePost ? Boolean(bundlePost.isLiked) : Boolean(p.isLiked),
          isSaved: bundlePost ? Boolean(bundlePost.isSaved) : Boolean(p.isSaved),
          location: p.location || ''
        };
        reelsListForYou.push(mapped);
        if (currentReelFeed === 'foryou' && !activeListIds.has(mapped.id)) {
          activeListIds.add(mapped.id);
          reelsList.push(mapped);
        }
      }
      if (currentReelFeed === 'foryou') {
        rerankUpcomingReelsInPlace();
      }
    }
  } catch {
    // Silent fallback if SQL pagination endpoint is unreachable
  } finally {
    isFetchingReelsPage = false;
  }
}

export function initReelsListeners() {
  // Previous/Next navigation buttons
  document.getElementById('reelPrevBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (currentReelIndex <= 0) return;
    navigateReel(-1);
  });
  document.getElementById('reelNextBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    navigateReel(1);
  });

  // TikTok-style top tabs
  document.getElementById('reelsTabForYou')?.addEventListener('click', () => {
    switchReelsFeed('foryou');
  });
  document.getElementById('reelsTabFollowing')?.addEventListener('click', () => {
    switchReelsFeed('following');
  });

  // Close in-frame 3-dots dropdown when clicking outside
  document.addEventListener('click', (e) => {
    document.querySelectorAll('.reel-more-dropdown.show').forEach(dropdown => {
      if (!dropdown.parentElement?.contains(e.target)) {
        dropdown.classList.remove('show');
        dropdown.parentElement?.querySelector('.reel-more-btn')?.classList.remove('open');
      }
    });
  });

  // Comments drawer close
  document.getElementById('tiktokDrawerCloseBtn')?.addEventListener('click', closeCommentsDrawer);
  document.getElementById('tiktokCommentForm')?.addEventListener('submit', handleTiktokCommentSubmit);

  // Quick emoji chips in comments drawer
  document.querySelectorAll('#tiktokCommentsDrawer .emoji-chip').forEach(chip => {
    chip.addEventListener('click', (e) => {
      e.stopPropagation();
      const emoji = chip.dataset.emoji || chip.textContent.trim();
      const input = document.getElementById('tiktokCommentInput');
      if (input) {
        input.value += emoji;
        input.focus();
      }
    });
  });

  // Wheel scroll & Touch swipe navigation on deck (registered once)
  const deck = document.getElementById('reelsDeck');
  if (deck) {
    deck.addEventListener('wheel', handleReelWheel, { passive: true });

    let touchStartY = 0;
    deck.addEventListener('touchstart', (e) => {
      touchStartY = e.touches[0].clientY;
    }, { passive: true });
    deck.addEventListener('touchend', (e) => {
      const deltaY = e.changedTouches[0].clientY - touchStartY;
      if (Math.abs(deltaY) > 50) {
        const dir = deltaY > 0 ? -1 : 1;
        if (dir < 0 && currentReelIndex <= 0) return;
        navigateReel(dir);
      }
    }, { passive: true });
  }

  // Keyboard navigation when in Reels tab
  window.addEventListener('keydown', handleReelsKeydown);
}

function handleReelsKeydown(e) {
  if (AppState.activeTab !== 'reels') return;
  const drawer = document.getElementById('tiktokCommentsDrawer');
  if (drawer && drawer.style.display !== 'none') return; // Don't handle when drawer is open

  if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
    e.preventDefault();
    if (currentReelIndex <= 0) return;
    navigateReel(-1);
  } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
    e.preventDefault();
    navigateReel(1);
  } else if (e.key === ' ' || e.key === 'k' || e.key === 'K') {
    e.preventDefault();
    togglePlayPause();
  } else if (e.key === 'm' || e.key === 'M') {
    e.preventDefault();
    toggleMute();
  } else if (e.key === 'l' || e.key === 'L') {
    e.preventDefault();
    triggerLikeOnCurrentReel();
  }
}

export function getActiveReelsList() {
  const posts = AppState.socialBundle?.posts || [];
  // Exclude synthetic scale_reel_* benchmark rows - only show real user content
  const candidateReels = posts
    .filter(p => p && p.videoUrl && (p.videoUrl.includes('.mp4') || p.videoUrl.includes('media/reels') || p.mediaType === 'video'))
    .filter(p => !p.id || !p.id.startsWith('scale_reel_')) // Filter out benchmark rows
    .map(p => ({
      id: p.id,
      user: p.user,
      caption: p.caption || '',
      videoUrl: p.videoUrl,
      imageUrl: p.imageUrl || '',
      likeCount: Array.isArray(p.likes) ? p.likes.length : (p.likeCount || 0),
      commentCount: (AppState.socialBundle?.commentsByPost?.get(p.id)?.length) ?? (p.totalCommentCount || 0),
      shareCount: Math.max(0, Number(p.shareCount) || 0),
      audioTrack: p.audioTrack || `♫ Âm thanh gốc - @${p.user}`,
      created_at: p.created_at,
      timestampMs: p.timestampMs || p.timestamp_ms,
      isLiked: p.isLiked,
      isSaved: p.isSaved,
      location: p.location || ''
    }));

  const videoPosts = rankReelsTikTokStyle(candidateReels, 'foryou');
  const followingCandidates = candidateReels.filter(p => AppState.socialBundle?.followingSet?.has(p.user));
  const followingPosts = rankReelsTikTokStyle(followingCandidates, 'following');

  return { videoPosts, followingPosts };
}

/**
 * Render empty state when no reels available
 */
function renderEmptyReelsState(message = 'Không có video nào') {
  const deck = document.getElementById('reelsDeck');
  if (!deck) return;

  // Pause and clear current video
  if (currentVideoEl) {
    currentVideoEl.pause();
    currentVideoEl = null;
  }

  // Close comments drawer if open
  closeCommentsDrawer();

  deck.innerHTML = `
    <div style="color: var(--text-muted); text-align: center; padding: 4rem 1rem;">
      <i data-lucide="film" style="width: 48px; height: 48px; margin-bottom: 1rem; color: #523BE0;"></i>
      <h3 style="font-size: 1.2rem; font-weight: 700; color: var(--text-primary); margin-bottom: 0.5rem;">
        ${message}
      </h3>
      <p style="font-size: 0.88rem;">
        ${currentReelFeed === 'following' ? 'Theo dõi thêm người để xem Reels của họ nhé!' : 'Hãy tải lên video đầu tiên!'}
      </p>
    </div>
  `;
  updateReelNavButtonsState();
  refreshIcons();
}

export function renderReelsView(preserveCurrent = false) {
  const deck = document.getElementById('reelsDeck');
  if (!deck) return;

  // Always sync watched state with localStorage + MySQL/Redis user record
  loadWatchedReelsSet();

  const { videoPosts, followingPosts } = getActiveReelsList();
  reelsListForYou = videoPosts;
  reelsListFollowing = followingPosts;

  const rawList = currentReelFeed === 'following' ? reelsListFollowing : reelsListForYou;

  // Background 6s poll while the user is actively watching a Reel:
  // sync post metadata in place without re-ordering the deck or restarting the video
  if (preserveCurrent && reelsList.length > 0 && deck.querySelector('.reel-card')) {
    const freshById = new Map(rawList.map(r => [r.id, r]));
    reelsList.forEach(item => {
      const fresh = freshById.get(item.id);
      if (fresh) {
        item.likeCount = fresh.likeCount;
        item.commentCount = fresh.commentCount;
        item.shareCount = fresh.shareCount;
        item.isLiked = fresh.isLiked;
        item.isSaved = fresh.isSaved;
        item.caption = fresh.caption;
      }
    });
    return;
  }

  // Fresh entry into Reels tab: flush any previous watch session and start at top of unwatched-first queue
  flushActiveReelWatchSession();
  currentReelIndex = 0;
  maxReachedReelIndex = 0;
  isReelTransitioning = false;

  // Apply TikTok-ranked unwatched-first (top) and watched (bottom) partition
  const { all } = partitionReelsByWatched(rawList, currentReelFeed);
  reelsList = all;

  if (reelsList.length === 0) {
    renderEmptyReelsState(currentReelFeed === 'following' ? 'Chưa có Reels nào từ người bạn theo dõi' : 'Chưa có Reels nào');
    return;
  }

  updateReelsTabsUI();
  renderCurrentReelCard();
  prefetchMoreReelsIfNeeded();
}

function switchReelsFeed(feed) {
  flushActiveReelWatchSession();
  currentReelFeed = feed;
  currentReelIndex = 0;
  maxReachedReelIndex = 0;
  isReelTransitioning = false;

  // Refresh the lists from socialBundle
  const { videoPosts, followingPosts } = getActiveReelsList();
  reelsListForYou = videoPosts;
  reelsListFollowing = followingPosts;

  const rawList = feed === 'following' ? reelsListFollowing : reelsListForYou;
  const { all } = partitionReelsByWatched(rawList, feed);
  reelsList = all;

  updateReelsTabsUI();

  if (reelsList.length === 0) {
    renderEmptyReelsState(feed === 'following' ? 'Chưa có Reels nào từ người bạn theo dõi' : 'Chưa có Reels nào');
    return;
  }

  renderCurrentReelCard();
}

function updateReelsTabsUI() {
  const forYouBtn = document.getElementById('reelsTabForYou');
  const followingBtn = document.getElementById('reelsTabFollowing');
  if (forYouBtn && followingBtn) {
    forYouBtn.classList.toggle('active', currentReelFeed === 'foryou');
    followingBtn.classList.toggle('active', currentReelFeed === 'following');
  }
}

/**
 * Syncs the Up/Down navigation button state:
 * The first video (index 0) is the top boundary of the Reels feed and must never allow scrolling backwards above it.
 */
function updateReelNavButtonsState() {
  const prevBtn = document.getElementById('reelPrevBtn');
  const nextBtn = document.getElementById('reelNextBtn');
  const atTopBoundary = reelsList.length === 0 || currentReelIndex <= 0;
  const noNext = reelsList.length <= 1;

  if (prevBtn) {
    prevBtn.disabled = atTopBoundary;
    prevBtn.classList.toggle('disabled', atTopBoundary);
    prevBtn.setAttribute('aria-disabled', String(atTopBoundary));
  }
  if (nextBtn) {
    nextBtn.disabled = noNext;
    nextBtn.classList.toggle('disabled', noNext);
    nextBtn.setAttribute('aria-disabled', String(noNext));
  }
}

function updateAutoScrollChip(root = document) {
  root.querySelectorAll('.reel-autoscroll-item').forEach(btn => {
    const pill = btn.querySelector('.reel-switch-pill');
    if (pill) {
      pill.classList.toggle('on', reelsAutoScroll);
    }
  });
}

function getSoundIconName() {
  if (reelsMuted || reelsVolume <= 0) return 'volume-x';
  if (reelsVolume < 0.5) return 'volume-1';
  return 'volume-2';
}

function applyVolumeVisual(slider) {
  if (!slider) return;
  const val = parseFloat(slider.value);
  const pct = Math.round((isNaN(val) ? 0 : val) * 100);
  slider.style.setProperty('--vol-pct', `${pct}%`);
  slider.setAttribute('aria-valuetext', `${pct}%`);
}

function updateReelsSoundIcon(root = document) {
  const iconName = getSoundIconName();
  root.querySelectorAll('.reel-sound-btn').forEach(btn => {
    btn.innerHTML = `<i data-lucide="${iconName}" style="width: 18px; height: 18px;"></i>`;
    btn.classList.toggle('is-muted', reelsMuted || reelsVolume <= 0);
  });
  root.querySelectorAll('.reel-volume-slider').forEach(slider => {
    slider.value = String(reelsMuted ? 0 : reelsVolume);
    applyVolumeVisual(slider);
  });
  refreshIcons();
}

function toggleMute() {
  if (reelsMuted || reelsVolume <= 0) {
    // Unmute: restore the level the user had before muting
    reelsMuted = false;
    reelsVolume = lastNonZeroVolume > 0 ? lastNonZeroVolume : 0.7;
  } else {
    // Mute: keep the current level so unmuting brings it back exactly
    lastNonZeroVolume = reelsVolume;
    reelsMuted = true;
  }
  if (currentVideoEl) {
    currentVideoEl.muted = reelsMuted;
    currentVideoEl.volume = reelsVolume;
  }
  updateReelsSoundIcon();
}

function togglePlayPause() {
  if (!currentVideoEl) return;
  const deck = document.getElementById('reelsDeck');
  const disc = deck?.querySelector('.reel-disc-wrapper');
  const playBadge = deck?.querySelector('.reel-center-play-badge');

  if (currentVideoEl.paused) {
    currentVideoEl.play().catch(() => {});
    if (disc) disc.classList.remove('paused');
    if (playBadge) playBadge.classList.remove('show');
  } else {
    currentVideoEl.pause();
    if (disc) disc.classList.add('paused');
    if (playBadge) playBadge.classList.add('show');
    setTimeout(() => playBadge?.classList?.remove('show'), 700);
  }
}

async function triggerLikeOnCurrentReel() {
  const deck = document.getElementById('reelsDeck');
  const likeBtn = deck?.querySelector('.reel-action-unit.like-unit');
  if (likeBtn) {
    likeBtn.click();
  }
}

export function renderCurrentReelCard() {
  const deck = document.getElementById('reelsDeck');
  if (!deck || reelsList.length === 0) return;

  const reel = reelsList[currentReelIndex];
  const me = AppState.currentUser?.username;
  const author = AppState.socialBundle?.usersMap?.get(reel.user) || { username: reel.user, name: reel.user, AvatarUrl: reel.imageUrl || '' };
  const isFollowing = AppState.socialBundle?.followingSet?.has(reel.user);
  const isMyReel = reel.user === me;

  deck.innerHTML = `
    <div class="reel-card active">
      ${buildReelCardHTML(reel, author, isFollowing, isMyReel)}
    </div>
  `;

  // Bind avatars
  const avatarTargets = deck.querySelectorAll('.reel-author-avatar, .reel-creator-avatar, .reel-disc-img');
  avatarTargets.forEach(img => {
    const username = img.dataset.username;
    const u = AppState.socialBundle?.usersMap?.get(username) || { username, AvatarUrl: '' };
    bindAvatar(img, u);
  });

  // Setup video
  const video = deck.querySelector('#reelActiveVideo');
  currentVideoEl = video;

  // Mark this reel as watched, lock its index into session history, and start TikTok watch telemetry session
  if (currentReelIndex > maxReachedReelIndex) {
    maxReachedReelIndex = currentReelIndex;
  }
  markReelAsWatched(reel.id);
  startReelWatchSession(reel);

  // Play video (auto-play with fallback to muted)
  video.loop = false;
  video.volume = reelsVolume;
  video.muted = reelsMuted;
  video.play().catch(() => {
    video.muted = true;
    reelsMuted = true;
    updateReelsSoundIcon(deck);
    video.play().catch(() => {});
  });

  // Click to play/pause
  const viewport = deck.querySelector('#reelMediaViewport');
  viewport.addEventListener('click', handleReelClick);

  // Double-tap to like (heart burst)
  viewport.addEventListener('dblclick', handleReelDoubleClick);

  // Scrubber interaction
  setupReelScrubber(video);

  // Video ended - auto advance when auto-scroll is enabled, or loop current video when disabled
  video.addEventListener('ended', () => {
    updateActiveReelWatchProgress(video, true);
    if (reelsAutoScroll && reelsList.length > 1) {
      navigateReel(1);
    } else {
      video.currentTime = 0;
      video.play().catch(() => {});
    }
  });

  // Video timeupdate for progress bar & TikTok watch retention tracking
  video.addEventListener('timeupdate', () => {
    updateActiveReelWatchProgress(video, false);
    const progress = deck.querySelector('#reelScrubberProgress');
    const tooltip = deck.querySelector('#reelScrubberTooltip');
    if (progress && video.duration) {
      const pct = (video.currentTime / video.duration) * 100;
      progress.style.width = `${pct}%`;
    }
    if (tooltip && video.duration) {
      tooltip.textContent = `${formatSeconds(video.currentTime)} / ${formatSeconds(video.duration)}`;
    }
  });

  // Action buttons
  setupReelActions(deck, reel, author);
  updateReelNavButtonsState();

  refreshIcons();
}

function handleReelClick(e) {
  if (!currentVideoEl) return;
  const deck = document.getElementById('reelsDeck');
  const disc = deck?.querySelector('.reel-disc-wrapper');
  const playBadge = deck?.querySelector('.reel-center-play-badge');

  if (currentVideoEl.paused) {
    currentVideoEl.play().catch(() => {});
    if (disc) disc.classList.remove('paused');
    if (playBadge) playBadge.classList.remove('show');
  } else {
    currentVideoEl.pause();
    if (disc) disc.classList.add('paused');
    if (playBadge) playBadge.classList.add('show');
    setTimeout(() => playBadge?.classList?.remove('show'), 700);
  }
}

function handleReelDoubleClick(e) {
  const deck = document.getElementById('reelsDeck');
  if (!deck || !currentVideoEl) return;

  const rect = deck.querySelector('.reel-media-viewport').getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;

  // Create heart burst
  const heart = document.createElement('div');
  heart.className = 'tiktok-heart-burst';
  heart.innerHTML = `
    <svg viewBox="0 0 24 24" fill="url(#heartGradient)">
      <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
    </svg>
  `;
  heart.style.left = `${x}px`;
  heart.style.top = `${y}px`;
  deck.querySelector('.reel-card').appendChild(heart);

  setTimeout(() => heart.remove(), 900);

  // Auto-like if not already liked
  const currentReel = reelsList[currentReelIndex];
  if (currentReel && !currentReel.isLiked) {
    const likeBtn = deck.querySelector('.reel-action-unit.like-unit');
    if (likeBtn) likeBtn.click();
  }
}

function handleReelWheel(e) {
  if (reelsWheelCooldown) return;
  if (Math.abs(e.deltaY) > 30) {
    const dir = e.deltaY > 0 ? 1 : -1;
    // Block scrolling upwards on the first video (top boundary of Reels feed)
    if (dir < 0 && currentReelIndex <= 0) return;
    reelsWheelCooldown = true;
    navigateReel(dir);
    setTimeout(() => { reelsWheelCooldown = false; }, 350);
  }
}

function setupReelScrubber(video) {
  const card = video?.closest('.reel-card') || document;
  const container = card.querySelector('#reelScrubberContainer');
  if (!container || !video) return;

  container.addEventListener('click', (e) => {
    const rect = container.getBoundingClientRect();
    const pct = (e.clientX - rect.left) / rect.width;
    if (video.duration) {
      video.currentTime = pct * video.duration;
    }
  });
}

function setupReelActions(deck, reel, author) {
  // In-frame Top-Left Sound Mute/Unmute button
  const soundBtn = deck.querySelector('.reel-sound-btn');
  soundBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMute();
  });

  // In-frame Top-Left Volume Slider (smooth 1% steps with a filled progress track)
  const volumeSlider = deck.querySelector('.reel-volume-slider');
  volumeSlider?.addEventListener('click', (e) => {
    e.stopPropagation();
  });
  volumeSlider?.addEventListener('input', (e) => {
    e.stopPropagation();
    const val = parseFloat(volumeSlider.value);
    reelsVolume = isNaN(val) ? 1.0 : Math.max(0, Math.min(1, val));
    reelsMuted = reelsVolume <= 0;
    if (reelsVolume > 0) lastNonZeroVolume = reelsVolume;
    if (currentVideoEl) {
      currentVideoEl.volume = reelsVolume;
      currentVideoEl.muted = reelsMuted;
    }
    applyVolumeVisual(volumeSlider);
    const iconName = getSoundIconName();
    document.querySelectorAll('.reel-sound-btn').forEach(btn => {
      btn.innerHTML = `<i data-lucide="${iconName}" style="width: 18px; height: 18px;"></i>`;
      btn.classList.toggle('is-muted', reelsMuted);
    });
    refreshIcons();
  });

  // In-frame Top-Right 3-Dots More Menu Button
  const moreBtn = deck.querySelector('.reel-more-btn');
  const moreDropdown = deck.querySelector('.reel-more-dropdown');
  moreBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!moreDropdown) return;
    const isOpening = !moreDropdown.classList.contains('show');
    moreDropdown.classList.toggle('show', isOpening);
    moreBtn.classList.toggle('open', isOpening);
  });

  // Auto-scroll toggle item inside 3-Dots Menu
  const autoScrollItem = deck.querySelector('.reel-autoscroll-item');
  autoScrollItem?.addEventListener('click', (e) => {
    e.stopPropagation();
    reelsAutoScroll = !reelsAutoScroll;
    updateAutoScrollChip();
    showToast(reelsAutoScroll ? 'Đã bật tự động lướt video' : 'Đã tắt tự động lướt video', 'info');
  });

  // Like button
  const likeBtn = deck.querySelector('.reel-action-unit.like-unit');
  likeBtn?.addEventListener('click', async (e) => {
    e.stopPropagation();
    reel.isLiked = !reel.isLiked;
    reel.likeCount = (reel.likeCount || 0) + (reel.isLiked ? 1 : -1);

    likeBtn.classList.toggle('liked', reel.isLiked);
    const icon = likeBtn.querySelector('svg, i');
    if (icon) {
      icon.style.fill = reel.isLiked ? '#f43f5e' : '';
      icon.style.color = reel.isLiked ? '#f43f5e' : '';
    }
    const countEl = likeBtn.querySelector('.reel-action-count');
    if (countEl) countEl.textContent = formatCompactNumber(reel.likeCount);

    // Sync with MySQL 8.0 + Redis
    if (reel.id && !reel.id.startsWith('reel_sample_')) {
      const targetPost = AppState.socialBundle?.posts?.find(p => p.id === reel.id);
      if (targetPost) {
        await togglePostReaction(targetPost, reel.isLiked ? '❤️' : null);
        reel.isLiked = targetPost.isLiked;
        reel.likeCount = targetPost.likeCount;
        if (countEl) countEl.textContent = formatCompactNumber(reel.likeCount);
      }
    }
    recordReelExplicitFeedback(reel, 'like', reel.isLiked);
  });

  // Comment button - toggles the drawer: first click opens it, second click closes it
  const commentBtn = deck.querySelector('.reel-action-unit.comment-unit');
  const drawerOpen = isCommentsDrawerOpen();
  commentBtn?.classList.toggle('active', drawerOpen);
  commentBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (isCommentsDrawerOpen()) {
      closeCommentsDrawer();
      commentBtn.classList.remove('active');
    } else {
      openCommentsDrawer(reel, author);
      commentBtn.classList.add('active');
    }
  });

  // Save/Bookmark button
  const saveBtn = deck.querySelector('.reel-action-unit.save-unit');
  saveBtn?.addEventListener('click', async (e) => {
    e.stopPropagation();
    reel.isSaved = !reel.isSaved;
    saveBtn.classList.toggle('saved', reel.isSaved);
    const icon = saveBtn.querySelector('svg, i');
    if (icon) {
      icon.style.fill = reel.isSaved ? '#eab308' : '';
      icon.style.color = reel.isSaved ? '#eab308' : '';
    }

    let syncedWithStore = false;
    if (reel.id && !reel.id.startsWith('reel_sample_')) {
      const targetPost = AppState.socialBundle?.posts?.find(p => p.id === reel.id);
      if (targetPost) {
        await toggleSavePost(targetPost);
        syncedWithStore = true;
      }
    }
    if (!syncedWithStore) {
      showToast(reel.isSaved ? 'Đã lưu vào bộ sưu tập!' : 'Đã bỏ lưu', 'info');
    }
    recordReelExplicitFeedback(reel, 'save', reel.isSaved);
  });

  // Share button (increments share count and copies link)
  const shareBtn = deck.querySelector('.reel-action-unit.share-unit');
  shareBtn?.addEventListener('click', async (e) => {
    e.stopPropagation();
    shareBtn.classList.add('shared');
    const shareUrl = `${window.location.origin}/#reels=${reel.id}`;
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    const nextShares = await incrementPostShareCount(reel);
    const shareCountEl = shareBtn.querySelector('.reel-action-count');
    if (shareCountEl) shareCountEl.textContent = formatCompactNumber(nextShares);
    recordReelExplicitFeedback(reel, 'share', true);
    showToast('Đã sao chép liên kết! 🔗', 'success');
  });

  // Spinning vinyl disc button (toggles audio mute/unmute on click)
  const vinylDisc = deck.querySelector('#reelVinylDisc');
  vinylDisc?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMute();
  });

  // Follow state is toggled in place so the video keeps playing instead of
  // re-rendering the whole deck (which would restart playback).
  const followBtn = deck.querySelector('.reel-follow-btn');
  const creatorBadge = deck.querySelector('.reel-creator-follow-badge');

  const paintFollowState = (following) => {
    if (followBtn) {
      followBtn.classList.toggle('following', following);
      followBtn.textContent = following ? 'Đang theo dõi' : 'Theo dõi';
    }
    if (creatorBadge) {
      creatorBadge.classList.toggle('following', following);
      creatorBadge.textContent = following ? '✓' : '+';
      creatorBadge.title = following ? 'Đang theo dõi' : 'Theo dõi';
    }
  };

  const handleFollowToggle = async (e) => {
    e.stopPropagation();
    const currentlyFollowing = followBtn
      ? followBtn.classList.contains('following')
      : (creatorBadge
          ? creatorBadge.classList.contains('following')
          : Boolean(AppState.socialBundle?.followingSet?.has(reel.user)));
    const nextFollowing = !currentlyFollowing;
    paintFollowState(nextFollowing);
    try {
      await toggleFollowUser(reel.user);
      if (nextFollowing) {
        AppState.socialBundle?.followingSet?.add(reel.user);
      } else {
        AppState.socialBundle?.followingSet?.delete(reel.user);
      }
      paintFollowState(nextFollowing);
      recordReelExplicitFeedback(reel, 'follow', nextFollowing);
    } catch {
      paintFollowState(currentlyFollowing);
    }
  };

  followBtn?.addEventListener('click', handleFollowToggle);
  creatorBadge?.addEventListener('click', handleFollowToggle);

  // Caption expand/collapse
  const captionToggle = deck.querySelector('.reel-caption-more-btn');
  const captionText = deck.querySelector('.reel-caption-text');
  captionToggle?.addEventListener('click', (e) => {
    e.stopPropagation();
    captionText.classList.toggle('expanded');
    captionToggle.textContent = captionText.classList.contains('expanded') ? 'Ẩn bớt' : '...Thêm';
  });

  // Author avatar click -> profile
  const authorTriggers = deck.querySelectorAll('.reel-author-avatar, .reel-creator-avatar, .reel-author-name');
  authorTriggers.forEach(trig => {
    trig.style.cursor = 'pointer';
    trig.addEventListener('click', (e) => {
      e.stopPropagation();
      AppState.viewedProfileUsername = reel.user;
      switchTab('profile');
    });
  });
}

export function openCommentsDrawer(reel, author) {
  const drawer = document.getElementById('tiktokCommentsDrawer');
  const listEl = document.getElementById('tiktokDrawerCommentList');
  const countEl = document.getElementById('tiktokDrawerCommentCount');
  const titleEl = document.getElementById('tiktokDrawerTitleText');
  const stageWrapper = document.getElementById('reelsStageWrapper');
  const viewReels = document.getElementById('viewReels');

  if (!drawer || !listEl) return;

  if (stageWrapper) {
    stageWrapper.classList.add('with-comments');
  }
  if (viewReels) {
    viewReels.classList.add('comments-open');
  }

  // Get comments for this reel
  const comments = AppState.socialBundle?.commentsByPost?.get(reel.id) || [];
  reel.commentCount = comments.length;
  const deckCommentCountEl = document.querySelector('.reel-action-unit.comment-unit .reel-action-count');
  if (deckCommentCountEl) deckCommentCountEl.textContent = formatCompactNumber(comments.length);

  if (titleEl) titleEl.textContent = 'Bình luận';
  if (countEl) countEl.textContent = `(${formatCompactNumber(comments.length)})`;

  if (comments.length === 0) {
    listEl.innerHTML = `
      <div style="color: var(--text-muted); text-align: center; padding: 2.5rem 1rem; font-size: 0.88rem;">
        <i data-lucide="message-circle" style="width: 32px; height: 32px; opacity: 0.4; margin: 0 auto 0.75rem; display: block;"></i>
        Chưa có bình luận nào. Hãy là người đầu tiên!
      </div>
    `;
  } else {
    listEl.innerHTML = comments.slice(0, 50).map((c, idx) => {
      const commenter = AppState.socialBundle?.usersMap?.get(c.user);
      const isVerified = commenter?.isVerified;
      const likeCount = c.likeCount !== undefined ? c.likeCount : (c.likes || 0);
      const isLiked = !!c.isLiked;

      return `
        <div class="tiktok-comment-item" data-comment-idx="${idx}">
          <img class="tiktok-comment-avatar" data-username="${escapeHtml(c.user)}" />
          <div class="tiktok-comment-content">
            <div class="tiktok-comment-user">
              <span>@${escapeHtml(c.user)}</span>
              ${isVerified ? '<span class="reel-verified-badge" style="width:13px;height:13px;font-size:8px;">✓</span>' : ''}
            </div>
            <div class="tiktok-comment-text">${escapeHtml(c.comment || c.content || '')}</div>
            <div class="tiktok-comment-meta">
              <span class="tiktok-comment-time">${relativeTime(c.created_at || c.timestamp || new Date().toISOString())}</span>
              <button type="button" class="tiktok-comment-reply-btn" data-reply-to="${escapeHtml(c.user)}">Trả lời</button>
            </div>
          </div>
          <button type="button" class="tiktok-comment-heart-btn ${isLiked ? 'liked' : ''}" data-comment-idx="${idx}" title="Thích bình luận">
            <i data-lucide="heart" class="comment-heart-icon" style="width: 16px; height: 16px; ${isLiked ? 'fill: #f43f5e; color: #f43f5e;' : ''}"></i>
            <span class="comment-heart-count">${likeCount}</span>
          </button>
        </div>
      `;
    }).join('');

    // Bind avatars
    listEl.querySelectorAll('.tiktok-comment-avatar').forEach(img => {
      const username = img.dataset.username;
      const u = AppState.socialBundle?.usersMap?.get(username) || { username, AvatarUrl: '' };
      bindAvatar(img, u);
    });

    // Bind Reply buttons
    listEl.querySelectorAll('.tiktok-comment-reply-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const replyUser = btn.dataset.replyTo;
        const input = document.getElementById('tiktokCommentInput');
        if (input && replyUser) {
          input.value = `@${replyUser} `;
          input.focus();
        }
      });
    });

    // Bind Comment Like buttons
    listEl.querySelectorAll('.tiktok-comment-heart-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.dataset.commentIdx, 10);
        const comment = comments[idx];
        if (!comment) return;

        comment.isLiked = !comment.isLiked;
        comment.likeCount = (comment.likeCount !== undefined ? comment.likeCount : 0) + (comment.isLiked ? 1 : -1);
        if (comment.likeCount < 0) comment.likeCount = 0;

        btn.classList.toggle('liked', comment.isLiked);
        const countSpan = btn.querySelector('.comment-heart-count');
        const heartIcon = btn.querySelector('.comment-heart-icon');
        if (countSpan) countSpan.textContent = comment.likeCount;
        if (heartIcon) {
          heartIcon.style.fill = comment.isLiked ? '#f43f5e' : '';
          heartIcon.style.color = comment.isLiked ? '#f43f5e' : '';
        }
      });
    });
  }

  drawer.style.display = 'flex';
  refreshIcons();
}

function isCommentsDrawerOpen() {
  const drawer = document.getElementById('tiktokCommentsDrawer');
  return !!drawer && drawer.style.display !== 'none';
}

export function closeCommentsDrawer() {
  const drawer = document.getElementById('tiktokCommentsDrawer');
  if (drawer) drawer.style.display = 'none';
  const stageWrapper = document.getElementById('reelsStageWrapper');
  if (stageWrapper) stageWrapper.classList.remove('with-comments');
  const viewReels = document.getElementById('viewReels');
  if (viewReels) viewReels.classList.remove('comments-open');
  document.querySelectorAll('.reel-action-unit.comment-unit.active').forEach(btn => btn.classList.remove('active'));
}

async function handleTiktokCommentSubmit(e) {
  e.preventDefault();
  const input = document.getElementById('tiktokCommentInput');
  const commentText = input?.value.trim();
  if (!commentText) return;

  const me = AppState.currentUser?.username;
  if (!me) {
    showToast('Vui lòng đăng nhập để bình luận!', 'error');
    return;
  }

  const currentReel = reelsList[currentReelIndex];
  if (!currentReel) return;

  try {
    const commentId = `c_${Date.now()}`;
    const commentData = {
      id: commentId,
      postId: currentReel.id,
      user: me,
      comment: commentText,
      content: commentText,
      parent_id: null,
      created_at: new Date().toISOString(),
      likeCount: 0,
      isLiked: false
    };

    // Optimistic UI update
    if (!AppState.socialBundle.commentsByPost) {
      AppState.socialBundle.commentsByPost = new Map();
    }
    let postComments = AppState.socialBundle.commentsByPost.get(currentReel.id);
    if (!postComments) {
      postComments = [];
      AppState.socialBundle.commentsByPost.set(currentReel.id, postComments);
    }
    postComments.unshift(commentData);
    currentReel.commentCount = postComments.length;

    const targetPost = AppState.socialBundle?.posts?.find(p => p.id === currentReel.id);
    if (targetPost) {
      if (!Array.isArray(targetPost.comments)) targetPost.comments = [];
      targetPost.comments.push({ ...commentData, children: [] });
      targetPost.totalCommentCount = postComments.length;
    }

    // Update comment count on deck
    const commentCountEl = document.querySelector('.reel-action-unit.comment-unit .reel-action-count');
    if (commentCountEl) commentCountEl.textContent = formatCompactNumber(currentReel.commentCount);

    await FirebaseService.set(`comments/${commentId}`, commentData);
    input.value = '';
    recordReelExplicitFeedback(currentReel, 'comment', true);
    showToast('Đã gửi bình luận! 💬', 'success');

    // Refresh comments drawer
    openCommentsDrawer(currentReel, AppState.socialBundle?.usersMap?.get(currentReel.user));
    renderSuggestions();
  } catch (err) {
    showToast('Lỗi gửi bình luận: ' + err.message, 'error');
  }
}

export function navigateReel(delta) {
  if (reelsList.length === 0 || isReelTransitioning) return;

  // Hard boundary at index 0: never allow scrolling/navigating backwards above the first video
  if (delta < 0 && currentReelIndex <= 0) {
    updateReelNavButtonsState();
    return;
  }

  const deck = document.getElementById('reelsDeck');
  if (!deck) return;

  const currentCard = deck.querySelector('.reel-card');
  if (!currentCard) {
    // First load - just render normally
    currentReelIndex = Math.max(0, currentReelIndex + delta);
    if (currentReelIndex >= reelsList.length) currentReelIndex = 0;
    renderCurrentReelCard();
    return;
  }

  // Lock to prevent concurrent transitions
  isReelTransitioning = true;

  // Pause current video & flush TikTok watch retention telemetry
  if (currentVideoEl) {
    updateActiveReelWatchProgress(currentVideoEl, false);
    currentVideoEl.pause();
    currentVideoEl.currentTime = 0;
  }
  const sessionOutcome = flushActiveReelWatchSession();
  // Only dynamically re-rank upcoming unwatched Reels when advancing forward past the furthest
  // reached frontier (`currentReelIndex >= maxReachedReelIndex`). When scrolling back down through
  // already-visited videos (`currentReelIndex < maxReachedReelIndex`), keep the exact sequence intact.
  if (delta > 0 && currentReelIndex >= maxReachedReelIndex && sessionOutcome && (sessionOutcome.fastSkipped || sessionOutcome.completed)) {
    rerankUpcomingReelsInPlace();
  }

  // Calculate new index (upward navigation stops at 0; downward cycles after reaching end)
  let newIndex = currentReelIndex + delta;
  if (newIndex < 0) {
    isReelTransitioning = false;
    updateReelNavButtonsState();
    return;
  }
  if (newIndex >= reelsList.length) {
    reelsList = partitionReelsByWatched(reelsList, currentReelFeed).all;
    newIndex = 0;
    maxReachedReelIndex = 0;
  }

  // Determine slide direction for CSS classes
  const isGoingDown = delta > 0; // scrolling down = next reel
  const outgoingClass = isGoingDown ? 'slide-out-up' : 'slide-out-down';
  const incomingClass = isGoingDown ? 'incoming-from-bottom' : 'incoming-from-top';

  // Store current card reference and add transition class
  currentCard.classList.remove('active');
  currentCard.classList.add(outgoingClass);

  // Render the new card with incoming class, then animate it in
  currentReelIndex = newIndex;
  if (currentReelIndex > maxReachedReelIndex) {
    maxReachedReelIndex = currentReelIndex;
  }
  updateReelNavButtonsState();
  if (currentReelIndex >= reelsList.length - 8) {
    prefetchMoreReelsIfNeeded();
  }

  const reel = reelsList[currentReelIndex];
  const me = AppState.currentUser?.username;
  const author = AppState.socialBundle?.usersMap?.get(reel.user) || { username: reel.user, name: reel.user, AvatarUrl: reel.imageUrl || '' };
  const isFollowing = AppState.socialBundle?.followingSet?.has(reel.user);
  const isMyReel = reel.user === me;

  // Build new card HTML
  const newCard = document.createElement('div');
  newCard.className = `reel-card ${incomingClass}`;
  newCard.innerHTML = buildReelCardHTML(reel, author, isFollowing, isMyReel);
  deck.appendChild(newCard);

  // Bind avatars for new card
  const avatarTargets = newCard.querySelectorAll('.reel-author-avatar, .reel-creator-avatar, .reel-disc-img');
  avatarTargets.forEach(img => {
    const username = img.dataset.username;
    const u = AppState.socialBundle?.usersMap?.get(username) || { username, AvatarUrl: '' };
    bindAvatar(img, u);
  });

  // Setup video for new card
  const video = newCard.querySelector('#reelActiveVideo');
  currentVideoEl = video;
  video.loop = false;
  video.volume = reelsVolume;
  video.muted = reelsMuted;

  // Mark as watched & start TikTok watch telemetry session
  markReelAsWatched(reel.id);
  startReelWatchSession(reel);

  video.play().catch(() => {
    video.muted = true;
    reelsMuted = true;
    updateReelsSoundIcon(newCard);
    video.play().catch(() => {});
  });

  // Setup click/double-click handlers
  const viewport = newCard.querySelector('#reelMediaViewport');
  viewport.addEventListener('click', handleReelClick);
  viewport.addEventListener('dblclick', handleReelDoubleClick);

  // Setup scrubber
  setupReelScrubber(video);

  // Video events
  video.addEventListener('ended', () => {
    updateActiveReelWatchProgress(video, true);
    if (reelsAutoScroll && reelsList.length > 1) {
      navigateReel(1);
    } else {
      video.currentTime = 0;
      video.play().catch(() => {});
    }
  });
  video.addEventListener('timeupdate', () => {
    updateActiveReelWatchProgress(video, false);
    const progress = newCard.querySelector('#reelScrubberProgress');
    const tooltip = newCard.querySelector('#reelScrubberTooltip');
    if (progress && video.duration) {
      progress.style.width = `${(video.currentTime / video.duration) * 100}%`;
    }
    if (tooltip && video.duration) {
      tooltip.textContent = `${formatSeconds(video.currentTime)} / ${formatSeconds(video.duration)}`;
    }
  });

  // Setup action buttons
  setupReelActions(newCard, reel, author);

  // Trigger slide-in animation on next frame
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      newCard.classList.add('sliding-in');
      newCard.classList.remove(incomingClass);
    });
  });

  // After animation completes, cleanup old card and finalize new
  setTimeout(() => {
    currentCard?.remove();
    newCard.classList.remove('sliding-in');
    newCard.classList.add('active');

    refreshIcons();

    // Update comments drawer if open (for new reel)
    const drawer = document.getElementById('tiktokCommentsDrawer');
    if (drawer && drawer.style.display !== 'none') {
      openCommentsDrawer(reel, author);
    }

    isReelTransitioning = false;
  }, 400);
}

// Build reel card inner HTML string (extracted for reuse in transitions & render)
function buildReelCardHTML(reel, author, isFollowing, isMyReel) {
  const soundIcon = getSoundIconName();
  const sliderVal = reelsMuted ? 0 : reelsVolume;
  return `
    <!-- Video Viewport with Click Handler -->
    <div class="reel-media-viewport" id="reelMediaViewport">
      <video id="reelActiveVideo" src="${escapeHtml(reel.videoUrl)}" ${reel.imageUrl ? `poster="${escapeHtml(reel.imageUrl)}"` : ''} preload="auto" playsinline ${reelsMuted ? 'muted' : ''} style="width: 100%; height: 100%; object-fit: contain; background: #000;"></video>
    </div>

    <!-- Gradient Overlay -->
    <div class="reel-overlay-gradient"></div>

    <!-- In-Frame Top Controls: Sound/Volume (Left) & 3-Dots More Menu (Right) -->
    <div class="reel-top-controls">
      <div class="reel-sound-control" title="Bật/tắt & điều chỉnh âm lượng">
        <button type="button" class="reel-frame-icon-btn reel-sound-btn" aria-label="Bật hoặc tắt âm thanh">
          <i data-lucide="${soundIcon}" style="width: 18px; height: 18px;"></i>
        </button>
        <div class="reel-volume-slider-wrap">
          <input type="range" class="reel-volume-slider" min="0" max="1" step="0.01" value="${sliderVal}" style="--vol-pct: ${Math.round(sliderVal * 100)}%;" aria-label="Điều chỉnh âm lượng" aria-valuetext="${Math.round(sliderVal * 100)}%" />
        </div>
      </div>

      <div class="reel-more-wrapper">
        <button type="button" class="reel-frame-icon-btn reel-more-btn" title="Tùy chọn khác" aria-label="Tùy chọn khác">
          <i data-lucide="more-horizontal" style="width: 19px; height: 19px;"></i>
        </button>
        <div class="reel-more-dropdown">
          <button type="button" class="reel-more-item reel-autoscroll-item">
            <div class="reel-more-item-left">
              <i data-lucide="chevrons-down" style="width: 17px; height: 17px; color: #523BE0;"></i>
              <span>Tự động lướt video</span>
            </div>
            <span class="reel-switch-pill ${reelsAutoScroll ? 'on' : ''}"></span>
          </button>
        </div>
      </div>
    </div>

    <!-- Center Play/Pause Badge -->
    <div class="reel-center-play-badge" id="reelCenterPlayBadge">
      <i data-lucide="play" style="width: 32px; height: 32px; fill: #fff;"></i>
    </div>

    <!-- TikTok-style Right Actions Stack -->
    <div class="reel-actions-stack">
      <!-- Creator Avatar with Follow Badge -->
      <div class="reel-action-creator">
        <img class="reel-creator-avatar" data-username="${escapeHtml(reel.user)}" />
        <button type="button" class="reel-creator-follow-badge ${isFollowing ? 'following' : ''}" data-creator="${escapeHtml(reel.user)}" title="${isFollowing ? 'Đang theo dõi' : 'Theo dõi'}">${isFollowing ? '✓' : '+'}</button>
      </div>

      <!-- Like Button -->
      <button type="button" class="reel-action-unit like-unit ${reel.isLiked ? 'liked' : ''}" data-reel-id="${escapeHtml(reel.id)}" title="Thích">
        <div class="reel-action-circle">
          <i data-lucide="heart" style="width: 22px; height: 22px; ${reel.isLiked ? 'fill: #f43f5e; color: #f43f5e;' : ''}"></i>
        </div>
        <span class="reel-action-count">${formatCompactNumber(reel.likeCount || 0)}</span>
      </button>

      <!-- Comment Button -->
      <button type="button" class="reel-action-unit comment-unit ${isCommentsDrawerOpen() ? 'active' : ''}" data-reel-id="${escapeHtml(reel.id)}" title="Bình luận">
        <div class="reel-action-circle">
          <i data-lucide="message-circle" style="width: 22px; height: 22px;"></i>
        </div>
        <span class="reel-action-count">${formatCompactNumber(reel.commentCount || 0)}</span>
      </button>

      <!-- Bookmark/Save Button -->
      <button type="button" class="reel-action-unit save-unit ${reel.isSaved ? 'saved' : ''}" data-reel-id="${escapeHtml(reel.id)}" title="Lưu">
        <div class="reel-action-circle">
          <i data-lucide="bookmark" style="width: 20px; height: 20px; ${reel.isSaved ? 'fill: #eab308; color: #eab308;' : ''}"></i>
        </div>
        <span class="reel-action-count">Lưu</span>
      </button>

      <!-- Share Button -->
      <button type="button" class="reel-action-unit share-unit" data-reel-id="${escapeHtml(reel.id)}" title="Chia sẻ">
        <div class="reel-action-circle">
          <i data-lucide="send" style="width: 20px; height: 20px;"></i>
        </div>
        <span class="reel-action-count">${formatCompactNumber(reel.shareCount || 0)}</span>
      </button>

      <!-- Rotating Vinyl Disc with Music Notes -->
      <div class="reel-disc-wrapper" id="reelVinylDisc" title="Âm thanh">
        <img class="reel-disc-img" data-username="${escapeHtml(reel.user)}" />
        <span class="reel-music-note">♪</span>
        <span class="reel-music-note">♫</span>
      </div>
    </div>

    <!-- Bottom Info Overlay -->
    <div class="reel-info-overlay">
      <!-- Author Row -->
      <div class="reel-author-row">
        <img class="reel-author-avatar" data-username="${escapeHtml(reel.user)}" />
        <span class="reel-author-name">
          ${escapeHtml(author.name || author.username)}
          ${author.isVerified ? '<span class="reel-verified-badge">✓</span>' : ''}
        </span>
        ${!isMyReel ? `
          <button type="button" class="reel-follow-btn ${isFollowing ? 'following' : ''}" data-follow="${escapeHtml(reel.user)}">
            ${isFollowing ? 'Đang theo dõi' : 'Theo dõi'}
          </button>
        ` : ''}
      </div>

      <!-- Caption -->
      <div class="reel-caption-text" id="reelCaptionText">
        ${renderCaptionWithHashtags(reel.caption)}
      </div>
      ${reel.caption && reel.caption.length > 120 ? `
        <button type="button" class="reel-caption-more-btn" id="reelCaptionToggle">...Thêm</button>
      ` : ''}

      <!-- Audio Marquee Ticker -->
      <div class="reel-audio-ticker">
        <i data-lucide="music" style="width: 14px; height: 14px; flex-shrink: 0;"></i>
        <div class="reel-marquee-viewport">
          <div class="reel-marquee-content">
            <span>${escapeHtml(reel.audioTrack)}</span>
            <span>${escapeHtml(reel.audioTrack)}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- Interactive Scrubber / Seek Bar -->
    <div class="reel-scrubber-container" id="reelScrubberContainer">
      <div class="reel-scrubber-track">
        <div class="reel-scrubber-progress" id="reelScrubberProgress" style="width: 0%;">
          <div class="reel-scrubber-thumb"></div>
        </div>
      </div>
      <div class="reel-scrubber-time-tooltip" id="reelScrubberTooltip">0:00 / 0:00</div>
    </div>
  `;
}

export function setActiveReelById(postId) {
  const reelIdx = reelsList.findIndex(r => r.id === postId);
  if (reelIdx >= 0) {
    currentReelIndex = reelIdx;
    renderCurrentReelCard();
  }
}

// Helper: Format seconds to mm:ss
function formatSeconds(sec) {
  if (!sec || isNaN(sec)) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}