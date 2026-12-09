/**
 * Nexa — App Shell Navigation, Sidebar Controller & Real-Time Stream Orchestrator
 */

import { FirebaseService } from '../backend-service.js';
import { AppState } from '../core/state.js';
import { refreshIcons, bindAvatar, renderFeedSkeleton } from '../core/dom-utils.js';
import { handleHashRouting } from '../core/router-ux.js';
import { performLogout } from './auth.js';
import { renderStoriesBar } from './stories.js';
import { renderFeedPosts, pauseAllFeedVideos, syncActiveFeedVideo } from './feed.js';
import { renderSuggestions, renderExploreGrid, renderSearchView } from './explore-search.js';
import { renderProfileView, populateSettingsForm } from './profile-settings.js';
import { renderChatConversationsList, renderMiniChatConversations, ensureInitialMessengerHistory, renderNotificationsBadgeAndList, toggleNotificationsFlyout, renderFlyoutNotifications, miniChatOpen, toggleMiniChat, updateMiniChatBadge } from './messenger.js';
import { renderReelsView, flushActiveReelWatchSession } from './reels.js';
import { openCreatePostModal } from './post-composer.js';

export function applySidebarState(collapsed) {
  AppState.sidebarCollapsed = !!collapsed;
  const appLayoutEl = document.getElementById('appLayoutRoot');
  const mainAppEl = document.getElementById('mainApp');
  const collapseBtn = document.getElementById('sidebarCollapseBtn');
  if (appLayoutEl) {
    appLayoutEl.classList.toggle('sidebar-collapsed', AppState.sidebarCollapsed);
  }
  if (mainAppEl) {
    mainAppEl.classList.toggle('sidebar-collapsed', AppState.sidebarCollapsed);
  }
  if (collapseBtn) {
    collapseBtn.title = AppState.sidebarCollapsed ? 'Mở rộng thanh công cụ bên trái' : 'Thu gọn thanh công cụ bên trái';
    collapseBtn.innerHTML = `<i data-lucide="${AppState.sidebarCollapsed ? 'panel-left-open' : 'panel-left-close'}" style="width: 17px; height: 17px;"></i>`;
    refreshIcons();
  }
}

export async function enterMainApp(userRecord) {
  const safeUser = FirebaseService.sanitizeUserRecord(userRecord, userRecord?.username) || userRecord;
  AppState.currentUser = safeUser;
  AppState.viewedProfileUsername = safeUser.username;
  activeProfileInView = safeUser.username;
  navHistoryStack.length = 0;
  localStorage.setItem('nexa_user', JSON.stringify(safeUser));

  // The left toolbar/sidebar must always be in its full, expanded state on initial login
  localStorage.setItem('nexa_sidebar_collapsed', 'false');
  applySidebarState(false);

  document.getElementById('authScreen').style.display = 'none';
  document.getElementById('mainApp').style.display = 'block';
  document.body.classList.add('app-authenticated');

  updateSidebarUserHeader();
  renderFeedSkeleton();
  await refreshAllSocialData();
  startRealtimeSubscriptions();
  switchTab('feed', true);
  handleHashRouting();
}

export function updateSidebarUserHeader() {
  const u = AppState.currentUser;
  if (!u) return;
  document.getElementById('navUserName').textContent = u.name || u.username;
  document.getElementById('navUserHandle').textContent = `@${u.username}`;
  bindAvatar(document.getElementById('navUserAvatar'), u);
  bindAvatar(document.getElementById('composerUserAvatar'), u);

  const popName = document.getElementById('popoverUserName');
  const popHandle = document.getElementById('popoverUserHandle');
  const popAvatar = document.getElementById('popoverUserAvatar');
  if (popName) popName.textContent = u.name || u.username;
  if (popHandle) popHandle.textContent = `@${u.username}`;
  if (popAvatar) bindAvatar(popAvatar, u);

  // Right sidebar user switcher
  const rightName = document.getElementById('rightUserName') || document.getElementById('rightSidebarUserName');
  const rightHandle = document.getElementById('rightUserHandle') || document.getElementById('rightSidebarUserHandle');
  const rightAvatar = document.getElementById('rightUserAvatar') || document.getElementById('rightSidebarUserAvatar');
  if (rightName) rightName.textContent = u.name || u.username;
  if (rightHandle) rightHandle.textContent = `@${u.username}`;
  if (rightAvatar) bindAvatar(rightAvatar, u);

  // Mini-Chat avatar
  const miniAvatar = document.getElementById('miniChatUserAvatar');
  if (miniAvatar) bindAvatar(miniAvatar, u);

  // Step 3 Post Creator author info
  const createAuthorName = document.getElementById('createAuthorName');
  const createAuthorHandle = document.getElementById('createAuthorHandle');
  const createAuthorAvatar = document.getElementById('createAuthorAvatar');
  if (createAuthorName) createAuthorName.textContent = u.name || u.username;
  if (createAuthorHandle) createAuthorHandle.textContent = `@${u.username}`;
  if (createAuthorAvatar) bindAvatar(createAuthorAvatar, u);
}

export async function refreshAllSocialData(preserveFeedOrder = false) {
  if (!AppState.currentUser) return;
  try {
    const me = AppState.currentUser.username;
    const [bundle, rawMessages] = await Promise.all([
      FirebaseService.fetchSocialBundle(me),
      FirebaseService.get(`Messages/${me}`).catch(() => ({}))
    ]);
    AppState.socialBundle = bundle;
    AppState.userMessages = rawMessages || {};
    await ensureInitialMessengerHistory(me);
    const freshMe = AppState.socialBundle.usersMap.get(me);
    if (freshMe) {
      AppState.currentUser = freshMe;
      localStorage.setItem('nexa_user', JSON.stringify(freshMe));
      updateSidebarUserHeader();
    }
    renderStoriesBar();
    renderFeedPosts(Boolean(preserveFeedOrder));
    renderSuggestions();
    renderExploreGrid();
    renderChatConversationsList();
    renderMiniChatConversations();
    if (AppState.activeTab === 'profile') {
      renderProfileView(AppState.viewedProfileUsername || AppState.currentUser.username);
    }
    if (AppState.activeTab === 'search') {
      renderSearchView();
    }
    if (AppState.activeTab === 'settings') {
      populateSettingsForm();
    }
  } catch (err) {
    console.error('Failed to refresh social bundle:', err);
  }
}

export function startRealtimeSubscriptions() {
  const me = AppState.currentUser.username;

  // Subscribe to current user's notifications
  FirebaseService.subscribe(`Notifications/${me}`, (data) => {
    AppState.notifications = data || {};
    renderNotificationsBadgeAndList();
    renderFlyoutNotifications();
    updateMiniChatBadge();
    renderChatConversationsList();
    renderMiniChatConversations();
  }, 4000);

  // Subscribe to direct messages to compute unread counts & conversation list
  FirebaseService.subscribe(`Messages/${me}`, (userMessages) => {
    if (!AppState.currentUser) return;
    AppState.userMessages = userMessages || {};
    updateMiniChatBadge();
    renderChatConversationsList();
    renderMiniChatConversations();
  }, 4000);

  // Subscribe to Stories updates in real time (skipInitial because refreshAllSocialData already loaded them)
  FirebaseService.subscribe('Stories', (storiesData) => {
    if (!AppState.currentUser) return;
    AppState.socialBundle.storiesRaw = storiesData || {};
    renderStoriesBar();
  }, 5000, { skipInitial: true });

  // Subscribe to posts/likes/comments updates seamlessly in background
  FirebaseService.subscribe('posts', async () => {
    if (!AppState.currentUser) return;
    AppState.socialBundle = await FirebaseService.fetchSocialBundle(me);
    // Avoid clobbering active comment input while user is typing inside postsStream
    const activeEl = document.activeElement;
    const postsStream = document.getElementById('postsStream');
    const isTypingInFeed = activeEl && postsStream?.contains(activeEl) &&
      (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA');
    if (!isTypingInFeed) {
      renderFeedPosts(true);
    }
    renderStoriesBar();
    if (AppState.activeTab === 'profile') {
      renderProfileView(AppState.viewedProfileUsername || me);
    } else if (AppState.activeTab === 'search') {
      renderSearchView();
    } else if (AppState.activeTab === 'reels') {
      renderReelsView(true);
    }
  }, 6000, { skipInitial: true });
}

// Navigation history stack for sticky center back button
const navHistoryStack = [];
let activeProfileInView = '';

export function initNavigationListeners() {
  // Center back button (sticky-anchored when scrolling down long pages)
  document.getElementById('centerBackBtn')?.addEventListener('click', () => {
    if (navHistoryStack.length > 0) {
      const entry = navHistoryStack.pop();
      const prevTab = typeof entry === 'string' ? entry : entry.tab;
      const prevProfile = typeof entry === 'object' && entry ? entry.profileUser : '';
      const prevScrollY = typeof entry === 'object' && entry ? Number(entry.scrollY) || 0 : 0;

      if (prevProfile) {
        AppState.viewedProfileUsername = prevProfile;
      }
      switchTab(prevTab || 'feed', true);
      requestAnimationFrame(() => {
        window.scrollTo({ top: prevScrollY, behavior: 'instant' });
      });
    } else {
      switchTab('feed', true);
    }
  });

  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', (e) => {
      const action = item.dataset.action;
      if (action === 'notifications-flyout') {
        e.stopPropagation();
        toggleNotificationsFlyout();
        return;
      }
      if (action === 'create-post') {
        e.stopPropagation();
        openCreatePostModal();
        return;
      }

      const tab = item.dataset.tab;
      if (!tab) return;

      // Close notifications flyout if open
      toggleNotificationsFlyout(false);

      if (tab === 'profile') {
        AppState.viewedProfileUsername = AppState.currentUser.username;
        AppState.profileSubTab = 'posts';
      }
      switchTab(tab);
    });
  });

  // Quick Post Button in Left Sidebar
  document.getElementById('quickPostBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    openCreatePostModal();
  });

  // Right Sidebar Current User Card -> Profile View
  document.getElementById('rightUserSwitcher')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (AppState.currentUser) {
      AppState.viewedProfileUsername = AppState.currentUser.username;
      switchTab('profile');
    }
  });

  // Trending Topics clicks in Right Sidebar (supports data-tag and data-hashtag)
  document.querySelectorAll('.trending-tag-item').forEach(item => {
    item.addEventListener('click', () => {
      const rawTag = item.dataset.hashtag || item.dataset.tag;
      if (rawTag) {
        const normalized = rawTag.startsWith('#') ? rawTag : `#${rawTag}`;
        setHashtagFilter(normalized);
      }
    });
  });

  // Left Sidebar Collapse / Expand Toggle
  const collapseBtn = document.getElementById('sidebarCollapseBtn');
  // Always start with full, expanded toolbar initially
  applySidebarState(false);

  collapseBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const nextState = !AppState.sidebarCollapsed;
    localStorage.setItem('nexa_sidebar_collapsed', String(nextState));
    applySidebarState(nextState);
  });

  // Bottom-Left User Card Popover with Instant Logout
  const userPill = document.getElementById('navCurrentUserPill');
  const userPopover = document.getElementById('userAccountPopover');
  const userCardContainer = document.getElementById('userCardContainer');

  userPill?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!userPopover) return;
    const isOpen = userPopover.style.display === 'flex';
    userPopover.style.display = isOpen ? 'none' : 'flex';
    refreshIcons();
  });

  document.getElementById('popoverGoProfileBtn')?.addEventListener('click', () => {
    if (userPopover) userPopover.style.display = 'none';
    AppState.viewedProfileUsername = AppState.currentUser.username;
    AppState.profileSubTab = 'posts';
    switchTab('profile');
  });

  const onOpenSavedPosts = () => {
    if (userPopover) userPopover.style.display = 'none';
    AppState.viewedProfileUsername = AppState.currentUser.username;
    AppState.profileSubTab = 'saved';
    switchTab('profile');
  };
  document.getElementById('popoverSavedPostsBtn')?.addEventListener('click', onOpenSavedPosts);
  document.getElementById('popoverGoSavedBtn')?.addEventListener('click', onOpenSavedPosts);

  const onOpenSettings = () => {
    if (userPopover) userPopover.style.display = 'none';
    switchTab('settings');
  };
  document.getElementById('popoverSettingsBtn')?.addEventListener('click', onOpenSettings);
  document.getElementById('popoverGoSettingsBtn')?.addEventListener('click', onOpenSettings);

  document.getElementById('quickLogoutPopupBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    performLogout();
  });

  document.getElementById('mobileQuickLogoutBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    performLogout();
  });

  document.getElementById('mobileNotificationsBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleNotificationsFlyout();
  });

  // Close popovers and post dropdowns on outside click
  document.addEventListener('click', (e) => {
    if (userPopover && userPopover.style.display === 'flex') {
      if (!userCardContainer?.contains(e.target)) {
        userPopover.style.display = 'none';
      }
    }
    document.querySelectorAll('.ig-more-dropdown').forEach(menu => {
      if (!menu.parentElement?.contains(e.target)) {
        menu.style.display = 'none';
      }
    });
  });

  document.getElementById('clearHashtagBtn')?.addEventListener('click', () => {
    setHashtagFilter(null);
  });
}

export function setHashtagFilter(hashtag) {
  AppState.activeHashtag = hashtag;
  const banner = document.getElementById('activeHashtagBanner');
  const label = document.getElementById('activeHashtagLabel');
  if (hashtag) {
    if (banner) banner.style.display = 'inline-flex';
    if (label) label.textContent = hashtag;
    switchTab('feed');
  } else {
    if (banner) banner.style.display = 'none';
  }
  renderFeedPosts();
}

export function switchTab(tabName, isGoingBack = false) {
  if (tabName === 'explore') tabName = 'search';

  const mainTabs = ['feed', 'search', 'reels', 'messages', 'notifications', 'profile', 'settings'];
  const isDifferentTab = AppState.activeTab && AppState.activeTab !== tabName;
  const isDifferentProfile =
    tabName === 'profile' &&
    AppState.activeTab === 'profile' &&
    activeProfileInView &&
    AppState.viewedProfileUsername &&
    activeProfileInView !== AppState.viewedProfileUsername;

  // Push current tab/profile state to history before switching (if not going back)
  if (!isGoingBack && (isDifferentTab || isDifferentProfile)) {
    if (mainTabs.includes(tabName) && mainTabs.includes(AppState.activeTab)) {
      navHistoryStack.push({
        tab: AppState.activeTab,
        profileUser: activeProfileInView || AppState.viewedProfileUsername || AppState.currentUser?.username || '',
        scrollY: window.scrollY || 0
      });
      if (navHistoryStack.length > 15) navHistoryStack.shift();
    }
  }

  // Show/hide the sticky center back button whenever navigation history exists (on all tabs including Reels)
  const backBtn = document.getElementById('centerBackBtn');
  const showBack = navHistoryStack.length > 0;
  if (backBtn) {
    backBtn.style.display = showBack ? 'flex' : 'none';
  }
  const mainContentEl = document.querySelector('.main-content');
  if (mainContentEl) {
    mainContentEl.classList.toggle('has-back-btn', showBack);
  }

  AppState.activeTab = tabName;
  document.body.dataset.activeTab = tabName;
  if (tabName === 'profile') {
    activeProfileInView = AppState.viewedProfileUsername || AppState.currentUser?.username || '';
  }

  if (!isGoingBack) {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  if (tabName === 'messages' && typeof toggleMiniChat === 'function' && miniChatOpen) {
    toggleMiniChat(false);
  }
  document.querySelectorAll('.nav-item').forEach(el => {
    el.classList.toggle('active', el.dataset.tab === tabName);
  });

  const views = {
    feed: 'viewFeed',
    search: 'viewSearch',
    reels: 'viewReels',
    messages: 'viewMessages',
    notifications: 'viewNotifications',
    profile: 'viewProfile',
    settings: 'viewSettings'
  };

  for (const [key, id] of Object.entries(views)) {
    const el = document.getElementById(id);
    if (el) el.style.display = key === tabName ? 'flex' : 'none';
  }

  // Manage media playback across tabs to prevent ghost audio or background battery drain
  if (tabName !== 'reels') {
    flushActiveReelWatchSession();
    const reelVid = document.getElementById('reelActiveVideo');
    if (reelVid && !reelVid.paused) {
      reelVid.pause();
    }
    const reelDrawer = document.getElementById('tiktokCommentsDrawer');
    if (reelDrawer) reelDrawer.style.display = 'none';
    const stageWrapper = document.getElementById('reelsStageWrapper');
    if (stageWrapper) stageWrapper.classList.remove('with-comments');
    const viewReels = document.getElementById('viewReels');
    if (viewReels) viewReels.classList.remove('comments-open');
  }
  if (tabName !== 'feed') {
    pauseAllFeedVideos(null);
  } else {
    requestAnimationFrame(() => syncActiveFeedVideo());
  }

  if (tabName === 'feed' && !isGoingBack) {
    renderFeedPosts(false);
  } else if (tabName === 'profile') {
    renderProfileView(AppState.viewedProfileUsername || AppState.currentUser.username);
  } else if (tabName === 'settings') {
    populateSettingsForm();
  } else if (tabName === 'search') {
    renderSearchView();
  } else if (tabName === 'reels') {
    renderReelsView();
  } else if (tabName === 'messages') {
    renderChatConversationsList();
  }

  refreshIcons();
}

// ============================================================================
// MODULE: STORIES (24H EPHEMERAL STORIES)
// ============================================================================
