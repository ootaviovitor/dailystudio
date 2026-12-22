import { getFormat, type ProjectFormatId } from '../formats.ts';
import type { Layer, TextLayer } from '../types.ts';

export const MIN_FONT_SIZE = 12;
export const MAX_FONT_SIZE = 360;
export const MIN_WIDGET_SCALE = 0.25;
export const MAX_WIDGET_SCALE = 4;
export const MIN_RETRO_CLOCK_WIDTH = 326;

export function getMaxLayerWidth(formatId: ProjectFormatId = 'story') {
  return getFormat(formatId).width * 2;
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function getLayerScale(layer: Layer) {
  return layer.scale ?? 1;
}

export function keepsWidgetProportions(layer: Layer) {
  return layer.type === 'widget' && (
    layer.widgetType === 'check' ||
    layer.widgetType === 'mention' ||
    layer.widgetType === 'taskList' ||
    layer.widgetType === 'focusDays'
  );
}

export function getScaleLimits(layer: Layer) {
  return layer.type === 'text'
    ? { min: MIN_FONT_SIZE / layer.fontSize, max: MAX_FONT_SIZE / layer.fontSize }
    : { min: MIN_WIDGET_SCALE, max: MAX_WIDGET_SCALE };
}

export const DEFAULT_LINE_HIGHLIGHT_RADIUS = 0;
export const MAX_LINE_HIGHLIGHT_RADIUS = 32;

export function hasTextBackground(layer: TextLayer) {
  return layer.backgroundEnabled ?? (
    layer.stylePreset === 'solid' ||
    layer.stylePreset === 'glass' ||
    layer.stylePreset === 'lineHighlight'
  );
}

export function getTextBackgroundOpacity(layer: TextLayer) {
  return clamp(layer.backgroundOpacity ?? 1, 0, 1);
}

export function getTextBackgroundRadius(layer: TextLayer) {
  return clamp(layer.backgroundRadius ?? DEFAULT_LINE_HIGHLIGHT_RADIUS, 0, MAX_LINE_HIGHLIGHT_RADIUS);
}

export function getTextGlowColor(layer: TextLayer) {
  return layer.glowColor ?? layer.backgroundColor;
}

export function getTextPadding(layer: TextLayer) {
  if (layer.stylePreset === 'lineHighlight' && hasTextBackground(layer)) {
    return {
      x: Math.max(8, Math.round(layer.fontSize * 0.28)),
      y: Math.max(4, Math.round(layer.fontSize * 0.12)),
    };
  }
  if (hasTextBackground(layer)) {
    return { x: layer.fontSize * 0.32, y: layer.fontSize * 0.22 };
  }
  return layer.stylePreset === 'neon' ? { x: 24, y: 16 } : { x: 18, y: 12 };
}

export function getMinLayerWidth(layer: Layer) {
  if (layer.type === 'text') return getTextPadding(layer).x * 2 + layer.fontSize * 1.4;
  if (layer.widgetType === 'check') return 204;
  if (layer.widgetType === 'mention') return 172;
  if (layer.widgetType === 'taskList') return 280;
  if (layer.widgetType === 'focusDays') return 260;
  return layer.clock?.visual === 'minimal' || layer.clock?.visual === 'glass'
    ? 0
    : MIN_RETRO_CLOCK_WIDTH;
}

export function getClockContentMinWidth(layerElement: Element) {
  const face = layerElement.querySelector<HTMLElement>('[data-clock-min-padding]');
  if (!face) return undefined;
  const style = getComputedStyle(face);
  const contentWidth = Math.max(...[...face.querySelectorAll('[data-clock-content]')]
    .map((part) => parseFloat(getComputedStyle(part).width)));
  return contentWidth + Number(face.dataset.clockMinPadding) * 2
    + parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
}

export function getLayerLayoutWidth(layer: Layer, formatId: ProjectFormatId = 'story') {
  const min = getMinLayerWidth(layer);
  const maxLayerWidth = getMaxLayerWidth(formatId);
  const manualWidth = keepsWidgetProportions(layer) ? undefined : layer.manualWidth;
  const width = manualWidth !== undefined
    ? clamp(manualWidth, min, Math.max(min, maxLayerWidth))
    : 'max-content';
  const wrapLimit = layer.type === 'text' ? layer.width : getFormat(formatId).width;
  return {
    width,
    minWidth: min,
    maxWidth: manualWidth === undefined ? Math.max(min, wrapLimit) : undefined,
  };
}

export function rotatePoint(x: number, y: number, degrees: number) {
  const angle = degrees * Math.PI / 180;
  return {
    x: x * Math.cos(angle) - y * Math.sin(angle),
    y: x * Math.sin(angle) + y * Math.cos(angle),
  };
}
