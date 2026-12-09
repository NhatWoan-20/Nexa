# Color System Migration Checklist

> **Cập nhật 2026-12-09:** Hệ màu thương hiệu đã chuyển sang **Eastern Blue → Water Leaf Gradient Spectrum (#18A5A7 → #BFFFC7)** trên toàn bộ CSS/JS/HTML của `WebApp/`, gradient brushes của WinForms Host (`Host/HostLauncherForm.cs`) và tài liệu. Các màu ngữ nghĩa được giữ nguyên: danger `#ef4444`, like-heart rose `#f43f5e`, info `#38bdf8`, success greens, warning ambers, Google brand colors và các chat theme đặt tên (sunset, midnight, sea). Xem `docs/BRAND_GUIDELINES.md` v3.0.
>
> Nội dung bên dưới là bản ghi lịch sử của lần migration ngày 2026-12-08.

**Migration Date:** 2026-12-08  
**From:** Indigo-Purple-Pink Cyan System  
**To:** Purple-Red-Orange-Pink Gradient Spectrum

---

## Color Mapping Reference

### Old → New Color Mappings

| Old Color | Hex | New Color | Hex | Usage |
|-----------|-----|-----------|-----|-------|
| Indigo | `#6366f1` | Purple | `#18A5A7` | Primary gradient start, glow effects |
| Purple | `#18A5A7` | Red-Orange | `#33C1B4` | Primary actions, CTAs |
| Pink | `#ec4899` | Coral | `#52D6BE` | Warm accents, like hearts |
| Cyan | `#06b6d4` | Hot Pink | `#8BE9C0` | Secondary accents |

### Gradient Mappings

**Old Primary Gradient:**
```css
linear-gradient(135deg, #6366F1 0%, #18A5A7 50%, #EC4899 100%)
```

**New Primary Gradient:**
```css
linear-gradient(135deg, #18A5A7 0%, #33C1B4 25%, #52D6BE 50%, #8BE9C0 75%, #BFFFC7 100%)
```

---

## Migration Status

### ✅ Completed Files

- [x] `docs/BRAND_GUIDELINES.md` — Created comprehensive brand guidelines
- [x] `README.md` — Updated with logo and new color system
- [x] `CLAUDE.md` — Added design system reference
- [x] `.claude/skills/ui-design-system/SKILL.md` — Updated design system skill
- [x] `WebApp/css/base/tokens.css` — Core color tokens updated
- [x] `WebApp/index.html` — Logo implementations updated

### ✅ JavaScript Files (Completed)

- [x] `WebApp/js/core/dom-utils.js`
  - Line 23: Toast icon color `#18A5A7` → Kept (purple for info is correct)
  - Lines 61-65: SVG gradient in avatar placeholder → Updated to 5-color spectrum

- [x] `WebApp/js/core/state.js`
  - Lines 76-77: "Tím Cam Hồng Nexa" gradient → Updated to 5-color spectrum
  - Lines 90-91: "Đại dương Xanh" filter → Updated (removed cyan, now blue-based)
  - Lines 104-105: "Vũ trụ Đêm sao" filter → Updated (purple start)
  - Other filters checked and appropriate

- [x] `WebApp/js/features/explore-search.js`
  - No hardcoded old colors found (clean)

- [x] `WebApp/js/features/feed.js`
  - Lines 687-688, 692-693: Location → Hot Pink (#8BE9C0), Audio → Purple (#18A5A7)
  - Lines 734, 1475: Bookmark icon → Coral (#52D6BE)

- [x] `WebApp/js/features/messenger.js`
  - Line 37: "nexa" theme gradient → Updated to 5-color spectrum
  - Line 39: "sunset" theme → Updated (uses coral #52D6BE)
  - Line 40: "emerald" theme → Updated (removed cyan)
  - Line 1784: Notification unread badge → Coral (#52D6BE)
  - Line 1978: Follow back button gradient → Purple to Red-Orange
  - Line 1982: Notification badge → Coral (#52D6BE)
  - Line 2229: Chat bubble gradient → Purple to Red-Orange

- [x] `WebApp/js/features/post-interactions.js`
  - Lines 243-244, 265-266: Saved post bookmark colors → Coral (#52D6BE)

- [x] `WebApp/js/features/stories.js`
  - Lines 693-695: Story SVG gradient stops → Updated to Purple-Red-Orange-Pink

### 🔄 In Progress

#### JavaScript Files (Remaining)

- [ ] `WebApp/js/features/profile-settings.js`
  - Line 287: "View profile" link color (needs verification)

- [ ] `WebApp/js/features/reels.js`
  - Line 990: Empty state icon color (needs verification)
  - Line 1947: Scroll indicator icon color (needs verification)

#### CSS Files

- [ ] `WebApp/css/components/chat-notifications.css`
  - Check for any hardcoded color values

#### Documentation Files

- [ ] `docs/superpowers/plans/2026-12-08-modern-tactile-ui-redesign.md`
  - Update color references to reflect new system

- [ ] `docs/superpowers/specs/2026-12-08-ui-redesign-design.md`
  - Update design spec with new color palette

---

## Migration Strategy

### Phase 1: Documentation & Design Tokens ✅
1. Create brand guidelines document
2. Update README with new color system
3. Update CLAUDE.md references
4. Update design system skill

### Phase 2: Core CSS Tokens ✅
1. Update `tokens.css` with new color variables
2. Update background mesh gradients
3. Update shadow/glow effects

### Phase 3: JavaScript Hardcoded Colors (Current)
1. Identify all hardcoded hex values
2. Map to new color system
3. Update file by file with proper color mapping
4. Test visual consistency

### Phase 4: Verification
1. Visual regression testing
2. Check all UI states (hover, active, focus)
3. Verify gradient consistency
4. Test dark/light mode

---

## Decision Log

### Colors to Keep
- `#ef4444` (Red) — Error states (not part of brand gradient)
- `#10b981` (Emerald) — Success states, online indicators
- `#18A5A7` (Purple) — Correctly maps to new brand purple

### Colors to Update
- `#6366f1` (Old Indigo) → `#18A5A7` (Purple) or context-appropriate
- `#ec4899` (Old Pink) → `#52D6BE` (Coral) for warm accents, `#8BE9C0` (Hot Pink) for playful
- `#06b6d4` (Cyan) → `#8BE9C0` (Hot Pink) or remove if not brand-appropriate

### Context-Specific Decisions

**Location pins:** `#ec4899` (Old Pink) → `#8BE9C0` (Hot Pink) — playful accent  
**Audio tracks:** `#06b6d4` (Cyan) → `#18A5A7` (Purple) — creative/mystical  
**Saved bookmarks:** `#ec4899` → `#52D6BE` (Coral) — warm, personal  
**Notification badges:** Keep variety but use new palette  
**Story filters:** Update all gradients to use new 5-color spectrum

---

## Next Steps

1. Update `dom-utils.js` SVG avatar gradient
2. Update `state.js` story filter gradients
3. Systematically update all feature JavaScript files
4. Update CSS component files
5. Final visual verification
6. Commit changes with clear message

---

**Reference:** See `docs/BRAND_GUIDELINES.md` for complete color system documentation.
