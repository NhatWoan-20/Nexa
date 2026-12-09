/**
 * Nexa — Post Reactions, Bookmarks, Sharing, Reporting, Editing & Lightbox Module
 */

import { FirebaseService } from '../backend-service.js';
import { AppState, POST_BG_THEMES, getPostBgTheme, getPostTopReactionEmojis, renderDetailLikesSummary } from '../core/state.js';
import { refreshIcons, showToast, escapeHtml, bindAvatar, bindMediaImage, formatNow, relativeTime, formatCompactNumber } from '../core/dom-utils.js';
import { refreshAllSocialData, switchTab } from './navigation.js';
import { renderFeedPosts } from './feed.js';
import { renderProfileView } from './profile-settings.js';
import { renderSuggestions, markPostAsViewed } from './explore-search.js';
import { sendChatMessage, pushNotification } from './messenger.js';

export function triggerDoubleTapHeart(wrapper) {
  if (!wrapper) return;
  const heart = document.createElement('div');
  heart.className = 'ig-double-tap-heart';
  heart.textContent = '❤️';
  wrapper.appendChild(heart);
  setTimeout(() => heart.remove(), 950);
}

export async function togglePostReaction(post, emoji = '❤️', card = null) {
  if (!AppState.currentUser) return;
  if (post?.id) markPostAsViewed(post.id);
  const me = AppState.currentUser.username;
  const likeId = `${post.id}_${me}`;
  const postKey = post.key || post.id;

  try {
    if (post.isLiked && (post.myReaction === emoji || !emoji)) {
      // User is removing their reaction
      post.isLiked = false;
      post.myReaction = null;
      if (Array.isArray(post.likes)) {
        post.likes = post.likes.filter(l => l.user !== me);
      } else {
        post.likes = [];
      }
      post.likeCount = post.likes.length;
      if (post.reactions && typeof post.reactions === 'object') {
        delete post.reactions[me];
      }
      if (post.myLikeKey) {
        await FirebaseService.remove(`likes/${post.myLikeKey}`).catch(() => {});
      }
      await FirebaseService.remove(`likes/${likeId}`).catch(() => {});
      await FirebaseService.remove(`posts/${postKey}/reactions/${me}`).catch(() => {});

      if (AppState.socialBundle?.likesRaw) {
        delete AppState.socialBundle.likesRaw[likeId];
        if (post.myLikeKey) delete AppState.socialBundle.likesRaw[post.myLikeKey];
      }
    } else {
      // User is adding or changing their reaction
      const isNewLike = !post.isLiked;
      post.isLiked = true;
      post.myReaction = emoji || '❤️';
      post.myLikeKey = likeId;

      const likeRecord = {
        postId: post.id,
        user: me,
        emoji: post.myReaction,
        timestamp: formatNow()
      };

      if (!Array.isArray(post.likes)) post.likes = [];
      const existingIdx = post.likes.findIndex(l => l.user === me);
      if (existingIdx >= 0) {
        post.likes[existingIdx] = likeRecord;
      } else {
        post.likes.push(likeRecord);
      }
      post.likeCount = post.likes.length;

      if (!post.reactions || typeof post.reactions !== 'object') {
        post.reactions = {};
      }
      post.reactions[me] = { emoji: post.myReaction, timestamp: Date.now() };

      await FirebaseService.set(`likes/${likeId}`, likeRecord);
      await FirebaseService.set(`posts/${postKey}/reactions/${me}`, {
        emoji: post.myReaction,
        timestamp: Date.now()
      }).catch(() => {});

      if (AppState.socialBundle?.likesRaw) {
        AppState.socialBundle.likesRaw[likeId] = likeRecord;
      }

      if (post.user !== me && isNewLike) {
        await pushNotification(post.user, {
          type: 'like',
          fromUser: me,
          postId: post.id,
          message: `@${me} đã thả cảm xúc ${post.myReaction} cho bài viết của bạn`
        });
      }
    }

    // In-place UI update for matching cards in DOM
    const matchingCards = document.querySelectorAll(`[data-post-id="${post.id}"]`);
    if (matchingCards.length > 0) {
      matchingCards.forEach(c => updatePostCardReactionsUI(c, post));
    } else if (card) {
      updatePostCardReactionsUI(card, post);
    }

    // Synchronize open detail modal
    updateOpenDetailModalReactions(post);

    // Refresh "Gợi ý cho bạn" ranking based on updated reaction affinity
    renderSuggestions();
  } catch (err) {
    showToast('Lỗi cập nhật cảm xúc: ' + err.message, 'error');
  }
}

export function updatePostCardReactionsUI(card, post) {
  const mainBtn = card.querySelector('.ig-main-reaction-btn');
  const countLabel = card.querySelector('.like-count-label');
  const compactCount = card.querySelector('.like-count-compact');
  const emojisCluster = card.querySelector('.likes-emojis-cluster');
  const topEmojis = getPostTopReactionEmojis(post);

  if (mainBtn) {
    if (post.isLiked && post.myReaction && post.myReaction !== '❤️') {
      mainBtn.innerHTML = `<span class="active-reaction-emoji" style="font-size: 1.25rem; line-height: 1;">${post.myReaction}</span>`;
      mainBtn.style.color = '#f43f5e';
    } else if (post.isLiked) {
      mainBtn.innerHTML = `<i data-lucide="heart" class="liked-heart" style="width: 22px; height: 22px; fill: #f43f5e; color: #f43f5e;"></i>`;
      mainBtn.style.color = '#f43f5e';
    } else {
      mainBtn.innerHTML = `<i data-lucide="heart" style="width: 22px; height: 22px;"></i>`;
      mainBtn.style.color = 'inherit';
    }
  }

  if (compactCount) {
    compactCount.textContent = formatCompactNumber(post.likeCount || 0);
  }

  if (countLabel) {
    countLabel.textContent = post.likeCount > 0 ? `Có ${post.likeCount.toLocaleString('vi-VN')} lượt thích` : 'Hãy là người đầu tiên thích';
  }

  const summaryRowEl = card.querySelector('.ig-likes-summary-row');
  if (summaryRowEl) {
    summaryRowEl.classList.toggle('has-likes', (post.likeCount || 0) > 0);
    summaryRowEl.classList.toggle('no-likes', (post.likeCount || 0) <= 0);
  }

  if (emojisCluster) {
    emojisCluster.textContent = topEmojis.join('');
  } else if (topEmojis.length > 0) {
    const summaryRow = card.querySelector('.ig-likes-summary-row');
    if (summaryRow && !summaryRow.querySelector('.likes-emojis-cluster')) {
      const clusterSpan = document.createElement('span');
      clusterSpan.className = 'likes-emojis-cluster';
      clusterSpan.style.cssText = 'font-size: 0.95rem; letter-spacing: -2px;';
      clusterSpan.textContent = topEmojis.join('');
      summaryRow.insertBefore(clusterSpan, summaryRow.firstChild);
    }
  }

  card.querySelectorAll('.ig-dock-emoji').forEach(b => {
    b.classList.toggle('is-active', post.isLiked && b.dataset.emoji === post.myReaction);
  });

  refreshIcons();
}

export function updateOpenDetailModalReactions(post) {
  const modalRoot = document.getElementById('modalContainer');
  if (!modalRoot) return;
  const overlay = modalRoot.querySelector('#postDetailOverlay');
  if (!overlay) return;

  const reactionBtn = modalRoot.querySelector('.detail-reaction-btn');
  const compactCount = modalRoot.querySelector('.detail-like-count-compact');
  if (reactionBtn) {
    reactionBtn.classList.toggle('liked-active', !!post.isLiked);
    if (post.isLiked && post.myReaction && post.myReaction !== '❤️') {
      reactionBtn.innerHTML = `<span class="active-reaction-emoji" style="font-size: 1.25rem; line-height: 1;">${post.myReaction}</span>`;
      reactionBtn.style.color = '#f43f5e';
    } else if (post.isLiked) {
      reactionBtn.innerHTML = `<i data-lucide="heart" class="liked-heart" style="width: 22px; height: 22px; fill: #f43f5e; color: #f43f5e;"></i>`;
      reactionBtn.style.color = '#f43f5e';
    } else {
      reactionBtn.innerHTML = `<i data-lucide="heart" style="width: 22px; height: 22px;"></i>`;
      reactionBtn.style.color = 'inherit';
    }
  }

  if (compactCount) {
    compactCount.textContent = formatCompactNumber(post.likeCount || 0);
  }

  const dockEmojis = modalRoot.querySelectorAll('.post-detail-reaction-dock .ig-dock-emoji');
  dockEmojis.forEach(btn => {
    btn.classList.toggle('is-active', post.isLiked && btn.dataset.emoji === post.myReaction);
  });

  const summaryEl = modalRoot.querySelector('.detail-likes-summary');
  if (summaryEl) {
    summaryEl.innerHTML = renderDetailLikesSummary(post);
  }

  refreshIcons();
}

export async function toggleSavePost(post, card = null) {
  if (!AppState.currentUser) return;
  const me = AppState.currentUser.username;

  try {
    if (post.isSaved) {
      post.isSaved = false;
      AppState.socialBundle.savedPostIds.delete(post.id);
      await FirebaseService.remove(`SavedPosts/${me}/${post.id}`);
      showToast('Đã bỏ lưu bài viết khỏi bộ sưu tập', 'info');
    } else {
      post.isSaved = true;
      AppState.socialBundle.savedPostIds.add(post.id);
      await FirebaseService.set(`SavedPosts/${me}/${post.id}`, {
        postId: post.id,
        author: post.user,
        caption: (post.caption || '').slice(0, 100),
        savedAt: formatNow()
      });
      showToast('Đã lưu bài viết vào bộ sưu tập! 🔖', 'success');
    }

    const updateCardSave = (targetCard) => {
      const saveBtn = targetCard.querySelector('.ig-save-post-btn');
      const optSaveText = targetCard.querySelector('.ig-opt-save span');
      if (saveBtn) {
        saveBtn.classList.toggle('saved-active', post.isSaved);
        saveBtn.title = post.isSaved ? 'Đã lưu vào bộ sưu tập' : 'Lưu bài viết';
        const icon = saveBtn.querySelector('i');
        if (icon) {
          icon.style.fill = post.isSaved ? '#C94EAC' : 'none';
          icon.style.color = post.isSaved ? '#C94EAC' : 'currentColor';
        }
      }
      if (optSaveText) {
        optSaveText.textContent = post.isSaved ? 'Bỏ lưu bài viết' : 'Lưu bài viết';
      }
    };

    const matchingCards = document.querySelectorAll(`[data-post-id="${post.id}"]`);
    if (matchingCards.length > 0) {
      matchingCards.forEach(c => updateCardSave(c));
    } else if (card) {
      updateCardSave(card);
    }

    const modalSaveBtn = document.querySelector('#postDetailOverlay .detail-save-btn');
    if (modalSaveBtn) {
      modalSaveBtn.classList.toggle('saved-active', post.isSaved);
      modalSaveBtn.title = post.isSaved ? 'Đã lưu vào bộ sưu tập' : 'Lưu bài viết';
      const icon = modalSaveBtn.querySelector('i');
      if (icon) {
        icon.style.fill = post.isSaved ? '#C94EAC' : 'none';
        icon.style.color = post.isSaved ? '#C94EAC' : 'currentColor';
      }
    }

    if (post?.id) markPostAsViewed(post.id);
    if (AppState.feedFilter === 'saved') {
      renderFeedPosts(true);
    }
    if (AppState.activeTab === 'profile' && AppState.profileSubTab === 'saved') {
      renderProfileView(AppState.viewedProfileUsername || me);
    }
    renderSuggestions();
  } catch (err) {
    showToast('Lỗi lưu bài viết: ' + err.message, 'error');
  }
}

export async function incrementPostShareCount(post) {
  if (!post || !post.id) return 0;
  const bundlePost = AppState.socialBundle?.posts?.find(p => String(p.id) === String(post.id) || String(p.key) === String(post.id));
  const currentShares = Math.max(0, Number(bundlePost?.shareCount ?? post.shareCount) || 0);
  const nextShares = currentShares + 1;

  post.shareCount = nextShares;
  if (bundlePost) {
    bundlePost.shareCount = nextShares;
  }

  // Update all matching feed cards & detail modals in DOM
  document.querySelectorAll(`[data-post-id="${post.id}"] .share-count-compact`).forEach(el => {
    el.textContent = formatCompactNumber(nextShares);
  });
  const detailModal = document.getElementById('postDetailBackdrop');
  if (detailModal && String(detailModal.dataset.detailPostId) === String(post.id)) {
    detailModal.querySelectorAll('.share-count-compact').forEach(el => {
      el.textContent = formatCompactNumber(nextShares);
    });
  }

  const postKey = bundlePost?.key || post.key || post.id;
  await FirebaseService.set(`posts/${postKey}/shareCount`, nextShares).catch(() => {});
  return nextShares;
}

export function openSharePostModal(post) {
  const me = AppState.currentUser?.username;
  const modalRoot = document.getElementById('modalContainer');
  const shareUrl = `${window.location.origin}/#post=${post.id}`;

  const friends = [];
  for (const u of AppState.socialBundle.usersMap.values()) {
    if (u.username !== me && !AppState.socialBundle.blockedSet.has(u.username)) {
      friends.push(u);
    }
  }

  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="sharePostBackdrop">
      <div class="glass-card" style="width: 100%; max-width: 460px; padding: 1.5rem; max-height: 82vh; display: flex; flex-direction: column;">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 1rem;">
          <h3 style="font-size: 1.2rem; font-weight: 800;" class="text-gradient">Chia sẻ bài viết 📤</h3>
          <button type="button" id="closeShareModalBtn" style="background: none; border: none; color: var(--text-primary); cursor: pointer; font-size: 1.2rem;">✕</button>
        </div>

        <!-- Post Preview Box -->
        <div style="display: flex; gap: 0.75rem; background: rgba(148,163,184,0.08); padding: 0.75rem 0.9rem; border-radius: 14px; margin-bottom: 1.2rem; border: 1px solid var(--border-glass);">
          <img id="sharePostPreviewImg" style="width: 52px; height: 52px; border-radius: 10px; object-fit: cover; display: none;" />
          <div style="min-width: 0; flex: 1;">
            <div style="font-weight: 800; font-size: 0.88rem;">@${escapeHtml(post.user)}</div>
            <div style="font-size: 0.8rem; color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(post.caption || 'Bài viết hình ảnh')}</div>
          </div>
        </div>

        <!-- Action Quick Buttons -->
        <div style="display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1.2rem;">
          <button type="button" id="shareToStoryBtn" class="btn-gradient" style="flex: 1 1 115px; padding: 0.6rem 0.5rem; font-size: 0.82rem; border-radius: 12px; white-space: nowrap;">
            <i data-lucide="sparkles" style="width: 15px; height: 15px; flex-shrink: 0;"></i>
            <span>Lên Story 24h</span>
          </button>
          <button type="button" id="copyShareLinkBtn" class="btn-secondary" style="flex: 1 1 115px; padding: 0.6rem 0.5rem; font-size: 0.82rem; border-radius: 12px; white-space: nowrap;">
            <i data-lucide="link" style="width: 15px; height: 15px; flex-shrink: 0;"></i>
            <span>Sao chép link</span>
          </button>
        </div>

        <!-- Direct Message to Friends -->
        <div style="font-weight: 700; font-size: 0.86rem; margin-bottom: 0.6rem; color: var(--text-muted);">Gửi tin nhắn riêng (Direct Message)</div>
        <div id="shareFriendsList" style="overflow-y: auto; display: flex; flex-direction: column; gap: 0.5rem; max-height: 220px;">
          ${friends.slice(0, 15).map(f => `
            <div class="share-friend-row" data-username="${escapeHtml(f.username)}" style="display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; min-width: 0; padding: 0.5rem 0.65rem; border-radius: 12px; background: rgba(148,163,184,0.06); cursor: pointer;">
              <div style="display: flex; align-items: center; gap: 0.65rem; min-width: 0; flex: 1;">
                <img class="avatar-img sf-avatar" style="width: 34px; height: 34px; flex-shrink: 0;" />
                <div style="min-width: 0; flex: 1;">
                  <div style="font-weight: 700; font-size: 0.86rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(f.name || f.username)}</div>
                  <div style="font-size: 0.72rem; color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">@${escapeHtml(f.username)}</div>
                </div>
              </div>
              <button type="button" class="btn-secondary sf-send-btn" style="padding: 0.35rem 0.75rem; font-size: 0.78rem; white-space: nowrap; flex-shrink: 0;">Gửi</button>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;

  if (post.imageUrl) {
    const previewImg = document.getElementById('sharePostPreviewImg');
    if (previewImg) {
      bindMediaImage(previewImg, post.imageUrl);
    }
  }

  // Bind avatars
  modalRoot.querySelectorAll('.share-friend-row').forEach(row => {
    const uname = row.dataset.username;
    const friend = AppState.socialBundle.usersMap.get(uname);
    if (friend) {
      bindAvatar(row.querySelector('.sf-avatar'), friend);
    }
  });

  document.getElementById('closeShareModalBtn').onclick = () => { modalRoot.innerHTML = ''; };
  document.getElementById('sharePostBackdrop').onclick = (e) => {
    if (e.target.id === 'sharePostBackdrop') modalRoot.innerHTML = '';
  };

  document.getElementById('copyShareLinkBtn').onclick = async () => {
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    await incrementPostShareCount(post);
    showToast('Đã sao chép liên kết bài viết! 🔗', 'success');
  };

  document.getElementById('shareToStoryBtn').onclick = async () => {
    try {
      const storyId = `story_${Date.now()}`;
      await FirebaseService.set(`Stories/${me}/${storyId}`, {
        id: storyId,
        username: me,
        mediaUrl: post.imageUrl || '',
        caption: `Chia sẻ bài viết từ @${post.user}: ${post.caption || ''}`.slice(0, 150),
        audioName: '',
        audioUrl: '',
        durationSeconds: 15,
        createdAt: formatNow(),
        reactions: {},
        views: {}
      });
      await incrementPostShareCount(post);
      modalRoot.innerHTML = '';
      showToast('Đã chia sẻ bài viết lên Story 24h của bạn! 🎉', 'success');
      await refreshAllSocialData();
    } catch (err) {
      showToast('Lỗi chia sẻ lên Story: ' + err.message, 'error');
    }
  };

  modalRoot.querySelectorAll('.share-friend-row').forEach(row => {
    const friendUsername = row.dataset.username;
    const sendBtn = row.querySelector('.sf-send-btn');
    sendBtn.onclick = async () => {
      sendBtn.disabled = true;
      sendBtn.textContent = 'Đã gửi ✓';
      sendBtn.style.color = '#10b981';
      const msgContent = `[Chia sẻ bài viết từ @${post.user}]: ${post.caption || shareUrl}`;
      await sendChatMessage(friendUsername, msgContent, post.imageUrl || '');
      await incrementPostShareCount(post);
      showToast(`Đã gửi tới @${friendUsername}! ✨`, 'success');
    };
  });

  refreshIcons();
}

export function openReportPostModal(post) {
  const me = AppState.currentUser?.username;
  const modalRoot = document.getElementById('modalContainer');

  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="reportPostBackdrop">
      <div class="glass-card" style="width: 100%; max-width: 480px; padding: 1.6rem;">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 1rem;">
          <h3 style="font-size: 1.2rem; font-weight: 800; color: #f59e0b;">Báo cáo bài viết 🚩</h3>
          <button type="button" id="closeReportModalBtn" style="background: none; border: none; color: var(--text-primary); cursor: pointer; font-size: 1.2rem;">✕</button>
        </div>

        <p style="font-size: 0.86rem; color: var(--text-muted); margin-bottom: 1rem;">
          Báo cáo bài viết của <b>@${escapeHtml(post.user)}</b>. Đội ngũ kiểm duyệt sẽ xem xét nội dung theo tiêu chuẩn cộng đồng Nexa.
        </p>

        <form id="reportPostForm" style="display: flex; flex-direction: column; gap: 0.85rem;">
          <label style="font-size: 0.82rem; font-weight: 700; color: var(--text-secondary);">Lý do báo cáo:</label>
          <select id="reportReasonSelect" class="input-modern" style="padding: 0.65rem 0.85rem; border-radius: 12px;" required>
            <option value="spam">Spam hoặc tin rác quảng cáo phiền toái</option>
            <option value="harassment">Quấy rối, công kích hoặc xúc phạm người khác</option>
            <option value="inappropriate">Nội dung phản cảm, nhạy cảm hoặc bạo lực</option>
            <option value="misinformation">Thông tin sai lệch hoặc lừa đảo</option>
            <option value="copyright">Vi phạm bản quyền sở hữu trí tuệ</option>
            <option value="other">Lý do khác</option>
          </select>

          <label style="font-size: 0.82rem; font-weight: 700; color: var(--text-secondary);">Chi tiết bổ sung (tùy chọn):</label>
          <textarea id="reportDetailsInput" class="input-modern" rows="3" placeholder="Mô tả cụ thể vấn đề bạn gặp phải..." style="resize: none;"></textarea>

          <div style="display: flex; justify-content: flex-end; gap: 0.65rem; margin-top: 0.5rem;">
            <button type="button" id="cancelReportBtn" class="btn-secondary">Hủy</button>
            <button type="submit" class="btn-gradient" style="background: var(--grad-warm);">Gửi báo cáo</button>
          </div>
        </form>
      </div>
    </div>
  `;

  document.getElementById('closeReportModalBtn').onclick = () => { modalRoot.innerHTML = ''; };
  document.getElementById('cancelReportBtn').onclick = () => { modalRoot.innerHTML = ''; };
  document.getElementById('reportPostBackdrop').onclick = (e) => {
    if (e.target.id === 'reportPostBackdrop') modalRoot.innerHTML = '';
  };

  document.getElementById('reportPostForm').onsubmit = async (e) => {
    e.preventDefault();
    const reason = document.getElementById('reportReasonSelect').value;
    const details = document.getElementById('reportDetailsInput').value.trim();
    const reportId = `rep_${Date.now()}`;

    try {
      await FirebaseService.set(`UserReports/${me}/${reportId}`, {
        id: reportId,
        postId: post.id,
        postAuthor: post.user,
        reason,
        details,
        reporter: me,
        timestamp: formatNow()
      });
      modalRoot.innerHTML = '';
      showToast('Cảm ơn bạn! Đã gửi báo cáo bài viết tới ban quản trị 🚩', 'success');
    } catch (err) {
      showToast('Lỗi gửi báo cáo: ' + err.message, 'error');
    }
  };
}

export function openPostReactionsModal(post) {
  const modalRoot = document.getElementById('modalContainer');
  if (!modalRoot) return;

  const reactorsMap = new Map();

  // 1. From post.likes array
  if (Array.isArray(post.likes)) {
    post.likes.forEach(lk => {
      if (lk && lk.user) {
        reactorsMap.set(lk.user, {
          username: lk.user,
          emoji: lk.emoji || '❤️',
          timestamp: lk.timestamp || ''
        });
      }
    });
  }

  // 2. From post.reactions object
  if (post.reactions && typeof post.reactions === 'object') {
    Object.entries(post.reactions).forEach(([u, r]) => {
      if (u && r) {
        const existing = reactorsMap.get(u) || {};
        reactorsMap.set(u, {
          username: u,
          emoji: r.emoji || existing.emoji || '❤️',
          timestamp: r.timestamp || existing.timestamp || ''
        });
      }
    });
  }

  // 3. Fallback to likesRaw
  const likesRaw = AppState.socialBundle?.likesRaw || {};
  for (const like of Object.values(likesRaw)) {
    if (like && (like.postId === post.id || like.postId === post.key) && like.user) {
      if (!reactorsMap.has(like.user)) {
        reactorsMap.set(like.user, {
          username: like.user,
          emoji: like.emoji || '❤️',
          timestamp: like.timestamp || ''
        });
      }
    }
  }

  const reactors = Array.from(reactorsMap.values());

  const existingWrapper = document.getElementById('reactionsModalWrapper');
  if (existingWrapper) existingWrapper.remove();

  const wrapper = document.createElement('div');
  wrapper.id = 'reactionsModalWrapper';
  wrapper.style.position = 'relative';
  wrapper.style.zIndex = '9999';

  wrapper.innerHTML = `
    <div class="modal-backdrop" id="reactionsModalBackdrop" style="position:fixed;inset:0;background:rgba(0,0,0,0.65);backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;z-index:9999;padding:1rem;">
      <div class="glass-card" style="width: 100%; max-width: 420px; padding: 1.5rem; max-height: 75vh; display: flex; flex-direction: column; background: var(--surface-card); border: 1px solid var(--border-glass); border-radius: 20px; box-shadow: var(--shadow-xl);">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 1rem;">
          <h3 style="font-size: 1.15rem; font-weight: 800;" class="text-gradient">Cảm xúc bài viết (${reactors.length})</h3>
          <button type="button" id="closeReactionsModalBtn" style="background: none; border: none; color: var(--text-primary); cursor: pointer; font-size: 1.3rem; padding: 0.25rem;">✕</button>
        </div>

        <div id="reactionsModalList" style="overflow-y: auto; display: flex; flex-direction: column; gap: 0.6rem;">
          ${reactors.length === 0 ? `
            <div style="color: var(--text-muted); text-align: center; padding: 1.5rem; font-size: 0.86rem;">Chưa có lượt cảm xúc nào.</div>
          ` : reactors.map(r => `
            <div class="reaction-user-row" data-username="${escapeHtml(r.username)}" style="display: flex; align-items: center; justify-content: space-between; padding: 0.55rem 0.75rem; border-radius: 12px; background: rgba(148,163,184,0.08); cursor: pointer;">
              <div style="display: flex; align-items: center; gap: 0.65rem;">
                <div style="position: relative;">
                  <img class="avatar-img ru-avatar" style="width: 36px; height: 36px; border-radius: 50%; object-fit: cover;" />
                  <span style="position: absolute; bottom: -3px; right: -3px; font-size: 0.95rem;">${r.emoji}</span>
                </div>
                <div>
                  <div class="ru-name" style="font-weight: 700; font-size: 0.88rem;">@${escapeHtml(r.username)}</div>
                  <div style="font-size: 0.72rem; color: var(--text-muted);">${escapeHtml(relativeTime(r.timestamp))}</div>
                </div>
              </div>
              <span style="font-size: 0.78rem; color: #523BE0; font-weight: 700;">Xem hồ sơ →</span>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;

  modalRoot.appendChild(wrapper);

  wrapper.querySelectorAll('.reaction-user-row').forEach(row => {
    const uname = row.dataset.username;
    const u = AppState.socialBundle?.usersMap?.get(uname) || { username: uname, name: uname };
    row.querySelector('.ru-name').textContent = u.name || u.username;
    bindAvatar(row.querySelector('.ru-avatar'), u);

    row.onclick = () => {
      wrapper.remove();
      modalRoot.innerHTML = '';
      AppState.viewedProfileUsername = uname;
      switchTab('profile');
    };
  });

  const closeBtn = wrapper.querySelector('#closeReactionsModalBtn');
  closeBtn?.addEventListener('click', () => {
    wrapper.remove();
  });

  const backdrop = wrapper.querySelector('#reactionsModalBackdrop');
  backdrop?.addEventListener('click', (e) => {
    if (e.target === backdrop) {
      wrapper.remove();
    }
  });
}

export function openEditPostModal(post) {
  const modalRoot = document.getElementById('modalContainer');
  const hasMedia = !!(post.videoUrl || post.imageUrl || (post.images && post.images.length > 0));
  let selectedBgTheme = !hasMedia ? (post.bgTheme || '') : '';
  const initialThemeObj = selectedBgTheme ? getPostBgTheme(selectedBgTheme) : null;

  modalRoot.innerHTML = `
    <div class="modal-backdrop">
      <div class="glass-card" style="width: 100%; max-width: 500px; padding: 1.75rem;">
        <h3 style="font-size: 1.25rem; font-weight: 800; margin-bottom: 0.75rem;" class="text-gradient">Chỉnh sửa bài viết ✏️</h3>
        <form id="editPostForm" style="display: flex; flex-direction: column; gap: 1rem;">
          <div id="editPostStageWrap" class="composer-stage-wrap ${initialThemeObj ? 'has-bg-theme' : ''}" style="${initialThemeObj ? `background: ${initialThemeObj.background};` : ''}">
            <textarea id="editPostCaption" class="input-modern composer-main-textarea" rows="4" required>${escapeHtml(post.caption)}</textarea>
          </div>
          ${!hasMedia ? `
            <div class="composer-bg-picker-bar">
              <button type="button" id="editBgResetBtn" class="composer-bg-aa-badge ${!selectedBgTheme ? 'is-active' : ''}" title="Văn bản mặc định (không nền)">
                Aa
              </button>
              <div class="composer-bg-swatches" id="editBgSwatches">
                ${POST_BG_THEMES.filter(t => t.id !== '').map(t => `
                  <button
                    type="button"
                    class="composer-bg-swatch ${selectedBgTheme === t.id ? 'is-active' : ''}"
                    data-theme-id="${escapeHtml(t.id)}"
                    title="${escapeHtml(t.label)}"
                    style="background: ${t.previewSwatch};"
                  ></button>
                `).join('')}
              </div>
            </div>
          ` : ''}
          <div style="display: flex; justify-content: flex-end; gap: 0.75rem;">
            <button type="button" id="cancelEditPostBtn" class="btn-secondary">Hủy</button>
            <button type="submit" class="btn-gradient">Lưu thay đổi</button>
          </div>
        </form>
      </div>
    </div>
  `;

  if (!hasMedia) {
    const stageWrap = document.getElementById('editPostStageWrap');
    const resetBtn = document.getElementById('editBgResetBtn');
    const swatchesWrap = document.getElementById('editBgSwatches');

    const updateEditBgTheme = (themeId) => {
      const theme = getPostBgTheme(themeId);
      selectedBgTheme = theme ? theme.id : '';
      if (stageWrap) {
        if (theme && theme.id) {
          stageWrap.classList.add('has-bg-theme');
          stageWrap.style.background = theme.background;
        } else {
          stageWrap.classList.remove('has-bg-theme');
          stageWrap.style.background = '';
        }
      }
      resetBtn?.classList.toggle('is-active', !selectedBgTheme);
      swatchesWrap?.querySelectorAll('.composer-bg-swatch').forEach(btn => {
        btn.classList.toggle('is-active', btn.dataset.themeId === selectedBgTheme);
      });
    };

    resetBtn?.addEventListener('click', () => updateEditBgTheme(''));
    swatchesWrap?.querySelectorAll('.composer-bg-swatch').forEach(btn => {
      btn.addEventListener('click', () => {
        const clickedId = btn.dataset.themeId || '';
        updateEditBgTheme(selectedBgTheme === clickedId ? '' : clickedId);
      });
    });
  }

  document.getElementById('cancelEditPostBtn').onclick = () => { modalRoot.innerHTML = ''; };
  document.getElementById('editPostForm').onsubmit = async (e) => {
    e.preventDefault();
    const newCaption = document.getElementById('editPostCaption').value.trim();
    const updates = { caption: newCaption };
    if (!hasMedia) {
      updates.bgTheme = selectedBgTheme;
      updates.mediaType = 'text';
      updates.aspectRatio = selectedBgTheme ? `bg:${selectedBgTheme}` : 'text';
    }
    try {
      await FirebaseService.update(`posts/${post.key}`, updates);
      modalRoot.innerHTML = '';
      showToast('Đã cập nhật nội dung bài viết! ✨', 'success');
      await refreshAllSocialData();
    } catch (err) {
      showToast('Lỗi cập nhật bài viết: ' + err.message, 'error');
    }
  };
}

export function openImageLightbox(src) {
  if (!src) return;
  const modalRoot = document.getElementById('modalContainer');
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="lightboxBackdrop" style="cursor: zoom-out;">
      <img src="${src}" style="max-width: 92vw; max-height: 88vh; border-radius: 18px; box-shadow: 0 25px 60px rgba(0,0,0,0.8);" />
    </div>
  `;
  document.getElementById('lightboxBackdrop').onclick = () => { modalRoot.innerHTML = ''; };
}

// ============================================================================
// MODULE: EXPLORE, SUGGESTIONS & INSTANT SEARCH
// ============================================================================
