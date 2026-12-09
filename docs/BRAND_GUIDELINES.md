# Nexa Brand Guidelines

**Version:** 4.0  
**Last Updated:** 2026-12-09  
**Design System:** Deep Purple → Coral Gradient Spectrum

---

## 1. Brand Identity

### Logo
- **Primary Logo:** Infinity symbol gradient (`logo.png`)
- **Gradient Colors:** Deep Purple (#523BE0) → Violet (#9D4EDD) → Fuchsia (#C94EAC) → Pink (#D94E7A) → Coral (#FF7A66)
- **Symbolism:** The infinity symbol represents endless connections and continuous creativity
- **Usage:** Always maintain clear space equal to the height of the symbol on all sides

### Logo Variants
- **Full Color:** Use on light and dark backgrounds with sufficient contrast
- **White Badge:** Logo on white rounded square background (see `WebApp/index.html` implementations)
- **Minimum Size:** 32px × 32px for digital, 0.5 inch for print

---

## 2. Color System

### Primary Gradient Spectrum

**Deep Purple → Coral Gradient Identity (#523BE0 → #FF7A66)**

```css
/* Core Brand Colors (variable names kept for backward compatibility) */
--brand-purple: #523BE0;      /* Deep Purple — creative, mystical */
--brand-primary: #9D4EDD;     /* Violet — energetic, bold */
--brand-coral: #C94EAC;       /* Fuchsia — vibrant, passionate */
--brand-pink: #D94E7A;        /* Pink — playful, warm */
```

### Color Roles

| Color | Hex | RGB | Usage |
|-------|-----|-----|-------|
| **Deep Purple** | `#523BE0` | `rgb(82, 59, 224)` | Primary glow effects, scrollbar hover, main gradient start |
| **Violet** | `#9D4EDD` | `rgb(157, 78, 221)` | Primary buttons, links, active states, CTA elements |
| **Fuchsia** | `#C94EAC` | `rgb(201, 78, 172)` | Warm accents, story rings |
| **Pink** | `#D94E7A` | `rgb(217, 78, 122)` | Gradient highlights, decorative accents |
| **Coral** | `#FF7A66` | `rgb(255, 122, 102)` | Gradient end, vibrant highlights |

### Supporting Colors

```css
--brand-primary-hover: #7A34CC;    /* Deep violet for hover states */
--brand-indigo: #8B42D9;           /* Deep Violet — trust accent for verified badges */
--brand-emerald: #34d399;          /* Success states, online indicators */
```

### Gradient Definitions

#### Primary Gradient (5-color spectrum)
```css
linear-gradient(135deg, 
  #523BE0 0%,      /* Deep Purple */
  #9D4EDD 25%,     /* Violet */
  #C94EAC 50%,     /* Fuchsia */
  #D94E7A 75%,     /* Pink */
  #FF7A66 100%     /* Coral */
)
```
**Usage:** Logo, hero sections, premium features, brand moments

#### Secondary Gradient (3-color)
```css
linear-gradient(135deg, 
  #523BE0 0%,      /* Deep Purple */
  #9D4EDD 50%,     /* Violet */
  #D94E7A 100%     /* Pink */
)
```
**Usage:** Buttons, links, story rings, active navigation

#### Warm Gradient
```css
linear-gradient(135deg, 
  #523BE0 0%,      /* Deep Purple */
  #C94EAC 50%,     /* Fuchsia */
  #D94E7A 100%     /* Pink */
)
```
**Usage:** Warm story highlights, emotional content, featured posts

#### Coral Gradient
```css
linear-gradient(135deg, 
  #9D4EDD 0%,      /* Violet */
  #C94EAC 50%,     /* Fuchsia */
  #D94E7A 100%     /* Pink */
)
```
**Usage:** Like animations, reaction badges, warm CTAs

#### Sunset Gradient (Full spectrum)
```css
linear-gradient(135deg, 
  #523BE0 0%,      /* Deep Purple */
  #9D4EDD 20%,     /* Violet */
  #C94EAC 50%,     /* Fuchsia */
  #D94E7A 80%,     /* Pink */
  #FF7A66 100%     /* Coral */
)
```
**Usage:** Hero banners, premium backgrounds, celebration moments

---

## 3. Surface & Background System

### Dark Mode (Default)
```css
--bg-canvas: #0a0a0f;           /* Deep black canvas */
--bg-subtle: #0f0f16;           /* Slightly lighter black */
--surface-card: #14141f;        /* Card background */
--surface-hover: #1a1a28;       /* Hover state */
--surface-overlay: #1f1f32;     /* Modal overlays */
--surface-elevated: #24243a;    /* Elevated components */
```

### Light Mode
```css
--bg-canvas: #f8fafc;           /* Soft white canvas */
--bg-subtle: #f1f5f9;           /* Subtle gray */
--surface-card: #ffffff;        /* Pure white cards */
--surface-hover: #f8fafc;       /* Hover state */
--surface-overlay: #ffffff;     /* Modal overlays */
--surface-elevated: #ffffff;    /* Elevated components */
```

### Ambient Background Mesh

**Dark Mode:**
```css
background: 
  radial-gradient(circle at 50% -12%, rgba(82, 59, 224, 0.18), transparent 45%),   /* Deep Purple top */
  radial-gradient(circle at 100% 100%, rgba(157, 78, 221, 0.12), transparent 40%),  /* Violet bottom-right */
  radial-gradient(circle at 0% 50%, rgba(217, 78, 122, 0.10), transparent 50%);     /* Pink left */
```

**Light Mode:**
```css
background: 
  radial-gradient(circle at 50% -12%, rgba(82, 59, 224, 0.1), transparent 45%),
  radial-gradient(circle at 100% 100%, rgba(157, 78, 221, 0.07), transparent 40%),
  radial-gradient(circle at 0% 50%, rgba(217, 78, 122, 0.06), transparent 50%);
```

### Mesh Hero Gradient
```css
linear-gradient(135deg, 
  #0a0a0f 0%,      /* Deep black */
  #1A0F3A 25%,     /* Deep purple-black */
  #3A1A2A 50%,     /* Deep magenta-black */
  #2A1540 75%,     /* Deep violet-black */
  #0f0f16 100%     /* Black */
)
```
**Usage:** Hero sections, auth screens, immersive backgrounds

---

## 4. Typography

### Font Family
```css
font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
```

### Type Scale
- **Display:** 48px / 600 weight / -0.02em tracking
- **H1:** 36px / 700 weight / -0.01em tracking
- **H2:** 28px / 700 weight / normal tracking
- **H3:** 22px / 600 weight / normal tracking
- **Body:** 15px / 400 weight / normal tracking
- **Small:** 13px / 500 weight / normal tracking

### Text Colors

**Dark Mode:**
```css
--text-primary: #f8fafc;        /* High contrast white */
--text-secondary: #94a3b8;      /* Medium gray */
--text-muted: #64748b;          /* Low contrast gray */
--text-inverse: #0a0e17;        /* For light backgrounds */
```

**Light Mode:**
```css
--text-primary: #0f172a;        /* Near black */
--text-secondary: #475569;      /* Medium gray */
--text-muted: #64748b;          /* Low contrast gray */
--text-inverse: #ffffff;        /* For dark backgrounds */
```

---

## 5. Elevation & Shadows

### Shadow System
```css
/* Subtle elevation */
--shadow-sm: 0 1px 2px 0 rgba(0, 0, 0, 0.4);

/* Card elevation */
--shadow-card: 0 4px 18px -2px rgba(0, 0, 0, 0.5), 
               0 0 0 1px var(--border-hairline);

/* Popover/Modal elevation */
--shadow-popover: 0 12px 32px -4px rgba(0, 0, 0, 0.6), 
                  0 0 0 1px var(--border-subtle);

/* Gradient glow effects */
--shadow-glow: 0 4px 28px -2px rgba(82, 59, 224, 0.6);           /* Deep Purple glow */
--shadow-glow-orange: 0 4px 28px -2px rgba(157, 78, 221, 0.5);   /* Violet glow */
--brand-glow: rgba(82, 59, 224, 0.35);                           /* Deep Purple glow color */
--brand-glow-orange: rgba(157, 78, 221, 0.4);                     /* Violet glow color */
```

---

## 6. Border System

### Border Radii
```css
--radius-full: 9999px;          /* Pills, avatars */
--radius-xl: 18px;              /* Modals, flyouts */
--radius-lg: 14px;              /* Cards, media frames */
--radius-md: 10px;              /* Buttons, inputs */
--radius-sm: 6px;               /* Badges, tooltips */
```

### Border Colors
```css
/* Dark Mode */
--border-hairline: rgba(255, 255, 255, 0.08);
--border-subtle: rgba(255, 255, 255, 0.14);
--border-focus: #523BE0;        /* Deep Purple focus ring */

/* Light Mode */
--border-hairline: rgba(15, 23, 42, 0.08);
--border-subtle: rgba(15, 23, 42, 0.14);
--border-focus: #523BE0;        /* Deep Purple focus ring */
```

---

## 7. Component Patterns

### Buttons

**Primary Gradient Button:**
```css
background: linear-gradient(180deg, rgba(255, 255, 255, 0.1) 0%, rgba(255, 255, 255, 0) 100%), 
            var(--brand-primary);
color: #ffffff;
font-weight: 700;
border: 1px solid rgba(255, 255, 255, 0.14);
border-radius: var(--radius-md);
padding: 0.72rem 1.35rem;
box-shadow: 0 1px 2px 0 rgba(0, 0, 0, 0.3);
```

**Hover State:**
```css
transform: translateY(-1px);
background: var(--brand-primary-hover);
box-shadow: 0 4px 14px -2px rgba(82, 59, 224, 0.45);
filter: brightness(1.04);
```

### Avatar Rings

**Active Story Ring:**
```css
padding: 2.5px;
border-radius: 50%;
background: var(--grad-primary);  /* Full gradient spectrum */
```

**Warm Story Ring:**
```css
background: var(--grad-warm);
box-shadow: 0 0 8px rgba(244, 63, 94, 0.25);
```

**Seen Story Ring:**
```css
background: rgba(148, 163, 184, 0.25);
box-shadow: none;
opacity: 0.65;
```

### Cards

**Glass Card:**
```css
background: var(--surface-card);
backdrop-filter: blur(12px);
-webkit-backdrop-filter: blur(12px);
border: 1px solid var(--border-hairline);
border-radius: var(--radius-lg);
box-shadow: var(--shadow-card);
```

**Interactive Hover:**
```css
border-color: var(--border-subtle);
transform: translateY(-2px);
box-shadow: var(--shadow-popover);
```

### Inputs

**Modern Input:**
```css
background: var(--surface-card);
border: 1px solid var(--border-subtle);
color: var(--text-primary);
border-radius: var(--radius-md);
padding: 0.78rem 1rem;
font-size: 0.93rem;
```

**Focus State:**
```css
border-color: var(--brand-primary);
box-shadow: 0 0 0 3px var(--brand-subtle);
```

---

## 8. Animation & Motion

### Timing Functions
```css
/* Standard easing */
cubic-bezier(0.16, 1, 0.3, 1)

/* Transition duration */
200ms - 250ms for micro-interactions
300ms - 400ms for page transitions
```

### Key Animations

**Heart Pop (Like):**
```css
@keyframes heartPop {
  0% { transform: scale(1); }
  35% { transform: scale(1.35); }
  70% { transform: scale(0.92); }
  100% { transform: scale(1); }
}
```

**Gradient Shift:**
```css
@keyframes gradientShift {
  0% { background-position: 0% 50%; }
  50% { background-position: 100% 50%; }
  100% { background-position: 0% 50%; }
}
```

**Slide In Right:**
```css
@keyframes slideInRight {
  from { transform: translateX(100%); opacity: 0; }
  to { transform: translateX(0); opacity: 1; }
}
```

---

## 9. Accessibility Guidelines

### Contrast Ratios
- **Text Primary:** Minimum 7:1 (AAA)
- **Text Secondary:** Minimum 4.5:1 (AA)
- **Interactive Elements:** Minimum 3:1 for borders/focus states

### Focus Indicators
- Always visible keyboard focus rings
- Minimum 2px border with high contrast color
- Use `outline-offset: 2px` for breathing room

### Reduced Motion
```css
@media (prefers-reduced-motion: reduce) {
  * {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}
```

---

## 10. Usage Guidelines

### Do's ✓
- Use gradient on brand moments (logo, hero, premium features)
- Maintain consistent spacing (8px grid system)
- Apply glassmorphism to floating/overlay elements
- Use proper color roles (Deep Purple for glow, Violet for actions)
- Respect elevation hierarchy (cards < modals < tooltips)

### Don'ts ✗
- Don't use more than 2 gradients on the same screen
- Don't apply gradients to body text
- Don't modify logo colors or proportions
- Don't use brand colors for error/warning states
- Don't create new gradient variants without documentation

### Color Combinations

**Recommended Pairings:**
- Deep Purple + Violet: Creative, energetic
- Fuchsia + Pink: Warm, passionate
- Deep Purple + Pink: Mystical, playful
- Violet + Fuchsia: Bold, confident

**Avoid:**
- Deep Purple + Dark surfaces: Poor contrast
- Coral + Text colors: Poor readability

---

## 11. File References

### Implementation Files
- **Core Tokens:** `WebApp/css/base/tokens.css`
- **Utilities:** `WebApp/css/base/utilities.css`
- **Components:** `WebApp/css/components/*.css`
- **Desktop Host:** `Host/HostLauncherForm.cs` (gradient brushes use the same spectrum)
- **Logo Asset:** `logo.png` (root), `WebApp/logo.png` (web)

### Documentation Files
- **Project Overview:** `CLAUDE.md`
- **Design System Skill:** `.claude/skills/ui-design-system/SKILL.md`
- **Feature Specs:** `.claude/skills/feature-modules/SKILL.md`
- **README:** `README.md`

---

## 12. Version History

### Version 4.0 (2026-12-09)
- **Breaking Change:** Migrated to **Deep Purple → Coral** gradient spectrum (`#523BE0` → `#FF7A66`)
- Updated all gradient definitions, background mesh, glow effects, focus rings, and scrollbar hover
- Updated WinForms host (`Host/HostLauncherForm.cs`) gradient brushes and CTA button to the twilight spectrum
- Semantic colors preserved (not remapped): danger/error `#ef4444`, like-heart rose `#f43f5e`, info blue `#38bdf8`, success greens `#10b981`/`#34d399`, warning ambers `#f59e0b`/`#eab308`, Google brand colors, and named chat themes (sunset, midnight, sea)

### Version 3.0 (2026-12-09)
- **Breaking Change:** Migrated from Purple-Red-Orange-Pink spectrum to Eastern Blue → Water Leaf aqua gradient spectrum (`#18A5A7` → `#BFFFC7`)
- Updated all gradient definitions, background mesh, glow effects, focus rings, and scrollbar hover
- Updated WinForms host gradient brushes and CTA button to the aqua spectrum
- Semantic colors preserved

### Version 2.0 (2026-12-08)
- **Breaking Change:** Migrated from Cyan-based system to Purple-Red-Orange-Pink gradient spectrum
- Updated all gradient definitions to 5-color spectrum
- Revised background mesh to use purple, red-orange, and pink
- Changed glow effects from cyan to purple
- Updated scrollbar hover to purple

### Version 1.0 (Initial)
- Cyan-Blue-Violet gradient system
- Indigo-Purple-Pink primary gradient
- Youthful gradient & glassmorphism foundation

---

**For questions or design requests, refer to this document as the single source of truth for Nexa's visual identity.**
