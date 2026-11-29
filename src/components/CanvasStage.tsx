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
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  DesignDocument,
  Layer,
  TextLayer,
  WidgetLayer,
  ZoomMode,
} from '../types';
import { WidgetRenderer } from './widgets/WidgetRenderer';

interface CanvasStageProps {
  doc: DesignDocument;
  selectedLayerId: string | null;
  editingLayerId: string | null;
  zoomMode: ZoomMode;
  showSafeArea: boolean;
  isExporting: boolean;
  artboardRef: React.RefObject<HTMLDivElement | null>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  onEffectiveScaleChange: (scale: number) => void;
  onSelectLayer: (id: string | null) => void;
  onStartEditing: (id: string | null) => void;
  onUpdateLayer: (id: string, patch: Partial<Layer>, recordHistory?: boolean) => void;
  onRecordSnapshot: (snapshot: DesignDocument) => void;
}

type InteractionMode = 'drag' | 'resize' | 'rotate';

interface ActiveInteraction {
  mode: InteractionMode;
  layerId: string;
  startPointerX: number;
  startPointerY: number;
  startLayerX: number;
  startLayerY: number;
  startRotation: number;
  startFontSize?: number;
  startScale?: number;
  startDistFromCenter?: number;
  startAngle?: number;
  hasMutated: boolean;
  snapshot: DesignDocument;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getTextBoxStyles(layer: TextLayer): React.CSSProperties {
  const base: React.CSSProperties = {
    fontFamily: `"${layer.fontFamily}", sans-serif`,
    fontSize: `${layer.fontSize}px`,
    fontWeight: layer.fontWeight,
    lineHeight: layer.lineHeight,
    textAlign: layer.textAlign,
    color: layer.color,
    width: 'fit-content',
    maxWidth: `${layer.width}px`,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
  };

  if (layer.stylePreset === 'clean') {
    return {
      ...base,
      padding: '12px 18px',
      textShadow:
        layer.color.toLowerCase() === '#09090b' || layer.color.toLowerCase() === '#18181b'
          ? 'none'
          : '0 6px 28px rgba(0, 0, 0, 0.55)',
    };
  }

  if (layer.stylePreset === 'solid') {
    return {
      ...base,
      backgroundColor: layer.backgroundColor,
      borderRadius: '28px',
      padding: '26px 40px',
      boxShadow: '0 18px 44px rgba(0, 0, 0, 0.3)',
    };
  }

  if (layer.stylePreset === 'glass') {
    return {
      ...base,
      backgroundColor: 'rgba(20, 20, 23, 0.48)',
      border: '2px solid rgba(255, 255, 255, 0.22)',
      borderRadius: '28px',
      padding: '26px 40px',
      backdropFilter: 'blur(22px)',
      WebkitBackdropFilter: 'blur(22px)',
      boxShadow: '0 20px 50px rgba(0, 0, 0, 0.34)',
    };
  }

  // neon / destaque
  return {
    ...base,
    padding: '16px 24px',
    letterSpacing: '0.03em',
    textShadow: `0 0 14px ${layer.backgroundColor}, 0 0 36px ${layer.backgroundColor}, 0 6px 24px rgba(0,0,0,0.6)`,
  };
}

export const CanvasStage: React.FC<CanvasStageProps> = ({
  doc,
  selectedLayerId,
  editingLayerId,
  zoomMode,
  showSafeArea,
  isExporting,
  artboardRef,
  videoRef,
  onEffectiveScaleChange,
  onSelectLayer,
  onStartEditing,
  onUpdateLayer,
  onRecordSnapshot,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState(0.38);
  const [snapGuideX, setSnapGuideX] = useState(false);
  const [snapGuideY, setSnapGuideY] = useState(false);
  const [rotatingAngle, setRotatingAngle] = useState<number | null>(null);
  const interactionRef = useRef<ActiveInteraction | null>(null);
  const measuredElementsRef = useRef<
    Map<HTMLElement, { layerId: string }>
  >(new Map());
  const [widgetSizes, setWidgetSizes] = useState<Map<string, { w: number; h: number }>>(
    () => new Map()
  );

  // Video playback bar state
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const hasVideo = doc.background.type === 'video' && Boolean(doc.background.mediaUrl);
  const scale = zoomMode === 'fit' ? fitScale : zoomMode;

  useEffect(() => {
    onEffectiveScaleChange(scale);
  }, [scale, onEffectiveScaleChange]);

  // Measure widget content size via ResizeObserver.
  // Parent divs use display:inline-flex so they naturally wrap content.
  // We store the measured size for selection border alignment.
  useLayoutEffect(() => {
    const observers = new Map<HTMLElement, ResizeObserver>();

    const handler = (entries: ResizeObserverEntry[]) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.round(
        entry.contentBoxSize?.[0]?.inlineSize ?? entry.contentRect.width
      );
      const h = Math.round(
        entry.contentBoxSize?.[0]?.blockSize ?? entry.contentRect.height
      );

      const info = measuredElementsRef.current.get(entry.target as HTMLElement);
      if (!info) return;

      setWidgetSizes((prev) => {
        if (prev.get(info.layerId)?.w === w && prev.get(info.layerId)?.h === h) return prev;
        const next = new Map(prev);
        next.set(info.layerId, { w, h });
        return next;
      });
    };

    const elMap = measuredElementsRef.current;
    for (const el of elMap.keys()) {
      if (!observers.has(el)) {
        const obs = new ResizeObserver(handler);
        obs.observe(el);
        observers.set(el, obs);
      }
    }

    return () => {
      for (const obs of observers.values()) {
        obs.disconnect();
      }
      setWidgetSizes((prev) => {
        const currentIds = new Set(doc.layers.map((l) => l.id));
        const next = new Map(prev);
        for (const [id] of next) {
          if (!currentIds.has(id)) next.delete(id);
        }
        return next;
      });
      // Remove stale element refs for removed layers
      const currentIds = new Set(doc.layers.map((l) => l.id));
      for (const [el, info] of measuredElementsRef.current) {
        if (!currentIds.has(info.layerId)) measuredElementsRef.current.delete(el);
      }
    };
  }, [doc.layers]);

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
      const computed = Math.min(availW / CANVAS_WIDTH, availH / CANVAS_HEIGHT, 1);
      setFitScale(Math.max(0.18, Number(computed.toFixed(4))));
    };

    recompute();
    const observer = new ResizeObserver(recompute);
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasVideo]);

  // Sync video element when mediaUrl changes
  useEffect(() => {
    const v = videoRef.current;
    if (!hasVideo || !v) return;
    setCurrentTime(0);
    setDuration(0);
    v.play()
      .then(() => setIsPlaying(true))
      .catch(() => setIsPlaying(false));
  }, [hasVideo, doc.background.mediaUrl, videoRef]);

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
      if (!active) return;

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

        let nextX = Math.round(active.startLayerX + dx);
        let nextY = Math.round(active.startLayerY + dy);

        const SNAP_THRESHOLD = 14;
        const snappedX = Math.abs(nextX - CANVAS_WIDTH / 2) <= SNAP_THRESHOLD;
        const snappedY = Math.abs(nextY - CANVAS_HEIGHT / 2) <= SNAP_THRESHOLD;

        if (snappedX) nextX = CANVAS_WIDTH / 2;
        if (snappedY) nextY = CANVAS_HEIGHT / 2;

        setSnapGuideX(snappedX);
        setSnapGuideY(snappedY);

        onUpdateLayer(active.layerId, { x: nextX, y: nextY }, false);
        return;
      }

      if (active.mode === 'resize') {
        const pt = clientToLogical(e.clientX, e.clientY);
        const dist = Math.max(
          24,
          Math.hypot(pt.x - active.startLayerX, pt.y - active.startLayerY)
        );
        const ratio = dist / Math.max(24, active.startDistFromCenter ?? 100);
        commitFirstMutation();

        if (active.startFontSize !== undefined) {
          const nextFontSize = Math.round(
            Math.min(180, Math.max(22, active.startFontSize * ratio))
          );
          onUpdateLayer(active.layerId, { fontSize: nextFontSize }, false);
        } else if (active.startScale !== undefined) {
          const nextScale = Number(
            Math.min(2.2, Math.max(0.45, active.startScale * ratio)).toFixed(3)
          );
          onUpdateLayer(active.layerId, { scale: nextScale }, false);
        }
        return;
      }

      if (active.mode === 'rotate') {
        const pt = clientToLogical(e.clientX, e.clientY);
        const angleRad = Math.atan2(
          pt.y - active.startLayerY,
          pt.x - active.startLayerX
        );
        const angleDeg = (angleRad * 180) / Math.PI;
        const deltaDeg = angleDeg - (active.startAngle ?? 0);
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

    const handlePointerUp = () => {
      if (!interactionRef.current) return;
      interactionRef.current = null;
      setSnapGuideX(false);
      setSnapGuideY(false);
      setRotatingAngle(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [scale, onUpdateLayer, onRecordSnapshot]);

  const startDrag = (e: React.PointerEvent, layer: Layer) => {
    if (e.button !== 0) return;
    e.stopPropagation();

    onSelectLayer(layer.id);
    if (editingLayerId && editingLayerId !== layer.id) {
      onStartEditing(null);
    }

    if (layer.locked || editingLayerId === layer.id) return;

    interactionRef.current = {
      mode: 'drag',
      layerId: layer.id,
      startPointerX: e.clientX,
      startPointerY: e.clientY,
      startLayerX: layer.x,
      startLayerY: layer.y,
      startRotation: layer.rotation,
      hasMutated: false,
      snapshot: doc,
    };
  };

  const startResize = (e: React.PointerEvent, layer: Layer) => {
    if (e.button !== 0 || layer.locked) return;
    e.stopPropagation();
    const pt = clientToLogical(e.clientX, e.clientY);
    const dist = Math.max(24, Math.hypot(pt.x - layer.x, pt.y - layer.y));

    interactionRef.current = {
      mode: 'resize',
      layerId: layer.id,
      startPointerX: e.clientX,
      startPointerY: e.clientY,
      startLayerX: layer.x,
      startLayerY: layer.y,
      startRotation: layer.rotation,
      startFontSize: layer.type === 'text' ? layer.fontSize : undefined,
      startScale: layer.type === 'widget' ? layer.scale : undefined,
      startDistFromCenter: dist,
      hasMutated: false,
      snapshot: doc,
    };
  };

  const startRotate = (e: React.PointerEvent, layer: Layer) => {
    if (e.button !== 0 || layer.locked) return;
    e.stopPropagation();
    const pt = clientToLogical(e.clientX, e.clientY);
    const startAngle =
      (Math.atan2(pt.y - layer.y, pt.x - layer.x) * 180) / Math.PI;

    interactionRef.current = {
      mode: 'rotate',
      layerId: layer.id,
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

  return (
    <main
      ref={viewportRef}
      onPointerDown={() => {
        onSelectLayer(null);
        onStartEditing(null);
      }}
      className="relative flex-1 h-full studio-stage-grid overflow-auto flex flex-col items-center justify-center p-6 select-none"
    >
      {/* Scaled Artboard Wrapper */}
      <div
        className="relative shrink-0 shadow-[0_30px_90px_rgba(0,0,0,0.75)] ring-1 ring-white/10"
        style={{
          width: `${CANVAS_WIDTH * scale}px`,
          height: `${CANVAS_HEIGHT * scale}px`,
        }}
      >
        {/* Logical 1080×1920 Artboard */}
        <div
          ref={artboardRef}
          className="relative overflow-hidden"
          style={{
            width: `${CANVAS_WIDTH}px`,
            height: `${CANVAS_HEIGHT}px`,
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
                src={doc.background.mediaUrl}
                alt={doc.background.mediaName || 'Fundo do story'}
                crossOrigin="anonymous"
                referrerPolicy="no-referrer"
                className="absolute inset-0 h-full w-full object-cover"
                style={{
                  transform: `translate(${doc.background.offsetX}%, ${doc.background.offsetY}%) scale(${doc.background.scale})`,
                  transformOrigin: 'center center',
                }}
              />
            )}

            {doc.background.type === 'video' && doc.background.mediaUrl && (
              <video
                ref={videoRef}
                src={doc.background.mediaUrl}
                playsInline
                loop
                muted={isMuted}
                crossOrigin="anonymous"
                onLoadedMetadata={(e) => {
                  const vid = e.currentTarget;
                  setDuration(vid.duration || 0);
                }}
                onTimeUpdate={(e) => {
                  setCurrentTime(e.currentTarget.currentTime);
                }}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                className="absolute inset-0 h-full w-full object-cover"
                style={{
                  transform: `translate(${doc.background.offsetX}%, ${doc.background.offsetY}%) scale(${doc.background.scale})`,
                  transformOrigin: 'center center',
                }}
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
            const isSelected = !isExporting && selectedLayerId === layer.id;
            const isEditing = !isExporting && editingLayerId === layer.id;
            const widgetSize = widgetSizes.get(layer.id);

            const registerContent = (el: HTMLElement | null) => {
              if (!el) return;
              const prev = measuredElementsRef.current.get(el);
              if (prev?.layerId === layer.id) return;
              measuredElementsRef.current.set(el, { layerId: layer.id });
            };

            return (
              <div
                key={layer.id}
                onPointerDown={(e) => startDrag(e, layer)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (!layer.locked) {
                    onSelectLayer(layer.id);
                    onStartEditing(layer.id);
                  }
                }}
                style={{
                  position: 'absolute',
                  left: `${layer.x}px`,
                  top: `${layer.y}px`,
                  transform: `translate(-50%, -50%) rotate(${layer.rotation}deg)`,
                  opacity: layer.opacity,
                  cursor: layer.locked
                    ? 'default'
                    : isEditing
                      ? 'text'
                      : 'grab',
                  display: 'inline-flex',
                  ...(widgetSize
                    ? {
                        width: `${widgetSize.w}px`,
                        height: `${widgetSize.h}px`,
                      }
                    : {}),
                }}
                className="group"
              >
                {/* Layer Content */}
                {layer.type === 'text' ? (
                  isEditing ? (
                    <textarea
                      autoFocus
                      value={layer.text}
                      rows={Math.max(1, layer.text.split('\n').length)}
                      onPointerDown={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        onUpdateLayer(layer.id, { text: e.target.value }, false)
                      }
                      onBlur={() => onStartEditing(null)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          onStartEditing(null);
                        }
                      }}
                      style={getTextBoxStyles(layer)}
                      className="resize-none overflow-hidden outline-none bg-transparent select-text"
                    />
                  ) : (
                    <div style={getTextBoxStyles(layer)}>
                      {layer.text}
                    </div>
                  )
                ) : (
                  <div
                    style={{
                      transform: `scale(${layer.scale})`,
                      transformOrigin: 'center center',
                    }}
                  >
                    <div
                      ref={(el) => registerContent(el)}
                    >
                      <WidgetRenderer
                        layer={layer as WidgetLayer}
                        isEditing={isEditing}
                        onUpdateWidgetData={(patch) =>
                          onUpdateLayer(layer.id, patch, true)
                        }
                        onFinishEdit={() => onStartEditing(null)}
                      />
                    </div>
                  </div>
                )}

                {/* Selection Bounding Box & Handles (Non-exportable) */}
                {isSelected && (
                  <div
                    data-export-ignore="true"
                    className="pointer-events-none absolute -inset-3 rounded-lg"
                    style={{
                      border: `${Math.max(2, 1.8 * handleInvScale)}px solid #FFFFFF`,
                      boxShadow: `0 0 0 ${Math.max(1.5, 1.2 * handleInvScale)}px rgba(0,0,0,0.6)`,
                    }}
                  >
                    {/* Top Rotation Stem & Handle */}
                    {!layer.locked && (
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
                          style={{
                            bottom: `calc(100% + ${26 * handleInvScale}px)`,
                            width: `${24 * handleInvScale}px`,
                            height: `${24 * handleInvScale}px`,
                            borderWidth: `${Math.max(2, 1.6 * handleInvScale)}px`,
                          }}
                          className="pointer-events-auto absolute left-1/2 -translate-x-1/2 flex items-center justify-center rounded-full bg-[#111113] border-white text-white shadow-md hover:scale-110 transition-transform cursor-grab active:cursor-grabbing"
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

                        {/* 4 Corner Resize Handles */}
                        {(
                          [
                            { pos: '-top-1.5 -left-1.5', cursor: 'nwse-resize' },
                            { pos: '-top-1.5 -right-1.5', cursor: 'nesw-resize' },
                            { pos: '-bottom-1.5 -left-1.5', cursor: 'nesw-resize' },
                            { pos: '-bottom-1.5 -right-1.5', cursor: 'nwse-resize' },
                          ] as const
                        ).map((corner, i) => (
                          <div
                            key={i}
                            onPointerDown={(e) => startResize(e, layer)}
                            style={{
                              width: `${11 * handleInvScale}px`,
                              height: `${11 * handleInvScale}px`,
                              borderWidth: `${Math.max(1.5, 1.6 * handleInvScale)}px`,
                              cursor: corner.cursor,
                              transform: 'translate(0, 0)',
                            }}
                            className={`pointer-events-auto absolute ${corner.pos} rounded-full bg-white border-[#09090B] shadow-md hover:scale-125 transition-transform`}
                          />
                        ))}
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {/* Magnetic Center Snapping Guides (Non-exportable) */}
          {!isExporting && snapGuideX && (
            <div
              data-export-ignore="true"
              className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 z-40"
              style={{
                width: `${Math.max(2, 1.5 * handleInvScale)}px`,
                backgroundColor: '#FFFFFF',
                boxShadow: '0 0 8px rgba(0, 0, 0, 0.85)',
              }}
            />
          )}
          {!isExporting && snapGuideY && (
            <div
              data-export-ignore="true"
              className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 z-40"
              style={{
                height: `${Math.max(2, 1.5 * handleInvScale)}px`,
                backgroundColor: '#FFFFFF',
                boxShadow: '0 0 8px rgba(0, 0, 0, 0.85)',
              }}
            />
          )}

          {/* Safe Area Overlay (Non-exportable) */}
          {!isExporting && showSafeArea && (
            <div
              data-export-ignore="true"
              className="pointer-events-none absolute inset-0 z-30 flex flex-col justify-between"
            >
              {/* Top Instagram/WhatsApp Header Safe Zone */}
              <div className="h-[250px] bg-black/35 border-b-2 border-dashed border-white/45 px-10 pt-10">
                {/* Story progress bars */}
                <div className="flex gap-2">
                  <div className="h-[6px] flex-1 rounded-full bg-white/75" />
                  <div className="h-[6px] flex-1 rounded-full bg-white/30" />
                  <div className="h-[6px] flex-1 rounded-full bg-white/30" />
                </div>
                {/* Profile row */}
                <div className="mt-7 flex items-center justify-between">
                  <div className="flex items-center gap-5">
                    <div className="h-[78px] w-[78px] rounded-full bg-white/20 border-2 border-white/40" />
                    <div>
                      <div className="text-[30px] font-semibold text-white/80">
                        seu.perfil
                      </div>
                      <div className="text-[22px] text-white/50">
                        Zona superior · Avatar e barra de tempo
                      </div>
                    </div>
                  </div>
                  <X size={48} className="text-white/65" />
                </div>
              </div>

              {/* Bottom Message Reply Safe Zone */}
              <div className="h-[270px] bg-black/35 border-t-2 border-dashed border-white/45 px-10 pb-12 pt-8 flex flex-col justify-between">
                <div className="text-center text-[22px] text-white/55 tracking-wide">
                  Zona inferior · Campo de resposta (evite textos aqui)
                </div>
                <div className="flex items-center gap-6">
                  <div className="flex-1 h-[96px] rounded-full border-2 border-white/45 px-8 flex items-center text-[28px] text-white/60">
                    Enviar mensagem...
                  </div>
                  <Heart size={48} className="text-white/65 shrink-0" />
                  <Send size={46} className="text-white/65 shrink-0" />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Floating Video Controls Bar (Only when video background is loaded) */}
      {hasVideo && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="mt-4 flex items-center gap-3 rounded-xl bg-[#141417]/95 border border-[#27272A] px-3.5 py-2 shadow-2xl backdrop-blur-md w-[360px] max-w-full"
        >
          <button
            type="button"
            onClick={togglePlayPause}
            aria-label={isPlaying ? 'Pausar vídeo' : 'Reproduzir vídeo'}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#F4F4F5] text-[#09090B] hover:bg-white transition-colors cursor-pointer"
          >
            {isPlaying ? <Pause size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" />}
          </button>

          <input
            type="range"
            min={0}
            max={duration || 1}
            step={0.05}
            value={Math.min(currentTime, duration || 1)}
            onChange={(e) => handleScrub(Number(e.target.value))}
            aria-label="Linha do tempo do vídeo"
            className="studio-slider flex-1"
          />

          <span className="font-ui-mono text-[11px] text-[#A1A1AA] shrink-0">
            {formatTime(currentTime)} / {formatTime(duration)}
          </span>

          <button
            type="button"
            onClick={toggleMute}
            aria-label={isMuted ? 'Ativar som' : 'Silenciar vídeo'}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#D4D4D8] hover:bg-[#27272A] hover:text-white transition-colors cursor-pointer"
          >
            {isMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </button>
        </div>
      )}
    </main>
  );
};
