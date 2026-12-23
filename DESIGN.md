---
name: "Daily Studio"
description: "A digital darkroom for precise composition on a vertical artboard."
colors:
  primary: "#F4F4F5"
  primary-hover: "#FFFFFF"
  workspace: "#09090B"
  rail: "#0F0F13"
  well: "#0C0C10"
  panel: "#141419"
  dialog: "#1B1B22"
  control: "#1E1E26"
  control-hover: "#272731"
  active-neutral: "#30303C"
  divider: "#2B2B34"
  border-subtle: "#3B3B46"
  stroke: "#777780"
  hover-stroke: "#9696A0"
  track: "#707079"
  accent: "#5FBDF0"
  accent-border: "#3B97C9"
  accent-bg: "#152836"
  text-secondary: "#E4E4E7"
  text-muted: "#B4B4BC"
  text-label: "#A1A1AA"
  text-metadata: "#94949E"
  text-dimmed: "#8D8D97"
  danger-solid: "#C3222A"
  danger-hover: "#AB0C1D"
  error-bg: "#260D10"
  error-stroke: "#B04D54"
  error-text: "#FFA5A6"
  success-bg: "#101E17"
  success-stroke: "#38885F"
  success-text: "#86EFAC"
typography:
  title:
    fontFamily: "Plus Jakarta Sans, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: "20px"
  action-label:
    fontFamily: "Plus Jakarta Sans, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: "16px"
  field-label:
    fontFamily: "Plus Jakarta Sans, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: "16px"
  tool-label:
    fontFamily: "Plus Jakarta Sans, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "10px"
    fontWeight: 500
    lineHeight: 1
  panel-caption:
    fontFamily: "Plus Jakarta Sans, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "11px"
    lineHeight: 1.5
  readout:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, monospace"
    fontSize: "11px"
    lineHeight: 1.5
  layer-label:
    fontFamily: "Plus Jakarta Sans, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "11px"
    lineHeight: 1.333
    fontWeight: 500
rounded:
  track: "3px"
  scrollbar: "3px"
  compact: "6px"
  control: "8px"
  card: "12px"
  panel: "16px"
  round: "9999px"
spacing:
  1: "4px"
  2: "8px"
  3: "12px"
  4: "16px"
  5: "20px"
  6: "24px"
  1-5: "6px"
  2-5: "10px"
  3-5: "14px"
components:
  export-button:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.workspace}"
    typography: "{typography.action-label}"
    rounded: "{rounded.control}"
    padding: "0px 16px"
    height: "32px"
  export-button-hover:
    backgroundColor: "{colors.primary-hover}"
  secondary-button:
    backgroundColor: "{colors.control}"
    borderColor: "{colors.stroke}"
    textColor: "{colors.primary}"
    typography: "{typography.field-label}"
    rounded: "{rounded.control}"
  safe-area-button:
    backgroundColor: "{colors.control}"
    borderColor: "{colors.stroke}"
    textColor: "{colors.text-secondary}"
    typography: "{typography.field-label}"
    rounded: "{rounded.control}"
    padding: "0px 10px"
    height: "32px"
  safe-area-button-active:
    backgroundColor: "{colors.accent-bg}"
    borderColor: "{colors.accent-border}"
    textColor: "{colors.accent}"
  project-name:
    backgroundColor: "{colors.well}"
    borderColor: "{colors.stroke}"
    textColor: "{colors.primary}"
    typography: "{typography.field-label}"
    rounded: "{rounded.compact}"
    padding: "4px 10px"
    width: "176px"
  project-name-focus:
    borderColor: "{colors.accent}"
  tool-tab:
    backgroundColor: "transparent"
    textColor: "{colors.text-label}"
    typography: "{typography.tool-label}"
    rounded: "{rounded.card}"
    padding: "10px 0px"
    width: "54px"
  tool-tab-active:
    backgroundColor: "{colors.accent-bg}"
    borderColor: "{colors.accent-border}"
    textColor: "{colors.accent}"
  upload-tile:
    backgroundColor: "{colors.control}"
    borderColor: "{colors.stroke}"
    textColor: "{colors.primary}"
    typography: "{typography.field-label}"
    rounded: "{rounded.card}"
    padding: "10px 6px"
  upload-tile-hover:
    backgroundColor: "{colors.control-hover}"
    borderColor: "{colors.hover-stroke}"
  range-slider:
    backgroundColor: "{colors.track}"
    rounded: "{rounded.track}"
    height: "5px"
  export-dialog:
    backgroundColor: "{colors.dialog}"
    borderColor: "{colors.stroke}"
    textColor: "{colors.primary}"
    rounded: "{rounded.card}"
  layer-row:
    backgroundColor: "transparent"
    textColor: "{colors.text-muted}"
    typography: "{typography.layer-label}"
    rounded: "{rounded.compact}"
    padding: "4px 8px"
  layer-row-selected:
    backgroundColor: "{colors.accent-bg}"
    borderColor: "{colors.accent-border}"
    textColor: "{colors.primary}"
---

# Design System: Daily Studio

## Overview

**Creative North Star** · Digital darkroom

Daily Studio is a digital darkroom for composing vertical stories and posts with precise control. The preview stays between a floating light-table creation dock and a dedicated inspector. Calibrated graphite surface steps, crisp WCAG-verified control borders, and a restrained Optical Ice functional accent make tools, menus, and active selections unmistakable while keeping artwork color inside the frame.

**Key characteristics**

- Near-black dotted stage (`#09090B`) with a square-cornered artboard framed cleanly against dark backgrounds.
- Floating tactile light-table left dock (`rounded-2xl`) and anchored topbar/inspector panels with distinct luminance elevation (`#0F0F13` rail, `#0C0C10` wells, `#141419` panels, `#1E1E26` controls, `#1B1B22` popovers/dialogs).
- Reserved Porcelain (`#F4F4F5`) exclusively for primary creation/output CTAs, paired with Optical Ice (`#5FBDF0` / `#3B97C9` / `#152836`) for active navigation, toggles, selected layers, slider fill, and keyboard focus rings.
- Small sans-serif labels and tabular monospaced readouts (`Plus Jakarta Sans` + `JetBrains Mono`).

## Colors

The editor pairs neutral dark graphite surfaces with high-contrast borders (`#777780`, ≥ 3:1 WCAG 1.4.11) and readable metadata (`#94949E`, ≥ 4.9:1 WCAG 1.4.3). Background presets, photos, and widget themes supply expressive color inside the artboard.

### Primary

Use Porcelain (`#F4F4F5`, hover `#FFFFFF`, dark ink `#09090B`) strictly for the dominant primary CTA of each surface: `Exportar` in the editor topbar, `Adicionar texto` in the text drawer, `Novo projeto` in the library header, `Play` on the video scrubber, `Concluir`/`Fechar` in dialogs, and primary form submission in auth/mobile upload.

### Functional Accent (Optical Ice)

Use Optical Ice (`#5FBDF0` foreground/focus ring, `#3B97C9` border, `#152836` tinted fill) solely for active tool tabs, active `ScreenBar` screen tabs, `SegmentedControl` active thumbs, active `Safe Area` and `Mover fundo` toggles, selected layer rows, multi-selection reference layer outlines, slider progress tracks, and universal `:focus-visible` outlines.

### Semantic Status & Danger

- **Error / Destructive**: Solid danger buttons use `#C3222A` (hover `#AB0C1D`) with white text (≥ 5.8:1). Error callouts pair `#260D10` surface, `#B04D54` border, and `#FFA5A6` text.
- **Success**: Confirmation and live connection pills pair `#101E17` surface, `#38885F` border, and `#86EFAC` text.
- **Warning / Conflict**: Sync conflict and warning banners use amber border/text accents over dark elevated panels.

### Neutral Surfaces & Text

- **Surfaces**: Stage `#09090B` -> Well `#0C0C10` -> Rail/ScreenBar `#0F0F13` -> Panel `#141419` -> Floating Dialog/Popover `#1B1B22` -> Control `#1E1E26` -> Hover `#272731` -> Active `#30303C`.
- **Borders & Tracks**: Structural dividers `#2B2B34`; subtle framing `#3B3B46`; interactive control borders `#777780` (hover `#9696A0`); slider & progress tracks `#707079`.
- **Typography**: Primary `#F4F4F5`, Secondary `#E4E4E7`, Muted `#B4B4BC`, Label `#A1A1AA`, Metadata `#94949E`, Dimmed interactive `#8D8D97`.

## Typography

Plus Jakarta Sans sets the editor interface (`--ds-text-*` tokens). Panel headings and section titles use uppercase tracking (`11px` semibold `0.06em` `#E4E4E7`) to clearly separate property groups from field labels (`11px–12px` medium `#B4B4BC`). JetBrains Mono (`font-ui-mono`) supplies tabular numerals for zoom, sizes, rotation angles, countdowns, dimensions, and playback readouts.

Artwork typography is editable and intentionally excluded from UI Chrome token restrictions (`src/data/presets.ts`, `src/components/widgets/`).

## Layout

The 52 px top bar spans a full-viewport editor. Below it, the floating light-table dock (`64 px` / `70 px` rail + collapsible drawer, auto-collapsed below `960 px` viewport width) sits on the left, the `ScreenBar` + `CanvasStage` occupy the flexible center, and the `Inspector` + bottom `Camadas` panel sit on the right.

## Components

### Canonical Button Variants (`src/index.css`)

1. **Primary (`.studio-btn-primary`)**: Porcelain fill `#F4F4F5` -> `#FFFFFF` hover, `#09090B` text.
2. **Secondary (`.studio-btn-secondary`)**: `#1E1E26` fill, `#777780` border, `#F4F4F5` text -> `#272731` / `#9696A0` hover.
3. **Ghost (`.studio-btn-ghost`)**: Transparent resting surface, `#E4E4E7` text -> `#272731` fill + `#3B3B46` border on hover.
4. **Danger (`.studio-btn-danger`)**: `#C3222A` fill, `#FFFFFF` text -> `#AB0C1D` hover.

All interactive controls expose a `2px solid #5FBDF0` `:focus-visible` outline (`outline-offset: 2px`) and `>= 24×24 px` hit targets (WCAG 2.5.8).

### Source Files

Editor chrome & surfaces live in `src/index.css`, `src/App.tsx`, `src/components/Topbar.tsx`, `src/components/Sidebar.tsx`, `src/components/ScreenBar.tsx`, `src/components/CanvasStage.tsx`, `src/components/Inspector.tsx`, `src/components/BackgroundFramingControls.tsx`, `src/components/SegmentedControl.tsx`, `src/components/ProjectsLibrary.tsx`, `src/components/ProjectDialogs.tsx`, `src/components/ProjectThumbnail.tsx`, `src/components/ExportModal.tsx`, `src/components/PhoneUploadModal.tsx`, `src/auth/AuthScreen.tsx`, `src/auth/AuthForms.tsx`, `src/phone/PhoneUploadPage.tsx`, and `src/phone/upload.css`.

## Do's and Don'ts

- Do reserve Porcelain `#F4F4F5` for the primary CTA of each surface; use Optical Ice `#5FBDF0` / `#3B97C9` / `#152836` for active states and focus rings.
- Do give interactive inputs, buttons, and tracks explicit `>= 3.0:1` boundaries (`#777780` / `#707079`) and text `>= 4.5:1` (`#94949E` minimum).
- Do keep layer actions, drag grips, and keyboard shortcuts visible without requiring hover or clearing selection.
- Do use tabular numerals (`font-ui-mono`) for zoom, time, dimensions, and editing values.
- Don't use one-sided vertical accent bars on rounded containers; use full borders, tints, or leading icons.
- Don't bake selection outlines, snap guides, framing banners, or safe-area overlays into exports.
- Don't carry artwork preset colors or display type styles into the editor controls.
