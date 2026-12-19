export interface MeasuredLineBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface LineHighlightOptions {
  paddingX: number;
  lineHeight: number;
  lineGap: number;
  radius?: number;
}

/**
 * Vertical gap between consecutive line highlight boxes as a ratio of fontSize
 * (~0.15em ≈ 7.5px at 50px font on a 1080×1920 canvas).
 */
export const LINE_GAP_RATIO = 0.15;

export function getLineHighlightGap(fontSize: number): number {
  return Math.max(0, fontSize * LINE_GAP_RATIO);
}

const POINT_EPSILON = 0.01;

function fmt(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

/**
 * Merges multiple DOM client rects (e.g. from bidi text or inline formatting spans
 * such as bold runs) that sit on the same visual line into one bounding box per line.
 */
export function mergeLineFragments(
  fragments: readonly MeasuredLineBox[],
  lineHeight: number,
): MeasuredLineBox[] {
  const lines: MeasuredLineBox[] = [];
  const threshold = Math.max(1, lineHeight * 0.45);

  for (const rect of fragments) {
    if (rect.right - rect.left <= 0 || rect.bottom - rect.top <= 0) continue;
    const centerY = (rect.top + rect.bottom) / 2;
    const existing = lines.find(
      (line) => Math.abs((line.top + line.bottom) / 2 - centerY) < threshold,
    );
    if (existing) {
      existing.left = Math.min(existing.left, rect.left);
      existing.right = Math.max(existing.right, rect.right);
      existing.top = Math.min(existing.top, rect.top);
      existing.bottom = Math.max(existing.bottom, rect.bottom);
    } else {
      lines.push({ ...rect });
    }
  }

  return lines.sort((a, b) => a.top - b.top);
}

function rectPath(
  left: number,
  top: number,
  right: number,
  bottom: number,
  radius: number,
): string {
  const r = Math.min(Math.max(0, radius), (right - left) / 2, (bottom - top) / 2);
  if (r <= POINT_EPSILON) {
    return `M ${fmt(left)} ${fmt(top)} H ${fmt(right)} V ${fmt(bottom)} H ${fmt(left)} Z`;
  }
  return [
    `M ${fmt(left + r)} ${fmt(top)}`,
    `H ${fmt(right - r)}`,
    `Q ${fmt(right)} ${fmt(top)} ${fmt(right)} ${fmt(top + r)}`,
    `V ${fmt(bottom - r)}`,
    `Q ${fmt(right)} ${fmt(bottom)} ${fmt(right - r)} ${fmt(bottom)}`,
    `H ${fmt(left + r)}`,
    `Q ${fmt(left)} ${fmt(bottom)} ${fmt(left)} ${fmt(bottom - r)}`,
    `V ${fmt(top + r)}`,
    `Q ${fmt(left)} ${fmt(top)} ${fmt(left + r)} ${fmt(top)}`,
    'Z',
  ].join(' ');
}

/**
 * Builds an SVG path with one individual width-fitted rectangle per text line,
 * separated vertically by `lineGap` (defaulting to sharp 90° corners when radius = 0).
 */
export function buildLineHighlightPath(
  lines: readonly MeasuredLineBox[],
  options: LineHighlightOptions,
): string {
  const sorted = [...lines]
    .filter((line) => line.right - line.left > 0 && line.bottom - line.top > 0)
    .sort((a, b) => a.top - b.top);
  if (!sorted.length) return '';

  const { paddingX, lineHeight, lineGap, radius = 0 } = options;
  const effectiveLineHeight = Math.max(1, lineHeight);
  const clampedGap = Math.min(Math.max(0, lineGap), effectiveLineHeight * 0.5);
  const halfHeight = (effectiveLineHeight - clampedGap) / 2;

  return sorted
    .map((line) => {
      const centerY = (line.top + line.bottom) / 2;
      return rectPath(
        line.left - paddingX,
        centerY - halfHeight,
        line.right + paddingX,
        centerY + halfHeight,
        radius,
      );
    })
    .join(' ');
}
