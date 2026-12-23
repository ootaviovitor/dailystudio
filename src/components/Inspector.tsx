import React, { useEffect, useId, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDownToLine,
  ArrowUpToLine,
  AtSign,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Ellipsis,
  Eye,
  EyeOff,
  ListChecks,
  Lock,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  Star,
  Target,
  Trash2,
  Type,
  Unlock,
} from 'lucide-react';
import {
  BackgroundConfig,
  ClockVisual,
  FocusDaysWidgetData,
  ScreenContent,
  FontFamilyName,
  Layer,
  LayerWidth,
  ProjectFormatId,
  TextAlignment,
  TextLayer,
  TextStylePreset,
  WidgetLayer,
  WidgetTheme,
} from '../types';
import {
  createId,
  FONT_FAMILIES,
  FONT_SUPPORTED_WEIGHTS,
  resolveSupportedFontWeight,
  TEXT_COLOR_SWATCHES,
} from '../data/presets';
import { getFormatDimensionsLabel } from '../formats';
import {
  FOCUS_DAY_PRESETS,
  MAX_FOCUS_TOTAL_DAYS,
  MIN_FOCUS_TOTAL_DAYS,
  normalizeFocusDays,
} from '../utils/focusDays';
import {
  clamp,
  getLayerScale,
  getMaxLayerWidth,
  getMinLayerWidth,
  getScaleLimits,
  getTextBackgroundOpacity,
  getTextBackgroundRadius,
  getTextGlowColor,
  hasTextBackground,
  keepsWidgetProportions,
  MAX_FONT_SIZE,
  MAX_LINE_HIGHLIGHT_RADIUS,
  MAX_WIDGET_SCALE,
  MIN_FONT_SIZE,
  MIN_WIDGET_SCALE,
} from '../utils/layerGeometry';
import type { Alignment } from '../utils/layerAlignment';
import {
  MIN_VIDEO_TRIM_SPAN,
  normalizeVideoTrimEndInput,
  normalizeVideoTrimStartInput,
  resolveVideoExportWindow,
} from '../utils/videoExportHelpers';
import { SegmentedControl } from './SegmentedControl';
import { BackgroundFramingControls, type BackgroundFramingActions } from './BackgroundFramingControls';

export interface VideoTrimContext {
  duration?: number;
  getCurrentTime: () => number;
  seekTo: (time: number) => void;
}

interface InspectorProps {
  doc: ScreenContent;
  formatId: ProjectFormatId;
  selectedLayer: Layer | null;
  selectedLayerIds: string[];
  onAlignLayers: (alignment: Alignment) => void;
  selectedWidth?: LayerWidth;
  onSaveFavorite: (layer: Layer) => Promise<boolean>;
  onSelectLayer: (id: string | null, extend?: boolean) => void;
  onUpdateBackground: (patch: Partial<BackgroundConfig>, recordHistory?: boolean) => void;
  framing?: BackgroundFramingActions & { mediaKey: string; background: BackgroundConfig };
  videoTrimContext?: VideoTrimContext;
  onUpdateLayer: (id: string, patch: Partial<Layer>, recordHistory?: boolean) => void;
  onRecordSnapshot: (snapshot: ScreenContent) => void;
  onMoveLayerOrder: (id: string, dir: 'up' | 'down' | 'front' | 'back') => void;
  onDuplicateLayer: (id: string) => void;
  onDeleteLayer: (id: string) => void;
  onToggleVisibility: (id: string) => void;
  onToggleLock: (id: string) => void;
}

const ALIGNMENT_OPTIONS = [
  { alignment: 'left', label: 'Alinhar à esquerda', icon: AlignStartVertical },
  { alignment: 'centerX', label: 'Centralizar na horizontal', icon: AlignCenterVertical },
  { alignment: 'right', label: 'Alinhar à direita', icon: AlignEndVertical },
  { alignment: 'top', label: 'Alinhar no topo', icon: AlignStartHorizontal },
  { alignment: 'centerY', label: 'Centralizar na vertical', icon: AlignCenterHorizontal },
  { alignment: 'bottom', label: 'Alinhar pela base', icon: AlignEndHorizontal },
] as const;

const THEME_OPTIONS: { id: WidgetTheme; label: string }[] = [
  { id: 'light', label: 'Claro' },
  { id: 'dark', label: 'Escuro' },
  { id: 'frosted', label: 'Fosco' },
  { id: 'gradient', label: 'Gradiente' },
];

const CLOCK_VISUALS: { id: ClockVisual; label: string }[] = [
  { id: 'minimal', label: 'Minimal' },
  { id: 'glass', label: 'Vidro' },
  { id: 'retro', label: 'Retrô' },
];

const TEXT_PRESETS: { id: TextStylePreset; label: string; title?: string }[] = [
  { id: 'clean', label: 'Limpo' },
  { id: 'solid', label: 'Sólida' },
  { id: 'glass', label: 'Vidro' },
  { id: 'neon', label: 'Neon' },
  { id: 'lineHighlight', label: 'Linha', title: 'Destaque por linha' },
];

export const Inspector: React.FC<InspectorProps> = ({
  doc,
  formatId,
  selectedLayer,
  selectedLayerIds,
  onAlignLayers,
  selectedWidth,
  onSaveFavorite,
  onSelectLayer,
  onUpdateBackground,
  framing,
  videoTrimContext,
  onUpdateLayer,
  onRecordSnapshot,
  onMoveLayerOrder,
  onDuplicateLayer,
  onDeleteLayer,
  onToggleVisibility,
  onToggleLock,
}) => {
  const layersTopFirst = [...doc.layers].reverse();
  const isMultiSelection = selectedLayerIds.length > 1;
  const alignmentAnchor = doc.layers.find((layer) => layer.id === selectedLayerIds[0]);
  const canAlign = doc.layers.some((layer) =>
    layer.visible && !layer.locked && selectedLayerIds.slice(1).includes(layer.id)
  );
  const [layerMenuOpen, setLayerMenuOpen] = useState(false);
  const [favoriteFeedback, setFavoriteFeedback] = useState<{ id: string; state: 'saving' | 'saved' | 'error' } | null>(null);
  const layerMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLayerMenuOpen(false);
  }, [selectedLayer?.id, isMultiSelection]);

  useEffect(() => {
    if (!layerMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!layerMenuRef.current?.contains(event.target as Node)) setLayerMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLayerMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [layerMenuOpen]);

  const activeFavoriteFeedback =
    selectedLayer && favoriteFeedback?.id === selectedLayer.id ? favoriteFeedback.state : null;

  const handleSaveFavorite = async () => {
    if (!selectedLayer || activeFavoriteFeedback === 'saving') return;
    const id = selectedLayer.id;
    setFavoriteFeedback({ id, state: 'saving' });
    const ok = await onSaveFavorite(selectedLayer);
    setFavoriteFeedback({ id, state: ok ? 'saved' : 'error' });
    if (ok) {
      window.setTimeout(() => {
        setFavoriteFeedback((prev) => (prev?.id === id && prev.state === 'saved' ? null : prev));
      }, 2000);
    }
  };

  const renderLayerIcon = (layer: Layer) => {
    if (layer.type === 'text') return <Type size={13} className="shrink-0 text-[#A1A1AA]" />;
    switch (layer.widgetType) {
      case 'clock':
        return <Clock size={13} className="shrink-0 text-[#A1A1AA]" />;
      case 'check':
        return <CheckCircle2 size={13} className="shrink-0 text-[#A1A1AA]" />;
      case 'mention':
        return layer.mention?.kind === 'location' ? (
          <MapPin size={13} className="shrink-0 text-[#A1A1AA]" />
        ) : (
          <AtSign size={13} className="shrink-0 text-[#A1A1AA]" />
        );
      case 'taskList':
        return <ListChecks size={13} className="shrink-0 text-[#A1A1AA]" />;
      case 'focusDays':
        return <Target size={13} className="shrink-0 text-[#A1A1AA]" />;
    }
  };

  const getLayerDisplayName = (layer: Layer) => {
    if (layer.type === 'text') {
      const firstLine = layer.text.split('\n')[0]?.trim();
      return firstLine || layer.name;
    }
    if (layer.widgetType === 'mention' && layer.mention?.label) {
      return layer.mention.label;
    }
    if (layer.widgetType === 'taskList' && layer.taskList?.title) {
      return layer.taskList.title;
    }
    if (layer.widgetType === 'focusDays' && layer.focusDays?.title) {
      return layer.focusDays.title;
    }
    return layer.name;
  };

  const inspectorContextKey = isMultiSelection
    ? 'multi'
    : !selectedLayer
      ? 'background'
      : selectedLayer.type === 'text'
        ? 'text'
        : `widget-${selectedLayer.widgetType}`;

  return (
    <aside className="w-56 lg:w-[296px] xl:w-[312px] h-full shrink-0 bg-[#111113] border-l border-[#1F1F23] flex flex-col select-none z-20 overflow-hidden">
      {/* Contextual Inspector Header */}
      <div className="px-4 py-3 border-b border-[#1F1F23] flex items-center justify-between gap-2 shrink-0">
        <h2 key={inspectorContextKey} className="studio-panel-enter truncate text-xs font-semibold text-[#F4F4F5] tracking-tight">
          {isMultiSelection
            ? `${selectedLayerIds.length} camadas`
            : !selectedLayer
              ? 'Fundo'
              : selectedLayer.type === 'text'
                ? 'Texto'
                : selectedLayer.name}
        </h2>

        {selectedLayer && !isMultiSelection ? (
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              disabled={activeFavoriteFeedback === 'saving'}
              onClick={() => void handleSaveFavorite()}
              aria-label="Salvar nos favoritos"
              title="Salvar nos favoritos"
              className="studio-press flex h-7 w-7 items-center justify-center rounded-md text-[#A1A1AA] hover:bg-[#1E1E22] hover:text-[#F4F4F5] focus-visible:outline-2 focus-visible:outline-[#E4E4E7] disabled:opacity-50 cursor-pointer"
            >
              <Star size={14} className={activeFavoriteFeedback === 'saved' ? 'studio-pop fill-current text-[#F4F4F5]' : undefined} />
            </button>

            <div className="relative" ref={layerMenuRef}>
              <button
                type="button"
                aria-expanded={layerMenuOpen}
                aria-label="Mais ações da camada"
                title="Mais ações da camada"
                onClick={() => setLayerMenuOpen((open) => !open)}
                className="studio-press flex h-7 w-7 items-center justify-center rounded-md text-[#A1A1AA] hover:bg-[#1E1E22] hover:text-[#F4F4F5] focus-visible:outline-2 focus-visible:outline-[#E4E4E7] cursor-pointer"
              >
                <Ellipsis size={15} />
              </button>
              {layerMenuOpen && (
                <div className="studio-popover absolute right-0 top-full z-40 mt-1.5 w-48 rounded-lg border border-[#27272A] bg-[#18181B] p-1 shadow-2xl">
                  <button
                    type="button"
                    onClick={() => {
                      onDuplicateLayer(selectedLayer.id);
                      setLayerMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-[#E4E4E7] hover:bg-[#222226] cursor-pointer"
                  >
                    <Copy size={13} /> Duplicar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onMoveLayerOrder(selectedLayer.id, 'front');
                      setLayerMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-[#E4E4E7] hover:bg-[#222226] cursor-pointer"
                  >
                    <ArrowUpToLine size={13} /> Trazer para frente
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onMoveLayerOrder(selectedLayer.id, 'back');
                      setLayerMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-[#E4E4E7] hover:bg-[#222226] cursor-pointer"
                  >
                    <ArrowDownToLine size={13} /> Enviar para trás
                  </button>
                  <div className="my-1 h-px bg-[#27272A]" />
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteLayer(selectedLayer.id);
                      setLayerMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-[#FCA5A5] hover:bg-[#26171A] cursor-pointer"
                  >
                    <Trash2 size={13} /> Excluir camada
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <span className="font-ui-mono text-[10px] text-[#8E8E93] shrink-0">
            {getFormatDimensionsLabel(formatId)}
          </span>
        )}
      </div>

      {activeFavoriteFeedback && activeFavoriteFeedback !== 'saving' && (
        <div
          role="status"
          className={`studio-panel-enter border-b border-[#1F1F23] px-4 py-1.5 text-[11px] ${
            activeFavoriteFeedback === 'error'
              ? 'bg-[#1F1215] text-[#FCA5A5]'
              : 'bg-[#141417] text-[#D4D4D8]'
          }`}
        >
          {activeFavoriteFeedback === 'saved'
            ? 'Salvo nos favoritos.'
            : 'O navegador não conseguiu salvar o elemento.'}
        </div>
      )}

      {/* Scrollable Contextual Controls */}
      <div className="flex-1 overflow-y-auto p-4">
        <div key={inspectorContextKey} className="studio-panel-enter space-y-5">
        {isMultiSelection && alignmentAnchor && (
          <section className="space-y-2.5" aria-label="Alinhar camadas">
            <h3 className="text-[11px] font-medium text-[#A1A1AA]">Alinhar seleção</h3>
            <div className="grid grid-cols-6 gap-1 rounded-lg bg-[#0D0D0F] p-1">
              {ALIGNMENT_OPTIONS.map(({ alignment, label, icon: Icon }) => (
                <button
                  key={alignment}
                  type="button"
                  aria-label={label}
                  title={label}
                  onClick={() => onAlignLayers(alignment)}
                  disabled={!canAlign}
                  className="grid h-7 place-items-center rounded-md text-[#D4D4D8] hover:bg-[#222226] hover:text-white focus-visible:outline-2 focus-visible:outline-[#E4E4E7] disabled:opacity-35 transition-colors cursor-pointer"
                >
                  <Icon size={15} aria-hidden="true" />
                </button>
              ))}
            </div>
            <p className="truncate text-[11px] text-[#8E8E93]" title={getLayerDisplayName(alignmentAnchor)}>
              Referência: {getLayerDisplayName(alignmentAnchor)}
            </p>
          </section>
        )}
        {/* CASE 1: NO SELECTION -> BACKGROUND SETTINGS */}
        {!selectedLayer && !isMultiSelection && (
          <>
            {framing && <BackgroundFramingControls key={framing.mediaKey} {...framing} />}

            {doc.background.type === 'video' && (
              <BackgroundVideoControls
                key={framing?.mediaKey ?? doc.background.localMediaId ?? doc.background.mediaUrl ?? 'video'}
                background={doc.background}
                videoTrimContext={videoTrimContext}
                onUpdateBackground={onUpdateBackground}
              />
            )}

            {/* Overlay / Scrim */}
            <div className="space-y-3.5">
              <div className="text-[11px] font-medium text-[#A1A1AA]">
                Contraste de leitura
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#8E8E93]">Intensidade</span>
                  <span className="font-ui-mono text-[#E4E4E7]">
                    {Math.round(doc.background.overlayOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.85}
                  step={0.01}
                  value={doc.background.overlayOpacity}
                  onPointerDown={() => onRecordSnapshot(doc)}
                  onChange={(e) =>
                    onUpdateBackground(
                      { overlayOpacity: Number(e.target.value) },
                      false
                    )
                  }
                  className="studio-slider"
                />
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] text-[#8E8E93]">Tom</span>
                <SegmentedControl
                  value={doc.background.overlayColor || '#000000'}
                  onChange={(overlayColor) => onUpdateBackground({ overlayColor }, true)}
                  ariaLabel="Tom do contraste"
                  options={[
                    { value: '#000000', label: 'Preto' },
                    { value: '#18181B', label: 'Grafite' },
                    { value: '#FFFFFF', label: 'Branco' },
                  ]}
                />
              </div>
            </div>

            <details className="group border-t border-[#1F1F23] pt-4 text-[11px] text-[#8E8E93]">
              <summary className="flex cursor-pointer list-none items-center justify-between font-medium text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors">
                <span>Atalhos do teclado</span>
                <ChevronRight size={13} className="transition-transform group-open:rotate-90" />
              </summary>
              <div className="mt-3 space-y-1.5">
                <div className="flex justify-between">
                  <span>Duplicar camada</span>
                  <span className="font-ui-mono text-[#D4D4D8]">Ctrl + D</span>
                </div>
                <div className="flex justify-between">
                  <span>Mover fino / amplo</span>
                  <span className="font-ui-mono text-[#D4D4D8]">Setas / Shift</span>
                </div>
                <div className="flex justify-between">
                  <span>Desfazer / Refazer</span>
                  <span className="font-ui-mono text-[#D4D4D8]">Ctrl + Z / Y</span>
                </div>
                <div className="flex justify-between">
                  <span>Remover camada</span>
                  <span className="font-ui-mono text-[#D4D4D8]">Delete</span>
                </div>
              </div>
            </details>
          </>
        )}

        {/* CASE 2: TEXT LAYER SELECTED */}
        {selectedLayer && selectedLayer.type === 'text' && (
          <TextInspectorControls
            doc={doc}
            formatId={formatId}
            layer={selectedLayer}
            selectedWidth={selectedWidth}
            onUpdate={(patch, record) =>
              onUpdateLayer(selectedLayer.id, patch, record)
            }
            onRecordSnapshot={onRecordSnapshot}
          />
        )}

        {/* CASE 3: WIDGET LAYER SELECTED */}
        {selectedLayer && selectedLayer.type === 'widget' && (
          <WidgetInspectorControls
            doc={doc}
            formatId={formatId}
            layer={selectedLayer}
            selectedWidth={selectedWidth}
            onUpdate={(patch, record) =>
              onUpdateLayer(selectedLayer.id, patch, record)
            }
            onRecordSnapshot={onRecordSnapshot}
          />
        )}
        </div>
      </div>

      {/* Bottom Compact Layers List */}
      <div className="border-t border-[#1F1F23] bg-[#0D0D0F] flex flex-col max-h-[210px] shrink-0">
        <div className="px-4 py-2.5 border-b border-[#1A1A1E] flex items-center justify-between">
          <span className="text-[11px] font-semibold text-[#D4D4D8]">Camadas</span>
          <span className="font-ui-mono text-[11px] text-[#8E8E93]">
            {doc.layers.length}
          </span>
        </div>

        <div className="overflow-y-auto p-1.5 space-y-0.5">
          {layersTopFirst.length === 0 ? (
            <div className="py-5 text-center text-[11px] text-[#8E8E93]">
              Nenhuma camada adicionada
            </div>
          ) : (
            layersTopFirst.map((layer) => {
              const isSelected = selectedLayerIds.includes(layer.id);
              return (
                <div
                  key={layer.id}
                  className={`group flex items-center gap-2 rounded-md px-2 py-1.5 text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#222226] text-[#FFFFFF]'
                      : 'text-[#A1A1AA] hover:bg-[#18181B] hover:text-[#E4E4E7]'
                  } ${!layer.visible ? 'opacity-50' : ''}`}
                >
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    title={layer.visible ? 'Shift + clique para selecionar várias camadas' : undefined}
                    onClick={(event) => {
                      if (!event.shiftKey || layer.visible) onSelectLayer(layer.id, event.shiftKey);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-[#E4E4E7]"
                  >
                    {renderLayerIcon(layer)}
                    <span className="truncate text-[11px] font-medium">{getLayerDisplayName(layer)}</span>
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleVisibility(layer.id);
                      }}
                      aria-label={layer.visible ? 'Ocultar camada' : 'Mostrar camada'}
                      title={layer.visible ? 'Ocultar' : 'Mostrar'}
                      className={`rounded p-1 hover:bg-[#2E2E34] hover:text-[#F4F4F5] transition-all cursor-pointer ${
                        layer.visible
                          ? 'text-[#8E8E93] opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
                          : 'text-[#E4E4E7] opacity-100'
                      }`}
                    >
                      {layer.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleLock(layer.id);
                      }}
                      aria-label={layer.locked ? 'Desbloquear camada' : 'Bloquear camada'}
                      title={layer.locked ? 'Desbloquear' : 'Bloquear'}
                      className={`rounded p-1 hover:bg-[#2E2E34] hover:text-[#F4F4F5] transition-all cursor-pointer ${
                        layer.locked
                          ? 'text-[#F4F4F5] opacity-100'
                          : 'text-[#8E8E93] opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
                      }`}
                    >
                      {layer.locked ? <Lock size={12} /> : <Unlock size={12} />}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteLayer(layer.id);
                      }}
                      aria-label="Excluir camada"
                      title="Excluir camada"
                      className="rounded p-1 text-[#8E8E93] opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-[#2E2E34] hover:text-[#FCA5A5] transition-all cursor-pointer"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </aside>
  );
};

/* ---------- Sub-component: Text Inspector Controls ---------- */

interface TextInspectorControlsProps {
  doc: ScreenContent;
  formatId: ProjectFormatId;
  layer: TextLayer;
  selectedWidth?: LayerWidth;
  onUpdate: (patch: Partial<TextLayer>, recordHistory?: boolean) => void;
  onRecordSnapshot: (snapshot: ScreenContent) => void;
}

const TextInspectorControls: React.FC<TextInspectorControlsProps> = ({
  doc,
  formatId,
  layer,
  selectedWidth,
  onUpdate,
  onRecordSnapshot,
}) => {
  const scale = getLayerScale(layer);
  const backgroundEnabled = hasTextBackground(layer);
  const backgroundOpacity = getTextBackgroundOpacity(layer);
  const backgroundRadius = getTextBackgroundRadius(layer);
  const effectiveFontSize = Math.round(layer.fontSize * scale);
  const supportedWeights = FONT_SUPPORTED_WEIGHTS[layer.fontFamily];
  const resolvedWeight = resolveSupportedFontWeight(layer.fontFamily, layer.fontWeight);
  return (
    <div className="space-y-5">
      {/* Text Content */}
      <div className="space-y-1.5">
        <label className="text-[11px] font-medium text-[#A1A1AA]">Conteúdo</label>
        <textarea
          rows={3}
          value={layer.text}
          onChange={(e) => onUpdate({ text: e.target.value }, true)}
          className="w-full rounded-lg bg-[#18181B] border border-[#27272A] px-2.5 py-2 text-xs text-[#F4F4F5] focus:border-[#52525B] focus:outline-none resize-none"
        />
      </div>

      {/* Style & Typography */}
      <div className="space-y-4 border-t border-[#1F1F23] pt-5">
        <div className="space-y-1.5">
          <span className="text-[11px] font-medium text-[#A1A1AA]">Estilo</span>
          <SegmentedControl
            value={layer.stylePreset}
            onChange={(stylePreset) =>
              onUpdate(
                stylePreset === 'lineHighlight' && layer.backgroundEnabled === false
                  ? { stylePreset, backgroundEnabled: undefined }
                  : { stylePreset },
                true,
              )
            }
            ariaLabel="Estilo do texto"
            size="sm"
            options={TEXT_PRESETS.map((p) => ({ value: p.id, label: p.label, title: p.title }))}
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-medium text-[#A1A1AA]">Fonte</label>
          <select
            value={layer.fontFamily}
            onChange={(e) => {
              const fontFamily = e.target.value as FontFamilyName;
              const fontWeight = resolveSupportedFontWeight(fontFamily, layer.fontWeight);
              onUpdate(
                fontWeight !== layer.fontWeight ? { fontFamily, fontWeight } : { fontFamily },
                true,
              );
            }}
            className="w-full rounded-lg bg-[#18181B] border border-[#27272A] px-2.5 py-2 text-xs text-[#F4F4F5] focus:border-[#52525B] focus:outline-none cursor-pointer"
          >
            {FONT_FAMILIES.map((f) => (
              <option key={f.name} value={f.name}>
                {f.label} · {f.category}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#8E8E93]">Tamanho</span>
            <span className="font-ui-mono text-[#E4E4E7]">{effectiveFontSize}px</span>
          </div>
          <input
            type="range"
            aria-label="Tamanho da fonte"
            disabled={layer.locked}
            min={MIN_FONT_SIZE}
            max={MAX_FONT_SIZE}
            step={1}
            value={effectiveFontSize}
            onPointerDown={() => onRecordSnapshot(doc)}
            onChange={(e) =>
              onUpdate({ fontSize: Number(e.target.value) / scale }, false)
            }
            className="studio-slider"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1.5">
            <span className="text-[11px] text-[#8E8E93]">Alinhamento</span>
            <SegmentedControl
              value={layer.textAlign}
              onChange={(textAlign) => onUpdate({ textAlign }, true)}
              ariaLabel="Alinhamento do texto"
              size="sm"
              options={[
                { value: 'left' as TextAlignment, label: <AlignLeft size={13} />, ariaLabel: 'Alinhar à esquerda' },
                { value: 'center' as TextAlignment, label: <AlignCenter size={13} />, ariaLabel: 'Centralizar texto' },
                { value: 'right' as TextAlignment, label: <AlignRight size={13} />, ariaLabel: 'Alinhar à direita' },
              ]}
            />
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] text-[#8E8E93]">Peso</span>
            <SegmentedControl
              value={resolvedWeight}
              onChange={(fontWeight) => onUpdate({ fontWeight }, true)}
              ariaLabel="Peso da fonte"
              size="sm"
              options={([
                { value: 400 as const, label: 'Reg' },
                { value: 600 as const, label: 'Semi' },
                { value: 700 as const, label: 'Bold' },
              ]).map((opt) => (
                supportedWeights.includes(opt.value)
                  ? opt
                  : { ...opt, disabled: true, title: `${layer.fontFamily} não possui este peso` }
              ))}
            />
          </div>
        </div>

        <ColorControl label="Cor do texto" value={layer.color} onChange={(color) => onUpdate({ color })} />

        <div className="space-y-2.5">
          <label className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#D4D4D8] cursor-pointer">
            Fundo no texto
            <input
              type="checkbox"
              checked={backgroundEnabled}
              onChange={(event) => onUpdate({ backgroundEnabled: event.target.checked })}
              className="h-4 w-4 cursor-pointer accent-[#F4F4F5]"
            />
          </label>
          {backgroundEnabled && (
            <>
              <ColorControl
                label="Cor do fundo"
                value={layer.backgroundColor}
                onChange={(backgroundColor) =>
                  onUpdate({
                    backgroundColor,
                    ...(layer.stylePreset === 'neon' ? { glowColor: getTextGlowColor(layer) } : {}),
                  })
                }
              />
              {layer.stylePreset === 'lineHighlight' && (
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#8E8E93]">Opacidade</span>
                      <span className="font-ui-mono text-[#E4E4E7]">
                        {Math.round(backgroundOpacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Opacidade do fundo"
                      min={0.1}
                      max={1}
                      step={0.02}
                      value={backgroundOpacity}
                      onPointerDown={() => onRecordSnapshot(doc)}
                      onChange={(e) =>
                        onUpdate({ backgroundOpacity: Number(e.target.value) }, false)
                      }
                      className="studio-slider"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#8E8E93]">Cantos</span>
                      <span className="font-ui-mono text-[#E4E4E7]">
                        {Math.round(backgroundRadius)}px
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Arredondamento do fundo"
                      min={0}
                      max={MAX_LINE_HIGHLIGHT_RADIUS}
                      step={1}
                      value={backgroundRadius}
                      onPointerDown={() => onRecordSnapshot(doc)}
                      onChange={(e) =>
                        onUpdate({ backgroundRadius: Number(e.target.value) }, false)
                      }
                      className="studio-slider"
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {layer.stylePreset === 'neon' && (
          <ColorControl
            label="Cor do brilho"
            value={getTextGlowColor(layer)}
            onChange={(glowColor) => onUpdate({ glowColor })}
          />
        )}
      </div>

      {/* Layout & Transform */}
      <div className="space-y-4 border-t border-[#1F1F23] pt-5">
        <WidthControl
          key={layer.id}
          layer={layer}
          formatId={formatId}
          width={selectedWidth}
          onUpdate={(patch) => onUpdate(patch)}
        />

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#8E8E93]">Opacidade</span>
              <span className="font-ui-mono text-[#E4E4E7]">
                {Math.round(layer.opacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.02}
              value={layer.opacity}
              onPointerDown={() => onRecordSnapshot(doc)}
              onChange={(e) =>
                onUpdate({ opacity: Number(e.target.value) }, false)
              }
              className="studio-slider"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#8E8E93]">Rotação</span>
              <span className="font-ui-mono text-[#E4E4E7]">{layer.rotation}°</span>
            </div>
            <input
              type="range"
              min={-180}
              max={180}
              step={1}
              value={layer.rotation}
              onPointerDown={() => onRecordSnapshot(doc)}
              onChange={(e) =>
                onUpdate({ rotation: Number(e.target.value) }, false)
              }
              className="studio-slider"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

/* ---------- Sub-component: Widget Inspector Controls ---------- */

interface WidgetInspectorControlsProps {
  doc: ScreenContent;
  formatId: ProjectFormatId;
  layer: WidgetLayer;
  selectedWidth?: LayerWidth;
  onUpdate: (patch: Partial<WidgetLayer>, recordHistory?: boolean) => void;
  onRecordSnapshot: (snapshot: ScreenContent) => void;
}

const WidgetInspectorControls: React.FC<WidgetInspectorControlsProps> = ({
  doc,
  formatId,
  layer,
  selectedWidth,
  onUpdate,
  onRecordSnapshot,
}) => {
  return (
    <div className="space-y-5">
      {/* Clock Specific Fields */}
      {layer.widgetType === 'clock' && layer.clock && (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-[#A1A1AA]">
              Visual do relógio
            </span>
            <SegmentedControl
              value={layer.clock.visual}
              onChange={(visual) => onUpdate({ clock: { ...layer.clock!, visual } }, true)}
              ariaLabel="Visual do relógio"
              options={CLOCK_VISUALS.map((v) => ({ value: v.id, label: v.label }))}
            />
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-[#A1A1AA]">Horário</span>
            <SegmentedControl
              value={layer.clock.mode}
              onChange={(mode) => onUpdate({ clock: { ...layer.clock!, mode } }, true)}
              ariaLabel="Modo do horário"
              options={[
                { value: 'auto' as const, label: 'Hora atual' },
                { value: 'manual' as const, label: 'Manual' },
              ]}
            />

            {layer.clock.mode === 'manual' && (
              <input
                type="text"
                maxLength={5}
                value={layer.clock.manualTime}
                onChange={(e) =>
                  onUpdate(
                    { clock: { ...layer.clock!, manualTime: e.target.value } },
                    true
                  )
                }
                placeholder="06:26"
                className="mt-1.5 w-full rounded-lg bg-[#18181B] border border-[#27272A] px-2.5 py-1.5 text-xs font-ui-mono text-[#F4F4F5] focus:border-[#52525B] focus:outline-none"
              />
            )}
          </div>

          <label className="flex items-center justify-between text-xs text-[#D4D4D8] cursor-pointer">
            <span>Exibir data abaixo da hora</span>
            <input
              type="checkbox"
              checked={layer.clock.showDate}
              onChange={(e) =>
                onUpdate(
                  { clock: { ...layer.clock!, showDate: e.target.checked } },
                  true
                )
              }
              className="accent-[#F4F4F5] h-3.5 w-3.5 cursor-pointer"
            />
          </label>
        </div>
      )}

      {/* Check Widget Specific Fields */}
      {layer.widgetType === 'check' && layer.check && (
        <div className="space-y-1.5">
          <label className="text-[11px] font-medium text-[#A1A1AA]">
            Texto do check
          </label>
          <input
            type="text"
            value={layer.check.text}
            onChange={(e) =>
              onUpdate({ check: { ...layer.check!, text: e.target.value } }, true)
            }
            className="w-full rounded-lg bg-[#18181B] border border-[#27272A] px-2.5 py-1.5 text-xs text-[#F4F4F5] focus:border-[#52525B] focus:outline-none"
          />
        </div>
      )}

      {/* Mention / Location Specific Fields */}
      {layer.widgetType === 'mention' && layer.mention && (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-[#A1A1AA]">Tipo de selo</span>
            <SegmentedControl
              value={layer.mention.kind}
              onChange={(kind) => onUpdate({ mention: { ...layer.mention!, kind } }, true)}
              ariaLabel="Tipo de selo"
              options={[
                { value: 'mention' as const, label: 'Menção (@)' },
                { value: 'location' as const, label: 'Localização' },
              ]}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-[#A1A1AA]">Texto</label>
            <input
              type="text"
              value={layer.mention.label}
              onChange={(e) =>
                onUpdate(
                  { mention: { ...layer.mention!, label: e.target.value } },
                  true
                )
              }
              className="w-full rounded-lg bg-[#18181B] border border-[#27272A] px-2.5 py-1.5 text-xs text-[#F4F4F5] focus:border-[#52525B] focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* Task List Widget Specific Fields */}
      {layer.widgetType === 'taskList' && layer.taskList && (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-[#A1A1AA]">
              Título
            </label>
            <input
              type="text"
              value={layer.taskList.title}
              onChange={(e) =>
                onUpdate({ taskList: { ...layer.taskList!, title: e.target.value } }, true)
              }
              className="w-full rounded-lg bg-[#18181B] border border-[#27272A] px-2.5 py-1.5 text-xs text-[#F4F4F5] focus:border-[#52525B] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-[#A1A1AA]">
              Tarefas ({layer.taskList.items.length})
            </span>
            <div className="space-y-1 max-h-[200px] overflow-y-auto pr-1">
              {layer.taskList.items.map((item, index) => (
                <div key={item.id} className="group flex items-center gap-1">
                  <input
                    type="text"
                    value={item.text}
                    onChange={(e) => {
                      const newItems = [...layer.taskList!.items];
                      newItems[index] = { ...newItems[index], text: e.target.value };
                      onUpdate({ taskList: { ...layer.taskList!, items: newItems } }, true);
                    }}
                    className="flex-1 rounded-md bg-[#18181B] border border-[#27272A] px-2 py-1 text-[11px] text-[#F4F4F5] focus:border-[#52525B] focus:outline-none"
                  />
                  <div className="flex items-center opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                    <button
                      type="button"
                      aria-label="Mover tarefa para cima"
                      disabled={index === 0}
                      onClick={() => {
                        const newItems = [...layer.taskList!.items];
                        [newItems[index - 1], newItems[index]] = [newItems[index], newItems[index - 1]];
                        onUpdate({ taskList: { ...layer.taskList!, items: newItems } }, true);
                      }}
                      className="p-1 rounded text-[#8E8E93] hover:text-white disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUpToLine size={11} />
                    </button>
                    <button
                      type="button"
                      aria-label="Mover tarefa para baixo"
                      disabled={index === layer.taskList!.items.length - 1}
                      onClick={() => {
                        const newItems = [...layer.taskList!.items];
                        [newItems[index], newItems[index + 1]] = [newItems[index + 1], newItems[index]];
                        onUpdate({ taskList: { ...layer.taskList!, items: newItems } }, true);
                      }}
                      className="p-1 rounded text-[#8E8E93] hover:text-white disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDownToLine size={11} />
                    </button>
                    <button
                      type="button"
                      aria-label="Remover tarefa"
                      onClick={() => {
                        const newItems = layer.taskList!.items.filter((_, i) => i !== index);
                        onUpdate({ taskList: { ...layer.taskList!, items: newItems } }, true);
                      }}
                      className="p-1 rounded text-[#8E8E93] hover:text-[#FCA5A5] hover:bg-[#27272A] transition-colors cursor-pointer"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                const newItems = [...layer.taskList!.items, { id: createId('item'), text: '', done: false }];
                onUpdate({ taskList: { ...layer.taskList!, items: newItems } }, true);
              }}
              className="w-full rounded-lg border border-dashed border-[#27272A] py-2 text-[11px] font-medium text-[#A1A1AA] hover:text-[#F4F4F5] hover:border-[#52525B] transition-colors cursor-pointer bg-transparent"
            >
              + Adicionar tarefa
            </button>
          </div>

          <label className="flex items-center justify-between text-xs text-[#D4D4D8] cursor-pointer">
            <span>Exibir porcentagem</span>
            <input
              type="checkbox"
              checked={layer.taskList.showPercentage}
              onChange={(e) =>
                onUpdate({ taskList: { ...layer.taskList!, showPercentage: e.target.checked } }, true)
              }
              className="accent-[#F4F4F5] h-3.5 w-3.5 cursor-pointer"
            />
          </label>

          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-[#A1A1AA]">Fundo</span>
            <SegmentedControl
              value={layer.taskList.backgroundMode}
              onChange={(backgroundMode) => onUpdate({ taskList: { ...layer.taskList!, backgroundMode } }, true)}
              ariaLabel="Fundo da lista de tarefas"
              options={[
                { value: 'none' as const, label: 'Sem fundo' },
                { value: 'card' as const, label: 'Cartão' },
                { value: 'custom' as const, label: 'Cor' },
              ]}
            />
            {layer.taskList.backgroundMode === 'custom' && (
              <div className="flex items-center gap-2 mt-1.5">
                <input
                  type="color"
                  value={layer.taskList.customBackgroundColor}
                  onChange={(e) =>
                    onUpdate({ taskList: { ...layer.taskList!, customBackgroundColor: e.target.value } }, true)
                  }
                  className="h-6 w-7 cursor-pointer rounded border border-[#52525B] bg-transparent"
                />
                <span className="text-[10px] text-[#8E8E93] font-ui-mono">
                  {layer.taskList.customBackgroundColor}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Focus Days Widget Specific Fields */}
      {layer.widgetType === 'focusDays' && layer.focusDays && (
        <FocusDaysInspectorFields
          data={layer.focusDays}
          onChange={(patch) =>
            onUpdate({ focusDays: { ...layer.focusDays!, ...patch } }, true)
          }
        />
      )}

      {/* Widget Theme */}
      <div className="space-y-1.5 border-t border-[#1F1F23] pt-5">
        <span className="text-[11px] font-medium text-[#A1A1AA]">Tema visual</span>
        <SegmentedControl
          value={layer.theme}
          onChange={(theme) => onUpdate({ theme }, true)}
          ariaLabel="Tema visual do widget"
          options={THEME_OPTIONS.map((t) => ({ value: t.id, label: t.label }))}
        />
      </div>

      {/* Layout & Transform */}
      <div className="space-y-4 border-t border-[#1F1F23] pt-5">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#8E8E93]">Escala</span>
            <span className="font-ui-mono text-[#E4E4E7]">
              {Math.round(layer.scale * 100)}%
            </span>
          </div>
          <input
            type="range"
            aria-label="Escala do widget"
            disabled={layer.locked}
            min={MIN_WIDGET_SCALE}
            max={MAX_WIDGET_SCALE}
            step={0.01}
            value={layer.scale}
            onPointerDown={() => onRecordSnapshot(doc)}
            onChange={(e) => onUpdate({ scale: Number(e.target.value) }, false)}
            className="studio-slider"
          />
        </div>

        <WidthControl
          key={layer.id}
          layer={layer}
          formatId={formatId}
          width={selectedWidth}
          onUpdate={(patch) => onUpdate(patch)}
        />

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#8E8E93]">Opacidade</span>
              <span className="font-ui-mono text-[#E4E4E7]">
                {Math.round(layer.opacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.02}
              value={layer.opacity}
              onPointerDown={() => onRecordSnapshot(doc)}
              onChange={(e) =>
                onUpdate({ opacity: Number(e.target.value) }, false)
              }
              className="studio-slider"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#8E8E93]">Rotação</span>
              <span className="font-ui-mono text-[#E4E4E7]">{layer.rotation}°</span>
            </div>
            <input
              type="range"
              min={-180}
              max={180}
              step={1}
              value={layer.rotation}
              onPointerDown={() => onRecordSnapshot(doc)}
              onChange={(e) =>
                onUpdate({ rotation: Number(e.target.value) }, false)
              }
              className="studio-slider"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

function WidthControl({ layer, formatId, width, onUpdate }: {
  layer: Layer;
  formatId: ProjectFormatId;
  width?: LayerWidth;
  onUpdate: (patch: { manualWidth?: number; scale?: number }) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const scale = getLayerScale(layer);
  const proportional = keepsWidgetProportions(layer);
  const manualWidth = proportional ? undefined : layer.manualWidth;
  const displayed = width
    ? Math.round(width.width)
    : manualWidth === undefined ? undefined : Math.round(manualWidth * scale);
  const minimum = width?.minWidth ?? getMinLayerWidth(layer);
  const automatic = manualWidth === undefined;
  const naturalWidth = width?.width ? width.width / scale : undefined;
  const scaleLimits = getScaleLimits(layer);
  const maxLayerWidth = getMaxLayerWidth(formatId);
  const minWidth = proportional && naturalWidth ? naturalWidth * scaleLimits.min : minimum * scale;
  const maxWidth = proportional && naturalWidth ? naturalWidth * scaleLimits.max : maxLayerWidth * scale;

  const commit = (input: HTMLInputElement) => {
    if (draft !== null) {
      const value = input.valueAsNumber;
      if (Number.isFinite(value) && value !== displayed) {
        if (!proportional) {
          onUpdate({ manualWidth: clamp(value / scale, minimum, maxLayerWidth) });
        } else if (naturalWidth) {
          onUpdate({ scale: clamp(value / naturalWidth, scaleLimits.min, scaleLimits.max) });
        }
      }
    }
    setDraft(null);
  };

  return (
    <div className="flex items-end gap-2">
      <label className="min-w-0 flex-1 space-y-1.5 text-[11px] font-medium text-[#8E8E93]">
        <span>Largura (px)</span>
        <input
          type="number"
          min={Math.ceil(minWidth)}
          max={Math.floor(maxWidth)}
          value={draft ?? displayed ?? ''}
          placeholder={proportional ? '—' : 'Automática'}
          disabled={layer.locked || (proportional && naturalWidth === undefined)}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={(event) => commit(event.currentTarget)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.currentTarget.value = displayed?.toString() ?? '';
              event.currentTarget.blur();
            }
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
          className="h-8 w-full rounded-lg border border-[#27272A] bg-[#18181B] px-2.5 font-ui-mono text-xs text-[#F4F4F5] outline-none focus:border-[#52525B] disabled:opacity-55"
        />
      </label>
      {!proportional && !automatic && (
        <button
          type="button"
          disabled={layer.locked}
          onClick={() => onUpdate({ manualWidth: undefined })}
          title="Voltar à largura automática"
          className="h-8 rounded-lg bg-[#18181B] px-2.5 text-[11px] font-medium text-[#D4D4D8] hover:bg-[#222226] hover:text-white disabled:opacity-55 transition-colors cursor-pointer"
        >
          Auto
        </button>
      )}
    </div>
  );
}

function ColorControl({ label, value, onChange }: {
  label: string;
  value: string;
  onChange: (color: string) => void;
}) {
  const id = useId();
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="text-[11px] font-medium text-[#A1A1AA]">{label}</label>
        <span className="font-ui-mono text-[10px] text-[#8E8E93] uppercase">{value}</span>
      </div>
      <div className="flex items-center justify-between gap-1.5">
        {TEXT_COLOR_SWATCHES.map((color) => {
          const selected = value.toLowerCase() === color.toLowerCase();
          return (
            <button
              key={color}
              type="button"
              aria-label={`${label} ${color}`}
              aria-pressed={selected}
              onClick={() => onChange(color)}
              className="group flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-[#E4E4E7]"
            >
              <span
                aria-hidden="true"
                className={`block size-5 rounded-full transition-transform duration-150 studio-ease group-hover:scale-110 group-active:scale-95 ${
                  selected
                    ? 'ring-2 ring-white ring-offset-2 ring-offset-[#111113]'
                    : 'ring-1 ring-white/15'
                }`}
                style={{ backgroundColor: color }}
              />
            </button>
          );
        })}
        <label
          title="Escolher outra cor"
          className="group relative flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full"
        >
          <span
            aria-hidden="true"
            className="block size-5 rounded-full ring-1 ring-[#52525B] transition-transform duration-150 studio-ease group-hover:scale-110 group-hover:ring-[#E4E4E7]"
            style={{
              background:
                'conic-gradient(from 0deg, #f43f5e, #f59e0b, #22c55e, #3b82f6, #a855f7, #f43f5e)',
            }}
          />
          <input
            id={id}
            type="color"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
      </div>
    </div>
  );
}

function FocusDaysInspectorFields({
  data,
  onChange,
}: {
  data: FocusDaysWidgetData;
  onChange: (patch: Partial<FocusDaysWidgetData>) => void;
}) {
  const titleId = useId();
  const currentId = useId();
  const totalId = useId();
  const rawTotalDays = Math.min(
    MAX_FOCUS_TOTAL_DAYS,
    Math.max(MIN_FOCUS_TOTAL_DAYS, Math.round(data.totalDays || 21))
  );
  const { currentDay, totalDays } = normalizeFocusDays(data.currentDay, rawTotalDays);

  const [currentDraft, setCurrentDraft] = useState(String(currentDay));
  const [totalDraft, setTotalDraft] = useState(String(totalDays));

  useEffect(() => {
    setCurrentDraft(String(currentDay));
  }, [currentDay]);

  useEffect(() => {
    setTotalDraft(String(totalDays));
  }, [totalDays]);

  const commitDays = (nextCurrent: number, nextTotal: number) => {
    const normalized = normalizeFocusDays(nextCurrent, nextTotal);
    onChange(normalized);
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <span className="text-[11px] font-medium text-[#A1A1AA]">Formato</span>
        <SegmentedControl
          value={data.visual}
          onChange={(visual) => onChange({ visual })}
          ariaLabel="Formato do contador de dias"
          options={[
            { value: 'counter' as const, label: 'Contador' },
            { value: 'grid' as const, label: 'Quadro' },
          ]}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor={titleId} className="text-[11px] font-medium text-[#A1A1AA]">
          Título
        </label>
        <input
          id={titleId}
          type="text"
          value={data.title}
          placeholder="Dias de Foco"
          onChange={(e) => onChange({ title: e.target.value })}
          className="w-full rounded-lg bg-[#18181B] border border-[#27272A] px-2.5 py-1.5 text-xs text-[#F4F4F5] placeholder:text-[#71717A] focus:border-[#52525B] focus:outline-none"
        />
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="space-y-1.5">
          <label htmlFor={currentId} className="text-[11px] font-medium text-[#A1A1AA]">
            Dia atual
          </label>
          <div className="flex items-center rounded-lg border border-[#27272A] bg-[#18181B] focus-within:border-[#52525B]">
            <button
              type="button"
              aria-label="Diminuir dia atual"
              disabled={currentDay <= 0}
              onClick={() => commitDays(currentDay - 1, totalDays)}
              className="flex h-8 w-7 shrink-0 items-center justify-center text-[#A1A1AA] hover:text-white disabled:opacity-35 transition-colors cursor-pointer"
            >
              <Minus size={12} />
            </button>
            <input
              id={currentId}
              type="text"
              inputMode="numeric"
              value={currentDraft}
              onChange={(e) => {
                const raw = e.target.value.replace(/[^\d]/g, '');
                setCurrentDraft(raw);
                if (raw !== '') {
                  commitDays(Number(raw), totalDays);
                }
              }}
              onBlur={() => {
                if (currentDraft === '') {
                  setCurrentDraft(String(currentDay));
                  return;
                }
                const normalized = normalizeFocusDays(Number(currentDraft), totalDays);
                setCurrentDraft(String(normalized.currentDay));
                onChange(normalized);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  commitDays(currentDay + 1, totalDays);
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  commitDays(currentDay - 1, totalDays);
                } else if (e.key === 'Enter') {
                  e.currentTarget.blur();
                }
              }}
              className="h-8 w-full min-w-0 bg-transparent text-center font-ui-mono text-xs text-[#F4F4F5] outline-none"
            />
            <button
              type="button"
              aria-label="Aumentar dia atual"
              disabled={currentDay >= totalDays}
              onClick={() => commitDays(currentDay + 1, totalDays)}
              className="flex h-8 w-7 shrink-0 items-center justify-center text-[#A1A1AA] hover:text-white disabled:opacity-35 transition-colors cursor-pointer"
            >
              <Plus size={12} />
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor={totalId} className="text-[11px] font-medium text-[#A1A1AA]">
            Período (dias)
          </label>
          <input
            id={totalId}
            type="text"
            inputMode="numeric"
            value={totalDraft}
            onChange={(e) => {
              const raw = e.target.value.replace(/[^\d]/g, '');
              setTotalDraft(raw);
              if (raw !== '') {
                const parsed = Number(raw);
                if (parsed >= MIN_FOCUS_TOTAL_DAYS) {
                  const clampedTotal = Math.min(MAX_FOCUS_TOTAL_DAYS, Math.round(parsed));
                  onChange({ totalDays: clampedTotal });
                }
              }
            }}
            onBlur={() => {
              if (totalDraft === '' || Number(totalDraft) < MIN_FOCUS_TOTAL_DAYS) {
                setTotalDraft(String(totalDays));
                commitDays(data.currentDay, totalDays);
                return;
              }
              const normalized = normalizeFocusDays(data.currentDay, Number(totalDraft));
              setTotalDraft(String(normalized.totalDays));
              setCurrentDraft(String(normalized.currentDay));
              onChange(normalized);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                commitDays(currentDay, Math.min(MAX_FOCUS_TOTAL_DAYS, totalDays + 1));
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                commitDays(currentDay, Math.max(MIN_FOCUS_TOTAL_DAYS, totalDays - 1));
              } else if (e.key === 'Enter') {
                e.currentTarget.blur();
              }
            }}
            className="h-8 w-full rounded-lg border border-[#27272A] bg-[#18181B] px-2.5 text-center font-ui-mono text-xs text-[#F4F4F5] outline-none focus:border-[#52525B]"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="text-[11px] font-medium text-[#A1A1AA]">Períodos rápidos</span>
        <div className="grid grid-cols-5 gap-1">
          {FOCUS_DAY_PRESETS.map((preset) => {
            const active = totalDays === preset;
            return (
              <button
                key={preset}
                type="button"
                aria-pressed={active}
                onClick={() => commitDays(currentDay, preset)}
                className={`h-7 rounded-md font-ui-mono text-[11px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#F4F4F5] text-[#09090B]'
                    : 'bg-[#18181B] text-[#A1A1AA] hover:bg-[#222226] hover:text-[#F4F4F5]'
                }`}
              >
                {preset}d
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function roundTenths(value: number): number {
  return Math.round(value * 10) / 10;
}

function parseSecondsInput(raw: string): number | null {
  const normalized = raw.trim().replace(',', '.');
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function BackgroundVideoControls({
  background,
  videoTrimContext,
  onUpdateBackground,
}: {
  background: BackgroundConfig;
  videoTrimContext?: VideoTrimContext;
  onUpdateBackground: (patch: Partial<BackgroundConfig>, recordHistory?: boolean) => void;
}) {
  const startId = useId();
  const endId = useId();
  const validDuration =
    videoTrimContext?.duration !== undefined
    && Number.isFinite(videoTrimContext.duration)
    && videoTrimContext.duration > 0
      ? videoTrimContext.duration
      : null;

  const exportWindow = resolveVideoExportWindow(background, validDuration);
  const resolvedEnd = exportWindow.trimEnd ?? validDuration;
  const hasOverrides = Boolean(background.videoMuted || exportWindow.hasTrim);

  const [startDraft, setStartDraft] = useState(exportWindow.trimStart.toFixed(1));
  const [endDraft, setEndDraft] = useState(resolvedEnd !== null ? resolvedEnd.toFixed(1) : '');

  useEffect(() => {
    setStartDraft(exportWindow.trimStart.toFixed(1));
  }, [exportWindow.trimStart]);

  useEffect(() => {
    setEndDraft(resolvedEnd !== null ? resolvedEnd.toFixed(1) : '');
  }, [resolvedEnd]);

  const commitStart = (candidate: number | null) => {
    const nextValue = normalizeVideoTrimStartInput(candidate, resolvedEnd, validDuration);
    if (nextValue === null) {
      setStartDraft(exportWindow.trimStart.toFixed(1));
      return;
    }
    setStartDraft((nextValue ?? 0).toFixed(1));
    onUpdateBackground({ videoTrimStart: nextValue }, true);
    videoTrimContext?.seekTo(nextValue ?? 0);
  };

  const commitEnd = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setEndDraft(validDuration !== null ? validDuration.toFixed(1) : '');
      onUpdateBackground({ videoTrimEnd: undefined }, true);
      return;
    }
    const nextValue = normalizeVideoTrimEndInput(
      parseSecondsInput(trimmed),
      exportWindow.trimStart,
      validDuration,
    );
    if (nextValue === null) {
      setEndDraft(resolvedEnd !== null ? resolvedEnd.toFixed(1) : '');
      return;
    }
    const displayValue = nextValue ?? validDuration;
    setEndDraft(displayValue !== null ? displayValue.toFixed(1) : '');
    onUpdateBackground({ videoTrimEnd: nextValue }, true);
    if (videoTrimContext) {
      videoTrimContext.seekTo(exportWindow.trimStart);
    }
  };

  return (
    <section aria-label="Vídeo na exportação" className="space-y-3 border-b border-[#1F1F23] pb-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-medium text-[#A1A1AA]">Vídeo na exportação</h3>
        <button
          type="button"
          disabled={!hasOverrides}
          onClick={() =>
            onUpdateBackground(
              { videoMuted: undefined, videoTrimStart: undefined, videoTrimEnd: undefined },
              true,
            )
          }
          className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[#E4E4E7] hover:bg-[#222226] disabled:opacity-35 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-not-allowed"
        >
          <RotateCcw size={11} aria-hidden="true" />
          Resetar
        </button>
      </div>

      <div className="space-y-1.5">
        <span className="text-[11px] text-[#8E8E93]">Áudio do arquivo final</span>
        <SegmentedControl
          value={background.videoMuted ? 'mute' : 'keep'}
          onChange={(value) =>
            onUpdateBackground({ videoMuted: value === 'mute' ? true : undefined }, true)
          }
          ariaLabel="Áudio do arquivo final"
          options={[
            { value: 'keep', label: 'Manter' },
            { value: 'mute', label: 'Silenciar' },
          ]}
        />
        <p className="text-[10px] leading-relaxed text-[#71717A]">
          Silenciar remove a trilha de áudio no MP4 final. O som do palco muta só a edição.
        </p>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-[#8E8E93]">Corte temporal (s)</span>
          <span className="font-ui-mono text-[10px] text-[#D4D4D8] tabular-nums">
            {exportWindow.clipDuration !== null
              ? `${exportWindow.hasTrim ? 'Trecho' : 'Total'}: ${exportWindow.clipDuration.toFixed(1)}s`
              : 'Sem limite'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label htmlFor={startId} className="text-[10px] text-[#8E8E93]">
                Início
              </label>
              {videoTrimContext && (
                <button
                  type="button"
                  title="Usar tempo atual do vídeo como início"
                  onClick={() => commitStart(videoTrimContext.getCurrentTime())}
                  className="text-[10px] font-medium text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors cursor-pointer"
                >
                  Atual
                </button>
              )}
            </div>
            <input
              id={startId}
              type="text"
              inputMode="decimal"
              value={startDraft}
              onChange={(e) => setStartDraft(e.target.value)}
              onBlur={() => commitStart(parseSecondsInput(startDraft))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
              className="h-8 w-full rounded-lg border border-[#27272A] bg-[#18181B] px-2.5 font-ui-mono text-xs text-[#F4F4F5] outline-none focus:border-[#52525B]"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label htmlFor={endId} className="text-[10px] text-[#8E8E93]">
                Fim
              </label>
              {videoTrimContext && (
                <button
                  type="button"
                  title="Usar tempo atual do vídeo como fim"
                  onClick={() => commitEnd(String(roundTenths(videoTrimContext.getCurrentTime())))}
                  className="text-[10px] font-medium text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors cursor-pointer"
                >
                  Atual
                </button>
              )}
            </div>
            <input
              id={endId}
              type="text"
              inputMode="decimal"
              placeholder={validDuration !== null ? validDuration.toFixed(1) : 'Auto'}
              value={endDraft}
              onChange={(e) => setEndDraft(e.target.value)}
              onBlur={() => commitEnd(endDraft)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
              className="h-8 w-full rounded-lg border border-[#27272A] bg-[#18181B] px-2.5 font-ui-mono text-xs text-[#F4F4F5] placeholder-[#71717A] outline-none focus:border-[#52525B]"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
