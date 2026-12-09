/**
 * Nexa — 24h Ephemeral Stories Bar, Composer & Interactive Story Viewer
 */

import { FirebaseService } from '../backend-service.js';
import { AppState, STORY_REACTION_EMOJIS, StoryAudioEngine } from '../core/state.js';
import { showToast, escapeHtml, bindAvatar, bindMediaImage, relativeTime, formatStoryRelativeTime } from '../core/dom-utils.js';
import { refreshAllSocialData, switchTab } from './navigation.js';
import { sendChatMessage, pushNotification } from './messenger.js';

export function initStoryListeners() {
  document.getElementById('addStoryBtn')?.addEventListener('click', () => {
    openCreateStoryModal();
  });
}

export function renderStoriesBar() {
  const container = document.getElementById('storiesContainer');
  if (!container) return;
  container.innerHTML = '';

  const storiesRaw = AppState.socialBundle.storiesRaw || {};
  const usersMap = AppState.socialBundle.usersMap || new Map();
  const now = Date.now();
  const me = AppState.currentUser?.username;
  const userStoriesMap = new Map();

  for (const [userKey, userStories] of Object.entries(storiesRaw)) {
    if (!userStories || typeof userStories !== 'object') continue;
    for (const [storyId, st] of Object.entries(userStories)) {
      if (!st || !st.mediaUrl) continue;
      if (st.expiresAt && Number(st.expiresAt) < now) continue;
      const uname = st.username || userKey;
      if (!userStoriesMap.has(uname)) {
        userStoriesMap.set(uname, []);
      }
      userStoriesMap.get(uname).push({
        id: storyId,
        username: uname,
        caption: st.caption || '',
        mediaUrl: st.mediaUrl,
        duration: Number(st.duration) || 7,
        audioTrack: st.audioTrack || null,
        audioUrl: st.audioUrl || null,
        audioTitle: st.audioTitle || null,
        reactions: st.reactions || {},
        views: st.views || {},
        createdAt: Number(st.createdAt) || now,
        expiresAt: Number(st.expiresAt) || (now + 86400000),
        author: usersMap.get(uname) || { username: uname, name: uname }
      });
    }
  }

  // Sort each user's stories chronologically (oldest to newest for smooth auto-play sequence)
  for (const [, stories] of userStoriesMap.entries()) {
    stories.sort((a, b) => a.createdAt - b.createdAt);
  }

  // 1. PLAYLIST PARTITIONING & SORTING:
  // Sort user's active stories by the creation time of each user's FIRST story (firstCreatedAt)
  // Partition other users into unviewed vs viewed; move fully viewed users to the end of the line
  const otherUsersEntries = Array.from(userStoriesMap.entries()).filter(([uname]) => uname !== me);
  const unviewedPlaylists = [];
  const viewedPlaylists = [];

  otherUsersEntries.forEach(([uname, stories]) => {
    const author = stories[0].author || { username: uname, name: uname };
    const allViewed = me ? stories.every(s => s.views && s.views[me]) : false;
    const firstCreatedAt = stories[0]?.createdAt || 0;
    const playlist = {
      username: uname,
      author,
      stories,
      firstCreatedAt,
      allViewed
    };
    if (allViewed) {
      viewedPlaylists.push(playlist);
    } else {
      unviewedPlaylists.push(playlist);
    }
  });

  // Sort both groups by firstCreatedAt descending (the user whose first story was posted most recently is first)
  unviewedPlaylists.sort((a, b) => b.firstCreatedAt - a.firstCreatedAt);
  viewedPlaylists.sort((a, b) => b.firstCreatedAt - a.firstCreatedAt);

  // Viewed stories moved to the end of the line
  const sortedOtherPlaylists = [...unviewedPlaylists, ...viewedPlaylists];

  // Full playlist array with current user's playlist (if any) at index 0
  const myStories = me ? (userStoriesMap.get(me) || []) : [];
  const hasMyStories = myStories.length > 0;
  const myPlaylist = hasMyStories ? [{
    username: me,
    author: AppState.currentUser || { username: me, name: 'Bạn' },
    stories: myStories,
    firstCreatedAt: myStories[0]?.createdAt || 0,
    allViewed: true
  }] : [];

  const allPlaylists = [...myPlaylist, ...sortedOtherPlaylists];

  // 2. FIRST CIRCLE: Current User (My Story / Creator Circle with + badge)
  const myTile = document.createElement('div');
  myTile.className = 'story-circle-item';
  myTile.title = hasMyStories ? 'Xem tin của bạn hoặc bấm + để tạo thêm' : 'Tạo Story mới';
  myTile.innerHTML = `
    <div class="story-circle-wrapper">
      <div class="avatar-ring ${hasMyStories ? 'avatar-ring-warm' : 'avatar-ring-cyan'}">
        <img id="myStoryTileAvatar" class="avatar-img" />
      </div>
      <div class="story-add-badge" id="myStoryAddBadge" title="Tạo Story mới">+</div>
    </div>
    <span class="story-username-label">Tin của bạn</span>
  `;

  bindAvatar(myTile.querySelector('#myStoryTileAvatar'), AppState.currentUser);

  // Clicking the '+' badge specifically -> Always opens Story creator
  myTile.querySelector('#myStoryAddBadge')?.addEventListener('click', (e) => {
    e.stopPropagation();
    openCreateStoryModal();
  });

  // Clicking avatar circle: opens own stories if any, else opens story creator
  myTile.onclick = () => {
    if (hasMyStories) {
      openStoryViewerModal(allPlaylists, 0, 0);
    } else {
      openCreateStoryModal();
    }
  };

  container.appendChild(myTile);

  // 3. OTHER USERS' CIRCLES: Highlight unviewed (warm gradient) vs viewed (subtle dimmed)
  sortedOtherPlaylists.forEach((playlist) => {
    const { username: uname, author, stories, allViewed } = playlist;
    const hasAudio = stories.some(s => s.audioTrack || s.audioUrl);

    const item = document.createElement('div');
    item.className = 'story-circle-item';
    item.title = `@${escapeHtml(uname)}`;
    item.innerHTML = `
      <div class="story-circle-wrapper">
        <div class="avatar-ring ${allViewed ? 'avatar-ring-seen' : 'avatar-ring-warm'}">
          <img class="avatar-img other-story-avatar" />
        </div>
        ${hasAudio ? `<div class="story-audio-badge" title="Có âm thanh">🎵</div>` : ''}
      </div>
      <span class="story-username-label">${escapeHtml(author.name || uname)}</span>
    `;

    bindAvatar(item.querySelector('.other-story-avatar'), author);

    item.onclick = () => {
      const pIdx = allPlaylists.findIndex(p => p.username === uname);
      const targetIdx = pIdx >= 0 ? pIdx : 0;
      const targetPlaylist = allPlaylists[targetIdx];
      const firstUnviewedIdx = me ? targetPlaylist.stories.findIndex(s => !(s.views && s.views[me])) : 0;
      const initialStoryIdx = firstUnviewedIdx >= 0 ? firstUnviewedIdx : 0;
      openStoryViewerModal(allPlaylists, targetIdx, initialStoryIdx);
    };

    container.appendChild(item);
  });
}

export function openCreateStoryModal() {
  const modalRoot = document.getElementById('modalContainer');
  let selectedPresetTrack = 'chill_lofi';
  let uploadedAudioFile = null;
  let isTestingAudio = false;

  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="createStoryBackdrop">
      <div class="glass-card" style="width: 100%; max-width: 470px; padding: 1.75rem; max-height: 90vh; overflow-y: auto;">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.5rem;">
          <h3 style="font-size: 1.25rem; font-weight: 800;" class="text-gradient">Đăng Khoảnh Khắc (Story 24h) ✨</h3>
          <button type="button" id="closeCreateStoryBtn" style="background: none; border: none; color: var(--text-muted); font-size: 1.3rem; cursor: pointer;">✕</button>
        </div>
        <p style="color: var(--text-secondary); font-size: 0.84rem; margin-bottom: 1.25rem;">
          Tự động nén ảnh, ghép nhạc nền &amp; tự động biến mất sau 24h.
        </p>

        <form id="storyUploadForm" style="display: flex; flex-direction: column; gap: 1rem;">
          <!-- Image Selection & Live Preview -->
          <div>
            <label style="font-size: 0.82rem; font-weight: 700; color: var(--text-secondary); margin-bottom: 0.4rem; display: block;">Hình ảnh Story *</label>
            <input id="storyFileInput" type="file" accept="image/*" class="input-modern" required />
            <div id="storyImagePreviewContainer" style="display: none; margin-top: 0.65rem; border-radius: 14px; overflow: hidden; max-height: 220px; border: 1px solid var(--border-glass); text-align: center; background: #000;">
              <img id="storyImagePreviewImg" style="max-height: 220px; width: 100%; object-fit: contain;" />
            </div>
          </div>

          <!-- Story Caption -->
          <div>
            <label style="font-size: 0.82rem; font-weight: 700; color: var(--text-secondary); margin-bottom: 0.4rem; display: block;">Chú thích</label>
            <input id="storyCaptionInput" type="text" class="input-modern" placeholder="Thêm cảm nghĩ ngắn cho khoảnh khắc này..." maxlength="140" />
          </div>

          <!-- Story Duration -->
          <div>
            <label style="font-size: 0.82rem; font-weight: 700; color: var(--text-secondary); margin-bottom: 0.4rem; display: block;">⏱️ Thời lượng hiển thị thanh tiến trình</label>
            <select id="storyDurationSelect" class="input-modern" style="cursor: pointer;">
              <option value="5">5 giây (Nhanh)</option>
              <option value="7" selected>7 giây (Tiêu chuẩn)</option>
              <option value="10">10 giây (Thư thả)</option>
              <option value="15">15 giây (Dài)</option>
            </select>
          </div>

          <!-- Story Audio / Music -->
          <div style="background: rgba(148,163,184,0.08); padding: 0.95rem; border-radius: 14px; border: 1px solid var(--border-glass);">
            <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 0.6rem;">
              <label style="font-size: 0.84rem; font-weight: 700; color: var(--text-primary); display: flex; align-items: center; gap: 0.4rem;">
                🎵 Ghép âm thanh &amp; Nhạc nền
              </label>
              <button type="button" id="previewStoryAudioBtn" class="btn-secondary" style="padding: 0.28rem 0.75rem; font-size: 0.76rem; border-radius: 999px; white-space: nowrap; flex-shrink: 0;">
                ▶ Nghe thử
              </button>
            </div>

            <!-- Preset Tracks Selection -->
            <div style="margin-bottom: 0.65rem;">
              <div style="font-size: 0.76rem; color: var(--text-muted); margin-bottom: 0.35rem;">Giai điệu tích hợp sẵn:</div>
              <div id="storyPresetChips" style="display: flex; flex-wrap: wrap; gap: 0.45rem;">
                <button type="button" class="story-preset-chip btn-gradient" data-track="chill_lofi" style="padding: 0.32rem 0.75rem; font-size: 0.76rem; border-radius: 999px;">🎧 Chill Lofi</button>
                <button type="button" class="story-preset-chip btn-secondary" data-track="youth_pop" style="padding: 0.32rem 0.75rem; font-size: 0.76rem; border-radius: 999px;">⚡ Youth Pop</button>
                <button type="button" class="story-preset-chip btn-secondary" data-track="cyber_beat" style="padding: 0.32rem 0.75rem; font-size: 0.76rem; border-radius: 999px;">🌆 Cyber Beat</button>
                <button type="button" class="story-preset-chip btn-secondary" data-track="acoustic_joy" style="padding: 0.32rem 0.75rem; font-size: 0.76rem; border-radius: 999px;">🎸 Acoustic Joy</button>
                <button type="button" class="story-preset-chip btn-secondary" data-track="none" style="padding: 0.32rem 0.75rem; font-size: 0.76rem; border-radius: 999px;">🔇 Không nhạc</button>
              </div>
            </div>

            <!-- Custom Audio Upload -->
            <div style="border-top: 1px dashed var(--border-glass); padding-top: 0.65rem; margin-top: 0.65rem;">
              <label style="font-size: 0.76rem; color: var(--text-muted); display: block; margin-bottom: 0.35rem;">Hoặc tải lên tệp âm thanh của bạn (MP3 / WAV / OGG, tối đa 900KB):</label>
              <input id="storyCustomAudioInput" type="file" accept="audio/*" class="input-modern" style="padding: 0.45rem 0.75rem; font-size: 0.78rem;" />
              <div id="customAudioStatus" style="font-size: 0.74rem; color: #10b981; margin-top: 0.3rem; display: none;"></div>
            </div>
          </div>

          <div style="display: flex; justify-content: flex-end; gap: 0.75rem; margin-top: 0.5rem;">
            <button type="button" id="cancelCreateStoryBtn" class="btn-secondary">Hủy</button>
            <button type="submit" id="submitStoryBtn" class="btn-gradient">Đăng Story ✨</button>
          </div>
        </form>
      </div>
    </div>
  `;

  // Cleanup helper on modal close
  const cleanupCreateModal = () => {
    StoryAudioEngine.stop();
    modalRoot.innerHTML = '';
  };

  document.getElementById('closeCreateStoryBtn').onclick = cleanupCreateModal;
  document.getElementById('cancelCreateStoryBtn').onclick = cleanupCreateModal;
  document.getElementById('createStoryBackdrop').onclick = (e) => {
    if (e.target.id === 'createStoryBackdrop') cleanupCreateModal();
  };

  // Image preview handler
  const fileInput = document.getElementById('storyFileInput');
  const previewContainer = document.getElementById('storyImagePreviewContainer');
  const previewImg = document.getElementById('storyImagePreviewImg');
  fileInput.onchange = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (ev) => {
        previewImg.src = ev.target.result;
        previewContainer.style.display = 'block';
      };
      reader.readAsDataURL(file);
    }
  };

  // Preset chip selection
  const chips = document.querySelectorAll('.story-preset-chip');
  chips.forEach(chip => {
    chip.onclick = () => {
      chips.forEach(c => c.className = 'story-preset-chip btn-secondary');
      chip.className = 'story-preset-chip btn-gradient';
      selectedPresetTrack = chip.dataset.track;
      if (selectedPresetTrack !== 'none') {
        uploadedAudioFile = null;
        document.getElementById('storyCustomAudioInput').value = '';
        document.getElementById('customAudioStatus').style.display = 'none';
      }
      if (isTestingAudio) {
        StoryAudioEngine.stop();
        if (selectedPresetTrack !== 'none') {
          StoryAudioEngine.playPreset(selectedPresetTrack, { loop: true });
        } else {
          isTestingAudio = false;
          document.getElementById('previewStoryAudioBtn').textContent = '▶ Nghe thử';
        }
      }
    };
  });

  // Custom audio file selection
  const customAudioInput = document.getElementById('storyCustomAudioInput');
  const customAudioStatus = document.getElementById('customAudioStatus');
  customAudioInput.onchange = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (file.size > 900 * 1024) {
        showToast('Tệp âm thanh vượt quá 900KB. Vui lòng chọn tệp nhỏ hơn!', 'error');
        customAudioInput.value = '';
        return;
      }
      uploadedAudioFile = file;
      selectedPresetTrack = 'custom';
      chips.forEach(c => c.className = 'story-preset-chip btn-secondary');
      customAudioStatus.textContent = `✓ Đã chọn: ${file.name} (${Math.round(file.size / 1024)}KB)`;
      customAudioStatus.style.display = 'block';

      if (isTestingAudio) {
        StoryAudioEngine.stop();
        const tempUrl = URL.createObjectURL(file);
        StoryAudioEngine.playCustomUrl(tempUrl, { loop: true });
      }
    }
  };

  // Audio preview button toggle
  const previewAudioBtn = document.getElementById('previewStoryAudioBtn');
  previewAudioBtn.onclick = () => {
    if (isTestingAudio) {
      StoryAudioEngine.stop();
      isTestingAudio = false;
      previewAudioBtn.textContent = '▶ Nghe thử';
      previewAudioBtn.className = 'btn-secondary';
    } else {
      if (uploadedAudioFile) {
        const tempUrl = URL.createObjectURL(uploadedAudioFile);
        StoryAudioEngine.playCustomUrl(tempUrl, { loop: true });
        isTestingAudio = true;
        previewAudioBtn.textContent = '⏹ Dừng nghe';
        previewAudioBtn.className = 'btn-gradient';
      } else if (selectedPresetTrack && selectedPresetTrack !== 'none') {
        StoryAudioEngine.playPreset(selectedPresetTrack, { loop: true });
        isTestingAudio = true;
        previewAudioBtn.textContent = '⏹ Dừng nghe';
        previewAudioBtn.className = 'btn-gradient';
      } else {
        showToast('Vui lòng chọn giai điệu hoặc tải lên tệp âm thanh để nghe thử!', 'info');
      }
    }
  };

  // Submit story form
  document.getElementById('storyUploadForm').onsubmit = async (e) => {
    e.preventDefault();
    const imageFile = fileInput.files[0];
    const caption = document.getElementById('storyCaptionInput').value.trim();
    const duration = parseInt(document.getElementById('storyDurationSelect').value, 10) || 7;
    if (!imageFile) return;

    StoryAudioEngine.stop();
    const btn = document.getElementById('submitStoryBtn');
    btn.disabled = true;
    btn.textContent = 'Đang tải lên...';

    try {
      const me = AppState.currentUser.username;
      const storyId = `st_${Date.now()}`;

      // 1. Upload story image
      showToast('Đang nén & lưu ảnh Story lên MySQL Media Storage...');
      const mediaUrl = await FirebaseService.uploadMedia(imageFile, 'stories', `${me}_${storyId}`);

      // 2. Upload custom audio if selected
      let customAudioUrl = null;
      let audioTitle = null;
      if (uploadedAudioFile) {
        showToast('Đang lưu tệp âm thanh...');
        customAudioUrl = await FirebaseService.uploadMedia(uploadedAudioFile, 'audio', `${me}_${storyId}_audio`);
        audioTitle = uploadedAudioFile.name.replace(/\.[^/.]+$/, "");
      } else if (selectedPresetTrack && selectedPresetTrack !== 'none') {
        audioTitle = StoryAudioEngine.getPresetTitle(selectedPresetTrack);
      }

      // 3. Persist Story payload to MySQL 8.0 + Redis
      const storyPayload = {
        id: storyId,
        username: me,
        caption,
        mediaUrl,
        duration,
        audioTrack: uploadedAudioFile ? null : (selectedPresetTrack === 'none' ? null : selectedPresetTrack),
        audioUrl: customAudioUrl,
        audioTitle: audioTitle,
        reactions: {},
        views: {},
        createdAt: Date.now(),
        expiresAt: Date.now() + 86400000
      };

      await FirebaseService.set(`Stories/${me}/${storyId}`, storyPayload);
      cleanupCreateModal();
      showToast('Đã đăng Story thành công với âm thanh sống động! ✨', 'success');
      await refreshAllSocialData();
    } catch (err) {
      showToast('Lỗi đăng Story: ' + err.message, 'error');
      btn.disabled = false;
      btn.textContent = 'Đăng Story ✨';
    }
  };
}

export async function openStoryViewerModal(allPlaylists, playlistIndex = 0, storyIndex = 0, transitionType = null) {
  // Clean up any previously running story viewer
  if (typeof AppState.storyViewerCleanup === 'function') {
    AppState.storyViewerCleanup();
  }
  StoryAudioEngine.stop();

  const modalRoot = document.getElementById('modalContainer');
  const me = AppState.currentUser?.username;

  // Support both old API (story, storyList, currentIndex) and new API (allPlaylists, playlistIndex, storyIndex)
  let playlists;
  let pIdx, sIdx;

  if (Array.isArray(allPlaylists) && allPlaylists[0]?.stories) {
    // New playlist-based API
    playlists = allPlaylists;
    pIdx = Math.max(0, Math.min(playlistIndex, playlists.length - 1));
    sIdx = Math.max(0, Math.min(storyIndex, playlists[pIdx]?.stories?.length - 1 || 0));
  } else {
    // Legacy API: convert single playlist to array format
    const singleList = Array.isArray(allPlaylists) && allPlaylists.length > 0 ? allPlaylists : [allPlaylists];
    const legacyPlaylist = {
      username: singleList[0]?.username || 'unknown',
      author: singleList[0]?.author || { username: singleList[0]?.username },
      stories: singleList,
      firstCreatedAt: singleList[0]?.createdAt || 0,
      allViewed: true
    };
    playlists = [legacyPlaylist];
    pIdx = 0;
    sIdx = Math.max(0, Math.min(storyIndex, singleList.length - 1));
  }

  const currentPlaylist = playlists[pIdx];
  const currentStory = currentPlaylist?.stories?.[sIdx] || {};
  const isMine = currentStory.username === me;

  // Record Story view in MySQL 8.0 + Redis if viewing someone else's story (Instagram behavior)
  if (me && !isMine) {
    if (!currentStory.views) currentStory.views = {};
    if (!currentStory.views[me]) {
      currentStory.views[me] = {
        username: me,
        timestamp: Date.now()
      };
      FirebaseService.set(`Stories/${currentStory.username}/${currentStory.id}/views/${me}`, {
        username: me,
        timestamp: Date.now()
      }).catch(err => console.warn('Failed to record story view:', err));
    }
  }

  // Duration in seconds (fallback to 7)
  const durationSec = Math.max(3, Number(currentStory.duration) || 7);
  const durationMs = durationSec * 1000;

  // Relative time for current story
  const storyRelativeTime = formatStoryRelativeTime(currentStory.createdAt);

  // Audio track info
  const hasAudio = !!(currentStory.audioTrack || currentStory.audioUrl);

  const myExistingReaction = currentStory.reactions?.[me]?.emoji || null;

  // Helper: Get preview playlist info for side cards
  const currentStoryList = currentPlaylist?.stories || [];
  const canGoPrev = (sIdx > 0 || pIdx > 0);
  const canGoNext = (sIdx < currentStoryList.length - 1 || pIdx < playlists.length - 1);

  // Playlists to display on the left (up to 2 preceding users, in visual left-to-right order)
  const leftPlaylists = [];
  if (pIdx >= 2) leftPlaylists.push(playlists[pIdx - 2]);
  if (pIdx >= 1) leftPlaylists.push(playlists[pIdx - 1]);

  // Playlists to display on the right (up to 3 succeeding users)
  const rightPlaylists = [];
  if (pIdx + 1 < playlists.length) rightPlaylists.push(playlists[pIdx + 1]);
  if (pIdx + 2 < playlists.length) rightPlaylists.push(playlists[pIdx + 2]);
  if (pIdx + 3 < playlists.length) rightPlaylists.push(playlists[pIdx + 3]);

  // Determine transition classes for smooth animations
  let centerCardAnimClass = '';
  let mediaAnimClass = '';
  let sideTrackAnimClass = '';

  if (!transitionType) {
    centerCardAnimClass = 'story-card-initial-open';
  } else if (transitionType === 'user-next') {
    centerCardAnimClass = 'story-card-enter-next';
    sideTrackAnimClass = 'story-side-track-slide-next';
  } else if (transitionType === 'user-prev') {
    centerCardAnimClass = 'story-card-enter-prev';
    sideTrackAnimClass = 'story-side-track-slide-prev';
  } else if (transitionType === 'intra-next') {
    mediaAnimClass = 'story-media-slide-next';
  } else if (transitionType === 'intra-prev') {
    mediaAnimClass = 'story-media-slide-prev';
  }

  const renderSideCard = (playlist) => {
    if (!playlist) return '';
    const firstStory = playlist.stories[0];
    const relTime = formatStoryRelativeTime(firstStory?.createdAt);
    const ringClass = playlist.allViewed ? 'avatar-ring-seen' : 'avatar-ring-warm';
    return `
      <div class="story-side-card" data-username="${escapeHtml(playlist.username)}" title="Xem Story của @${escapeHtml(playlist.author?.name || playlist.username)}">
        <img class="story-side-card-bg" data-bg-url="${firstStory?.mediaUrl || ''}" alt="" />
        <div class="story-side-card-overlay"></div>
        <div class="story-side-card-content">
          <div class="avatar-ring ${ringClass}" style="width: 56px; height: 56px; margin-bottom: 6px;">
            <img class="avatar-img" data-username="${escapeHtml(playlist.username)}" style="width: 48px; height: 48px;" />
          </div>
          <div class="story-side-username">@${escapeHtml(playlist.author?.name || playlist.username)}</div>
          <div class="story-side-time">${relTime}</div>
        </div>
      </div>
    `;
  };

  const stageHtml = `
    <!-- Carousel Stage -->
    <div class="story-carousel-stage">
      <!-- Left Side Cards Track -->
      <div class="story-side-track story-side-track-left ${sideTrackAnimClass}">
        ${leftPlaylists.map(pl => renderSideCard(pl)).join('')}
      </div>

      <!-- Left Chevron Button (Always present, disabled if cannot go prev) -->
      <button class="story-carousel-chevron story-chevron-left" id="storyChevronLeft" ${!canGoPrev ? 'disabled' : ''} title="${canGoPrev ? 'Tin trước' : ''}" aria-label="Tin trước">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="15 18 9 12 15 6"></polyline>
        </svg>
      </button>

      <!-- Center Active Card -->
      <div class="story-center-card ${centerCardAnimClass}" id="storyCenterCard">
        <!-- Progress Row -->
        <div class="story-progress-row">
          ${currentPlaylist.stories.map((_, i) => `
            <div class="story-segment-track">
              <div class="story-segment-fill" id="storySegment_${i}" style="width: ${i < sIdx ? '100%' : (i === sIdx ? '0%' : '0%')};"></div>
            </div>
          `).join('')}
        </div>

        <!-- Card Header -->
        <div class="story-card-header">
          <div class="story-header-left">
            <div class="avatar-ring avatar-ring-warm" style="width: 36px; height: 36px;">
              <img id="storyViewerAvatar" class="avatar-img" style="width: 30px; height: 30px;" />
            </div>
            <span class="story-header-username">@${escapeHtml(currentStory.username)}</span>
            ${isMine ? `<span class="story-author-tag">Bạn</span>` : ''}
            <span class="story-header-dot">·</span>
            <span class="story-header-time">${storyRelativeTime}</span>
          </div>
          <div class="story-header-right">
            <button class="story-header-icon-btn" id="storyPausePlayBtn" title="Dừng/Phát">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                <path id="storyPausePlayIcon" d="M6 4h4v16H6V4zm8 0h4v16h-4V4z"/>
              </svg>
            </button>
            <div class="story-volume-wrapper">
              <button class="story-header-icon-btn" id="storyVolumeBtn" title="Âm lượng">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" id="storyVolumeIcon">
                  <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/>
                </svg>
              </button>
              <div class="story-volume-popover">
                <input type="range" class="story-volume-slider" id="storyVolumeSlider" min="0" max="100" value="${Math.round(StoryAudioEngine.volume * 100)}">
              </div>
            </div>
            ${isMine ? `
              <button class="story-header-icon-btn" id="deleteStoryBtn" title="Xóa Story">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>
                </svg>
              </button>
            ` : ''}
          </div>
        </div>

        <!-- Media Viewport -->
        <div class="story-media-viewport">
          <img id="storyFullImg" class="story-full-img ${mediaAnimClass}" />
          <div class="story-tap-zone story-tap-prev" id="storyPrevZone"></div>
          <div class="story-tap-zone story-tap-next" id="storyNextZone"></div>
          ${currentStory.caption ? `
            <div class="story-caption-overlay">${escapeHtml(currentStory.caption)}</div>
          ` : ''}
        </div>

        <!-- Bottom Interaction Bar (non-owner) -->
        ${!isMine ? `
          <div class="story-bottom-viewer-bar">
            <div class="story-reply-form">
              <input type="text" class="story-reply-input" id="storyReplyInput" placeholder="Gửi tin nhắn...">
              <button type="button" class="story-reply-send-btn" id="storyReplySendBtn">Gửi</button>
            </div>
            <div class="story-heart-wrapper">
              <button class="story-heart-btn" id="storyHeartBtn" title="Thả cảm xúc">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="${myExistingReaction ? '#e74c3c' : 'none'}" stroke="${myExistingReaction ? '#e74c3c' : '#fff'}" stroke-width="2" id="storyHeartIcon">
                  <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
                </svg>
              </button>
              <div class="story-reaction-dock" id="storyReactionDock">
                ${STORY_REACTION_EMOJIS.map(em => `<button class="story-dock-emoji-btn" data-emoji="${em}">${em}</button>`).join('')}
              </div>
            </div>
          </div>
        ` : `
          <!-- Owner's insights bar -->
          <div class="story-bottom-author-bar">
            <button class="story-author-insights-btn" id="openStoryInsightsBtn">
              <span>👁️ <span id="authorStoryViewsCountLabel">0 người xem</span></span>
              <span style="font-size: 0.8rem; color: rgba(255,255,255,0.6);">Chi tiết ▲</span>
            </button>
          </div>
        `}
      </div>

      <!-- Right Chevron Button (Always present, disabled if cannot go next) -->
      <button class="story-carousel-chevron story-chevron-right" id="storyChevronRight" ${!canGoNext ? 'disabled' : ''} title="${canGoNext ? 'Tin tiếp theo' : ''}" aria-label="Tin tiếp theo">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="9 18 15 12 9 6"></polyline>
        </svg>
      </button>

      <!-- Right Side Cards Track -->
      <div class="story-side-track story-side-track-right ${sideTrackAnimClass}">
        ${rightPlaylists.map(pl => renderSideCard(pl)).join('')}
      </div>
    </div>
  `;

  const insightsHtml = isMine ? `
    <div class="story-insights-sheet" id="storyInsightsSheet" style="display: none;">
      <div class="story-insights-header">
        <div>
          <div style="font-weight: 800; font-size: 1rem; color: #fff; display: flex; align-items: center; gap: 0.5rem;">
            👁️ Người xem & Cảm xúc
            <span id="insightsTotalCountBadge" class="badge-pill" style="background: rgba(82,59,224,0.35); padding: 2px 8px; border-radius: 999px; font-size: 0.75rem;">0</span>
          </div>
        </div>
        <button class="story-insights-close-btn" id="closeStoryInsightsBtn">✕</button>
      </div>
      <div class="story-insights-list" id="storyInsightsList"></div>
    </div>
  ` : '';

  const existingBackdrop = document.getElementById('storyViewerBackdrop');
  if (existingBackdrop) {
    const existingStage = existingBackdrop.querySelector('.story-carousel-stage');
    const existingInsights = existingBackdrop.querySelector('.story-insights-sheet');
    if (existingInsights) existingInsights.remove();

    if (existingStage) {
      existingStage.outerHTML = stageHtml;
    } else {
      existingBackdrop.insertAdjacentHTML('beforeend', stageHtml);
    }
    if (isMine && insightsHtml) {
      existingBackdrop.insertAdjacentHTML('beforeend', insightsHtml);
    }
  } else {
    modalRoot.innerHTML = `
      <div class="story-viewer-backdrop" id="storyViewerBackdrop">
        <!-- Top Bar -->
        <div class="story-viewer-topbar">
          <div class="story-brand-wordmark">
            <span class="nexa-logo-badge" style="width: 30px; height: 30px; border-radius: 9px;">
              <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
                <defs>
                  <linearGradient id="nexaStoryBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stop-color="#523BE0" />
                    <stop offset="50%" stop-color="#9D4EDD" />
                    <stop offset="100%" stop-color="#D94E7A" />
                  </linearGradient>
                  <linearGradient id="nexaStoryRibbon" x1="14" y1="48" x2="50" y2="16" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stop-color="#67e8f9" />
                    <stop offset="55%" stop-color="#ffffff" />
                    <stop offset="100%" stop-color="#D6FFE0" />
                  </linearGradient>
                </defs>
                <rect width="64" height="64" rx="16" fill="url(#nexaStoryBg)" />
                <path d="M17 47V17C17 15.8954 17.8954 15 19 15H23.2C24.1 15 24.93 15.43 25.44 16.16L39 35.2V17C39 15.8954 39.8954 15 41 15H45C46.1046 15 47 15.8954 47 17V47C47 48.1046 46.1046 49 45 49H40.8C39.9 49 39.07 48.57 38.56 47.84L25 28.8V47C25 48.1046 24.1046 49 23 49H19C17.8954 49 17 48.1046 17 47Z" fill="url(#nexaStoryRibbon)" />
                <path d="M50 10L51.3 13.7L55 15L51.3 16.3L50 20L48.7 16.3L45 15L48.7 13.7L50 10Z" fill="#fde047" />
              </svg>
            </span>
            <span>Nexa</span>
          </div>
          <button class="story-top-close-btn" id="closeStoryViewer" title="Đóng Story">✕</button>
        </div>
        ${stageHtml}
        ${insightsHtml}
      </div>
    `;
  }

  // Bind avatar and full image
  // Bind avatars and images
  bindAvatar(document.getElementById('storyViewerAvatar'), currentStory.author || { username: currentStory.username });
  await bindMediaImage(document.getElementById('storyFullImg'), currentStory.mediaUrl);

  // Load side card images and avatars
  document.querySelectorAll('.story-side-card').forEach(card => {
    const username = card.dataset.username;
    const bgUrl = card.querySelector('.story-side-card-bg')?.dataset.bgUrl;
    if (bgUrl) {
      bindMediaImage(card.querySelector('.story-side-card-bg'), bgUrl);
    }
    const playlist = playlists.find(p => p.username === username);
    if (playlist) {
      bindAvatar(card.querySelector('.avatar-img'), playlist.author);
    }
  });

  // Play audio if available
  if (hasAudio) {
    try {
      if (currentStory.audioUrl) {
        StoryAudioEngine.playCustomUrl(currentStory.audioUrl, { loop: true });
      } else if (currentStory.audioTrack) {
        StoryAudioEngine.playPreset(currentStory.audioTrack, { loop: true });
      }
    } catch (e) {
      console.warn('Story audio autoplay blocked or failed:', e);
    }
  }

  // Timer & Progress bar animation controller
  let startTime = Date.now();
  let elapsedBeforePause = 0;
  let isPaused = false;
  let timerInterval = null;
  const currentSegmentBar = document.getElementById(`storySegment_${sIdx}`);
  const centerCard = document.getElementById('storyCenterCard');
  const insightsSheet = document.getElementById('storyInsightsSheet');

  const handleStoryKeydown = (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goToPrevStory();
    } else if (e.key === 'ArrowRight' || e.key === ' ') {
      e.preventDefault();
      goToNextStory();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeViewerWithAnim();
    }
  };
  window.addEventListener('keydown', handleStoryKeydown);

  function cleanupStoryViewer() {
    window.removeEventListener('keydown', handleStoryKeydown);
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    StoryAudioEngine.stop();
    AppState.storyViewerCleanup = null;
  }
  AppState.storyViewerCleanup = cleanupStoryViewer;

  let isClosing = false;
  const closeViewerWithAnim = () => {
    if (isClosing) return;
    isClosing = true;
    cleanupStoryViewer();
    const backdrop = document.getElementById('storyViewerBackdrop');
    if (backdrop) {
      backdrop.classList.add('story-viewer-closing');
      setTimeout(() => {
        modalRoot.innerHTML = '';
        isClosing = false;
      }, 200);
    } else {
      modalRoot.innerHTML = '';
      isClosing = false;
    }
  };

  const goToNextStory = () => {
    if (!canGoNext) return;
    cleanupStoryViewer();
    if (sIdx < currentStoryList.length - 1) {
      // Next story within same playlist
      openStoryViewerModal(playlists, pIdx, sIdx + 1, 'intra-next');
    } else if (pIdx < playlists.length - 1) {
      // Move to next user's playlist
      openStoryViewerModal(playlists, pIdx + 1, 0, 'user-next');
    } else {
      // End of all stories
      closeViewerWithAnim();
    }
  };

  const goToPrevStory = () => {
    if (!canGoPrev) return;
    cleanupStoryViewer();
    if (sIdx > 0) {
      // Previous story within same playlist
      openStoryViewerModal(playlists, pIdx, sIdx - 1, 'intra-prev');
    } else if (pIdx > 0) {
      // Move to previous user's last story
      const prevPlaylist = playlists[pIdx - 1];
      const lastStoryIdx = (prevPlaylist?.stories?.length || 1) - 1;
      openStoryViewerModal(playlists, pIdx - 1, Math.max(0, lastStoryIdx), 'user-prev');
    }
  };

  const updateProgress = () => {
    if (isPaused) return;
    const currentElapsed = elapsedBeforePause + (Date.now() - startTime);
    const progress = Math.min(1, currentElapsed / durationMs);

    if (currentSegmentBar) {
      currentSegmentBar.style.width = `${progress * 100}%`;
    }

    if (progress >= 1) {
      goToNextStory();
    }
  };

  timerInterval = setInterval(updateProgress, 40);

  const replyInput = document.getElementById('storyReplyInput');
  const replySendBtn = document.getElementById('storyReplySendBtn');

  // Toggle Send button visibility based on input
  if (replyInput && replySendBtn) {
    replyInput.addEventListener('input', () => {
      replySendBtn.style.display = replyInput.value.trim() ? 'block' : 'none';
    });
  }

  const pauseTimer = () => {
    if (isPaused) return;
    isPaused = true;
    elapsedBeforePause += (Date.now() - startTime);
    // Update pause icon to play
    const pausePlayIcon = document.getElementById('storyPausePlayIcon');
    if (pausePlayIcon) {
      pausePlayIcon.setAttribute('d', 'M8 5v14l11-7z');
    }
  };

  const resumeTimer = () => {
    if (!isPaused) return;
    if (replyInput && document.activeElement === replyInput) return;
    if (insightsSheet && insightsSheet.style.display !== 'none') return;
    isPaused = false;
    startTime = Date.now();
    // Update play icon to pause
    const pausePlayIcon = document.getElementById('storyPausePlayIcon');
    if (pausePlayIcon) {
      pausePlayIcon.setAttribute('d', 'M6 4h4v16H6V4zm8 0h4v16h-4V4z');
    }
  };

  // Pause when user is typing reply or holding down viewer
  replyInput?.addEventListener('focus', pauseTimer);
  replyInput?.addEventListener('blur', () => {
    if (!isPaused) return;
    isPaused = false;
    startTime = Date.now();
  });

  centerCard?.addEventListener('mousedown', pauseTimer);
  centerCard?.addEventListener('mouseup', resumeTimer);
  centerCard?.addEventListener('touchstart', pauseTimer, { passive: true });
  centerCard?.addEventListener('touchend', resumeTimer, { passive: true });

  // Pause/Play button
  document.getElementById('storyPausePlayBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (isPaused) {
      resumeTimer();
    } else {
      pauseTimer();
    }
  });

  // Volume slider
  const volumeSlider = document.getElementById('storyVolumeSlider');
  volumeSlider?.addEventListener('input', (e) => {
    e.stopPropagation();
    StoryAudioEngine.setVolume(Number(e.target.value) / 100);
  });

  // Chevron navigation
  document.getElementById('storyChevronLeft')?.addEventListener('click', (e) => {
    e.stopPropagation();
    goToPrevStory();
  });
  document.getElementById('storyChevronRight')?.addEventListener('click', (e) => {
    e.stopPropagation();
    goToNextStory();
  });

  // Side card click navigation
  document.querySelectorAll('.story-side-card').forEach(card => {
    card.addEventListener('click', (e) => {
      e.stopPropagation();
      const targetUsername = card.dataset.username;
      const targetPIdx = playlists.findIndex(p => p.username === targetUsername);
      if (targetPIdx >= 0) {
        const transType = targetPIdx > pIdx ? 'user-next' : 'user-prev';
        cleanupStoryViewer();
        openStoryViewerModal(playlists, targetPIdx, 0, transType);
      }
    });
  });

  // Author-Only Story Insights Renderer
  const renderAuthorStoryInsights = () => {
    if (!isMine) return;
    const viewsObj = currentStory.views || {};
    const reactionsObj = currentStory.reactions || {};

    const viewerUsernames = new Set([
      ...Object.keys(viewsObj),
      ...Object.keys(reactionsObj)
    ].filter(u => u && u !== me));

    const totalViewers = viewerUsernames.size;
    const countLabel = document.getElementById('authorStoryViewsCountLabel');
    const totalBadge = document.getElementById('insightsTotalCountBadge');
    const listContainer = document.getElementById('storyInsightsList');

    if (countLabel) {
      countLabel.textContent = `${totalViewers} người xem`;
    }
    if (totalBadge) {
      totalBadge.textContent = String(totalViewers);
    }

    if (!listContainer) return;
    listContainer.innerHTML = '';

    if (totalViewers === 0) {
      listContainer.innerHTML = `
        <div style="padding: 2.2rem 1rem; text-align: center; color: rgba(255,255,255,0.55); font-size: 0.85rem;">
          Chưa có ai xem Story này.
        </div>
      `;
      return;
    }

    const combinedEntries = Array.from(viewerUsernames).map(uname => {
      const viewRec = viewsObj[uname] || {};
      const reactRec = reactionsObj[uname] || null;
      const ts = Math.max(Number(viewRec.timestamp) || 0, Number(reactRec?.timestamp) || 0);
      return {
        username: uname,
        emoji: reactRec?.emoji || null,
        timestamp: ts,
        userObj: AppState.socialBundle.usersMap.get(uname) || { username: uname, name: uname }
      };
    }).sort((a, b) => b.timestamp - a.timestamp);

    combinedEntries.forEach(entry => {
      const row = document.createElement('div');
      row.style.cssText = 'display: flex; align-items: center; justify-content: space-between; padding: 0.55rem 0.65rem; border-radius: 12px; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.08); cursor: pointer;';
      const timeStr = entry.timestamp ? relativeTime(new Date(entry.timestamp).toISOString()) : 'Vừa xem';
      row.innerHTML = `
        <div style="display: flex; align-items: center; gap: 0.65rem; min-width: 0;">
          <div class="avatar-ring" style="width: 38px; height: 38px; flex-shrink: 0;">
            <img class="avatar-img viewer-avt" style="width: 32px; height: 32px;" />
          </div>
          <div style="min-width: 0;">
            <div style="font-weight: 700; font-size: 0.86rem; color: #ffffff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(entry.userObj.name || entry.username)}</div>
            <div style="font-size: 0.73rem; color: rgba(255,255,255,0.6);">@${escapeHtml(entry.username)} · ${escapeHtml(timeStr)}</div>
          </div>
        </div>
        <div>
          ${entry.emoji
            ? `<span style="font-size: 1.25rem;">${entry.emoji}</span>`
            : `<span style="font-size: 0.74rem; color: rgba(255,255,255,0.5);">👁️</span>`
          }
        </div>
      `;
      bindAvatar(row.querySelector('.viewer-avt'), entry.userObj);
      row.onclick = () => {
        cleanupStoryViewer();
        modalRoot.innerHTML = '';
        AppState.viewedProfileUsername = entry.username;
        AppState.profileSubTab = 'posts';
        switchTab('profile');
      };
      listContainer.appendChild(row);
    });
  };

  renderAuthorStoryInsights();

  document.getElementById('openStoryInsightsBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    pauseTimer();
    renderAuthorStoryInsights();
    if (insightsSheet) insightsSheet.style.display = 'flex';
  });

  document.getElementById('closeStoryInsightsBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (insightsSheet) insightsSheet.style.display = 'none';
    resumeTimer();
  });

  // Navigation click zones
  document.getElementById('storyPrevZone')?.addEventListener('click', (e) => {
    e.stopPropagation();
    goToPrevStory();
  });
  document.getElementById('storyNextZone')?.addEventListener('click', (e) => {
    e.stopPropagation();
    goToNextStory();
  });

  // Floating Emoji Reaction Helper
  const spawnFloatingEmoji = (emojiChar) => {
    const el = document.createElement('div');
    el.className = 'story-floating-emoji';
    el.textContent = emojiChar;
    el.style.left = `${30 + Math.random() * 40}%`;
    centerCard.appendChild(el);
    setTimeout(() => el.remove(), 1500);
  };

  // Heart button click - send ❤️ reaction
  const heartBtn = document.getElementById('storyHeartBtn');
  const heartIcon = document.getElementById('storyHeartIcon');
  heartBtn?.addEventListener('click', async (e) => {
    e.stopPropagation();
    spawnFloatingEmoji('❤️');
    if (!currentStory.reactions) currentStory.reactions = {};
    currentStory.reactions[me] = { emoji: '❤️', username: me, timestamp: Date.now() };

    // Update heart icon to filled red
    if (heartIcon) {
      heartIcon.setAttribute('fill', '#e74c3c');
      heartIcon.setAttribute('stroke', '#e74c3c');
    }

    try {
      await Promise.all([
        FirebaseService.set(`Stories/${currentStory.username}/${currentStory.id}/reactions/${me}`, {
          emoji: '❤️',
          username: me,
          timestamp: Date.now()
        }),
        FirebaseService.set(`Stories/${currentStory.username}/${currentStory.id}/views/${me}`, {
          username: me,
          timestamp: Date.now()
        })
      ]);
      if (currentStory.username !== me) {
        await pushNotification(currentStory.username, {
          type: 'story_reaction',
          fromUser: me,
          message: `@${me} đã thả ❤️ vào Story của bạn! 🔥`
        });
      }
    } catch (err) {
      console.error('Failed to save story reaction:', err);
    }
  });

  // Reaction dock emoji buttons
  centerCard?.querySelectorAll('.story-dock-emoji-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const emoji = btn.dataset.emoji;
      spawnFloatingEmoji(emoji);
      if (!currentStory.reactions) currentStory.reactions = {};
      currentStory.reactions[me] = { emoji, username: me, timestamp: Date.now() };

      // Update heart icon based on reaction
      if (heartIcon) {
        if (emoji === '❤️') {
          heartIcon.setAttribute('fill', '#e74c3c');
          heartIcon.setAttribute('stroke', '#e74c3c');
        } else {
          heartIcon.setAttribute('fill', 'none');
          heartIcon.setAttribute('stroke', '#fff');
        }
      }

      try {
        await Promise.all([
          FirebaseService.set(`Stories/${currentStory.username}/${currentStory.id}/reactions/${me}`, {
            emoji,
            username: me,
            timestamp: Date.now()
          }),
          FirebaseService.set(`Stories/${currentStory.username}/${currentStory.id}/views/${me}`, {
            username: me,
            timestamp: Date.now()
          })
        ]);
        if (currentStory.username !== me) {
          await pushNotification(currentStory.username, {
            type: 'story_reaction',
            fromUser: me,
            message: `@${me} đã thả ${emoji} vào Story của bạn! 🔥`
          });
        }
        showToast(`Đã thả cảm xúc ${emoji} vào Story ✨`);
      } catch (err) {
        console.error('Failed to save story reaction:', err);
      }
    });
  });

  // Story Reply Form
  document.getElementById('storyReplyForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const replyText = replyInput.value.trim();
    if (!replyText) return;
    replyInput.value = '';
    if (replySendBtn) replySendBtn.style.display = 'none';

    try {
      const formattedContent = `💬 Phản hồi Story: "${replyText}"`;
      await sendChatMessage(currentStory.username, formattedContent, currentStory.mediaUrl);
      showToast(`Đã gửi tin nhắn phản hồi tới @${currentStory.username}! 💬`, 'success');
      resumeTimer();
    } catch (err) {
      showToast('Lỗi gửi tin nhắn phản hồi: ' + err.message, 'error');
    }
  });

  document.getElementById('closeStoryViewer').onclick = (e) => {
    e.stopPropagation();
    closeViewerWithAnim();
  };
  document.getElementById('storyViewerBackdrop').onclick = (e) => {
    if (e.target.id === 'storyViewerBackdrop') {
      closeViewerWithAnim();
    }
  };

  // Delete Story (if owned by user)
  document.getElementById('deleteStoryBtn')?.addEventListener('click', async () => {
    if (!confirm('Bạn có chắc chắn muốn xóa Story này không?')) return;
    try {
      cleanupStoryViewer();
      await FirebaseService.remove(`Stories/${currentStory.username}/${currentStory.id}`);
      modalRoot.innerHTML = '';
      showToast('Đã xóa Story của bạn ✨', 'info');
      await refreshAllSocialData();
    } catch (err) {
      showToast('Không thể xóa Story: ' + err.message, 'error');
    }
  });
}

// ============================================================================
// MODULE: FEED, COMPOSER, POSTS, OPTIMISTIC LIKES & NESTED COMMENTS
// ============================================================================
