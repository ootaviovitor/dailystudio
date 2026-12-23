import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Heart,
  Pause,
  Play,
  RotateCw,
  Send,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  ScreenContent,
  Layer,
  LayerWidth,
  ProjectFormatId,
  ZoomMode,
} from '../types';
import { getFormat } from '../formats';
import {
  clamp, getClockContentMinWidth, getLayerScale, getMaxLayerWidth, getMinLayerWidth, getScaleLimits,
  keepsWidgetProportions, rotatePoint,
} from '../utils/layerGeometry';
import { getLayerBounds, measureLayerBounds, snapLayerPosition, snapResizeValue, type LayerBounds } from '../utils/layerAlignment';
import type { BackgroundRect, FramingGesture, MediaSize } from '../utils/backgroundFraming';
import { resolveVideoExportWindow } from '../utils/videoExportHelpers';
import { TextLayerContent } from './TextLayerContent';
import { WidgetRenderer } from './widgets/WidgetRenderer';
import {
  hasStudioDragItem,
  readStudioDragItem,
  type StudioDragItem,
} from '../utils/studioDrag';

interface CanvasStageProps {
  doc: ScreenContent;
  formatId: ProjectFormatId;
  selectedLayerId: string | null;
  selectedLayerIds: string[];
  editingLayerId: string | null;
  zoomMode: ZoomMode;
  showSafeArea: boolean;
  isExporting: boolean;
  isPreviewingBackground?: boolean;
  draggingItem?: StudioDragItem | null;
  artboardRef: React.RefObject<HTMLDivElement | null>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  backgroundRect?: BackgroundRect;
  onBeginBackgroundMove?: () => FramingGesture;
  onExitBackgroundMove?: () => void;
  onBackgroundMediaSize: (size: MediaSize) => void;
  onBackgroundVideoDuration?: (duration: number) => void;
  onEffectiveScaleChange: (scale: number) => void;
  onSelectedWidthChange: (size: LayerWidth | null) => void;
  onSelectLayer: (id: string | null, extend?: boolean) => void;
  onStartEditing: (id: string | null) => void;
  onUpdateLayer: (id: string, patch: Partial<Layer>, recordHistory?: boolean) => void;
  onRecordSnapshot: (snapshot: ScreenContent) => void;
  onDropStudioItem?: (item: StudioDragItem, position: { x: number; y: number }) => void;
  onDropMediaFile?: (file: File) => void;
}

interface InteractionStart {
  layerId: string;
  pointerId: number;
  startPointerX: number;
  startPointerY: number;
  startLayerX: number;
  startLayerY: number;
  startRotation: number;
  hasMutated: boolean;
  snapshot: ScreenContent;
}

const RESIZE_HANDLES = [
  { x: -1, y: -1, label: 'canto superior esquerdo' },
  { x: 0, y: -1, label: 'topo' },
  { x: 1, y: -1, label: 'canto superior direito' },
  { x: -1, y: 0, label: 'lado esquerdo' },
  { x: 1, y: 0, label: 'lado direito' },
  { x: -1, y: 1, label: 'canto inferior esquerdo' },
  { x: 0, y: 1, label: 'base' },
  { x: 1, y: 1, label: 'canto inferior direito' },
] as const;

type ResizeHandle = (typeof RESIZE_HANDLES)[number];

type ActiveInteraction = InteractionStart & (
  | { mode: 'drag'; bounds?: LayerBounds; targets: LayerBounds[] }
  | { mode: 'rotate'; startAngle: number }
  | {
      mode: 'resize';
      handle: ResizeHandle;
      width: number;
      height: number;
      minWidth: number;
      reflowsWidth: boolean;
      layer: Layer;
      lastValue: number;
      targets: LayerBounds[];
      measureHeight?: (width: number) => number;
    }
);

function resizeCursor(handle: ResizeHandle, rotation: number) {
  const angle = Math.atan2(handle.y, handle.x) * 180 / Math.PI + rotation;
  const index = ((Math.round(angle / 45) % 4) + 4) % 4;
  return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][index];
}

function getResizePatch(
  active: Extract<ActiveInteraction, { mode: 'resize' }>,
  dx: number,
  dy: number,
  maxLayerWidth: number,
) {
  const { handle, width, height, layer, reflowsWidth, measureHeight, targets } = active;
  const local = rotatePoint(dx, dy, -layer.rotation);
  const scale = getLayerScale(layer);
  const vectorX = handle.x * width;
  const vectorY = handle.y * height;
  const handleLengthSquared = vectorX ** 2 + vectorY ** 2;
  const ratio = 1 + (local.x * vectorX + local.y * vectorY) / handleLengthSquared;
  const proposed = reflowsWidth ? (width + local.x * handle.x) / scale : Math.round(scale * ratio * 10000) / 10000;
  const limits = reflowsWidth ? { min: active.minWidth, max: maxLayerWidth } : getScaleLimits(layer);
  const pixelsPerValue = reflowsWidth ? scale : Math.sqrt(handleLengthSquared) / scale;
  const measuredHeight = measureHeight?.(clamp(proposed, limits.min, limits.max)) ?? height;

  function boxAt(value: number, reflowHeight = measuredHeight) {
    const nextWidth = reflowsWidth ? value * scale : width * value / scale;
    const nextHeight = reflowsWidth ? reflowHeight : height * value / scale;
    const shift = rotatePoint(handle.x * (nextWidth - width) / 2, handle.y * (nextHeight - height) / 2, layer.rotation);
    return { x: layer.x + shift.x, y: layer.y + shift.y, nextWidth, nextHeight };
  }

  function boundsAt(value: number, reflowHeight?: number) {
    const { x, y, nextWidth, nextHeight } = boxAt(value, reflowHeight);
    return getLayerBounds({ x, y, rotation: layer.rotation }, nextWidth, nextHeight);
  }

  const snapped = snapResizeValue(proposed, limits, pixelsPerValue, targets, boundsAt,
    measureHeight ? (value) => boundsAt(value, measureHeight(value)) : undefined,
  );
  const naturalWidth = width / scale;
  const value = reflowsWidth && Math.abs(snapped.value - naturalWidth) < 0.02 ? naturalWidth : snapped.value;
  const dimensions: Partial<Layer> = reflowsWidth
    ? { manualWidth: value === naturalWidth ? layer.manualWidth : value }
    : { scale: value === scale ? layer.scale : value };
  const { x, y } = boxAt(value);
  return { ...snapped, value, patch: { ...dimensions, x, y } };
}

function measureTextHeight(layer: HTMLElement, text: HTMLElement, width: number) {
  const previousWidth = text.style.width;
  const previousMaxWidth = text.style.maxWidth;
  text.style.width = `${width}px`;
  text.style.maxWidth = 'none';
  try {
    return parseFloat(getComputedStyle(layer).height);
  } finally {
    text.style.width = previousWidth;
    text.style.maxWidth = previousMaxWidth;
  }
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

interface BackgroundMoveProps {
  offsetX: number;
  offsetY: number;
  onBeginGesture: () => FramingGesture;
}

function BackgroundMoveSurface({ offsetX, offsetY, onBeginGesture }: BackgroundMoveProps) {
  const surface = useRef<HTMLDivElement>(null);
  const framing = useRef({ offsetX, offsetY, onBeginGesture });
  const drag = useRef<(MediaSize & {
    id: number; x: number; y: number;
    start?: { offsetX: number; offsetY: number; gesture: FramingGesture };
  }) | null>(null);

  useLayoutEffect(() => {
    framing.current = { offsetX, offsetY, onBeginGesture };
  }, [offsetX, offsetY, onBeginGesture]);

  useLayoutEffect(() => {
    const element = surface.current;
    function cancel() {
      const pointer = drag.current;
      if (!pointer) return;
      drag.current = null;
      if (element?.hasPointerCapture(pointer.id)) element.releasePointerCapture(pointer.id);
      pointer.start?.gesture.cancel();
    }
    function handlePointer(event: PointerEvent) {
      const pointer = drag.current;
      if (!pointer || pointer.id !== event.pointerId) return;
      if (event.type === 'pointercancel') {
        cancel();
        return;
      }
      const finish = event.type === 'pointerup';
      if (finish) drag.current = null;
      const dx = event.clientX - pointer.x;
      const dy = event.clientY - pointer.y;
      if (!pointer.start && dx === 0 && dy === 0) return;
      const { offsetX, offsetY, onBeginGesture } = framing.current;
      const start = pointer.start ??= { offsetX, offsetY, gesture: onBeginGesture() };
      const patch = { offsetX: start.offsetX + dx * 100 / pointer.width, offsetY: start.offsetY + dy * 100 / pointer.height };
      if (finish) {
        start.gesture.commit(patch);
      } else {
        start.gesture.preview(patch);
      }
    }
    window.addEventListener('pointermove', handlePointer);
    window.addEventListener('pointerup', handlePointer);
    window.addEventListener('pointercancel', handlePointer);
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('pointermove', handlePointer);
      window.removeEventListener('pointerup', handlePointer);
      window.removeEventListener('pointercancel', handlePointer);
      window.removeEventListener('blur', cancel);
      cancel();
    };
  }, []);

  return (
    <div
      ref={surface}
      data-export-ignore="true"
      aria-hidden="true"
      className="absolute inset-0 z-50 cursor-grab touch-none active:cursor-grabbing"
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary || drag.current) return;
        event.stopPropagation();
        const { width, height } = event.currentTarget.getBoundingClientRect();
        if (!width || !height) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, width, height };
      }}
    />
  );
}

export const CanvasStage: React.FC<CanvasStageProps> = ({
  doc,
  formatId,
  selectedLayerId,
  selectedLayerIds,
  editingLayerId,
  zoomMode,
  showSafeArea,
  isExporting,
  isPreviewingBackground = false,
  draggingItem = null,
  artboardRef,
  videoRef,
  backgroundRect,
  onBeginBackgroundMove,
  onExitBackgroundMove,
  onBackgroundMediaSize,
  onBackgroundVideoDuration,
  onEffectiveScaleChange,
  onSelectedWidthChange,
  onSelectLayer,
  onStartEditing,
  onUpdateLayer,
  onRecordSnapshot,
  onDropStudioItem,
  onDropMediaFile,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState(0.38);
  const [snapGuideX, setSnapGuideX] = useState<number | null>(null);
  const [snapGuideY, setSnapGuideY] = useState<number | null>(null);
  const [rotatingAngle, setRotatingAngle] = useState<number | null>(null);
  const [dropPoint, setDropPoint] = useState<{ x: number; y: number; isFile: boolean } | null>(null);
  const interactionRef = useRef<ActiveInteraction | null>(null);
  const selectedLayerRef = useRef<HTMLDivElement>(null);
  const textEditRecorded = useRef(false);

  // Video playback bar state
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const format = getFormat(formatId);
  const canvasWidth = format.width;
  const canvasHeight = format.height;
  const maxLayerWidth = getMaxLayerWidth(formatId);
  const hasVideo = doc.background.type === 'video' && Boolean(doc.background.mediaUrl);
  const videoWindow = hasVideo
    ? resolveVideoExportWindow(doc.background, duration > 0 ? duration : null)
    : null;
  const effectiveMuted = isMuted || Boolean(doc.background.videoMuted);
  const mediaStyle: React.CSSProperties = backgroundRect ?? { visibility: 'hidden' };
  const scale = zoomMode === 'fit' ? fitScale : zoomMode;
  const selectedLayer = doc.layers.find((layer) => layer.id === selectedLayerId);
  const selectedVisible = selectedLayer?.visible;
  const selectedClock = selectedLayer?.type === 'widget' ? selectedLayer.clock : undefined;

  useEffect(() => {
    onEffectiveScaleChange(scale);
  }, [scale, onEffectiveScaleChange]);

  useLayoutEffect(() => {
    const el = selectedLayerRef.current;
    if (!el || !selectedLayerId) {
      onSelectedWidthChange(null);
      return;
    }
    const reportWidth = () => onSelectedWidthChange({
      id: selectedLayerId,
      width: parseFloat(getComputedStyle(el).width),
      minWidth: getClockContentMinWidth(el),
    });
    reportWidth();
    const observer = new ResizeObserver(reportWidth);
    observer.observe(el);
    for (const part of el.querySelectorAll('[data-clock-content]')) observer.observe(part);
    return () => observer.disconnect();
  }, [selectedLayerId, selectedVisible, selectedClock?.visual, selectedClock?.showDate, onSelectedWidthChange]);

  useLayoutEffect(() => {
    textEditRecorded.current = false;
  }, [editingLayerId]);

  // Measure available stage space cleanly via ResizeObserver
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const recompute = () => {
      const rect = el.getBoundingClientRect();
      const verticalReserve = hasVideo ? 112 : 56;
      const horizontalReserve = 64;
      const availW = Math.max(200, rect.width - horizontalReserve);
      const availH = Math.max(240, rect.height - verticalReserve);
      const computed = Math.min(availW / canvasWidth, availH / canvasHeight, 1);
      setFitScale(Math.max(0.18, Number(computed.toFixed(4))));
    };

    recompute();
    const observer = new ResizeObserver(recompute);
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasVideo, canvasWidth, canvasHeight]);

  // Sync video element when mediaUrl changes
  useEffect(() => {
    const v = videoRef.current;
    if (!hasVideo || !v) return;
    const startAt = doc.background.videoTrimStart ?? 0;
    setCurrentTime(startAt);
    setDuration(0);
    if (startAt > 0) v.currentTime = startAt;
    v.play()
      .then(() => setIsPlaying(true))
      .catch(() => setIsPlaying(false));
  }, [hasVideo, doc.background.mediaUrl, videoRef]);

  useEffect(() => {
    const v = videoRef.current;
    if (!hasVideo || !v || !videoWindow) return;
    if (
      v.currentTime < videoWindow.trimStart - 0.05
      || (videoWindow.trimEnd !== null && v.currentTime > videoWindow.trimEnd + 0.05)
    ) {
      v.currentTime = videoWindow.trimStart;
      setCurrentTime(videoWindow.trimStart);
    }
  }, [hasVideo, videoWindow?.trimStart, videoWindow?.trimEnd, videoRef]);

  const clientToLogical = (clientX: number, clientY: number) => {
    const rect = artboardRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left) / scale,
      y: (clientY - rect.top) / scale,
    };
  };

  // Global pointer move & up listeners for fluid manipulation
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const active = interactionRef.current;
      if (!active || active.pointerId !== e.pointerId) return;

      e.preventDefault();

      const commitFirstMutation = () => {
        if (!active.hasMutated) {
          active.hasMutated = true;
          onRecordSnapshot(active.snapshot);
        }
      };

      if (active.mode === 'drag') {
        const dx = (e.clientX - active.startPointerX) / scale;
        const dy = (e.clientY - active.startPointerY) / scale;

        if (!active.hasMutated && Math.hypot(dx, dy) < 2) return;
        commitFirstMutation();

        const { x, y, guideX, guideY } = snapLayerPosition(
          Math.round(active.startLayerX + dx), Math.round(active.startLayerY + dy), active.bounds, active.targets,
          formatId,
        );
        setSnapGuideX(guideX);
        setSnapGuideY(guideY);
        onUpdateLayer(active.layerId, { x, y }, false);
        return;
      }

      if (active.mode === 'resize') {
        const dx = e.clientX - active.startPointerX;
        const dy = e.clientY - active.startPointerY;
        if (!active.hasMutated && Math.hypot(dx, dy) < 2) return;
        const { value, patch, guideX, guideY } = getResizePatch(active, dx / scale, dy / scale, maxLayerWidth);
        setSnapGuideX(guideX);
        setSnapGuideY(guideY);
        if (Math.abs(value - active.lastValue) < 0.00001) return;
        active.lastValue = value;
        commitFirstMutation();
        onUpdateLayer(active.layerId, patch, false);
        return;
      }

      if (active.mode === 'rotate') {
        const pt = clientToLogical(e.clientX, e.clientY);
        const angleRad = Math.atan2(
          pt.y - active.startLayerY,
          pt.x - active.startLayerX
        );
        const angleDeg = (angleRad * 180) / Math.PI;
        const deltaDeg = angleDeg - active.startAngle;
        let nextRot = Math.round(active.startRotation + deltaDeg);

        // Normalize into [-180, 180]
        nextRot = ((((nextRot + 180) % 360) + 360) % 360) - 180;

        // Magnetic snap to cardinal angles
        for (const cardinal of [-180, -90, 0, 90, 180]) {
          if (Math.abs(nextRot - cardinal) <= 3) {
            nextRot = cardinal === -180 ? 180 : cardinal;
            break;
          }
        }

        commitFirstMutation();
        setRotatingAngle(nextRot);
        onUpdateLayer(active.layerId, { rotation: nextRot }, false);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (interactionRef.current?.pointerId !== e.pointerId) return;
      interactionRef.current = null;
      setSnapGuideX(null);
      setSnapGuideY(null);
      setRotatingAngle(null);
    };

    const handleBlur = () => {
      if (!interactionRef.current) return;
      interactionRef.current = null;
      setSnapGuideX(null);
      setSnapGuideY(null);
      setRotatingAngle(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [artboardRef, scale, formatId, maxLayerWidth, onUpdateLayer, onRecordSnapshot]);

  const startDrag = (e: React.PointerEvent, layer: Layer) => {
    if (e.button !== 0 || interactionRef.current) return;
    e.stopPropagation();

    onSelectLayer(layer.id, e.shiftKey);
    if (e.shiftKey) return;
    if (editingLayerId && editingLayerId !== layer.id) {
      onStartEditing(null);
    }

    if (layer.locked || editingLayerId === layer.id) return;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignora captura quando o elemento não suporta ou perdeu o foco.
    }

    const bounds = artboardRef.current && measureLayerBounds(artboardRef.current, doc.layers);
    const source = bounds?.get(layer.id);
    bounds?.delete(layer.id);
    interactionRef.current = {
      mode: 'drag',
      bounds: source,
      targets: bounds ? [...bounds.values()] : [],
      layerId: layer.id,
      pointerId: e.pointerId,
      startPointerX: e.clientX,
      startPointerY: e.clientY,
      startLayerX: layer.x,
      startLayerY: layer.y,
      startRotation: layer.rotation,
      hasMutated: false,
      snapshot: doc,
    };
  };

  const startResize = (e: React.PointerEvent<HTMLButtonElement>, layer: Layer, handle: ResizeHandle) => {
    if (e.button !== 0 || layer.locked || interactionRef.current) return;
    e.stopPropagation();
    const el = e.currentTarget.closest<HTMLElement>('[data-layer-id]');
    if (!el) return;
    const style = getComputedStyle(el);
    const width = parseFloat(style.width);
    const height = parseFloat(style.height);
    if (width <= 0 || height <= 0) return;
    const reflowsWidth = handle.y === 0 && !keepsWidgetProportions(layer);
    const bounds = artboardRef.current && measureLayerBounds(artboardRef.current, doc.layers);
    bounds?.delete(layer.id);
    const targets = bounds ? [...bounds.values()] : [];
    const text = reflowsWidth && layer.rotation % 180 !== 0 && targets.length
      ? el.querySelector<HTMLElement>('[data-text-layer-content]') : null;

    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);

    interactionRef.current = {
      mode: 'resize',
      layerId: layer.id,
      pointerId: e.pointerId,
      startPointerX: e.clientX,
      startPointerY: e.clientY,
      startLayerX: layer.x,
      startLayerY: layer.y,
      startRotation: layer.rotation,
      width,
      height,
      minWidth: getClockContentMinWidth(el) ?? getMinLayerWidth(layer),
      reflowsWidth,
      layer,
      handle,
      targets,
      measureHeight: text ? (nextWidth) => measureTextHeight(el, text, nextWidth) : undefined,
      lastValue: reflowsWidth ? width / getLayerScale(layer) : getLayerScale(layer),
      hasMutated: false,
      snapshot: doc,
    };
  };

  const startRotate = (e: React.PointerEvent, layer: Layer) => {
    if (e.button !== 0 || layer.locked || interactionRef.current) return;
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignora captura quando o ponteiro não está ativo.
    }
    const pt = clientToLogical(e.clientX, e.clientY);
    const startAngle =
      (Math.atan2(pt.y - layer.y, pt.x - layer.x) * 180) / Math.PI;

    interactionRef.current = {
      mode: 'rotate',
      layerId: layer.id,
      pointerId: e.pointerId,
      startPointerX: e.clientX,
      startPointerY: e.clientY,
      startLayerX: layer.x,
      startLayerY: layer.y,
      startRotation: layer.rotation,
      startAngle,
      hasMutated: false,
      snapshot: doc,
    };
  };

  const togglePlayPause = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play()
        .then(() => setIsPlaying(true))
        .catch(() => {});
    } else {
      v.pause();
      setIsPlaying(false);
    }
  };

  const toggleMute = () => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setIsMuted(v.muted);
  };

  const handleScrub = (nextTime: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  // Inverse scale so selection handles always remain crisp ~10px on screen
  const handleInvScale = 1 / scale;

  const backgroundStyle: React.CSSProperties =
    doc.background.type === 'gradient'
      ? { background: doc.background.gradient }
      : { backgroundColor: doc.background.color };

  const getArtboardDropPoint = (clientX: number, clientY: number) => {
    const rect = artboardRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) {
      return { x: canvasWidth / 2, y: canvasHeight / 2 };
    }
    const x = clamp(((clientX - rect.left) / rect.width) * canvasWidth, 120, canvasWidth - 120);
    const y = clamp(((clientY - rect.top) / rect.height) * canvasHeight, 160, canvasHeight - 160);
    return { x: Math.round(x), y: Math.round(y) };
  };

  function reportVideoSize(video: HTMLVideoElement) {
    if (video.videoWidth && video.videoHeight) {
      onBackgroundMediaSize({ width: video.videoWidth, height: video.videoHeight });
    }
  }

  const handleStageDragOver = (event: React.DragEvent<HTMLElement>) => {
    const isItem = Boolean(draggingItem) || hasStudioDragItem(event.dataTransfer);
    const isFile = event.dataTransfer.types.includes('Files');
    if (!isItem && !isFile) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    const point = getArtboardDropPoint(event.clientX, event.clientY);
    setDropPoint({ ...point, isFile: !isItem && isFile });
  };

  const handleStageDragLeave = (event: React.DragEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node)) {
      setDropPoint(null);
    }
  };

  const handleStageDrop = (event: React.DragEvent<HTMLElement>) => {
    const item = readStudioDragItem(event.dataTransfer) ?? draggingItem;
    const file = event.dataTransfer.files?.[0];
    if (!item && !file) return;
    event.preventDefault();
    const point = getArtboardDropPoint(event.clientX, event.clientY);
    setDropPoint(null);
    if (item && onDropStudioItem) {
      onDropStudioItem(item, point);
    } else if (file && onDropMediaFile) {
      onDropMediaFile(file);
    }
  };

  return (
    <main
      ref={viewportRef}
      onPointerDown={() => {
        onSelectLayer(null);
        onStartEditing(null);
      }}
      onDragOver={handleStageDragOver}
      onDragLeave={handleStageDragLeave}
      onDrop={handleStageDrop}
      className="relative min-w-0 flex-1 h-full studio-stage-grid overflow-auto flex flex-col items-center-safe justify-center-safe p-6 select-none"
    >
      {/* Floating Live Preview Pill (Non-exportable) */}
      {!isExporting && isPreviewingBackground && (
        <div
          data-export-ignore="true"
          className="studio-panel-enter pointer-events-none absolute top-4 left-1/2 z-30 -translate-x-1/2 flex items-center gap-2 rounded-full border border-ds-border-control bg-ds-elevated/95 px-3 py-1 text-[11px] font-medium text-ds-text shadow-xl backdrop-blur-md"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-ds-accent" aria-hidden="true" />
          <span>Prévia ao vivo · Clique para aplicar</span>
        </div>
      )}

      {/* Floating Background Framing Banner (Non-exportable) */}
      {!isExporting && Boolean(onBeginBackgroundMove) && (
        <div
          data-export-ignore="true"
          onPointerDown={(e) => e.stopPropagation()}
          className="studio-panel-enter absolute top-4 left-1/2 z-40 -translate-x-1/2 flex items-center gap-2.5 rounded-full border border-ds-accent-border bg-ds-accent-bg px-3 py-1 text-[11px] font-medium text-ds-text shadow-xl"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-ds-accent" aria-hidden="true" />
          <span>Arraste o fundo para enquadrar · Esc</span>
          {onExitBackgroundMove && (
            <button
              type="button"
              onClick={onExitBackgroundMove}
              className="rounded-full bg-ds-text px-2 py-0.5 text-[10px] font-semibold text-ds-canvas hover:bg-white focus-visible:outline-2 focus-visible:outline-ds-accent cursor-pointer"
            >
              Concluir
            </button>
          )}
        </div>
      )}

      {/* Scaled Artboard Wrapper */}
      <div
        className={`studio-stage-enter relative shrink-0 shadow-[0_30px_90px_rgba(0,0,0,0.8)] transition-shadow duration-200 ${
          dropPoint
            ? 'ring-2 ring-ds-accent'
            : onBeginBackgroundMove
              ? 'ring-2 ring-ds-accent'
              : draggingItem
                ? 'ring-2 ring-ds-accent/70 studio-drop-ring'
                : 'ring-1 ring-white/25'
        }`}
        style={{
          width: `${canvasWidth * scale}px`,
          height: `${canvasHeight * scale}px`,
        }}
      >
        {/* Logical project artboard */}
        <div
          ref={artboardRef}
          className="relative overflow-hidden"
          style={{
            width: `${canvasWidth}px`,
            height: `${canvasHeight}px`,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            ...backgroundStyle,
          }}
        >
          {/* Background Layer (Tagged for video overlay separation) */}
          <div
            data-export-background="true"
            className="pointer-events-none absolute inset-0 overflow-hidden"
            style={backgroundStyle}
          >
            {doc.background.type === 'image' && doc.background.mediaUrl && (
              <img
                key={doc.background.mediaUrl}
                src={doc.background.mediaUrl}
                alt={doc.background.mediaName || 'Fundo da tela'}
                crossOrigin="anonymous"
                referrerPolicy="no-referrer"
                className="absolute max-w-none"
                style={mediaStyle}
                onLoad={({ currentTarget }) => onBackgroundMediaSize({
                  width: currentTarget.naturalWidth || canvasWidth,
                  height: currentTarget.naturalHeight || canvasHeight,
                })}
              />
            )}

            {doc.background.type === 'video' && doc.background.mediaUrl && (
              <video
                key={doc.background.mediaUrl}
                ref={videoRef}
                src={doc.background.mediaUrl}
                playsInline
                loop
                muted={effectiveMuted}
                crossOrigin="anonymous"
                onLoadedMetadata={(e) => {
                  const vid = e.currentTarget;
                  const metaDuration = vid.duration || 0;
                  setDuration(metaDuration);
                  onBackgroundVideoDuration?.(metaDuration);
                  const initialWindow = resolveVideoExportWindow(
                    doc.background,
                    metaDuration > 0 ? metaDuration : null,
                  );
                  if (initialWindow.trimStart > 0 && vid.currentTime < initialWindow.trimStart) {
                    vid.currentTime = initialWindow.trimStart;
                    setCurrentTime(initialWindow.trimStart);
                  }
                  reportVideoSize(vid);
                }}
                onResize={(e) => reportVideoSize(e.currentTarget)}
                onTimeUpdate={(e) => {
                  const vid = e.currentTarget;
                  if (videoWindow) {
                    if (videoWindow.trimEnd !== null && vid.currentTime >= videoWindow.trimEnd) {
                      vid.currentTime = videoWindow.trimStart;
                      setCurrentTime(videoWindow.trimStart);
                      return;
                    }
                    if (videoWindow.trimStart > 0 && vid.currentTime < videoWindow.trimStart - 0.05 && !vid.paused) {
                      vid.currentTime = videoWindow.trimStart;
                      setCurrentTime(videoWindow.trimStart);
                      return;
                    }
                  }
                  setCurrentTime(vid.currentTime);
                }}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                className="absolute max-w-none"
                style={mediaStyle}
              />
            )}

            {/* Scrim / Darkening Overlay */}
            {doc.background.overlayOpacity > 0 && (
              <div
                className="absolute inset-0"
                style={{
                  backgroundColor: doc.background.overlayColor || '#000000',
                  opacity: doc.background.overlayOpacity,
                }}
              />
            )}
          </div>

          {/* Foreground Layers */}
          {doc.layers.map((layer) => {
            if (!layer.visible) return null;
            const isSelected = !isExporting && selectedLayerIds.includes(layer.id);
            const isReferenceAnchor = isSelected && selectedLayerIds.length > 1 && selectedLayerIds[0] === layer.id;
            const isEditing = !isExporting && editingLayerId === layer.id;
            return (
              <div
                key={layer.id}
                data-layer-id={layer.id}
                ref={selectedLayerId === layer.id ? selectedLayerRef : undefined}
                tabIndex={isEditing ? undefined : 0}
                aria-label={`Camada: ${layer.name}`}
                onKeyDown={(e) => {
                  if (isEditing) return;
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectLayer(layer.id, e.shiftKey);
                  } else if (e.key === 'F2' && !layer.locked) {
                    e.preventDefault();
                    onSelectLayer(layer.id);
                    onStartEditing(layer.id);
                  }
                }}
                onPointerDown={(e) => startDrag(e, layer)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (!layer.locked && !e.shiftKey) {
                    onSelectLayer(layer.id);
                    onStartEditing(layer.id);
                  }
                }}
                style={{
                  position: 'absolute',
                  left: `${layer.x}px`,
                  top: `${layer.y}px`,
                  transform: `translate(-50%, -50%) rotate(${layer.rotation}deg)`,
                  cursor: layer.locked
                    ? 'default'
                    : isEditing
                      ? 'text'
                      : 'grab',
                  width: 'max-content',
                  touchAction: isEditing ? 'auto' : 'none',
                }}
              >
                {/* Zoom changes layout dimensions, so the selection and artwork share a box. */}
                <div style={{ zoom: getLayerScale(layer), opacity: layer.opacity }}>
                  {layer.type === 'text' ? (
                    <TextLayerContent
                      layer={layer}
                      formatId={formatId}
                      canvasScale={scale}
                      isEditing={isEditing}
                      onChange={(text) => {
                        if (!textEditRecorded.current) {
                          textEditRecorded.current = true;
                          onRecordSnapshot(doc);
                        }
                        onUpdateLayer(layer.id, { text }, false);
                      }}
                      onFinishEdit={() => onStartEditing(null)}
                    />
                  ) : (
                    <WidgetRenderer
                      layer={layer}
                      formatId={formatId}
                      isEditing={isEditing}
                      onUpdateWidgetData={(patch) => onUpdateLayer(layer.id, patch, true)}
                      onFinishEdit={() => onStartEditing(null)}
                    />
                  )}
                </div>

                {/* Selection Bounding Box & Handles (Non-exportable) */}
                {isSelected && (
                  <div
                    data-export-ignore="true"
                    className="studio-select-enter pointer-events-none absolute inset-0"
                    style={{
                      outline: `${1.4 * handleInvScale}px solid ${isReferenceAnchor ? '#5FBDF0' : '#FFFFFF'}`,
                      boxShadow: `0 0 0 ${Math.max(1.5, 1.2 * handleInvScale)}px rgba(0,0,0,0.72)`,
                    }}
                  >
                    {/* Top Rotation Stem & Handle */}
                    {!layer.locked && selectedLayerId === layer.id && (
                      <>
                        <div
                          className="absolute left-1/2 -translate-x-1/2 bg-white shadow-[0_0_2px_rgba(0,0,0,0.7)]"
                          style={{
                            bottom: '100%',
                            width: `${Math.max(2, 1.5 * handleInvScale)}px`,
                            height: `${28 * handleInvScale}px`,
                          }}
                        />
                        <button
                          type="button"
                          aria-label="Rotacionar camada"
                          onPointerDown={(e) => startRotate(e, layer)}
                          onKeyDown={(e) => {
                            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                            e.preventDefault();
                            e.stopPropagation();
                            const step = e.shiftKey ? 15 : 5;
                            const delta = e.key === 'ArrowRight' ? step : -step;
                            const next = ((((layer.rotation + delta + 180) % 360) + 360) % 360) - 180;
                            onUpdateLayer(layer.id, { rotation: next }, true);
                          }}
                          style={{
                            bottom: `calc(100% + ${26 * handleInvScale}px)`,
                            width: `${24 * handleInvScale}px`,
                            height: `${24 * handleInvScale}px`,
                            borderWidth: `${Math.max(2, 1.6 * handleInvScale)}px`,
                          }}
                          className="pointer-events-auto absolute left-1/2 -translate-x-1/2 flex touch-none items-center justify-center rounded-full bg-ds-panel border-white text-white shadow-md hover:scale-110 focus-visible:outline-2 focus-visible:outline-ds-accent transition-transform cursor-grab active:cursor-grabbing"
                        >
                          <RotateCw size={12 * handleInvScale} strokeWidth={2.4} />
                        </button>

                        {rotatingAngle !== null && (
                          <div
                            style={{
                              bottom: `calc(100% + ${58 * handleInvScale}px)`,
                              fontSize: `${11 * handleInvScale}px`,
                              padding: `${3 * handleInvScale}px ${8 * handleInvScale}px`,
                              borderRadius: `${6 * handleInvScale}px`,
                            }}
                            className="absolute left-1/2 -translate-x-1/2 bg-[#09090B]/95 text-[#F4F4F5] font-ui-mono whitespace-nowrap border border-white/20 shadow-lg"
                          >
                            {rotatingAngle}°
                          </div>
                        )}

                        {RESIZE_HANDLES.map((handle) => (
                          <button
                            key={handle.label}
                            type="button"
                            tabIndex={-1}
                            aria-label={`Redimensionar pelo ${handle.label}`}
                            onPointerDown={(e) => startResize(e, layer, handle)}
                            className="group pointer-events-auto absolute flex -translate-x-1/2 -translate-y-1/2 touch-none items-center justify-center"
                            style={{
                              left: `${(handle.x + 1) * 50}%`,
                              top: `${(handle.y + 1) * 50}%`,
                              width: `min(${26 * handleInvScale}px, 48%)`,
                              height: `min(${26 * handleInvScale}px, 48%)`,
                              cursor: resizeCursor(handle, layer.rotation),
                            }}
                          >
                            <span
                              className="max-h-full max-w-full rounded-full border-[#09090B] bg-white shadow-md transition-transform duration-150 studio-ease group-hover:scale-125"
                              style={{
                                width: (handle.x && handle.y ? 11 : 9) * handleInvScale,
                                height: (handle.x && handle.y ? 11 : 9) * handleInvScale,
                                borderWidth: 1.4 * handleInvScale,
                              }}
                            />
                          </button>
                        ))}
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {!isExporting && snapGuideX !== null && (
            <div
              data-export-ignore="true"
              className="pointer-events-none absolute inset-y-0 -translate-x-1/2 z-40"
              style={{
                left: snapGuideX,
                width: `${Math.max(2, 1.5 * handleInvScale)}px`,
                backgroundColor: '#FFFFFF',
                boxShadow: '0 0 8px rgba(0, 0, 0, 0.85)',
              }}
            />
          )}
          {!isExporting && snapGuideY !== null && (
            <div
              data-export-ignore="true"
              className="pointer-events-none absolute inset-x-0 -translate-y-1/2 z-40"
              style={{
                top: snapGuideY,
                height: `${Math.max(2, 1.5 * handleInvScale)}px`,
                backgroundColor: '#FFFFFF',
                boxShadow: '0 0 8px rgba(0, 0, 0, 0.85)',
              }}
            />
          )}

          {/* Optical Drop Reticle when dragging from Light Table or OS */}
          {!isExporting && dropPoint && (
            <div
              data-export-ignore="true"
              className="pointer-events-none absolute inset-0 z-40"
            >
              {dropPoint.isFile ? (
                <div className="absolute inset-0 flex items-center justify-center bg-black/55 backdrop-blur-[2px]">
                  <div
                    className="rounded-2xl border border-ds-accent-border bg-ds-elevated/95 text-ds-text font-medium shadow-2xl"
                    style={{
                      padding: `${12 * handleInvScale}px ${18 * handleInvScale}px`,
                      fontSize: `${13 * handleInvScale}px`,
                    }}
                  >
                    Solte para aplicar como fundo
                  </div>
                </div>
              ) : (
                <>
                  <div
                    className="absolute inset-y-0 -translate-x-1/2 bg-ds-accent/55"
                    style={{ left: dropPoint.x, width: `${Math.max(1.5, 1.2 * handleInvScale)}px` }}
                  />
                  <div
                    className="absolute inset-x-0 -translate-y-1/2 bg-ds-accent/55"
                    style={{ top: dropPoint.y, height: `${Math.max(1.5, 1.2 * handleInvScale)}px` }}
                  />
                  <div
                    className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-ds-accent bg-ds-canvas/95 shadow-lg"
                    style={{
                      left: dropPoint.x,
                      top: dropPoint.y,
                      width: `${16 * handleInvScale}px`,
                      height: `${16 * handleInvScale}px`,
                      borderWidth: `${2 * handleInvScale}px`,
                    }}
                  />
                  <div
                    className="absolute -translate-x-1/2 rounded-full border border-ds-accent-border bg-ds-canvas/95 font-ui-mono text-ds-text whitespace-nowrap shadow-xl"
                    style={{
                      left: dropPoint.x,
                      top: dropPoint.y + 26 * handleInvScale,
                      padding: `${4 * handleInvScale}px ${10 * handleInvScale}px`,
                      fontSize: `${11 * handleInvScale}px`,
                    }}
                  >
                    Soltar {draggingItem?.label ? `· ${draggingItem.label}` : ''}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Safe Area Viewfinder Overlay (Non-exportable, story format only) */}
          {!isExporting && formatId === 'story' && (
            <div
              data-export-ignore="true"
              aria-hidden={!showSafeArea}
              className={`pointer-events-none absolute inset-0 z-30 flex flex-col justify-between transition-opacity duration-200 ${
                showSafeArea ? 'opacity-100' : 'opacity-0'
              }`}
            >
              {/* Top Instagram/WhatsApp Header Safe Zone */}
              <div
                className={`h-[250px] bg-black/70 border-b-2 border-dashed border-white/65 px-10 pt-10 transition-transform duration-300 studio-ease motion-reduce:transition-none ${
                  showSafeArea ? 'translate-y-0' : '-translate-y-10'
                }`}
              >
                {/* Story progress bars */}
                <div className="flex gap-2">
                  <div className="h-[6px] flex-1 rounded-full bg-white/85" />
                  <div className="h-[6px] flex-1 rounded-full bg-white/40" />
                  <div className="h-[6px] flex-1 rounded-full bg-white/40" />
                </div>
                {/* Profile row */}
                <div className="mt-7 flex items-center justify-between">
                  <div className="flex items-center gap-5">
                    <div className="h-[78px] w-[78px] rounded-full bg-white/25 border-2 border-white/55" />
                    <div>
                      <div className="text-[30px] font-semibold text-[#F4F4F5]">
                        seu.perfil
                      </div>
                      <div className="text-[22px] text-[#E4E4E7]">
                        Zona superior · Avatar e barra de tempo
                      </div>
                    </div>
                  </div>
                  <X size={48} className="text-[#E4E4E7]" />
                </div>
              </div>

              {/* Bottom Message Reply Safe Zone */}
              <div
                className={`h-[270px] bg-black/70 border-t-2 border-dashed border-white/65 px-10 pb-12 pt-8 flex flex-col justify-between transition-transform duration-300 studio-ease motion-reduce:transition-none ${
                  showSafeArea ? 'translate-y-0' : 'translate-y-10'
                }`}
              >
                <div className="text-center text-[22px] text-[#E4E4E7] tracking-wide">
                  Zona inferior · Campo de resposta (evite textos aqui)
                </div>
                <div className="flex items-center gap-6">
                  <div className="flex-1 h-[96px] rounded-full border-2 border-white/60 px-8 flex items-center text-[28px] text-[#F4F4F5]">
                    Enviar mensagem...
                  </div>
                  <Heart size={48} className="text-[#E4E4E7] shrink-0" />
                  <Send size={46} className="text-[#E4E4E7] shrink-0" />
                </div>
              </div>
            </div>
          )}
          {onBeginBackgroundMove && (
            <BackgroundMoveSurface
              offsetX={doc.background.offsetX}
              offsetY={doc.background.offsetY}
              onBeginGesture={onBeginBackgroundMove}
            />
          )}
        </div>
      </div>

      {/* Floating Video Controls Bar (Only when video background is loaded) */}
      {hasVideo && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="studio-panel-enter studio-popover-surface mt-4 flex items-center gap-3 rounded-xl px-3.5 py-2 w-[360px] max-w-full"
        >
          <button
            type="button"
            onClick={togglePlayPause}
            aria-label={isPlaying ? 'Pausar vídeo' : 'Reproduzir vídeo'}
            className="studio-btn-primary flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors"
          >
            {isPlaying ? <Pause size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" />}
          </button>

          <div className="relative flex flex-1 items-center">
            {videoWindow?.hasTrim && duration > 0 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute z-10 h-[5px] rounded-full bg-[#F4F4F5]/45"
                style={{
                  left: `${Math.max(0, Math.min(100, (videoWindow.trimStart / duration) * 100))}%`,
                  width: `${Math.max(
                    2,
                    Math.min(
                      100,
                      (((videoWindow.trimEnd ?? duration) - videoWindow.trimStart) / duration) * 100,
                    ),
                  )}%`,
                }}
              />
            )}
            <input
              type="range"
              min={0}
              max={duration || 1}
              step={0.05}
              value={Math.min(currentTime, duration || 1)}
              style={{
                '--slider-pct': `${duration > 0 ? clamp((currentTime / duration) * 100, 0, 100) : 0}%`,
              } as React.CSSProperties}
              onChange={(e) => handleScrub(Number(e.target.value))}
              aria-label="Linha do tempo do vídeo"
              className="studio-slider relative w-full"
            />
          </div>

          <span className="font-ui-mono text-[11px] text-ds-text-label shrink-0">
            {formatTime(currentTime)} / {formatTime(duration)}
          </span>

          <button
            type="button"
            disabled={Boolean(doc.background.videoMuted)}
            onClick={toggleMute}
            title={
              doc.background.videoMuted
                ? 'Áudio silenciado na exportação (ajustado no inspetor)'
                : isMuted
                  ? 'Ativar som da prévia'
                  : 'Silenciar prévia'
            }
            aria-label={
              doc.background.videoMuted
                ? 'Áudio silenciado na exportação'
                : isMuted
                  ? 'Ativar som'
                  : 'Silenciar vídeo'
            }
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-transparent text-ds-text-secondary hover:border-ds-border-subtle hover:bg-ds-hover hover:text-white focus-visible:outline-2 focus-visible:outline-ds-accent disabled:opacity-45 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {effectiveMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </button>
        </div>
      )}
    </main>
  );
};
