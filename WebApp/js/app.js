/**
 * Nexa — Main Application Bootstrapper & Entry Point
 * All-in-One Social Network Edition
 *
 * Modular Architecture:
 *  ├── ./backend-service.js              (MySQL 8.4 LTS + Redis 8.10 Backend Service Facade)
 *  ├── ./services/
 *  │    ├── backend-config.js            (MySQL + Redis API endpoints & LRU/TTL memory caches)
 *  │    ├── crypto-security.js           (SHA-256, constant-time compare, sanitizers)
 *  │    ├── backend-client.js            (MySQL + Redis REST CRUD, request coalescing, real-time polling)
 *  │    ├── media-storage.js             (Canvas compression, MySQL + Disk media storage)
 *  │    └── social-bundle.js             (O(1) Redis-cached social graph bundle join & demo seeder)
 *  ├── ./core/
 *  │    ├── state.js                     (AppState store, reaction constants, StoryAudioEngine)
 *  │    ├── dom-utils.js                 (Lucide icon batching, media binders, time formatters)
 *  │    └── router-ux.js                 (Hash router, theme controller, global keyboard shortcuts)
 *  └── ./features/
 *       ├── auth.js                      (Login, register, password recovery, Google quick login)
 *       ├── navigation.js                (Sidebar controller, tab switcher, real-time stream sync)
 *       ├── stories.js                   (24h Stories bar, composer, interactive story viewer)
 *       ├── feed.js                      (Home feed, multi-media post cards, split-screen detail modal)
 *       ├── post-interactions.js         (Reactions, saves, sharing, reporting, editing, lightbox)
 *       ├── explore-search.js            (Explore grid, unified search view, follow/block graph)
 *       ├── profile-settings.js          (User profile wall, follow lists, account settings)
 *       ├── messenger.js                 (Real-time chat, floating mini-chat dock, notifications flyout)
 *       ├── reels.js                     (Vertical short-video Reels player & deck navigation)
 *       └── post-composer.js             (Multi-step post & carousel media composer modal)
 */

import { FirebaseService } from './backend-service.js';
import { refreshIcons } from './core/dom-utils.js';
import { initTheme, initHashRouting, initGlobalUXEnhancements } from './core/router-ux.js';
import { initAuthListeners, showAuthScreen } from './features/auth.js';
import { initNavigationListeners, enterMainApp } from './features/navigation.js';
import { initStoryListeners } from './features/stories.js';
import { initFeedListeners } from './features/feed.js';
import { initSearchAndExploreListeners, initSearchViewListeners } from './features/explore-search.js';
import { initProfileAndSettingsListeners } from './features/profile-settings.js';
import {
  initChatListeners,
  initNotificationsFlyoutListeners,
  initMiniChatWidget
} from './features/messenger.js';
import { initReelsListeners } from './features/reels.js';
import { initCreatePostModalListeners } from './features/post-composer.js';

async function bootstrapNexaApp() {
  const initSteps = [
    ['initTheme', initTheme],
    ['initAuthListeners', initAuthListeners],
    ['initNavigationListeners', initNavigationListeners],
    ['initFeedListeners', initFeedListeners],
    ['initStoryListeners', initStoryListeners],
    ['initSearchAndExploreListeners', initSearchAndExploreListeners],
    ['initChatListeners', initChatListeners],
    ['initProfileAndSettingsListeners', initProfileAndSettingsListeners],
    ['initReelsListeners', initReelsListeners],
    ['initSearchViewListeners', initSearchViewListeners],
    ['initNotificationsFlyoutListeners', initNotificationsFlyoutListeners],
    ['initMiniChatWidget', initMiniChatWidget],
    ['initCreatePostModalListeners', initCreatePostModalListeners],
    ['initHashRouting', initHashRouting],
    ['initGlobalUXEnhancements', initGlobalUXEnhancements]
  ];

  for (const [name, fn] of initSteps) {
    try {
      fn();
    } catch (err) {
      console.error(`Error in ${name}:`, err);
    }
  }

  refreshIcons();

  // Ensure demo community seed data exists on MySQL 8.0 + Redis
  FirebaseService.ensureSeedData();

  // Restore saved session if valid with cryptographic server token verification
  const authToken = FirebaseService.getAuthToken?.();
  if (authToken) {
    try {
      const verifiedUser = await Promise.race([
        FirebaseService.fetchCurrentUser(),
        new Promise(resolve => setTimeout(() => resolve(null), 3500))
      ]).catch(() => null);

      if (verifiedUser && verifiedUser.username) {
        await enterMainApp(verifiedUser);
        return;
      }
    } catch (e) {
      console.warn('Session verification warning:', e);
    }
  }

  // Clear stale unauthenticated session data and show login screen
  localStorage.removeItem('nexa_user');
  FirebaseService.clearAuthToken?.();
  showAuthScreen();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrapNexaApp);
} else {
  bootstrapNexaApp();
}
