import { getFormat, type ProjectFormatId } from '../formats.ts';
import type { Layer } from '../types.ts';

export type Alignment = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom';
export type LayerBounds = Record<Alignment, number>;

export function getLayerBounds(
  { x, y, rotation }: Pick<Layer, 'x' | 'y' | 'rotation'>,
  width: number,
  height: number,
): LayerBounds {
  const radians = rotation * Math.PI / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  const halfWidth = (width * cos + height * sin) / 2;
  const halfHeight = (width * sin + height * cos) / 2;
  return {
    left: x - halfWidth, centerX: x, right: x + halfWidth,
    top: y - halfHeight, centerY: y, bottom: y + halfHeight,
  };
}

export function measureLayerBounds(artboard: HTMLElement, layers: Layer[]) {
  const byId = new Map(layers.map((layer) => [layer.id, layer]));
  const bounds = new Map<string, LayerBounds>();
  for (const element of artboard.querySelectorAll<HTMLElement>('[data-layer-id]')) {
    const layer = byId.get(element.dataset.layerId ?? '');
    if (!layer?.visible) continue;
    const style = getComputedStyle(element);
    const width = parseFloat(style.width);
    const height = parseFloat(style.height);
    if (width > 0 && height > 0) bounds.set(layer.id, getLayerBounds(layer, width, height));
  }
  return bounds;
}

export function alignLayerPositions(
  layers: Layer[],
  selectedIds: string[],
  bounds: ReadonlyMap<string, LayerBounds>,
  alignment: Alignment,
) {
  const reference = bounds.get(selectedIds[0]);
  if (!reference) return layers;
  const targets = new Set(selectedIds.slice(1));
  const coordinate = alignment === 'left' || alignment === 'centerX' || alignment === 'right' ? 'x' : 'y';
  let changed = false;
  const aligned = layers.map((layer) => {
    if (!targets.has(layer.id) || !layer.visible || layer.locked) return layer;
    const box = bounds.get(layer.id);
    if (!box) return layer;
    const offset = reference[alignment] - box[alignment];
    if (Math.abs(offset) < 0.0001) return layer;
    changed = true;
    return { ...layer, [coordinate]: layer[coordinate] + offset };
  });
  return changed ? aligned : layers;
}

const SNAP_THRESHOLD = 14;

function snapAxis(
  proposed: number,
  source: LayerBounds | undefined,
  targets: LayerBounds[],
  center: 'centerX' | 'centerY',
  edges: ['left', 'right'] | ['top', 'bottom'],
  canvasCenter: number,
) {
  let distance = Infinity;
  let delta = 0;
  let guide: number | null = null;
  function consider(from: number, to: number) {
    const difference = to - from;
    if (Math.abs(difference) <= SNAP_THRESHOLD && Math.abs(difference) < distance) {
      distance = Math.abs(difference);
      delta = difference;
      guide = to;
    }
  }
  consider(proposed, canvasCenter);
  if (source) {
    const movement = proposed - source[center];
    for (const target of targets) {
      consider(proposed, target[center]);
      for (const edge of edges) {
        for (const targetEdge of edges) consider(source[edge] + movement, target[targetEdge]);
      }
    }
  }
  return { position: proposed + delta, guide };
}

export function snapLayerPosition(
  x: number,
  y: number,
  source: LayerBounds | undefined,
  targets: LayerBounds[],
  formatId: ProjectFormatId = 'story',
) {
  const { width, height } = getFormat(formatId);
  const horizontal = snapAxis(x, source, targets, 'centerX', ['left', 'right'], width / 2);
  const vertical = snapAxis(y, source, targets, 'centerY', ['top', 'bottom'], height / 2);
  return { x: horizontal.position, y: vertical.position, guideX: horizontal.guide, guideY: vertical.guide };
}

type LayerEdge = 'left' | 'right' | 'top' | 'bottom';
const RESIZE_AXES = [
  { guide: 'guideX', edges: ['left', 'right'] },
  { guide: 'guideY', edges: ['top', 'bottom'] },
] as const;

// Width and proportional scaling each have one degree of freedom. Solve for
// the size that puts a moving edge on the guide while keeping the anchor fixed.
export function snapResizeValue(
  proposed: number,
  limits: { min: number; max: number },
  pixelsPerValue: number,
  targets: LayerBounds[],
  boundsAt: (size: number) => LayerBounds,
  measuredBoundsAt = boundsAt,
) {
  const value = Math.min(limits.max, Math.max(limits.min, proposed));
  const unsnapped = { value, guideX: null, guideY: null };
  if (!targets.length) return unsnapped;
  const current = boundsAt(value);
  const step = boundsAt(value + 1);
  const matches: {
    value: number;
    distance: number;
    edge: LayerEdge;
    guide: number;
    axis: 'guideX' | 'guideY';
  }[] = [];
  for (const { guide: axis, edges } of RESIZE_AXES) {
    for (const edge of edges) {
      const rate = step[edge] - current[edge];
      if (Math.abs(rate) < 1e-6) continue;
      for (const target of targets) {
        for (const targetEdge of edges) {
          const guide = target[targetEdge];
          const size = value + (guide - current[edge]) / rate;
          const distance = Math.abs(size - proposed) * pixelsPerValue;
          if (size >= limits.min && size <= limits.max && distance <= SNAP_THRESHOLD) {
            matches.push({ value: size, distance, edge, guide, axis });
          }
        }
      }
    }
  }

  matches.sort((a, b) => a.distance - b.distance);
  for (const match of matches) {
    const measured = measuredBoundsAt(match.value);
    // Rotated text can wrap onto another line at the proposed width.
    const aligns = (candidate: (typeof matches)[number]) => Math.abs(measured[candidate.edge] - candidate.guide) <= 0.25;
    if (!aligns(match)) continue;
    const other = matches.find((candidate) => candidate.axis !== match.axis && aligns(candidate));
    return {
      ...unsnapped,
      value: match.value,
      [match.axis]: match.guide,
      ...(other && { [other.axis]: other.guide }),
    };
  }
  return unsnapped;
}
