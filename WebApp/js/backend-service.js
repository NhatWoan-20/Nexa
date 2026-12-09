/**
 * Nexa — Unified MySQL 8.4 LTS + Redis 8.10 Backend Service Facade
 * Composes modular services from ./services/ into a single cohesive API.
 *
 * Architecture:
 *  - ./services/backend-config.js  : MySQL 8.4 LTS + Redis 8.10 config & shared LRU/TTL memory caches
 *  - ./services/crypto-security.js : SHA-256 hashing, constant-time compare, key/URL sanitization
 *  - ./services/backend-client.js  : MySQL + Redis REST CRUD, request coalescing, Page-Visibility polling
 *  - ./services/media-storage.js   : Canvas image compression, MySQL + local disk media upload/resolve
 *  - ./services/social-bundle.js   : O(1) Redis-cached social graph bundle join & community data seeder
 */

import { BACKEND_CONFIG } from './services/backend-config.js';
import { CryptoSecurityMethods } from './services/crypto-security.js';
import { BackendClientMethods } from './services/backend-client.js';
import { MediaStorageMethods } from './services/media-storage.js';
import { SocialBundleMethods } from './services/social-bundle.js';

export const BackendService = {
  config: BACKEND_CONFIG,
  ...CryptoSecurityMethods,
  ...BackendClientMethods,
  ...MediaStorageMethods,
  ...SocialBundleMethods
};

export const FirebaseService = BackendService;
