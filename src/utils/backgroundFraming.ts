import { CANVAS_HEIGHT, CANVAS_WIDTH, type BackgroundConfig } from '../types.ts';

export type MediaSize = { width: number; height: number };
export type BackgroundRect = MediaSize & { left: number; top: number };
export type FramingPatch = Partial<Pick<BackgroundConfig, 'scale' | 'offsetX' | 'offsetY'>>;
export type BackgroundAlignment = 'left' | 'center' | 'right' | 'top' | 'bottom';

export interface FramingGesture {
  preview: (patch: FramingPatch) => void;
  commit: (patch: FramingPatch) => void;
  cancel: () => void;
}

export function getBackgroundGeometry(background: BackgroundConfig, media: MediaSize) {
  const widthRatio = CANVAS_WIDTH / media.width;
  const heightRatio = CANVAS_HEIGHT / media.height;
  const contain = Math.min(widthRatio, heightRatio);
  const fit = background.type === 'image' ? Math.min(1, contain) : contain;
  const cover = Math.max(widthRatio, heightRatio);
  const base = background.type === 'image' && background.imageSizing === 'fit' ? fit : cover;
  const width = media.width * base * background.scale;
  const height = media.height * base * background.scale;

  return {
    rect: {
      width,
      height,
      left: (CANVAS_WIDTH - width) / 2 + (background.offsetX / 100) * CANVAS_WIDTH,
      top: (CANVAS_HEIGHT - height) / 2 + (background.offsetY / 100) * CANVAS_HEIGHT,
    },
    fitScale: fit / base,
    coverScale: cover / base,
  };
}

export type BackgroundGeometry = ReturnType<typeof getBackgroundGeometry>;

export function alignBackground(rect: BackgroundRect, alignment: BackgroundAlignment): FramingPatch {
  const leftOffset = (rect.width / CANVAS_WIDTH - 1) * 50;
  const topOffset = (rect.height / CANVAS_HEIGHT - 1) * 50;
  switch (alignment) {
    case 'left': return { offsetX: leftOffset };
    case 'right': return { offsetX: -leftOffset };
    case 'top': return { offsetY: topOffset };
    case 'bottom': return { offsetY: -topOffset };
    case 'center': return { offsetX: 0, offsetY: 0 };
  }
}

export function getFramingLimits(background: BackgroundConfig, geometry: BackgroundGeometry) {
  const { rect, fitScale, coverScale } = geometry;
  const positionLimit = background.type === 'image' ? 100 : 40;
  const horizontal = Math.max(positionLimit, Math.abs(background.offsetX), Math.abs(rect.width / CANVAS_WIDTH - 1) * 50);
  const vertical = Math.max(positionLimit, Math.abs(background.offsetY), Math.abs(rect.height / CANVAS_HEIGHT - 1) * 50);
  return {
    zoomMin: 100 * Math.min(background.type === 'image' ? 0.2 : 1, fitScale, background.scale),
    zoomMax: 100 * Math.max(2.4, coverScale, background.scale),
    horizontal,
    vertical,
  };
}
