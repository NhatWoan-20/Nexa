/**
 * Nexa — Discovery Explore Grid, Unified Search View & Social Follow/Block Graph
 */

import { FirebaseService } from '../backend-service.js';
import { AppState, getPostBgTheme } from '../core/state.js';
import { refreshIcons, showToast, escapeHtml, bindAvatar, bindMediaImage, formatCompactNumber } from '../core/dom-utils.js';
import { refreshAllSocialData, switchTab } from './navigation.js';
import { openPostDetailModal } from './feed.js';
import { openChatWithUser, pushNotification } from './messenger.js';
import { setActiveReelById } from './reels.js';

export function normalizeSearchText(text) {
  if (!text) return '';
  return String(text)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeSearchQuery(query) {
  const norm = normalizeSearchText(query);
  if (!norm) return [];
  return norm.split(' ').filter(Boolean);
}

export function initSearchAndExploreListeners() {
  const searchInput = document.getElementById('globalSearchInput');
  const dropdown = document.getElementById('searchDropdown');

  searchInput?.addEventListener('input', () => {
    const rawQ = searchInput.value.trim();
    const q = normalizeSearchText(rawQ);
    if (!q) {
      if (dropdown) dropdown.style.display = 'none';
      return;
    }

    const blockedSet = AppState.socialBundle?.blockedSet || new Set();
    const matchedUsers = [];
    for (const u of (AppState.socialBundle?.usersMap?.values() || [])) {
      if (!u || !u.username || blockedSet.has(u.username)) continue;
      const hay = normalizeSearchText(`${u.username} ${u.name || ''} ${u.bio || ''}`);
      if (hay.includes(q)) {
        matchedUsers.push(u);
      }
    }

    const matchedPosts = (AppState.socialBundle?.posts || []).filter(p => {
      if (!p || blockedSet.has(p.user)) return false;
      const hay = normalizeSearchText(`${p.caption || ''} ${p.user || ''} ${p.location || ''}`);
      return hay.includes(q);
    }).slice(0, 4);

    if (!dropdown) return;
    dropdown.innerHTML = '';
    dropdown.style.display = 'flex';

    if (matchedUsers.length === 0 && matchedPosts.length === 0) {
      dropdown.innerHTML = `<div style="padding: 0.75rem; color: var(--text-muted); font-size: 0.84rem; text-align: center;">Không tìm thấy kết quả phù hợp</div>`;
      return;
    }

    matchedUsers.slice(0, 6).forEach(u => {
      const row = document.createElement('div');
      row.style.cssText = 'display: flex; align-items: center; gap: 0.65rem; padding: 0.55rem 0.75rem; border-radius: 10px; cursor: pointer;';
      row.innerHTML = `
        <img class="avatar-img s-avatar" style="width: 34px; height: 34px;" />
        <div>
          <div style="font-weight: 700; font-size: 0.86rem;">${escapeHtml(u.name || u.username)}</div>
          <div style="font-size: 0.74rem; color: var(--text-muted);">@${escapeHtml(u.username)}</div>
        </div>
      `;
      bindAvatar(row.querySelector('.s-avatar'), u);
      row.onclick = () => {
        dropdown.style.display = 'none';
        searchInput.value = '';
        AppState.viewedProfileUsername = u.username;
        switchTab('profile');
      };
      dropdown.appendChild(row);
    });

    matchedPosts.forEach(p => {
      const row = document.createElement('div');
      row.style.cssText = 'padding: 0.5rem 0.75rem; border-top: 1px solid var(--border-glass); font-size: 0.8rem; cursor: pointer;';
      row.innerHTML = `<span style="color: #523BE0; font-weight: 700;">${p.videoUrl ? '🎬 Reel' : '📸 Bài viết'} @${escapeHtml(p.user)}:</span> ${escapeHtml((p.caption || '').slice(0, 55))}...`;
      row.onclick = () => {
        dropdown.style.display = 'none';
        searchInput.value = '';
        if (p.videoUrl) {
          setActiveReelById(p.id);
          switchTab('reels');
        } else {
          openPostDetailModal(p);
        }
      };
      dropdown.appendChild(row);
    });
  });

  searchInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const rawQ = searchInput.value.trim();
      if (rawQ) {
        if (dropdown) dropdown.style.display = 'none';
        searchInput.value = '';
        openSearchWithQuery(rawQ);
      }
    }
  });

  document.addEventListener('click', (e) => {
    if (!searchInput?.contains(e.target) && !dropdown?.contains(e.target)) {
      if (dropdown) dropdown.style.display = 'none';
    }
  });

  document.getElementById('refreshSuggestionsBtn')?.addEventListener('click', () => {
    suggestionsExpanded = !suggestionsExpanded;
    renderSuggestions();
  });

  document.getElementById('exploreSearchInput')?.addEventListener('input', (e) => {
    AppState.exploreQuery = e.target.value.trim().toLowerCase();
    renderExploreGrid();
  });
}

let suggestionsExpanded = false;

const SUGGESTION_WEIGHTS = {
  reactedPost: 3.5,    // I reacted to one of their posts
  commentedPost: 4.5,  // I commented on one of their posts
  savedPost: 3.5,      // I saved one of their posts
  sharedInterest: 1.8, // scaled by topic rarity (IDF) and how much I care about that topic
  followsMe: 2.2,
  mutualFollow: 1.2,   // per person I follow who also follows them
  engagedWithMe: 1     // they reacted/commented on my posts
};

const GENERIC_HASHTAGS = new Set([
  'xuhuong', 'xuhuongtiktok', 'fyp', 'viral', 'trending', 'hot', 'xh', 'capcut', 'vietnam'
]);

const TOPIC_KEYWORD_RULES = [
  { tag: 'makeup', pattern: /\b(makeup|make\s*up|trang\s*điểm|làm\s*đẹp|beauty|layout|cô\s*dâu)\b/iu },
  { tag: 'bienhinh', pattern: /\b(biến\s*hình|asoka|transition)\b/iu },
  { tag: 'thucung', pattern: /\b(thú\s*cưng|chihuahua|cứu\s*hộ|pet|dog|cat|mèo|chó|cún)\b/iu },
  { tag: 'design', pattern: /\b(ui\/ux|uiux|design|designer|glassmorphism|gradient|giao\s*diện)\b/iu },
  { tag: 'laptrinh', pattern: /\b(full-stack|backend|mysql|redis|lập\s*trình|engineer|dev|code)\b/iu },
  { tag: 'travel', pattern: /\b(du\s*lịch|travel|vlog|bờ\s*biển|sơn\s*trà|đà\s*lạt|hành\s*trình)\b/iu },
  { tag: 'danang', pattern: /\b(đà\s*nẵng|danang)\b/iu },
  { tag: 'photo', pattern: /\b(nhiếp\s*ảnh|photo|visual|khoảnh\s*khắc|aesthetic)\b/iu }
];

function extractPostTopics(post, author) {
  const tags = new Set();
  const caption = String(post?.caption || '');
  const matches = caption.toLowerCase().matchAll(/#([\p{L}\p{N}_]+)/gu);
  for (const m of matches) {
    tags.add(m[1]);
  }
  const combinedText = `${caption} ${post?.location || ''} ${author?.bio || ''}`;
  for (const rule of TOPIC_KEYWORD_RULES) {
    if (rule.pattern.test(combinedText)) {
      tags.add(rule.tag);
    }
  }
  return tags;
}

function countUserCommentsOnPost(post, flatComments, me) {
  let count = 0;
  if (Array.isArray(flatComments) && flatComments.length > 0) {
    for (const c of flatComments) {
      if (c && c.user === me) count++;
    }
    if (count > 0) return count;
  }
  if (Array.isArray(post?.comments)) {
    for (const rc of post.comments) {
      if (rc?.user === me) count++;
      if (Array.isArray(rc?.children)) {
        for (const ch of rc.children) {
          if (ch?.user === me) count++;
        }
      }
    }
  }
  return count;
}

/**
 * Ranks users I don't follow yet by relevance to what I've interacted with.
 * Pure in-memory computation over the already-loaded social bundle (no extra fetches).
 */
export function getRankedSuggestions(limit = 5) {
  const bundle = AppState.socialBundle;
  const me = AppState.currentUser?.username;
  if (!me || !bundle?.usersMap) return [];

  const followingSet = bundle.followingSet || new Set();
  const blockedSet = bundle.blockedSet || new Set();
  const followRaw = bundle.followRaw || {};
  const posts = bundle.posts || [];
  const commentsByPost = bundle.commentsByPost || new Map();
  const savedPostIds = bundle.savedPostIds || new Set();

  const isCandidate = (uname) => uname && uname !== me && !followingSet.has(uname) && !blockedSet.has(uname);

  const scores = new Map(); // username -> { score, reasons: {} }
  const bump = (uname, amount, reason) => {
    if (!isCandidate(uname) || amount <= 0) return;
    const entry = scores.get(uname) || { score: 0, reasons: {} };
    entry.score += amount;
    entry.reasons[reason] = (entry.reasons[reason] || 0) + amount;
    scores.set(uname, entry);
  };

  // 1. Topic/hashtag document frequency (for IDF weighting so generic tags like #xuhuong count less)
  const postTags = new Map();
  const tagDf = new Map();
  for (const p of posts) {
    const author = bundle.usersMap.get(p.user);
    const tags = extractPostTopics(p, author);
    postTags.set(p.id, tags);
    tags.forEach(t => tagDf.set(t, (tagDf.get(t) || 0) + 1));
  }
  const idf = (tag) => {
    const base = Math.log(1 + Math.max(posts.length, 1) / (tagDf.get(tag) || 1));
    return GENERIC_HASHTAGS.has(tag) ? base * 0.15 : base;
  };

  // 2. Direct engagement with authors + build my interest profile from engaged/followed posts
  const interest = new Map(); // tag -> affinity
  const addInterest = (postId, weight) => {
    (postTags.get(postId) || []).forEach(t => {
      const w = GENERIC_HASHTAGS.has(t) ? weight * 0.15 : weight;
      interest.set(t, (interest.get(t) || 0) + w);
    });
  };

  for (const p of posts) {
    const flatComments = commentsByPost.get(p.id) || commentsByPost.get(p.key) || [];
    const reactedByMe = p.isLiked || !!p.myReaction || !!(p.reactions && p.reactions[me]);
    const myComments = countUserCommentsOnPost(p, flatComments, me);
    const savedByMe = p.isSaved || savedPostIds.has(String(p.id));

    if (p.user === me) {
      addInterest(p.id, 1); // my own topics are a baseline interest signal
      // People who engaged with my content
      const engaged = new Set();
      (p.likes || []).forEach(l => l?.user && engaged.add(l.user));
      flatComments.forEach(c => c?.user && engaged.add(c.user));
      engaged.forEach(u => bump(u, SUGGESTION_WEIGHTS.engagedWithMe, 'engagedWithMe'));
      continue;
    }

    // Content from creators I already follow reflects topics I'm interested in
    if (followingSet.has(p.user)) {
      addInterest(p.id, 1.2);
    }

    if (reactedByMe) {
      bump(p.user, SUGGESTION_WEIGHTS.reactedPost, 'interacted');
      addInterest(p.id, 2.5);
    }
    if (myComments > 0) {
      bump(p.user, SUGGESTION_WEIGHTS.commentedPost * Math.min(myComments, 3), 'interacted');
      addInterest(p.id, 2.5 + Math.min(myComments, 3));
    }
    if (savedByMe) {
      bump(p.user, SUGGESTION_WEIGHTS.savedPost, 'interacted');
      addInterest(p.id, 2.5);
    }
  }

  // 3. Content similarity: candidates who post about topics I care about
  const topTagByUser = new Map();
  if (interest.size > 0) {
    const maxInterest = Math.max(...interest.values(), 1);
    const userTagScore = new Map(); // username -> Map(tag -> score)
    for (const p of posts) {
      if (!isCandidate(p.user)) continue;
      (postTags.get(p.id) || []).forEach(t => {
        const aff = interest.get(t);
        if (!aff) return;
        const s = SUGGESTION_WEIGHTS.sharedInterest * (aff / maxInterest) * idf(t);
        if (!userTagScore.has(p.user)) userTagScore.set(p.user, new Map());
        const m = userTagScore.get(p.user);
        m.set(t, (m.get(t) || 0) + s);
      });
    }
    userTagScore.forEach((tagMap, uname) => {
      let total = 0;
      let best = null;
      tagMap.forEach((s, t) => {
        total += s;
        if (!best || s > best[1]) best = [t, s];
      });
      // Diminishing returns so one prolific poster doesn't dominate
      bump(uname, Math.sqrt(total) * 2.2, 'sharedInterest');
      if (best) topTagByUser.set(uname, best[0]);
    });
  }

  // 4. Social graph signals
  const myFollowers = followRaw?.[me]?.followers || {};
  Object.keys(myFollowers).forEach(u => bump(u, SUGGESTION_WEIGHTS.followsMe, 'followsMe'));

  const mutualCount = new Map();
  followingSet.forEach(friend => {
    Object.keys(followRaw?.[friend]?.following || {}).forEach(u => {
      if (isCandidate(u)) mutualCount.set(u, (mutualCount.get(u) || 0) + 1);
    });
  });
  mutualCount.forEach((n, u) => bump(u, SUGGESTION_WEIGHTS.mutualFollow * n, 'mutual'));

  // 5. Assemble every eligible unfollowed user (zero-score users fill remaining slots by popularity)
  const popularity = new Map();
  for (const p of posts) popularity.set(p.user, (popularity.get(p.user) || 0) + (p.likeCount || 0));

  const ranked = [];
  for (const u of bundle.usersMap.values()) {
    if (!isCandidate(u.username)) continue;
    const entry = scores.get(u.username) || { score: 0, reasons: {} };
    ranked.push({
      user: u,
      score: entry.score,
      reasons: entry.reasons,
      topTag: topTagByUser.get(u.username) || null,
      mutualCount: mutualCount.get(u.username) || 0,
      popularity: popularity.get(u.username) || 0
    });
  }

  ranked.sort((a, b) =>
    (b.score - a.score) ||
    (b.popularity - a.popularity) ||
    String(a.user.name || a.user.username).localeCompare(String(b.user.name || b.user.username), 'vi')
  );

  return limit > 0 ? ranked.slice(0, limit) : ranked;
}

// ============================================================================
// VIEWED POSTS TRACKING (DUAL-LAYER: localStorage + Users/{username}.viewedPosts)
// ============================================================================

let viewedPostsSet = null;
let viewedPostsOwner = null;
let viewedPostsPersistTimer = null;

function getViewedPostsKey() {
  const me = AppState.currentUser?.username;
  return me ? `nexa_viewed_posts_${me}` : 'nexa_viewed_posts_anon';
}

export function loadViewedPostsSet() {
  const me = AppState.currentUser?.username || 'anon';
  const key = getViewedPostsKey();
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

  const bundleUser = me !== 'anon' ? AppState.socialBundle?.usersMap?.get(me) : null;
  const serverViewed = bundleUser?.viewedPosts || AppState.currentUser?.viewedPosts;
  if (Array.isArray(serverViewed)) {
    serverViewed.forEach(id => {
      if (id) merged.add(String(id));
    });
  }

  viewedPostsSet = merged;
  viewedPostsOwner = me;

  try {
    localStorage.setItem(key, JSON.stringify([...viewedPostsSet]));
  } catch {}
}

function saveViewedPostsSet() {
  if (!viewedPostsSet) return;
  const key = getViewedPostsKey();
  const list = [...viewedPostsSet];

  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch {}

  const owner = AppState.currentUser?.username;
  if (owner) {
    if (AppState.currentUser) {
      AppState.currentUser.viewedPosts = list;
      try {
        localStorage.setItem('nexa_user', JSON.stringify(AppState.currentUser));
      } catch {}
    }
    const bundleUser = AppState.socialBundle?.usersMap?.get(owner);
    if (bundleUser) {
      bundleUser.viewedPosts = list;
    }

    if (viewedPostsPersistTimer) clearTimeout(viewedPostsPersistTimer);
    viewedPostsPersistTimer = setTimeout(() => {
      FirebaseService.update(`Users/${owner}`, { viewedPosts: list }).catch(() => {});
    }, 250);
  }
}

export function isPostViewed(postId) {
  if (!postId) return false;
  const me = AppState.currentUser?.username || 'anon';
  if (!viewedPostsSet || viewedPostsOwner !== me) loadViewedPostsSet();
  return viewedPostsSet.has(String(postId));
}

export function markPostAsViewed(postId) {
  if (!postId) return;
  const me = AppState.currentUser?.username || 'anon';
  if (!viewedPostsSet || viewedPostsOwner !== me) loadViewedPostsSet();
  const strId = String(postId);
  if (!viewedPostsSet.has(strId)) {
    viewedPostsSet.add(strId);
    saveViewedPostsSet();
  }
}

/**
 * Partitions an already-ranked post list into unviewed-first (top) and viewed-last (bottom),
 * preserving the priority ranking within each partition.
 * When all posts in the current feed view have been viewed, resets their viewed state
 * to start a fresh cycle (matching Reels' partitionReelsByWatched behavior).
 */
export function partitionPostsByViewed(rankedPosts) {
  if (!Array.isArray(rankedPosts) || rankedPosts.length === 0) {
    return { unviewed: [], viewed: [], all: [] };
  }

  const me = AppState.currentUser?.username || 'anon';
  if (!viewedPostsSet || viewedPostsOwner !== me) loadViewedPostsSet();

  const unviewed = [];
  const viewed = [];

  for (const post of rankedPosts) {
    if (isPostViewed(post.id)) {
      viewed.push(post);
    } else {
      unviewed.push(post);
    }
  }

  // If the user has viewed every post in this feed list, reset their viewed flags to start a fresh cycle
  if (unviewed.length === 0 && viewed.length > 0) {
    for (const p of viewed) {
      viewedPostsSet.delete(String(p.id));
    }
    saveViewedPostsSet();
    return { unviewed: viewed, viewed: [], all: [...viewed] };
  }

  return { unviewed, viewed, all: [...unviewed, ...viewed] };
}

/**
 * Ranks a list of posts for the user's feed prioritizing:
 *  0. Bài viết chưa xem lên trên đầu, bài viết đã xem xuống dưới (tương tự Reels)
 *  1. Chủ đề quan tâm (topic/hashtag affinity from posts reacted to, commented on, saved, or followed + author interaction history)
 *  2. Người đang follow và follower (following status, follower status, and mutual follow)
 *  3. Thời gian đăng bài (recency time-decay + timestamp tie-breaker)
 */
export function rankPostsForFeed(postList, { partitionByViewed = true } = {}) {
  if (!Array.isArray(postList) || postList.length <= 1) {
    return Array.isArray(postList) ? [...postList] : [];
  }

  const bundle = AppState.socialBundle;
  const me = AppState.currentUser?.username;
  if (!bundle) {
    const fallbackSorted = [...postList].sort((a, b) => (b.timestampMs || 0) - (a.timestampMs || 0));
    return partitionByViewed ? partitionPostsByViewed(fallbackSorted).all : fallbackSorted;
  }

  const allPosts = bundle.posts?.length ? bundle.posts : postList;
  const usersMap = bundle.usersMap || new Map();
  const followingSet = bundle.followingSet || new Set();
  const followRaw = bundle.followRaw || {};
  const myFollowers = (me && followRaw?.[me]?.followers) || {};
  const commentsByPost = bundle.commentsByPost || new Map();
  const savedPostIds = bundle.savedPostIds || new Set();

  // 1. Extract topics for all posts and compute IDF weights
  const postTags = new Map();
  const tagDf = new Map();
  for (const p of allPosts) {
    const tags = extractPostTopics(p, usersMap.get(p.user));
    postTags.set(p.id, tags);
    tags.forEach(t => tagDf.set(t, (tagDf.get(t) || 0) + 1));
  }
  const idf = (tag) => {
    const base = Math.log(1 + Math.max(allPosts.length, 1) / (tagDf.get(tag) || 1));
    return GENERIC_HASHTAGS.has(tag) ? base * 0.15 : base;
  };

  // 2. Build user topic interest profile & per-author engagement history
  const interest = new Map(); // tag -> weight
  const authorAffinity = new Map(); // username -> engagement weight
  const addInterest = (postId, weight) => {
    (postTags.get(postId) || []).forEach(t => {
      const w = GENERIC_HASHTAGS.has(t) ? weight * 0.15 : weight;
      interest.set(t, (interest.get(t) || 0) + w);
    });
  };
  const bumpAuthor = (uname, weight) => {
    if (!uname || uname === me) return;
    authorAffinity.set(uname, (authorAffinity.get(uname) || 0) + weight);
  };

  for (const p of allPosts) {
    const flatComments = commentsByPost.get(p.id) || commentsByPost.get(p.key) || [];
    const reactedByMe = p.isLiked || !!p.myReaction || !!(me && p.reactions && p.reactions[me]);
    const myComments = me ? countUserCommentsOnPost(p, flatComments, me) : 0;
    const savedByMe = p.isSaved || savedPostIds.has(String(p.id));

    if (me && p.user === me) {
      addInterest(p.id, 1);
      continue;
    }

    if (followingSet.has(p.user)) {
      addInterest(p.id, 1.2);
    }
    if (reactedByMe) {
      addInterest(p.id, 2.5);
      bumpAuthor(p.user, 1.8);
    }
    if (myComments > 0) {
      addInterest(p.id, 2.5 + Math.min(myComments, 3));
      bumpAuthor(p.user, 2.4 * Math.min(myComments, 2));
    }
    if (savedByMe) {
      addInterest(p.id, 2.5);
      bumpAuthor(p.user, 1.8);
    }
  }

  const maxInterest = interest.size > 0 ? Math.max(...interest.values(), 1) : 1;
  let maxTs = 0;
  for (const p of postList) {
    if ((p.timestampMs || 0) > maxTs) maxTs = p.timestampMs;
  }
  const nowMs = Date.now();

  // 3. Score each post by (Topic Interest + Following/Follower Relationship + Post Time)
  const postScores = new Map();
  for (const p of postList) {
    // (A) Chủ đề quan tâm: topic/hashtag match + historical interaction with this author
    let rawTopicMatch = 0;
    if (interest.size > 0) {
      const tags = postTags.get(p.id) || extractPostTopics(p, usersMap.get(p.user));
      tags.forEach(t => {
        const aff = interest.get(t);
        if (aff) {
          rawTopicMatch += (aff / maxInterest) * idf(t);
        }
      });
    }
    const topicScore = Math.min(6, Math.sqrt(rawTopicMatch) * 2.8);
    const authorScore = Math.min(3.2, (authorAffinity.get(p.user) || 0) * 0.75);
    const interestPriority = topicScore + authorScore;

    // (B) Người đang follow & follower
    let relationshipScore = 0;
    if (me && p.user === me) {
      relationshipScore += 4.5;
      // Keep a newly created post by the current user pinned at the top right after publishing
      if (p.timestampMs && Math.abs(nowMs - p.timestampMs) < 30 * 60 * 1000) {
        relationshipScore += 40;
      }
    } else if (me) {
      if (followingSet.has(p.user)) relationshipScore += 4.2; // người đang follow
      if (myFollowers[p.user]) relationshipScore += 2.6;      // follower
    }

    // (C) Thời gian đăng bài (smooth time decay + recent post freshness)
    const ts = p.timestampMs || 0;
    const ageHours = maxTs > 0 && ts > 0 ? Math.max(0, (maxTs - ts) / (1000 * 60 * 60)) : 240;
    let recencyScore = 4.5 / (1 + ageHours / 60);
    if (ts > 0 && Math.abs(nowMs - ts) < 2 * 60 * 60 * 1000) {
      recencyScore += 3;
    }

    postScores.set(p.id, interestPriority + relationshipScore + recencyScore);
  }

  const ranked = [...postList].sort((a, b) =>
    ((postScores.get(b.id) || 0) - (postScores.get(a.id) || 0)) ||
    ((b.timestampMs || 0) - (a.timestampMs || 0))
  );

  return partitionByViewed ? partitionPostsByViewed(ranked).all : ranked;
}

function describeSuggestionReason(s) {
  if (s.score <= 0) return 'Gợi ý phổ biến trên Nexa';
  const [topReason] = Object.entries(s.reasons).sort((a, b) => b[1] - a[1])[0] || [];
  switch (topReason) {
    case 'interacted': return 'Bạn từng tương tác nội dung';
    case 'sharedInterest': return s.topTag && !GENERIC_HASHTAGS.has(s.topTag)
      ? `Liên quan tới #${s.topTag}`
      : 'Nội dung bạn quan tâm';
    case 'followsMe': return 'Đang theo dõi bạn';
    case 'mutual': return `${s.mutualCount} người bạn theo dõi cũng theo dõi`;
    case 'engagedWithMe': return 'Đã tương tác với bài của bạn';
    default: return 'Gợi ý cho bạn';
  }
}

export function renderSuggestions() {
  const list = document.getElementById('suggestionsList');
  if (!list || !AppState.currentUser) return;
  list.innerHTML = '';

  const allSuggestions = getRankedSuggestions(0);
  const toggleBtn = document.getElementById('refreshSuggestionsBtn');
  if (toggleBtn) {
    if (allSuggestions.length <= 5) {
      toggleBtn.style.display = 'none';
    } else {
      toggleBtn.style.display = 'inline-block';
      toggleBtn.textContent = suggestionsExpanded ? 'Thu gọn' : 'Xem tất cả';
    }
  }

  const suggestions = suggestionsExpanded ? allSuggestions : allSuggestions.slice(0, 5);
  if (suggestions.length === 0) {
    list.innerHTML = `<div style="font-size: 0.8rem; color: var(--text-muted); text-align: center; padding: 0.4rem 0;">Bạn đã theo dõi tất cả mọi người 🎉</div>`;
    return;
  }

  suggestions.forEach(s => {
    const u = s.user;
    const reason = describeSuggestionReason(s);
    const row = document.createElement('div');
    row.style.cssText = 'display: flex; align-items: center; justify-content: space-between; gap: 0.5rem;';
    row.innerHTML = `
      <div class="sug-user" style="display: flex; align-items: center; gap: 0.6rem; cursor: pointer; min-width: 0;">
        <div class="avatar-ring" style="width: 38px; height: 38px; flex-shrink: 0;">
          <img class="avatar-img sug-avatar" style="width: 32px; height: 32px;" />
        </div>
        <div style="min-width: 0;">
          <div style="font-weight: 700; font-size: 0.85rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(u.name)}</div>
          <div style="font-size: 0.72rem; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">@${escapeHtml(u.username)}</div>
          <div style="font-size: 0.68rem; color: #523BE0; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(reason)}</div>
        </div>
      </div>
      <button class="btn-gradient sug-follow-btn" style="flex-shrink: 0; white-space: nowrap; padding: 0.35rem 0.75rem; font-size: 0.75rem; border-radius: 999px;">
        Theo dõi
      </button>
    `;
    bindAvatar(row.querySelector('.sug-avatar'), u);
    row.querySelector('.sug-user').onclick = () => {
      AppState.viewedProfileUsername = u.username;
      switchTab('profile');
    };
    row.querySelector('.sug-follow-btn').onclick = () => toggleFollowUser(u.username);
    list.appendChild(row);
  });
}

export function renderExploreGrid() {
  const grid = document.getElementById('exploreUsersGrid');
  if (!grid || !AppState.currentUser) return;
  grid.innerHTML = '';

  const me = AppState.currentUser.username;
  const q = AppState.exploreQuery || '';

  for (const u of AppState.socialBundle.usersMap.values()) {
    if (u.username === me || AppState.socialBundle.blockedSet.has(u.username)) continue;
    if (q) {
      const hay = `${u.username} ${u.name} ${u.bio} ${u.city}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }

    const isFollowing = AppState.socialBundle.followingSet.has(u.username);
    const card = document.createElement('div');
    card.className = 'glass-card glass-card-interactive';
    card.style.cssText = 'padding: 1.25rem; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 0.65rem;';
    card.innerHTML = `
      <div class="avatar-ring" style="width: 72px; height: 72px; cursor: pointer;">
        <img class="avatar-img exp-avatar" style="width: 66px; height: 66px;" />
      </div>
      <div>
        <div style="font-weight: 800; font-size: 0.98rem;">${escapeHtml(u.name)}</div>
        <div style="font-size: 0.78rem; color: #523BE0; font-weight: 600;">@${escapeHtml(u.username)}</div>
      </div>
      <p style="font-size: 0.8rem; color: var(--text-secondary); line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; min-height: 2.2rem;">
        ${escapeHtml(u.bio || 'Thành viên cộng đồng Nexa')}
      </p>
      <div style="display: flex; gap: 0.5rem; width: 100%; margin-top: 0.35rem;">
        <button class="${isFollowing ? 'btn-secondary' : 'btn-gradient'} exp-follow-btn" style="flex: 1; padding: 0.45rem; font-size: 0.8rem;">
          ${isFollowing ? 'Bỏ theo dõi' : 'Theo dõi'}
        </button>
        <button class="btn-secondary exp-chat-btn" title="Nhắn tin" style="padding: 0.45rem 0.7rem;">
          <i data-lucide="message-circle" style="width: 16px; height: 16px;"></i>
        </button>
      </div>
    `;
    bindAvatar(card.querySelector('.exp-avatar'), u);
    card.querySelector('.avatar-ring').onclick = () => {
      AppState.viewedProfileUsername = u.username;
      switchTab('profile');
    };
    card.querySelector('.exp-follow-btn').onclick = () => toggleFollowUser(u.username);
    card.querySelector('.exp-chat-btn').onclick = () => {
      switchTab('messages');
      openChatWithUser(u.username);
    };
    grid.appendChild(card);
  }
  refreshIcons();
}

// ============================================================================
// MODULE: FOLLOW / UNFOLLOW & BLOCK / UNBLOCK
// ============================================================================

export async function toggleFollowUser(targetUsername) {
  const me = AppState.currentUser.username;
  if (!me || me === targetUsername) return;

  const isFollowing = AppState.socialBundle.followingSet.has(targetUsername);
  // Optimistic update so rapid clicks or in-place UI bindings see the new state immediately
  if (isFollowing) {
    AppState.socialBundle.followingSet.delete(targetUsername);
  } else {
    AppState.socialBundle.followingSet.add(targetUsername);
  }

  try {
    if (isFollowing) {
      await Promise.all([
        FirebaseService.remove(`Follow/${me}/following/${targetUsername}`),
        FirebaseService.remove(`Follow/${targetUsername}/followers/${me}`)
      ]);
      showToast(`Đã bỏ theo dõi @${targetUsername}`);
    } else {
      await Promise.all([
        FirebaseService.set(`Follow/${me}/following/${targetUsername}`, true),
        FirebaseService.set(`Follow/${targetUsername}/followers/${me}`, true)
      ]);
      await pushNotification(targetUsername, {
        type: 'follow',
        fromUser: me,
        message: `@${me} đã bắt đầu theo dõi bạn ✨`
      });
      showToast(`Đang theo dõi @${targetUsername}! ✨`, 'success');
    }
    await refreshAllSocialData();
  } catch (err) {
    if (isFollowing) {
      AppState.socialBundle.followingSet.add(targetUsername);
    } else {
      AppState.socialBundle.followingSet.delete(targetUsername);
    }
    showToast('Lỗi thao tác theo dõi: ' + err.message, 'error');
  }
}

export async function blockUser(targetUsername) {
  const me = AppState.currentUser.username;
  if (!me || me === targetUsername) return;
  try {
    if (AppState.activeChatPartner === targetUsername) {
      if (AppState.activeChatStreamPath) {
        FirebaseService.unsubscribe(AppState.activeChatStreamPath);
        AppState.activeChatStreamPath = null;
      }
      AppState.activeChatPartner = null;
      const chatEmpty = document.getElementById('chatEmptyState');
      const chatActive = document.getElementById('chatActiveContainer');
      const chatStream = document.getElementById('chatMessagesStream');
      if (chatEmpty) chatEmpty.style.display = 'block';
      if (chatActive) chatActive.style.display = 'none';
      if (chatStream) chatStream.innerHTML = '';
    }
    await Promise.all([
      FirebaseService.set(`BlockedUsers/${me}/blocked/${targetUsername}`, true),
      FirebaseService.remove(`Follow/${me}/following/${targetUsername}`),
      FirebaseService.remove(`Follow/${me}/followers/${targetUsername}`),
      FirebaseService.remove(`Follow/${targetUsername}/following/${me}`),
      FirebaseService.remove(`Follow/${targetUsername}/followers/${me}`)
    ]);
    showToast(`Đã chặn người dùng @${targetUsername}`);
    await refreshAllSocialData();
    switchTab('feed');
  } catch (err) {
    showToast('Lỗi chặn người dùng: ' + err.message, 'error');
  }
}

export async function unblockUser(targetUsername) {
  const me = AppState.currentUser.username;
  if (!me || !targetUsername) return;
  try {
    await FirebaseService.remove(`BlockedUsers/${me}/blocked/${targetUsername}`);
    showToast(`Đã bỏ chặn @${targetUsername}! ✨`, 'success');
    await refreshAllSocialData();
  } catch (err) {
    showToast('Lỗi bỏ chặn: ' + err.message, 'error');
  }
}

// ============================================================================
// MODULE: PROFILE, FOLLOWERS MODAL, SETTINGS & REPORTS
// ============================================================================

export let searchViewActiveTag = 'all';

const RECENT_SEARCHES_LIMIT = 6;
const MAX_RECOMMENDED_POSTS = 6;

const TOPIC_TAG_RULES = {
  tech: { hashtags: ['tech', 'code', 'coding', 'dev', 'developer', 'programming', 'ai'], keywords: ['cong nghe', 'lap trinh', 'code', 'developer'] },
  photo: { hashtags: ['photo', 'photography', 'nhiepanh', 'aesthetic'], keywords: ['nhiep anh', 'photography', 'photo'] },
  design: { hashtags: ['design', 'uiux', 'ui', 'ux', 'graphic'], keywords: ['thiet ke', 'design', 'ui/ux'] },
  travel: { hashtags: ['travel', 'dulich', 'trip', 'vlog'], keywords: ['du lich', 'travel', 'hanh trinh'] },
  music: { hashtags: ['music', 'song', 'amnhac', 'audio'], keywords: ['am nhac', 'music', 'bai hat'] }
};

function recentSearchesKey() {
  const me = AppState.currentUser?.username || 'guest';
  return `nexa_recent_searches_${me}`;
}

export function getRecentSearches() {
  try {
    const raw = localStorage.getItem(recentSearchesKey());
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter(x => typeof x === 'string' && x.trim()).slice(0, RECENT_SEARCHES_LIMIT) : [];
  } catch {
    return [];
  }
}

export function saveRecentSearch(query) {
  const q = (query || '').trim();
  if (!q) return;
  const list = getRecentSearches().filter(item => normalizeSearchText(item) !== normalizeSearchText(q));
  list.unshift(q);
  localStorage.setItem(recentSearchesKey(), JSON.stringify(list.slice(0, RECENT_SEARCHES_LIMIT)));
}

export function removeRecentSearch(query) {
  const list = getRecentSearches().filter(item => item !== query);
  localStorage.setItem(recentSearchesKey(), JSON.stringify(list));
}

export function clearRecentSearches() {
  localStorage.removeItem(recentSearchesKey());
}

function getEngagementStats(post) {
  const likes = Number(post?.likeCount) || (Array.isArray(post?.likes) ? post.likes.length : 0);
  const comments = Number(post?.totalCommentCount) || (Array.isArray(post?.comments) ? post.comments.length : 0);
  const shares = Number(post?.shareCount) || 0;
  const totalInteractions = likes + comments + shares;
  const score = likes * 2 + comments * 3 + shares * 4;
  return { likes, comments, shares, totalInteractions, score };
}

function compareByEngagementDesc(a, b) {
  const statsA = getEngagementStats(a);
  const statsB = getEngagementStats(b);
  if (statsB.score !== statsA.score) return statsB.score - statsA.score;
  if (statsB.totalInteractions !== statsA.totalInteractions) return statsB.totalInteractions - statsA.totalInteractions;
  if (statsB.likes !== statsA.likes) return statsB.likes - statsA.likes;
  if (statsB.comments !== statsA.comments) return statsB.comments - statsA.comments;
  return (Number(b?.timestampMs) || 0) - (Number(a?.timestampMs) || 0);
}

function extractHashtagsFromText(text) {
  if (!text) return [];
  const matches = String(text).match(/#[\p{L}\p{N}_]+/gu) || [];
  return matches.map(m => m.slice(1));
}

function getPostHashtags(post) {
  const set = new Set();
  extractHashtagsFromText(post?.caption).forEach(tag => set.add(normalizeSearchText(tag)));
  return set;
}

function getPostSearchHaystack(post) {
  const author = post?.author || null;
  return normalizeSearchText([
    post?.caption || '',
    post?.user || '',
    author?.name || '',
    author?.username || '',
    post?.location || '',
    post?.audioTrack || ''
  ].join(' '));
}

function postMatchesTokens(post, tokens) {
  if (!tokens.length) return true;
  const hay = getPostSearchHaystack(post);
  const hashtags = getPostHashtags(post);
  return tokens.every(token => {
    const bare = token.startsWith('#') ? token.slice(1) : token;
    if (hay.includes(bare)) return true;
    for (const tag of hashtags) {
      if (tag.includes(bare)) return true;
    }
    return false;
  });
}

function userMatchesTokens(user, tokens) {
  if (!tokens.length) return true;
  const hay = normalizeSearchText(`${user?.username || ''} ${user?.name || ''} ${user?.bio || ''} ${user?.city || ''}`);
  return tokens.every(token => hay.includes(token.startsWith('#') ? token.slice(1) : token));
}

function postMatchesTopicTag(post, tag) {
  if (!post) return false;
  if (tag === 'posts') return !post.videoUrl;
  if (tag === 'reels') return !!post.videoUrl;
  if (tag === 'trending') return getEngagementStats(post).totalInteractions > 0;
  const rule = TOPIC_TAG_RULES[tag];
  if (!rule) return true;
  const hashtags = getPostHashtags(post);
  if (rule.hashtags.some(h => hashtags.has(normalizeSearchText(h)))) return true;
  const hay = getPostSearchHaystack(post);
  if (rule.keywords.some(k => hay.includes(normalizeSearchText(k)))) return true;
  if (tag === 'photo') return !!(post.imageUrl || (post.images && post.images.length));
  if (tag === 'travel') return !!post.location;
  if (tag === 'music') return !!post.audioTrack;
  return false;
}

function computeTrendingHashtags(posts, limit = 8) {
  const stats = new Map();
  posts.forEach(post => {
    if (!post) return;
    const engagement = Math.max(1, getEngagementStats(post).score);
    const seen = new Set();
    extractHashtagsFromText(post.caption).forEach(raw => {
      const key = normalizeSearchText(raw);
      if (!key || seen.has(key) || GENERIC_HASHTAGS.has(key)) return;
      seen.add(key);
      const entry = stats.get(key) || { tag: raw, key, count: 0, score: 0 };
      entry.count += 1;
      entry.score += engagement;
      stats.set(key, entry);
    });
  });
  return Array.from(stats.values())
    .sort((a, b) => b.score - a.score || b.count - a.count)
    .slice(0, limit);
}

function renderRecentSearchesBar(rawQ = '') {
  const section = document.getElementById('searchRecentSection');
  if (!section) return;
  const recent = getRecentSearches();
  if (rawQ || recent.length === 0) {
    section.style.display = 'none';
    section.innerHTML = '';
    return;
  }
  section.style.display = 'flex';
  section.innerHTML = `
    <div class="search-recent-chips">
      <span style="font-size: 0.74rem; font-weight: 700; color: var(--text-muted); margin-right: 0.2rem;">Gần đây:</span>
      ${recent.map(q => `
        <span class="search-recent-chip" data-recent-query="${escapeHtml(q)}">
          <span>${escapeHtml(q)}</span>
          <button type="button" class="search-recent-chip-del" data-recent-del="${escapeHtml(q)}" title="Xóa">✕</button>
        </span>
      `).join('')}
      <button type="button" class="search-ac-clear-btn" id="searchClearAllRecentBtn" style="margin-left: 0.25rem;">Xóa hết</button>
    </div>
  `;
  section.querySelectorAll('.search-recent-chip').forEach(chip => {
    chip.addEventListener('click', (e) => {
      if (e.target.closest('.search-recent-chip-del')) return;
      applySearchQuery(chip.dataset.recentQuery || '');
    });
  });
  section.querySelectorAll('.search-recent-chip-del').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      removeRecentSearch(btn.dataset.recentDel || '');
      renderRecentSearchesBar(rawQ);
    });
  });
  section.querySelector('#searchClearAllRecentBtn')?.addEventListener('click', () => {
    clearRecentSearches();
    renderRecentSearchesBar(rawQ);
  });
}

function applySearchQuery(query) {
  const input = document.getElementById('searchViewInput');
  const clearBtn = document.getElementById('searchViewClearBtn');
  const q = (query || '').trim();
  if (input) input.value = q;
  if (clearBtn) clearBtn.style.display = q ? 'flex' : 'none';
  if (q) saveRecentSearch(q);
  renderSearchView();
}

export function openSearchWithQuery(query) {
  switchTab('search');
  applySearchQuery(query);
}

export function initSearchViewListeners() {
  const searchInput = document.getElementById('searchViewInput');
  const clearBtn = document.getElementById('searchViewClearBtn');

  searchInput?.addEventListener('input', () => {
    const q = searchInput.value.trim();
    if (clearBtn) clearBtn.style.display = q ? 'flex' : 'none';
    renderSearchView();
  });

  searchInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const q = searchInput.value.trim();
      if (q) saveRecentSearch(q);
      renderSearchView();
    } else if (e.key === 'Escape') {
      if (searchInput.value) {
        searchInput.value = '';
        if (clearBtn) clearBtn.style.display = 'none';
        renderSearchView();
      }
    }
  });

  clearBtn?.addEventListener('click', () => {
    if (searchInput) searchInput.value = '';
    clearBtn.style.display = 'none';
    renderSearchView();
    searchInput?.focus();
  });

  // Simple 4-tab filter selector
  document.querySelectorAll('.search-pill-btn').forEach(pill => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('.search-pill-btn').forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      searchViewActiveTag = pill.dataset.tag || 'all';
      renderSearchView();
    });
  });
}

export function renderSearchView() {
  const grid = document.getElementById('searchMediaGrid');
  const usersContainer = document.getElementById('searchUsersContainer');
  if (!grid) return;

  const rawQ = (document.getElementById('searchViewInput')?.value || '').trim();
  const tokens = tokenizeSearchQuery(rawQ);
  const posts = AppState.socialBundle?.posts || [];
  const usersMap = AppState.socialBundle?.usersMap || new Map();
  const allUsers = Array.from(usersMap.values());
  const me = AppState.currentUser?.username;
  const blockedSet = AppState.socialBundle?.blockedSet || new Set();
  const followingSet = AppState.socialBundle?.followingSet || new Set();

  const visiblePosts = posts.filter(p => p && !blockedSet.has(p.user));

  renderRecentSearchesBar(rawQ);

  // 1. FILTER & RENDER USERS
  const shouldSearchUsers = searchViewActiveTag === 'users' || (searchViewActiveTag === 'all' && tokens.length > 0);
  let matchedUsers = [];

  if (shouldSearchUsers) {
    matchedUsers = allUsers.filter(u => {
      if (!u || !u.username || blockedSet.has(u.username)) return false;
      if (tokens.length > 0) return userMatchesTokens(u, tokens);
      return searchViewActiveTag === 'users';
    });

    if (searchViewActiveTag === 'users' && tokens.length === 0) {
      const ranked = getRankedSuggestions(0);
      const rankedNames = new Set(ranked.map(s => s.user?.username));
      matchedUsers.sort((a, b) => {
        const aRanked = rankedNames.has(a.username) ? 0 : 1;
        const bRanked = rankedNames.has(b.username) ? 0 : 1;
        if (aRanked !== bRanked) return aRanked - bRanked;
        return (b.followersCount || 0) - (a.followersCount || 0);
      });
    }

    if (searchViewActiveTag === 'all' && tokens.length > 0) {
      matchedUsers = matchedUsers.slice(0, 4);
    }
  }

  if (usersContainer) {
    if (shouldSearchUsers && matchedUsers.length > 0) {
      usersContainer.style.display = 'block';
      usersContainer.innerHTML = `
        <div class="search-users-grid">
          ${matchedUsers.map(u => {
            const isSelf = u.username === me;
            const isFollowing = followingSet.has(u.username);
            return `
            <div class="search-user-card" data-username="${escapeHtml(u.username)}">
              <div class="avatar-ring">
                <img class="avatar-img search-user-avatar" />
              </div>
              <div class="search-user-info">
                <div class="search-user-name">${escapeHtml(u.name || u.username)}</div>
                <div class="search-user-handle">@${escapeHtml(u.username)}</div>
                ${u.bio ? `<div class="search-user-bio">${escapeHtml(u.bio)}</div>` : ''}
              </div>
              <button type="button" class="search-user-action-btn ${isSelf ? 'self' : (isFollowing ? 'following' : '')}" data-follow-user="${escapeHtml(u.username)}" ${isSelf ? 'disabled' : ''}>
                ${isSelf ? 'Bạn' : (isFollowing ? 'Đang theo dõi' : 'Theo dõi')}
              </button>
            </div>`;
          }).join('')}
        </div>
      `;

      usersContainer.querySelectorAll('.search-user-card').forEach(card => {
        const username = card.dataset.username;
        const u = usersMap.get(username);
        if (u) {
          bindAvatar(card.querySelector('.search-user-avatar'), u);
        }
        card.addEventListener('click', () => {
          if (rawQ) saveRecentSearch(rawQ);
          AppState.viewedProfileUsername = username;
          switchTab('profile');
        });
      });
      usersContainer.querySelectorAll('[data-follow-user]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const username = btn.dataset.followUser;
          if (!username || username === me) return;
          toggleFollowUser(username);
        });
      });
    } else if (searchViewActiveTag === 'users') {
      usersContainer.style.display = 'block';
      usersContainer.innerHTML = `
        <div style="color: var(--text-muted); text-align: center; padding: 3rem 1rem;">
          <i data-lucide="user-x" style="width: 44px; height: 44px; margin-bottom: 0.75rem; color: #523BE0;"></i>
          <div style="font-size: 1.05rem; font-weight: 700; color: var(--text-primary); margin-bottom: 0.35rem;">Không tìm thấy tài khoản nào</div>
          <div style="font-size: 0.84rem;">Thử tìm kiếm với tên người dùng hoặc biệt danh khác!</div>
        </div>
      `;
    } else {
      usersContainer.style.display = 'none';
      usersContainer.innerHTML = '';
    }
  }

  // 2. FILTER & RENDER MEDIA GRID
  if (searchViewActiveTag === 'users') {
    grid.style.display = 'none';
    refreshIcons();
    return;
  }

  grid.style.display = 'grid';

  // Filter posts by search query and active tab
  const tagMatchedPosts = visiblePosts.filter(post => {
    if (tokens.length > 0 && !postMatchesTokens(post, tokens)) return false;
    return postMatchesTopicTag(post, searchViewActiveTag);
  });

  // Sort strictly from highest to lowest engagement; limit to top 6 when recommending (!rawQ)
  const sortedMatches = [...tagMatchedPosts].sort(compareByEngagementDesc);
  const orderedPosts = tokens.length > 0
    ? sortedMatches.slice(0, 24)
    : sortedMatches.slice(0, MAX_RECOMMENDED_POSTS);

  grid.innerHTML = '';

  if (orderedPosts.length === 0) {
    grid.innerHTML = `
      <div style="grid-column: 1 / -1; color: var(--text-muted); text-align: center; padding: 3rem 1rem;">
        <i data-lucide="search-x" style="width: 44px; height: 44px; margin-bottom: 0.75rem; color: #523BE0;"></i>
        <div style="font-size: 1.05rem; font-weight: 700; color: var(--text-primary); margin-bottom: 0.35rem;">Không tìm thấy bài viết nào</div>
        <div style="font-size: 0.84rem;">Thử tìm kiếm với từ khóa khác!</div>
      </div>
    `;
    refreshIcons();
    return;
  }

  orderedPosts.forEach((post) => {
    const hasVideo = !!post.videoUrl;
    const hasMultipleImages = post.images && post.images.length > 1;
    const tileMedia = post.imageUrl || (post.images && post.images[0]);
    const stats = getEngagementStats(post);

    const tile = document.createElement('div');
    tile.className = `search-media-tile ${hasVideo ? 'is-video' : ''}`;
    tile.style.cssText = 'position: relative; border-radius: 14px; overflow: hidden; background: #161616; cursor: pointer; aspect-ratio: 1 / 1;';

    tile.innerHTML = `
      ${hasVideo ? `
        <video src="${escapeHtml(post.videoUrl)}" muted loop playsinline preload="metadata" style="width: 100%; height: 100%; object-fit: cover;"></video>
        <div style="position: absolute; top: 10px; right: 10px; background: rgba(0,0,0,0.65); backdrop-filter: blur(4px); border-radius: 6px; padding: 3px 7px; display: flex; align-items: center; gap: 4px; color: #fff; font-size: 0.72rem; font-weight: 700; z-index: 2;">
          <i data-lucide="play" style="width: 12px; height: 12px; fill: #fff;"></i>
          <span>Reels</span>
        </div>
      ` : hasMultipleImages ? `
        <img class="search-tile-img" alt="Post thumbnail" style="width: 100%; height: 100%; object-fit: cover;" />
        <div style="position: absolute; top: 10px; right: 10px; background: rgba(0,0,0,0.65); backdrop-filter: blur(4px); border-radius: 6px; padding: 3px 7px; display: flex; align-items: center; gap: 4px; color: #fff; font-size: 0.72rem; font-weight: 700; z-index: 2;">
          <i data-lucide="layers" style="width: 12px; height: 12px;"></i>
          <span>${post.images.length}</span>
        </div>
      ` : tileMedia ? `
        <img class="search-tile-img" alt="Post thumbnail" style="width: 100%; height: 100%; object-fit: cover;" />
        <div style="position: absolute; top: 10px; right: 10px; background: rgba(0,0,0,0.65); backdrop-filter: blur(4px); border-radius: 6px; padding: 4px 6px; display: flex; align-items: center; color: #fff; z-index: 2;">
          <i data-lucide="image" style="width: 12px; height: 12px;"></i>
        </div>
      ` : (() => {
        const tileBg = post.bgTheme ? getPostBgTheme(post.bgTheme) : null;
        const bgStyle = tileBg ? tileBg.background : 'linear-gradient(135deg, rgba(82,59,224,0.38), rgba(201,78,172,0.38))';
        return `
          <div style="width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; padding: 1.25rem; background: ${bgStyle}; color: #fff; text-align: center; font-size: 0.92rem; font-weight: 800; line-height: 1.45; text-shadow: 0 2px 8px rgba(0,0,0,0.3);">
            ${escapeHtml(post.caption?.slice(0, 90) || 'Nexa Post')}
          </div>
          <div style="position: absolute; top: 10px; right: 10px; background: rgba(0,0,0,0.55); backdrop-filter: blur(4px); border-radius: 6px; padding: 4px 6px; display: flex; align-items: center; color: #fff; z-index: 2;">
            <i data-lucide="file-text" style="width: 12px; height: 12px;"></i>
          </div>
        `;
      })()}

      <!-- Subtle bottom info bar (Author & quick stats) -->
      <div style="position: absolute; left: 0; right: 0; bottom: 0; padding: 1.4rem 0.65rem 0.55rem; background: linear-gradient(to top, rgba(0,0,0,0.78) 0%, rgba(0,0,0,0.32) 60%, transparent 100%); display: flex; align-items: center; justify-content: space-between; gap: 0.4rem; color: #fff; font-size: 0.74rem; font-weight: 600; z-index: 2; pointer-events: none;">
        <span style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; opacity: 0.95;">@${escapeHtml(post.user || '')}</span>
        <span style="display: inline-flex; align-items: center; gap: 0.5rem; flex-shrink: 0; font-weight: 700;">
          <span style="display: inline-flex; align-items: center; gap: 3px;">
            <i data-lucide="heart" style="width: 11px; height: 11px; fill: #fff;"></i>
            ${formatCompactNumber(stats.likes)}
          </span>
          <span style="display: inline-flex; align-items: center; gap: 3px;">
            <i data-lucide="message-circle" style="width: 11px; height: 11px; fill: #fff;"></i>
            ${formatCompactNumber(stats.comments)}
          </span>
        </span>
      </div>

      <!-- Hover Overlay with Like & Comment Counts -->
      <div class="search-tile-hover-overlay" style="position: absolute; inset: 0; background: rgba(0,0,0,0.48); backdrop-filter: blur(2px); opacity: 0; transition: opacity 0.2s ease; display: flex; align-items: center; justify-content: center; gap: 1.35rem; color: #fff; font-weight: 700; font-size: 0.95rem; z-index: 3;">
        <div style="display: flex; align-items: center; gap: 0.4rem;">
          <i data-lucide="heart" style="width: 18px; height: 18px; fill: #fff;"></i>
          <span>${formatCompactNumber(stats.likes)}</span>
        </div>
        <div style="display: flex; align-items: center; gap: 0.4rem;">
          <i data-lucide="message-circle" style="width: 18px; height: 18px; fill: #fff;"></i>
          <span>${formatCompactNumber(stats.comments)}</span>
        </div>
      </div>
    `;

    // Bind media image if present
    if (tileMedia && !hasVideo) {
      bindMediaImage(tile.querySelector('.search-tile-img'), tileMedia);
    }

    // Hover effect
    const overlay = tile.querySelector('.search-tile-hover-overlay');
    tile.addEventListener('mouseenter', () => {
      overlay.style.opacity = '1';
      if (hasVideo) {
        tile.querySelector('video')?.play().catch(() => {});
      }
    });
    tile.addEventListener('mouseleave', () => {
      overlay.style.opacity = '0';
      if (hasVideo) {
        tile.querySelector('video')?.pause();
      }
    });

    // Click to open detail modal or Reels
    tile.addEventListener('click', () => {
      if (rawQ) saveRecentSearch(rawQ);
      if (hasVideo) {
        setActiveReelById(post.id);
        switchTab('reels');
      } else {
        openPostDetailModal(post);
      }
    });

    grid.appendChild(tile);
  });

  refreshIcons();
}

// ============================================================================
// MODULE 3: NOTIFICATIONS FLYOUT DRAWER (@Notification.png)
// ============================================================================
