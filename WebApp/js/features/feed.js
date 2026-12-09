/**
 * Nexa — Home Social Feed, Multi-Media Post Cards & Split-Screen Post Detail Modal
 */

import { FirebaseService } from '../backend-service.js';
import { AppState, POPULAR_EMOJIS, POST_REACTIONS, POST_BG_THEMES, getPostBgTheme, getPostTopReactionEmojis, renderDetailLikesSummary } from '../core/state.js';
import { refreshIcons, showToast, escapeHtml, renderCaptionWithHashtags, bindAvatar, bindMediaImage, formatNow, relativeTime, formatIgTime, formatIgTimeUppercase, formatCompactNumber } from '../core/dom-utils.js';
import { refreshAllSocialData, setHashtagFilter, switchTab } from './navigation.js';
import { triggerDoubleTapHeart, togglePostReaction, toggleSavePost, openSharePostModal, openReportPostModal, openPostReactionsModal, openEditPostModal } from './post-interactions.js';
import { toggleFollowUser, blockUser, loadViewedPostsSet, isPostViewed, markPostAsViewed, partitionPostsByViewed, rankPostsForFeed } from './explore-search.js';
import { pushNotification } from './messenger.js';

let feedVideoObserver = null;
let feedVideoScrollBound = false;
let feedVideoScrollRaf = null;
let feedPostViewObserver = null;
const postViewDwellTimers = new Map();
const postSeenInViewportIds = new Set();
let currentFeedRenderedIds = [];
let lastFeedFilterKey = '';

export function pauseAllFeedVideos(exceptVideo = null) {
  const videos = document.querySelectorAll('#postsStream .post-media-video');
  videos.forEach((v) => {
    if (v !== exceptVideo) {
      if (!v.paused) {
        v.pause();
      }
      const indicator = v.parentElement?.querySelector('.post-video-play-indicator');
      if (indicator) indicator.style.display = 'flex';
    }
  });
}

export function syncActiveFeedVideo() {
  if (AppState.activeTab && AppState.activeTab !== 'feed') {
    pauseAllFeedVideos(null);
    return;
  }

  const modalRoot = document.getElementById('modalContainer');
  if (modalRoot && modalRoot.children.length > 0) {
    pauseAllFeedVideos(null);
    return;
  }

  const videos = Array.from(document.querySelectorAll('#postsStream .post-media-video'));
  if (videos.length === 0) return;

  const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 800;
  const viewportCenterY = viewportHeight / 2;

  let bestVideo = null;
  let bestScore = -Infinity;

  videos.forEach((videoEl) => {
    const rect = videoEl.getBoundingClientRect();
    if (rect.height <= 0 || rect.width <= 0) return;

    const visibleTop = Math.max(0, rect.top);
    const visibleBottom = Math.min(viewportHeight, rect.bottom);
    const visibleHeight = Math.max(0, visibleBottom - visibleTop);
    const visibleRatio = visibleHeight / rect.height;

    // When a video leaves the viewport, reset its manual pause / ended state and rewind
    if (visibleRatio < 0.2) {
      if (!videoEl.paused) {
        videoEl.pause();
      }
      if (videoEl.dataset.userPaused || videoEl.dataset.endedOnce) {
        delete videoEl.dataset.userPaused;
        delete videoEl.dataset.endedOnce;
        try {
          videoEl.currentTime = 0;
        } catch (_e) {}
      }
      const indicator = videoEl.parentElement?.querySelector('.post-video-play-indicator');
      if (indicator) indicator.style.display = 'flex';
      return;
    }

    // Must have at least 45% of the video visible in the viewport to be eligible for autoplay
    if (visibleRatio >= 0.45) {
      const videoCenterY = rect.top + rect.height / 2;
      const distanceFromCenter = Math.abs(videoCenterY - viewportCenterY);
      const normalizedDist = distanceFromCenter / Math.max(1, viewportCenterY);
      // Higher visibleRatio and closer to the vertical center of the screen wins
      const score = visibleRatio * 2 - normalizedDist;
      if (score > bestScore) {
        bestScore = score;
        bestVideo = videoEl;
      }
    }
  });

  // Always pause every video other than the single best target video
  pauseAllFeedVideos(bestVideo);

  if (!bestVideo) return;

  // Autoplay the single active video if it wasn't manually paused or already finished during this view
  if (bestVideo.paused && bestVideo.dataset.userPaused !== 'true' && bestVideo.dataset.endedOnce !== 'true') {
    bestVideo.muted = true;
    const indicator = bestVideo.parentElement?.querySelector('.post-video-play-indicator');
    const playPromise = bestVideo.play();
    if (playPromise !== undefined) {
      playPromise.then(() => {
        if (indicator) indicator.style.display = 'none';
      }).catch(() => {
        if (indicator) indicator.style.display = 'flex';
      });
    }
  }
}

function scheduleSyncActiveFeedVideo() {
  if (feedVideoScrollRaf) return;
  feedVideoScrollRaf = requestAnimationFrame(() => {
    feedVideoScrollRaf = null;
    syncActiveFeedVideo();
  });
}

function getFeedPostViewObserver() {
  if (feedPostViewObserver) return feedPostViewObserver;
  if (typeof IntersectionObserver === 'undefined') return null;

  feedPostViewObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      const cardEl = entry.target;
      const postId = cardEl?.dataset?.postId;
      if (!postId) return;

      if (entry.isIntersecting && entry.intersectionRatio >= 0.45) {
        postSeenInViewportIds.add(postId);
        if (!isPostViewed(postId) && !postViewDwellTimers.has(postId)) {
          const timer = setTimeout(() => {
            postViewDwellTimers.delete(postId);
            markPostAsViewed(postId);
            cardEl.dataset.viewed = 'true';
          }, 1200);
          postViewDwellTimers.set(postId, timer);
        }
      } else {
        const timer = postViewDwellTimers.get(postId);
        if (timer) {
          clearTimeout(timer);
          postViewDwellTimers.delete(postId);
        }
        // If the user saw this card and scrolled down past it, mark it as viewed immediately
        if (postSeenInViewportIds.has(postId) && entry.boundingClientRect.top < 0) {
          markPostAsViewed(postId);
          cardEl.dataset.viewed = 'true';
        }
      }
    });
  }, {
    threshold: [0, 0.45]
  });

  return feedPostViewObserver;
}

function getFeedVideoObserver() {
  if (!feedVideoScrollBound && typeof window !== 'undefined') {
    feedVideoScrollBound = true;
    window.addEventListener('scroll', scheduleSyncActiveFeedVideo, { passive: true });
    window.addEventListener('resize', scheduleSyncActiveFeedVideo, { passive: true });
  }

  if (feedVideoObserver) return feedVideoObserver;
  if (typeof IntersectionObserver === 'undefined') return null;

  feedVideoObserver = new IntersectionObserver(() => {
    scheduleSyncActiveFeedVideo();
  }, {
    threshold: [0, 0.2, 0.45, 0.65, 0.85, 1.0]
  });

  return feedVideoObserver;
}

export function applyComposerBgTheme(themeId) {
  const stageWrap = document.getElementById('composerStageWrap');
  const resetBtn = document.getElementById('composerBgResetBtn');
  const swatchesWrap = document.getElementById('composerBgSwatches');
  const activeLabel = document.getElementById('composerBgActiveLabel');
  const previewContainer = document.getElementById('composerPreviewContainer');
  const previewVideo = document.getElementById('composerPreviewVideo');
  const fileInput = document.getElementById('composerFileInput');

  const theme = getPostBgTheme(themeId);
  AppState.composerBgTheme = theme ? theme.id : '';

  if (theme && theme.id) {
    // Selecting a Facebook-style background clears attached image/video
    if (AppState.composerFile) {
      AppState.composerFile = null;
      if (fileInput) fileInput.value = '';
      if (previewVideo) {
        previewVideo.pause();
        previewVideo.removeAttribute('src');
      }
      if (previewContainer) previewContainer.style.display = 'none';
    }
    if (stageWrap) {
      stageWrap.classList.add('has-bg-theme');
      stageWrap.style.background = theme.background;
    }
    if (activeLabel) activeLabel.textContent = `Phông nền: ${theme.label}`;
  } else {
    if (stageWrap) {
      stageWrap.classList.remove('has-bg-theme');
      stageWrap.style.background = '';
    }
    if (activeLabel) activeLabel.textContent = 'Phông nền mặc định';
  }

  if (resetBtn) {
    resetBtn.classList.toggle('is-active', !AppState.composerBgTheme);
  }
  if (swatchesWrap) {
    swatchesWrap.querySelectorAll('.composer-bg-swatch').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.themeId === AppState.composerBgTheme);
    });
  }
}

export function initFeedListeners() {
  const fileInput = document.getElementById('composerFileInput');
  const previewContainer = document.getElementById('composerPreviewContainer');
  const previewImg = document.getElementById('composerPreviewImg');
  const previewVideo = document.getElementById('composerPreviewVideo');
  const previewBadge = document.getElementById('composerPreviewBadge');
  const removeBtn = document.getElementById('removeComposerImage');
  const emojiBtn = document.getElementById('composerEmojiBtn');
  const emojiPopover = document.getElementById('composerEmojiPopover');
  const composerText = document.getElementById('composerText');
  const bgSwatchesWrap = document.getElementById('composerBgSwatches');
  const bgResetBtn = document.getElementById('composerBgResetBtn');
  const bgToggleBtn = document.getElementById('composerBgToggleBtn');

  // Render Facebook-style background theme swatches
  if (bgSwatchesWrap) {
    bgSwatchesWrap.innerHTML = POST_BG_THEMES
      .filter(t => t.id !== '')
      .map(t => `
        <button
          type="button"
          class="composer-bg-swatch"
          data-theme-id="${escapeHtml(t.id)}"
          title="${escapeHtml(t.label)}"
          style="background: ${t.previewSwatch};"
        ></button>
      `).join('');

    bgSwatchesWrap.querySelectorAll('.composer-bg-swatch').forEach(btn => {
      btn.addEventListener('click', () => {
        const clickedId = btn.dataset.themeId || '';
        const nextId = AppState.composerBgTheme === clickedId ? '' : clickedId;
        applyComposerBgTheme(nextId);
        composerText?.focus();
      });
    });
  }

  bgResetBtn?.addEventListener('click', () => {
    applyComposerBgTheme('');
    composerText?.focus();
  });

  bgToggleBtn?.addEventListener('click', () => {
    if (!AppState.composerBgTheme) {
      applyComposerBgTheme('youthful');
    } else {
      // Cycle to next background theme or back to default
      const themes = POST_BG_THEMES.map(t => t.id);
      const currentIdx = themes.indexOf(AppState.composerBgTheme);
      const nextThemeId = themes[(currentIdx + 1) % themes.length];
      applyComposerBgTheme(nextThemeId);
    }
    composerText?.focus();
  });

  applyComposerBgTheme('');

  fileInput?.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');
    if (!isVideo && !isImage) {
      showToast('Vui lòng chọn tệp hình ảnh hoặc video hợp lệ!', 'error');
      return;
    }

    // Attaching media automatically switches off Facebook text background theme
    if (AppState.composerBgTheme) {
      applyComposerBgTheme('');
    }

    AppState.composerFile = file;
    if (isVideo) {
      if (previewImg) {
        previewImg.style.display = 'none';
        previewImg.src = '';
      }
      if (previewVideo) {
        previewVideo.src = URL.createObjectURL(file);
        previewVideo.style.display = 'block';
      }
      if (previewBadge) {
        previewBadge.textContent = `🎬 Video: ${file.name}`;
      }
      if (previewContainer) previewContainer.style.display = 'block';
    } else {
      if (previewVideo) {
        previewVideo.pause();
        previewVideo.removeAttribute('src');
        previewVideo.style.display = 'none';
      }
      const reader = new FileReader();
      reader.onload = (ev) => {
        if (previewImg) {
          previewImg.src = ev.target.result;
          previewImg.style.display = 'block';
        }
        if (previewBadge) {
          previewBadge.textContent = `🖼️ Ảnh: ${file.name}`;
        }
        if (previewContainer) previewContainer.style.display = 'block';
      };
      reader.readAsDataURL(file);
    }
  });

  removeBtn?.addEventListener('click', () => {
    AppState.composerFile = null;
    if (fileInput) fileInput.value = '';
    if (previewImg) {
      previewImg.src = '';
      previewImg.style.display = 'block';
    }
    if (previewVideo) {
      previewVideo.pause();
      previewVideo.removeAttribute('src');
      previewVideo.style.display = 'none';
    }
    if (previewContainer) previewContainer.style.display = 'none';
  });

  // Populate Emoji Picker Popover
  if (emojiPopover && composerText) {
    emojiPopover.innerHTML = POPULAR_EMOJIS.map(em => `<button type="button" class="emoji-btn-item">${em}</button>`).join('');
    emojiPopover.querySelectorAll('.emoji-btn-item').forEach(btn => {
      btn.addEventListener('click', () => {
        composerText.value += btn.textContent;
        composerText.focus();
      });
    });

    emojiBtn?.addEventListener('click', () => {
      emojiPopover.style.display = emojiPopover.style.display === 'none' ? 'grid' : 'none';
    });
  }

  document.getElementById('submitPostBtn')?.addEventListener('click', async () => {
    const caption = document.getElementById('composerText').value.trim();
    if (!caption && !AppState.composerFile) {
      showToast('Hãy nhập nội dung bài viết hoặc đính kèm ảnh / video!', 'error');
      return;
    }

    const btn = document.getElementById('submitPostBtn');
    btn.disabled = true;

    try {
      const me = AppState.currentUser.username;
      const postId = `post_${Date.now()}`;
      let imageUrl = '';
      let videoUrl = '';
      let mediaType = 'text';
      let images = [];
      const bgTheme = !AppState.composerFile ? (AppState.composerBgTheme || '') : '';

      if (AppState.composerFile) {
        const isVideo = AppState.composerFile.type.startsWith('video/');
        if (isVideo) {
          showToast('Đang tải video lên hệ thống lưu trữ...');
          videoUrl = await FirebaseService.uploadMedia(AppState.composerFile, 'videos', postId);
          mediaType = 'video';
        } else {
          showToast('Đang nén và tải ảnh lên hệ thống lưu trữ...');
          imageUrl = await FirebaseService.uploadMedia(AppState.composerFile, 'posts', postId);
          images = imageUrl ? [imageUrl] : [];
          mediaType = 'image';
        }
      }

      const aspectRatio = mediaType === 'video'
        ? '16:9'
        : (mediaType === 'image' ? '1:1' : (bgTheme ? `bg:${bgTheme}` : 'text'));

      const postData = {
        id: postId,
        user: me,
        caption,
        imageUrl,
        images,
        videoUrl,
        mediaType,
        bgTheme,
        aspectRatio,
        created_at: formatNow()
      };

      await FirebaseService.set(`posts/${postId}`, postData);

      document.getElementById('composerText').value = '';
      AppState.composerFile = null;
      applyComposerBgTheme('');
      if (fileInput) fileInput.value = '';
      if (previewVideo) {
        previewVideo.pause();
        previewVideo.removeAttribute('src');
        previewVideo.style.display = 'none';
      }
      if (previewImg) {
        previewImg.src = '';
      }
      if (previewContainer) previewContainer.style.display = 'none';
      if (emojiPopover) emojiPopover.style.display = 'none';

      const createOverlay = document.getElementById('createPostModalOverlay');
      if (createOverlay) createOverlay.style.display = 'none';

      showToast('Đã đăng bài viết mới thành công! 🎉', 'success');
      switchTab('feed');
      await refreshAllSocialData();
    } catch (err) {
      showToast('Lỗi đăng bài: ' + err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  document.querySelectorAll('.feed-filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      AppState.feedFilter = btn.dataset.filter;
      document.querySelectorAll('.feed-filter-btn').forEach(b => {
        b.className = b.dataset.filter === AppState.feedFilter
          ? 'feed-filter-btn btn-gradient'
          : 'feed-filter-btn btn-secondary';
      });
      renderFeedPosts();
    });
  });
}

export function renderFeedPosts(preserveOrder = false) {
  const stream = document.getElementById('postsStream');
  if (!stream) return;

  loadViewedPostsSet();

  // Deduplicate feed posts by ID and content signature so no post card ever repeats in the Home stream
  const seenIds = new Set();
  const seenSignatures = new Set();
  let posts = [];
  for (const p of (AppState.socialBundle.posts || [])) {
    if (!p || !p.id) continue;
    const pid = String(p.id);
    if (pid.startsWith('scale_reel_')) continue;
    if (seenIds.has(pid)) continue;
    const sig = `${String(p.user || '').toLowerCase()}|${String(p.caption || '').trim().toLowerCase()}|${p.videoUrl || ''}|${p.imageUrl || ''}|${p.bgTheme || ''}`;
    if (seenSignatures.has(sig)) continue;
    seenIds.add(pid);
    seenSignatures.add(sig);
    posts.push(p);
  }
  const me = AppState.currentUser?.username;

  if (AppState.activeHashtag) {
    const needle = AppState.activeHashtag.toLowerCase();
    posts = posts.filter(p => String(p.caption || '').toLowerCase().includes(needle));
  }

  const filterKey = `${me || ''}|${AppState.feedFilter || 'all'}|${AppState.activeHashtag || ''}`;

  if (preserveOrder && filterKey === lastFeedFilterKey && currentFeedRenderedIds.length > 0) {
    // Filter candidates according to active feedFilter without reshuffling cards currently on screen
    if (AppState.feedFilter === 'following') {
      posts = posts.filter(p => p.user === me || AppState.socialBundle.followingSet.has(p.user));
    } else if (AppState.feedFilter === 'saved') {
      posts = posts.filter(p => AppState.socialBundle.savedPostIds.has(p.id));
    }
    const orderMap = new Map(currentFeedRenderedIds.map((id, idx) => [String(id), idx]));
    posts.sort((a, b) => {
      const idxA = orderMap.has(String(a.id)) ? orderMap.get(String(a.id)) : -1;
      const idxB = orderMap.has(String(b.id)) ? orderMap.get(String(b.id)) : -1;
      if (idxA === -1 && idxB === -1) return (b.timestampMs || 0) - (a.timestampMs || 0);
      if (idxA === -1) return -1; // newly created post goes to the top
      if (idxB === -1) return 1;
      return idxA - idxB;
    });
  } else {
    if (AppState.feedFilter === 'following') {
      posts = rankPostsForFeed(
        posts.filter(p => p.user === me || AppState.socialBundle.followingSet.has(p.user))
      );
    } else if (AppState.feedFilter === 'trending') {
      posts.sort((a, b) => (b.likeCount * 2 + b.totalCommentCount) - (a.likeCount * 2 + a.totalCommentCount));
      posts = partitionPostsByViewed(posts).all;
    } else if (AppState.feedFilter === 'saved') {
      posts = rankPostsForFeed(
        posts.filter(p => AppState.socialBundle.savedPostIds.has(p.id))
      );
    } else {
      posts = rankPostsForFeed(posts);
    }
  }

  lastFeedFilterKey = filterKey;
  currentFeedRenderedIds = posts.map(p => String(p.id));

  if (posts.length === 0) {
    const emptyMsg = AppState.feedFilter === 'saved'
      ? 'Bạn chưa lưu bài viết nào. Hãy bấm biểu tượng 🔖 trên bài viết bất kỳ để lưu lại vào bộ sưu tập!'
      : 'Hãy là người đầu tiên chia sẻ khoảnh khắc thú vị lên Nexa!';
    stream.innerHTML = `
      <div class="glass-card" style="padding: 3rem; text-align: center; color: var(--text-muted);">
        <p style="font-size: 1rem; font-weight: 700; color: var(--text-primary); margin-bottom: 0.4rem;">Chưa có bài viết nào trong mục này</p>
        <p style="font-size: 0.86rem;">${emptyMsg}</p>
      </div>
    `;
    return;
  }

  stream.innerHTML = '';
  posts.forEach(post => {
    stream.appendChild(createPostCardElement(post));
  });
  refreshIcons();
  scheduleSyncActiveFeedVideo();
}

export function createPostCardElement(post) {
  const me = AppState.currentUser?.username;
  const isMyPost = post.user === me;
  const isFollowing = AppState.socialBundle.followingSet?.has(post.user);
  const card = document.createElement('article');
  card.className = 'glass-card ig-post-card';
  card.style.padding = '0';
  card.style.overflow = 'visible';
  card.dataset.postId = post.id;

  const activeReaction = post.myReaction || (post.isLiked ? '❤️' : null);
  const topReactionEmojis = getPostTopReactionEmojis(post);
  const hasMedia = !!(post.videoUrl || post.imageUrl || (post.images && post.images.length > 0));
  const bgThemeObj = !hasMedia && post.bgTheme ? getPostBgTheme(post.bgTheme) : null;
  const isPlainTextPost = !hasMedia && !bgThemeObj;
  const captionText = String(post.caption || '').trim();
  const isLongCaption = captionText.length > 240 || captionText.split('\n').length > 5;
  const fbFontSize = captionText.length <= 90 ? '1.5rem' : (captionText.length <= 200 ? '1.22rem' : '1.05rem');

  if (isPlainTextPost) card.classList.add('is-text-only-post');
  else if (bgThemeObj) card.classList.add('is-fb-bg-post');
  else card.classList.add('is-media-post');

  card.innerHTML = `
    <!-- Post Header - Instagram / Threads / Facebook Style: author • time • follow toggle -->
    <div class="post-header-row" style="display: flex; align-items: center; justify-content: space-between; padding: 0.85rem 1rem 0.55rem;">
      <div style="display: flex; align-items: center; gap: 0.65rem; min-width: 0;">
        <div class="avatar-ring post-author-trigger" style="width: 38px; height: 38px; cursor: pointer; flex-shrink: 0;">
          <img class="avatar-img post-author-avatar" style="width: 32px; height: 32px;" />
        </div>
        <div style="display: flex; align-items: center; gap: 0.35rem; font-size: 0.88rem; flex-wrap: wrap;">
          <span class="post-author-trigger" style="font-weight: 700; color: var(--text-primary); cursor: pointer;">${escapeHtml(post.author.name || post.user)}</span>
          <span style="color: var(--text-muted); font-size: 0.72rem;">·</span>
          <span style="color: var(--text-muted); font-size: 0.76rem;">${escapeHtml(relativeTime(post.created_at))}</span>
          ${!isMyPost ? `
            <span style="color: var(--text-muted); font-size: 0.72rem;">·</span>
            <button type="button" class="post-header-follow-btn ${isFollowing ? 'following' : ''}" style="background: none; border: none; font-size: 0.84rem; font-weight: 700; color: ${isFollowing ? 'var(--text-muted)' : '#38bdf8'}; cursor: pointer; padding: 0 0.2rem; transition: color 0.15s ease;">
              ${isFollowing ? 'Đang theo dõi' : 'Theo dõi'}
            </button>
          ` : ''}
        </div>
      </div>

      <!-- Top-Right More Options (⋯) -->
      <div style="position: relative;">
        <button type="button" class="ig-more-toggle-btn btn-secondary" title="Tùy chọn bài viết" style="padding: 0.35rem 0.65rem; border-radius: 999px; font-weight: 800; font-size: 1rem; line-height: 1;">
          ⋯
        </button>
        <div class="ig-more-dropdown" style="display: none;">
          <button type="button" class="popover-menu-item ig-opt-save">
            <i data-lucide="bookmark" style="width: 15px; height: 15px;"></i>
            <span>${post.isSaved ? 'Bỏ lưu bài viết' : 'Lưu bài viết'}</span>
          </button>
          <button type="button" class="popover-menu-item ig-opt-share">
            <i data-lucide="share-2" style="width: 15px; height: 15px;"></i>
            <span>Chia sẻ bài viết...</span>
          </button>
          <button type="button" class="popover-menu-item ig-opt-copylink">
            <i data-lucide="link" style="width: 15px; height: 15px;"></i>
            <span>Sao chép liên kết</span>
          </button>
          ${isMyPost ? `
            <button type="button" class="popover-menu-item ig-opt-edit">
              <i data-lucide="edit-3" style="width: 15px; height: 15px; color: #38bdf8;"></i>
              <span>Chỉnh sửa bài viết</span>
            </button>
            <button type="button" class="popover-menu-item ig-opt-delete" style="color: #ef4444;">
              <i data-lucide="trash-2" style="width: 15px; height: 15px; color: #ef4444;"></i>
              <span>Xóa bài viết</span>
            </button>
          ` : `
            <button type="button" class="popover-menu-item ig-opt-report" style="color: #f59e0b;">
              <i data-lucide="flag" style="width: 15px; height: 15px; color: #f59e0b;"></i>
              <span>Báo cáo bài viết</span>
            </button>
            <button type="button" class="popover-menu-item ig-opt-block" style="color: #ef4444;">
              <i data-lucide="slash" style="width: 15px; height: 15px; color: #ef4444;"></i>
              <span>Chặn @${escapeHtml(post.user)}</span>
            </button>
          `}
        </div>
      </div>
    </div>
    ${post.videoUrl ? `
      <div class="ig-media-wrapper post-video-container" style="position: relative; overflow: hidden; max-height: 580px; display: flex; align-items: center; justify-content: center; background: #000; cursor: pointer;">
        <video class="post-media-video" src="${escapeHtml(post.videoUrl)}" ${post.imageUrl ? `poster="${escapeHtml(post.imageUrl)}"` : ''} preload="metadata" playsinline muted style="width: 100%; max-height: 580px; object-fit: contain;"></video>
        <button type="button" class="post-video-mute-btn" style="position: absolute; bottom: 12px; right: 12px; background: rgba(0,0,0,0.65); border: none; border-radius: 50%; width: 34px; height: 34px; display: flex; align-items: center; justify-content: center; color: #fff; cursor: pointer; z-index: 5;">
          <i data-lucide="volume-x" style="width: 18px; height: 18px;"></i>
        </button>
        <div class="post-video-play-indicator" style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 56px; height: 56px; border-radius: 50%; background: rgba(0,0,0,0.6); display: flex; align-items: center; justify-content: center; color: #fff; pointer-events: none; transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.2s ease;">
          <i data-lucide="play" style="width: 28px; height: 28px; fill: #fff; margin-left: 3px;"></i>
        </div>
      </div>
    ` : (post.images && post.images.length > 1) ? `
      <div class="ig-carousel-container" data-post-id="${post.id}">
        <div class="ig-carousel-track">
          ${post.images.map((_imgUrl, idx) => `
            <div class="ig-carousel-slide" data-slide-index="${idx}">
              <img class="carousel-slide-img" data-idx="${idx}" alt="Post image ${idx + 1}" style="max-width: 100%; max-height: 640px; width: auto; height: auto; object-fit: contain; margin: 0 auto; display: block;" />
            </div>
          `).join('')}
        </div>
        <button type="button" class="ig-carousel-btn prev" style="display: none;" title="Ảnh trước">
          <i data-lucide="chevron-left" style="width: 18px; height: 18px;"></i>
        </button>
        <button type="button" class="ig-carousel-btn next" title="Ảnh tiếp theo">
          <i data-lucide="chevron-right" style="width: 18px; height: 18px;"></i>
        </button>
        <div class="ig-carousel-counter">1/${post.images.length}</div>
        <div class="ig-carousel-dots">
          ${post.images.map((_, idx) => `<span class="ig-carousel-dot ${idx === 0 ? 'active' : ''}" data-index="${idx}"></span>`).join('')}
        </div>
      </div>
    ` : (post.imageUrl || (post.images && post.images[0])) ? `
      <div class="ig-media-wrapper" style="position: relative; overflow: hidden; max-height: 640px; display: flex; align-items: center; justify-content: center; cursor: pointer; background: #000;">
        <img class="post-media-img" alt="Post media" style="max-width: 100%; max-height: 640px; width: auto; height: auto; object-fit: contain; margin: 0 auto; display: block;" />
      </div>
    ` : bgThemeObj ? `
      <div class="post-fb-bg-card" style="background: ${bgThemeObj.background}; color: ${bgThemeObj.textColor};">
        <div class="post-fb-bg-text" style="font-size: ${fbFontSize};">${renderCaptionWithHashtags(captionText)}</div>
      </div>
    ` : `
      <div class="post-text-only-card ${captionText.length <= 120 ? 'is-short-status' : ''}">
        <div class="caption-text-content ${isLongCaption ? 'is-clamped-text' : ''}">${renderCaptionWithHashtags(captionText)}</div>
        ${isLongCaption ? `<button type="button" class="post-caption-expand-btn">Xem thêm</button>` : ''}
        ${(post.location || post.audioTrack) ? `
          <div class="post-inline-badges">
            ${post.location ? `<span class="post-inline-badge is-location"><i data-lucide="map-pin" style="width: 12px; height: 12px;"></i> ${escapeHtml(post.location)}</span>` : ''}
            ${post.audioTrack ? `<span class="post-inline-badge is-audio"><i data-lucide="music" style="width: 12px; height: 12px;"></i> ${escapeHtml(post.audioTrack)}</span>` : ''}
          </div>
        ` : ''}
      </div>
    `}

    <!-- Caption with bold @username and clickable #hashtags - PLACED DIRECTLY UNDER MEDIA (@Post.png) -->
    ${hasMedia && post.caption ? `
      <div class="post-caption-under-media" style="padding: 0.65rem 1rem 0.35rem;">
        <span class="caption-author post-author-link" style="font-weight: 700; margin-right: 0.4rem; color: var(--text-primary); cursor: pointer;">${escapeHtml(post.user)}</span>
        <span class="caption-text-content ${isLongCaption ? 'is-clamped-text' : ''}" style="color: var(--text-secondary); line-height: 1.45;">${renderCaptionWithHashtags(post.caption)}</span>
        ${isLongCaption ? `<button type="button" class="post-caption-expand-btn">Xem thêm</button>` : ''}
        ${post.location ? `<div style="font-size: 0.76rem; color: #D94E7A; margin-top: 0.25rem; font-weight: 600;"><i data-lucide="map-pin" style="width: 12px; height: 12px; display: inline-block; vertical-align: middle;"></i> ${escapeHtml(post.location)}</div>` : ''}
        ${post.audioTrack ? `<div style="font-size: 0.76rem; color: #523BE0; margin-top: 0.25rem; font-weight: 600;"><i data-lucide="music" style="width: 12px; height: 12px; display: inline-block; vertical-align: middle;"></i> ${escapeHtml(post.audioTrack)}</div>` : ''}
      </div>
    ` : (!hasMedia && bgThemeObj && (post.location || post.audioTrack)) ? `
      <div class="post-caption-under-media" style="padding: 0.35rem 1rem 0.2rem;">
        ${post.location ? `<div style="font-size: 0.76rem; color: #D94E7A; font-weight: 600;"><i data-lucide="map-pin" style="width: 12px; height: 12px; display: inline-block; vertical-align: middle;"></i> ${escapeHtml(post.location)}</div>` : ''}
        ${post.audioTrack ? `<div style="font-size: 0.76rem; color: #523BE0; margin-top: 0.2rem; font-weight: 600;"><i data-lucide="music" style="width: 12px; height: 12px; display: inline-block; vertical-align: middle;"></i> ${escapeHtml(post.audioTrack)}</div>` : ''}
      </div>
    ` : ''}

    <!-- Instagram / Threads / Facebook Action Bar with compact counts beside icons -->
    <div class="ig-action-bar" style="display: flex; align-items: center; justify-content: space-between; padding: 0.4rem 0.85rem 0.5rem;">
      <div class="ig-action-left" style="display: flex; align-items: center; gap: 1rem;">
        <!-- Reaction Trigger & Dock + Count -->
        <div class="ig-reaction-trigger-wrap" style="position: relative; display: flex; align-items: center; gap: 0.35rem;">
          <button type="button" class="ig-icon-btn ig-main-reaction-btn" title="Thả cảm xúc" style="display: flex; align-items: center; gap: 0.35rem; ${post.isLiked ? 'color: #f43f5e;' : ''}">
            ${activeReaction && activeReaction !== '❤️'
              ? `<span class="active-reaction-emoji" style="font-size: 1.25rem; line-height: 1;">${activeReaction}</span>`
              : `<i data-lucide="heart" class="${post.isLiked ? 'liked-heart' : ''}" style="width: 22px; height: 22px; ${post.isLiked ? 'fill: #f43f5e; color: #f43f5e;' : ''}"></i>`}
          </button>
          <span class="action-count-text like-count-compact" style="font-size: 0.86rem; font-weight: 600; color: var(--text-secondary);">${formatCompactNumber(post.likeCount || 0)}</span>
          <div class="ig-reaction-dock">
            ${POST_REACTIONS.map(r => `
              <button type="button" class="ig-dock-emoji ${activeReaction === r.emoji ? 'is-active' : ''}" data-emoji="${r.emoji}" title="${r.label}">${r.emoji}</button>
            `).join('')}
          </div>
        </div>

        <!-- Comments Icon + Count -->
        <div style="display: flex; align-items: center; gap: 0.35rem;">
          <button type="button" class="ig-icon-btn ig-toggle-comments-btn" title="Bình luận">
            <i data-lucide="message-circle" style="width: 22px; height: 22px;"></i>
          </button>
          <span class="action-count-text comment-count-compact" style="font-size: 0.86rem; font-weight: 600; color: var(--text-secondary);">${formatCompactNumber(post.totalCommentCount || 0)}</span>
        </div>

        <!-- Share Icon + Count -->
        <div style="display: flex; align-items: center; gap: 0.35rem;">
          <button type="button" class="ig-icon-btn ig-share-post-btn" title="Chia sẻ">
            <i data-lucide="send" style="width: 21px; height: 21px;"></i>
          </button>
          <span class="action-count-text share-count-compact" style="font-size: 0.86rem; font-weight: 600; color: var(--text-secondary);">${formatCompactNumber(post.shareCount || 0)}</span>
        </div>
      </div>

      <!-- Bookmark / Save Post Icon -->
      <button type="button" class="ig-icon-btn ig-save-post-btn ${post.isSaved ? 'saved-active' : ''}" title="${post.isSaved ? 'Đã lưu vào bộ sưu tập' : 'Lưu bài viết'}">
        <i data-lucide="bookmark" style="width: 22px; height: 22px; ${post.isSaved ? 'fill: #C94EAC; color: #C94EAC;' : ''}"></i>
      </button>
    </div>

    <!-- Post Details Under Action Bar -->
    <div class="post-meta-under-actions">
      <!-- Likes Summary Row: "Có 1.234 lượt thích" -->
      ${!post.hideLikes ? `
        <div class="ig-likes-summary-row ${post.likeCount > 0 ? 'has-likes' : 'no-likes'}" style="cursor: pointer; display: inline-flex; align-items: center; gap: 0.45rem; font-size: 0.88rem; font-weight: 700; width: fit-content;">
          ${topReactionEmojis.length > 0 ? `
            <span class="likes-emojis-cluster" style="font-size: 0.95rem; letter-spacing: -2px;">${topReactionEmojis.join('')}</span>
          ` : ''}
          <span class="like-count-label">${post.likeCount > 0 ? `Có ${post.likeCount.toLocaleString('vi-VN')} lượt thích` : 'Hãy là người đầu tiên thích'}</span>
        </div>
      ` : ''}

      <!-- Comments Preview: "Xem tất cả X bình luận" -->
      ${!post.disableComments && post.totalCommentCount > 0 ? `
        <div class="view-comments-toggle" style="font-size: 0.84rem; color: var(--text-muted); cursor: pointer; font-weight: 500; margin-top: 1px;">
          Xem tất cả ${post.totalCommentCount} bình luận
        </div>
      ` : ''}

      <!-- Top Comment Preview -->
      ${!post.disableComments && (post.comments && post.comments.length > 0) ? `
        <div class="top-comment-preview" style="display: flex; align-items: baseline; justify-content: space-between; font-size: 0.86rem; gap: 0.5rem; cursor: pointer; margin-top: 1px;">
          <div style="min-width: 0; word-break: break-word;">
            <span class="top-cmt-author-link" style="font-weight: 700; margin-right: 0.35rem; color: var(--text-primary);">@${escapeHtml(post.comments[post.comments.length - 1].user)}</span>
            <span style="color: var(--text-secondary);">${escapeHtml(post.comments[post.comments.length - 1].content || post.comments[post.comments.length - 1].comment || '')}</span>
          </div>
          <i data-lucide="heart" style="width: 12px; height: 12px; color: var(--text-muted); flex-shrink: 0;"></i>
        </div>
      ` : ''}

      <!-- Uppercase Timestamp: e.g. "1 TUẦN TRƯỚC" -->
      <div class="post-bottom-timestamp" style="font-size: 0.68rem; letter-spacing: 0.05em; color: var(--text-muted); text-transform: uppercase; font-weight: 600; margin-top: 2px;">
        ${escapeHtml(formatIgTimeUppercase(post.created_at))}
      </div>

      <!-- Inline Quick Comment Input Bar -->
      ${!post.disableComments ? `
        <form class="ig-quick-comment-row">
          <input type="text" class="ig-quick-comment-input" placeholder="Thêm bình luận cho @${escapeHtml(post.user)}..." />
          <button type="submit" class="ig-quick-comment-submit" style="display: none;">Đăng</button>
        </form>
      ` : ''}
    </div>
  `;

  bindAvatar(card.querySelector('.post-author-avatar'), post.author);

  // Author Profile Clicks
  card.querySelector('.post-author-trigger').onclick = () => {
    AppState.viewedProfileUsername = post.user;
    switchTab('profile');
  };
  card.querySelector('.post-author-link')?.addEventListener('click', () => {
    AppState.viewedProfileUsername = post.user;
    switchTab('profile');
  });

  // Follow button in post header
  const followBtn = card.querySelector('.post-header-follow-btn');
  followBtn?.addEventListener('click', async (e) => {
    e.stopPropagation();
    await toggleFollowUser(post.user);
  });

  // Hashtags inside Caption
  card.querySelectorAll('.hashtag-link').forEach(tagEl => {
    tagEl.addEventListener('click', () => {
      setHashtagFilter(tagEl.dataset.hashtag);
    });
  });

  // "Xem thêm / Thu gọn" toggle for long captions
  card.querySelectorAll('.post-caption-expand-btn').forEach(expandBtn => {
    expandBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const textContentEl = expandBtn.parentElement?.querySelector('.caption-text-content');
      if (!textContentEl) return;
      const isClamped = textContentEl.classList.toggle('is-clamped-text');
      expandBtn.textContent = isClamped ? 'Xem thêm' : 'Thu gọn';
    });
  });

  // Threads/Facebook-style Text-Only Card Double-Tap to Like / Single-Tap to Open Detail
  const textOnlyCard = card.querySelector('.post-text-only-card');
  if (textOnlyCard) {
    let lastTap = 0;
    let singleTapTimer = null;
    textOnlyCard.addEventListener('click', (e) => {
      if (e.target.closest('.hashtag-link') || e.target.closest('.post-caption-expand-btn')) return;
      const now = Date.now();
      const diff = now - lastTap;
      if (diff < 340 && diff > 0) {
        clearTimeout(singleTapTimer);
        triggerDoubleTapHeart(textOnlyCard);
        if (!post.isLiked) {
          togglePostReaction(post, '❤️', card);
        }
        e.stopPropagation();
      } else {
        singleTapTimer = setTimeout(() => {
          openPostDetailModal(post);
        }, 340);
      }
      lastTap = now;
    });
  }

  // Multi-image Carousel handling
  if (post.images && post.images.length > 1) {
    const carouselContainer = card.querySelector('.ig-carousel-container');
    if (carouselContainer) {
      const track = carouselContainer.querySelector('.ig-carousel-track');
      const prevBtn = carouselContainer.querySelector('.ig-carousel-btn.prev');
      const nextBtn = carouselContainer.querySelector('.ig-carousel-btn.next');
      const counter = carouselContainer.querySelector('.ig-carousel-counter');
      const dots = carouselContainer.querySelectorAll('.ig-carousel-dot');
      const slideImgs = carouselContainer.querySelectorAll('.carousel-slide-img');
      let currentSlide = 0;
      const totalSlides = post.images.length;

      slideImgs.forEach((img, idx) => {
        bindMediaImage(img, post.images[idx]);
      });

      const updateCarousel = (newIdx) => {
        currentSlide = Math.max(0, Math.min(newIdx, totalSlides - 1));
        track.style.transform = `translateX(-${currentSlide * 100}%)`;
        if (prevBtn) prevBtn.style.display = currentSlide > 0 ? 'flex' : 'none';
        if (nextBtn) nextBtn.style.display = currentSlide < totalSlides - 1 ? 'flex' : 'none';
        if (counter) counter.textContent = `${currentSlide + 1}/${totalSlides}`;
        dots.forEach((dot, idx) => {
          dot.classList.toggle('active', idx === currentSlide);
        });
      };

      prevBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        updateCarousel(currentSlide - 1);
      });

      nextBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        updateCarousel(currentSlide + 1);
      });

      dots.forEach((dot, idx) => {
        dot.addEventListener('click', (e) => {
          e.stopPropagation();
          updateCarousel(idx);
        });
      });

      // Double tap to like or click to open detail
      let lastTap = 0;
      let singleTapTimer = null;
      carouselContainer.addEventListener('click', (e) => {
        if (e.target.closest('.ig-carousel-btn') || e.target.closest('.ig-carousel-dot')) return;
        const now = Date.now();
        const diff = now - lastTap;
        if (diff < 360 && diff > 0) {
          clearTimeout(singleTapTimer);
          triggerDoubleTapHeart(carouselContainer);
          if (!post.isLiked) {
            togglePostReaction(post, '❤️', card);
          }
          e.stopPropagation();
        } else {
          singleTapTimer = setTimeout(() => {
            openPostDetailModal(post);
          }, 360);
        }
        lastTap = now;
      });
    }
  } else {
    // Single Media Image & Double-Tap to Like
    const singleMedia = post.imageUrl || (post.images && post.images[0]);
    if (singleMedia) {
      const mediaImg = card.querySelector('.post-media-img');
      const mediaWrapper = card.querySelector('.ig-media-wrapper');
      if (mediaImg && mediaWrapper) {
        bindMediaImage(mediaImg, singleMedia);

        let lastTap = 0;
        let singleTapTimer = null;
        mediaWrapper.addEventListener('click', (e) => {
          const now = Date.now();
          const diff = now - lastTap;
          if (diff < 360 && diff > 0) {
            clearTimeout(singleTapTimer);
            triggerDoubleTapHeart(mediaWrapper);
            if (!post.isLiked) {
              togglePostReaction(post, '❤️', card);
            }
            e.stopPropagation();
          } else {
            singleTapTimer = setTimeout(() => {
              openPostDetailModal(post);
            }, 360);
          }
          lastTap = now;
        });
      }
    }
  }

  // Facebook-style Background Status Card Double-Tap to Like / Single-Tap to Open Detail
  const fbBgCard = card.querySelector('.post-fb-bg-card');
  if (fbBgCard) {
    let lastTap = 0;
    let singleTapTimer = null;
    fbBgCard.addEventListener('click', (e) => {
      if (e.target.closest('.hashtag-link')) return;
      const now = Date.now();
      const diff = now - lastTap;
      if (diff < 360 && diff > 0) {
        clearTimeout(singleTapTimer);
        triggerDoubleTapHeart(fbBgCard);
        if (!post.isLiked) {
          togglePostReaction(post, '❤️', card);
        }
        e.stopPropagation();
      } else {
        singleTapTimer = setTimeout(() => {
          openPostDetailModal(post);
        }, 360);
      }
      lastTap = now;
    });
  }

  // Video Post Handling
  if (post.videoUrl) {
    const videoEl = card.querySelector('.post-media-video');
    const muteBtn = card.querySelector('.post-video-mute-btn');
    const playIndicator = card.querySelector('.post-video-play-indicator');
    const videoWrapper = card.querySelector('.post-video-container');

    if (videoEl) {
      videoEl.muted = true;

      // Sync play indicator state with video lifecycle & enforce single active video
      videoEl.addEventListener('play', () => {
        pauseAllFeedVideos(videoEl);
        if (playIndicator) playIndicator.style.display = 'none';
      });

      videoEl.addEventListener('pause', () => {
        if (playIndicator) playIndicator.style.display = 'flex';
      });

      videoEl.addEventListener('ended', () => {
        videoEl.dataset.endedOnce = 'true';
        if (playIndicator) playIndicator.style.display = 'flex';
      });

      // Tap / Click video to toggle Play / Pause
      videoWrapper?.addEventListener('click', (e) => {
        if (e.target.closest('.post-video-mute-btn')) return;
        if (videoEl.paused) {
          delete videoEl.dataset.userPaused;
          delete videoEl.dataset.endedOnce;
          pauseAllFeedVideos(videoEl);
          if (videoEl.ended) {
            try {
              videoEl.currentTime = 0;
            } catch (_e) {}
          }
          videoEl.play().catch(() => {});
        } else {
          videoEl.dataset.userPaused = 'true';
          videoEl.pause();
        }
      });

      // Toggle Sound Mute
      muteBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        videoEl.muted = !videoEl.muted;
        muteBtn.innerHTML = videoEl.muted
          ? `<i data-lucide="volume-x" style="width: 18px; height: 18px;"></i>`
          : `<i data-lucide="volume-2" style="width: 18px; height: 18px;"></i>`;
        refreshIcons();
      });

      // Observe for auto-play when scrolling into view
      const obs = getFeedVideoObserver();
      if (obs) {
        obs.observe(videoEl);
      }
    }
  }

  // Top-Right More Options Dropdown (⋯)
  const moreBtn = card.querySelector('.ig-more-toggle-btn');
  const moreDropdown = card.querySelector('.ig-more-dropdown');
  moreBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const isShown = moreDropdown.style.display === 'flex';
    document.querySelectorAll('.ig-more-dropdown').forEach(m => m.style.display = 'none');
    moreDropdown.style.display = isShown ? 'none' : 'flex';
  });

  // Dropdown Items
  card.querySelector('.ig-opt-save')?.addEventListener('click', (e) => {
    e.stopPropagation();
    moreDropdown.style.display = 'none';
    toggleSavePost(post, card);
  });

  card.querySelector('.ig-opt-share')?.addEventListener('click', (e) => {
    e.stopPropagation();
    moreDropdown.style.display = 'none';
    openSharePostModal(post);
  });

  card.querySelector('.ig-opt-copylink')?.addEventListener('click', (e) => {
    e.stopPropagation();
    moreDropdown.style.display = 'none';
    const shareUrl = `${window.location.origin}/#post=${post.id}`;
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    showToast('Đã sao chép liên kết bài viết vào bộ nhớ tạm! 🔗', 'success');
  });

  card.querySelector('.ig-opt-edit')?.addEventListener('click', (e) => {
    e.stopPropagation();
    moreDropdown.style.display = 'none';
    openEditPostModal(post);
  });

  card.querySelector('.ig-opt-delete')?.addEventListener('click', async (e) => {
    e.stopPropagation();
    moreDropdown.style.display = 'none';
    if (!confirm('Bạn có chắc chắn muốn xóa bài viết này không?')) return;
    try {
      await FirebaseService.remove(`posts/${post.key}`);
      showToast('Đã xóa bài viết', 'info');
      await refreshAllSocialData();
    } catch (err) {
      showToast('Không thể xóa bài viết: ' + err.message, 'error');
    }
  });

  card.querySelector('.ig-opt-report')?.addEventListener('click', (e) => {
    e.stopPropagation();
    moreDropdown.style.display = 'none';
    openReportPostModal(post);
  });

  card.querySelector('.ig-opt-block')?.addEventListener('click', (e) => {
    e.stopPropagation();
    moreDropdown.style.display = 'none';
    blockUser(post.user);
  });

  // Save / Bookmark Action Button
  const saveBtn = card.querySelector('.ig-save-post-btn');
  saveBtn?.addEventListener('click', () => {
    toggleSavePost(post, card);
  });

  // Share Action Button
  card.querySelector('.ig-share-post-btn')?.addEventListener('click', () => {
    openSharePostModal(post);
  });

  // Multi-Reaction Dock Buttons
  const reactionDock = card.querySelector('.ig-reaction-dock');
  card.querySelectorAll('.ig-dock-emoji').forEach(emojiBtn => {
    emojiBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const emoji = emojiBtn.dataset.emoji;
      togglePostReaction(post, emoji, card);
      reactionDock?.classList.remove('dock-open');
    });
  });

  // Main Reaction Button Tap & Long-Press
  const mainReactionBtn = card.querySelector('.ig-main-reaction-btn');
  let feedHoldTimer = null;
  mainReactionBtn?.addEventListener('touchstart', () => {
    feedHoldTimer = setTimeout(() => {
      reactionDock?.classList.toggle('dock-open');
    }, 320);
  }, { passive: true });
  mainReactionBtn?.addEventListener('touchend', () => {
    if (feedHoldTimer) clearTimeout(feedHoldTimer);
  });
  mainReactionBtn?.addEventListener('touchcancel', () => {
    if (feedHoldTimer) clearTimeout(feedHoldTimer);
  });

  mainReactionBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (reactionDock?.classList.contains('dock-open')) {
      reactionDock.classList.remove('dock-open');
      return;
    }
    if (post.isLiked) {
      togglePostReaction(post, null, card);
    } else {
      togglePostReaction(post, '❤️', card);
    }
  });

  // Clickable Likes & Reactions Summary Modal
  card.querySelector('.ig-likes-summary-row')?.addEventListener('click', () => {
    if (post.likeCount > 0) {
      openPostReactionsModal(post);
    }
  });

  // Open Post Detail Modal on comment icon, "view comments" link, or top comment preview click
  const openDetailView = () => {
    openPostDetailModal(post);
  };
  card.querySelector('.ig-toggle-comments-btn')?.addEventListener('click', openDetailView);
  card.querySelector('.view-comments-toggle')?.addEventListener('click', openDetailView);
  card.querySelector('.top-comment-preview')?.addEventListener('click', openDetailView);

  // Top Comment Author Link
  card.querySelector('.top-cmt-author-link')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const latestCmt = (post.comments && post.comments.length > 0) ? post.comments[post.comments.length - 1] : null;
    if (latestCmt) {
      AppState.viewedProfileUsername = latestCmt.user;
      switchTab('profile');
    }
  });

  // Inline Quick Comment Row Form
  const quickCommentForm = card.querySelector('.ig-quick-comment-row');
  const quickCommentInput = card.querySelector('.ig-quick-comment-input');
  const quickCommentSubmit = card.querySelector('.ig-quick-comment-submit');

  quickCommentInput?.addEventListener('input', () => {
    if (quickCommentInput.value.trim().length > 0) {
      quickCommentSubmit.style.display = 'inline-block';
    } else {
      quickCommentSubmit.style.display = 'none';
    }
  });

  quickCommentForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const content = quickCommentInput.value.trim();
    if (!content) return;
    quickCommentInput.value = '';
    quickCommentSubmit.style.display = 'none';

    const commentId = `cmt_${Date.now()}`;
    const newComment = {
      id: commentId,
      postId: post.id,
      user: me,
      content,
      comment: content,
      parent_id: null,
      created_at: formatNow()
    };

    try {
      await FirebaseService.set(`comments/${commentId}`, newComment);

      if (post.user !== me) {
        await pushNotification(post.user, {
          type: 'comment',
          fromUser: me,
          postId: post.id,
          message: `@${me} đã bình luận: "${content.slice(0, 40)}"`
        });
      }

      showToast('Đã đăng bình luận!', 'success');
      markPostAsViewed(post.id);
      await refreshAllSocialData(true);
    } catch (err) {
      showToast('Lỗi gửi bình luận: ' + err.message, 'error');
    }
  });

  card.dataset.viewed = isPostViewed(post.id) ? 'true' : 'false';
  const viewObs = getFeedPostViewObserver();
  if (viewObs) {
    viewObs.observe(card);
  }

  return card;
}

// ============================================================================
// POST DETAIL MODAL (Instagram 2-Column Style)
// ============================================================================

export function openPostDetailModal(post) {
  if (post?.id) markPostAsViewed(post.id);
  pauseAllFeedVideos(null);
  const modalRoot = document.getElementById('modalContainer');
  const me = AppState.currentUser?.username;
  const postAuthor = AppState.socialBundle.usersMap.get(post.user) || { username: post.user, name: post.user };

  // Build comments stream HTML
  const renderCommentsStream = () => {
    if (!post.comments || post.comments.length === 0) {
      return `
        <div class="post-detail-comments-empty">
          <span class="post-detail-comments-empty-icon"><i data-lucide="message-circle"></i></span>
          <div class="post-detail-comments-empty-title">Chưa có bình luận nào</div>
          <div class="post-detail-comments-empty-sub">Hãy là người đầu tiên chia sẻ cảm nghĩ của bạn.</div>
        </div>`;
    }
    return post.comments.map(c => {
      const canDelete = c.user === me || post.user === me;
      const repliesHtml = (c.children || []).map(r => {
        const rCanDel = r.user === me || post.user === me;
        return `
          <div class="post-detail-reply-item" data-cmt-id="${r.id}">
            <img class="post-detail-reply-avatar" alt="@${escapeHtml(r.user)}" />
            <div class="post-detail-reply-main">
              <div class="post-detail-reply-bubble">
                <span class="post-detail-reply-author">@${escapeHtml(r.user)}</span>
                <span class="post-detail-reply-content">${escapeHtml(r.content || r.comment || '')}</span>
              </div>
              <div class="post-detail-reply-meta">
                <span>${formatIgTime(r.created_at)}</span>
                ${rCanDel ? `<button type="button" class="post-detail-comment-action-btn is-danger del-reply-btn" data-key="${r.id}">Xóa</button>` : ''}
              </div>
            </div>
          </div>
        `;
      }).join('');

      return `
        <div class="post-detail-comment-item" data-cmt-id="${c.id}">
          <img class="post-detail-comment-avatar" alt="@${escapeHtml(c.user)}" />
          <div class="post-detail-comment-main">
            <div class="post-detail-comment-bubble">
              <span class="post-detail-comment-author">@${escapeHtml(c.user)}</span>
              <span class="post-detail-comment-text">${escapeHtml(c.content || c.comment || '')}</span>
            </div>
            <div class="post-detail-comment-meta">
              <span>${formatIgTime(c.created_at)}</span>
              <button type="button" class="post-detail-comment-action-btn reply-cmt-btn" data-cmt-id="${c.id}" data-cmt-user="${c.user}">Trả lời</button>
              ${c.children?.length ? `<span class="post-detail-reply-count">${c.children.length} trả lời</span>` : ''}
              ${canDelete ? `<button type="button" class="post-detail-comment-action-btn is-danger del-cmt-btn" data-key="${c.id}">Xóa</button>` : ''}
            </div>
            ${repliesHtml ? `<div class="post-detail-replies-list">${repliesHtml}</div>` : ''}
          </div>
        </div>
      `;
    }).join('');
  };

  // Active reaction state
  const activeReaction = post.myReaction || (post.isLiked ? '❤️' : null);
  const hasDetailMedia = !!(post.videoUrl || post.imageUrl || (post.images && post.images.length > 0));
  const detailBgTheme = !hasDetailMedia && post.bgTheme ? getPostBgTheme(post.bgTheme) : null;
  const isPlainTextDetail = !hasDetailMedia && !detailBgTheme;
  const isMyPost = post.user === me;
  const totalCommentsCount = (post.comments || []).reduce(
    (sum, c) => sum + 1 + ((c.children && c.children.length) || 0),
    0
  );

  const badgesHtml = (post.location || post.audioTrack) ? `
    <div class="post-inline-badges post-detail-badges">
      ${post.location ? `<span class="post-inline-badge is-location"><i data-lucide="map-pin" style="width: 12px; height: 12px;"></i> ${escapeHtml(post.location)}</span>` : ''}
      ${post.audioTrack ? `<span class="post-inline-badge is-audio"><i data-lucide="music" style="width: 12px; height: 12px;"></i> ${escapeHtml(post.audioTrack)}</span>` : ''}
    </div>
  ` : '';

  // Render inline caption with clickable hashtags and optional location/audio badges
  const captionHtml = (post.caption || post.location || post.audioTrack) ? (isPlainTextDetail ? `
    <div class="post-detail-caption is-text-only-detail-body">
      ${post.caption ? `<div class="post-detail-caption-text"></div>` : ''}
      ${badgesHtml}
    </div>
  ` : `
    <div class="post-detail-caption">
      <div class="post-detail-caption-inner">
        <span class="post-detail-caption-author" data-username="${escapeHtml(post.user)}">@${escapeHtml(post.user)}</span>
        ${post.caption ? `<span class="post-detail-caption-text"></span>` : ''}
      </div>
      ${badgesHtml}
    </div>
  `) : '';

  modalRoot.innerHTML = `
    <div class="post-detail-modal-overlay" id="postDetailOverlay">
      <div class="post-detail-modal-card ${isPlainTextDetail ? 'is-text-only-modal' : ''}">
        <!-- Left: Media Pane (hidden via CSS when .is-text-only-modal) -->
        <div class="post-detail-media-pane" id="postDetailMediaPane">
          ${post.videoUrl ? `
            <div class="post-detail-media-stage">
              <video src="${escapeHtml(post.videoUrl)}" ${post.imageUrl ? `poster="${escapeHtml(post.imageUrl)}"` : ''} controls autoplay muted loop playsinline preload="metadata"></video>
            </div>
          ` : (post.images && post.images.length > 1) ? `
            <div class="ig-carousel-container post-detail-carousel-stage">
              <div class="ig-carousel-track" id="modalCarouselTrack">
                ${post.images.map((_imgUrl, idx) => `
                  <div class="ig-carousel-slide">
                    <img class="detail-carousel-img" data-idx="${idx}" alt="Post media ${idx + 1}" />
                  </div>
                `).join('')}
              </div>
              <button type="button" class="ig-carousel-btn prev" id="modalCarouselPrev" style="display: none;" title="Ảnh trước">
                <i data-lucide="chevron-left" style="width: 20px; height: 20px;"></i>
              </button>
              <button type="button" class="ig-carousel-btn next" id="modalCarouselNext" title="Ảnh tiếp theo">
                <i data-lucide="chevron-right" style="width: 20px; height: 20px;"></i>
              </button>
              <div class="ig-carousel-counter" id="modalCarouselCounter">1/${post.images.length}</div>
              <div class="ig-carousel-dots" id="modalCarouselDots">
                ${post.images.map((_, idx) => `<span class="ig-carousel-dot ${idx === 0 ? 'active' : ''}" data-idx="${idx}"></span>`).join('')}
              </div>
            </div>
          ` : (post.imageUrl || (post.images && post.images[0])) ? `
            <div class="post-detail-media-stage">
              <img class="post-detail-main-img" alt="Post media" />
            </div>
          ` : (() => {
            const detailCaption = String(post.caption || '').trim();
            if (detailBgTheme) {
              return `
                <div class="post-detail-theme-stage" style="background: ${detailBgTheme.background}; color: ${detailBgTheme.textColor};">
                  <div class="post-detail-theme-text" style="font-size: ${detailCaption.length <= 90 ? '1.65rem' : '1.3rem'};">${escapeHtml(detailCaption)}</div>
                </div>
              `;
            }
            return '';
          })()}
          <button type="button" class="post-detail-close-btn" id="closePostDetailBtn" title="Đóng">
            <i data-lucide="x" style="width: 18px; height: 18px;"></i>
          </button>
          <div class="ig-double-tap-heart" id="detailDoubleTapHeart" style="display:none;position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);font-size:5rem;pointer-events:none;z-index:15;">❤️</div>
        </div>

        <!-- Right: Info Pane -->
        <div class="post-detail-info-pane">
          <!-- Header -->
          <div class="post-detail-header">
            <div class="post-detail-author-group" id="detailAuthorProfileTrigger" title="Xem trang cá nhân @${escapeHtml(post.user)}">
              <div class="post-detail-avatar-ring">
                <img class="post-detail-author-avatar" alt="${escapeHtml(post.user)}" />
              </div>
              <div class="post-detail-author-meta">
                <div class="post-detail-author-name">${escapeHtml(postAuthor.name || post.user)}</div>
                <div class="post-detail-author-sub">@${escapeHtml(post.user)} · ${escapeHtml(relativeTime(post.created_at))}</div>
              </div>
            </div>
            <div class="post-detail-header-actions">
              <div class="post-detail-more-wrap">
                <button type="button" class="post-detail-more-btn" title="Tùy chọn bài viết">
                  <i data-lucide="more-horizontal" style="width: 18px; height: 18px;"></i>
                </button>
                <div class="ig-more-dropdown post-detail-more-dropdown" style="display: none;">
                  <button type="button" class="ig-dropdown-item detail-opt-save">
                    <i data-lucide="bookmark" style="width: 15px; height: 15px;"></i>
                    <span>${post.isSaved ? 'Bỏ lưu bài viết' : 'Lưu bài viết'}</span>
                  </button>
                  <button type="button" class="ig-dropdown-item detail-opt-share">
                    <i data-lucide="share-2" style="width: 15px; height: 15px;"></i>
                    <span>Chia sẻ bài viết</span>
                  </button>
                  <button type="button" class="ig-dropdown-item detail-opt-copylink">
                    <i data-lucide="link" style="width: 15px; height: 15px;"></i>
                    <span>Sao chép liên kết</span>
                  </button>
                  ${isMyPost ? `
                    <button type="button" class="ig-dropdown-item detail-opt-edit">
                      <i data-lucide="edit-3" style="width: 15px; height: 15px;"></i>
                      <span>Chỉnh sửa bài viết</span>
                    </button>
                    <button type="button" class="ig-dropdown-item detail-opt-delete" style="color: #f43f5e;">
                      <i data-lucide="trash-2" style="width: 15px; height: 15px;"></i>
                      <span>Xóa bài viết</span>
                    </button>
                  ` : `
                    <button type="button" class="ig-dropdown-item detail-opt-report" style="color: #f59e0b;">
                      <i data-lucide="flag" style="width: 15px; height: 15px;"></i>
                      <span>Báo cáo vi phạm</span>
                    </button>
                  `}
                </div>
              </div>
              <button type="button" class="post-detail-header-close-btn" title="Đóng (Esc)">
                <i data-lucide="x" style="width: 17px; height: 17px;"></i>
              </button>
            </div>
          </div>

          <!-- Caption -->
          ${captionHtml}

          <!-- Comments Stream -->
          <div class="post-detail-comments-stream" id="detailCommentsStream">
            ${renderCommentsStream()}
          </div>

          <!-- Action Bar -->
          <div class="post-detail-footer">
            <div class="post-detail-actions-row">
              <div class="post-detail-actions-left">
                <!-- Reaction Trigger & Dock + Count -->
                <div class="ig-reaction-trigger-wrap post-detail-reaction-wrap">
                  <button type="button" class="ig-icon-btn detail-reaction-btn ${post.isLiked ? 'liked-active' : ''}" title="Thả cảm xúc">
                    ${activeReaction && activeReaction !== '❤️'
                      ? `<span class="active-reaction-emoji" style="font-size:1.25rem;line-height:1;">${activeReaction}</span>`
                      : `<i data-lucide="heart" class="${post.isLiked ? 'liked-heart' : ''}" style="width:21px;height:21px;${post.isLiked ? 'fill:#f43f5e;color:#f43f5e;' : ''}"></i>`}
                  </button>
                  <span class="action-count-text detail-like-count-compact">${formatCompactNumber(post.likeCount || 0)}</span>
                  <div class="ig-reaction-dock post-detail-reaction-dock">
                    ${POST_REACTIONS.map(r => `
                      <button type="button" class="ig-dock-emoji ${(post.isLiked && post.myReaction === r.emoji) ? 'is-active' : ''}" data-emoji="${r.emoji}" title="${r.label}">${r.emoji}</button>
                    `).join('')}
                  </div>
                </div>

                <!-- Comment Focus Button + Count -->
                <div class="post-detail-action-pill">
                  <button type="button" class="ig-icon-btn detail-comment-focus-btn" title="Viết bình luận">
                    <i data-lucide="message-circle" style="width:21px;height:21px;"></i>
                  </button>
                  <span class="action-count-text detail-comment-count-compact">${formatCompactNumber(totalCommentsCount)}</span>
                </div>

                <!-- Share Icon + Count -->
                <div class="post-detail-action-pill">
                  <button type="button" class="ig-icon-btn detail-share-btn" title="Chia sẻ">
                    <i data-lucide="send" style="width:20px;height:20px;"></i>
                  </button>
                  <span class="action-count-text share-count-compact">${formatCompactNumber(post.shareCount || 0)}</span>
                </div>
              </div>

              <!-- Bookmark / Save Post Icon -->
              <button type="button" class="ig-icon-btn detail-save-btn ${post.isSaved ? 'saved-active' : ''}" title="${post.isSaved ? 'Đã lưu vào bộ sưu tập' : 'Lưu bài viết'}">
                <i data-lucide="bookmark" style="width:21px;height:21px;${post.isSaved ? 'fill:#C94EAC;color:#C94EAC;' : ''}"></i>
              </button>
            </div>

            <div class="post-detail-meta-row">
              <div class="detail-likes-summary">
                ${renderDetailLikesSummary(post)}
              </div>
              <div class="detail-timestamp">
                ${formatIgTimeUppercase(post.created_at)}
              </div>
            </div>
          </div>

          <!-- Comment Input -->
          <div class="post-detail-comment-box">
            <div class="post-detail-reply-banner" id="detailReplyBanner" style="display: none;">
              <span class="post-detail-reply-banner-text" id="detailReplyBannerText">Đang trả lời</span>
              <button type="button" class="post-detail-reply-banner-close" id="detailReplyBannerClose" title="Hủy trả lời">✕</button>
            </div>
            <div class="ig-quick-comment-row post-detail-comment-input-wrap">
              <button type="button" class="post-detail-emoji-btn" id="detailEmojiQuickBtn" title="Chèn biểu tượng cảm xúc">😊</button>
              <input type="text" class="ig-quick-comment-input" id="detailCommentInput" placeholder="Thêm bình luận..." autocomplete="off" />
              <button type="button" class="ig-quick-comment-submit post-detail-comment-submit" id="detailCommentSubmit" style="display:none;">Đăng</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  // Bind avatars
  bindAvatar(modalRoot.querySelector('.post-detail-author-avatar'), postAuthor);
  modalRoot.querySelectorAll('.post-detail-comment-avatar').forEach((img, idx) => {
    const c = post.comments[idx];
    if (c) bindAvatar(img, { username: c.user, avatar: c.user });
  });
  modalRoot.querySelectorAll('.post-detail-reply-avatar').forEach((img, idx) => {
    let replyIdx = 0;
    for (const c of post.comments) {
      if (c.children) {
        for (const r of c.children) {
          if (replyIdx === idx) {
            bindAvatar(img, { username: r.user, avatar: r.user });
            return;
          }
          replyIdx++;
        }
      }
    }
  });

  // Resolve media images properly via bindMediaImage
  if (post.images && post.images.length > 1) {
    const track = modalRoot.querySelector('#modalCarouselTrack');
    const prevBtn = modalRoot.querySelector('#modalCarouselPrev');
    const nextBtn = modalRoot.querySelector('#modalCarouselNext');
    const counter = modalRoot.querySelector('#modalCarouselCounter');
    const dots = modalRoot.querySelectorAll('#modalCarouselDots .ig-carousel-dot');
    const imgs = modalRoot.querySelectorAll('.detail-carousel-img');
    let currentSlide = 0;
    const totalSlides = post.images.length;

    imgs.forEach((img, idx) => {
      bindMediaImage(img, post.images[idx]);
    });

    const updateModalCarousel = (idx) => {
      currentSlide = Math.max(0, Math.min(idx, totalSlides - 1));
      if (track) track.style.transform = `translateX(-${currentSlide * 100}%)`;
      if (prevBtn) prevBtn.style.display = currentSlide > 0 ? 'flex' : 'none';
      if (nextBtn) nextBtn.style.display = currentSlide < totalSlides - 1 ? 'flex' : 'none';
      if (counter) counter.textContent = `${currentSlide + 1}/${totalSlides}`;
      dots.forEach((d, i) => d.classList.toggle('active', i === currentSlide));
    };

    prevBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      updateModalCarousel(currentSlide - 1);
    });
    nextBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      updateModalCarousel(currentSlide + 1);
    });
    dots.forEach((d, i) => {
      d.addEventListener('click', (e) => {
        e.stopPropagation();
        updateModalCarousel(i);
      });
    });
  } else {
    const singleMedia = post.imageUrl || (post.images && post.images[0]);
    if (singleMedia && !post.videoUrl) {
      bindMediaImage(modalRoot.querySelector('.post-detail-main-img'), singleMedia);
    }
  }

  if (window.lucide) {
    try { lucide.createIcons({ root: modalRoot }); } catch {}
  }

  // Process caption with hashtags
  const captionTextEl = modalRoot.querySelector('.post-detail-caption-text');
  if (captionTextEl && post.caption) {
    captionTextEl.innerHTML = renderCaptionWithHashtags(post.caption);
    captionTextEl.querySelectorAll('.hashtag-link').forEach(tagEl => {
      tagEl.onclick = (e) => {
        e.stopPropagation();
        modalRoot.innerHTML = '';
        setHashtagFilter(tagEl.dataset.hashtag);
        switchTab('search');
      };
    });
  }

  // Double-tap to like on media pane
  let lastTap = 0;
  const mediaPane = document.getElementById('postDetailMediaPane');
  mediaPane.addEventListener('click', () => {
    const now = Date.now();
    if (now - lastTap < 300) {
      // Double tap
      const heartEl = document.getElementById('detailDoubleTapHeart');
      heartEl.style.display = 'block';
      heartEl.style.opacity = '1';
      heartEl.style.transform = 'translate(-50%, -50%) scale(1.2)';
      setTimeout(() => {
        heartEl.style.transition = 'all 0.4s ease';
        heartEl.style.opacity = '0';
        heartEl.style.transform = 'translate(-50%, -50%) scale(0.8)';
      }, 150);
      setTimeout(() => { heartEl.style.display = 'none'; heartEl.style.transition = 'none'; }, 500);

      // Toggle reaction via double-tap
      if (!post.isLiked) {
        togglePostReaction(post, '❤️', null);
      }
    }
    lastTap = now;
  });

  // Reaction Dock in Post Detail Modal
  const detailReactionDock = modalRoot.querySelector('.post-detail-reaction-dock');
  modalRoot.querySelectorAll('.post-detail-reaction-dock .ig-dock-emoji').forEach(emojiBtn => {
    emojiBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const emoji = emojiBtn.dataset.emoji;
      togglePostReaction(post, emoji, null);
      detailReactionDock?.classList.remove('dock-open');
    });
  });

  const detailReactionBtn = modalRoot.querySelector('.detail-reaction-btn');
  let detailHoldTimer = null;
  detailReactionBtn?.addEventListener('touchstart', () => {
    detailHoldTimer = setTimeout(() => {
      detailReactionDock?.classList.toggle('dock-open');
    }, 320);
  }, { passive: true });
  detailReactionBtn?.addEventListener('touchend', () => {
    if (detailHoldTimer) clearTimeout(detailHoldTimer);
  });
  detailReactionBtn?.addEventListener('touchcancel', () => {
    if (detailHoldTimer) clearTimeout(detailHoldTimer);
  });

  detailReactionBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (detailReactionDock?.classList.contains('dock-open')) {
      detailReactionDock.classList.remove('dock-open');
      return;
    }
    if (post.isLiked) {
      togglePostReaction(post, null, null);
    } else {
      togglePostReaction(post, '❤️', null);
    }
  });

  // Likes & reactions summary click in Post Detail Modal
  modalRoot.querySelector('.detail-likes-summary')?.addEventListener('click', () => {
    if (post.likeCount > 0) {
      openPostReactionsModal(post);
    }
  });

  // Comment input handler
  const commentInput = document.getElementById('detailCommentInput');
  const commentSubmit = document.getElementById('detailCommentSubmit');
  const replyBanner = document.getElementById('detailReplyBanner');
  const replyBannerText = document.getElementById('detailReplyBannerText');
  const replyBannerClose = document.getElementById('detailReplyBannerClose');
  let replyToCmtId = null;
  let replyToUser = null;

  const clearReplyTarget = () => {
    replyToCmtId = null;
    replyToUser = null;
    if (commentInput) {
      commentInput.placeholder = 'Thêm bình luận...';
      commentInput.dataset.parentId = '';
    }
    if (replyBanner) replyBanner.style.display = 'none';
  };

  replyBannerClose?.addEventListener('click', () => {
    clearReplyTarget();
    commentInput?.focus();
  });

  modalRoot.querySelector('.detail-comment-focus-btn')?.addEventListener('click', () => {
    commentInput?.focus();
  });

  const quickEmojis = ['❤️', '🔥', '😍', '👏', '😂', '✨'];
  let emojiCycleIdx = 0;
  document.getElementById('detailEmojiQuickBtn')?.addEventListener('click', () => {
    if (!commentInput) return;
    const emoji = quickEmojis[emojiCycleIdx % quickEmojis.length];
    emojiCycleIdx++;
    commentInput.value += emoji;
    commentSubmit.style.display = commentInput.value.trim() ? 'inline-flex' : 'none';
    commentInput.focus();
  });

  commentInput.addEventListener('input', () => {
    commentSubmit.style.display = commentInput.value.trim() ? 'inline-flex' : 'none';
  });

  commentInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && commentInput.value.trim()) {
      commentSubmit.click();
    } else if (e.key === 'Escape' && replyToCmtId) {
      e.stopPropagation();
      clearReplyTarget();
    }
  });

  commentSubmit.onclick = async () => {
    const content = commentInput.value.trim();
    if (!content || !me) return;

    const commentId = `cmt_${Date.now()}`;
    const newComment = {
      id: commentId,
      postId: post.id,
      user: me,
      content,
      comment: content,
      parent_id: replyToCmtId,
      created_at: formatNow()
    };

    try {
      await FirebaseService.set(`comments/${commentId}`, newComment);
      if (post.user !== me) {
        await pushNotification(post.user, {
          type: 'comment',
          fromUser: me,
          postId: post.id,
          message: `@${me} đã bình luận: "${content.slice(0, 40)}"`
        });
      }
      showToast('Đã đăng bình luận!', 'success');
      commentInput.value = '';
      commentSubmit.style.display = 'none';
      clearReplyTarget();

      await refreshAllSocialData(true);
      // Re-find post in updated bundle
      const updatedPost = AppState.socialBundle.posts.find(p => p.id === post.id || p.key === post.id);
      if (updatedPost) {
        openPostDetailModal(updatedPost);
      }
    } catch (err) {
      showToast('Lỗi gửi bình luận: ' + err.message, 'error');
    }
  };

  // Reply button handlers
  modalRoot.querySelectorAll('.reply-cmt-btn').forEach(btn => {
    btn.onclick = () => {
      replyToCmtId = btn.dataset.cmtId;
      replyToUser = btn.dataset.cmtUser;
      commentInput.placeholder = `Trả lời @${replyToUser}...`;
      commentInput.dataset.parentId = replyToCmtId;
      if (replyBanner && replyBannerText) {
        replyBannerText.textContent = `Đang trả lời @${replyToUser}`;
        replyBanner.style.display = 'flex';
      }
      commentInput.focus();
    };
  });

  // Delete comment handlers
  modalRoot.querySelectorAll('.del-cmt-btn').forEach(btn => {
    btn.onclick = async () => {
      if (!confirm('Xóa bình luận này?')) return;
      const targetKey = btn.dataset.key;
      const targetRoot = (post.comments || []).find(c => String(c.id) === String(targetKey));
      if (targetRoot && Array.isArray(targetRoot.children)) {
        for (const reply of targetRoot.children) {
          await FirebaseService.remove(`comments/${reply.id}`).catch(() => {});
        }
      }
      await FirebaseService.remove(`comments/${targetKey}`);
      await refreshAllSocialData(true);
      const updatedPost = AppState.socialBundle.posts.find(p => p.id === post.id || p.key === post.id);
      if (updatedPost) openPostDetailModal(updatedPost);
    };
  });

  modalRoot.querySelectorAll('.del-reply-btn').forEach(btn => {
    btn.onclick = async () => {
      if (!confirm('Xóa trả lời này?')) return;
      await FirebaseService.remove(`comments/${btn.dataset.key}`);
      await refreshAllSocialData(true);
      const updatedPost = AppState.socialBundle.posts.find(p => p.id === post.id || p.key === post.id);
      if (updatedPost) openPostDetailModal(updatedPost);
    };
  });

  // Navigate to profile when clicking author or comment usernames
  const navigateToUserFromModal = (username) => {
    if (!username) return;
    closeModal();
    AppState.viewedProfileUsername = username;
    switchTab('profile');
  };

  document.getElementById('detailAuthorProfileTrigger')?.addEventListener('click', () => {
    navigateToUserFromModal(post.user);
  });
  modalRoot.querySelectorAll('.post-detail-caption-author, .post-detail-comment-author, .post-detail-reply-author').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const targetUser = el.dataset.username || el.textContent.replace(/^@/, '').trim();
      navigateToUserFromModal(targetUser);
    });
  });

  // Save button
  const detailSaveBtn = modalRoot.querySelector('.detail-save-btn');
  detailSaveBtn?.addEventListener('click', async (e) => {
    e.stopPropagation();
    await toggleSavePost(post, null);
  });

  // Share button
  modalRoot.querySelector('.detail-share-btn').onclick = () => {
    openSharePostModal(post);
  };

  // More options dropdown in Detail Modal Header
  const detailMoreBtn = modalRoot.querySelector('.post-detail-more-btn');
  const detailMoreDropdown = modalRoot.querySelector('.post-detail-more-dropdown');
  detailMoreBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!detailMoreDropdown) return;
    const isHidden = detailMoreDropdown.style.display === 'none' || !detailMoreDropdown.style.display;
    detailMoreDropdown.style.display = isHidden ? 'block' : 'none';
  });
  modalRoot.querySelector('.post-detail-info-pane')?.addEventListener('click', () => {
    if (detailMoreDropdown) detailMoreDropdown.style.display = 'none';
  });

  modalRoot.querySelector('.detail-opt-save')?.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (detailMoreDropdown) detailMoreDropdown.style.display = 'none';
    await toggleSavePost(post, null);
  });
  modalRoot.querySelector('.detail-opt-share')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (detailMoreDropdown) detailMoreDropdown.style.display = 'none';
    openSharePostModal(post);
  });
  modalRoot.querySelector('.detail-opt-copylink')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (detailMoreDropdown) detailMoreDropdown.style.display = 'none';
    const shareUrl = `${window.location.origin}/#post=${post.id}`;
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    showToast('Đã sao chép liên kết bài viết vào bộ nhớ tạm! 🔗', 'success');
  });
  modalRoot.querySelector('.detail-opt-edit')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (detailMoreDropdown) detailMoreDropdown.style.display = 'none';
    openEditPostModal(post);
  });
  modalRoot.querySelector('.detail-opt-delete')?.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (detailMoreDropdown) detailMoreDropdown.style.display = 'none';
    if (!confirm('Bạn có chắc chắn muốn xóa bài viết này không?')) return;
    try {
      await FirebaseService.remove(`posts/${post.key}`);
      closeModal();
      showToast('Đã xóa bài viết', 'info');
      await refreshAllSocialData(true);
    } catch (err) {
      showToast('Không thể xóa bài viết: ' + err.message, 'error');
    }
  });
  modalRoot.querySelector('.detail-opt-report')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (detailMoreDropdown) detailMoreDropdown.style.display = 'none';
    openReportPostModal(post);
  });

  // Close handlers
  const closeModal = () => {
    modalRoot.innerHTML = '';
    if (window.location.hash.startsWith('#post=')) {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    scheduleSyncActiveFeedVideo();
  };

  const closeBtnEl = document.getElementById('closePostDetailBtn');
  if (closeBtnEl) closeBtnEl.onclick = closeModal;
  modalRoot.querySelector('.post-detail-header-close-btn')?.addEventListener('click', closeModal);
  document.getElementById('postDetailOverlay').onclick = (e) => {
    if (e.target.id === 'postDetailOverlay') closeModal();
  };

  const handleEscKey = (e) => {
    if (e.key === 'Escape') {
      closeModal();
      document.removeEventListener('keydown', handleEscKey);
    }
  };
  document.addEventListener('keydown', handleEscKey);

  // Update URL hash for deep linking
  try {
    if (window.location.hash !== `#post=${post.id}`) {
      window.location.hash = `post=${post.id}`;
    }
  } catch (_) {}
}

// ============================================================================
// HASH ROUTING FOR DEEP LINKING
// ============================================================================
