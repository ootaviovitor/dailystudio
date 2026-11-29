import React from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDownToLine,
  ArrowUpToLine,
  AtSign,
  BarChart2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  Lock,
  MapPin,
  MessageCircleQuestion,
  RotateCcw,
  Trash2,
  Type,
  Unlock,
} from 'lucide-react';
import {
  BackgroundConfig,
  ClockVisual,
  DesignDocument,
  FontFamilyName,
  Layer,
  TextAlignment,
  TextLayer,
  TextStylePreset,
  WidgetLayer,
  WidgetTheme,
} from '../types';
import { FONT_FAMILIES, TEXT_COLOR_SWATCHES } from '../data/presets';

interface InspectorProps {
  doc: DesignDocument;
  selectedLayer: Layer | null;
  onSelectLayer: (id: string | null) => void;
  onUpdateBackground: (patch: Partial<BackgroundConfig>, recordHistory?: boolean) => void;
  onUpdateLayer: (id: string, patch: Partial<Layer>, recordHistory?: boolean) => void;
  onRecordSnapshot: (snapshot: DesignDocument) => void;
  onMoveLayerOrder: (id: string, dir: 'up' | 'down' | 'front' | 'back') => void;
  onDuplicateLayer: (id: string) => void;
  onDeleteLayer: (id: string) => void;
  onToggleVisibility: (id: string) => void;
  onToggleLock: (id: string) => void;
}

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

  const renderLayerIcon = (layer: Layer) => {
    if (layer.type === 'text') return <Type size={13} className="shrink-0 text-[#A1A1AA]" />;
    switch (layer.widgetType) {
      case 'clock':
        return <Clock size={13} className="shrink-0 text-[#A1A1AA]" />;
      case 'question':
        return <MessageCircleQuestion size={13} className="shrink-0 text-[#A1A1AA]" />;
      case 'poll':
        return <BarChart2 size={13} className="shrink-0 text-[#A1A1AA]" />;
      case 'mention':
        return layer.mention?.kind === 'location' ? (
          <MapPin size={13} className="shrink-0 text-[#A1A1AA]" />
        ) : (
          <AtSign size={13} className="shrink-0 text-[#A1A1AA]" />
        );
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
    return layer.name;
  };

  return (
    <aside className="w-[296px] xl:w-[312px] h-full shrink-0 bg-[#111113] border-l border-[#1F1F23] flex flex-col select-none z-20 overflow-hidden">
      {/* Contextual Inspector Header */}
      <div className="px-4 py-3.5 border-b border-[#1F1F23] flex items-center justify-between shrink-0">
        <h2 className="text-xs font-semibold text-[#F4F4F5] tracking-tight">
          {!selectedLayer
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
        {/* CASE 1: NO SELECTION -> BACKGROUND SETTINGS */}
        {!selectedLayer && (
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
              const isSelected = selectedLayer?.id === layer.id;
              return (
                <div
                  key={layer.id}
                  onClick={() => onSelectLayer(layer.id)}
                  className={`group flex items-center gap-2 rounded-md px-2 py-1.5 text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#222226] text-[#FFFFFF]'
                      : 'text-[#A1A1AA] hover:bg-[#18181B] hover:text-[#E4E4E7]'
                  } ${!layer.visible ? 'opacity-45' : ''}`}
                >
                  {renderLayerIcon(layer)}
                  <span className="flex-1 truncate text-[11px] font-medium">
                    {getLayerDisplayName(layer)}
                  </span>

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
  doc: DesignDocument;
  layer: TextLayer;
  onUpdate: (patch: Partial<TextLayer>, recordHistory?: boolean) => void;
  onRecordSnapshot: (snapshot: DesignDocument) => void;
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
            <span className="font-ui-mono text-[#E4E4E7]">{layer.fontSize}px</span>
          </div>
          <input
            type="range"
            min={24}
            max={160}
            step={1}
            value={layer.fontSize}
            onPointerDown={() => onRecordSnapshot(doc)}
            onChange={(e) =>
              onUpdate({ fontSize: Number(e.target.value) }, false)
            }
            className="studio-slider"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#8E8E93]">Largura da caixa</span>
            <span className="font-ui-mono text-[#E4E4E7]">{layer.width}px</span>
          </div>
          <input
            type="range"
            min={240}
            max={1000}
            step={10}
            value={layer.width}
            onPointerDown={() => onRecordSnapshot(doc)}
            onChange={(e) => onUpdate({ width: Number(e.target.value) }, false)}
            className="studio-slider"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <span className="text-[11px] text-[#8E8E93]">Alinhamento</span>
            <div className="grid grid-cols-3 gap-1 bg-[#18181B] border border-[#27272A] rounded-lg p-0.5">
              {(
                [
                  { id: 'left' as TextAlignment, icon: AlignLeft },
                  { id: 'center' as TextAlignment, icon: AlignCenter },
                  { id: 'right' as TextAlignment, icon: AlignRight },
                ] as const
              ).map((a) => {
                const Icon = a.icon;
                const active = layer.textAlign === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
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

      {/* Text Color */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-[#8E8E93]">Cor do texto</span>
          <input
            type="color"
            value={layer.color}
            onChange={(e) => onUpdate({ color: e.target.value }, true)}
            className="h-5 w-5 rounded border border-[#3F3F46] bg-transparent cursor-pointer"
          />
        </div>
        <div className="grid grid-cols-8 gap-1.5">
          {TEXT_COLOR_SWATCHES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => onUpdate({ color: c }, true)}
              className={`h-6 rounded border cursor-pointer ${
                layer.color.toLowerCase() === c.toLowerCase()
                  ? 'border-white ring-1 ring-white'
                  : 'border-[#323238]'
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </div>

      {/* Background / Accent Color */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-[#8E8E93]">
            {layer.stylePreset === 'neon' ? 'Cor do brilho' : 'Cor do fundo da caixa'}
          </span>
          <input
            type="color"
            value={layer.backgroundColor}
            onChange={(e) => onUpdate({ backgroundColor: e.target.value }, true)}
            className="h-5 w-5 rounded border border-[#3F3F46] bg-transparent cursor-pointer"
          />
        </div>
        <div className="grid grid-cols-8 gap-1.5">
          {TEXT_COLOR_SWATCHES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => onUpdate({ backgroundColor: c }, true)}
              className={`h-6 rounded border cursor-pointer ${
                layer.backgroundColor.toLowerCase() === c.toLowerCase()
                  ? 'border-white ring-1 ring-white'
                  : 'border-[#323238]'
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </div>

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
  doc: DesignDocument;
  layer: WidgetLayer;
  onUpdate: (patch: Partial<WidgetLayer>, recordHistory?: boolean) => void;
  onRecordSnapshot: (snapshot: DesignDocument) => void;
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

      {/* Question Specific Fields */}
      {layer.widgetType === 'question' && layer.question && (
        <>
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-[#8E8E93]">
              Título da caixinha
            </label>
            <textarea
              rows={2}
              value={layer.question.prompt}
              onChange={(e) =>
                onUpdate(
                  { question: { ...layer.question!, prompt: e.target.value } },
                  true
                )
              }
              className="w-full rounded-lg bg-[#18181B] border border-[#27272A] px-2.5 py-2 text-xs text-[#F4F4F5] focus:border-[#52525B] focus:outline-none resize-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-[#8E8E93]">
              Texto do campo de resposta
            </label>
            <input
              type="text"
              value={layer.question.placeholder}
              onChange={(e) =>
                onUpdate(
                  {
                    question: {
                      ...layer.question!,
                      placeholder: e.target.value,
                    },
                  },
                  true
                )
              }
              className="w-full rounded-lg bg-[#18181B] border border-[#27272A] px-2.5 py-1.5 text-xs text-[#F4F4F5] focus:border-[#52525B] focus:outline-none"
            />
          </div>
        </>
      )}

      {/* Poll Specific Fields */}
      {layer.widgetType === 'poll' && layer.poll && (
        <>
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-[#8E8E93]">
              Pergunta da enquete
            </label>
            <input
              type="text"
              value={layer.poll.question}
              onChange={(e) =>
                onUpdate({ poll: { ...layer.poll!, question: e.target.value } }, true)
              }
              className="w-full rounded-lg bg-[#18181B] border border-[#27272A] px-2.5 py-1.5 text-xs text-[#F4F4F5] focus:border-[#52525B] focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-[#8E8E93]">Opção A</label>
            <input
              type="text"
              value={layer.poll.optionA}
              onChange={(e) =>
                onUpdate({ poll: { ...layer.poll!, optionA: e.target.value } }, true)
              }
              className="w-full rounded-lg bg-[#18181B] border border-[#27272A] px-2.5 py-1.5 text-xs text-[#F4F4F5] focus:border-[#52525B] focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-[#8E8E93]">Opção B</label>
            <input
              type="text"
              value={layer.poll.optionB}
              onChange={(e) =>
                onUpdate({ poll: { ...layer.poll!, optionB: e.target.value } }, true)
              }
              className="w-full rounded-lg bg-[#18181B] border border-[#27272A] px-2.5 py-1.5 text-xs text-[#F4F4F5] focus:border-[#52525B] focus:outline-none"
            />
          </div>
        </>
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
            min={0.5}
            max={2}
            step={0.02}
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
