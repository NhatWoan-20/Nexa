# Modern Tactile & Bespoke Iris UI/UX Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform the Nexa interface from a generic AI-generated aesthetic (floating orbs, 3-stop purple gradients, muddy glassmorphism, marketing buzzwords) into a handcrafted, tactile, production-grade social media design system with a custom vector Nexa logo, Obsidian/Iris palette, WCAG AAA accessibility, and human copywriting.

**Architecture:** Pure CSS design token overhaul in `WebApp/css/base/tokens.css` cascading through layout and component sheets; custom continuous-ribbon geometric SVG logo replacement in `WebApp/index.html` and utilities; semantic copywriting and tactile form/card refinements across `WebApp/index.html`, `auth.css`, `feed-posts.css`, and `app-shell.css`.

**Tech Stack:** Vanilla CSS3 (Custom Properties, Flexbox, CSS Grid), HTML5, SVG, Vanilla ES Modules, zero-build client runtime.

**Spec:** [docs/superpowers/specs/2026-12-08-ui-redesign-design.md](docs/superpowers/specs/2026-12-08-ui-redesign-design.md)

## Global Constraints
- Zero build tools: Frontend runs directly in browser via ES Modules and native CSS `@import`.
- Non-destructive to JavaScript logic: Do not alter DOM IDs, data attributes (`data-tab`, `data-action`, `data-lucide`), or event listener bindings in `WebApp/js/`.
- Color Contrast: Minimum 4.5:1 for body copy and 3:1 for interactive controls under both dark and light modes.
- Motion Accessibility: Respect `prefers-reduced-motion: reduce` on all transitions and ambient elements.
- Viewport Responsiveness: Fluid layout from 320px mobile to 1920px ultrawide displays.

## Review Focus
1. **Light/Dark Theme Switching**: Switching from `theme-dark` to `theme-light` must retain legible contrast on all cards, inputs, and text without unstyled purple borders or white-on-white text.
2. **Reduced Motion**: When user enables reduced motion, all animations (`tabViewFadeIn`, transitions, hover shifts) must gracefully disable or snap without disorientation.
3. **Logo Scalability**: Custom SVG Nexa mark must render crisply without pixelation or clipping across 34px (mobile), 42px (sidebar), 56px (hero), and 64px (favicon).
4. **Interactive Focus Indicators**: All buttons, inputs, and interactive tabs must show a clear 2px Iris focus ring (`--border-focus`) for keyboard navigation.
5. **No Layout Shift on Hover**: Navigation items and buttons must not cause micro-jitter or sibling element reflow on hover or active states.

---

### Task 1: Design Tokens & Palette Modernization

**Files:**
- Modify: `WebApp/css/base/tokens.css`

**Interfaces:**
- Produces: CSS variables `--bg-canvas`, `--bg-subtle`, `--surface-card`, `--surface-hover`, `--surface-elevated`, `--border-hairline`, `--border-subtle`, `--border-focus`, `--brand-primary`, `--brand-coral`, `--shadow-card`, `--shadow-popover`. Backward-compatible aliases for `--bg-primary`, `--bg-secondary`, `--surface-glass`, `--grad-primary`, etc.

- [ ] **Step 1: Check existing token definitions**
Read `WebApp/css/base/tokens.css:1-100` and identify all color tokens, gradient variables, and animation declarations to be modernized.

- [ ] **Step 2: Update token variables in `WebApp/css/base/tokens.css`**
Update `:root` and `body.theme-light` token blocks with the Modern Tactile & Bespoke Iris design system:
  - Canvas & surfaces: `#0b0e14`, `#131822`, `#1a2230`, `#222c3e` (Light: `#f8fafc`, `#ffffff`, `#f1f5f9`).
  - Borders: hairline `rgba(255, 255, 255, 0.07)`, subtle `rgba(255, 255, 255, 0.12)`, focus `#6366f1`.
  - Brand accents: Electric Iris `#6366f1`, Warm Coral `#f43f5e`, Emerald `#10b981`.
  - Gradient aliases: map `--grad-primary` to a refined two-stop Iris-to-Indigo gradient (`linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)`) and `--grad-warm` to Iris-to-Coral (`linear-gradient(135deg, #6366f1 0%, #f43f5e 100%)`).
  - Shadows: replace fuzzy purple glow (`--shadow-glow`) with crisp tactile elevation shadows (`--shadow-sm`, `--shadow-card`, `--shadow-popover`).

- [ ] **Step 3: Replace floating orbs with static ambient canvas**
In `WebApp/css/base/tokens.css`, replace `.bg-orb` and `@keyframes floatOrb` with a quiet, performant static ambient canvas vignette (`.bg-mesh` with subtle radial vignette, no infinite GPU keyframes).

- [ ] **Step 4: Verify CSS syntax and token validity**
Verify with `node -e "const fs = require('fs'); const css = fs.readFileSync('WebApp/css/base/tokens.css', 'utf8'); console.log('Tokens CSS loaded, length:', css.length);"`

- [ ] **Step 5: Commit changes**
```bash
git add WebApp/css/base/tokens.css
git commit -m "style: modernize design tokens with Modern Tactile and Bespoke Iris palette"
```

---

### Task 2: Custom Vector Nexa Logo & Brand Identity

**Files:**
- Modify: `WebApp/index.html` (Favicon & 3 inline SVG instances)
- Modify: `WebApp/css/base/utilities.css` (`.nexa-logo-badge`)

**Interfaces:**
- Produces: Bespoke geometric folded-ribbon `N` logo SVG mark with Electric Iris / Indigo fold, dynamic upward bridge, and Warm Coral focal dot.

- [ ] **Step 1: Design the custom SVG Nexa geometry**
Construct the folded-ribbon vector logo SVG (viewBox `0 0 64 64`):
  - Left vertical stem: `<path d="M16 14H24V50H16V14Z" fill="url(#nexaLogoStem)" />` with deep indigo gradient.
  - Dynamic diagonal bridge: `<path d="M24 14L44 42V50L24 22V14Z" fill="url(#nexaLogoBridge)" />` with Electric Iris light transmission gradient.
  - Right vertical stem: `<path d="M40 14H48V50H40V14Z" fill="url(#nexaLogoRight)" />`.
  - Nexus spark focal point: `<circle cx="48" cy="14" r="5" fill="#f43f5e" />` (Warm Coral connection spark).

- [ ] **Step 2: Update favicon in `WebApp/index.html`**
Replace the generic data URI favicon in `WebApp/index.html:7` with the new bespoke Nexa vector SVG.

- [ ] **Step 3: Update inline SVG logo in `WebApp/index.html`**
Replace the 3 inline SVG logo badges:
  - Auth hero showcase badge (line ~41)
  - Mobile top-bar badge (line ~250)
  - Desktop sidebar header badge (line ~293)

- [ ] **Step 4: Update `.nexa-logo-badge` in `WebApp/css/base/utilities.css`**
Replace the heavy purple drop-shadow and rotation jitter with a refined tactile container: crisp 1px hairline border, subtle dark surface backdrop, and gentle 1.02 scale on hover.

- [ ] **Step 5: Verify logo rendering**
Verify HTML integrity and check that all SVG tags are properly closed and valid XML.

- [ ] **Step 6: Commit changes**
```bash
git add WebApp/index.html WebApp/css/base/utilities.css
git commit -m "feat(brand): implement bespoke geometric Nexa vector logo and favicon"
```

---

### Task 3: Tactile Utilities, Buttons, Inputs & Micro-Interactions

**Files:**
- Modify: `WebApp/css/base/utilities.css`
- Modify: `WebApp/css/base/polish-animations.css`

**Interfaces:**
- Consumes: Design tokens from `WebApp/css/base/tokens.css`.
- Produces: Updated styles for `.btn-gradient`, `.btn-secondary`, `.input-modern`, `.nav-item`, `.avatar-ring`, `.skeleton-shimmer`.

- [ ] **Step 1: Modernize buttons in `WebApp/css/base/utilities.css`**
  - `.btn-gradient`: Change from neon purple glow to tactile Electric Iris (`background: var(--brand-primary); box-shadow: 0 1px 2px rgba(0,0,0,0.2), inset 0 1px 0 rgba(255,255,255,0.15)`). On hover: subtle brightness shift, zero blurry neon glow.
  - `.btn-secondary`: Crisp tactile slate background (`background: var(--surface-hover); border: 1px solid var(--border-subtle)`).

- [ ] **Step 2: Modernize inputs and focus rings**
  - `.input-modern`: Crisp 1px border (`var(--border-subtle)`), tactile dark fill (`var(--surface-card)`), and high-contrast text (`var(--text-primary)`).
  - Focus state: Outline in Electric Iris (`#6366f1`), 2px solid with 1px offset, fully accessible for keyboard navigation.

- [ ] **Step 3: Modernize navigation items (`.nav-item`)**
  - Replace full gradient fill with Modern Tactile active state: subtle background fill (`var(--brand-subtle)`), crisp Electric Iris left border pill, and bold text (`font-weight: 700; color: var(--text-primary)`).

- [ ] **Step 4: Update story rings and avatar borders**
  - `.avatar-ring`: Clean, refined 2.5px ring with Iris-to-Coral gradient for active stories, and muted slate border (`var(--border-subtle)`) for viewed stories.

- [ ] **Step 5: Polish animations and accessibility in `WebApp/css/base/polish-animations.css`**
  - Ensure all animations use `prefers-reduced-motion: reduce` media query.
  - Update `.skeleton-shimmer` with tactile neutral iris tones instead of bright purple.

- [ ] **Step 6: Verify CSS syntax**
Check CSS validity and ensure no broken braces or invalid selectors.

- [ ] **Step 7: Commit changes**
```bash
git add WebApp/css/base/utilities.css WebApp/css/base/polish-animations.css
git commit -m "style: refine buttons, inputs, nav items, and tactile micro-interactions"
```

---

### Task 4: Auth Split-Screen Modernization & Human Copywriting

**Files:**
- Modify: `WebApp/index.html` (Auth screen section, lines 28-150)
- Modify: `WebApp/css/components/auth.css`

**Interfaces:**
- Consumes: Custom Nexa logo and modern tactile tokens.
- Produces: Human-centered auth hero showcase, clean feature highlight cards, and refined login/signup forms.

- [ ] **Step 1: Rewrite hero copy and feature cards in `WebApp/index.html`**
  - Replace AI marketing buzzword badge ("SIÊU ỨNG DỤNG MẠNG XÃ HỘI · NEXA") with clear brand badge ("Mạng xã hội đa phương tiện · Nexa").
  - Replace tagline with natural, conversational copy: "Kết nối và sẻ chia những khoảnh khắc chân thực".
  - Refine hero description to focus on user experience rather than database specs: "Không gian chia sẻ hình ảnh, tin 24h, video ngắn Reels và trò chuyện thời gian thực cùng bạn bè."
  - Update the 4 feature cards:
    1. "Bảng tin & Tin 24h" — "Chia sẻ bài viết, album ảnh và khoảnh khắc trong ngày."
    2. "Video ngắn Reels" — "Khám phá video thịnh hành với trải nghiệm cuộn mượt mà."
    3. "Trò chuyện trực tuyến" — "Nhắn tin và giữ liên lạc tức thì mọi lúc mọi nơi."
    4. "Bảo mật & Đơn giản" — "Đăng nhập an toàn, bảo vệ dữ liệu cá nhân."

- [ ] **Step 2: Modernize auth card styling in `WebApp/css/components/auth.css`**
  - `.auth-split-shell`: Crisp 1px hairline border, tactile card surface, clean 20px radius.
  - `.auth-hero-panel`: Replace rainbow animated gradient with subtle deep iris-slate mesh, refined typography, and tactile feature pill cards.
  - `.auth-form-panel`: Clean background with high contrast, refined form inputs, and clear CTA buttons.

- [ ] **Step 3: Verify auth screen responsiveness**
Check breakpoint styling at 920px (stacked layout) and 480px (mobile compact) to ensure zero horizontal scroll or clipped text.

- [ ] **Step 4: Commit changes**
```bash
git add WebApp/index.html WebApp/css/components/auth.css
git commit -m "feat(ui): modernize auth split-screen with tactile styling and human copywriting"
```

---

### Task 5: Feed, Card Surfaces & App Shell Polish

**Files:**
- Modify: `WebApp/css/layout/app-shell.css`
- Modify: `WebApp/css/components/feed-posts.css`

**Interfaces:**
- Consumes: Obsidian/Iris design tokens.
- Produces: Clean card hierarchy for feed posts, composer stage, reaction buttons, and sidebar header.

- [ ] **Step 1: Polish App Shell header and sidebar in `WebApp/css/layout/app-shell.css`**
  - Update `.sidebar-brand-wrap` and mobile top bar with clean typography (sentence-case, refined weight 700).
  - Update `.sidebar-toggle-btn` hover states to Iris accent.
  - Update `.center-back-btn` to tactile surface with 1px hairline border.

- [ ] **Step 2: Polish Feed Post Cards in `WebApp/css/components/feed-posts.css`**
  - `.ig-post-card`: Crisp 1px border (`var(--border-hairline)`), tactile card surface (`var(--surface-card)`), refined 14px border radius.
  - Action bar buttons: Tactile hover states, coral liked heart (`#f43f5e`), clean comment and bookmark icons.
  - Remove hardcoded `#a855f7` and `#ec4899` values; replace with semantic variables.

- [ ] **Step 3: Polish Post Composer & Status Cards**
  - Update `.composer-stage-wrap` and `.composer-bg-picker-bar` to match the tactile design system.
  - Ensure status background presets use harmonious, elegant gradients.

- [ ] **Step 4: Verify CSS integrity**
Verify no broken rules or syntax errors across modified CSS files.

- [ ] **Step 5: Commit changes**
```bash
git add WebApp/css/layout/app-shell.css WebApp/css/components/feed-posts.css
git commit -m "style: polish feed post cards, composer, and navigation rail"
```

---

### Task 6: End-to-End Verification & Automated Audits

**Files:**
- Test files: `Server/security.test.js`
- Core SPA scripts: `WebApp/js/app.js`, `WebApp/js/backend-service.js`

- [ ] **Step 1: Verify JavaScript syntax across core files**
Run:
```bash
node --check WebApp/js/app.js
node --check WebApp/js/backend-service.js
node --check WebApp/js/features/auth.js
node --check WebApp/js/features/feed.js
node --check Server/api-server.js
node --check Server/security.js
```
Expected: All files return exit code 0 without syntax errors.

- [ ] **Step 2: Run Backend Security Tests**
Run:
```bash
node --test Server/security.test.js
```
Expected: All 8 test suites pass (8/8).

- [ ] **Step 3: Verify C# Desktop Host Compilation**
Run C# compiler check to ensure `Nexa.exe` builds cleanly:
```bash
MSYS_NO_PATHCONV=1 /c/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe /nologo /target:winexe '/out:bin\Debug\Nexa.exe' /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Net.dll /r:System.Windows.Forms.dll Program.cs 'Host\EmbeddedWebServer.cs' 'Host\HostLauncherForm.cs' 'Properties\AssemblyInfo.cs'
```
Expected: Build succeeds with 0 errors.

- [ ] **Step 4: Audit Design Checklist against AI Tells**
Verify that all 5 key AI design clichés have been eradicated:
  1. Floating blur orbs removed from `.bg-mesh`.
  2. Generic 3-stop purple-pink-cyan gradients replaced with Electric Iris & Slate tactile surfaces.
  3. All-caps middle-dot marketing copy replaced with natural sentence-case copywriting.
  4. Muddy `backdrop-filter: blur(26px)` replaced with crisp 1px hairline borders and subtle depth.
  5. Generic badge SVG replaced with custom geometric continuous-ribbon Nexa vector mark.
