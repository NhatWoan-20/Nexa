/**
 * Nexa — Core Reactive State, Constants & WebAudio Synthesizer Engine
 */

import { FirebaseService } from '../backend-service.js';

export const AppState = {
  currentUser: null,
  activeTab: 'feed',
  feedFilter: 'all',
  activeHashtag: null,
  viewedProfileUsername: null,
  profileSubTab: 'posts',
  sidebarCollapsed: false,
  activeChatPartner: null,
  activeChatStreamPath: null,
  composerFile: null,
  composerBgTheme: '',
  reportFile: null,
  exploreQuery: '',
  storyViewerCleanup: null,
  socialBundle: {
    usersMap: new Map(),
    posts: [],
    followRaw: {},
    followingSet: new Set(),
    blockedSet: new Set(),
    savedPostIds: new Set(),
    storiesRaw: {}
  },
  notifications: {},
  reels: [],
  currentReelIdx: 0,
  reelsMuted: true,
  flyoutFilter: 'all',
  miniChatPartner: null,
  miniChatOpen: false,
  createPostStep: 1,
  createPostFile: null,
  createPostMediaType: 'image',
  createPostRatio: 'original',
  createPostProcessedBlob: null,
  createPostProcessedDataUrl: null,
  searchTopic: 'all'
};

export const POPULAR_EMOJIS = [
  '😄', '😍', '🥳', '🔥', '✨', '💜', '🚀', '🎉',
  '💖', '👍', '🙌', '😎', '🌸', '📸', '💻', '☕',
  '🥰', '😂', '🤩', '🌈', '⚡', '🎵', '🍕', '🏆'
];

export const STORY_REACTION_EMOJIS = ['❤️', '🔥', '😍', '😂', '😮', '😢', '👏'];

export const POST_REACTIONS = [
  { emoji: '❤️', label: 'Yêu thích' },
  { emoji: '🔥', label: 'Cháy bỏng' },
  { emoji: '😍', label: 'Mê đắm' },
  { emoji: '😂', label: 'Haha' },
  { emoji: '😮', label: 'Bất ngờ' },
  { emoji: '😢', label: 'Buồn bã' },
  { emoji: '👏', label: 'Tuyệt vời' }
];

export const POST_BG_THEMES = [
  {
    id: '',
    label: 'Mặc định',
    background: '',
    previewSwatch: 'rgba(148, 163, 184, 0.2)',
    textColor: 'var(--text-primary)'
  },
  {
    id: 'youthful',
    label: 'Tím Hồng Twilight Nexa',
    background: 'linear-gradient(135deg, #523BE0 0%, #9D4EDD 25%, #C94EAC 50%, #D94E7A 75%, #FF7A66 100%)',
    previewSwatch: 'linear-gradient(135deg, #523BE0 0%, #9D4EDD 25%, #C94EAC 50%, #D94E7A 75%, #FF7A66 100%)',
    textColor: '#ffffff'
  },
  {
    id: 'sunset',
    label: 'Hoàng hôn Rực rỡ',
    background: 'linear-gradient(135deg, #F97316 0%, #EF4444 50%, #DB2777 100%)',
    previewSwatch: 'linear-gradient(135deg, #F97316 0%, #EF4444 50%, #DB2777 100%)',
    textColor: '#ffffff'
  },
  {
    id: 'ocean',
    label: 'Đại dương Xanh',
    background: 'linear-gradient(135deg, #3b82f6 0%, #2563EB 55%, #4F46E5 100%)',
    previewSwatch: 'linear-gradient(135deg, #3b82f6 0%, #2563EB 55%, #4F46E5 100%)',
    textColor: '#ffffff'
  },
  {
    id: 'emerald',
    label: 'Ngọc lục bảo',
    background: 'linear-gradient(135deg, #10B981 0%, #059669 50%, #047857 100%)',
    previewSwatch: 'linear-gradient(135deg, #10B981 0%, #059669 50%, #047857 100%)',
    textColor: '#ffffff'
  },
  {
    id: 'galaxy',
    label: 'Vũ trụ Đêm sao',
    background: 'radial-gradient(circle at 22% 22%, #523BE0 0%, #312E81 48%, #0F172A 100%)',
    previewSwatch: 'linear-gradient(135deg, #523BE0 0%, #312E81 55%, #0F172A 100%)',
    textColor: '#ffffff'
  },
  {
    id: 'rose',
    label: 'Hồng Đào Ngọt ngào',
    background: 'linear-gradient(135deg, #FB7185 0%, #E11D48 55%, #881337 100%)',
    previewSwatch: 'linear-gradient(135deg, #FB7185 0%, #E11D48 60%, #881337 100%)',
    textColor: '#ffffff'
  },
  {
    id: 'gold',
    label: 'Nắng Vàng Hổ phách',
    background: 'linear-gradient(135deg, #F59E0B 0%, #D97706 52%, #92400E 100%)',
    previewSwatch: 'linear-gradient(135deg, #F59E0B 0%, #D97706 60%, #92400E 100%)',
    textColor: '#ffffff'
  },
  {
    id: 'cyber',
    label: 'Neon Cyberpunk',
    background: 'linear-gradient(135deg, #06B6D4 0%, #3B82F6 45%, #9333EA 100%)',
    previewSwatch: 'linear-gradient(135deg, #06B6D4 0%, #3B82F6 45%, #9333EA 100%)',
    textColor: '#ffffff'
  },
  {
    id: 'aurora',
    label: 'Cực quang Huyền ảo',
    background: 'linear-gradient(135deg, #14B8A6 0%, #6366F1 50%, #D946EF 100%)',
    previewSwatch: 'linear-gradient(135deg, #14B8A6 0%, #6366F1 50%, #D946EF 100%)',
    textColor: '#ffffff'
  },
  {
    id: 'crimson',
    label: 'Đỏ Nhung Sang trọng',
    background: 'linear-gradient(135deg, #E11D48 0%, #9F1239 50%, #4C0519 100%)',
    previewSwatch: 'linear-gradient(135deg, #E11D48 0%, #9F1239 50%, #4C0519 100%)',
    textColor: '#ffffff'
  }
];

export function getPostBgTheme(themeId) {
  if (!themeId) return null;
  return POST_BG_THEMES.find(t => t.id === themeId) || null;
}

export function getPostTopReactionEmojis(post) {
  const emojis = [];
  if (post.likes && Array.isArray(post.likes)) {
    for (const lk of post.likes) {
      if (lk.emoji && !emojis.includes(lk.emoji)) {
        emojis.push(lk.emoji);
      }
    }
  }
  if (post.myReaction && !emojis.includes(post.myReaction)) {
    emojis.unshift(post.myReaction);
  }
  return emojis.slice(0, 3);
}

export function renderDetailLikesSummary(post) {
  if (!post.likeCount || post.likeCount <= 0) {
    return '<span style="color:var(--text-muted);font-size:0.86rem;font-weight:600;">Hãy là người đầu tiên thích</span>';
  }
  const topEmojis = getPostTopReactionEmojis(post);
  return `
    <span style="font-weight:700;">Có ${post.likeCount.toLocaleString('vi-VN')} lượt thích</span>
    ${topEmojis.length > 0 ? `<span class="likes-emojis-cluster" style="margin-left:0.4rem;font-size:0.95rem;letter-spacing:-2px;">${topEmojis.join('')}</span>` : ''}
  `;
}

export const STORY_PRESET_TRACKS = [
  { id: 'none', name: '🔇 Không ghép nhạc', tempo: 0, notes: [] },
  { id: 'chill_lofi', name: '🎧 Chill Lofi Sunset', tempo: 420, notes: [261.63, 329.63, 392.00, 493.88, 392.00, 329.63] },
  { id: 'youth_pop', name: '✨ Youthful Gradient Pop', tempo: 260, notes: [329.63, 392.00, 440.00, 523.25, 440.00, 523.25, 587.33, 523.25] },
  { id: 'cyber_beat', name: '🚀 Future Synthwave', tempo: 220, notes: [220.00, 261.63, 329.63, 440.00, 329.63, 261.63, 349.23, 392.00] },
  { id: 'acoustic_joy', name: '🌸 Acoustic Morning', tempo: 340, notes: [293.66, 369.99, 440.00, 587.33, 440.00, 369.99] },
  { id: 'custom', name: '📂 Tải tệp nhạc từ máy (MP3/WAV)...', tempo: 0, notes: [] }
];

// ============================================================================
// WEB AUDIO SYNTHESIZER & CUSTOM AUDIO PLAYER FOR STORIES
// ============================================================================

export const StoryAudioEngine = {
  ctx: null,
  timer: null,
  audioEl: null,
  isMuted: false,
  volume: 0.8,
  masterGain: null,

  getPresetTitle(trackId) {
    const found = STORY_PRESET_TRACKS.find(t => t.id === trackId);
    return found ? found.name.replace(/^[^\s]+\s/, '') : trackId;
  },

  setVolume(vol) {
    if (vol !== undefined) {
      this.volume = Math.max(0, Math.min(1, Number(vol) || 0));
    }
    const effectiveVol = this.isMuted ? 0 : this.volume;
    if (this.audioEl) {
      this.audioEl.volume = effectiveVol;
    }
    if (this.masterGain && this.ctx) {
      try {
        this.masterGain.gain.setValueAtTime(effectiveVol, this.ctx.currentTime);
      } catch {}
    }
  },

  toggleMute() {
    this.isMuted = !this.isMuted;
    if (!this.isMuted && this.volume === 0) {
      this.volume = 0.8;
    }
    this.setVolume();
    return this.isMuted;
  },

  pause() {
    if (this.audioEl && !this.audioEl.paused) {
      this.audioEl.pause();
    }
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
  },

  resume() {
    if (this.audioEl && this.audioEl.paused) {
      this.audioEl.play().catch(() => {});
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  },

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.audioEl) {
      try {
        this.audioEl.pause();
        this.audioEl.src = '';
      } catch {}
      this.audioEl = null;
    }
    if (this.ctx) {
      try {
        this.ctx.close();
      } catch {}
      this.ctx = null;
      this.masterGain = null;
    }
  },

  async playCustomUrl(audioUrl) {
    return this.start({ audioUrl });
  },

  playPreset(trackId) {
    return this.start({ audioTrack: trackId });
  },

  async start(story) {
    this.stop();
    if (!story) return;

    // 1. Custom uploaded audio file (stored in MySQL Media Storage / Data URI / Blob URL)
    if (story.audioUrl) {
      try {
        const resolvedAudio = story.audioUrl.startsWith('blob:')
          ? story.audioUrl
          : await FirebaseService.resolveMediaUrl(story.audioUrl);
        if (resolvedAudio) {
          const audio = new Audio(resolvedAudio);
          audio.loop = true;
          audio.volume = this.isMuted ? 0 : this.volume;
          this.audioEl = audio;
          await audio.play().catch(() => {});
          return;
        }
      } catch (e) {
        console.warn('Story custom audio play warning:', e);
      }
    }

    // 2. Built-in synthesized background music track via Web Audio API
    const track = STORY_PRESET_TRACKS.find(t => t.id === story.audioTrack);
    if (!track || !track.notes || track.notes.length === 0) return;

    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(this.isMuted ? 0 : this.volume, ctx.currentTime);
      masterGain.connect(ctx.destination);
      this.masterGain = masterGain;

      let step = 0;

      const playNote = () => {
        if (!this.ctx || this.isMuted || !this.masterGain) return;
        try {
          if (ctx.state === 'suspended') ctx.resume().catch(() => {});
          const freq = track.notes[step % track.notes.length];
          step++;

          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = story.audioTrack === 'cyber_beat' ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(freq, ctx.currentTime);

          gain.gain.setValueAtTime(0.001, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.085, ctx.currentTime + 0.05);
          gain.gain.exponentialRampToValueAtTime(0.0008, ctx.currentTime + (track.tempo / 1000) * 0.92);

          osc.connect(gain);
          gain.connect(this.masterGain);
          osc.start();
          osc.stop(ctx.currentTime + (track.tempo / 1000));
        } catch {}
      };

      playNote();
      this.timer = setInterval(playNote, track.tempo);
    } catch (e) {
      console.warn('WebAudio synth warning:', e);
    }
  }
};

// ============================================================================
// UI HELPERS
// ============================================================================
