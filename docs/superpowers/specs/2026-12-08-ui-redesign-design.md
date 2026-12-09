# Nexa UI/UX Redesign Specification: Modern Tactile & Bespoke Iris

## 1. Intent & Context
Nexa is an all-in-one social network with rich multimedia (Stories, Feed, Reels, Realtime Messenger). The previous UI suffered from common AI-generated aesthetic clichés: ubiquitous 3-stop purple-pink-cyan gradients, floating blur orbs with perpetual animations, overused glassmorphism (`backdrop-filter: blur(26px)`), uncalibrated glowing shadows, and templated marketing copy with emojis and all-caps labels.

This redesign elevates Nexa to a production-grade, human-crafted design standard that passes modern UI/UX design audits (WCAG AA/AAA accessibility, tactile surface hierarchy, reduced motion support, and intentional branding).

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **Bespoke Brand Identity**: Create a distinctive, memorable vector SVG logo for Nexa representing the "Nexus of Connections" (folded architectural ribbon forming an abstract dynamic `N` with an Electric Iris & Warm Coral colorway).
- **Modern Tactile Design System**: Replace generic neon gradients and blurry glass with clean obsidian/porcelain surfaces, 1px crisp hairline borders, optical typography, and deliberate elevation layers.
- **Pass UI/UX Audits**:
  - Color contrast ratios ≥ 4.5:1 for body text and ≥ 3:1 for UI elements (WCAG AA/AAA).
  - Clean touch targets (minimum 40×40px).
  - Respect `prefers-reduced-motion` for all transitions and ambient elements.
  - Zero performance lag from GPU-heavy infinite blur animations.
- **Human Copywriting**: Replace generic AI marketing buzzwords ("SIÊU ỨNG DỤNG MẠNG XÃ HỘI · NEXA") with clear, natural, user-centric language.

### Non-Goals
- Altering core JavaScript business logic, API routes, or database schemas.
- Removing existing features (Stories, Reels, Chat, Reactions all remain fully functional).

### Anti-Goals (What to Avoid)
- No generic SaaS purple/pink gradient sweeps across all buttons and backgrounds.
- No floating neon orb animations (`bg-orb-1`, `bg-orb-2`, `bg-orb-3`).
- No tracked-out all-caps eyebrow labels (`WORD · WORD · WORD`).
- No uniform border-radius on every element regardless of scale.

---

## 3. Approaches Considered

### Approach 1: Modern Tactile & Bespoke Iris (Chosen)
- **Palette**: Deep Obsidian canvas (`#0B0E14`), tactile Slate-Midnight card surfaces (`#121721`), Electric Iris primary interactive (`#6366F1`), and Warm Coral accent (`#F43F5E`).
- **Surfaces**: 1px structural hairline borders (`rgba(255, 255, 255, 0.08)` / `#1E2638`), subtle layered drop-shadows with low blur, clean content hierarchy.
- **Brand**: Custom geometric folded-ribbon `N` logo with dual-plane depth and focal dot.
- **Why Chosen**: Balances a youthful, modern social media spirit (like Arc, Linear, and Threads) with disciplined, professional craftsmanship.

### Approach 2: High-Contrast Minimalist & Editorial
- **Palette**: Monochrome slate/black with pure white accents and serif editorial headers (Substack/Medium style).
- **Trade-off**: Felt too stark for a dynamic multimedia social network that features 24h Stories, Reels, and interactive emojis.

---

## 4. Design System Specification

### 4.1 Color Tokens (Dark & Light)
```css
:root {
  /* Canvas & Surfaces (Dark - Default) */
  --bg-canvas: #0b0e14;
  --bg-subtle: #0f131a;
  --surface-card: #131822;
  --surface-hover: #1a2230;
  --surface-overlay: #1c2434;
  --surface-elevated: #222c3e;

  /* Borders & Hairlines */
  --border-hairline: rgba(255, 255, 255, 0.07);
  --border-subtle: rgba(255, 255, 255, 0.12);
  --border-focus: #6366f1;

  /* Typography */
  --text-primary: #f1f5f9;
  --text-secondary: #94a3b8;
  --text-muted: #64748b;
  --text-inverse: #0b0e14;

  /* Brand Accents */
  --brand-primary: #6366f1;         /* Electric Iris */
  --brand-primary-hover: #4f46e5;
  --brand-subtle: rgba(99, 102, 241, 0.12);
  --brand-coral: #f43f5e;           /* Warm Coral Accent */
  --brand-coral-subtle: rgba(244, 63, 94, 0.14);
  --brand-emerald: #10b981;

  /* Elevation Shadows */
  --shadow-sm: 0 1px 2px 0 rgba(0, 0, 0, 0.35);
  --shadow-card: 0 4px 16px -2px rgba(0, 0, 0, 0.45), 0 0 0 1px var(--border-hairline);
  --shadow-popover: 0 12px 32px -4px rgba(0, 0, 0, 0.55), 0 0 0 1px var(--border-subtle);

  /* Radius Hierarchy */
  --radius-full: 9999px;
  --radius-xl: 18px;    /* Cards, Modals */
  --radius-lg: 14px;    /* Media Wrappers, Flyouts */
  --radius-md: 10px;    /* Buttons, Inputs */
  --radius-sm: 6px;     /* Badges, Tooltips */
}

body.theme-light {
  --bg-canvas: #f8fafc;
  --bg-subtle: #f1f5f9;
  --surface-card: #ffffff;
  --surface-hover: #f8fafc;
  --surface-overlay: #ffffff;
  --surface-elevated: #f8fafc;

  --border-hairline: rgba(15, 23, 42, 0.07);
  --border-subtle: rgba(15, 23, 42, 0.12);
  --border-focus: #6366f1;

  --text-primary: #0f172a;
  --text-secondary: #475569;
  --text-muted: #94a3b8;
  --text-inverse: #f8fafc;

  --brand-subtle: rgba(99, 102, 241, 0.08);
  --shadow-card: 0 2px 8px -1px rgba(15, 23, 42, 0.06), 0 0 0 1px var(--border-hairline);
  --shadow-popover: 0 10px 28px -4px rgba(15, 23, 42, 0.12), 0 0 0 1px var(--border-subtle);
}
```

### 4.2 Typography System
- **Font Stack**: `'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`
- **Headings**: Natural sentence case, `font-weight: 700`, `letter-spacing: -0.02em`, `line-height: 1.25`.
- **Body Content**: `font-weight: 400`, `line-height: 1.55`, `font-size: 0.95rem`.
- **Badges / Meta**: Sentence case with high contrast ratio (`--text-secondary`), removing arbitrary middle dots (`·`) and ALL-CAPS styling.

### 4.3 Bespoke Nexa Logo Design
The logo is an architectural, continuous folded isometric ribbon forming an abstract dynamic `N` with an energetic focal point:
- **Dimensions**: ViewBox `0 0 48 48`
- **Left Stem**: Angled ribbon upright in deep indigo `#4338CA`.
- **Diagonal Bridge**: Precision-angled ribbon spanning upward with light transmission in `#6366F1` to `#818CF8`.
- **Right Stem**: Complementary vertical fold in `#4F46E5`.
- **Nexus Spark**: A crisp, warm circular focal dot at the top right vertex in `#F43F5E` (Warm Coral), representing connection and notification.

---

## 5. Component Modernization Plan

1. **Background Canvas**:
   - Retire the 3 animated floating orbs (`bg-orb-1`, `bg-orb-2`, `bg-orb-3`) and infinite keyframe loop.
   - Introduce a quiet, performance-friendly static ambient canvas with subtle vignette.
2. **Auth Experience (Split Screen)**:
   - Modernize left hero: Replace marketing buzzwords with clear typography ("Kết nối và sẻ chia những khoảnh khắc chân thực").
   - Display the new bespoke Nexa vector emblem.
   - Feature preview: Crisp, tactile cards showcasing Stories, Reels & Messenger highlights.
   - Form card: Refined inputs with tactile focus outlines, clear labels, and accessible touch targets.
3. **App Shell & Navigation Rail**:
   - Brand header with new vector logo and clean typography.
   - Tactile active-link indicators (subtle background fill + iris indicator bar).
   - Clean spacing and refined icon sizing.
4. **Feed & Stories**:
   - Stories rail: Clean circular avatars with refined story ring border (Iris-Coral gradient ring for unread, muted slate for viewed).
   - Post cards: Crisp 1px hairline borders, balanced padding, readable font sizing, accessible action buttons (Like, Comment, Share, Save).
5. **Reels & Explore**:
   - Modern video container with sleek controls and unobtrusive metadata overlay.
   - Explore grid with subtle zoom and clean hover states.
6. **Favicon & Window Icons**:
   - Update SVG favicon to the new bespoke Nexa vector mark.

---

## 6. Verification & Quality Criteria
- `node --test Server/security.test.js` continues to pass (8/8).
- JS syntax checks pass (`node --check`).
- Visual check: No layout shifts, responsive layout functions seamlessly from 320px to 1920px.
- Accessibility: Text meets WCAG AA contrast against card and canvas backgrounds.
