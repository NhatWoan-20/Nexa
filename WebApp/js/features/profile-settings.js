/**
 * Nexa — User Profile Wall, Follower/Following Modals & Account Settings Module
 */

import { FirebaseService } from '../backend-service.js';
import { AppState } from '../core/state.js';
import { refreshIcons, showToast, escapeHtml, bindAvatar, formatNow } from '../core/dom-utils.js';
import { performLogout } from './auth.js';
import { refreshAllSocialData, switchTab } from './navigation.js';
import { createPostCardElement } from './feed.js';
import { toggleFollowUser, blockUser, unblockUser } from './explore-search.js';
import { openChatWithUser } from './messenger.js';

export function initProfileAndSettingsListeners() {
  document.getElementById('profileAvatarInput')?.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      showToast('Đang tải ảnh đại diện mới lên MySQL Media Storage...');
      const me = AppState.currentUser.username;
      const avatarUrl = await FirebaseService.uploadMedia(file, 'avatars', me);
      await FirebaseService.update(`Users/${me}`, { AvatarUrl: avatarUrl });
      showToast('Cập nhật ảnh đại diện thành công! ✨', 'success');
      await refreshAllSocialData();
    } catch (err) {
      showToast('Lỗi tải ảnh đại diện: ' + err.message, 'error');
    }
  });

  document.getElementById('profileFollowerStat')?.addEventListener('click', () => {
    openFollowListModal('followers');
  });

  document.getElementById('profileFollowingStat')?.addEventListener('click', () => {
    openFollowListModal('following');
  });

  document.getElementById('settingsProfileForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const me = AppState.currentUser.username;
    const updates = {
      name: document.getElementById('setDisplayName').value.trim(),
      email: document.getElementById('setEmail').value.trim(),
      bio: document.getElementById('setBio').value.trim(),
      city: document.getElementById('setCity').value.trim(),
      country: document.getElementById('setCountry').value.trim(),
      gender: document.getElementById('setGender').value.trim(),
      relationship: document.getElementById('setRelationship').value.trim()
    };
    try {
      await FirebaseService.update(`Users/${me}`, updates);
      showToast('Đã lưu thông tin hồ sơ thành công! ✨', 'success');
      await refreshAllSocialData();
    } catch (err) {
      showToast('Lỗi lưu hồ sơ: ' + err.message, 'error');
    }
  });

  document.getElementById('changePasswordForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const p1 = document.getElementById('newPasswordTxt').value;
    const p2 = document.getElementById('confirmNewPasswordTxt').value;
    if (p1.length < 6) {
      showToast('Mật khẩu mới phải có ít nhất 6 ký tự!', 'error');
      return;
    }
    if (p1 !== p2) {
      showToast('Xác nhận mật khẩu mới không khớp!', 'error');
      return;
    }
    try {
      await FirebaseService.changePassword(p1);
      document.getElementById('newPasswordTxt').value = '';
      document.getElementById('confirmNewPasswordTxt').value = '';
      showToast('Đổi mật khẩu thành công! 🔐', 'success');
    } catch (err) {
      showToast('Lỗi đổi mật khẩu: ' + err.message, 'error');
    }
  });

  document.getElementById('reportFileInput')?.addEventListener('change', (e) => {
    const f = e.target.files[0];
    AppState.reportFile = f || null;
    document.getElementById('reportFileLabel').textContent = f ? f.name : 'Đính kèm ảnh minh họa';
  });

  document.getElementById('submitReportForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const content = document.getElementById('reportContent').value.trim();
    if (!content) return;
    try {
      const me = AppState.currentUser.username;
      const reportId = `rep_${Date.now()}`;
      let screenshotUrl = '';
      if (AppState.reportFile) {
        screenshotUrl = await FirebaseService.uploadMedia(AppState.reportFile, 'reports', `${me}_${reportId}`);
      }
      await FirebaseService.set(`UserReports/${me}/${reportId}`, {
        ReportId: reportId,
        Username: me,
        Content: content,
        ScreenshotUrl: screenshotUrl,
        Timestamp: formatNow()
      });
      document.getElementById('reportContent').value = '';
      AppState.reportFile = null;
      document.getElementById('reportFileLabel').textContent = 'Đính kèm ảnh minh họa';
      showToast('Cảm ơn bạn! Báo cáo đã được gửi lên hệ thống ✨', 'success');
    } catch (err) {
      showToast('Lỗi gửi báo cáo: ' + err.message, 'error');
    }
  });

  document.getElementById('logoutBtn')?.addEventListener('click', () => {
    performLogout();
  });

  document.getElementById('profileTabPostsBtn')?.addEventListener('click', () => {
    AppState.profileSubTab = 'posts';
    renderProfileView(AppState.viewedProfileUsername || AppState.currentUser.username);
  });

  document.getElementById('profileTabSavedBtn')?.addEventListener('click', () => {
    AppState.profileSubTab = 'saved';
    renderProfileView(AppState.viewedProfileUsername || AppState.currentUser.username);
  });
}

export function renderProfileView(username) {
  const user = AppState.socialBundle.usersMap.get(username) || AppState.currentUser;
  if (!user) return;

  const isMe = user.username === AppState.currentUser.username;
  if (!isMe) {
    AppState.profileSubTab = 'posts';
  }
  document.getElementById('profileAvatarUploadLabel').style.display = isMe ? 'flex' : 'none';
  bindAvatar(document.getElementById('profileUserAvatar'), user);

  document.getElementById('profileDisplayName').textContent = user.name || user.username;
  document.getElementById('profileHandle').textContent = `@${user.username}`;
  document.getElementById('profileBio').textContent = user.bio || 'Chưa có tiểu sử.';

  // Badges
  const badgesEl = document.getElementById('profileBadges');
  badgesEl.innerHTML = '';
  const items = [
    user.city || user.country ? `📍 ${[user.city, user.country].filter(Boolean).join(', ')}` : null,
    user.gender ? `👤 ${user.gender}` : null,
    user.relationship ? `💜 ${user.relationship}` : null
  ].filter(Boolean);

  items.forEach(text => {
    const pill = document.createElement('span');
    pill.style.cssText = 'background: rgba(148,163,184,0.12); padding: 0.32rem 0.75rem; border-radius: 999px; border: 1px solid var(--border-glass);';
    pill.textContent = text;
    badgesEl.appendChild(pill);
  });

  // Stats
  const userPosts = AppState.socialBundle.posts.filter(p => p.user === user.username);
  const followersObj = AppState.socialBundle.followRaw?.[user.username]?.followers || {};
  const followingObj = AppState.socialBundle.followRaw?.[user.username]?.following || {};

  document.getElementById('profilePostCount').textContent = userPosts.length;
  document.getElementById('profileFollowerCount').textContent = Object.keys(followersObj).length;
  document.getElementById('profileFollowingCount').textContent = Object.keys(followingObj).length;

  // Profile Actions
  const actionContainer = document.getElementById('profileActionContainer');
  actionContainer.innerHTML = '';
  if (isMe) {
    const editBtn = document.createElement('button');
    editBtn.className = 'btn-secondary';
    editBtn.innerHTML = `<i data-lucide="edit-3" style="width: 16px; height: 16px;"></i><span>Chỉnh sửa hồ sơ</span>`;
    editBtn.onclick = () => switchTab('settings');
    actionContainer.appendChild(editBtn);
  } else {
    const isFollowing = AppState.socialBundle.followingSet.has(user.username);
    const followBtn = document.createElement('button');
    followBtn.className = isFollowing ? 'btn-secondary' : 'btn-gradient';
    followBtn.textContent = isFollowing ? 'Đang theo dõi' : 'Theo dõi';
    followBtn.onclick = () => toggleFollowUser(user.username);

    const msgBtn = document.createElement('button');
    msgBtn.className = 'btn-secondary';
    msgBtn.innerHTML = `<i data-lucide="message-circle" style="width: 16px; height: 16px;"></i><span>Nhắn tin</span>`;
    msgBtn.onclick = () => {
      switchTab('messages');
      openChatWithUser(user.username);
    };

    const blockBtn = document.createElement('button');
    blockBtn.className = 'btn-secondary';
    blockBtn.style.color = '#ef4444';
    blockBtn.innerHTML = `<i data-lucide="slash" style="width: 16px; height: 16px;"></i><span>Chặn</span>`;
    blockBtn.onclick = () => blockUser(user.username);

    actionContainer.append(followBtn, msgBtn, blockBtn);
  }

  // Profile Tabs (Published Posts vs Saved Posts Collection)
  const tabPostsBtn = document.getElementById('profileTabPostsBtn');
  const tabSavedBtn = document.getElementById('profileTabSavedBtn');
  if (tabSavedBtn) {
    tabSavedBtn.style.display = isMe ? 'inline-flex' : 'none';
  }
  if (tabPostsBtn && tabSavedBtn) {
    if (AppState.profileSubTab === 'saved' && isMe) {
      tabSavedBtn.className = 'btn-gradient';
      tabPostsBtn.className = 'btn-secondary';
    } else {
      tabPostsBtn.className = 'btn-gradient';
      tabSavedBtn.className = 'btn-secondary';
    }
  }

  // Render Posts or Saved Posts
  const postsContainer = document.getElementById('profilePostsContainer');
  postsContainer.innerHTML = '';

  const displayPosts = (isMe && AppState.profileSubTab === 'saved')
    ? AppState.socialBundle.posts.filter(p => AppState.socialBundle.savedPostIds.has(p.id))
    : userPosts;

  if (displayPosts.length === 0) {
    postsContainer.innerHTML = `
      <div class="glass-card" style="padding: 2.5rem; text-align: center; color: var(--text-muted);">
        <p style="font-weight: 700; color: var(--text-primary); margin-bottom: 0.35rem;">
          ${AppState.profileSubTab === 'saved' ? 'Bộ sưu tập Đã lưu đang trống 🔖' : 'Chưa có bài viết nào được đăng'}
        </p>
        <p style="font-size: 0.84rem;">
          ${AppState.profileSubTab === 'saved' ? 'Các bài viết bạn nhấn biểu tượng Lưu 🔖 trên bảng tin sẽ xuất hiện riêng tư tại đây.' : 'Các khoảnh khắc được chia sẻ sẽ hiển thị tại đây.'}
        </p>
      </div>
    `;
  } else {
    displayPosts.forEach(p => postsContainer.appendChild(createPostCardElement(p)));
  }
  refreshIcons();
}

export function openFollowListModal(type) {
  const targetUser = AppState.viewedProfileUsername || AppState.currentUser?.username;
  if (!targetUser) return;

  const rawNode = AppState.socialBundle.followRaw?.[targetUser]?.[type] || {};
  const usernames = Object.keys(rawNode);
  const title = type === 'followers' ? 'Người theo dõi' : 'Đang theo dõi';

  const modalRoot = document.getElementById('modalContainer');
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="followListBackdrop">
      <div class="glass-card" style="width: 100%; max-width: 420px; padding: 1.5rem; max-height: 75vh; display: flex; flex-direction: column;">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 1rem;">
          <h3 style="font-size: 1.15rem; font-weight: 800;" class="text-gradient">${title} (@${escapeHtml(targetUser)})</h3>
          <button type="button" id="closeFollowModalBtn" style="background: none; border: none; color: var(--text-primary); cursor: pointer; font-size: 1.1rem;">✕</button>
        </div>
        <div id="followModalList" style="overflow-y: auto; display: flex; flex-direction: column; gap: 0.65rem;"></div>
      </div>
    </div>
  `;

  document.getElementById('closeFollowModalBtn').onclick = () => { modalRoot.innerHTML = ''; };
  document.getElementById('followListBackdrop').onclick = (e) => {
    if (e.target.id === 'followListBackdrop') modalRoot.innerHTML = '';
  };

  const listEl = document.getElementById('followModalList');
  if (usernames.length === 0) {
    listEl.innerHTML = `<div style="color: var(--text-muted); font-size: 0.86rem; text-align: center; padding: 1.5rem;">Chưa có thành viên nào trong danh sách này.</div>`;
    return;
  }

  usernames.forEach(uname => {
    const u = AppState.socialBundle.usersMap.get(uname) || { username: uname, name: uname };
    const row = document.createElement('div');
    row.style.cssText = 'display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; min-width: 0; padding: 0.5rem; border-radius: 12px; background: rgba(148,163,184,0.08); cursor: pointer;';
    row.innerHTML = `
      <div style="display: flex; align-items: center; gap: 0.65rem; min-width: 0; flex: 1;">
        <img class="avatar-img f-avatar" style="width: 36px; height: 36px; flex-shrink: 0;" />
        <div style="min-width: 0; flex: 1;">
          <div style="font-weight: 700; font-size: 0.88rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(u.name)}</div>
          <div style="font-size: 0.74rem; color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">@${escapeHtml(u.username)}</div>
        </div>
      </div>
      <span style="font-size: 0.78rem; color: #523BE0; font-weight: 700; white-space: nowrap; flex-shrink: 0;">Xem hồ sơ →</span>
    `;
    bindAvatar(row.querySelector('.f-avatar'), u);
    row.onclick = () => {
      modalRoot.innerHTML = '';
      AppState.viewedProfileUsername = u.username;
      switchTab('profile');
    };
    listEl.appendChild(row);
  });
}

export function populateSettingsForm() {
  const u = AppState.currentUser;
  if (!u) return;
  document.getElementById('setDisplayName').value = u.name || '';
  document.getElementById('setEmail').value = u.email || '';
  document.getElementById('setBio').value = u.bio || '';
  document.getElementById('setCity').value = u.city || '';
  document.getElementById('setCountry').value = u.country || '';
  document.getElementById('setGender').value = u.gender || '';
  document.getElementById('setRelationship').value = u.relationship || '';

  // Render Blocked Users List
  const blockedListEl = document.getElementById('blockedUsersList');
  if (blockedListEl) {
    blockedListEl.innerHTML = '';
    const blockedArr = Array.from(AppState.socialBundle.blockedSet);
    if (blockedArr.length === 0) {
      blockedListEl.innerHTML = `<div style="color: var(--text-muted); font-size: 0.85rem;">Bạn chưa chặn người dùng nào.</div>`;
    } else {
      blockedArr.forEach(bUser => {
        const row = document.createElement('div');
        row.style.cssText = 'display: flex; align-items: center; justify-content: space-between; padding: 0.65rem 0.9rem; border-radius: 12px; background: rgba(148,163,184,0.08); border: 1px solid var(--border-glass);';
        row.innerHTML = `
          <span style="font-weight: 700; font-size: 0.88rem;">@${escapeHtml(bUser)}</span>
          <button type="button" class="btn-secondary unblock-btn" style="padding: 0.35rem 0.85rem; font-size: 0.78rem; color: #10b981;">Bỏ chặn</button>
        `;
        row.querySelector('.unblock-btn').onclick = () => unblockUser(bUser);
        blockedListEl.appendChild(row);
      });
    }
  }
}

// ============================================================================
// MODULE: MESSENGER (MESSAGES + CALLS + IMAGES + EMOJI)
// ============================================================================
