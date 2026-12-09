/**
 * Nexa — Messenger (Tin nhắn & Cuộc gọi), Mini-Chat Dock & Notifications Flyout Module
 *
 * Conversation lists only show people who have previously exchanged messages or calls.
 * Messenger-style features: voice/video calls with call history cards, per-message
 * reactions, quoted replies, message recall (unsend), emoji & sticker picker,
 * voice notes, quick reactions, conversation themes and a new-message picker.
 */

import { FirebaseService } from '../backend-service.js';
import { AppState, POPULAR_EMOJIS } from '../core/state.js';
import { refreshIcons, showToast, escapeHtml, bindAvatar, bindMediaImage, formatNow, relativeTime } from '../core/dom-utils.js';
import { switchTab } from './navigation.js';
import { openPostDetailModal } from './feed.js';
import { openImageLightbox } from './post-interactions.js';
import { toggleFollowUser } from './explore-search.js';

/* -------------------------------------------------------------------------- */
/* Messenger state                                                            */
/* -------------------------------------------------------------------------- */

let chatFilter = 'all'; // 'all' | 'unread'
let replyTarget = null; // { msgId, sender, snippet }
let editingTarget = null; // { msgId, partner, oldContent }
let forwardTargetMsg = null; // message object being forwarded
let chatSearchQuery = '';
let emojiPopoverOpen = false;
let dismissedHoverMsgId = null;

let voiceRecTimerId = null;
let voiceRecStartedAt = 0;

let callState = null; // { partner, type: 'voice'|'video', startedAt, connected, timerId, localStream, muted, cameraOff }
let demoSeedPromise = null;

const CHAT_THEMES = {
  nexa: { mine: 'linear-gradient(135deg, #523BE0 0%, #9D4EDD 25%, #C94EAC 50%, #D94E7A 75%, #FF7A66 100%)', theirs: 'rgba(255,255,255,0.09)' },
  messenger: { mine: 'linear-gradient(135deg, #0084ff, #00c6ff)', theirs: 'rgba(255,255,255,0.09)' },
  sunset: { mine: 'linear-gradient(135deg, #f97316, #ef4444 60%, #C94EAC)', theirs: 'rgba(255,255,255,0.09)' },
  emerald: { mine: 'linear-gradient(135deg, #10b981, #34d399)', theirs: 'rgba(255,255,255,0.09)' },
  midnight: { mine: 'linear-gradient(135deg, #4338ca, #7e22ce)', theirs: 'rgba(255,255,255,0.09)' }
};

const QUICK_STICKERS = ['👋', '❤️', '😂', '🔥', '🎉', '😍', '😎', '🙏', '💯', '✨', '🥳', '🤗'];
const REACTION_CHOICES = ['❤️', '😆', '😮', '😢', '😠', '👍', '🔥', '🎉'];

const DEMO_PARTNERS = ['minhanh_design', 'tuankiet_dev', 'linhchi_photo', 'inlil'];

function chatPrefs() {
  const me = AppState.currentUser?.username || 'guest';
  try {
    return JSON.parse(localStorage.getItem(`nexa_chat_prefs_${me}`) || '{}');
  } catch (_) {
    return {};
  }
}

function saveChatPrefs(patch) {
  const me = AppState.currentUser?.username;
  if (!me) return;
  const next = { ...chatPrefs(), ...patch };
  localStorage.setItem(`nexa_chat_prefs_${me}`, JSON.stringify(next));
}

function partnerPrefs(partner) {
  const all = chatPrefs();
  return all[partner] || {};
}

function setPartnerPref(partner, patch) {
  const all = chatPrefs();
  all[partner] = { ...(all[partner] || {}), ...patch };
  const me = AppState.currentUser?.username;
  if (me) localStorage.setItem(`nexa_chat_prefs_${me}`, JSON.stringify(all));
}

/* -------------------------------------------------------------------------- */
/* Conversation model: only people who have messaged or called                */
/* -------------------------------------------------------------------------- */

function partnerThreads() {
  const raw = AppState.userMessages || {};
  const threads = [];
  for (const [partner, node] of Object.entries(raw)) {
    if (!partner || !node || typeof node !== 'object') continue;
    const messages = Object.entries(node)
      .filter(([, m]) => m && typeof m === 'object')
      .map(([id, m]) => ({ id, ...m }));
    if (messages.length === 0) continue;
    messages.sort((a, b) => FirebaseService.parseDateMs(a.Timestamp) - FirebaseService.parseDateMs(b.Timestamp));
    threads.push({ partner, messages, last: messages[messages.length - 1] });
  }
  threads.sort((a, b) => FirebaseService.parseDateMs(b.last.Timestamp) - FirebaseService.parseDateMs(a.last.Timestamp));
  return threads;
}

function unreadCountFor(partner) {
  const me = AppState.currentUser?.username;
  if (!me) return 0;
  return Object.values(AppState.notifications || {})
    .filter(n => n && n.type === 'message' && n.fromUser === partner && !n.read).length;
}

function totalUnreadMessages() {
  const me = AppState.currentUser?.username;
  if (!me) return 0;
  return Object.values(AppState.notifications || {})
    .filter(n => n && n.type === 'message' && !n.read).length;
}

/** Human-readable preview of the latest message/call for the conversation row. */
function previewOf(msg, me) {
  if (!msg) return '';
  if (msg.unsent) return 'Tin nhắn đã được thu hồi';
  const mine = msg.Sender === me;
  const prefix = mine ? 'Bạn: ' : '';
  if (msg.kind === 'call') {
    const label = msg.callType === 'video' ? '📹 Cuộc gọi video' : '📞 Cuộc gọi thoại';
    const dur = msg.callDuration ? ` · ${formatCallDuration(msg.callDuration)}` : '';
    return `${label}${dur}`;
  }
  if (msg.kind === 'voice') return `${prefix}🎤 Tin nhắn thoại`;
  if (msg.kind === 'sticker') return `${prefix}Đã gửi một nhãn dán`;
  if (msg.MediaUrl) return `${prefix}📷 Đã gửi một ảnh`;
  return `${prefix}${msg.Content || ''}`;
}

function formatCallDuration(totalSec) {
  const s = Math.max(0, Math.round(totalSec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m > 0 ? `${m} phút ${r} giây` : `${r} giây`;
}

function formatClock(dateStr) {
  const ms = FirebaseService.parseDateMs(dateStr);
  if (!ms) return '';
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function dayLabel(dateStr) {
  const ms = FirebaseService.parseDateMs(dateStr);
  if (!ms) return '';
  const d = new Date(ms);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  if (sameDay) return 'Hôm nay';
  const yesterday = new Date(today.getTime() - 86400000);
  if (d.toDateString() === yesterday.toDateString()) return 'Hôm qua';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

/* -------------------------------------------------------------------------- */
/* Demo history seeding — only when the account has zero conversations        */
/* -------------------------------------------------------------------------- */

/**
 * Seeds a few realistic message & call threads for a brand-new account so the
 * conversation list immediately showcases people who have messaged or called,
 * instead of every user in the community. Runs at most once per account.
 */
export async function ensureInitialMessengerHistory(me) {
  if (!me || demoSeedPromise) return demoSeedPromise;
  if (Object.keys(AppState.userMessages || {}).length > 0) return null;
  const seedFlagKey = `nexa_chat_seeded_v2_${me}`;
  if (localStorage.getItem(seedFlagKey) === '1') return null;

  const usersMap = AppState.socialBundle?.usersMap;
  if (!usersMap) return null;
  const partners = DEMO_PARTNERS.filter(p => p !== me && usersMap.has(p)).slice(0, 4);
  if (partners.length === 0) return null;

  demoSeedPromise = (async () => {
    const now = Date.now();
    const myName = AppState.currentUser?.name || me;
    const scripts = {
      [partners[0]]: [
        { from: partners[0], ago: 3 * 3600, text: `Chào ${myName}! Mình thấy bài viết của bạn hay quá 😍` },
        { from: me, ago: 2.5 * 3600, text: 'Cảm ơn bạn nhiều nha! Cuối tuần rảnh đi cà phê không?' },
        { from: partners[0], ago: 40 * 60, text: 'Ok luôn, nhắn lại mình nhé ☕' }
      ],
      [partners[1]]: [
        { from: me, ago: 26 * 3600, text: 'Bạn ơi cho mình xin file thiết kế với 🙏' },
        { from: partners[1], ago: 25 * 3600, text: 'Mình gửi rồi đó, kiểm tra tin nhắn giúp mình nha!' },
        { from: partners[1], ago: 5 * 3600, kind: 'call', callType: 'voice', callDuration: 186, text: '📞 Cuộc gọi thoại' }
      ],
      [partners[2]]: [
        { from: partners[2], ago: 8 * 3600, kind: 'call', callType: 'video', callDuration: 742, text: '📹 Cuộc gọi video' },
        { from: partners[2], ago: 7.5 * 3600, text: 'Cuộc gọi nãy vui quá, hẹn livestream chung tuần sau nhé 🔥' }
      ],
      [partners[3]]: [
        { from: me, ago: 50 * 3600, text: 'Reel mới của bạn lên xu hướng rồi kìa 🎉' },
        { from: partners[3], ago: 49 * 3600, text: 'Haha cảm ơn bạn đã ủng hộ! Nhớ thả cảm xúc giúp mình nha ❤️' }
      ]
    };

    const writes = [];
    for (const partner of partners) {
      const lines = (scripts[partner] || []).filter(Boolean);
      lines.forEach((line, idx) => {
        const sender = line.from;
        const receiver = sender === me ? partner : me;
        const payload = {
          Sender: sender,
          Receiver: receiver,
          Content: line.text,
          MediaUrl: '',
          Timestamp: formatNow(new Date(now - line.ago * 1000 - idx)),
          ...(line.kind ? { kind: line.kind } : {}),
          ...(line.callType ? { callType: line.callType, callDuration: line.callDuration } : {})
        };
        const msgId = `seed_${partner}_${idx}`;
        writes.push(writeMessageBothSides(sender, receiver, msgId, payload));
      });
    }
    await Promise.all(writes);

    // Reflect the seeded threads locally so the list renders before the next poll.
    const fresh = await FirebaseService.get(`Messages/${me}`, { useCache: false }).catch(() => null);
    if (fresh && typeof fresh === 'object' && Object.keys(fresh).length > 0) {
      AppState.userMessages = fresh;
      localStorage.setItem(seedFlagKey, '1');
    }
  })().catch(err => {
    console.error('Failed to seed messenger history:', err);
  }).finally(() => { demoSeedPromise = null; });

  return demoSeedPromise;
}

/* -------------------------------------------------------------------------- */
/* Message persistence (deterministic id so both mailboxes stay in sync)     */
/* -------------------------------------------------------------------------- */

async function writeMessageBothSides(sender, receiver, msgId, payload) {
  await Promise.all([
    FirebaseService.set(`Messages/${sender}/${receiver}/${msgId}`, payload),
    FirebaseService.set(`Messages/${receiver}/${sender}/${msgId}`, payload)
  ]);
  // Keep the local mailbox in sync so conversation rows update instantly.
  const me = AppState.currentUser?.username;
  if (me && (sender === me || receiver === me)) {
    const partner = sender === me ? receiver : sender;
    AppState.userMessages = AppState.userMessages || {};
    AppState.userMessages[partner] = AppState.userMessages[partner] || {};
    AppState.userMessages[partner][msgId] = payload;
  }
}

async function patchMessageBothSides(partner, msgId, patch) {
  const me = AppState.currentUser?.username;
  if (!me || !partner || !msgId) return;
  await Promise.all([
    FirebaseService.update(`Messages/${me}/${partner}/${msgId}`, patch).catch(() => {}),
    FirebaseService.update(`Messages/${partner}/${me}/${msgId}`, patch).catch(() => {})
  ]);
}

function newMsgId() {
  return `msg_${Date.now()}_${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export async function sendChatMessage(receiver, content, mediaUrl = '', extra = {}) {
  if (!AppState.currentUser || !receiver) return;
  const sender = AppState.currentUser.username;
  const msgId = newMsgId();
  const payload = {
    Sender: sender,
    Receiver: receiver,
    Content: content,
    MediaUrl: mediaUrl || '',
    Timestamp: formatNow(),
    ...extra
  };
  if (replyTarget && replyTarget.msgId && !extra.kind) {
    payload.replyTo = { msgId: replyTarget.msgId, sender: replyTarget.sender, snippet: replyTarget.snippet };
  }

  // Optimistic local update for immediate Messenger & Mini-Chat responsiveness
  AppState.userMessages = AppState.userMessages || {};
  AppState.userMessages[receiver] = AppState.userMessages[receiver] || {};
  AppState.userMessages[receiver][msgId] = payload;
  if (payload.replyTo) clearReplyTarget();

  if (AppState.activeChatPartner === receiver) {
    renderChatMessagesStream(AppState.userMessages[receiver], receiver, { forceBottom: true });
  }
  if (miniChatPartner === receiver) {
    renderMiniChatStream(AppState.userMessages[receiver], receiver, { forceBottom: true });
  }
  renderChatConversationsList();
  renderMiniChatConversations();

  try {
    await writeMessageBothSides(sender, receiver, msgId, payload);
  } catch (err) {
    console.error('sendChatMessage write error:', err);
    showToast('Không thể gửi tin nhắn lên máy chủ. Vui lòng thử lại.', 'error');
    return;
  }

  if (AppState.activeChatPartner === receiver) {
    const freshMessages = await FirebaseService.get(`Messages/${sender}/${receiver}`, { useCache: false }).catch(() => null);
    if (freshMessages && AppState.activeChatPartner === receiver) {
      AppState.userMessages[receiver] = freshMessages;
      renderChatMessagesStream(freshMessages, receiver);
    }
  }
  if (miniChatPartner === receiver && AppState.userMessages[receiver]) {
    renderMiniChatStream(AppState.userMessages[receiver], receiver);
  }
  renderChatConversationsList();
  renderMiniChatConversations();

  if (receiver !== sender) {
    const preview = previewOf(payload, receiver).slice(0, 60);
    pushNotification(receiver, {
      type: 'message',
      fromUser: sender,
      message: `@${sender}: ${preview}`
    }).catch(() => {});
  }
}

/* -------------------------------------------------------------------------- */
/* Conversation list rendering                                                */
/* -------------------------------------------------------------------------- */

export function renderChatConversationsList() {
  const list = document.getElementById('chatConversationsList');
  if (!list || !AppState.currentUser) return;
  const q = (document.getElementById('chatSearchInput')?.value || '').trim().toLowerCase();
  const me = AppState.currentUser.username;

  if (chatFilter !== 'all' && chatFilter !== 'unread') {
    chatFilter = 'all';
  }

  const threads = partnerThreads().filter(({ partner }) => {
    if (AppState.socialBundle?.blockedSet?.has(partner)) return false;
    const u = AppState.socialBundle?.usersMap?.get(partner);
    if (q && !(partner.toLowerCase().includes(q) || (u?.name || '').toLowerCase().includes(q))) return false;
    if (chatFilter === 'unread' && unreadCountFor(partner) === 0) return false;
    return true;
  });

  list.innerHTML = '';
  if (threads.length === 0) {
    const hint = chatFilter === 'unread'
      ? 'Bạn đã đọc hết tin nhắn 🎉'
      : (q ? 'Không tìm thấy cuộc trò chuyện phù hợp.' : 'Chưa có tin nhắn nào. Nhấn biểu tượng bút ở góc trên để bắt đầu cuộc trò chuyện mới.');
    list.innerHTML = `<div class="chat-conv-empty-hint">${escapeHtml(hint)}</div>`;
  }

  threads.forEach(({ partner, last }) => {
    const u = AppState.socialBundle?.usersMap?.get(partner) || { username: partner, name: partner };
    const unread = unreadCountFor(partner);
    const isActive = AppState.activeChatPartner === partner;
    const item = document.createElement('div');
    item.className = `chat-conv-row${isActive ? ' active' : ''}${unread > 0 ? ' unread' : ''}`;
    item.innerHTML = `
      <div class="chat-conv-row-avatar-wrap">
        <div class="avatar-ring" style="width: 46px; height: 46px;">
          <img class="avatar-img c-avatar" style="width: 40px; height: 40px;" />
        </div>
        <span class="chat-user-online-dot"></span>
      </div>
      <div class="chat-conv-row-body">
        <div class="chat-conv-row-top">
          <div class="chat-conv-row-name">${escapeHtml(u.name || u.username)}</div>
          <div class="chat-conv-row-time">${escapeHtml(relativeTime(last.Timestamp))}</div>
        </div>
        <div class="chat-conv-row-bottom">
          <div class="chat-conv-row-preview">${escapeHtml(previewOf(last, me))}</div>
          ${unread > 0 ? `<span class="chat-conv-unread-badge">${unread > 9 ? '9+' : unread}</span>` : ''}
        </div>
      </div>
    `;
    bindAvatar(item.querySelector('.c-avatar'), u);
    item.onclick = () => openChatWithUser(partner);
    list.appendChild(item);
  });

  const pill = document.getElementById('chatTotalUnreadPill');
  if (pill) {
    const total = totalUnreadMessages();
    pill.style.display = total > 0 ? 'inline-flex' : 'none';
    pill.textContent = total > 99 ? '99+' : String(total);
  }

  if (AppState.activeTab === 'messages' && !AppState.activeChatPartner && threads.length > 0 && window.innerWidth > 900) {
    const firstPartner = threads[0].partner;
    queueMicrotask(() => {
      if (AppState.activeTab === 'messages' && !AppState.activeChatPartner) {
        openChatWithUser(firstPartner);
      }
    });
  }
}

/* -------------------------------------------------------------------------- */
/* New message picker — start a conversation with someone new                 */
/* -------------------------------------------------------------------------- */

function renderNewMessageCandidates() {
  const box = document.getElementById('chatNewMsgCandidatesList');
  if (!box || !AppState.currentUser) return;
  const q = (document.getElementById('chatSearchInput')?.value || '').trim().toLowerCase();
  const me = AppState.currentUser.username;
  const existing = new Set(partnerThreads().map(t => t.partner));

  const candidates = Array.from(AppState.socialBundle?.usersMap?.values() || []).filter(u => {
    if (u.username === me || AppState.socialBundle?.blockedSet?.has(u.username)) return false;
    if (existing.has(u.username)) return false;
    if (q && !u.username.toLowerCase().includes(q) && !(u.name || '').toLowerCase().includes(q)) return false;
    return true;
  }).slice(0, 12);

  box.innerHTML = '';
  if (candidates.length === 0) {
    box.innerHTML = `<div class="chat-conv-empty-hint" style="padding: 0.8rem;">Không còn người phù hợp để nhắn tin mới.</div>`;
    return;
  }
  candidates.forEach(u => {
    const row = document.createElement('div');
    row.className = 'chat-new-msg-candidate-row';
    row.innerHTML = `
      <div class="avatar-ring" style="width: 36px; height: 36px; flex-shrink: 0;">
        <img class="avatar-img nm-avatar" style="width: 30px; height: 30px;" />
      </div>
      <div style="min-width: 0;">
        <div style="font-weight: 700; font-size: 0.84rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(u.name || u.username)}</div>
        <div style="font-size: 0.72rem; color: var(--text-muted);">@${escapeHtml(u.username)}</div>
      </div>
    `;
    bindAvatar(row.querySelector('.nm-avatar'), u);
    row.onclick = () => {
      toggleNewMessagePicker(false);
      openChatWithUser(u.username);
    };
    box.appendChild(row);
  });
}

function toggleNewMessagePicker(forceOpen) {
  const panel = document.getElementById('chatNewMsgPickerPanel');
  if (!panel) return;
  const open = typeof forceOpen === 'boolean' ? forceOpen : panel.style.display === 'none';
  panel.style.display = open ? 'flex' : 'none';
  if (open) {
    renderNewMessageCandidates();
    document.getElementById('chatSearchInput')?.focus({ preventScroll: true });
  }
  refreshIcons();
}

/* -------------------------------------------------------------------------- */
/* Active conversation                                                        */
/* -------------------------------------------------------------------------- */

function applyChatTheme(partner) {
  const stream = document.getElementById('chatMessagesStream');
  if (!stream) return;
  const themeId = partnerPrefs(partner).theme || 'nexa';
  const theme = CHAT_THEMES[themeId] || CHAT_THEMES.nexa;
  stream.style.setProperty('--chat-bubble-mine', theme.mine);
  stream.style.setProperty('--chat-bubble-theirs', theme.theirs);
  document.querySelectorAll('#chatThemeSwatches .chat-theme-swatch').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.themeId === themeId);
  });
}

function refreshChatInfoDrawer(partner) {
  const u = AppState.socialBundle?.usersMap?.get(partner) || { username: partner, name: partner };
  const nameEl = document.getElementById('chatInfoName');
  const handleEl = document.getElementById('chatInfoHandle');
  if (nameEl) nameEl.textContent = u.name || u.username;
  if (handleEl) handleEl.textContent = `@${u.username}`;
  bindAvatar(document.getElementById('chatInfoAvatar'), u);

  const quick = partnerPrefs(partner).quickEmoji || '👍';
  document.querySelectorAll('#chatQuickEmojiSwatches .chat-quick-emoji-choice').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.quickEmoji === quick);
  });
  const quickBtn = document.getElementById('chatQuickReactionBtn');
  if (quickBtn) quickBtn.textContent = quick;

  const thread = partnerThreads().find(t => t.partner === partner);
  const grid = document.getElementById('chatSharedMediaGrid');
  if (grid) {
    const media = (thread?.messages || []).filter(m => m.MediaUrl && !m.unsent).slice(-9).reverse();
    grid.innerHTML = '';
    if (media.length === 0) {
      grid.innerHTML = `<div class="chat-shared-media-empty">Chưa có ảnh nào được chia sẻ.</div>`;
    } else {
      media.forEach(m => {
        const img = document.createElement('img');
        img.alt = 'Ảnh đã chia sẻ';
        bindMediaImage(img, m.MediaUrl);
        img.addEventListener('click', () => openImageLightbox(img.src));
        grid.appendChild(img);
      });
    }
  }
}

function toggleChatInfoDrawer(forceOpen) {
  const drawer = document.getElementById('chatInfoDrawer');
  const card = document.getElementById('chatSplitCard');
  if (!drawer || !card) return;
  const open = typeof forceOpen === 'boolean' ? forceOpen : drawer.style.display === 'none';
  drawer.style.display = open ? 'flex' : 'none';
  card.classList.toggle('info-open', open);
  document.getElementById('chatInfoToggleBtn')?.classList.toggle('active', open);
  if (open && AppState.activeChatPartner) refreshChatInfoDrawer(AppState.activeChatPartner);
  refreshIcons();
}

export function openChatWithUser(partnerUsername) {
  if (!AppState.currentUser || !partnerUsername) return;

  const me = AppState.currentUser.username;
  const notis = Object.values(AppState.notifications || {}).filter(n => n && n.type === 'message' && n.fromUser === partnerUsername && !n.read);
  if (notis.length > 0) {
    Promise.all(notis.map(n => n.id ? FirebaseService.update(`Notifications/${me}/${n.id}`, { read: true }) : null))
      .then(() => {
        notis.forEach(n => { n.read = true; });
        updateMiniChatBadge();
        renderNotificationsBadgeAndList();
        renderChatConversationsList();
      })
      .catch(() => {});
  }

  if (AppState.activeChatStreamPath) {
    FirebaseService.unsubscribe(AppState.activeChatStreamPath);
    AppState.activeChatStreamPath = null;
  }

  AppState.activeChatPartner = partnerUsername;
  clearReplyTarget();
  closeEmojiPopover();
  closeForwardPopover();
  const inConvSearch = document.getElementById('chatInConvSearchBar');
  if (inConvSearch) inConvSearch.style.display = 'none';
  const inConvInput = document.getElementById('chatInConvSearchInput');
  if (inConvInput) inConvInput.value = '';
  chatSearchQuery = '';

  document.getElementById('chatSplitCard')?.classList.add('mobile-chat-open');
  renderChatConversationsList();

  const partner = AppState.socialBundle?.usersMap?.get(partnerUsername) || { username: partnerUsername, name: partnerUsername };
  document.getElementById('chatEmptyState').style.display = 'none';
  document.getElementById('chatActiveContainer').style.display = 'flex';
  document.getElementById('activeChatName').textContent = partner.name || partner.username;
  const handleEl = document.getElementById('activeChatHandle');
  if (handleEl) handleEl.textContent = 'Đang hoạt động';
  bindAvatar(document.getElementById('activeChatAvatar'), partner);

  applyChatTheme(partnerUsername);
  if (document.getElementById('chatInfoDrawer')?.style.display !== 'none' &&
      document.getElementById('chatSplitCard')?.classList.contains('info-open')) {
    refreshChatInfoDrawer(partnerUsername);
  }

  const existingMessages = AppState.userMessages?.[partnerUsername];
  const stream = document.getElementById('chatMessagesStream');
  if (existingMessages && typeof existingMessages === 'object' && Object.keys(existingMessages).length > 0) {
    renderChatMessagesStream(existingMessages, partnerUsername, { forceBottom: true });
  } else if (stream) {
    stream.innerHTML = `<div style="margin: auto; color: var(--text-muted); font-size: 0.85rem;">Đang tải cuộc trò chuyện với @${escapeHtml(partnerUsername)}...</div>`;
  }

  let initialLoad = true;
  const streamPath = `Messages/${me}/${partnerUsername}`;
  AppState.activeChatStreamPath = streamPath;

  FirebaseService.subscribe(streamPath, (messagesObj) => {
    if (!AppState.currentUser || AppState.currentUser.username !== me) return;
    if (AppState.activeChatPartner !== partnerUsername) return;
    if (messagesObj && typeof messagesObj === 'object') {
      AppState.userMessages = AppState.userMessages || {};
      AppState.userMessages[partnerUsername] = messagesObj;
    }
    renderChatMessagesStream(messagesObj || {}, partnerUsername, { forceBottom: initialLoad });
    initialLoad = false;
    renderChatConversationsList();
  }, 2000);

  document.getElementById('chatInputText')?.focus();
}

/* -------------------------------------------------------------------------- */
/* Message stream rendering                                                   */
/* -------------------------------------------------------------------------- */

function reactionGroups(reactions) {
  if (!reactions || typeof reactions !== 'object') return [];
  const groups = new Map();
  Object.entries(reactions).forEach(([user, emoji]) => {
    if (!emoji) return;
    if (!groups.has(emoji)) groups.set(emoji, []);
    groups.get(emoji).push(user);
  });
  return Array.from(groups.entries());
}

function messageSnippet(msg) {
  if (!msg) return '';
  if (msg.unsent) return 'Tin nhắn đã được thu hồi';
  if (msg.kind === 'voice') return '🎤 Tin nhắn thoại';
  if (msg.kind === 'sticker') return msg.Content || 'Nhãn dán';
  if (msg.kind === 'call') return msg.callType === 'video' ? '📹 Cuộc gọi video' : '📞 Cuộc gọi thoại';
  if (msg.MediaUrl && !msg.Content) return '📷 Hình ảnh';
  return (msg.Content || '').slice(0, 120);
}

function buildMessageRow(msg, me, partnerUser, grouped) {
  const isMe = msg.Sender === me;
  const isDismissed = Boolean(dismissedHoverMsgId && msg.id && msg.id === dismissedHoverMsgId);
  const pinnedId = partnerPrefs(partnerUser.username).pinnedMsgId || '';
  const isPinned = Boolean(msg.id && msg.id === pinnedId);
  const row = document.createElement('div');
  row.className = `chat-msg-row${isMe ? ' mine' : ''}${grouped ? ' grouped' : ''}${isDismissed ? ' actions-dismissed' : ''}`;
  row.dataset.msgId = msg.id || '';

  if (msg.kind === 'call') {
    return buildCallCard(msg, partnerUser);
  }

  const avatarHtml = !isMe
    ? `<div class="chat-msg-avatar-slot">${grouped ? '' : '<div class="avatar-ring" style="width: 26px; height: 26px;"><img class="avatar-img m-avatar" style="width: 22px; height: 22px;" /></div>'}</div>`
    : '';

  const quoteHtml = msg.replyTo && !msg.unsent ? `
    <div class="chat-msg-quote" data-jump-msg="${escapeHtml(msg.replyTo.msgId || '')}">
      <div class="chat-msg-quote-author">${escapeHtml(msg.replyTo.sender === me ? 'Bạn' : (partnerUser.name || partnerUser.username))}</div>
      <div class="chat-msg-quote-text">${escapeHtml(msg.replyTo.snippet || '')}</div>
    </div>` : '';

  const forwardedHtml = msg.forwarded && !msg.unsent
    ? `<div class="chat-msg-forwarded-tag"><i data-lucide="forward" style="width: 12px; height: 12px;"></i> Đã chuyển tiếp</div>`
    : '';

  const myReaction = (msg.reactions && msg.reactions[me]) || '';

  let bubbleInner = '';
  if (msg.unsent) {
    bubbleInner = `<div class="chat-msg-bubble unsent">Tin nhắn đã được thu hồi</div>`;
  } else if (msg.kind === 'sticker') {
    bubbleInner = `<div class="chat-msg-bubble sticker">${escapeHtml(msg.Content || '')}</div>`;
  } else if (msg.kind === 'voice') {
    const bars = Array.from({ length: 16 }, (_, i) => `<span style="height: ${6 + ((i * 37) % 14)}px;"></span>`).join('');
    bubbleInner = `
      <div class="chat-msg-bubble">
        ${forwardedHtml}
        <div class="chat-voice-note">
          <button type="button" class="chat-voice-play-btn" data-voice-play="${Number(msg.voiceDuration) || 5}" title="Phát tin nhắn thoại">
            <i data-lucide="play" style="width: 15px; height: 15px;"></i>
          </button>
          <div class="chat-voice-note-bars">${bars}</div>
          <span class="chat-voice-note-dur">${formatCallDuration(Number(msg.voiceDuration) || 5)}</span>
        </div>
      </div>`;
  } else {
    bubbleInner = `
      <div class="chat-msg-bubble">
        ${forwardedHtml}
        ${msg.MediaUrl ? '<img class="chat-msg-image chat-msg-img" style="display: none; margin-bottom: 6px;" />' : ''}
        ${msg.Content ? `<div>${escapeHtml(msg.Content)}</div>` : ''}
      </div>`;
  }

  const groups = reactionGroups(msg.reactions);
  const reactionsHtml = groups.length && !msg.unsent
    ? `<div class="chat-msg-reactions">${groups.map(([emoji, users]) => {
        const mine = users.includes(me);
        const names = users.map(u => (u === me ? 'Bạn' : u)).join(', ');
        return `<button type="button" class="chat-msg-reaction-chip${mine ? ' mine-reacted' : ''}" data-react-chip="${emoji}" title="${escapeHtml(names)}">${emoji}${users.length > 1 ? `<span class="chat-msg-reaction-count">${users.length}</span>` : ''}</button>`;
      }).join('')}</div>`
    : '';

  const canEdit = isMe && !msg.unsent && msg.kind !== 'sticker' && msg.kind !== 'voice' && msg.kind !== 'call' && Boolean(msg.Content);
  const canCopy = !msg.unsent && Boolean(msg.Content) && msg.kind !== 'voice';

  const actionsHtml = msg.unsent ? '' : `
    <div class="chat-msg-actions">
      <button type="button" class="chat-msg-action-btn" data-act="react" title="Bày tỏ cảm xúc">😊</button>
      <button type="button" class="chat-msg-action-btn" data-act="reply" title="Trả lời">
        <i data-lucide="reply" style="width: 14px; height: 14px;"></i>
      </button>
      <button type="button" class="chat-msg-action-btn" data-act="more" title="Xem thêm">
        <i data-lucide="ellipsis" style="width: 14px; height: 14px;"></i>
      </button>
    </div>
    <div class="chat-msg-react-tray">
      ${REACTION_CHOICES.map(e => `<button type="button" class="chat-msg-react-choice${e === myReaction ? ' active' : ''}" data-react="${e}">${e}</button>`).join('')}
    </div>
    <div class="chat-msg-more-menu">
      <button type="button" class="chat-msg-menu-item" data-menu="reply"><i data-lucide="reply" style="width: 14px; height: 14px;"></i> Trả lời</button>
      ${canCopy ? `<button type="button" class="chat-msg-menu-item" data-menu="copy"><i data-lucide="copy" style="width: 14px; height: 14px;"></i> Sao chép</button>` : ''}
      ${canEdit ? `<button type="button" class="chat-msg-menu-item" data-menu="edit"><i data-lucide="pencil" style="width: 14px; height: 14px;"></i> Chỉnh sửa</button>` : ''}
      <button type="button" class="chat-msg-menu-item" data-menu="pin"><i data-lucide="pin" style="width: 14px; height: 14px;"></i> ${isPinned ? 'Bỏ ghim' : 'Ghim tin nhắn'}</button>
      <button type="button" class="chat-msg-menu-item" data-menu="forward"><i data-lucide="forward" style="width: 14px; height: 14px;"></i> Chuyển tiếp</button>
      <div class="chat-msg-menu-divider"></div>
      ${isMe
        ? `<button type="button" class="chat-msg-menu-item danger" data-menu="unsend"><i data-lucide="undo-2" style="width: 14px; height: 14px;"></i> Thu hồi</button>`
        : `<button type="button" class="chat-msg-menu-item danger" data-menu="delete-me"><i data-lucide="trash-2" style="width: 14px; height: 14px;"></i> Xóa phía tôi</button>`}
    </div>`;

  const editedTag = msg.edited && !msg.unsent ? `<span class="chat-msg-edited-tag">Đã chỉnh sửa</span>` : '';
  const pinTag = isPinned ? `<span class="chat-msg-pin-indicator"><i data-lucide="pin" style="width: 11px; height: 11px;"></i></span>` : '';

  row.innerHTML = `
    ${avatarHtml}
    <div class="chat-msg-content">
      ${quoteHtml}
      <div class="chat-msg-bubble-row">
        ${bubbleInner}
        ${actionsHtml}
      </div>
      ${reactionsHtml}
      <div class="chat-msg-meta">${pinTag}${escapeHtml(formatClock(msg.Timestamp))}${editedTag}${isMe ? ' · Đã gửi' : ''}</div>
    </div>
  `;

  if (!isMe && !grouped) bindAvatar(row.querySelector('.m-avatar'), partnerUser);
  if (msg.MediaUrl && !msg.unsent) {
    const imgEl = row.querySelector('.chat-msg-img');
    bindMediaImage(imgEl, msg.MediaUrl);
    imgEl?.addEventListener('click', () => openImageLightbox(imgEl.src));
  }

  wireMessageActions(row, msg, me, partnerUser);
  return row;
}

function buildCallCard(msg, partnerUser) {
  const missed = !msg.callDuration;
  const isVideo = msg.callType === 'video';
  const card = document.createElement('div');
  card.className = 'chat-call-card';
  card.dataset.msgId = msg.id || '';
  const title = missed
    ? (isVideo ? 'Cuộc gọi video nhỡ' : 'Cuộc gọi thoại nhỡ')
    : (isVideo ? 'Cuộc gọi video' : 'Cuộc gọi thoại');
  const sub = missed
    ? relativeTime(msg.Timestamp)
    : `${formatCallDuration(msg.callDuration)} · ${relativeTime(msg.Timestamp)}`;
  card.innerHTML = `
    <span class="chat-call-card-icon ${missed ? 'missed' : (isVideo ? 'video' : 'voice')}">
      <i data-lucide="${isVideo ? 'video' : 'phone'}" style="width: 18px; height: 18px;"></i>
    </span>
    <div class="chat-call-card-body">
      <div class="chat-call-card-title">${title}</div>
      <div class="chat-call-card-sub">${escapeHtml(sub)}</div>
    </div>
    <button type="button" class="chat-call-again-btn" data-call-again="${isVideo ? 'video' : 'voice'}">Gọi lại</button>
  `;
  card.querySelector('[data-call-again]')?.addEventListener('click', () => {
    startMessengerCall(partnerUser.username, isVideo ? 'video' : 'voice');
  });
  return card;
}

function scrollRowIntoChatStream(target, behavior = 'smooth') {
  const stream = document.getElementById('chatMessagesStream');
  if (!stream || !target) return;
  const streamRect = stream.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  const desiredTop = stream.scrollTop + (targetRect.top - streamRect.top) - (stream.clientHeight / 2) + (targetRect.height / 2);
  stream.scrollTo({
    top: Math.max(0, desiredTop),
    behavior
  });
}

function dismissMessageHoverUi(row, msgId = row?.dataset?.msgId) {
  if (!row) return;
  if (msgId) dismissedHoverMsgId = msgId;
  row.classList.remove('react-tray-open', 'more-menu-open');
  row.classList.add('actions-dismissed');
  row.querySelector('.chat-msg-react-tray')?.classList.remove('open');
  row.querySelector('.chat-msg-more-menu')?.classList.remove('open');
  row.querySelector('.chat-msg-actions')?.classList.remove('open');
}

function closeAllReactionTrays(exceptRow = null) {
  document.querySelectorAll('.chat-msg-row.react-tray-open, .chat-msg-row.more-menu-open, .chat-msg-react-tray.open, .chat-msg-more-menu.open, .chat-msg-actions.open').forEach(el => {
    const r = el.classList.contains('chat-msg-row') ? el : el.closest('.chat-msg-row');
    if (r && r !== exceptRow) {
      r.classList.remove('react-tray-open', 'more-menu-open', 'actions-dismissed');
      r.querySelector('.chat-msg-react-tray')?.classList.remove('open');
      r.querySelector('.chat-msg-more-menu')?.classList.remove('open');
      r.querySelector('.chat-msg-actions')?.classList.remove('open');
    }
  });
}

function wireMessageActions(row, msg, me, partnerUser) {
  const contentCluster = row.querySelector('.chat-msg-content') || row;
  const bubble = row.querySelector('.chat-msg-bubble');
  const tray = row.querySelector('.chat-msg-react-tray');
  const moreMenu = row.querySelector('.chat-msg-more-menu');

  const clearHoverState = () => {
    // Keep reaction tray / context menu open while user moves mouse to pick an emoji or menu item
    if (row.classList.contains('react-tray-open') || row.classList.contains('more-menu-open')) {
      return;
    }
    if (dismissedHoverMsgId && dismissedHoverMsgId === msg.id) {
      dismissedHoverMsgId = null;
    }
    row.classList.remove('actions-dismissed');
    row.querySelector('.chat-msg-actions')?.classList.remove('open');
  };

  contentCluster.addEventListener('mouseleave', clearHoverState);
  row.addEventListener('mouseleave', clearHoverState);

  // Messenger / Telegram double-click bubble to quick-react ❤️
  if (bubble && !msg.unsent) {
    bubble.addEventListener('dblclick', async (e) => {
      if (e.target.closest('button, a, img')) return;
      e.preventDefault();
      e.stopPropagation();
      dismissMessageHoverUi(row, msg.id);
      await reactToMessage(partnerUser.username, msg, '❤️');
    });

    // Telegram / Messenger right-click bubble to open reaction tray + context menu
    bubble.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      closeAllReactionTrays(row);
      row.classList.add('react-tray-open', 'more-menu-open', 'actions-dismissed');
      tray?.classList.add('open');
      moreMenu?.classList.add('open');
      row.querySelector('.chat-msg-actions')?.classList.remove('open');
    });
  }

  row.querySelector('[data-act="react"]')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const willOpen = !row.classList.contains('react-tray-open') || row.classList.contains('more-menu-open');
    closeAllReactionTrays(row);
    row.classList.remove('more-menu-open');
    moreMenu?.classList.remove('open');
    if (willOpen) {
      row.classList.add('react-tray-open', 'actions-dismissed');
      tray?.classList.add('open');
      row.querySelector('.chat-msg-actions')?.classList.remove('open');
    } else {
      dismissMessageHoverUi(row, msg.id);
    }
  });

  row.querySelector('[data-act="more"]')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const willOpen = !row.classList.contains('more-menu-open') || row.classList.contains('react-tray-open');
    closeAllReactionTrays(row);
    row.classList.remove('react-tray-open');
    tray?.classList.remove('open');
    if (willOpen) {
      row.classList.add('more-menu-open', 'actions-dismissed');
      moreMenu?.classList.add('open');
      row.querySelector('.chat-msg-actions')?.classList.remove('open');
    } else {
      dismissMessageHoverUi(row, msg.id);
    }
  });

  tray?.querySelectorAll('[data-react]').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      dismissMessageHoverUi(row, msg.id);
      await reactToMessage(partnerUser.username, msg, btn.dataset.react);
    });
  });

  // Clickable reaction chips under the bubble (1-click toggle like Telegram / Messenger)
  row.querySelectorAll('[data-react-chip]').forEach(chip => {
    chip.addEventListener('click', async (e) => {
      e.stopPropagation();
      dismissMessageHoverUi(row, msg.id);
      await reactToMessage(partnerUser.username, msg, chip.dataset.reactChip);
    });
  });

  row.querySelector('[data-act="reply"]')?.addEventListener('click', (e) => {
    e.stopPropagation();
    closeAllReactionTrays();
    dismissMessageHoverUi(row, msg.id);
    beginReplyTo(msg, me, partnerUser);
  });

  moreMenu?.querySelectorAll('[data-menu]').forEach(item => {
    item.addEventListener('click', async (e) => {
      e.stopPropagation();
      const action = item.dataset.menu;
      closeAllReactionTrays();
      dismissMessageHoverUi(row, msg.id);
      if (action === 'reply') {
        beginReplyTo(msg, me, partnerUser);
      } else if (action === 'copy') {
        await copyMessageContent(msg);
      } else if (action === 'edit') {
        beginEditMessage(msg, partnerUser.username);
      } else if (action === 'pin') {
        await togglePinMessage(partnerUser.username, msg);
      } else if (action === 'forward') {
        openForwardPopover(msg);
      } else if (action === 'unsend') {
        await unsendMessage(partnerUser.username, msg);
      } else if (action === 'delete-me') {
        await deleteMessageForMe(partnerUser.username, msg);
      }
    });
  });

  row.querySelector('[data-jump-msg]')?.addEventListener('click', () => {
    jumpToMessageInStream(msg.replyTo?.msgId);
  });

  row.querySelector('[data-voice-play]')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    const secs = Number(btn.dataset.voicePlay) || 5;
    btn.disabled = true;
    showToast(`Đang phát tin nhắn thoại (${formatCallDuration(secs)})`);
    setTimeout(() => { btn.disabled = false; }, Math.min(secs, 8) * 1000);
  });
}

function jumpToMessageInStream(msgId) {
  if (!msgId) return;
  const target = document.querySelector(`.chat-msg-row[data-msg-id="${msgId}"]`);
  if (target) {
    scrollRowIntoChatStream(target, 'smooth');
    target.classList.add('search-hit');
    setTimeout(() => target.classList.remove('search-hit'), 1600);
  }
}

async function copyMessageContent(msg) {
  const text = (msg?.Content || '').trim();
  if (!text) return;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    showToast('Đã sao chép tin nhắn');
  } catch (_) {
    showToast('Không thể sao chép tin nhắn', 'error');
  }
}

async function reactToMessage(partner, msg, emoji) {
  const me = AppState.currentUser?.username;
  if (!me || !msg?.id) return;
  const reactions = { ...(msg.reactions || {}) };
  reactions[me] = reactions[me] === emoji ? null : emoji;
  const thread = AppState.userMessages?.[partner];
  if (thread?.[msg.id]) thread[msg.id].reactions = reactions;
  if (AppState.activeChatPartner === partner && thread) renderChatMessagesStream(thread, partner);
  await patchMessageBothSides(partner, msg.id, { reactions });
}

async function unsendMessage(partner, msg) {
  if (!msg?.id) return;
  const thread = AppState.userMessages?.[partner];
  if (thread?.[msg.id]) {
    Object.assign(thread[msg.id], { unsent: true, Content: '', MediaUrl: '' });
  }
  if (partnerPrefs(partner).pinnedMsgId === msg.id) {
    setPartnerPref(partner, { pinnedMsgId: '' });
  }
  if (AppState.activeChatPartner === partner && thread) renderChatMessagesStream(thread, partner);
  renderChatConversationsList();
  await patchMessageBothSides(partner, msg.id, { unsent: true, Content: '', MediaUrl: '' });
  showToast('Đã thu hồi tin nhắn');
}

async function deleteMessageForMe(partner, msg) {
  const me = AppState.currentUser?.username;
  if (!me || !partner || !msg?.id) return;
  const thread = AppState.userMessages?.[partner];
  if (thread && thread[msg.id]) {
    delete thread[msg.id];
  }
  if (partnerPrefs(partner).pinnedMsgId === msg.id) {
    setPartnerPref(partner, { pinnedMsgId: '' });
  }
  if (AppState.activeChatPartner === partner && thread) {
    renderChatMessagesStream(thread, partner);
  }
  renderChatConversationsList();
  await FirebaseService.remove(`Messages/${me}/${partner}/${msg.id}`).catch(() => {});
  showToast('Đã xóa tin nhắn ở phía bạn');
}

function beginEditMessage(msg, partner) {
  if (!msg?.id || !msg.Content) return;
  replyTarget = null;
  editingTarget = {
    msgId: msg.id,
    partner,
    oldContent: msg.Content
  };
  const bar = document.getElementById('chatReplyPreviewBar');
  if (bar) bar.style.display = 'flex';
  const title = document.getElementById('chatReplyPreviewTitle');
  if (title) title.textContent = '✏️ Đang chỉnh sửa tin nhắn';
  const snip = document.getElementById('chatReplyPreviewSnippet');
  if (snip) snip.textContent = msg.Content.slice(0, 90);
  const input = document.getElementById('chatInputText');
  if (input) {
    input.value = msg.Content;
    input.focus({ preventScroll: true });
    const len = input.value.length;
    input.setSelectionRange?.(len, len);
  }
}

async function saveEditedMessage(newText) {
  if (!editingTarget?.msgId || !editingTarget.partner) return;
  const { msgId, partner, oldContent } = editingTarget;
  clearReplyTarget();
  const input = document.getElementById('chatInputText');
  if (input) input.value = '';
  if (!newText || newText === oldContent) return;
  const patch = { Content: newText, edited: true, EditedAt: formatNow() };
  const thread = AppState.userMessages?.[partner];
  if (thread?.[msgId]) {
    Object.assign(thread[msgId], patch);
  }
  if (AppState.activeChatPartner === partner && thread) {
    renderChatMessagesStream(thread, partner);
  }
  renderChatConversationsList();
  await patchMessageBothSides(partner, msgId, patch);
  showToast('Đã chỉnh sửa tin nhắn');
}

async function togglePinMessage(partner, msg) {
  if (!partner || !msg?.id) return;
  const currentPinned = partnerPrefs(partner).pinnedMsgId || '';
  const nextPinned = currentPinned === msg.id ? '' : msg.id;
  setPartnerPref(partner, { pinnedMsgId: nextPinned });
  const thread = AppState.userMessages?.[partner];
  if (AppState.activeChatPartner === partner && thread) {
    renderChatMessagesStream(thread, partner);
  }
  showToast(nextPinned ? '📌 Đã ghim tin nhắn lên đầu cuộc trò chuyện' : 'Đã bỏ ghim tin nhắn');
}

function renderPinnedBanner(messagesObj, partner) {
  const banner = document.getElementById('chatPinnedBanner');
  const snippetEl = document.getElementById('chatPinnedBannerSnippet');
  if (!banner || !snippetEl || !partner) return;
  const pinnedId = partnerPrefs(partner).pinnedMsgId || '';
  const pinnedMsg = pinnedId && messagesObj ? messagesObj[pinnedId] : null;
  if (!pinnedMsg || pinnedMsg.unsent) {
    banner.style.display = 'none';
    banner.dataset.pinnedId = '';
    return;
  }
  banner.style.display = 'flex';
  banner.dataset.pinnedId = pinnedId;
  snippetEl.textContent = messageSnippet(pinnedMsg);
}

function openForwardPopover(msg) {
  if (!msg || !AppState.currentUser) return;
  forwardTargetMsg = msg;
  const pop = document.getElementById('chatForwardPopover');
  const preview = document.getElementById('chatForwardPreview');
  const list = document.getElementById('chatForwardTargetsList');
  if (!pop || !list) return;
  if (preview) {
    preview.textContent = `↪ "${messageSnippet(msg)}"`;
  }
  const me = AppState.currentUser.username;
  const blocked = AppState.socialBundle?.blockedSet || new Set();
  const candidates = new Map();
  partnerThreads().forEach(({ partner }) => {
    if (partner && partner !== me && !blocked.has(partner)) {
      candidates.set(partner, AppState.socialBundle?.usersMap?.get(partner) || { username: partner, name: partner });
    }
  });
  (AppState.socialBundle?.users || []).forEach(u => {
    if (u?.username && u.username !== me && !blocked.has(u.username) && !candidates.has(u.username)) {
      candidates.set(u.username, u);
    }
  });

  list.innerHTML = '';
  Array.from(candidates.values()).slice(0, 20).forEach(u => {
    const row = document.createElement('div');
    row.className = 'chat-forward-target-row';
    row.innerHTML = `
      <div style="display: flex; align-items: center; gap: 0.55rem; min-width: 0; flex: 1;">
        <div class="avatar-ring" style="width: 32px; height: 32px; flex-shrink: 0;">
          <img class="avatar-img f-avatar" style="width: 28px; height: 28px;" />
        </div>
        <div style="min-width: 0; flex: 1;">
          <div style="font-size: 0.82rem; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(u.name || u.username)}</div>
          <div style="font-size: 0.7rem; color: var(--text-muted);">@${escapeHtml(u.username)}</div>
        </div>
      </div>
      <button type="button" class="chat-forward-send-btn" data-forward-to="${escapeHtml(u.username)}">Gửi</button>
    `;
    bindAvatar(row.querySelector('.f-avatar'), u);
    const btn = row.querySelector('[data-forward-to]');
    btn?.addEventListener('click', async () => {
      if (!forwardTargetMsg) return;
      btn.disabled = true;
      btn.textContent = 'Đã gửi ✓';
      const extra = { forwarded: true, forwardedFrom: forwardTargetMsg.Sender || '' };
      if (forwardTargetMsg.kind && forwardTargetMsg.kind !== 'call') extra.kind = forwardTargetMsg.kind;
      if (forwardTargetMsg.voiceDuration) extra.voiceDuration = forwardTargetMsg.voiceDuration;
      await sendChatMessage(u.username, forwardTargetMsg.Content || '', forwardTargetMsg.MediaUrl || '', extra);
      showToast(`Đã chuyển tiếp tin nhắn tới ${u.name || u.username}`);
    });
    list.appendChild(row);
  });

  pop.style.display = 'flex';
  refreshIcons();
}

function closeForwardPopover() {
  forwardTargetMsg = null;
  const pop = document.getElementById('chatForwardPopover');
  if (pop) pop.style.display = 'none';
}

function beginReplyTo(msg, me, partnerUser) {
  editingTarget = null;
  const snippet = messageSnippet(msg).slice(0, 80);
  replyTarget = {
    msgId: msg.id,
    sender: msg.Sender,
    snippet
  };
  const bar = document.getElementById('chatReplyPreviewBar');
  if (bar) bar.style.display = 'flex';
  const title = document.getElementById('chatReplyPreviewTitle');
  if (title) title.textContent = msg.Sender === me ? 'Đang trả lời chính mình' : `Đang trả lời ${partnerUser.name || partnerUser.username}`;
  const snip = document.getElementById('chatReplyPreviewSnippet');
  if (snip) snip.textContent = snippet;
  document.getElementById('chatInputText')?.focus({ preventScroll: true });
}

function clearReplyTarget() {
  const wasEditing = Boolean(editingTarget);
  replyTarget = null;
  editingTarget = null;
  const bar = document.getElementById('chatReplyPreviewBar');
  if (bar) bar.style.display = 'none';
  if (wasEditing) {
    const input = document.getElementById('chatInputText');
    if (input) input.value = '';
  }
}

export function renderChatMessagesStream(messagesObj, expectedPartner = AppState.activeChatPartner, options = {}) {
  const stream = document.getElementById('chatMessagesStream');
  if (!stream || !AppState.currentUser) return;
  if (!expectedPartner || expectedPartner !== AppState.activeChatPartner) return;

  renderPinnedBanner(messagesObj, expectedPartner);

  const prevOpenTrayMsgId = stream.querySelector('.chat-msg-row.react-tray-open')?.dataset?.msgId || null;
  const prevOpenMenuMsgId = stream.querySelector('.chat-msg-row.more-menu-open')?.dataset?.msgId || null;
  const prevScrollTop = stream.scrollTop;
  const wasEmpty = stream.childElementCount === 0;
  const nearBottom = wasEmpty || (stream.scrollHeight - prevScrollTop - stream.clientHeight < 140);
  const forceBottom = Boolean(options.forceBottom);
  stream.innerHTML = '';

  const me = AppState.currentUser.username;
  const partnerUser = AppState.socialBundle?.usersMap?.get(expectedPartner) || { username: expectedPartner, name: expectedPartner };
  const messages = Object.entries(messagesObj || {})
    .filter(([, m]) => m && typeof m === 'object')
    .map(([id, m]) => ({ id, ...m }))
    .filter(m => {
      if (m.Sender && m.Receiver) {
        return (m.Sender === me && m.Receiver === expectedPartner) ||
               (m.Sender === expectedPartner && m.Receiver === me);
      }
      return true;
    });
  messages.sort((a, b) => FirebaseService.parseDateMs(a.Timestamp) - FirebaseService.parseDateMs(b.Timestamp));

  if (messages.length === 0) {
    stream.innerHTML = `<div style="margin: auto; text-align: center; color: var(--text-muted); font-size: 0.86rem; max-width: 280px;">Hãy gửi lời chào đầu tiên tới ${escapeHtml(partnerUser.name || expectedPartner)} 👋</div>`;
    return;
  }

  const q = chatSearchQuery.trim().toLowerCase();
  let lastDay = '';
  let prev = null;
  messages.forEach(msg => {
    const day = dayLabel(msg.Timestamp);
    if (day && day !== lastDay && msg.kind !== 'call') {
      lastDay = day;
      const sep = document.createElement('div');
      sep.className = 'chat-day-separator';
      sep.textContent = day;
      stream.appendChild(sep);
      prev = null;
    }
    const grouped = prev && prev.Sender === msg.Sender && prev.kind !== 'call' && msg.kind !== 'call' &&
      Math.abs(FirebaseService.parseDateMs(msg.Timestamp) - FirebaseService.parseDateMs(prev.Timestamp)) < 5 * 60 * 1000;
    const row = buildMessageRow(msg, me, partnerUser, grouped);
    if (prevOpenTrayMsgId && msg.id === prevOpenTrayMsgId) {
      row.classList.add('react-tray-open', 'actions-dismissed');
      row.querySelector('.chat-msg-react-tray')?.classList.add('open');
    }
    if (prevOpenMenuMsgId && msg.id === prevOpenMenuMsgId) {
      row.classList.add('more-menu-open', 'actions-dismissed');
      row.querySelector('.chat-msg-more-menu')?.classList.add('open');
    }
    if (q && (msg.Content || '').toLowerCase().includes(q)) row.classList.add('search-hit');
    stream.appendChild(row);
    prev = msg;
  });

  refreshIcons();

  // Never allow overflow:hidden ancestors to accumulate an internal scroll offset
  const splitCard = document.getElementById('chatSplitCard');
  if (splitCard && splitCard.scrollTop !== 0) splitCard.scrollTop = 0;
  const activePane = document.querySelector('#chatSplitCard .chat-active-pane');
  if (activePane && activePane.scrollTop !== 0) activePane.scrollTop = 0;
  const activeContainer = document.getElementById('chatActiveContainer');
  if (activeContainer && activeContainer.scrollTop !== 0) activeContainer.scrollTop = 0;

  if (forceBottom || nearBottom) {
    stream.scrollTop = stream.scrollHeight;
  } else {
    stream.scrollTop = prevScrollTop;
  }
}

/* -------------------------------------------------------------------------- */
/* Emoji & sticker popover                                                    */
/* -------------------------------------------------------------------------- */

function renderEmojiPopover() {
  const emojiGrid = document.getElementById('chatEmojiGrid');
  const stickerGrid = document.getElementById('chatStickerGrid');
  if (emojiGrid && emojiGrid.childElementCount === 0) {
    const emojis = (POPULAR_EMOJIS && POPULAR_EMOJIS.length ? POPULAR_EMOJIS : REACTION_CHOICES);
    const extra = ['😀', '😁', '😅', '🤣', '😊', '😇', '😉', '😋', '😜', '🤔', '😴', '😡', '👍', '👎', '👏', '🙌', '💪', '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '💔', '💯', '✨', '🔥', '🎉', '🎁', '🌸', '🌈'];
    const all = Array.from(new Set([...emojis, ...extra]));
    emojiGrid.innerHTML = all.map(e => `<button type="button" class="chat-emoji-cell" data-emoji="${e}">${e}</button>`).join('');
    emojiGrid.querySelectorAll('[data-emoji]').forEach(btn => {
      btn.addEventListener('click', () => insertEmojiIntoComposer(btn.dataset.emoji));
    });
  }
  if (stickerGrid && stickerGrid.childElementCount === 0) {
    stickerGrid.innerHTML = QUICK_STICKERS.map(s => `<button type="button" class="chat-sticker-cell" data-sticker="${s}">${s}</button>`).join('');
    stickerGrid.querySelectorAll('[data-sticker]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!AppState.activeChatPartner) return;
        closeEmojiPopover();
        await sendChatMessage(AppState.activeChatPartner, btn.dataset.sticker, '', { kind: 'sticker' });
      });
    });
  }
}

function insertEmojiIntoComposer(emoji) {
  const input = document.getElementById('chatInputText');
  if (!input) return;
  const pos = input.selectionStart ?? input.value.length;
  input.value = input.value.slice(0, pos) + emoji + input.value.slice(pos);
  input.focus({ preventScroll: true });
  const next = pos + emoji.length;
  input.setSelectionRange?.(next, next);
}

function toggleEmojiPopover(forceOpen) {
  const pop = document.getElementById('chatEmojiPopover');
  if (!pop) return;
  emojiPopoverOpen = typeof forceOpen === 'boolean' ? forceOpen : !emojiPopoverOpen;
  pop.style.display = emojiPopoverOpen ? 'flex' : 'none';
  document.getElementById('chatEmojiBtn')?.classList.toggle('active', emojiPopoverOpen);
  if (emojiPopoverOpen) renderEmojiPopover();
}

function closeEmojiPopover() {
  if (emojiPopoverOpen) toggleEmojiPopover(false);
}

/* -------------------------------------------------------------------------- */
/* Voice notes                                                                */
/* -------------------------------------------------------------------------- */

function formatRecTimer(ms) {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function startVoiceRecording() {
  if (!AppState.activeChatPartner || voiceRecTimerId) return;
  voiceRecStartedAt = Date.now();
  const bar = document.getElementById('chatVoiceRecordBar');
  if (bar) bar.style.display = 'flex';
  document.getElementById('chatSendForm').style.display = 'none';
  const tick = () => {
    const el = document.getElementById('chatVoiceRecTimer');
    if (el) el.textContent = formatRecTimer(Date.now() - voiceRecStartedAt);
  };
  tick();
  voiceRecTimerId = setInterval(tick, 250);
}

function stopVoiceRecording(send) {
  if (!voiceRecTimerId) return;
  clearInterval(voiceRecTimerId);
  voiceRecTimerId = null;
  const seconds = Math.max(1, Math.round((Date.now() - voiceRecStartedAt) / 1000));
  const bar = document.getElementById('chatVoiceRecordBar');
  if (bar) bar.style.display = 'none';
  const form = document.getElementById('chatSendForm');
  if (form) form.style.display = 'flex';
  if (send && AppState.activeChatPartner) {
    sendChatMessage(AppState.activeChatPartner, '🎤 Tin nhắn thoại', '', { kind: 'voice', voiceDuration: seconds });
  }
}

/* -------------------------------------------------------------------------- */
/* Voice & video calls                                                        */
/* -------------------------------------------------------------------------- */

function setCallStatus(text) {
  const el = document.getElementById('messengerCallStatusText');
  if (el) el.textContent = text;
}

function updateCallTimer() {
  if (!callState?.connected) return;
  const el = document.getElementById('messengerCallTimerText');
  if (el) el.textContent = formatRecTimer(Date.now() - callState.connected);
}

async function enableLocalCamera() {
  const video = document.getElementById('messengerLocalVideo');
  const fallback = document.getElementById('messengerSelfPipFallback');
  if (!navigator.mediaDevices?.getUserMedia || !callState) {
    if (video) video.style.display = 'none';
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    if (!callState) { stream.getTracks().forEach(t => t.stop()); return; }
    callState.localStream = stream;
    if (video) {
      video.srcObject = stream;
      video.style.display = 'block';
    }
    if (fallback) fallback.style.display = 'none';
  } catch (_) {
    if (video) video.style.display = 'none';
    if (fallback) fallback.style.display = 'flex';
    showToast('Không truy cập được camera — cuộc gọi vẫn tiếp tục với avatar.', 'info');
  }
}

function stopLocalCamera() {
  if (callState?.localStream) {
    callState.localStream.getTracks().forEach(t => t.stop());
    callState.localStream = null;
  }
  const video = document.getElementById('messengerLocalVideo');
  if (video) video.srcObject = null;
}

export async function startMessengerCall(partnerUsername, type = 'voice') {
  if (!AppState.currentUser || !partnerUsername || callState) return;
  const partner = AppState.socialBundle?.usersMap?.get(partnerUsername) || { username: partnerUsername, name: partnerUsername };

  callState = { partner: partnerUsername, type, startedAt: Date.now(), connected: 0, timerId: null, localStream: null, muted: false, cameraOff: type !== 'video' };

  const modal = document.getElementById('messengerCallModal');
  const card = document.getElementById('messengerCallCard');
  if (modal) modal.style.display = 'flex';
  card?.classList.toggle('video-mode', type === 'video');
  card?.classList.remove('connected');

  const nameEl = document.getElementById('messengerCallPartnerName');
  if (nameEl) nameEl.textContent = partner.name || partner.username;
  bindAvatar(document.getElementById('messengerCallAvatar'), partner);
  bindAvatar(document.getElementById('messengerSelfPipAvatar'), AppState.currentUser);

  const videoStage = document.getElementById('messengerCallVideoStage');
  if (videoStage) videoStage.style.display = type === 'video' ? 'block' : 'none';
  const voiceStage = document.getElementById('messengerCallVoiceStage');
  if (voiceStage) voiceStage.style.display = type === 'video' ? 'none' : 'flex';

  const timerEl = document.getElementById('messengerCallTimerText');
  if (timerEl) { timerEl.style.display = 'none'; timerEl.textContent = '00:00'; }
  setCallStatus(type === 'video' ? 'Đang gọi video...' : 'Đang gọi...');

  document.getElementById('messengerCallMuteBtn')?.classList.remove('muted-state');
  document.getElementById('messengerCallCameraBtn')?.classList.toggle('muted-state', type !== 'video');
  document.getElementById('messengerVideoPartnerLabel').textContent = 'Đang kết nối camera HD';
  refreshIcons();

  if (type === 'video') enableLocalCamera();

  // Simulate the other side picking up, then start the connected timer.
  callState.timerId = setTimeout(() => {
    if (!callState || callState.partner !== partnerUsername) return;
    callState.connected = Date.now();
    card?.classList.add('connected');
    setCallStatus(type === 'video' ? 'Đang gọi video' : 'Đang trong cuộc gọi');
    if (timerEl) timerEl.style.display = 'block';
    updateCallTimer();
    callState.timerId = setInterval(updateCallTimer, 1000);
  }, 2600);
}

export async function endMessengerCall() {
  if (!callState) return;
  const { partner, type, startedAt, connected, timerId, localStream } = callState;
  if (timerId) clearInterval(timerId);
  stopLocalCamera();
  if (localStream) localStream.getTracks().forEach(t => t.stop());
  callState = null;

  const modal = document.getElementById('messengerCallModal');
  if (modal) modal.style.display = 'none';

  const duration = connected ? Math.round((Date.now() - connected) / 1000) : 0;
  const label = type === 'video' ? '📹 Cuộc gọi video' : '📞 Cuộc gọi thoại';
  await sendChatMessage(partner, label, '', {
    kind: 'call',
    callType: type,
    callDuration: duration,
    callStartedAt: startedAt
  });
  showToast(duration ? `Đã kết thúc cuộc gọi · ${formatCallDuration(duration)}` : 'Đã hủy cuộc gọi');
}

function toggleCallMute() {
  if (!callState) return;
  callState.muted = !callState.muted;
  callState.localStream?.getAudioTracks().forEach(t => { t.enabled = !callState.muted; });
  document.getElementById('messengerCallMuteBtn')?.classList.toggle('muted-state', callState.muted);
}

function toggleCallCamera() {
  if (!callState) return;
  if (callState.type !== 'video') {
    // Upgrade a voice call to video on the fly.
    callState.type = 'video';
    callState.cameraOff = false;
    document.getElementById('messengerCallCard')?.classList.add('video-mode');
    const videoStage = document.getElementById('messengerCallVideoStage');
    if (videoStage) videoStage.style.display = 'block';
    const voiceStage = document.getElementById('messengerCallVoiceStage');
    if (voiceStage) voiceStage.style.display = 'none';
    enableLocalCamera();
    document.getElementById('messengerCallCameraBtn')?.classList.remove('muted-state');
    return;
  }
  callState.cameraOff = !callState.cameraOff;
  callState.localStream?.getVideoTracks().forEach(t => { t.enabled = !callState.cameraOff; });
  const fallback = document.getElementById('messengerSelfPipFallback');
  const video = document.getElementById('messengerLocalVideo');
  if (video) video.style.display = callState.cameraOff ? 'none' : 'block';
  if (fallback) fallback.style.display = callState.cameraOff ? 'flex' : 'none';
  document.getElementById('messengerCallCameraBtn')?.classList.toggle('muted-state', callState.cameraOff);
}

/* -------------------------------------------------------------------------- */
/* Delete conversation                                                        */
/* -------------------------------------------------------------------------- */

async function deleteActiveConversation() {
  const me = AppState.currentUser?.username;
  const partner = AppState.activeChatPartner;
  if (!me || !partner) return;
  if (!confirm('Xóa toàn bộ tin nhắn với người này? Hành động này không thể hoàn tác.')) return;
  await FirebaseService.remove(`Messages/${me}/${partner}`).catch(() => {});
  if (AppState.userMessages) delete AppState.userMessages[partner];
  if (AppState.activeChatStreamPath) {
    FirebaseService.unsubscribe(AppState.activeChatStreamPath);
    AppState.activeChatStreamPath = null;
  }
  AppState.activeChatPartner = null;
  document.getElementById('chatActiveContainer').style.display = 'none';
  document.getElementById('chatEmptyState').style.display = 'block';
  toggleChatInfoDrawer(false);
  renderChatConversationsList();
  renderMiniChatConversations();
  showToast('Đã xóa đoạn chat');
}

/* -------------------------------------------------------------------------- */
/* Listeners                                                                  */
/* -------------------------------------------------------------------------- */

export function initChatListeners() {
  const searchInput = document.getElementById('chatSearchInput');
  searchInput?.addEventListener('input', () => {
    const clearBtn = document.getElementById('chatSearchClearBtn');
    if (clearBtn) clearBtn.style.display = searchInput.value ? 'inline-flex' : 'none';
    renderChatConversationsList();
    if (document.getElementById('chatNewMsgPickerPanel')?.style.display !== 'none') {
      renderNewMessageCandidates();
    }
  });

  document.getElementById('chatSearchClearBtn')?.addEventListener('click', () => {
    if (searchInput) searchInput.value = '';
    document.getElementById('chatSearchClearBtn').style.display = 'none';
    renderChatConversationsList();
    renderNewMessageCandidates();
  });

  document.getElementById('chatFilterTabs')?.addEventListener('click', (e) => {
    const pill = e.target.closest('[data-chat-filter]');
    if (!pill) return;
    chatFilter = pill.dataset.chatFilter;
    document.querySelectorAll('#chatFilterTabs .chat-filter-pill').forEach(p => p.classList.toggle('active', p === pill));
    renderChatConversationsList();
  });

  document.getElementById('chatNewMessageBtn')?.addEventListener('click', () => toggleNewMessagePicker());
  document.getElementById('chatEmptyNewMsgBtn')?.addEventListener('click', () => toggleNewMessagePicker(true));
  document.getElementById('chatCloseNewMsgPickerBtn')?.addEventListener('click', () => toggleNewMessagePicker(false));

  document.getElementById('chatMobileBackBtn')?.addEventListener('click', () => {
    document.getElementById('chatSplitCard')?.classList.remove('mobile-chat-open');
  });

  document.getElementById('chatMinimizeBtn')?.addEventListener('click', () => {
    const partner = AppState.activeChatPartner;
    switchTab('feed');
    if (partner) openMiniChatWith(partner);
    else toggleMiniChat(true);
  });

  document.getElementById('viewActiveChatProfile')?.addEventListener('click', () => {
    if (AppState.activeChatPartner) {
      AppState.viewedProfileUsername = AppState.activeChatPartner;
      switchTab('profile');
    }
  });
  document.getElementById('activeChatHeaderUser')?.addEventListener('click', () => toggleChatInfoDrawer());

  // Header actions: calls, in-conversation search, info drawer
  document.getElementById('chatAudioCallBtn')?.addEventListener('click', () => {
    if (AppState.activeChatPartner) startMessengerCall(AppState.activeChatPartner, 'voice');
  });
  document.getElementById('chatVideoCallBtn')?.addEventListener('click', () => {
    if (AppState.activeChatPartner) startMessengerCall(AppState.activeChatPartner, 'video');
  });
  document.getElementById('chatInfoAudioCallBtn')?.addEventListener('click', () => {
    if (AppState.activeChatPartner) startMessengerCall(AppState.activeChatPartner, 'voice');
  });
  document.getElementById('chatInfoVideoCallBtn')?.addEventListener('click', () => {
    if (AppState.activeChatPartner) startMessengerCall(AppState.activeChatPartner, 'video');
  });

  document.getElementById('chatInfoToggleBtn')?.addEventListener('click', () => toggleChatInfoDrawer());

  document.getElementById('chatSearchInConvBtn')?.addEventListener('click', () => {
    const bar = document.getElementById('chatInConvSearchBar');
    if (!bar) return;
    const open = bar.style.display === 'none';
    bar.style.display = open ? 'flex' : 'none';
    document.getElementById('chatSearchInConvBtn')?.classList.toggle('active', open);
    if (open) document.getElementById('chatInConvSearchInput')?.focus({ preventScroll: true });
    else {
      chatSearchQuery = '';
      const input = document.getElementById('chatInConvSearchInput');
      if (input) input.value = '';
      if (AppState.activeChatPartner) {
        const node = AppState.userMessages?.[AppState.activeChatPartner];
        if (node) renderChatMessagesStream(node, AppState.activeChatPartner);
      }
    }
    refreshIcons();
  });

  document.getElementById('chatInConvSearchInput')?.addEventListener('input', (e) => {
    chatSearchQuery = e.target.value || '';
    const node = AppState.userMessages?.[AppState.activeChatPartner];
    if (node) renderChatMessagesStream(node, AppState.activeChatPartner);
    const firstHit = document.querySelector('#chatMessagesStream .chat-msg-row.search-hit');
    if (firstHit) scrollRowIntoChatStream(firstHit, 'smooth');
  });

  document.getElementById('chatInConvSearchCloseBtn')?.addEventListener('click', () => {
    document.getElementById('chatSearchInConvBtn')?.click();
  });

  // Theme & quick emoji customisation
  document.getElementById('chatThemeSwatches')?.addEventListener('click', (e) => {
    const swatch = e.target.closest('[data-theme-id]');
    if (!swatch || !AppState.activeChatPartner) return;
    setPartnerPref(AppState.activeChatPartner, { theme: swatch.dataset.themeId });
    applyChatTheme(AppState.activeChatPartner);
  });

  document.getElementById('chatQuickEmojiSwatches')?.addEventListener('click', (e) => {
    const choice = e.target.closest('[data-quick-emoji]');
    if (!choice || !AppState.activeChatPartner) return;
    setPartnerPref(AppState.activeChatPartner, { quickEmoji: choice.dataset.quickEmoji });
    document.querySelectorAll('#chatQuickEmojiSwatches .chat-quick-emoji-choice').forEach(b => b.classList.toggle('active', b === choice));
    const quickBtn = document.getElementById('chatQuickReactionBtn');
    if (quickBtn) quickBtn.textContent = choice.dataset.quickEmoji;
  });

  document.getElementById('chatDeleteConvBtn')?.addEventListener('click', () => deleteActiveConversation());

  // Composer
  document.getElementById('chatEmojiBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleEmojiPopover();
  });

  document.getElementById('chatEmojiPopover')?.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-emoji-tab]');
    if (!tab) return;
    document.querySelectorAll('.chat-emoji-tab').forEach(t => t.classList.toggle('active', t === tab));
    const showStickers = tab.dataset.emojiTab === 'stickers';
    document.getElementById('chatEmojiGrid').style.display = showStickers ? 'none' : 'grid';
    document.getElementById('chatStickerGrid').style.display = showStickers ? 'grid' : 'none';
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.chat-msg-react-tray') &&
        !e.target.closest('.chat-msg-more-menu') &&
        !e.target.closest('[data-act="react"]') &&
        !e.target.closest('[data-act="more"]')) {
      closeAllReactionTrays();
    }
    if (forwardTargetMsg && !e.target.closest('#chatForwardPopover') && !e.target.closest('[data-menu="forward"]')) {
      closeForwardPopover();
    }
    if (!emojiPopoverOpen) return;
    if (e.target.closest('#chatEmojiPopover') || e.target.closest('#chatEmojiBtn')) return;
    closeEmojiPopover();
  });

  document.getElementById('chatPinnedBannerJump')?.addEventListener('click', () => {
    const banner = document.getElementById('chatPinnedBanner');
    const pinnedId = banner?.dataset?.pinnedId;
    if (pinnedId) jumpToMessageInStream(pinnedId);
  });

  document.getElementById('chatUnpinBannerBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const partner = AppState.activeChatPartner;
    if (!partner) return;
    setPartnerPref(partner, { pinnedMsgId: '' });
    const thread = AppState.userMessages?.[partner];
    if (thread) renderChatMessagesStream(thread, partner);
    showToast('Đã bỏ ghim tin nhắn');
  });

  document.getElementById('chatCloseForwardBtn')?.addEventListener('click', () => closeForwardPopover());

  document.getElementById('chatQuickReactionBtn')?.addEventListener('click', () => {
    if (!AppState.activeChatPartner) return;
    const emoji = partnerPrefs(AppState.activeChatPartner).quickEmoji || '👍';
    sendChatMessage(AppState.activeChatPartner, emoji, '', { kind: 'sticker' });
  });

  document.getElementById('chatCancelReplyBtn')?.addEventListener('click', () => clearReplyTarget());

  document.getElementById('chatVoiceBtn')?.addEventListener('click', () => startVoiceRecording());
  document.getElementById('chatCancelVoiceBtn')?.addEventListener('click', () => stopVoiceRecording(false));
  document.getElementById('chatSendVoiceBtn')?.addEventListener('click', () => stopVoiceRecording(true));

  document.getElementById('chatSendForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('chatInputText');
    const text = input.value.trim();
    if (!text || !AppState.activeChatPartner) return;
    if (editingTarget) {
      closeEmojiPopover();
      await saveEditedMessage(text);
      return;
    }
    input.value = '';
    closeEmojiPopover();
    await sendChatMessage(AppState.activeChatPartner, text, '');
  });

  document.getElementById('chatImageInput')?.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file || !AppState.activeChatPartner) return;
    e.target.value = '';
    try {
      showToast('Đang gửi ảnh trong cuộc trò chuyện...');
      const mediaUrl = await FirebaseService.uploadMedia(file, 'chat', `${AppState.currentUser.username}_${Date.now()}`);
      await sendChatMessage(AppState.activeChatPartner, '', mediaUrl);
    } catch (err) {
      showToast('Lỗi gửi ảnh chat: ' + err.message, 'error');
    }
  });

  // Call modal controls
  document.getElementById('messengerCallHangupBtn')?.addEventListener('click', () => endMessengerCall());
  document.getElementById('messengerCallMuteBtn')?.addEventListener('click', () => toggleCallMute());
  document.getElementById('messengerCallCameraBtn')?.addEventListener('click', () => toggleCallCamera());
  document.getElementById('messengerCallSpeakerBtn')?.addEventListener('click', (e) => {
    e.currentTarget.classList.toggle('active');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (callState) endMessengerCall();
      closeAllReactionTrays();
      closeForwardPopover();
      if (editingTarget || replyTarget) clearReplyTarget();
    }
  });
}

// ============================================================================
// MODULE: REAL-TIME NOTIFICATIONS
// ============================================================================

export async function pushNotification(targetUsername, notiData) {
  if (!targetUsername || targetUsername === AppState.currentUser?.username) return;
  const id = `noti_${Date.now()}`;
  await FirebaseService.set(`Notifications/${targetUsername}/${id}`, {
    id,
    ...notiData,
    read: false,
    createdAt: formatNow()
  });
}

export function renderNotificationsBadgeAndList() {
  const entries = Object.values(AppState.notifications || {}).filter(Boolean);
  entries.sort((a, b) => FirebaseService.parseDateMs(b.createdAt) - FirebaseService.parseDateMs(a.createdAt));

  const unreadCount = entries.filter(n => !n.read).length;
  const badge = document.getElementById('unreadNotiBadge');
  if (badge) {
    badge.style.display = unreadCount > 0 ? 'inline-block' : 'none';
    badge.textContent = unreadCount;
  }
  const mobileBadge = document.getElementById('mobileUnreadNotiBadge');
  if (mobileBadge) {
    mobileBadge.style.display = unreadCount > 0 ? 'inline-block' : 'none';
    mobileBadge.textContent = unreadCount;
  }

  const stream = document.getElementById('notificationsStream');
  if (!stream) return;
  stream.innerHTML = '';

  if (entries.length === 0) {
    stream.innerHTML = `<div style="color: var(--text-muted); text-align: center; padding: 2rem;">Chưa có thông báo hoạt động nào.</div>`;
    return;
  }

  entries.forEach(n => {
    const item = document.createElement('div');
    item.style.cssText = `padding: 0.9rem 1.1rem; border-radius: 14px; display: flex; align-items: center; justify-content: space-between; cursor: pointer; border: 1px solid ${n.read ? 'var(--border-glass)' : 'rgba(82,59,224,0.45)'}; background: ${n.read ? 'rgba(148,163,184,0.06)' : 'rgba(82,59,224,0.14)'};`;
    item.innerHTML = `
      <div style="min-width: 0; flex: 1;">
        <div style="font-weight: 600; font-size: 0.9rem; overflow-wrap: anywhere;">${escapeHtml(n.message)}</div>
        <div style="font-size: 0.74rem; color: var(--text-muted); margin-top: 2px;">${escapeHtml(relativeTime(n.createdAt))}</div>
      </div>
      ${!n.read ? `<span style="width: 10px; height: 10px; border-radius: 50%; background: #C94EAC; flex-shrink: 0;"></span>` : ''}
    `;
    item.onclick = async () => {
      if (n.id) {
        await FirebaseService.update(`Notifications/${AppState.currentUser.username}/${n.id}`, { read: true });
      }
      if (n.type === 'message' && n.fromUser) {
        switchTab('messages');
        openChatWithUser(n.fromUser);
      } else if (n.fromUser) {
        AppState.viewedProfileUsername = n.fromUser;
        switchTab('profile');
      }
    };
    stream.appendChild(item);
  });

  const markAllBtn = document.getElementById('markAllNotificationsRead');
  if (markAllBtn) {
    markAllBtn.onclick = async () => {
      const me = AppState.currentUser.username;
      await Promise.all(entries.map(n => n.id ? FirebaseService.update(`Notifications/${me}/${n.id}`, { read: true }) : null));
      showToast('Đã đánh dấu tất cả là đã đọc', 'success');
    };
  }
}

// ============================================================================
// MODULE 1: REELS (9:16 VERTICAL SHORT VIDEOS - @Reels.png)
// ============================================================================

export let flyoutFilter = 'all';

export function initNotificationsFlyoutListeners() {
  document.getElementById('closeNotificationsFlyoutBtn')?.addEventListener('click', () => {
    toggleNotificationsFlyout(false);
  });

  document.getElementById('flyoutBackdrop')?.addEventListener('click', () => {
    toggleNotificationsFlyout(false);
  });

  // Close with Escape, and keep the drawer anchored to the sidebar on resize / collapse
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.getElementById('notificationsFlyoutDrawer')?.classList.contains('open')) {
      toggleNotificationsFlyout(false);
    }
  });
  window.addEventListener('resize', positionNotificationsFlyout);
  document.getElementById('sidebarCollapseBtn')?.addEventListener('click', () => {
    setTimeout(positionNotificationsFlyout, 300);
  });

  document.querySelectorAll('.flyout-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.flyout-tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      flyoutFilter = btn.dataset.filter || 'all';
      renderFlyoutNotifications();
    });
  });

  document.getElementById('flyoutMarkAllReadBtn')?.addEventListener('click', async () => {
    const me = AppState.currentUser?.username;
    if (!me) return;
    const notis = Object.values(AppState.notifications || {}).filter(Boolean);
    await Promise.all(notis.map(n => n.id ? FirebaseService.update(`Notifications/${me}/${n.id}`, { read: true }) : null));
    showToast('Đã đánh dấu tất cả thông báo là đã đọc', 'success');
    renderFlyoutNotifications();
  });
}

export function positionNotificationsFlyout() {
  const drawer = document.getElementById('notificationsFlyoutDrawer');
  const sidebar = document.getElementById('leftSidebar');
  if (!drawer) return;
  if (window.innerWidth < 768 || !sidebar) {
    drawer.style.left = '';
    return;
  }
  // Anchor the drawer exactly to the right edge of the (expanded or collapsed) left sidebar
  const rect = sidebar.getBoundingClientRect();
  drawer.style.left = `${Math.max(0, Math.round(rect.right + 8))}px`;
}

export function toggleNotificationsFlyout(forceOpen) {
  const drawer = document.getElementById('notificationsFlyoutDrawer');
  const backdrop = document.getElementById('flyoutBackdrop');
  if (!drawer) return;

  let isOpen = typeof forceOpen === 'boolean' ? forceOpen : !drawer.classList.contains('open');
  if (!AppState.currentUser) isOpen = false;

  if (isOpen) positionNotificationsFlyout();
  drawer.classList.toggle('open', isOpen);
  if (backdrop) backdrop.style.display = isOpen ? 'block' : 'none';
  document.getElementById('navNotificationsBtn')?.classList.toggle('active', isOpen);
  if (!isOpen) {
    // Restore the highlight of the currently active tab
    document.querySelectorAll('.nav-item').forEach(el => {
      if (el.dataset.tab) el.classList.toggle('active', el.dataset.tab === AppState.activeTab);
    });
  }

  if (isOpen) {
    renderFlyoutNotifications();
    refreshIcons();
  }
}

export function renderFlyoutNotifications() {
  const stream = document.getElementById('flyoutNotificationsStream');
  if (!stream || !AppState.currentUser) return;

  const entries = Object.values(AppState.notifications || {}).filter(Boolean);
  entries.sort((a, b) => FirebaseService.parseDateMs(b.createdAt) - FirebaseService.parseDateMs(a.createdAt));

  const filtered = flyoutFilter === 'unread' ? entries.filter(n => !n.read) : entries;

  stream.innerHTML = '';

  if (filtered.length === 0) {
    stream.innerHTML = `
      <div style="color: var(--text-muted); text-align: center; padding: 3.5rem 1rem;">
        <i data-lucide="bell-off" style="width: 42px; height: 42px; margin-bottom: 0.75rem; color: #523BE0;"></i>
        <div style="font-size: 0.95rem; font-weight: 700; color: var(--text-primary); margin-bottom: 0.25rem;">
          ${flyoutFilter === 'unread' ? 'Không có thông báo chưa đọc' : 'Chưa có thông báo nào'}
        </div>
        <div style="font-size: 0.78rem;">Các tương tác mới sẽ xuất hiện tại đây.</div>
      </div>
    `;
    refreshIcons();
    return;
  }

  // Time-based groupings (@Notification.png): "Hôm nay", "Tuần này", "Tháng này", "Trước đó"
  const now = Date.now();
  const groups = {
    today: { title: 'Hôm nay', items: [] },
    thisWeek: { title: 'Tuần này', items: [] },
    thisMonth: { title: 'Tháng này', items: [] },
    earlier: { title: 'Trước đó', items: [] }
  };

  filtered.forEach(n => {
    const diff = now - FirebaseService.parseDateMs(n.createdAt);
    const hours = diff / (1000 * 60 * 60);
    if (hours < 24) {
      groups.today.items.push(n);
    } else if (hours < 24 * 7) {
      groups.thisWeek.items.push(n);
    } else if (hours < 24 * 30) {
      groups.thisMonth.items.push(n);
    } else {
      groups.earlier.items.push(n);
    }
  });

  for (const group of Object.values(groups)) {
    if (group.items.length === 0) continue;

    const groupHeader = document.createElement('div');
    groupHeader.style.cssText = 'padding: 0.75rem 1.15rem 0.35rem; font-size: 0.86rem; font-weight: 800; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.04em;';
    groupHeader.textContent = group.title;
    stream.appendChild(groupHeader);

    group.items.forEach(n => {
      const fromUser = AppState.socialBundle?.usersMap?.get(n.fromUser) || { username: n.fromUser, name: n.fromUser };
      const isFollowing = AppState.socialBundle?.followingSet?.has(n.fromUser);
      const isFollowType = n.type === 'follow';

      const row = document.createElement('div');
      row.className = 'flyout-noti-row';
      row.style.cssText = `padding: 0.75rem 1.15rem; display: flex; align-items: center; justify-content: space-between; gap: 0.85rem; cursor: pointer; transition: background 0.15s ease; ${!n.read ? 'background: rgba(82,59,224,0.08);' : ''}`;

      row.innerHTML = `
        <div style="display: flex; align-items: center; gap: 0.75rem; min-width: 0; flex: 1;">
          <div style="position: relative; flex-shrink: 0;">
            <div class="avatar-ring" style="width: 42px; height: 42px;">
              <img class="avatar-img noti-avatar" style="width: 36px; height: 36px;" />
            </div>
            <span style="position: absolute; bottom: -2px; right: -2px; width: 18px; height: 18px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 0.65rem; background: ${n.type === 'like' ? '#f43f5e' : n.type === 'comment' ? '#38bdf8' : '#523BE0'}; color: #fff;">
              <i data-lucide="${n.type === 'like' ? 'heart' : n.type === 'comment' ? 'message-circle' : 'user-plus'}" style="width: 11px; height: 11px;"></i>
            </span>
          </div>

          <div style="min-width: 0; font-size: 0.86rem; line-height: 1.35;">
            <span style="font-weight: 700; color: var(--text-primary);">@${escapeHtml(fromUser.username)}</span>
            <span style="color: var(--text-secondary);"> ${escapeHtml(n.message || 'đã tương tác với bạn')}</span>
            <div style="font-size: 0.74rem; color: var(--text-muted); margin-top: 2px;">${escapeHtml(relativeTime(n.createdAt))}</div>
          </div>
        </div>

        ${isFollowType ? `
          <button type="button" class="noti-follow-back-btn ${isFollowing ? 'following' : ''}" style="flex-shrink: 0; padding: 0.35rem 0.85rem; font-size: 0.76rem; font-weight: 700; border-radius: 999px; border: none; cursor: pointer; background: ${isFollowing ? 'rgba(255,255,255,0.12)' : 'linear-gradient(135deg, #523BE0, #9D4EDD)'}; color: #fff;">
            ${isFollowing ? 'Đang theo dõi' : 'Theo dõi lại'}
          </button>
        ` : !n.read ? `
          <span style="width: 8px; height: 8px; border-radius: 50%; background: #C94EAC; flex-shrink: 0;"></span>
        ` : ''}
      `;

      bindAvatar(row.querySelector('.noti-avatar'), fromUser);

      row.querySelector('.noti-follow-back-btn')?.addEventListener('click', async (e) => {
        e.stopPropagation();
        await toggleFollowUser(fromUser.username);
        renderFlyoutNotifications();
      });

      row.addEventListener('click', async () => {
        if (n.id && !n.read) {
          await FirebaseService.update(`Notifications/${AppState.currentUser.username}/${n.id}`, { read: true });
        }
        toggleNotificationsFlyout(false);

        if (n.postId) {
          const targetPost = AppState.socialBundle?.posts?.find(p => p.id === n.postId);
          if (targetPost) openPostDetailModal(targetPost);
        } else if (fromUser.username) {
          AppState.viewedProfileUsername = fromUser.username;
          switchTab('profile');
        }
      });

      stream.appendChild(row);
    });
  }

  refreshIcons();
}

// ============================================================================
// MODULE 4: FLOATING QUICK MESSAGE DRAWER (@Home_1.png)
// ============================================================================

export let miniChatPartner = null;
export let miniChatOpen = false;
export let miniChatUnsub = null;

export function initMiniChatWidget() {
  const header = document.getElementById('miniChatHeader');
  const toggleBtn = document.getElementById('miniChatToggleBtn');
  const newBtn = document.getElementById('miniChatNewBtn');
  const searchInput = document.getElementById('miniChatSearchInput');
  const backBtn = document.getElementById('miniChatBackToConvListBtn');
  const expandBtn = document.getElementById('miniChatExpandToFullBtn');
  const sendForm = document.getElementById('miniChatSendForm');

  header?.addEventListener('click', (e) => {
    if (e.target.closest('#miniChatNewBtn')) return;
    toggleMiniChat();
  });

  toggleBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMiniChat();
  });

  newBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMiniChat(false);
    switchTab('messages');
    toggleNewMessagePicker(true);
  });

  document.getElementById('miniChatAudioCallBtn')?.addEventListener('click', () => {
    if (miniChatPartner) startMessengerCall(miniChatPartner, 'voice');
  });

  document.getElementById('miniChatVideoCallBtn')?.addEventListener('click', () => {
    if (miniChatPartner) startMessengerCall(miniChatPartner, 'video');
  });

  searchInput?.addEventListener('input', () => {
    renderMiniChatConversations();
  });

  backBtn?.addEventListener('click', () => {
    if (miniChatUnsub) {
      miniChatUnsub();
      miniChatUnsub = null;
    }
    miniChatPartner = null;
    document.getElementById('miniChatConvListTab').style.display = 'flex';
    document.getElementById('miniChatActiveTab').style.display = 'none';
    renderMiniChatConversations();
  });

  expandBtn?.addEventListener('click', () => {
    const partner = miniChatPartner;
    toggleMiniChat(false);
    switchTab('messages');
    if (partner) {
      openChatWithUser(partner);
    }
  });

  sendForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('miniChatInputText');
    const text = input?.value.trim();
    if (!text || !miniChatPartner) return;
    input.value = '';
    await sendChatMessage(miniChatPartner, text, '');
  });

  updateMiniChatBadge();
}

export function toggleMiniChat(forceOpen) {
  const widget = document.getElementById('miniChatWidget');
  const body = document.getElementById('miniChatBody');
  const toggleIcon = document.getElementById('miniChatToggleIcon');
  if (!widget || !body) return;

  miniChatOpen = typeof forceOpen === 'boolean' ? forceOpen : !miniChatOpen;
  if (!AppState.currentUser) miniChatOpen = false;

  document.body.classList.toggle('minichat-open', miniChatOpen);
  widget.classList.toggle('is-open', miniChatOpen);

  body.style.display = miniChatOpen ? 'flex' : 'none';
  if (toggleIcon) {
    toggleIcon.setAttribute('data-lucide', miniChatOpen ? 'chevron-down' : 'chevron-up');
    refreshIcons();
  }

  // Bind current user avatar
  if (AppState.currentUser) {
    bindAvatar(document.getElementById('miniChatUserAvatar'), AppState.currentUser);
  }

  if (miniChatOpen) {
    if (!miniChatPartner) {
      renderMiniChatConversations();
    }
  } else {
    updateMiniChatBadge();
  }
}

export function renderMiniChatConversations() {
  const list = document.getElementById('miniChatConvItems');
  if (!list || !AppState.currentUser) return;

  const q = (document.getElementById('miniChatSearchInput')?.value || '').trim().toLowerCase();
  const me = AppState.currentUser.username;
  list.innerHTML = '';

  const threads = partnerThreads().filter(({ partner }) => {
    if (AppState.socialBundle?.blockedSet?.has(partner)) return false;
    const u = AppState.socialBundle?.usersMap?.get(partner);
    if (q && !(partner.toLowerCase().includes(q) || (u?.name || '').toLowerCase().includes(q))) return false;
    return true;
  });

  if (threads.length === 0) {
    list.innerHTML = `<div style="color: var(--text-muted); font-size: 0.78rem; text-align: center; padding: 1.5rem;">${q ? 'Không tìm thấy cuộc trò chuyện.' : 'Chưa có cuộc trò chuyện nào.'}</div>`;
    return;
  }

  threads.forEach(({ partner, last }) => {
    const u = AppState.socialBundle?.usersMap?.get(partner) || { username: partner, name: partner };
    const unread = unreadCountFor(partner);
    const row = document.createElement('div');
    row.style.cssText = 'padding: 0.55rem 0.65rem; border-radius: 10px; display: flex; align-items: center; gap: 0.65rem; cursor: pointer; transition: background 0.15s ease;';
    row.innerHTML = `
      <div style="position: relative; flex-shrink: 0;">
        <div class="avatar-ring" style="width: 36px; height: 36px;">
          <img class="avatar-img mc-conv-avatar" style="width: 32px; height: 32px;" />
        </div>
        <span style="position: absolute; bottom: 0; right: 0; width: 9px; height: 9px; border-radius: 50%; background: #10b981; border: 2px solid #000;"></span>
      </div>
      <div style="min-width: 0; flex: 1;">
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.35rem;">
          <div style="font-weight: ${unread ? '800' : '700'}; font-size: 0.85rem; color: var(--text-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(u.name || u.username)}</div>
          <span style="font-size: 0.66rem; color: var(--text-muted); flex-shrink: 0;">${escapeHtml(relativeTime(last.Timestamp))}</span>
        </div>
        <div style="font-size: 0.73rem; color: ${unread ? 'var(--text-primary)' : 'var(--text-muted)'}; font-weight: ${unread ? '600' : '400'}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(previewOf(last, me))}</div>
      </div>
    `;

    bindAvatar(row.querySelector('.mc-conv-avatar'), u);

    row.addEventListener('mouseenter', () => { row.style.background = 'rgba(255,255,255,0.06)'; });
    row.addEventListener('mouseleave', () => { row.style.background = 'transparent'; });

    row.addEventListener('click', () => {
      openMiniChatWith(u.username);
    });

    list.appendChild(row);
  });
}

export function resetMiniChat() {
  if (miniChatUnsub) {
    try { miniChatUnsub(); } catch (_) { /* already unsubscribed */ }
    miniChatUnsub = null;
  }
  miniChatPartner = null;
  miniChatOpen = false;
  document.body.classList.remove('minichat-open');
  const widget = document.getElementById('miniChatWidget');
  if (widget) widget.classList.remove('is-open');
  const body = document.getElementById('miniChatBody');
  if (body) body.style.display = 'none';
  const convTab = document.getElementById('miniChatConvListTab');
  const activeTab = document.getElementById('miniChatActiveTab');
  if (convTab) convTab.style.display = 'flex';
  if (activeTab) activeTab.style.display = 'none';
  const stream = document.getElementById('miniChatMessagesStream');
  if (stream) stream.innerHTML = '';
  const search = document.getElementById('miniChatSearchInput');
  if (search) search.value = '';
  const icon = document.getElementById('miniChatToggleIcon');
  if (icon) icon.setAttribute('data-lucide', 'chevron-up');
  updateMiniChatBadge(0);
}

function renderMiniChatStream(data, partnerUsername, options = {}) {
  const stream = document.getElementById('miniChatMessagesStream');
  if (!stream || !AppState.currentUser) return;
  const me = AppState.currentUser.username;
  const prevScrollTop = stream.scrollTop;
  const wasEmpty = stream.childElementCount === 0;
  const nearBottom = wasEmpty || (stream.scrollHeight - prevScrollTop - stream.clientHeight < 100);
  const forceBottom = Boolean(options.forceBottom);
  stream.innerHTML = '';
  const messages = Object.values(data || {}).filter(msg => msg && typeof msg === 'object');
  messages.sort((a, b) => FirebaseService.parseDateMs(a.Timestamp || a.timestamp) - FirebaseService.parseDateMs(b.Timestamp || b.timestamp));

  if (messages.length === 0) {
    stream.innerHTML = `<div style="color: var(--text-muted); font-size: 0.78rem; text-align: center; padding: 2rem;">Bắt đầu trò chuyện với @${escapeHtml(partnerUsername)}! ✨</div>`;
    return;
  }

  messages.forEach(m => {
    const sender = m.Sender || m.sender || '';
    const isMine = sender === me;
    const media = m.MediaUrl || m.mediaUrl || '';
    const content = m.Content || m.content || '';
    const time = m.Timestamp || m.timestamp || '';
    const bubble = document.createElement('div');
    bubble.style.cssText = `max-width: 82%; padding: 0.5rem 0.8rem; border-radius: 14px; font-size: 0.82rem; line-height: 1.35; word-break: break-word; flex-shrink: 0; align-self: ${isMine ? 'flex-end' : 'flex-start'}; background: ${isMine ? 'linear-gradient(135deg, #523BE0, #9D4EDD)' : 'rgba(255,255,255,0.1)'}; color: #fff;`;
    bubble.innerHTML = `
      ${media ? `<img src="${escapeHtml(media)}" style="max-width: 100%; border-radius: 8px; margin-bottom: 0.35rem; display: block;" />` : ''}
      <div>${escapeHtml(content)}</div>
      <div style="font-size: 0.65rem; color: rgba(255,255,255,0.6); text-align: right; margin-top: 2px;">${escapeHtml(relativeTime(time))}</div>
    `;
    stream.appendChild(bubble);
  });

  if (forceBottom || nearBottom) {
    stream.scrollTop = stream.scrollHeight;
  } else {
    stream.scrollTop = prevScrollTop;
  }
}

export function openMiniChatWith(partnerUsername) {
  if (!AppState.currentUser || !partnerUsername) return;
  miniChatPartner = partnerUsername;
  const partner = AppState.socialBundle?.usersMap?.get(partnerUsername) || { username: partnerUsername, name: partnerUsername };

  if (!miniChatOpen) toggleMiniChat(true);

  const convTab = document.getElementById('miniChatConvListTab');
  const activeTab = document.getElementById('miniChatActiveTab');
  if (convTab) convTab.style.display = 'none';
  if (activeTab) activeTab.style.display = 'flex';

  const activeNameEl = document.getElementById('miniChatActiveName');
  if (activeNameEl) activeNameEl.textContent = partner.name || partner.username;
  bindAvatar(document.getElementById('miniChatActiveAvatar'), partner);

  const me = AppState.currentUser.username;

  // Clear unread message notifications from this partner
  const notis = Object.values(AppState.notifications || {}).filter(n => n && n.type === 'message' && n.fromUser === partnerUsername && !n.read);
  if (notis.length > 0) {
    Promise.all(notis.map(n => n.id ? FirebaseService.update(`Notifications/${me}/${n.id}`, { read: true }) : null))
      .then(() => {
        notis.forEach(n => { n.read = true; });
        updateMiniChatBadge();
        renderNotificationsBadgeAndList();
      })
      .catch(() => {});
  } else {
    updateMiniChatBadge();
  }

  const stream = document.getElementById('miniChatMessagesStream');
  const existing = AppState.userMessages?.[partnerUsername];
  if (existing && typeof existing === 'object' && Object.keys(existing).length > 0) {
    renderMiniChatStream(existing, partnerUsername, { forceBottom: true });
  } else if (stream) {
    stream.innerHTML = `<div style="color: var(--text-muted); text-align: center; font-size: 0.78rem; padding: 1rem;">Đang tải tin nhắn...</div>`;
  }

  if (miniChatUnsub) miniChatUnsub();

  let initialMiniLoad = true;
  miniChatUnsub = FirebaseService.subscribe(`Messages/${me}/${partnerUsername}`, (data) => {
    if (data && typeof data === 'object') {
      AppState.userMessages = AppState.userMessages || {};
      AppState.userMessages[partnerUsername] = data;
    }
    renderMiniChatStream(data || {}, partnerUsername, { forceBottom: initialMiniLoad });
    initialMiniLoad = false;
  }, 2000);

  document.getElementById('miniChatInputText')?.focus({ preventScroll: true });
}

export function updateMiniChatBadge(forcedCount) {
  const badge = document.getElementById('miniChatBadge');
  if (!badge) return;

  if (!AppState.currentUser) {
    badge.textContent = '0';
    badge.setAttribute('data-count', '0');
    badge.classList.add('is-hidden');
    badge.style.display = 'none';
    return;
  }

  let count = 0;
  if (typeof forcedCount === 'number') {
    count = Math.max(0, Math.floor(forcedCount));
  } else {
    // Count unread message notifications
    const notis = Object.values(AppState.notifications || {});
    const unreadMessageNotis = notis.filter(n => n && n.type === 'message' && !n.read);
    count = unreadMessageNotis.length;
  }

  // Zero-suppression: When count is 0 or empty, never display badge
  const navMsgBadge = document.getElementById('unreadMsgBadge');
  if (count <= 0) {
    badge.textContent = '0';
    badge.setAttribute('data-count', '0');
    badge.classList.add('is-hidden');
    badge.style.display = 'none';
    if (navMsgBadge) navMsgBadge.style.display = 'none';
  } else {
    const displayVal = count > 99 ? '99+' : String(count);
    badge.textContent = displayVal;
    badge.setAttribute('data-count', String(count));
    badge.classList.remove('is-hidden');
    badge.style.removeProperty('display');
    if (navMsgBadge) {
      navMsgBadge.textContent = displayVal;
      navMsgBadge.style.display = 'inline-block';
    }
  }
}

// ============================================================================
// MODULE 5: 3-STEP CREATE POST & VIDEO MODAL (@Create_post.png, @Create_post_1.png, @Create_post_2.png)
// ============================================================================
