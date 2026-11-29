---
name: "Daily Studio"
description: "A digital darkroom for precise composition on a vertical artboard."
colors:
  primary: "#F4F4F5"
  primary-hover: "#FFFFFF"
  workspace: "#09090B"
  rail: "#0D0D0F"
  panel: "#111113"
  dialog: "#141417"
  control: "#18181B"
  divider: "#1F1F23"
  control-hover: "#222226"
  stroke: "#27272A"
  hover-stroke: "#3F3F46"
  focus-stroke: "#52525B"
  text-secondary: "#E4E4E7"
  text-muted: "#A1A1AA"
  text-label: "#8E8E93"
  text-metadata: "#71717A"
  error-bg: "#1F1215"
  error-stroke: "#4C1D24"
  error-text: "#FCA5A5"
  rail-hover: "#161619"
  text-subtle: "#D4D4D8"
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
  track: "2px"
  scrollbar: "3px"
  compact: "6px"
  control: "8px"
  card: "12px"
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
  safe-area-button:
    backgroundColor: "{colors.control}"
    textColor: "{colors.text-subtle}"
    typography: "{typography.field-label}"
    rounded: "{rounded.control}"
    padding: "0px 12px"
    height: "32px"
  safe-area-button-active:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.workspace}"
  project-name:
    backgroundColor: "transparent"
    textColor: "{colors.text-secondary}"
    typography: "{typography.field-label}"
    rounded: "{rounded.compact}"
    padding: "4px 8px"
    width: "180px"
  project-name-focus:
    backgroundColor: "{colors.control}"
  tool-tab:
    backgroundColor: "transparent"
    textColor: "{colors.text-label}"
    typography: "{typography.tool-label}"
    rounded: "{rounded.control}"
    padding: "10px 0px"
    width: "54px"
  tool-tab-active:
    backgroundColor: "{colors.control-hover}"
    textColor: "{colors.primary-hover}"
  upload-tile:
    backgroundColor: "{colors.control}"
    textColor: "{colors.text-secondary}"
    typography: "{typography.field-label}"
    rounded: "{rounded.control}"
    padding: "14px 8px"
  upload-tile-hover:
    backgroundColor: "{colors.control-hover}"
  range-slider:
    backgroundColor: "{colors.stroke}"
    rounded: "{rounded.track}"
    height: "4px"
  export-dialog:
    backgroundColor: "{colors.dialog}"
    textColor: "{colors.primary}"
    rounded: "{rounded.card}"
  layer-row:
    backgroundColor: "transparent"
    textColor: "{colors.text-muted}"
    typography: "{typography.layer-label}"
    rounded: "{rounded.compact}"
    padding: "6px 8px"
  layer-row-selected:
    backgroundColor: "{colors.control-hover}"
    textColor: "{colors.primary-hover}"
---

# Design System: Daily Studio

## Overview

**Creative North Star** · Digital darkroom

Daily Studio is a digital darkroom for composing a vertical story with precise control. The preview stays between compact creation tools and a dedicated inspector. Numeric readouts, visible selection, and alignment guides give each edit a clear reference.

Graphite surfaces and porcelain actions make the controls easy to scan. The artboard carries the workspace’s deepest shadow. Within the frame, photographs, gradients, expressive type, and widget themes belong to the composition.

**Key characteristics**

- Near-black dotted stage with a square-cornered 9:16 artboard.
- Graphite panels with compact spacing and light action states.
- Small sans-serif labels and tabular monospaced readouts.

## Colors

The editor uses near-black and graphite surfaces with neutral state changes. Background presets, photos, and widget themes supply color inside the artboard.

### Primary

Use porcelain for the main export action, selected Safe Area, and strong text. The export button moves to white on hover.

### Tertiary

Export errors pair a dark red panel and red border with pale red copy. Normal export progress uses a white bar, gray track, and numeric readout.

### Neutral

The stage is near-black, the tool rail sits a step lighter, and the main panels share a graphite fill. Control surfaces and hover fills add further tonal steps. Panel dividers and control borders carry the boundaries. Secondary labels recede through light gray, muted gray, and metadata gray.

## Typography

Plus Jakarta Sans sets the editor interface. The wordmark and export dialog title use 14 px semibold. Action labels and panel headings use 12 px semibold, while ordinary controls use 12 px medium. Panel captions use 11 px and the rail labels use 10 px medium. JetBrains Mono supplies tabular numerals for zoom, sizes, rotation angles, shortcut hints, playback, and export progress.

Artwork typography is editable. The initial composition pairs a Playfair Display headline with a Space Mono caption. The available text families and the artwork presets are defined in `@src/data/presets.ts`.

## Layout

The 52 px top bar spans a full-viewport editor. Below it, the 68 px tool rail and the tool drawer sit to the left, the artboard stage takes the flexible center, and the inspector sits to the right. The panels scroll internally. The inspector anchors a separate layers list at the bottom, capped at 210 px.

| Region | Default | At wider viewports |
| --- | ---: | --- |
| Project-name field | 180 px | 220 px at 1,024 px |
| Tool drawer | 276 px | 292 px at 1,280 px |
| Inspector | 296 px | 312 px at 1,280 px |

The current layout retains its desktop columns at narrow widths. At 768 px, the center stage is narrower than the fit-scaled artboard and clips its sides. Panel bodies use 16 px padding, and control groups often use 6–8 px gaps. The centered stage uses 24 px padding and a 24 px dot grid. Fit zoom scales the 1,080 × 1,920 px artboard to the available stage, between 18% and 100%. Fixed 50%, 75%, and 100% views use the scrollable stage. A video background adds playback controls below the artboard.

## Elevation & Depth

The panels use flat fills and one-pixel dividers. The artboard gets the strongest depth cue, a broad black shadow and a faint white outline. Toolbar menus and the export dialog use heavier local shadows. The export dialog adds a translucent black scrim with a light blur, and optional frosted artwork styles use blur within the composition.

## Shapes

The artboard and panel edges are square. Compact fields and layer rows use 6 px corners, standard controls and rail tabs use 8 px, and larger cards and the export dialog use 12 px. Range thumbs and the progress track are fully rounded. Circular artboard handles and thin white guides stay legible over changing media.

## Components

### Toolbar actions

`Exportar` uses a light fill with dark icon and text on a 32 px control. Paired undo and redo icons sit in a compact dark group and dim when unavailable. Zoom shows its value in mono. `Safe Area` uses a light fill only while enabled. Menus use bordered graphite surfaces with compact rows and tonal hover fills. The project name is a transparent inline field that gains a border on hover and a dark fill with a lighter border on focus.

### Tool rail and tiles

Stack a 17 px outline icon above a short label in each 54 px tab. Selected tabs use a graphite fill and white text. Media upload tiles use a two-column grid, each with a bordered surface, icon, title, and a small format hint. Preset thumbnails pair compact labels with previews and a visible selection stroke.

### Inspector and layers

Group properties under a small title with a value readout beside each slider. The neutral range control uses a 4 px track and a 12 px white thumb. Layer rows pair a type icon and truncated title with visibility and lock controls. The selected row uses a tonal fill, and hidden layers appear dimmed. Control states transition briefly in place.

### Artboard and guides

The artboard clips its background and ordered layers to the vertical frame. Editing a selected layer adds a white outline, corner resize handles, and a rotation control when unlocked. Center snapping shows white horizontal or vertical guides. The optional Safe Area overlay places translucent bands at the top and bottom with dashed inner edges and simulated posting controls.

### Export dialog

The dialog is centered and capped at 420 px. A title row identifies the format, a status row pairs progress text with a monospaced percentage, and the footer holds the available action. The same panel shows completion or a bordered error block when export ends.

Component sources are `@src/components/Topbar.tsx`, `@src/components/Sidebar.tsx`, `@src/components/Inspector.tsx`, `@src/components/CanvasStage.tsx`, and `@src/components/ExportModal.tsx`. Shared type, scrollbar, range, and stage styles are in `@src/index.css`.

## Do's and Don'ts

- Do use porcelain for the main export action and the active Safe Area toggle.
- Do anchor selection to a tonal fill in the tool rail and layer list.
- Do use tabular numerals for zoom, time, dimensions, and editing values.
- Don't bake selection outlines, snap guides, or safe-area overlays into exports.
- Don't carry template colors or type styles into the editor controls.
