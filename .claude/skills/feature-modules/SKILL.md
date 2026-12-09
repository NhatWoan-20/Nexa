---
name: feature-modules
description: Functional specifications and bug-free implementation rules for all Nexa social network modules. Use when implementing or reviewing features.
---

# Nexa Feature Modules Specification

## 1. Authentication & Onboarding
- **Standard Auth**: Login & Sign Up with SHA-256 password hashing, live validation, and password visibility toggle.
- **Google OAuth**: Browser-compatible OAuth2 / Account Chooser flow that auto-creates `Users/{username}` with `name`, `email`, and `AvatarUrl` populated (never leave `name` null).
- **Password Recovery**: Verification code flow allowing instant password reset on `Users/{username}`.

## 2. Newsfeed, Stories & Interactions
- **Stories Bar**: Horizontal scrollable bar showing followed/active users with vibrant gradient rings and story viewer modal.
- **Post Composer**: Supports multi-line caption, emoji quick-insert, drag-and-drop image upload with instant preview, and automatic Firestore upload.
- **Feed Modes**: Switch between *Khám phá (All)*, *Đang theo dõi (Following)*, and *Xu hướng (Trending by likes+comments)*.
- **Likes & Nested Comments**: Optimistic UI updates for Likes (heart burst animation) + 2-level nested comments (comment + reply to comment) + automatic Notification dispatch to post owner.

## 3. Social Graph (Follow, Block, Search)
- **Follow/Unfollow**: Atomic multi-path update to both `Follow/{me}/following/{them}` and `Follow/{them}/followers/{me}` + notification.
- **Block System**: Blocking a user writes `BlockedUsers/{me}/blocked/{them}: true`, auto-unfollows both ways, and filters blocked users out of Feed, Search, and Profile views.
- **Instant Search**: Debounced (200ms) case-insensitive search across `username`, `name`, and `bio`.

## 4. Realtime Messenger (Chat)
- **Conversation List**: Sorted by `LastMessageTimestamp` descending, showing avatar, display name, last message preview, and relative time.
- **Chat Viewport**: Real-time message synchronization, Enter-to-send, emoji picker, and date/time formatting.

## 5. Profile, Notifications & Reports
- **Profile View**: Gradient cover banner, circular avatar with upload button (for own profile), bio/location/gender/relationship badges, post count / followers / following stats, and user's post grid.
- **Settings & Help/Report**: Edit profile info, change password, manage blocked users list, and submit bug/help reports with optional image attachment.
