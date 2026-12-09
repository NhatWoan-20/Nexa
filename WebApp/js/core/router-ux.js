/**
 * Nexa — Hash Router, Theme Controller & Global UX Enhancements
 */

import { AppState } from './state.js';
import { refreshIcons } from './dom-utils.js';
import { setHashtagFilter, switchTab } from '../features/navigation.js';
import { openPostDetailModal } from '../features/feed.js';
import { toggleNotificationsFlyout } from '../features/messenger.js';

export function initGlobalUXEnhancements() {
  // Floating Scroll-to-Top button
  if (!document.getElementById('scrollTopFab')) {
    const fab = document.createElement('button');
    fab.id = 'scrollTopFab';
    fab.type = 'button';
    fab.className = 'scroll-top-fab';
    fab.title = 'Lên đầu trang';
    fab.setAttribute('aria-label', 'Lên đầu trang');
    fab.innerHTML = '<i data-lucide="arrow-up" style="width: 20px; height: 20px;"></i>';
    fab.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    document.body.appendChild(fab);

    let scrollTicking = false;
    window.addEventListener('scroll', () => {
      if (!scrollTicking) {
        requestAnimationFrame(() => {
          fab.classList.toggle('visible', window.scrollY > 420 && !!AppState.currentUser);
          scrollTicking = false;
        });
        scrollTicking = true;
      }
    }, { passive: true });
  }

  // Global Keyboard Shortcuts (Ctrl+K / '/' to Search, Escape to close active modals/flyouts)
  document.addEventListener('keydown', (e) => {
    const tag = (e.target?.tagName || '').toLowerCase();
    const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      if (!AppState.currentUser) return;
      e.preventDefault();
      switchTab('search');
      setTimeout(() => {
        const searchInput = document.getElementById('searchViewInput') || document.getElementById('globalSearchInput');
        searchInput?.focus();
      }, 40);
      return;
    }

    if (e.key === '/' && !isTyping && AppState.currentUser) {
      const modalRoot = document.getElementById('modalContainer');
      const createOverlay = document.getElementById('createPostOverlay');
      if (modalRoot?.innerHTML || (createOverlay && !createOverlay.classList.contains('hidden'))) return;
      e.preventDefault();
      switchTab('search');
      setTimeout(() => {
        const searchInput = document.getElementById('searchViewInput') || document.getElementById('globalSearchInput');
        searchInput?.focus();
      }, 40);
      return;
    }

    if (e.key === 'Escape') {
      const modalRoot = document.getElementById('modalContainer');
      if (modalRoot && modalRoot.innerHTML.trim() !== '') {
        modalRoot.innerHTML = '';
        return;
      }
      const userPopover = document.getElementById('userAccountPopover');
      if (userPopover && userPopover.style.display === 'flex') {
        userPopover.style.display = 'none';
      }
      if (typeof toggleNotificationsFlyout === 'function' && AppState.notificationsFlyoutOpen) {
        toggleNotificationsFlyout(false);
      }
      const reelDrawer = document.getElementById('tiktokCommentsDrawer');
      if (reelDrawer && reelDrawer.style.display !== 'none') {
        const stageWrapper = document.getElementById('reelsStageWrapper');
        if (stageWrapper) stageWrapper.classList.remove('with-comments');
        const viewReels = document.getElementById('viewReels');
        if (viewReels) viewReels.classList.remove('comments-open');
        reelDrawer.style.display = 'none';
      }
    }
  });
}

export function initTheme() {
  const savedTheme = localStorage.getItem('nexa_theme') || 'dark';
  document.body.classList.toggle('theme-light', savedTheme === 'light');
  document.body.classList.toggle('theme-dark', savedTheme !== 'light');

  const toggleThemeHandler = () => {
    const isLight = document.body.classList.toggle('theme-light');
    document.body.classList.toggle('theme-dark', !isLight);
    localStorage.setItem('nexa_theme', isLight ? 'light' : 'dark');
    const iconName = isLight ? 'sun' : 'moon';
    const btn = document.getElementById('themeToggleBtn');
    const mobBtn = document.getElementById('mobileThemeToggleBtn');
    if (btn) btn.innerHTML = `<i data-lucide="${iconName}" style="width: 16px; height: 16px;"></i>`;
    if (mobBtn) mobBtn.innerHTML = `<i data-lucide="${iconName}" style="width: 16px; height: 16px;"></i>`;
    refreshIcons();
  };

  document.getElementById('themeToggleBtn')?.addEventListener('click', toggleThemeHandler);
  document.getElementById('mobileThemeToggleBtn')?.addEventListener('click', toggleThemeHandler);
}

export function handleHashRouting() {
  const hash = window.location.hash.slice(1);
  if (!hash) return;

  const validTabs = ['feed', 'reels', 'explore', 'messages', 'notifications', 'saved', 'profile', 'search'];
  if (validTabs.includes(hash.toLowerCase())) {
    switchTab(hash.toLowerCase());
    return;
  }

  const params = new URLSearchParams(hash);

  // Handle #post=xxx
  if (params.has('post')) {
    const postId = params.get('post');
    const foundPost = AppState.socialBundle?.posts?.find(p => p.id === postId || p.key === postId);
    if (foundPost) {
      openPostDetailModal(foundPost);
    }
  }

  // Handle #hashtag=xxx
  if (params.has('hashtag')) {
    const tag = params.get('hashtag');
    setHashtagFilter(tag);
    switchTab('explore');
  }

  // Handle #user=xxx (profile view)
  if (params.has('user')) {
    const username = params.get('user');
    AppState.viewedProfileUsername = username;
    switchTab('profile');
  }
}

// Initialize hash change listener after DOMContentLoaded
export function initHashRouting() {
  window.addEventListener('hashchange', handleHashRouting);
  // Handle initial hash on page load
  if (window.location.hash) {
    setTimeout(handleHashRouting, 500); // Delay to ensure AppState is loaded
  }
}
