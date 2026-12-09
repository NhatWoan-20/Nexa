/**
 * Nexa — MySQL 8.4 LTS + Redis 8.10 Backend Configuration & Shared Cache Stores
 */

const apiHost = (typeof window !== 'undefined' && window.location && window.location.hostname)
  ? window.location.hostname
  : '127.0.0.1';

export const MYSQL_REDIS_API_BASE = (typeof window !== 'undefined' && window.NEXA_API_BASE)
  ? window.NEXA_API_BASE
  : `http://${apiHost}:5179/api`;

export const BACKEND_CONFIG = Object.freeze({
  database: 'nexa_db',
  engine: 'MySQL 8.4 LTS + Redis 8.10 Cache',
  apiBaseUrl: MYSQL_REDIS_API_BASE
});

export const backendStatus = {
  mode: 'mysql-redis',
  mysqlVersion: '8.4.10',
  redisVersion: '8.10.3',
  redisStatus: 'PONG',
  totalUsers: 100,
  totalVideos: 10000
};

export function markSqlBackendSuccess(meta = null) {
  backendStatus.mode = 'mysql-redis';
  if (meta && typeof meta === 'object') {
    if (meta.mysql) backendStatus.mysqlVersion = meta.mysql;
    if (meta.redisVersion) backendStatus.redisVersion = meta.redisVersion;
    if (meta.redis) backendStatus.redisStatus = meta.redis;
    if (typeof meta.users === 'number') backendStatus.totalUsers = meta.users;
    if (typeof meta.videos === 'number') backendStatus.totalVideos = meta.videos;
  }
}

export const READ_CACHE_TTL_MS = 1200;
export const MAX_MEDIA_CACHE_ENTRIES = 250;

export const mediaCache = new Map();
export const inflightMedia = new Map();
export const userCache = new Map();
export const activeStreams = new Map();
export const streamMeta = new Map();
export const inflightGets = new Map();
export const readCache = new Map();

/**
 * Evicts oldest entries when mediaCache exceeds capacity (LRU strategy)
 */
export function setMediaCache(key, value) {
  if (!key || !value) return;
  if (mediaCache.has(key)) {
    mediaCache.delete(key);
  } else if (mediaCache.size >= MAX_MEDIA_CACHE_ENTRIES) {
    const oldestKey = mediaCache.keys().next().value;
    if (oldestKey !== undefined) mediaCache.delete(oldestKey);
  }
  mediaCache.set(key, value);
}
