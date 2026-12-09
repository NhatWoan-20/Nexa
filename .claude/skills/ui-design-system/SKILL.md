---
name: ui-design-system
description: Deep Purple → Coral Twilight Gradient & Glassmorphism Design System for Nexa Social Network. Use whenever creating or updating UI components, layouts, styles, or pages.
---

# Nexa Deep Purple → Coral Gradient Design System

## 1. Visual Identity & Theme
- **Aesthetic**: Modern, vibrant, youthful social network (inspired by Instagram / Threads / Discord / Apple Liquid Glass).
- **Primary Gradient (5-color spectrum)**: `linear-gradient(135deg, #523BE0 0%, #9D4EDD 25%, #C94EAC 50%, #D94E7A 75%, #FF7A66 100%)` (Deep Purple → Violet → Fuchsia → Pink → Coral).
- **Secondary Gradient (3-color)**: `linear-gradient(135deg, #523BE0 0%, #9D4EDD 50%, #D94E7A 100%)` (Deep Purple → Violet → Pink).
- **Warm Gradient**: `linear-gradient(135deg, #523BE0 0%, #C94EAC 50%, #D94E7A 100%)` (Deep Purple → Fuchsia → Pink).
- **Coral Gradient**: `linear-gradient(135deg, #9D4EDD 0%, #C94EAC 50%, #D94E7A 100%)` (Violet → Fuchsia → Pink).
- **Brand Colors**:
  - Deep Purple: `#523BE0` — Creative, mystical (primary glow effects)
  - Violet: `#9D4EDD` — Energetic, bold (primary actions, CTAs)
  - Fuchsia: `#C94EAC` — Vibrant, passionate (likes, hearts, story rings)
  - Pink: `#D94E7A` — Playful, warm (gradient highlights)
  - Coral: `#FF7A66` — Vibrant gradient end
- **Surface / Glassmorphism**:
  - Dark Mode Surface: `#14141f` with `backdrop-filter: blur(12px)` and `1px solid rgba(255, 255, 255, 0.08)` border.
  - Light Mode Surface: `#ffffff` with `backdrop-filter: blur(12px)` and `1px solid rgba(15, 23, 42, 0.08)` border.
- **Ambient Background Mesh**:
  - Dark: `radial-gradient(circle at 50% -12%, rgba(82, 59, 224, 0.18), transparent 45%), radial-gradient(circle at 100% 100%, rgba(157, 78, 221, 0.12), transparent 40%), radial-gradient(circle at 0% 50%, rgba(217, 78, 122, 0.10), transparent 50%)`
  - Light: Same gradients with reduced opacity (0.1, 0.07, 0.06)

## 2. Typography & Spacing
- **Font Stack**: `'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`.
- **Border Radius**: Cards `14px` (--radius-lg), Buttons/Inputs `10px` (--radius-md), Modals `18px` (--radius-xl), Badges `6px` (--radius-sm), Avatars `50%` with 2.5px gradient ring.
- **Micro-interactions**: Smooth `200ms cubic-bezier(0.16, 1, 0.3, 1)` hover lift (`translateY(-2px)`), heart pop animation (scale 1→1.35→0.92→1) on Like, skeleton shimmer loaders while fetching data.
- **Glow Effects**: Deep Purple glow `rgba(82, 59, 224, 0.6)` for primary elements, Violet glow `rgba(157, 78, 221, 0.5)` for action buttons.

## 3. Core Layout Structure (3-Column Responsive Social Layout)
1. **Left Navigation Rail**: Brand logo (infinity symbol with gradient) with white badge background, navigation links (Feed, Explore, Messages, Notifications, Saved, Profile, Settings), Quick "Create Post" gradient CTA button, and active user pill.
2. **Center Main Viewport**:
   - Stories / Active Users horizontal gradient-ring bar (Deep Purple → Violet → Pink spectrum).
   - Composer card (glassmorphic input + drag-and-drop image preview + emoji picker).
   - Virtualized/Paginated Feed cards (Author header, high-res media container, interactive Like/Comment/Bookmark bar, nested comments drawer).
3. **Right Context Sidebar**:
   - Instant Search bar with live debounce.
   - "Suggested For You" (Follow/Unfollow pills with gradient hover).
   - Trending topics & Online Friends quick-chat list.

## 4. Component Patterns

### Buttons
**Primary Gradient Button:**
```css
background: linear-gradient(180deg, rgba(255, 255, 255, 0.1) 0%, rgba(255, 255, 255, 0) 100%), var(--brand-primary);
color: #ffffff;
font-weight: 700;
border: 1px solid rgba(255, 255, 255, 0.14);
border-radius: var(--radius-md);
padding: 0.72rem 1.35rem;
box-shadow: 0 1px 2px 0 rgba(0, 0, 0, 0.3);
transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
```

**Hover:** `transform: translateY(-1px); background: var(--brand-primary-hover); filter: brightness(1.04);`

### Avatar Story Rings
- **Active (unseen):** `background: var(--grad-primary);` — Full 5-color gradient
- **Warm story:** `background: var(--grad-warm); box-shadow: 0 0 8px rgba(244, 63, 94, 0.25);`
- **Seen:** `background: rgba(148, 163, 184, 0.25); opacity: 0.65;`

### Cards
**Glass Card:**
```css
background: var(--surface-card);
backdrop-filter: blur(12px);
border: 1px solid var(--border-hairline);
border-radius: var(--radius-lg);
box-shadow: var(--shadow-card);
transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.2s ease, box-shadow 0.2s ease;
```

**Interactive Hover:** `border-color: var(--border-subtle); transform: translateY(-2px); box-shadow: var(--shadow-popover);`

### Inputs
```css
background: var(--surface-card);
border: 1px solid var(--border-subtle);
color: var(--text-primary);
border-radius: var(--radius-md);
padding: 0.78rem 1rem;
font-size: 0.93rem;
```

**Focus:** `border-color: var(--brand-primary); box-shadow: 0 0 0 3px var(--brand-subtle);`

## 5. Color Token Reference

**Core Brand Colors** (variable names kept for backward compatibility):
```css
--brand-purple: #523BE0;        /* Deep Purple — creative, mystical */
--brand-primary: #9D4EDD;       /* Violet — energetic, bold */
--brand-coral: #C94EAC;         /* Fuchsia — vibrant, passionate */
--brand-pink: #D94E7A;          /* Pink — playful, warm */
--brand-primary-hover: #7A34CC; /* Deep violet for hover */
--brand-indigo: #8B42D9;        /* Deep Violet — trust accent */
--brand-emerald: #34d399;       /* Success, online indicators */
```

**Gradients:**
```css
--grad-primary: linear-gradient(135deg, #523BE0 0%, #9D4EDD 25%, #C94EAC 50%, #D94E7A 75%, #FF7A66 100%);
--grad-secondary: linear-gradient(135deg, #523BE0 0%, #9D4EDD 50%, #D94E7A 100%);
--grad-warm: linear-gradient(135deg, #523BE0 0%, #C94EAC 50%, #D94E7A 100%);
--grad-coral: linear-gradient(135deg, #9D4EDD 0%, #C94EAC 50%, #D94E7A 100%);
--grad-sunset: linear-gradient(135deg, #523BE0 0%, #9D4EDD 20%, #C94EAC 50%, #D94E7A 80%, #FF7A66 100%);
```

**Semantic colors — do NOT remap to brand twilight:** danger/error `#ef4444`/`#f87171`, like-heart rose `#f43f5e`, info blue `#38bdf8`, success greens `#10b981`/`#34d399`, warning ambers `#f59e0b`/`#eab308`, Google brand colors, and the named chat themes (sunset, midnight, sea).

**Implementation Files:**
- Core tokens: `WebApp/css/base/tokens.css`
- Utilities: `WebApp/css/base/utilities.css`
- Components: `WebApp/css/components/*.css`
- Desktop host gradients: `Host/HostLauncherForm.cs`

**Documentation:**
- Full brand guidelines: `docs/BRAND_GUIDELINES.md`
- Logo asset: `logo.png` (root), `WebApp/logo.png` (web app)

## 6. Usage Guidelines

### When to Use Gradients
- ✅ Logo, hero sections, premium features, brand moments
- ✅ Story rings (active users), avatar borders
- ✅ Primary CTA buttons, navigation active states
- ✅ Like/heart animations, reaction badges
- ❌ Body text, error messages, warning states
- ❌ More than 2 gradients on same screen

### Color Roles
- **Deep Purple (#523BE0):** Glow effects, scrollbar hover, gradient start, creative moments
- **Violet (#9D4EDD):** Primary actions (buttons, links), active states, CTAs
- **Fuchsia (#C94EAC):** Warm accents, emotional content
- **Pink (#D94E7A):** Gradient highlights, decorative accents, playful elements
- **Coral (#FF7A66):** Gradient end, vibrant highlights

### Accessibility
- Text contrast: Minimum 7:1 (AAA) for primary text
- Interactive elements: Minimum 3:1 for borders/focus states
- Always provide visible keyboard focus rings
- Respect `prefers-reduced-motion` for animations
