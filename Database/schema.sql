-- =============================================================================
-- Nexa Social Network — High-Scale MySQL 8.4 Schema (100+ Users & 10,000+ Videos)
-- Engine: InnoDB | Charset: utf8mb4 | Collation: utf8mb4_unicode_ci
-- =============================================================================

CREATE DATABASE IF NOT EXISTS nexa_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE nexa_db;

-- 1. Users Table (~100 to 100,000+ users)
CREATE TABLE IF NOT EXISTS users (
  username VARCHAR(64) NOT NULL PRIMARY KEY,
  name VARCHAR(128) NOT NULL DEFAULT '',
  email VARCHAR(191) NOT NULL DEFAULT '',
  password VARCHAR(128) NOT NULL DEFAULT '',
  avatar_url TEXT,
  bio TEXT,
  city VARCHAR(100) NOT NULL DEFAULT '',
  country VARCHAR(100) NOT NULL DEFAULT '',
  gender VARCHAR(32) NOT NULL DEFAULT '',
  relationship VARCHAR(64) NOT NULL DEFAULT '',
  dateofb VARCHAR(32) NOT NULL DEFAULT '',
  is_verified TINYINT(1) NOT NULL DEFAULT 0,
  extra_json JSON NULL,
  created_at_ms BIGINT NOT NULL DEFAULT 0,
  UNIQUE KEY uq_users_email (email),
  INDEX idx_users_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Posts & Short-Videos (Reels) Table (Optimized for 10,000+ videos & posts)
CREATE TABLE IF NOT EXISTS posts (
  id VARCHAR(96) NOT NULL PRIMARY KEY,
  username VARCHAR(64) NOT NULL,
  caption TEXT,
  image_url TEXT,
  images_json JSON NULL,
  video_url TEXT,
  media_type VARCHAR(32) NOT NULL DEFAULT 'image',
  location VARCHAR(191) NOT NULL DEFAULT '',
  audio_track VARCHAR(255) NOT NULL DEFAULT '',
  aspect_ratio VARCHAR(16) NOT NULL DEFAULT '1:1',
  hide_likes TINYINT(1) NOT NULL DEFAULT 0,
  disable_comments TINYINT(1) NOT NULL DEFAULT 0,
  like_count INT NOT NULL DEFAULT 0,
  comment_count INT NOT NULL DEFAULT 0,
  share_count INT NOT NULL DEFAULT 0,
  reactions_json JSON NULL,
  created_at VARCHAR(64) NOT NULL DEFAULT '',
  timestamp_ms BIGINT NOT NULL DEFAULT 0,
  INDEX idx_posts_time (timestamp_ms DESC),
  INDEX idx_posts_media_time (media_type, timestamp_ms DESC),
  INDEX idx_posts_user_time (username, timestamp_ms DESC),
  CONSTRAINT fk_posts_user FOREIGN KEY (username) REFERENCES users(username) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Post Likes & Reactions Table
CREATE TABLE IF NOT EXISTS post_likes (
  like_key VARCHAR(128) NOT NULL PRIMARY KEY,
  post_id VARCHAR(96) NOT NULL,
  username VARCHAR(64) NOT NULL,
  emoji VARCHAR(16) NOT NULL DEFAULT '❤️',
  created_at VARCHAR(64) NOT NULL DEFAULT '',
  timestamp_ms BIGINT NOT NULL DEFAULT 0,
  UNIQUE KEY uq_post_user (post_id, username),
  INDEX idx_likes_post (post_id),
  INDEX idx_likes_user (username),
  CONSTRAINT fk_likes_post FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
  CONSTRAINT fk_likes_user FOREIGN KEY (username) REFERENCES users(username) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Nested Comments Table (2-level comment tree via parent_id)
CREATE TABLE IF NOT EXISTS comments (
  id VARCHAR(96) NOT NULL PRIMARY KEY,
  post_id VARCHAR(96) NOT NULL,
  username VARCHAR(64) NOT NULL,
  comment_text TEXT NOT NULL,
  parent_id VARCHAR(96) DEFAULT NULL,
  like_count INT NOT NULL DEFAULT 0,
  created_at VARCHAR(64) NOT NULL DEFAULT '',
  timestamp_ms BIGINT NOT NULL DEFAULT 0,
  INDEX idx_comments_post_time (post_id, timestamp_ms ASC),
  INDEX idx_comments_user (username),
  CONSTRAINT fk_comments_post FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
  CONSTRAINT fk_comments_user FOREIGN KEY (username) REFERENCES users(username) ON DELETE CASCADE,
  CONSTRAINT fk_comments_parent FOREIGN KEY (parent_id) REFERENCES comments(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Social Graph Follows Table
CREATE TABLE IF NOT EXISTS follows (
  follower_username VARCHAR(64) NOT NULL,
  following_username VARCHAR(64) NOT NULL,
  created_at_ms BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (follower_username, following_username),
  INDEX idx_follows_following (following_username),
  CONSTRAINT fk_follows_follower FOREIGN KEY (follower_username) REFERENCES users(username) ON DELETE CASCADE,
  CONSTRAINT fk_follows_following FOREIGN KEY (following_username) REFERENCES users(username) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Blocked Users Table
CREATE TABLE IF NOT EXISTS blocked_users (
  username VARCHAR(64) NOT NULL,
  blocked_username VARCHAR(64) NOT NULL,
  created_at_ms BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (username, blocked_username),
  CONSTRAINT fk_blocked_user FOREIGN KEY (username) REFERENCES users(username) ON DELETE CASCADE,
  CONSTRAINT fk_blocked_target FOREIGN KEY (blocked_username) REFERENCES users(username) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Saved / Bookmarked Posts Table
CREATE TABLE IF NOT EXISTS saved_posts (
  username VARCHAR(64) NOT NULL,
  post_id VARCHAR(96) NOT NULL,
  saved_at VARCHAR(64) NOT NULL DEFAULT '',
  timestamp_ms BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (username, post_id),
  INDEX idx_saved_user_time (username, timestamp_ms DESC),
  CONSTRAINT fk_saved_user FOREIGN KEY (username) REFERENCES users(username) ON DELETE CASCADE,
  CONSTRAINT fk_saved_post FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. 24-Hour Stories Table
CREATE TABLE IF NOT EXISTS stories (
  story_id VARCHAR(96) NOT NULL PRIMARY KEY,
  username VARCHAR(64) NOT NULL,
  payload_json JSON NOT NULL,
  timestamp_ms BIGINT NOT NULL DEFAULT 0,
  INDEX idx_stories_user_time (username, timestamp_ms DESC),
  CONSTRAINT fk_stories_user FOREIGN KEY (username) REFERENCES users(username) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Direct Messages Table
CREATE TABLE IF NOT EXISTS messages (
  msg_id VARCHAR(96) NOT NULL,
  owner_username VARCHAR(64) NOT NULL,
  partner_username VARCHAR(64) NOT NULL,
  sender VARCHAR(64) NOT NULL,
  receiver VARCHAR(64) NOT NULL,
  text_content TEXT,
  payload_json JSON NULL,
  timestamp_ms BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (owner_username, partner_username, msg_id),
  INDEX idx_messages_owner_time (owner_username, timestamp_ms ASC),
  CONSTRAINT fk_messages_owner FOREIGN KEY (owner_username) REFERENCES users(username) ON DELETE CASCADE,
  CONSTRAINT fk_messages_partner FOREIGN KEY (partner_username) REFERENCES users(username) ON DELETE CASCADE,
  CONSTRAINT fk_messages_sender FOREIGN KEY (sender) REFERENCES users(username) ON DELETE CASCADE,
  CONSTRAINT fk_messages_receiver FOREIGN KEY (receiver) REFERENCES users(username) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Real-time Notifications Table
CREATE TABLE IF NOT EXISTS notifications (
  noti_id VARCHAR(96) NOT NULL,
  target_username VARCHAR(64) NOT NULL,
  type VARCHAR(32) NOT NULL DEFAULT 'general',
  from_user VARCHAR(64) NOT NULL DEFAULT '',
  post_id VARCHAR(96) NOT NULL DEFAULT '',
  text_content TEXT,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  payload_json JSON NULL,
  timestamp_ms BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (target_username, noti_id),
  INDEX idx_noti_target_time (target_username, timestamp_ms DESC),
  CONSTRAINT fk_noti_target FOREIGN KEY (target_username) REFERENCES users(username) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. User Reports & Help Feedback Table
CREATE TABLE IF NOT EXISTS user_reports (
  report_id VARCHAR(96) NOT NULL PRIMARY KEY,
  username VARCHAR(64) NOT NULL,
  payload_json JSON NOT NULL,
  timestamp_ms BIGINT NOT NULL DEFAULT 0,
  INDEX idx_reports_user (username),
  CONSTRAINT fk_reports_user FOREIGN KEY (username) REFERENCES users(username) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 12. Media Files Metadata & Storage Table (Supports up to 250MB HD Video & Images)
CREATE TABLE IF NOT EXISTS media_files (
  doc_id VARCHAR(128) NOT NULL PRIMARY KEY,
  folder VARCHAR(32) NOT NULL DEFAULT 'posts',
  file_name VARCHAR(255) NOT NULL DEFAULT '',
  mime_type VARCHAR(64) NOT NULL DEFAULT 'image/jpeg',
  file_path VARCHAR(512) NOT NULL DEFAULT '',
  file_size BIGINT NOT NULL DEFAULT 0,
  base64_data LONGTEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_media_folder (folder)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
