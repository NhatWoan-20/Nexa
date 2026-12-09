/**
 * Nexa — Authentication, Registration, Password Recovery & Quick Login Module
 */

import { FirebaseService } from '../backend-service.js';
import { AppState, StoryAudioEngine } from '../core/state.js';
import { refreshIcons, showToast, loginRateLimiter } from '../core/dom-utils.js';
import { applySidebarState, enterMainApp } from './navigation.js';
import { toggleNotificationsFlyout, resetMiniChat } from './messenger.js';
import { closeCreatePostModal } from './post-composer.js';

export function performLogout() {
  const popover = document.getElementById('userAccountPopover');
  if (popover) popover.style.display = 'none';
  const modalRoot = document.getElementById('modalContainer');
  if (modalRoot) modalRoot.innerHTML = '';
  localStorage.removeItem('nexa_user');
  FirebaseService.clearAuthToken?.();
  AppState.currentUser = null;
  showToast('Đã đăng xuất khỏi tài khoản thành công 👋', 'info');
  showAuthScreen();
}

export function showAuthScreen() {
  if (typeof AppState.storyViewerCleanup === 'function') {
    AppState.storyViewerCleanup();
  }
  StoryAudioEngine.stop();
  FirebaseService.unsubscribeAll();
  AppState.activeChatPartner = null;
  AppState.activeChatStreamPath = null;
  const chatEmpty = document.getElementById('chatEmptyState');
  const chatActive = document.getElementById('chatActiveContainer');
  const chatStream = document.getElementById('chatMessagesStream');
  if (chatEmpty) chatEmpty.style.display = 'block';
  if (chatActive) chatActive.style.display = 'none';
  if (chatStream) chatStream.innerHTML = '';

  // Reset main-app overlays so they never leak onto the Login / Signup screens
  if (typeof toggleNotificationsFlyout === 'function') toggleNotificationsFlyout(false);
  if (typeof resetMiniChat === 'function') resetMiniChat();
  if (typeof closeCreatePostModal === 'function') {
    try { closeCreatePostModal(); } catch (_) { /* modal not initialised */ }
  }
  document.body.classList.remove('app-authenticated');

  // Reset toolbar sidebar state so initial login always starts in full/expanded state
  applySidebarState(false);
  localStorage.setItem('nexa_sidebar_collapsed', 'false');

  document.getElementById('mainApp').style.display = 'none';
  document.getElementById('authScreen').style.display = 'flex';
  refreshIcons();
}

export function switchAuthMode(mode) {
  const tabLogin = document.getElementById('authTabLogin');
  const tabSignup = document.getElementById('authTabSignup');
  const loginForm = document.getElementById('loginForm');
  const signupForm = document.getElementById('signupForm');
  const titleEl = document.getElementById('authFormTitle');
  const subtitleEl = document.getElementById('authFormSubtitle');

  if (mode === 'signup') {
    tabSignup.className = 'btn-gradient';
    tabLogin.className = 'btn-secondary';
    tabLogin.style.border = 'none';
    loginForm.style.display = 'none';
    signupForm.style.display = 'flex';
    if (titleEl) titleEl.textContent = 'Tạo tài khoản mới ✨';
    if (subtitleEl) subtitleEl.textContent = 'Tham gia cộng đồng trẻ trung Nexa hoàn toàn miễn phí';
  } else {
    tabLogin.className = 'btn-gradient';
    tabSignup.className = 'btn-secondary';
    tabSignup.style.border = 'none';
    signupForm.style.display = 'none';
    loginForm.style.display = 'flex';
    if (titleEl) titleEl.textContent = 'Chào mừng trở lại! 👋';
    if (subtitleEl) subtitleEl.textContent = 'Đăng nhập để tiếp tục kết nối cùng bạn bè trên Nexa';
  }
  refreshIcons();
}

export function initAuthListeners() {
  const tabLogin = document.getElementById('authTabLogin');
  const tabSignup = document.getElementById('authTabSignup');
  const loginForm = document.getElementById('loginForm');
  const signupForm = document.getElementById('signupForm');

  tabLogin?.addEventListener('click', () => switchAuthMode('login'));
  tabSignup?.addEventListener('click', () => switchAuthMode('signup'));

  // Password visibility toggles
  document.getElementById('toggleLoginPassword')?.addEventListener('click', () => {
    const input = document.getElementById('loginPassword');
    if (input) input.type = input.type === 'password' ? 'text' : 'password';
  });

  document.getElementById('toggleSignupPassword')?.addEventListener('click', () => {
    const input = document.getElementById('signupPassword');
    if (input) input.type = input.type === 'password' ? 'text' : 'password';
  });

  // 1-Click Demo Account Login
  document.querySelectorAll('.demo-user-chip').forEach(btn => {
    btn.addEventListener('click', async () => {
      const demoUsername = btn.dataset.demoUser;
      if (!demoUsername) return;
      try {
        showToast(`Đang đăng nhập nhanh tài khoản @${demoUsername}...`);
        const result = await FirebaseService.demoLogin(demoUsername);
        const user = result.user || { username: demoUsername, name: demoUsername };
        showToast(`Chào mừng ${user.name || user.username}! ✨`, 'success');
        await enterMainApp(user);
      } catch (err) {
        showToast('Lỗi đăng nhập tài khoản mẫu: ' + err.message, 'error');
      }
    });
  });

  // Standard Login (Supports Username OR Email) with server-side scrypt check & rate limiting
  loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const now = Date.now();
    if (now < loginRateLimiter.lockedUntil) {
      const waitSec = Math.ceil((loginRateLimiter.lockedUntil - now) / 1000);
      showToast(`Tạm khóa đăng nhập do nhập sai nhiều lần. Vui lòng thử lại sau ${waitSec}s!`, 'error');
      return;
    }

    const rawIdentifier = document.getElementById('loginUsername').value.trim().replace(/^@/, '');
    const password = document.getElementById('loginPassword').value;
    if (!rawIdentifier || !password) return;

    const submitBtn = document.getElementById('loginSubmitBtn');
    if (submitBtn) submitBtn.disabled = true;

    try {
      const result = await FirebaseService.login(rawIdentifier, password);
      loginRateLimiter.attempts = 0;
      loginRateLimiter.lockedUntil = 0;
      showToast(`Chào mừng trở lại, ${result.user.name || result.user.username}! ✨`, 'success');
      await enterMainApp(result.user);
    } catch (err) {
      if (err.status === 429 && err.retryAfter) {
        loginRateLimiter.lockedUntil = Date.now() + (err.retryAfter * 1000);
        showToast(`Tài khoản tạm khóa do nhập sai nhiều lần. Vui lòng thử lại sau ${err.retryAfter}s!`, 'error');
      } else {
        loginRateLimiter.attempts += 1;
        if (loginRateLimiter.attempts >= 5) {
          loginRateLimiter.lockedUntil = Date.now() + 30000;
          loginRateLimiter.attempts = 0;
        }
        showToast(err.message || 'Tài khoản hoặc mật khẩu không chính xác!', 'error');
      }
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  // Standard Sign Up
  signupForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fullName = document.getElementById('signupFullName').value.trim();
    const rawUsername = document.getElementById('signupUsername').value.trim().replace(/^@/, '').replace(/\s+/g, '_');
    const email = document.getElementById('signupEmail').value.trim();
    const gender = document.getElementById('signupGender')?.value || 'Khác';
    const password = document.getElementById('signupPassword').value;
    const confirmPassword = document.getElementById('signupConfirmPassword').value;

    if (!/^[a-zA-Z0-9_]{3,25}$/.test(rawUsername)) {
      showToast('Username chỉ gồm chữ cái không dấu, số hoặc dấu gạch dưới (3-25 ký tự)!', 'error');
      return;
    }
    if (password.length < 6) {
      showToast('Mật khẩu phải có ít nhất 6 ký tự!', 'error');
      return;
    }
    if (password !== confirmPassword) {
      showToast('Mật khẩu xác nhận không khớp!', 'error');
      return;
    }

    const submitBtn = document.getElementById('signupSubmitBtn');
    if (submitBtn) submitBtn.disabled = true;

    try {
      const result = await FirebaseService.register({
        username: rawUsername,
        name: fullName,
        email,
        password,
        gender
      });
      showToast('Tạo tài khoản thành công! Đang đăng nhập... 🎉', 'success');
      await enterMainApp(result.user);
    } catch (err) {
      showToast(err.message || 'Không thể đăng ký tài khoản!', 'error');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  // Forgot Password Modal
  document.getElementById('forgotPasswordLink')?.addEventListener('click', (e) => {
    e.preventDefault();
    openForgotPasswordModal();
  });

  // Google Quick Login Modal
  document.getElementById('googleLoginBtn')?.addEventListener('click', () => {
    openGoogleQuickLoginModal();
  });
}

export function openForgotPasswordModal() {
  const modalRoot = document.getElementById('modalContainer');
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="forgotModalBackdrop">
      <div class="glass-card" style="width: 100%; max-width: 430px; padding: 1.75rem;">
        <h3 style="font-size: 1.25rem; font-weight: 800; margin-bottom: 0.4rem;" class="text-gradient">Khôi phục mật khẩu 🔐</h3>
        <p style="color: var(--text-secondary); font-size: 0.85rem; margin-bottom: 1.2rem;">
          Xác nhận Username và Email đã đăng ký để đặt lại mật khẩu mới.
        </p>
        <form id="forgotResetForm" style="display: flex; flex-direction: column; gap: 0.85rem;">
          <input id="fpUsername" type="text" class="input-modern" placeholder="Username của bạn (vd: minhanh_design)" required />
          <input id="fpEmail" type="email" class="input-modern" placeholder="Email đã đăng ký" required />
          <input id="fpNewPass" type="password" class="input-modern" placeholder="Mật khẩu mới (tối thiểu 6 ký tự)" required />
          <div style="display: flex; justify-content: flex-end; gap: 0.65rem; margin-top: 0.5rem;">
            <button type="button" id="cancelForgotModal" class="btn-secondary">Hủy</button>
            <button type="submit" class="btn-gradient">Đặt lại mật khẩu</button>
          </div>
        </form>
      </div>
    </div>
  `;

  document.getElementById('cancelForgotModal').onclick = () => { modalRoot.innerHTML = ''; };
  document.getElementById('forgotResetForm').onsubmit = async (e) => {
    e.preventDefault();
    const uname = document.getElementById('fpUsername').value.trim().replace(/^@/, '');
    const email = document.getElementById('fpEmail').value.trim().toLowerCase();
    const newPass = document.getElementById('fpNewPass').value;

    if (newPass.length < 6) {
      showToast('Mật khẩu mới phải từ 6 ký tự trở lên', 'error');
      return;
    }

    try {
      await FirebaseService.resetPassword(uname, email, newPass);
      modalRoot.innerHTML = '';
      showToast('Đặt lại mật khẩu thành công! Bạn có thể đăng nhập ngay 🎉', 'success');
    } catch (err) {
      showToast(err.message || 'Lỗi đặt lại mật khẩu!', 'error');
    }
  };
}

export function openGoogleQuickLoginModal() {
  const modalRoot = document.getElementById('modalContainer');
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="googleModalBackdrop">
      <div class="glass-card" style="width: 100%; max-width: 430px; padding: 1.75rem;">
        <h3 style="font-size: 1.25rem; font-weight: 800; margin-bottom: 0.4rem;" class="text-gradient">Đăng nhập nhanh với Google</h3>
        <p style="color: var(--text-secondary); font-size: 0.86rem; margin-bottom: 1.2rem;">
          Nhập địa chỉ Gmail của bạn để đồng bộ hoặc tự động tạo hồ sơ trên hệ thống đám mây <b>Nexa Cloud</b>.
        </p>
        <form id="googleQuickForm" style="display: flex; flex-direction: column; gap: 0.9rem;">
          <input id="googleEmailInput" type="email" class="input-modern" placeholder="ten.cua.ban@gmail.com" required />
          <input id="googleNameInput" type="text" class="input-modern" placeholder="Tên hiển thị (VD: Nguyễn Minh Anh)" required />
          <div style="display: flex; gap: 0.75rem; justify-content: flex-end; margin-top: 0.5rem;">
            <button type="button" id="cancelGoogleModal" class="btn-secondary">Hủy</button>
            <button type="submit" class="btn-gradient">Tiếp tục</button>
          </div>
        </form>
      </div>
    </div>
  `;

  document.getElementById('cancelGoogleModal').onclick = () => { modalRoot.innerHTML = ''; };
  document.getElementById('googleQuickForm').onsubmit = async (e) => {
    e.preventDefault();
    const email = document.getElementById('googleEmailInput').value.trim().toLowerCase();
    const displayName = document.getElementById('googleNameInput').value.trim();
    const username = email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '_');

    try {
      let user = null;
      try {
        const reg = await FirebaseService.register({
          username,
          name: displayName || username,
          email,
          password: `google_oauth_${email}_nexa`,
          gender: 'Khác',
          bio: 'Đăng nhập qua Google trên Nexa ✨'
        });
        user = reg.user;
      } catch (err) {
        if (err.status === 409 || (err.message && err.message.includes('đã tồn tại'))) {
          const logged = await FirebaseService.login(username, `google_oauth_${email}_nexa`).catch(() => null);
          if (logged) user = logged.user;
          else {
            const demo = await FirebaseService.demoLogin(username).catch(() => null);
            if (demo) user = demo.user;
          }
        } else {
          throw err;
        }
      }

      if (user) {
        modalRoot.innerHTML = '';
        showToast(`Xin chào ${user.name || user.username}! ✨`, 'success');
        await enterMainApp(user);
      } else {
        showToast('Không thể xác thực tài khoản Google!', 'error');
      }
    } catch (err) {
      showToast('Lỗi đăng nhập Google: ' + err.message, 'error');
    }
  };
}

// ============================================================================
// MAIN APP LIFECYCLE & NAVIGATION
// ============================================================================
