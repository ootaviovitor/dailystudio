export interface FrostedRegion {
  kind: 'rect' | 'path';
  cx: number;
  cy: number;
  unscaledWidth: number;
  unscaledHeight: number;
  rotation: number;
  scale: number;
  opacity: number;
  blur: number;
  radius: number;
  pathData: string;
  fillColor: string;
  clipPath: Path2D | null;
}

export function hexToRgba(color: string, alpha: number): string | null {
  const hex = color.trim();
  const short = /^#([0-9a-f]{3})$/i.exec(hex);
  if (short) {
    const [r, g, b] = short[1].split('').map((ch) => parseInt(ch + ch, 16));
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  const full = /^#([0-9a-f]{6})$/i.exec(hex);
  if (full) {
    const value = parseInt(full[1], 16);
    const r = (value >> 16) & 255;
    const g = (value >> 8) & 255;
    const b = value & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return null;
}

export function resolveFrostedFill(el: HTMLElement): string {
  const base = el.dataset.frostedFillBase;
  const alphaRaw = el.dataset.frostedFillAlpha;
  if (base && alphaRaw) {
    const alpha = Number(alphaRaw);
    const converted = Number.isFinite(alpha) ? hexToRgba(base, alpha) : null;
    if (converted) return converted;
  }
  if (el.dataset.frostedFill) {
    return el.dataset.frostedFill;
  }
  return getComputedStyle(el).backgroundColor;
}

export function buildRoundedRectPath(
  width: number,
  height: number,
  radius: number,
): Path2D {
  const path = new Path2D();
  const r = Math.min(Math.max(0, radius), width / 2, height / 2);
  if (typeof path.roundRect === 'function') {
    path.roundRect(0, 0, width, height, r);
    return path;
  }
  path.moveTo(r, 0);
  path.lineTo(width - r, 0);
  path.quadraticCurveTo(width, 0, width, r);
  path.lineTo(width, height - r);
  path.quadraticCurveTo(width, height, width - r, height);
  path.lineTo(r, height);
  path.quadraticCurveTo(0, height, 0, height - r);
  path.lineTo(0, r);
  path.quadraticCurveTo(0, 0, r, 0);
  path.closePath();
  return path;
}

/**
 * Measures frosted/glass surface bounds in 1:1 artboard pixel coordinates so
 * Canvas 2D compositing can apply real backdrop blur over image and video media.
 */
export function extractFrostedRegions(artboardEl: HTMLElement): FrostedRegion[] {
  const artboardRect = artboardEl.getBoundingClientRect();
  if (!artboardRect.width || !artboardRect.height) return [];

  const regions: FrostedRegion[] = [];
  for (const el of artboardEl.querySelectorAll<HTMLElement>('[data-frosted-surface="true"]')) {
    const layerEl = el.closest<HTMLElement>('[data-layer-id]');
    const rotation = Number(layerEl?.dataset.layerRotation ?? 0) || 0;
    const scale = Number(layerEl?.dataset.layerScale ?? 1) || 1;
    const opacity = Number(layerEl?.dataset.layerOpacity ?? 1);
    const safeOpacity = Number.isFinite(opacity) ? opacity : 1;

    const style = getComputedStyle(el);
    const unscaledWidth = parseFloat(style.width) || el.offsetWidth;
    const unscaledHeight = parseFloat(style.height) || el.offsetHeight;
    if (unscaledWidth <= 0 || unscaledHeight <= 0) continue;

    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2 - artboardRect.left;
    const cy = rect.top + rect.height / 2 - artboardRect.top;

    const kind = el.dataset.frostedKind === 'path' ? 'path' : 'rect';
    const blur = Math.max(0, Number(el.dataset.frostedBlur ?? 22) || 0);
    const radius = Math.max(0, Number(el.dataset.frostedRadius ?? 0) || 0);
    const pathData = el.dataset.frostedPath ?? '';
    const fillColor = resolveFrostedFill(el);

    let clipPath: Path2D | null = null;
    if (typeof Path2D !== 'undefined') {
      clipPath = kind === 'path' && pathData
        ? new Path2D(pathData)
        : buildRoundedRectPath(unscaledWidth, unscaledHeight, radius);
    }

    regions.push({
      kind,
      cx,
      cy,
      unscaledWidth,
      unscaledHeight,
      rotation,
      scale,
      opacity: safeOpacity,
      blur,
      radius,
      pathData,
      fillColor,
      clipPath,
    });
  }
  return regions;
}

export function compositeFrostedBackdrops(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  backdropSource: CanvasImageSource,
  regions: readonly FrostedRegion[],
  width: number,
  height: number,
): void {
  if (!regions.length) return;
  for (const region of regions) {
    if (!region.clipPath) continue;
    ctx.save();
    ctx.globalAlpha = region.opacity;
    ctx.translate(region.cx, region.cy);
    if (region.rotation !== 0) ctx.rotate((region.rotation * Math.PI) / 180);
    if (region.scale !== 1) ctx.scale(region.scale, region.scale);
    ctx.translate(-region.unscaledWidth / 2, -region.unscaledHeight / 2);
    ctx.clip(region.clipPath);
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    const effectiveBlur = region.blur * region.scale;
    if (effectiveBlur > 0) {
      ctx.filter = `blur(${effectiveBlur}px)`;
    }
    ctx.drawImage(backdropSource, 0, 0, width, height);
    ctx.filter = 'none';
    ctx.fillStyle = region.fillColor;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}
