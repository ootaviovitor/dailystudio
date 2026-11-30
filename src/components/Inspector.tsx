import React, { useId, useState } from 'react';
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
  Clock,
  Copy,
  Eye,
  EyeOff,
  ListChecks,
  Lock,
  MapPin,
  RotateCcw,
  Star,
  Trash2,
  Type,
  Unlock,
} from 'lucide-react';
import {
  BackgroundConfig,
  ClockVisual,
  ScreenContent,
  FontFamilyName,
  Layer,
  LayerWidth,
  TextAlignment,
  TextLayer,
  TextStylePreset,
  WidgetLayer,
  WidgetTheme,
} from '../types';
import { createId, FONT_FAMILIES, TEXT_COLOR_SWATCHES } from '../data/presets';
import {
  clamp,
  getLayerScale,
  getMinLayerWidth,
  getScaleLimits,
  getTextGlowColor,
  hasTextBackground,
  keepsWidgetProportions,
  MAX_FONT_SIZE,
  MAX_LAYER_WIDTH,
  MAX_WIDGET_SCALE,
  MIN_FONT_SIZE,
  MIN_WIDGET_SCALE,
} from '../utils/layerGeometry';
import type { Alignment } from '../utils/layerAlignment';

interface InspectorProps {
  doc: ScreenContent;
  selectedLayer: Layer | null;
  selectedLayerIds: string[];
  onAlignLayers: (alignment: Alignment) => void;
  selectedWidth?: LayerWidth;
  onSaveFavorite: (layer: Layer) => Promise<boolean>;
  onSelectLayer: (id: string | null, extend?: boolean) => void;
  onUpdateBackground: (patch: Partial<BackgroundConfig>, recordHistory?: boolean) => void;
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

const TEXT_PRESETS: { id: TextStylePreset; label: string }[] = [
  { id: 'clean', label: 'Limpo' },
  { id: 'solid', label: 'Sólida' },
  { id: 'glass', label: 'Vidro' },
  { id: 'neon', label: 'Neon' },
];

export const Inspector: React.FC<InspectorProps> = ({
  doc,
  selectedLayer,
  selectedLayerIds,
  onAlignLayers,
  selectedWidth,
  onSaveFavorite,
  onSelectLayer,
  onUpdateBackground,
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
    return layer.name;
  };

  return (
    <aside className="w-56 lg:w-[296px] xl:w-[312px] h-full shrink-0 bg-[#111113] border-l border-[#1F1F23] flex flex-col select-none z-20 overflow-hidden">
      {/* Contextual Inspector Header */}
      <div className="px-4 py-3.5 border-b border-[#1F1F23] flex items-center justify-between shrink-0">
        <h2 className="text-xs font-semibold text-[#F4F4F5] tracking-tight">
          {isMultiSelection ? `${selectedLayerIds.length} camadas selecionadas` : !selectedLayer
            ? 'Propriedades do Fundo'
            : selectedLayer.type === 'text'
              ? 'Propriedades do Texto'
              : `Widget · ${selectedLayer.name}`}
        </h2>
        <span className="font-ui-mono text-[10px] text-[#71717A]">
          1080×1920
        </span>
      </div>

      {/* Scrollable Contextual Controls */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {isMultiSelection && alignmentAnchor && (
          <section className="space-y-2" aria-label="Alinhar camadas">
            <h3 className="text-xs font-semibold text-[#E4E4E7]">Alinhar camadas</h3>
            <div className="grid grid-cols-3 gap-1.5 lg:grid-cols-6">
              {ALIGNMENT_OPTIONS.map(({ alignment, label, icon: Icon }) => (
                <button
                  key={alignment}
                  type="button"
                  aria-label={label}
                  title={label}
                  onClick={() => onAlignLayers(alignment)}
                  disabled={!canAlign}
                  className="grid h-8 place-items-center rounded-md border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-zinc-200 disabled:opacity-40"
                >
                  <Icon size={16} aria-hidden="true" />
                </button>
              ))}
            </div>
            <p className="truncate text-xs text-zinc-400" title={getLayerDisplayName(alignmentAnchor)}>
              Referência · {getLayerDisplayName(alignmentAnchor)}
            </p>
          </section>
        )}
        {/* CASE 1: NO SELECTION -> BACKGROUND SETTINGS */}
        {!selectedLayer && !isMultiSelection && (
          <>
            {(doc.background.type === 'image' || doc.background.type === 'video') && (
              <div className="space-y-4 pb-4 border-b border-[#1F1F23]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-[#A1A1AA]">
                    Enquadramento da Mídia
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateBackground({ scale: 1, offsetX: 0, offsetY: 0 }, true)
                    }
                    className="flex items-center gap-1 text-[11px] text-[#8E8E93] hover:text-[#F4F4F5] transition-colors cursor-pointer"
                  >
                    <RotateCcw size={11} />
                    <span>Resetar</span>
                  </button>
                </div>

                {/* Zoom / Scale */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#8E8E93]">Zoom / Escala</span>
                    <span className="font-ui-mono text-[#E4E4E7]">
                      {Math.round(doc.background.scale * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={2.4}
                    step={0.02}
                    value={doc.background.scale}
                    onPointerDown={() => onRecordSnapshot(doc)}
                    onChange={(e) =>
                      onUpdateBackground({ scale: Number(e.target.value) }, false)
                    }
                    className="studio-slider"
                  />
                </div>

                {/* Horizontal Position */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#8E8E93]">Posição Horizontal</span>
                    <span className="font-ui-mono text-[#E4E4E7]">
                      {doc.background.offsetX > 0 ? `+${doc.background.offsetX}%` : `${doc.background.offsetX}%`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-40}
                    max={40}
                    step={1}
                    value={doc.background.offsetX}
                    onPointerDown={() => onRecordSnapshot(doc)}
                    onChange={(e) =>
                      onUpdateBackground({ offsetX: Number(e.target.value) }, false)
                    }
                    className="studio-slider"
                  />
                </div>

                {/* Vertical Position */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#8E8E93]">Posição Vertical</span>
                    <span className="font-ui-mono text-[#E4E4E7]">
                      {doc.background.offsetY > 0 ? `+${doc.background.offsetY}%` : `${doc.background.offsetY}%`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-40}
                    max={40}
                    step={1}
                    value={doc.background.offsetY}
                    onPointerDown={() => onRecordSnapshot(doc)}
                    onChange={(e) =>
                      onUpdateBackground({ offsetY: Number(e.target.value) }, false)
                    }
                    className="studio-slider"
                  />
                </div>
              </div>
            )}

            {/* Overlay / Scrim */}
            <div className="space-y-3.5">
              <div className="text-[11px] font-medium text-[#A1A1AA]">
                Escurecimento (Contraste de Leitura)
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#8E8E93]">Intensidade do filtro</span>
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
                <span className="text-[11px] text-[#8E8E93]">Tom do filtro</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { label: 'Preto', value: '#000000' },
                    { label: 'Grafite', value: '#18181B' },
                    { label: 'Branco', value: '#FFFFFF' },
                  ].map((opt) => {
                    const active = doc.background.overlayColor === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          onUpdateBackground({ overlayColor: opt.value }, true)
                        }
                        className={`rounded-md py-1.5 text-[11px] font-medium border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#27272A] border-[#71717A] text-white'
                            : 'bg-[#18181B] border-[#27272A] text-[#A1A1AA] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-[#1F1F23] space-y-1.5 text-[11px] text-[#71717A]">
              <div className="font-medium text-[#A1A1AA]">Atalhos rápidos</div>
              <div className="flex justify-between">
                <span>Duplicar camada</span>
                <span className="font-ui-mono text-[#A1A1AA]">Ctrl + D</span>
              </div>
              <div className="flex justify-between">
                <span>Mover fino / amplo</span>
                <span className="font-ui-mono text-[#A1A1AA]">Setas / Shift</span>
              </div>
              <div className="flex justify-between">
                <span>Desfazer / Refazer</span>
                <span className="font-ui-mono text-[#A1A1AA]">Ctrl + Z / Y</span>
              </div>
              <div className="flex justify-between">
                <span>Remover camada</span>
                <span className="font-ui-mono text-[#A1A1AA]">Delete</span>
              </div>
            </div>
          </>
        )}

        {selectedLayer && (
          <div key={selectedLayer.id} className="space-y-3 border-b border-[#27272A] pb-4">
            <WidthControl
              layer={selectedLayer}
              width={selectedWidth}
              onUpdate={(patch) => onUpdateLayer(selectedLayer.id, patch)}
            />
            <SaveFavoriteButton onSave={() => onSaveFavorite(selectedLayer)} />
          </div>
        )}

        {/* CASE 2: TEXT LAYER SELECTED */}
        {selectedLayer && selectedLayer.type === 'text' && (
          <TextInspectorControls
            doc={doc}
            layer={selectedLayer}
            onUpdate={(patch, record) =>
              onUpdateLayer(selectedLayer.id, patch, record)
            }
            onRecordSnapshot={onRecordSnapshot}
            onMoveOrder={(dir) => onMoveLayerOrder(selectedLayer.id, dir)}
            onDuplicate={() => onDuplicateLayer(selectedLayer.id)}
            onDelete={() => onDeleteLayer(selectedLayer.id)}
          />
        )}

        {/* CASE 3: WIDGET LAYER SELECTED */}
        {selectedLayer && selectedLayer.type === 'widget' && (
          <WidgetInspectorControls
            doc={doc}
            layer={selectedLayer}
            onUpdate={(patch, record) =>
              onUpdateLayer(selectedLayer.id, patch, record)
            }
            onRecordSnapshot={onRecordSnapshot}
            onMoveOrder={(dir) => onMoveLayerOrder(selectedLayer.id, dir)}
            onDuplicate={() => onDuplicateLayer(selectedLayer.id)}
            onDelete={() => onDeleteLayer(selectedLayer.id)}
          />
        )}
      </div>

      {/* Bottom Compact Layers List */}
      <div className="border-t border-[#1F1F23] bg-[#0D0D0F] flex flex-col max-h-[210px] shrink-0">
        <div className="px-4 py-2.5 border-b border-[#1A1A1E] flex items-center justify-between">
          <span className="text-[11px] font-semibold text-[#D4D4D8]">Camadas</span>
          <span className="font-ui-mono text-[11px] text-[#71717A]">
            {doc.layers.length}
          </span>
        </div>

        <div className="overflow-y-auto p-1.5 space-y-0.5">
          {layersTopFirst.length === 0 ? (
            <div className="py-5 text-center text-[11px] text-[#71717A]">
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
                  } ${!layer.visible ? 'opacity-45' : ''}`}
                >
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    title={layer.visible ? 'Shift + clique para selecionar várias camadas' : undefined}
                    onClick={(event) => {
                      if (!event.shiftKey || layer.visible) onSelectLayer(layer.id, event.shiftKey);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-zinc-300"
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
                      title={layer.visible ? 'Ocultar' : 'Mostrar'}
                      className="rounded p-1 text-[#71717A] hover:bg-[#2E2E34] hover:text-[#F4F4F5] transition-colors cursor-pointer"
                    >
                      {layer.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleLock(layer.id);
                      }}
                      title={layer.locked ? 'Desbloquear' : 'Bloquear'}
                      className={`rounded p-1 hover:bg-[#2E2E34] transition-colors cursor-pointer ${
                        layer.locked
                          ? 'text-[#F4F4F5]'
                          : 'text-[#71717A] hover:text-[#F4F4F5]'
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
                      title="Excluir camada"
                      className="rounded p-1 text-[#71717A] hover:bg-[#2E2E34] hover:text-[#F87171] transition-colors cursor-pointer"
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
  layer: TextLayer;
  onUpdate: (patch: Partial<TextLayer>, recordHistory?: boolean) => void;
  onRecordSnapshot: (snapshot: ScreenContent) => void;
  onMoveOrder: (dir: 'up' | 'down' | 'front' | 'back') => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

const TextInspectorControls: React.FC<TextInspectorControlsProps> = ({
  doc,
  layer,
  onUpdate,
  onRecordSnapshot,
  onMoveOrder,
  onDuplicate,
  onDelete,
}) => {
  const scale = getLayerScale(layer);
  const backgroundEnabled = hasTextBackground(layer);
  const effectiveFontSize = Math.round(layer.fontSize * scale);
  return (
    <div className="space-y-4">
      {/* Text Content */}
      <div className="space-y-1.5">
        <label className="text-[11px] font-medium text-[#8E8E93]">Conteúdo</label>
        <textarea
          rows={3}
          value={layer.text}
          onChange={(e) => onUpdate({ text: e.target.value }, true)}
          className="w-full rounded-lg bg-[#18181B] border border-[#27272A] px-2.5 py-2 text-xs text-[#F4F4F5] focus:border-[#52525B] focus:outline-none resize-none"
        />
      </div>

      {/* Style Preset */}
      <div className="space-y-1.5">
        <span className="text-[11px] font-medium text-[#8E8E93]">
          Estilo do destaque
        </span>
        <div className="grid grid-cols-4 gap-1">
          {TEXT_PRESETS.map((p) => {
            const active = layer.stylePreset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={active}
                onClick={() => onUpdate({ stylePreset: p.id }, true)}
                className={`rounded-md py-1.5 text-[11px] font-medium border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#F4F4F5] border-[#F4F4F5] text-[#09090B]'
                    : 'bg-[#18181B] border-[#27272A] text-[#A1A1AA] hover:text-white'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Font Family */}
      <div className="space-y-1.5">
        <label className="text-[11px] font-medium text-[#8E8E93]">Fonte</label>
        <select
          value={layer.fontFamily}
          onChange={(e) =>
            onUpdate({ fontFamily: e.target.value as FontFamilyName }, true)
          }
          className="w-full rounded-lg bg-[#18181B] border border-[#27272A] px-2.5 py-2 text-xs text-[#F4F4F5] focus:border-[#52525B] focus:outline-none cursor-pointer"
        >
          {FONT_FAMILIES.map((f) => (
            <option key={f.name} value={f.name}>
              {f.label} · {f.category}
            </option>
          ))}
        </select>
      </div>

      {/* Size & Alignment */}
      <div className="space-y-3">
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
        <div className="space-y-1">
          <span className="text-[11px] text-[#8E8E93]">Alinhamento</span>
            <div className="grid grid-cols-3 gap-1 bg-[#18181B] border border-[#27272A] rounded-lg p-0.5">
              {(
                [
                  { id: 'left' as TextAlignment, icon: AlignLeft, label: 'Alinhar à esquerda' },
                  { id: 'center' as TextAlignment, icon: AlignCenter, label: 'Centralizar texto' },
                  { id: 'right' as TextAlignment, icon: AlignRight, label: 'Alinhar à direita' },
                ] as const
              ).map((a) => {
                const Icon = a.icon;
                const active = layer.textAlign === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                      aria-label={a.label}
                      aria-pressed={active}
                    onClick={() => onUpdate({ textAlign: a.id }, true)}
                    className={`flex h-7 items-center justify-center rounded-md transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#2E2E34] text-white'
                        : 'text-[#8E8E93] hover:text-white'
                    }`}
                  >
                    <Icon size={13} />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] text-[#8E8E93]">Peso</span>
            <div className="grid grid-cols-3 gap-1 bg-[#18181B] border border-[#27272A] rounded-lg p-0.5">
              {([400, 600, 700] as const).map((w) => {
                const active = layer.fontWeight === w;
                return (
                  <button
                    key={w}
                    type="button"
                    onClick={() => onUpdate({ fontWeight: w }, true)}
                    className={`h-7 rounded-md text-[10px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#2E2E34] text-white'
                        : 'text-[#8E8E93] hover:text-white'
                    }`}
                  >
                    {w === 400 ? 'Reg' : w === 600 ? 'Semi' : 'Bold'}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        </div>

      <ColorControl label="Cor do texto" value={layer.color} onChange={(color) => onUpdate({ color })} />

      <div className="space-y-2">
        <label className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#D4D4D8]">
          Fundo
          <input
            type="checkbox"
            checked={backgroundEnabled}
            onChange={(event) => onUpdate({ backgroundEnabled: event.target.checked })}
            className="h-4 w-4 cursor-pointer accent-[#F4F4F5]"
          />
        </label>
        {backgroundEnabled && (
          <ColorControl
            label="Cor do fundo"
            value={layer.backgroundColor}
            onChange={(backgroundColor) => onUpdate({ backgroundColor, glowColor: getTextGlowColor(layer) })}
          />
        )}
      </div>

      {layer.stylePreset === 'neon' && (
        <ColorControl
          label="Cor do brilho"
          value={getTextGlowColor(layer)}
          onChange={(glowColor) => onUpdate({ glowColor })}
        />
      )}

      {/* Opacity & Rotation */}
      <div className="grid grid-cols-2 gap-3 pt-1">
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

      {/* Layer Order & Quick Actions */}
      <LayerActionStrip
        onMoveOrder={onMoveOrder}
        onDuplicate={onDuplicate}
        onDelete={onDelete}
      />
    </div>
  );
};

/* ---------- Sub-component: Widget Inspector Controls ---------- */

interface WidgetInspectorControlsProps {
  doc: ScreenContent;
  layer: WidgetLayer;
  onUpdate: (patch: Partial<WidgetLayer>, recordHistory?: boolean) => void;
  onRecordSnapshot: (snapshot: ScreenContent) => void;
  onMoveOrder: (dir: 'up' | 'down' | 'front' | 'back') => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

const WidgetInspectorControls: React.FC<WidgetInspectorControlsProps> = ({
  doc,
  layer,
  onUpdate,
  onRecordSnapshot,
  onMoveOrder,
  onDuplicate,
  onDelete,
}) => {
  return (
    <div className="space-y-4">
      {/* Clock Specific Fields */}
      {layer.widgetType === 'clock' && layer.clock && (
        <>
          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-[#8E8E93]">
              Visual do relógio
            </span>
            <div className="grid grid-cols-3 gap-1">
              {CLOCK_VISUALS.map((v) => {
                const active = layer.clock!.visual === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() =>
                      onUpdate({ clock: { ...layer.clock!, visual: v.id } }, true)
                    }
                    className={`rounded-md py-1.5 text-[11px] font-medium border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#F4F4F5] border-[#F4F4F5] text-[#09090B]'
                        : 'bg-[#18181B] border-[#27272A] text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    {v.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-[#8E8E93]">Horário</span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onUpdate({ clock: { ...layer.clock!, mode: 'auto' } }, true)
                }
                className={`rounded-md py-1.5 text-[11px] font-medium border transition-colors cursor-pointer ${
                  layer.clock.mode === 'auto'
                    ? 'bg-[#27272A] border-[#71717A] text-white'
                    : 'bg-[#18181B] border-[#27272A] text-[#8E8E93] hover:text-white'
                }`}
              >
                Hora atual
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdate({ clock: { ...layer.clock!, mode: 'manual' } }, true)
                }
                className={`rounded-md py-1.5 text-[11px] font-medium border transition-colors cursor-pointer ${
                  layer.clock.mode === 'manual'
                    ? 'bg-[#27272A] border-[#71717A] text-white'
                    : 'bg-[#18181B] border-[#27272A] text-[#8E8E93] hover:text-white'
                }`}
              >
                Manual
              </button>
            </div>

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
        </>
      )}

      {/* Check Widget Specific Fields */}
      {layer.widgetType === 'check' && layer.check && (
        <div className="space-y-1.5">
          <label className="text-[11px] font-medium text-[#8E8E93]">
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
        <>
          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-[#8E8E93]">Tipo de selo</span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onUpdate(
                    { mention: { ...layer.mention!, kind: 'mention' } },
                    true
                  )
                }
                className={`rounded-md py-1.5 text-[11px] font-medium border transition-colors cursor-pointer ${
                  layer.mention.kind === 'mention'
                    ? 'bg-[#27272A] border-[#71717A] text-white'
                    : 'bg-[#18181B] border-[#27272A] text-[#8E8E93] hover:text-white'
                }`}
              >
                Menção (@)
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdate(
                    { mention: { ...layer.mention!, kind: 'location' } },
                    true
                  )
                }
                className={`rounded-md py-1.5 text-[11px] font-medium border transition-colors cursor-pointer ${
                  layer.mention.kind === 'location'
                    ? 'bg-[#27272A] border-[#71717A] text-white'
                    : 'bg-[#18181B] border-[#27272A] text-[#8E8E93] hover:text-white'
                }`}
              >
                Localização
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-[#8E8E93]">Texto</label>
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
        </>
      )}

      {/* Task List Widget Specific Fields */}
      {layer.widgetType === 'taskList' && layer.taskList && (
        <>
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-[#8E8E93]">
              Titulo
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
            <span className="text-[11px] font-medium text-[#8E8E93]">
              Tarefas ({layer.taskList.items.length})
            </span>
            <div className="space-y-1 max-h-[200px] overflow-y-auto pr-1">
              {layer.taskList.items.map((item, index) => (
                <div key={item.id} className="flex items-center gap-1">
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
                  <button
                    type="button"
                    onClick={() => {
                      const newItems = layer.taskList!.items.filter((_, i) => i !== index);
                      onUpdate({ taskList: { ...layer.taskList!, items: newItems } }, true);
                    }}
                    className="p-1 rounded text-[#71717A] hover:text-[#FCA5A5] hover:bg-[#27272A] transition-colors cursor-pointer bg-transparent border-none"
                  >
                    <Trash2 size={12} />
                  </button>
                  <div className="flex flex-col">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => {
                        const newItems = [...layer.taskList!.items];
                        [newItems[index - 1], newItems[index]] = [newItems[index], newItems[index - 1]];
                        onUpdate({ taskList: { ...layer.taskList!, items: newItems } }, true);
                      }}
                      className="p-0.5 rounded text-[#71717A] hover:text-white disabled:opacity-30 cursor-pointer bg-transparent border-none"
                    >
                      <ArrowUpToLine size={10} />
                    </button>
                    <button
                      type="button"
                      disabled={index === layer.taskList!.items.length - 1}
                      onClick={() => {
                        const newItems = [...layer.taskList!.items];
                        [newItems[index], newItems[index + 1]] = [newItems[index + 1], newItems[index]];
                        onUpdate({ taskList: { ...layer.taskList!, items: newItems } }, true);
                      }}
                      className="p-0.5 rounded text-[#71717A] hover:text-white disabled:opacity-30 cursor-pointer bg-transparent border-none"
                    >
                      <ArrowDownToLine size={10} />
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
              className="w-full rounded-lg border border-dashed border-[#27272A] py-2 text-[11px] font-medium text-[#71717A] hover:text-[#F4F4F5] hover:border-[#52525B] transition-colors cursor-pointer bg-transparent"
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
            <span className="text-[11px] font-medium text-[#8E8E93]">Fundo</span>
            <div className="grid grid-cols-3 gap-1">
              {[
                { id: 'none' as const, label: 'Sem fundo' },
                { id: 'card' as const, label: 'Cartao' },
                { id: 'custom' as const, label: 'Personalizar' },
              ].map((opt) => {
                const active = layer.taskList!.backgroundMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdate({ taskList: { ...layer.taskList!, backgroundMode: opt.id } }, true)
                    }
                    className={`rounded-md py-1.5 text-[11px] font-medium border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#27272A] border-[#71717A] text-white'
                        : 'bg-[#18181B] border-[#27272A] text-[#8E8E93] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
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
                <span className="text-[10px] text-[#71717A] font-ui-mono">
                  {layer.taskList.customBackgroundColor}
                </span>
              </div>
            )}
          </div>
        </>
      )}

      {/* Widget Theme */}
      <div className="space-y-1.5">
        <span className="text-[11px] font-medium text-[#8E8E93]">Tema visual</span>
        <div className="grid grid-cols-4 gap-1">
          {THEME_OPTIONS.map((t) => {
            const active = layer.theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onUpdate({ theme: t.id }, true)}
                className={`rounded-md py-1.5 text-[11px] font-medium border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#F4F4F5] border-[#F4F4F5] text-[#09090B]'
                    : 'bg-[#18181B] border-[#27272A] text-[#A1A1AA] hover:text-white'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scale, Opacity, Rotation */}
      <div className="space-y-3 pt-1">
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

      {/* Layer Order & Quick Actions */}
      <LayerActionStrip
        onMoveOrder={onMoveOrder}
        onDuplicate={onDuplicate}
        onDelete={onDelete}
      />
    </div>
  );
};

function WidthControl({ layer, width, onUpdate }: {
  layer: Layer;
  width?: LayerWidth;
  onUpdate: (patch: Partial<Layer>) => void;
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
  const minWidth = proportional && naturalWidth ? naturalWidth * scaleLimits.min : minimum * scale;
  const maxWidth = proportional && naturalWidth ? naturalWidth * scaleLimits.max : MAX_LAYER_WIDTH * scale;

  const commit = (input: HTMLInputElement) => {
    if (draft !== null) {
      const value = input.valueAsNumber;
      if (Number.isFinite(value) && value !== displayed) {
        if (!proportional) {
          onUpdate({ manualWidth: clamp(value / scale, minimum, MAX_LAYER_WIDTH) });
        } else if (naturalWidth) {
          onUpdate({ scale: clamp(value / naturalWidth, scaleLimits.min, scaleLimits.max) });
        }
      }
    }
    setDraft(null);
  };

  return (
    <div className="flex items-end gap-2">
      <label className="min-w-0 flex-1 space-y-1.5 text-[11px] font-medium text-[#A1A1AA]">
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
          className="h-8 w-full rounded-lg border border-[#3F3F46] bg-[#18181B] px-2.5 font-ui-mono text-xs text-[#F4F4F5] outline-none focus:border-[#A1A1AA] disabled:opacity-55"
        />
      </label>
      {!proportional && (
        <button
          type="button"
          aria-pressed={automatic}
          disabled={layer.locked}
          onClick={() => {
            if (!automatic) onUpdate({ manualWidth: undefined });
          }}
          className={`h-8 rounded-lg border px-2.5 text-[11px] font-medium disabled:opacity-55 ${automatic
            ? 'border-[#52525B] bg-[#27272A] text-[#F4F4F5]'
            : 'border-[#3F3F46] bg-[#18181B] text-[#A1A1AA] hover:text-white'}`}
        >
          Automática
        </button>
      )}
    </div>
  );
}

function SaveFavoriteButton({ onSave }: { onSave: () => Promise<boolean> }) {
  const [result, setResult] = useState<'saving' | 'saved' | 'error' | null>(null);
  return (
    <div className="space-y-1">
      <button
        type="button"
        disabled={result === 'saving'}
        onClick={async () => {
          setResult('saving');
          setResult(await onSave() ? 'saved' : 'error');
        }}
        className="flex items-center gap-1.5 rounded-md px-1 py-1 text-[11px] font-medium text-[#D4D4D8] hover:bg-[#27272A] hover:text-white"
      >
        <Star size={13} /> Salvar nos favoritos
      </button>
      <div role="status" className="text-[11px]">
        {result === 'saved' && <span className="text-[#D4D4D8]">Elemento salvo.</span>}
        {result === 'error' && <span className="text-[#FCA5A5]">O navegador não conseguiu salvar o elemento.</span>}
      </div>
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
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="text-[11px] font-medium text-[#A1A1AA]">{label}</label>
        <input
          id={id}
          type="color"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-6 w-7 cursor-pointer rounded border border-[#52525B] bg-transparent"
        />
      </div>
      <div className="grid grid-cols-8 gap-1.5">
        {TEXT_COLOR_SWATCHES.map((color) => {
          const selected = value.toLowerCase() === color.toLowerCase();
          return (
            <button
              key={color}
              type="button"
              aria-label={`${label} ${color}`}
              aria-pressed={selected}
              onClick={() => onChange(color)}
              className={`h-6 cursor-pointer rounded border ${selected ? 'border-white ring-1 ring-white' : 'border-[#323238]'}`}
              style={{ backgroundColor: color }}
            />
          );
        })}
      </div>
    </div>
  );
}

/* ---------- Shared Layer Order / Duplicate / Delete Strip ---------- */

const LayerActionStrip: React.FC<{
  onMoveOrder: (dir: 'up' | 'down' | 'front' | 'back') => void;
  onDuplicate: () => void;
  onDelete: () => void;
}> = ({ onMoveOrder, onDuplicate, onDelete }) => (
  <div className="pt-3 border-t border-[#1F1F23] space-y-2">
    <span className="text-[11px] font-medium text-[#8E8E93]">
      Ordem e ações da camada
    </span>
    <div className="grid grid-cols-2 gap-1.5">
      <button
        type="button"
        onClick={() => onMoveOrder('front')}
        className="flex items-center justify-center gap-1.5 rounded-md bg-[#18181B] border border-[#27272A] py-1.5 text-[11px] font-medium text-[#D4D4D8] hover:bg-[#222226] hover:text-white transition-colors cursor-pointer"
      >
        <ArrowUpToLine size={12} />
        <span>Trazer p/ frente</span>
      </button>
      <button
        type="button"
        onClick={() => onMoveOrder('back')}
        className="flex items-center justify-center gap-1.5 rounded-md bg-[#18181B] border border-[#27272A] py-1.5 text-[11px] font-medium text-[#D4D4D8] hover:bg-[#222226] hover:text-white transition-colors cursor-pointer"
      >
        <ArrowDownToLine size={12} />
        <span>Enviar p/ trás</span>
      </button>
      <button
        type="button"
        onClick={onDuplicate}
        className="flex items-center justify-center gap-1.5 rounded-md bg-[#18181B] border border-[#27272A] py-1.5 text-[11px] font-medium text-[#D4D4D8] hover:bg-[#222226] hover:text-white transition-colors cursor-pointer"
      >
        <Copy size={12} />
        <span>Duplicar</span>
      </button>
      <button
        type="button"
        onClick={onDelete}
        className="flex items-center justify-center gap-1.5 rounded-md bg-[#18181B] border border-[#27272A] py-1.5 text-[11px] font-medium text-[#FCA5A5] hover:bg-[#26171A] hover:border-[#4C1D24] transition-colors cursor-pointer"
      >
        <Trash2 size={12} />
        <span>Excluir</span>
      </button>
    </div>
  </div>
);
