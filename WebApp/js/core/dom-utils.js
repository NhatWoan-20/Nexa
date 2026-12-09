/**
 * Nexa — DOM Rendering Utilities, Media Binders, Time Formatters & Rate Limiter
 */

import { FirebaseService } from '../backend-service.js';

export let iconRefreshRafId = null;
export function refreshIcons() {
  if (iconRefreshRafId !== null) return;
  iconRefreshRafId = requestAnimationFrame(() => {
    iconRefreshRafId = null;
    if (window.lucide) {
      window.lucide.createIcons();
    }
  });
}

export function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = 'toast-item';
  const iconColor = type === 'error' ? '#ef4444' : type === 'success' ? '#10b981' : '#523BE0';
  const iconName = type === 'error' ? 'alert-circle' : type === 'success' ? 'check-circle-2' : 'sparkles';
  toast.innerHTML = `
    <i data-lucide="${iconName}" style="color: ${iconColor}; width: 20px; height: 20px; flex-shrink: 0;"></i>
    <span>${escapeHtml(message)}</span>
  `;
  container.appendChild(toast);
  refreshIcons();
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(40px)';
    toast.style.transition = 'all 0.25s ease';
    setTimeout(() => toast.remove(), 260);
  }, 3400);
}

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function renderCaptionWithHashtags(text) {
  const safe = escapeHtml(text || '');
  return safe.replace(/(#[a-zA-Z0-9_À-ỹ]+)/g, (match) => {
    return `<span class="hashtag-link" data-hashtag="${match}" style="color: #FF7A66; font-weight: 700; cursor: pointer;">${match}</span>`;
  });
}

export function defaultAvatarSvg(name = 'U') {
  const initials = (name || 'U').trim().slice(0, 2).toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#523BE0"/>
        <stop offset="25%" stop-color="#9D4EDD"/>
        <stop offset="50%" stop-color="#C94EAC"/>
        <stop offset="75%" stop-color="#D94E7A"/>
        <stop offset="100%" stop-color="#FF7A66"/>
      </linearGradient>
    </defs>
    <rect width="120" height="120" rx="60" fill="url(#g)"/>
    <text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="Plus Jakarta Sans, sans-serif" font-weight="800" font-size="42">${escapeHtml(initials)}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export async function bindAvatar(imgEl, userObj) {
  if (!imgEl) return;
  const fallback = defaultAvatarSvg(userObj?.name || userObj?.username || 'U');
  imgEl.src = fallback;
  imgEl.onerror = () => { imgEl.src = fallback; };
  if (userObj?.AvatarUrl) {
    const resolved = await FirebaseService.resolveMediaUrl(userObj.AvatarUrl);
    if (resolved) imgEl.src = resolved;
  }
}

export async function bindMediaImage(imgEl, url, fallback) {
  if (!imgEl) return;
  const defaultFallback = fallback || 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=1080&auto=format&fit=crop&q=80';
  imgEl.onerror = () => {
    if (imgEl.src !== defaultFallback) {
      imgEl.src = defaultFallback;
      imgEl.style.display = 'block';
    }
  };

  if (!url) {
    imgEl.src = defaultFallback;
    imgEl.style.display = 'block';
    return;
  }

  try {
    const resolved = await FirebaseService.resolveMediaUrl(url);
    if (resolved) {
      imgEl.src = resolved;
      imgEl.style.display = 'block';
    } else {
      imgEl.src = defaultFallback;
      imgEl.style.display = 'block';
    }
  } catch {
    imgEl.src = defaultFallback;
    imgEl.style.display = 'block';
  }
}

export function formatNow(inputDate) {
  const d = inputDate ? (inputDate instanceof Date ? inputDate : new Date(inputDate)) : new Date();
  const safeDate = Number.isNaN(d.getTime()) ? new Date() : d;
  const pad = n => String(n).padStart(2, '0');
  return `${pad(safeDate.getDate())}/${pad(safeDate.getMonth() + 1)}/${safeDate.getFullYear()} ${pad(safeDate.getHours())}:${pad(safeDate.getMinutes())}:${pad(safeDate.getSeconds())}`;
}

export function relativeTime(dateStr) {
  const ms = FirebaseService.parseDateMs(dateStr);
  if (!ms) return dateStr || 'Vừa xong';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Vừa xong';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} phút trước`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} giờ trước`;
  if (diffSec < 86400 * 7) return `${Math.floor(diffSec / 86400)} ngày trước`;
  return dateStr;
}

export const formatTimeAgo = relativeTime;

export function formatIgTime(dateStr) {
  const ms = FirebaseService.parseDateMs(dateStr);
  if (!ms) return dateStr || 'vừa xong';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'vừa xong';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} phút`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} giờ`;
  if (diffSec < 86400 * 7) return `${Math.floor(diffSec / 86400)} ngày`;
  if (diffSec < 86400 * 30) return `${Math.floor(diffSec / (86400 * 7))} tuần`;
  if (diffSec < 86400 * 365) return `${Math.floor(diffSec / (86400 * 30))} tháng`;
  return `${Math.floor(diffSec / (86400 * 365))} năm`;
}

export function formatIgTimeUppercase(dateStr) {
  const ms = FirebaseService.parseDateMs(dateStr);
  if (!ms) return (dateStr || 'VỪA XONG').toUpperCase();
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'VỪA XONG';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} PHÚT TRƯỚC`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} GIỜ TRƯỚC`;
  if (diffSec < 86400 * 7) return `${Math.floor(diffSec / 86400)} NGÀY TRƯỚC`;
  if (diffSec < 86400 * 30) return `${Math.floor(diffSec / (86400 * 7))} TUẦN TRƯỚC`;
  if (diffSec < 86400 * 365) return `${Math.floor(diffSec / (86400 * 30))} THÁNG TRƯỚC`;
  return `${Math.floor(diffSec / (86400 * 365))} NĂM TRƯỚC`;
}

export function formatStoryRelativeTime(dateVal) {
  let ms = 0;
  if (typeof dateVal === 'number') ms = dateVal;
  else ms = FirebaseService.parseDateMs(dateVal);
  if (!ms) return '1h';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return '1p';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}p`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  return `${Math.floor(diffSec / 86400)}d`;
}

export function formatCompactNumber(num) {
  if (!num || isNaN(num) || num <= 0) return '0';
  if (num >= 1000000) return (num / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (num >= 1000) return (num / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
  return String(num);
}

// ============================================================================
// INITIALIZATION & AUTHENTICATION
// ============================================================================

export const loginRateLimiter = {
  attempts: 0,
  lockedUntil: 0
};

export function renderFeedSkeleton() {
  const stream = document.getElementById('postsStream');
  if (!stream || stream.children.length > 0) return;
  stream.innerHTML = Array.from({ length: 2 }).map(() => `
    <div class="skeleton-card">
      <div style="display: flex; align-items: center; gap: 0.75rem; margin-bottom: 0.9rem;">
        <div class="skeleton-shimmer" style="width: 40px; height: 40px; border-radius: 50%; flex-shrink: 0;"></div>
        <div style="flex: 1; display: flex; flex-direction: column; gap: 0.4rem;">
          <div class="skeleton-shimmer" style="width: 38%; height: 12px;"></div>
          <div class="skeleton-shimmer" style="width: 22%; height: 10px;"></div>
        </div>
      </div>
      <div class="skeleton-shimmer" style="width: 100%; height: 320px; border-radius: 14px; margin-bottom: 0.85rem;"></div>
      <div class="skeleton-shimmer" style="width: 68%; height: 12px; margin-bottom: 0.45rem;"></div>
      <div class="skeleton-shimmer" style="width: 45%; height: 12px;"></div>
    </div>
  `).join('');
}
