/**
 * Nexa — MySQL 8.4 LTS + Redis 8.10 REST Transport & Real-Time Subscription Engine
 * Includes request coalescing, short-TTL read cache, and Page Visibility-aware polling.
 */

import {
  MYSQL_REDIS_API_BASE,
  READ_CACHE_TTL_MS,
  activeStreams,
  streamMeta,
  inflightGets,
  readCache,
  backendStatus,
  markSqlBackendSuccess
} from './backend-config.js';

let visibilityListenerAttached = false;

/**
 * Fast payload fingerprint for subscription change detection
 */
function computePayloadFingerprint(data) {
  if (data === null || data === undefined) return 'null';
  try {
    return JSON.stringify(data);
  } catch {
    return String(Date.now());
  }
}

function attachGlobalVisibilityHandler() {
  if (visibilityListenerAttached || typeof document === 'undefined') return;
  visibilityListenerAttached = true;
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      for (const meta of streamMeta.values()) {
        if (meta && typeof meta.poll === 'function') {
          meta.poll();
        }
      }
    }
  });
}

export const BackendClientMethods = {
  AUTH_TOKEN_KEY: 'nexa_auth_token',

  getAuthToken() {
    try {
      return (typeof localStorage !== 'undefined' && localStorage.getItem(this.AUTH_TOKEN_KEY)) || '';
    } catch {
      return '';
    }
  },

  setAuthToken(token) {
    try {
      if (typeof localStorage !== 'undefined') {
        if (token) localStorage.setItem(this.AUTH_TOKEN_KEY, String(token));
        else localStorage.removeItem(this.AUTH_TOKEN_KEY);
      }
    } catch (_) {}
  },

  clearAuthToken() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(this.AUTH_TOKEN_KEY);
      }
    } catch (_) {}
  },

  authHeaders(extraHeaders = {}) {
    const headers = { ...extraHeaders };
    const token = this.getAuthToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  },

  async login(identifier, password) {
    const res = await this.fetchWithTimeout(`${MYSQL_REDIS_API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password })
    }, 12000);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.message || 'Đăng nhập thất bại');
      err.status = res.status;
      err.retryAfter = data.retryAfter || 0;
      throw err;
    }
    if (data.token) this.setAuthToken(data.token);
    return data;
  },

  async register(userData) {
    const res = await this.fetchWithTimeout(`${MYSQL_REDIS_API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(userData)
    }, 12000);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.message || 'Đăng ký thất bại');
      err.status = res.status;
      throw err;
    }
    if (data.token) this.setAuthToken(data.token);
    return data;
  },

  async demoLogin(username) {
    const res = await this.fetchWithTimeout(`${MYSQL_REDIS_API_BASE}/auth/demo-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username })
    }, 12000);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.message || 'Đăng nhập mẫu thất bại');
      err.status = res.status;
      throw err;
    }
    if (data.token) this.setAuthToken(data.token);
    return data;
  },

  async fetchCurrentUser() {
    const token = this.getAuthToken();
    if (!token) return null;
    const res = await this.fetchWithTimeout(`${MYSQL_REDIS_API_BASE}/auth/me`, {
      method: 'GET',
      headers: this.authHeaders()
    }, 8000).catch(() => null);
    if (!res || !res.ok) {
      if (res && res.status === 401) {
        this.clearAuthToken();
      }
      return null;
    }
    const data = await res.json().catch(() => null);
    return data && data.user ? data.user : null;
  },

  async changePassword(newPassword) {
    const res = await this.fetchWithTimeout(`${MYSQL_REDIS_API_BASE}/auth/change-password`, {
      method: 'POST',
      headers: this.authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ newPassword })
    }, 12000);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.message || 'Đổi mật khẩu thất bại');
      err.status = res.status;
      throw err;
    }
    return data;
  },

  async resetPassword(username, email, newPassword) {
    const res = await this.fetchWithTimeout(`${MYSQL_REDIS_API_BASE}/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, email, newPassword })
    }, 12000);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.message || 'Khôi phục mật khẩu thất bại');
      err.status = res.status;
      throw err;
    }
    return data;
  },

  sqlDbUrl(path) {
    const cleanPath = this.sanitizePath(path);
    return `${MYSQL_REDIS_API_BASE}/db/${cleanPath}`;
  },

  getBackendStatus() {
    return { ...backendStatus };
  },

  async fetchBackendHealth() {
    try {
      const res = await this.fetchWithTimeout(`${MYSQL_REDIS_API_BASE}/health`, {}, 3500);
      if (res.ok) {
        const meta = await res.json();
        markSqlBackendSuccess(meta);
        return meta;
      }
    } catch (err) {
      console.warn('MySQL + Redis health check error:', err);
    }
    return null;
  },

  /**
   * Paginated Reels query from MySQL 8.4 LTS + Redis 8.10 cache (supports 10,000+ videos)
   */
  async fetchReelsPage(page = 1, limit = 30) {
    const safePage = Math.max(Number(page) || 1, 1);
    const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 200);
    try {
      const res = await this.fetchWithTimeout(
        `${MYSQL_REDIS_API_BASE}/reels?page=${safePage}&limit=${safeLimit}`,
        {},
        8000
      );
      if (res.ok) {
        markSqlBackendSuccess();
        return await res.json();
      }
    } catch (err) {
      console.warn('MySQL + Redis fetchReelsPage error:', err);
    }
    return { page: safePage, limit: safeLimit, total: 0, pages: 0, items: [] };
  },

  invalidateCache(path = '') {
    if (!path) {
      readCache.clear();
      return;
    }
    const clean = this.sanitizePath(path);
    const rootSeg = clean.split('/')[0];
    for (const key of readCache.keys()) {
      if (key === clean || key.startsWith(`${clean}/`) || clean.startsWith(`${key}/`) || key.split('/')[0] === rootSeg) {
        readCache.delete(key);
      }
    }
  },

  async fetchWithTimeout(url, options = {}, timeoutMs = 12000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  },

  async requestDb(cleanPath, options = {}) {
    const headers = this.authHeaders(options.headers || {});
    const res = await this.fetchWithTimeout(this.sqlDbUrl(cleanPath), { ...options, headers }, 12000);
    if (!res.ok) {
      let errBody = null;
      try { errBody = await res.json(); } catch (_) {}
      const errMsg = (errBody && (errBody.message || errBody.error)) || `${options.method || 'GET'} ${cleanPath} failed (${res.status})`;
      const err = new Error(errMsg);
      err.status = res.status;
      err.data = errBody;
      throw err;
    }
    markSqlBackendSuccess();
    return await res.json();
  },

  async get(path, options = {}) {
    const cleanPath = this.sanitizePath(path);
    const now = Date.now();
    const skipCache = Boolean(options.bypassCache || options.useCache === false);

    if (!skipCache && readCache.has(cleanPath)) {
      const cached = readCache.get(cleanPath);
      if (now - cached.ts < READ_CACHE_TTL_MS) {
        return cached.data;
      }
      readCache.delete(cleanPath);
    }

    if (inflightGets.has(cleanPath)) {
      return inflightGets.get(cleanPath);
    }

    const reqPromise = (async () => {
      try {
        const data = await this.requestDb(cleanPath, { method: 'GET' });
        readCache.set(cleanPath, { data, ts: Date.now() });
        return data;
      } finally {
        inflightGets.delete(cleanPath);
      }
    })();

    inflightGets.set(cleanPath, reqPromise);
    return reqPromise;
  },

  async set(path, data) {
    const cleanPath = this.sanitizePath(path);
    const result = await this.requestDb(cleanPath, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    this.invalidateCache(cleanPath);
    return result;
  },

  async update(path, partialData) {
    const cleanPath = this.sanitizePath(path);
    const result = await this.requestDb(cleanPath, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(partialData)
    });
    this.invalidateCache(cleanPath);
    return result;
  },

  async push(path, data) {
    const cleanPath = this.sanitizePath(path);
    const result = await this.requestDb(cleanPath, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    this.invalidateCache(cleanPath);
    return result;
  },

  async remove(path) {
    const cleanPath = this.sanitizePath(path);
    await this.requestDb(cleanPath, { method: 'DELETE' });
    this.invalidateCache(cleanPath);
    return true;
  },

  /**
   * Real-time polling subscription with payload fingerprint diffing & Page Visibility awareness
   */
  subscribe(path, onUpdate, intervalMs = 3500, options = {}) {
    const cleanPath = this.sanitizePath(path);
    this.unsubscribe(cleanPath);
    attachGlobalVisibilityHandler();

    let stopped = false;
    let lastFingerprint = null;
    let isPolling = false;

    const poll = async () => {
      if (stopped || isPolling) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      isPolling = true;
      try {
        const data = await this.get(cleanPath, { bypassCache: true });
        if (stopped) return;
        const nextFingerprint = computePayloadFingerprint(data);
        if (nextFingerprint !== lastFingerprint) {
          lastFingerprint = nextFingerprint;
          onUpdate(data);
        }
      } catch (e) {
        console.warn(`Subscription poll warning (${cleanPath}):`, e);
      } finally {
        isPolling = false;
      }
    };

    if (!options.skipInitial) {
      poll();
    }
    const timer = setInterval(poll, intervalMs);
    activeStreams.set(cleanPath, () => {
      stopped = true;
      clearInterval(timer);
    });
    streamMeta.set(cleanPath, { poll });

    return () => this.unsubscribe(cleanPath);
  },

  unsubscribe(path) {
    const cleanPath = this.sanitizePath(path);
    if (activeStreams.has(cleanPath)) {
      activeStreams.get(cleanPath)();
      activeStreams.delete(cleanPath);
    }
    streamMeta.delete(cleanPath);
  },

  unsubscribeAll() {
    for (const stop of activeStreams.values()) stop();
    activeStreams.clear();
    streamMeta.clear();
  }
};
