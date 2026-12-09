/**
 * Nexa — Multi-Step Post & Carousel Media Composer Modal
 */

import { FirebaseService } from '../backend-service.js';
import { AppState, POPULAR_EMOJIS } from '../core/state.js';
import { refreshIcons, showToast, escapeHtml, bindAvatar, formatNow } from '../core/dom-utils.js';
import { refreshAllSocialData, switchTab } from './navigation.js';
import { applyComposerBgTheme } from './feed.js';

export let createPostState = {
  mediaItems: [], // array of { file, dataUrl, isVideo }
  currentIndex: 0,
  aspectRatio: 'original',
  caption: '',
  location: '',
  audioTrack: '',
  hideLikes: false,
  disableComments: false
};

export function setCreateStep1Mode(mode = 'composer') {
  const composerCard = document.getElementById('homeComposerCard');
  const dropZone = document.getElementById('createDropZone');
  const composerTabBtn = document.getElementById('createModeComposerTabBtn');
  const dropzoneTabBtn = document.getElementById('createModeDropzoneTabBtn');

  const isComposer = mode !== 'dropzone';
  if (composerCard) composerCard.style.display = isComposer ? 'block' : 'none';
  if (dropZone) dropZone.style.display = isComposer ? 'none' : 'flex';

  if (composerTabBtn) {
    composerTabBtn.className = isComposer ? 'btn-gradient' : 'btn-secondary';
    composerTabBtn.style.border = isComposer ? '' : 'none';
  }
  if (dropzoneTabBtn) {
    dropzoneTabBtn.className = !isComposer ? 'btn-gradient' : 'btn-secondary';
    dropzoneTabBtn.style.border = !isComposer ? '' : 'none';
  }

  if (isComposer) {
    setTimeout(() => document.getElementById('composerText')?.focus(), 80);
  }
  refreshIcons();
}

export function initCreatePostModalListeners() {
  const overlay = document.getElementById('createPostModalOverlay');
  const closeBtn = document.getElementById('closeCreateModalBtn');
  const dropZone = document.getElementById('createDropZone');
  const fileInput = document.getElementById('createFileInput');
  const addMoreInput = document.getElementById('createAddMoreInput');

  const backToStep1Btn = document.getElementById('createBackToStep1Btn');
  const goToStep3Btn = document.getElementById('createGoToStep3Btn');
  const backToStep2Btn = document.getElementById('createBackToStep2Btn');
  const finalShareBtn = document.getElementById('createFinalShareBtn');

  const prevBtn = document.getElementById('createPrevMediaBtn');
  const nextBtn = document.getElementById('createNextMediaBtn');
  const step3Prev = document.getElementById('createStep3PrevBtn');
  const step3Next = document.getElementById('createStep3NextBtn');

  const captionInput = document.getElementById('createCaptionInput');
  const captionCount = document.getElementById('createCaptionCount');
  const emojiBtn = document.getElementById('createCaptionEmojiBtn');

  closeBtn?.addEventListener('click', closeCreatePostModal);
  overlay?.addEventListener('click', (e) => {
    if (e.target === overlay) closeCreatePostModal();
  });

  document.getElementById('createModeComposerTabBtn')?.addEventListener('click', () => {
    setCreateStep1Mode('composer');
  });

  document.getElementById('createModeDropzoneTabBtn')?.addEventListener('click', () => {
    setCreateStep1Mode('dropzone');
  });

  document.getElementById('composerOpenAlbumBtn')?.addEventListener('click', () => {
    setCreateStep1Mode('dropzone');
  });

  document.getElementById('createSwitchToTextBgBtn')?.addEventListener('click', () => {
    setCreateStep1Mode('composer');
    applyComposerBgTheme(AppState.composerBgTheme || 'youthful');
  });

  // Dropzone drag & drop (supports multiple files)
  dropZone?.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('dragover');
  });

  dropZone?.addEventListener('dragleave', () => {
    dropZone.classList.remove('dragover');
  });

  dropZone?.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      handleCreatePostFiles(files, false);
    }
  });

  fileInput?.addEventListener('change', (e) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      handleCreatePostFiles(files, false);
    }
    e.target.value = '';
  });

  // Add more files from thumbnail tray
  addMoreInput?.addEventListener('change', (e) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      handleCreatePostFiles(files, true);
    }
    e.target.value = '';
  });

  // Carousel navigation in Step 2
  prevBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (createPostState.currentIndex > 0) {
      createPostState.currentIndex--;
      updateCreatePostPreview();
    }
  });

  nextBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (createPostState.currentIndex < createPostState.mediaItems.length - 1) {
      createPostState.currentIndex++;
      updateCreatePostPreview();
    }
  });

  // Carousel navigation in Step 3
  step3Prev?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (createPostState.currentIndex > 0) {
      createPostState.currentIndex--;
      updateCreatePostPreview();
    }
  });

  step3Next?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (createPostState.currentIndex < createPostState.mediaItems.length - 1) {
      createPostState.currentIndex++;
      updateCreatePostPreview();
    }
  });

  // Aspect ratio switchers in Step 2
  document.querySelectorAll('.ratio-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.ratio-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      createPostState.aspectRatio = btn.dataset.ratio || 'original';
      applyCreatePostRatio(createPostState.aspectRatio);
    });
  });

  // Navigation steps
  backToStep1Btn?.addEventListener('click', () => {
    setCreatePostStep(1);
  });

  goToStep3Btn?.addEventListener('click', () => {
    setCreatePostStep(3);
  });

  backToStep2Btn?.addEventListener('click', () => {
    setCreatePostStep(2);
  });

  // Caption input counter & emoji
  captionInput?.addEventListener('input', () => {
    const len = captionInput.value.length;
    if (captionCount) captionCount.textContent = `${len.toLocaleString()} / 2,200`;
  });

  emojiBtn?.addEventListener('click', () => {
    if (captionInput) {
      const em = POPULAR_EMOJIS[Math.floor(Math.random() * POPULAR_EMOJIS.length)];
      captionInput.value += em;
      captionInput.dispatchEvent(new Event('input'));
      captionInput.focus();
    }
  });

  // Final Publish
  finalShareBtn?.addEventListener('click', handleCreatePostPublish);
}

export function openCreatePostModal(mode = 'composer') {
  const overlay = document.getElementById('createPostModalOverlay');
  if (!overlay) return;

  createPostState = {
    mediaItems: [],
    currentIndex: 0,
    aspectRatio: 'original',
    caption: '',
    location: '',
    audioTrack: '',
    hideLikes: false,
    disableComments: false
  };

  const captionInput = document.getElementById('createCaptionInput');
  const locInput = document.getElementById('createLocationInput');
  const audioSel = document.getElementById('createAudioSelect');
  const hideLikes = document.getElementById('createHideLikesToggle');
  const disableCmts = document.getElementById('createDisableCommentsToggle');

  if (captionInput) captionInput.value = '';
  if (locInput) locInput.value = '';
  if (audioSel) audioSel.value = '';
  if (hideLikes) hideLikes.checked = false;
  if (disableCmts) disableCmts.checked = false;

  // Bind author info in Step 1 & Step 3
  if (AppState.currentUser) {
    bindAvatar(document.getElementById('composerUserAvatar'), AppState.currentUser);
    bindAvatar(document.getElementById('createAuthorAvatar'), AppState.currentUser);
    const nameEl = document.getElementById('createAuthorName');
    const handleEl = document.getElementById('createAuthorHandle');
    if (nameEl) nameEl.textContent = AppState.currentUser.name || AppState.currentUser.username;
    if (handleEl) handleEl.textContent = `@${AppState.currentUser.username}`;
  }

  setCreatePostStep(1);
  setCreateStep1Mode(mode);
  overlay.style.display = 'flex';
  refreshIcons();
}

export function closeCreatePostModal() {
  const overlay = document.getElementById('createPostModalOverlay');
  if (overlay) overlay.style.display = 'none';

  const v1 = document.getElementById('createVideoPreview');
  const v2 = document.getElementById('createFinalVideoPreview');
  if (v1) { v1.pause(); v1.src = ''; }
  if (v2) { v2.pause(); v2.src = ''; }
}

export function setCreatePostStep(step) {
  const s1 = document.getElementById('createStep1');
  const s2 = document.getElementById('createStep2');
  const s3 = document.getElementById('createStep3');

  if (s1) s1.style.display = step === 1 ? 'block' : 'none';
  if (s2) s2.style.display = step === 2 ? 'flex' : 'none';
  if (s3) s3.style.display = step === 3 ? 'flex' : 'none';

  if (step === 2 || step === 3) {
    updateCreatePostPreview();
  }

  refreshIcons();
}

export async function handleCreatePostFiles(filesList, append = false) {
  if (!filesList || filesList.length === 0) return;

  const filesArray = Array.from(filesList);

  const readPromises = filesArray.map(file => {
    return new Promise((resolve) => {
      const isVideo = file.type.startsWith('video/');
      const reader = new FileReader();
      reader.onload = (e) => {
        resolve({
          file,
          dataUrl: e.target.result,
          isVideo
        });
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
  });

  const results = await Promise.all(readPromises);
  const validItems = results.filter(Boolean);

  if (validItems.length === 0) return;

  if (append) {
    createPostState.mediaItems.push(...validItems);
    createPostState.currentIndex = createPostState.mediaItems.length - 1;
  } else {
    createPostState.mediaItems = validItems;
    createPostState.currentIndex = 0;
  }

  setCreatePostStep(2);
}

export function updateCreatePostPreview() {
  const total = createPostState.mediaItems.length;
  if (total === 0) return;

  if (createPostState.currentIndex >= total) createPostState.currentIndex = total - 1;
  if (createPostState.currentIndex < 0) createPostState.currentIndex = 0;

  const currentItem = createPostState.mediaItems[createPostState.currentIndex];

  // 1. Step 2 Viewport Media
  const imgPrev = document.getElementById('createImgPreview');
  const vidPrev = document.getElementById('createVideoPreview');
  const prevBtn = document.getElementById('createPrevMediaBtn');
  const nextBtn = document.getElementById('createNextMediaBtn');
  const counter = document.getElementById('createMediaCounter');
  const thumbsTray = document.getElementById('createThumbsTray');

  if (currentItem.isVideo) {
    if (imgPrev) imgPrev.style.display = 'none';
    if (vidPrev) {
      vidPrev.src = currentItem.dataUrl;
      vidPrev.style.display = 'block';
    }
  } else {
    if (vidPrev) {
      vidPrev.pause();
      vidPrev.style.display = 'none';
    }
    if (imgPrev) {
      imgPrev.src = currentItem.dataUrl;
      imgPrev.style.display = 'block';
    }
  }

  // Step 2 Carousel Navigation
  if (prevBtn) prevBtn.style.display = createPostState.currentIndex > 0 ? 'flex' : 'none';
  if (nextBtn) nextBtn.style.display = createPostState.currentIndex < total - 1 ? 'flex' : 'none';
  if (counter) {
    counter.style.display = total > 1 ? 'block' : 'none';
    counter.textContent = `${createPostState.currentIndex + 1} / ${total}`;
  }

  // Render Thumbnail Strip Tray
  if (thumbsTray) {
    thumbsTray.style.display = 'flex';
    thumbsTray.innerHTML = '';

    createPostState.mediaItems.forEach((item, idx) => {
      const thumb = document.createElement('div');
      thumb.className = `create-thumb-item ${idx === createPostState.currentIndex ? 'active' : ''}`;
      thumb.innerHTML = `
        ${item.isVideo ? `
          <video src="${escapeHtml(item.dataUrl)}" muted style="width: 100%; height: 100%; object-fit: cover; pointer-events: none;"></video>
          <div style="position: absolute; bottom: 2px; right: 2px; background: rgba(0,0,0,0.7); border-radius: 3px; padding: 1px 3px; font-size: 8px; color: #fff;">▶</div>
        ` : `
          <img src="${escapeHtml(item.dataUrl)}" alt="Thumb ${idx + 1}" style="pointer-events: none;" />
        `}
        <button type="button" class="create-thumb-remove" data-idx="${idx}" title="Xóa ảnh">✕</button>
      `;

      thumb.addEventListener('click', (e) => {
        if (e.target.closest('.create-thumb-remove')) return;
        createPostState.currentIndex = idx;
        updateCreatePostPreview();
      });

      const removeBtn = thumb.querySelector('.create-thumb-remove');
      removeBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        createPostState.mediaItems.splice(idx, 1);
        if (createPostState.mediaItems.length === 0) {
          setCreatePostStep(1);
        } else {
          if (createPostState.currentIndex >= createPostState.mediaItems.length) {
            createPostState.currentIndex = createPostState.mediaItems.length - 1;
          }
          updateCreatePostPreview();
        }
      });

      thumbsTray.appendChild(thumb);
    });

    // Add "+ Thêm ảnh" Button
    const addMoreBtn = document.createElement('button');
    addMoreBtn.type = 'button';
    addMoreBtn.className = 'create-thumb-add-btn';
    addMoreBtn.title = 'Thêm ảnh hoặc video';
    addMoreBtn.innerHTML = `
      <i data-lucide="plus" style="width: 16px; height: 16px;"></i>
      <span>Thêm</span>
    `;
    addMoreBtn.addEventListener('click', () => {
      document.getElementById('createAddMoreInput')?.click();
    });
    thumbsTray.appendChild(addMoreBtn);
  }

  // 2. Step 3 Viewport Media
  const finalImgPrev = document.getElementById('createFinalImgPreview');
  const finalVidPrev = document.getElementById('createFinalVideoPreview');
  const step3Prev = document.getElementById('createStep3PrevBtn');
  const step3Next = document.getElementById('createStep3NextBtn');
  const step3Counter = document.getElementById('createStep3Counter');

  if (currentItem.isVideo) {
    if (finalImgPrev) finalImgPrev.style.display = 'none';
    if (finalVidPrev) {
      finalVidPrev.src = currentItem.dataUrl;
      finalVidPrev.style.display = 'block';
    }
  } else {
    if (finalVidPrev) {
      finalVidPrev.pause();
      finalVidPrev.style.display = 'none';
    }
    if (finalImgPrev) {
      finalImgPrev.src = currentItem.dataUrl;
      finalImgPrev.style.display = 'block';
    }
  }

  if (step3Prev) step3Prev.style.display = createPostState.currentIndex > 0 ? 'flex' : 'none';
  if (step3Next) step3Next.style.display = createPostState.currentIndex < total - 1 ? 'flex' : 'none';
  if (step3Counter) {
    step3Counter.style.display = total > 1 ? 'block' : 'none';
    step3Counter.textContent = `${createPostState.currentIndex + 1} / ${total}`;
  }

  refreshIcons();
}

export function applyCreatePostRatio(ratio) {
  const viewport = document.getElementById('createMediaViewport');
  if (!viewport) return;

  if (ratio === '1:1') {
    viewport.style.aspectRatio = '1 / 1';
  } else if (ratio === '4:5') {
    viewport.style.aspectRatio = '4 / 5';
  } else if (ratio === '16:9') {
    viewport.style.aspectRatio = '16 / 9';
  } else {
    viewport.style.aspectRatio = 'auto';
  }
}

export async function handleCreatePostPublish() {
  if (!createPostState.mediaItems || createPostState.mediaItems.length === 0) {
    showToast('Vui lòng chọn ảnh hoặc video!', 'error');
    return;
  }

  const shareBtn = document.getElementById('createFinalShareBtn');
  if (shareBtn) {
    shareBtn.disabled = true;
    shareBtn.textContent = 'Đang đăng...';
  }

  const me = AppState.currentUser.username;
  const postId = `post_${Date.now()}`;
  const caption = document.getElementById('createCaptionInput')?.value.trim() || '';
  const location = document.getElementById('createLocationInput')?.value.trim() || '';
  const audioTrack = document.getElementById('createAudioSelect')?.value || '';
  const hideLikes = !!document.getElementById('createHideLikesToggle')?.checked;
  const disableComments = !!document.getElementById('createDisableCommentsToggle')?.checked;

  try {
    showToast('Đang tối ưu tải lên sắc nét HD/4K...', 'info');

    let imageUrl = '';
    let images = [];
    let videoUrl = '';

    const firstItem = createPostState.mediaItems[0];
    const isVideoPost = firstItem.isVideo;

    if (isVideoPost) {
      // Upload HD Video to MySQL Media Storage
      videoUrl = await FirebaseService.uploadMedia(firstItem.file, 'videos', postId);
    } else {
      // Multi-image upload: compress and upload each image
      for (let i = 0; i < createPostState.mediaItems.length; i++) {
        const item = createPostState.mediaItems[i];
        if (item.file) {
          const uploaded = await FirebaseService.uploadMedia(item.file, 'posts', `${postId}_${i}`);
          images.push(uploaded);
        } else if (item.dataUrl) {
          images.push(item.dataUrl);
        }
      }
      imageUrl = images[0] || '';
    }

    const postRecord = {
      id: postId,
      user: me,
      caption,
      location,
      audioTrack,
      hideLikes,
      disableComments,
      created_at: formatNow(),
      imageUrl,
      images,
      videoUrl,
      likeCount: 0,
      shareCount: 0,
      totalCommentCount: 0
    };

    // Save to MySQL 8.0 + Redis
    await FirebaseService.set(`posts/${postId}`, postRecord);

    // Hydrate into current session
    const authorObj = AppState.currentUser;
    const hydratedPost = {
      ...postRecord,
      author: authorObj,
      comments: [],
      reactions: [],
      myReaction: null,
      isLiked: false,
      isSaved: false
    };
    if (AppState.socialBundle && AppState.socialBundle.posts) {
      AppState.socialBundle.posts.unshift(hydratedPost);
    }

    showToast('Đã chia sẻ bài viết thành công! ✨', 'success');
    closeCreatePostModal();
    await refreshAllSocialData();
    switchTab('feed');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (err) {
    console.error('Failed to publish post:', err);
    showToast('Lỗi khi chia sẻ bài viết: ' + err.message, 'error');
  } finally {
    if (shareBtn) {
      shareBtn.disabled = false;
      shareBtn.textContent = 'Chia sẻ';
    }
  }
}
