import React, { useRef, useState } from 'react';
import {
  AtSign,
  BarChart2,
  BookmarkPlus,
  CheckCircle2,
  Clock,
  Film,
  Image as ImageIcon,
  LayoutGrid,
  LayoutTemplate,
  ListChecks,
  Plus,
  QrCode,
  Star,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import {
  BackgroundConfig,
  DesignDocument,
  FavoriteLayer,
  SavedTemplate,
  SidebarTab,
  TextStylePreset,
  WidgetType,
} from '../types';
import {
  BUILT_IN_TEMPLATES,
  FOCUS_SCENE_PHOTOS,
  GRADIENT_PRESETS,
  SOLID_COLORS,
  TEXT_STYLE_PRESETS,
} from '../data/presets';

interface SidebarProps {
  activeTab: SidebarTab;
  onChangeTab: (tab: SidebarTab) => void;
  background: BackgroundConfig;
  onUpdateBackground: (patch: Partial<BackgroundConfig>, recordHistory?: boolean) => void;
  onSelectMedia: (file: File, type: 'image' | 'video') => Promise<boolean>;
  onOpenPhoneUpload: () => void;
  onAddText: (preset: TextStylePreset) => void;
  onAddWidget: (widgetType: WidgetType) => void;
  onApplyTemplate: (doc: DesignDocument) => void;
  customTemplates: SavedTemplate[];
  onSaveTemplate: (name: string) => Promise<boolean>;
  onDeleteTemplate: (id: string) => void;
  favorites: FavoriteLayer[];
  onInsertFavorite: (favorite: FavoriteLayer) => void;
  onRemoveFavorite: (id: string) => Promise<boolean>;
}

const RAIL_TABS: { id: SidebarTab; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { id: 'media', label: 'Mídia', icon: ImageIcon },
  { id: 'text', label: 'Texto', icon: Type },
  { id: 'widgets', label: 'Widgets', icon: LayoutGrid },
  { id: 'templates', label: 'Templates', icon: LayoutTemplate },
  { id: 'favorites', label: 'Favoritos', icon: Star },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onChangeTab,
  background,
  onUpdateBackground,
  onSelectMedia,
  onOpenPhoneUpload,
  onAddText,
  onAddWidget,
  onApplyTemplate,
  customTemplates,
  onSaveTemplate,
  onDeleteTemplate,
  favorites,
  onInsertFavorite,
  onRemoveFavorite,
}) => {
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const [templateName, setTemplateName] = useState('');
  const [savedFeedback, setSavedFeedback] = useState(false);

  const handleSaveTemplateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!await onSaveTemplate(templateName)) return;
    setTemplateName('');
    setSavedFeedback(true);
    window.setTimeout(() => setSavedFeedback(false), 1800);
  };

  return (
    <aside className="flex h-full shrink-0 select-none z-20">
      {/* Narrow Vertical Icon Rail */}
      <nav
        aria-label="Ferramentas do estúdio"
        className="w-[60px] lg:w-[68px] bg-[#0D0D0F] border-r border-[#1F1F23] flex flex-col items-center py-3 gap-1.5"
      >
        {RAIL_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => onChangeTab(tab.id)}
              className={`w-[54px] py-2.5 rounded-lg flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#222226] text-[#FFFFFF]'
                  : 'text-[#8E8E93] hover:text-[#E4E4E7] hover:bg-[#161619]'
              }`}
            >
              <Icon size={17} />
              <span className="text-[10px] font-medium leading-none">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Expandable Tool Drawer */}
      <div className="w-48 lg:w-[276px] xl:w-[292px] bg-[#111113] border-r border-[#1F1F23] flex flex-col h-full overflow-hidden">
        <div className="px-4 py-3.5 border-b border-[#1F1F23] shrink-0">
          <h2 className="text-xs font-semibold text-[#F4F4F5] tracking-tight">
            {activeTab === 'media' && 'Mídia e Fundo'}
            {activeTab === 'text' && 'Tipografia e Presets'}
            {activeTab === 'widgets' && 'Widgets Interativos'}
            {activeTab === 'templates' && 'Templates Prontos'}
            {activeTab === 'favorites' && 'Favoritos'}
          </h2>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          {/* TAB 1: MEDIA / BACKGROUND */}
          {activeTab === 'media' && (
            <>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void onSelectMedia(file, 'image');
                  e.target.value = '';
                }}
              />
              <input
                ref={videoInputRef}
                type="file"
                accept="video/mp4,video/webm,video/quicktime,.mov"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void onSelectMedia(file, 'video');
                  e.target.value = '';
                }}
              />

              {/* Upload Controls */}
              <div className="space-y-2.5">
                <div className="text-[11px] font-medium text-[#8E8E93]">
                  Selecionar arquivo do computador
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    className="flex flex-col items-center justify-center gap-1.5 rounded-lg bg-[#18181B] border border-[#27272A] py-3.5 px-2 text-xs font-medium text-[#E4E4E7] hover:bg-[#222226] hover:border-[#3F3F46] transition-colors cursor-pointer"
                  >
                    <Upload size={15} className="text-[#A1A1AA]" />
                    <span>Imagem</span>
                    <span className="text-[10px] text-[#71717A]">JPG · PNG · WEBP</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => videoInputRef.current?.click()}
                    className="flex flex-col items-center justify-center gap-1.5 rounded-lg bg-[#18181B] border border-[#27272A] py-3.5 px-2 text-xs font-medium text-[#E4E4E7] hover:bg-[#222226] hover:border-[#3F3F46] transition-colors cursor-pointer"
                  >
                    <Film size={15} className="text-[#A1A1AA]" />
                    <span>Vídeo</span>
                    <span className="text-[10px] text-[#71717A]">MP4 · WEBM · MOV</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onOpenPhoneUpload}
                  className="flex w-full items-center gap-3 rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-2.5 text-left transition-colors hover:border-[#3F3F46] hover:bg-[#222226] cursor-pointer"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#27272A] bg-[#111113] text-[#D4D4D8]">
                    <QrCode size={15} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-medium text-[#E4E4E7]">Enviar do celular</span>
                    <span className="block text-[10px] text-[#71717A]">Leia o QR Code com a câmera</span>
                  </span>
                </button>

                {(background.type === 'image' || background.type === 'video') &&
                  background.mediaUrl && (
                    <div className="flex items-center justify-between gap-2 rounded-lg bg-[#18181B] border border-[#27272A] px-3 py-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        {background.type === 'video' ? (
                          <Film size={13} className="shrink-0 text-[#A1A1AA]" />
                        ) : (
                          <ImageIcon size={13} className="shrink-0 text-[#A1A1AA]" />
                        )}
                        <span className="truncate text-[#E4E4E7]">
                          {background.mediaName || 'Mídia ativa'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateBackground({
                            type: 'gradient',
                            mediaUrl: null,
                            mediaName: null,
                            scale: 1,
                            offsetX: 0,
                            offsetY: 0,
                          })
                        }
                        title="Remover mídia de fundo"
                        className="shrink-0 rounded p-1 text-[#8E8E93] hover:bg-[#27272A] hover:text-[#F4F4F5] transition-colors cursor-pointer"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  )}
              </div>

              {/* Focus Scene Presets (User's Neutral Home Office Photos) */}
              <div className="space-y-2.5">
                <div className="text-[11px] font-medium text-[#8E8E93]">
                  Cenas de Foco e Home Office
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {FOCUS_SCENE_PHOTOS.map((photo) => {
                    const isSelected =
                      background.type === 'image' && background.mediaUrl === photo.url;
                    return (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() =>
                          onUpdateBackground({
                            type: 'image',
                            mediaUrl: photo.url,
                            mediaName: photo.name,
                            scale: 1,
                            offsetX: 0,
                            offsetY: 0,
                            overlayOpacity: 0.35,
                          })
                        }
                        title={photo.name}
                        className={`group relative aspect-[9/14] overflow-hidden rounded-lg border transition-all cursor-pointer ${
                          isSelected
                            ? 'border-[#F4F4F5] ring-1 ring-[#F4F4F5]'
                            : 'border-[#27272A] hover:border-[#52525B]'
                        }`}
                      >
                        <img
                          src={photo.url}
                          alt={photo.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                        />
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent p-1.5">
                          <span className="block truncate text-[10px] font-medium text-[#F4F4F5]">
                            {photo.name.split(' ')[0]}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Solid Colors */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-[#8E8E93]">
                    Cores sólidas
                  </span>
                  <label className="flex items-center gap-1.5 text-[11px] text-[#A1A1AA] hover:text-[#F4F4F5] cursor-pointer">
                    <span>Personalizar</span>
                    <input
                      type="color"
                      value={background.color}
                      onChange={(e) =>
                        onUpdateBackground({
                          type: 'solid',
                          color: e.target.value,
                        })
                      }
                      className="h-4 w-4 rounded border border-[#3F3F46] bg-transparent cursor-pointer"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {SOLID_COLORS.map((c) => {
                    const isSelected =
                      background.type === 'solid' &&
                      background.color.toLowerCase() === c.value.toLowerCase();
                    return (
                      <button
                        key={c.value}
                        type="button"
                        title={c.name}
                        onClick={() =>
                          onUpdateBackground({
                            type: 'solid',
                            color: c.value,
                          })
                        }
                        className={`h-9 rounded-md border transition-transform hover:scale-105 cursor-pointer ${
                          isSelected
                            ? 'border-[#FFFFFF] ring-2 ring-[#FFFFFF]/40'
                            : 'border-[#2E2E34]'
                        }`}
                        style={{ backgroundColor: c.value }}
                      />
                    );
                  })}
                </div>
              </div>

              {/* 8 Modern Gradients */}
              <div className="space-y-2.5">
                <div className="text-[11px] font-medium text-[#8E8E93]">
                  Gradientes modernos
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {GRADIENT_PRESETS.map((grad) => {
                    const isSelected =
                      background.type === 'gradient' && background.gradient === grad.value;
                    return (
                      <button
                        key={grad.id}
                        type="button"
                        onClick={() =>
                          onUpdateBackground({
                            type: 'gradient',
                            gradient: grad.value,
                          })
                        }
                        className={`group relative h-14 rounded-lg border overflow-hidden text-left transition-all cursor-pointer ${
                          isSelected
                            ? 'border-[#F4F4F5] ring-1 ring-[#F4F4F5]'
                            : 'border-[#27272A] hover:border-[#52525B]'
                        }`}
                        style={{ background: grad.value }}
                      >
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2 py-1">
                          <span className="text-[10px] font-medium text-[#F4F4F5]">
                            {grad.name}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* TAB 2: TEXT & PRESETS */}
          {activeTab === 'text' && (
            <>
              <button
                type="button"
                onClick={() => onAddText('clean')}
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#F4F4F5] py-2.5 px-4 text-xs font-semibold text-[#09090B] hover:bg-white transition-colors cursor-pointer"
              >
                <Plus size={15} strokeWidth={2.4} />
                <span>Adicionar texto</span>
              </button>

              <div className="space-y-2.5">
                <div className="text-[11px] font-medium text-[#8E8E93]">
                  Estilos rápidos (clique para inserir)
                </div>

                <div className="space-y-2.5">
                  {TEXT_STYLE_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onAddText(preset.id)}
                      className="w-full rounded-xl bg-[#18181B] border border-[#27272A] p-3.5 text-left hover:border-[#52525B] hover:bg-[#1E1E22] transition-all cursor-pointer group"
                    >
                      <div className="flex h-16 items-center justify-center rounded-lg bg-[#0D0D0F] border border-[#222226] px-3 overflow-hidden">
                        {preset.id === 'clean' && (
                          <span
                            className="text-base font-bold text-white"
                            style={{
                              fontFamily: '"Montserrat", sans-serif',
                              textShadow: '0 3px 10px rgba(0,0,0,0.8)',
                            }}
                          >
                            Limpo com sombra
                          </span>
                        )}
                        {preset.id === 'solid' && (
                          <span
                            className="rounded-lg bg-[#F4F4F5] px-3 py-1 text-xs font-bold text-[#09090B]"
                            style={{ fontFamily: '"Inter", sans-serif' }}
                          >
                            CAIXA SÓLIDA
                          </span>
                        )}
                        {preset.id === 'glass' && (
                          <span
                            className="rounded-lg bg-white/10 border border-white/20 px-3 py-1.5 text-xs font-medium text-[#F4F4F5] backdrop-blur-md"
                            style={{ fontFamily: '"Inter", sans-serif' }}
                          >
                            Vidro fosco translúcido
                          </span>
                        )}
                        {preset.id === 'neon' && (
                          <span
                            className="text-xl tracking-wider text-white"
                            style={{
                              fontFamily: '"Bebas Neue", sans-serif',
                              textShadow:
                                '0 0 8px rgba(255,255,255,0.85), 0 0 18px rgba(212,212,216,0.55)',
                            }}
                          >
                            DESTAQUE NEON
                          </span>
                        )}
                      </div>
                      <div className="mt-2.5 flex items-center justify-between">
                        <span className="text-xs font-medium text-[#F4F4F5]">
                          {preset.name}
                        </span>
                        <span className="text-[11px] text-[#71717A] group-hover:text-[#D4D4D8] transition-colors">
                          Inserir
                        </span>
                      </div>
                      <p className="text-[11px] text-[#8E8E93] mt-0.5">
                        {preset.description}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* TAB 3: WIDGETS */}
          {activeTab === 'widgets' && (
            <div className="space-y-3">
              <div className="text-[11px] font-medium text-[#8E8E93]">
                Componentes nativos editáveis
              </div>

              {(
                [
                  {
                    type: 'clock' as WidgetType,
                    title: 'Relógio',
                    desc: 'Hora atual automática ou manual em 3 estilos (Minimalista, Vidro e Retrô).',
                    icon: Clock,
                    preview: (
                      <div className="flex items-center gap-1.5 font-ui-mono text-sm font-bold text-[#F4F4F5]">
                        <span className="rounded bg-[#222226] px-2 py-1 border border-[#323238]">
                          06
                        </span>
                        <span className="opacity-60">:</span>
                        <span className="rounded bg-[#222226] px-2 py-1 border border-[#323238]">
                          26
                        </span>
                      </div>
                    ),
                  },
                  {
                    type: 'check' as WidgetType,
                    title: 'Check de Treino',
                    desc: 'Check com texto editável para marcar treinos concluídos.',
                    icon: CheckCircle2,
                    preview: (
                      <div className="flex items-center gap-2.5">
                        <CheckCircle2 size={22} className="shrink-0 text-green-400" />
                        <span className="text-[11px] font-bold text-[#F4F4F5]">
                          Treino concluído!
                        </span>
                      </div>
                    ),
                  },
                  {
                    type: 'mention' as WidgetType,
                    title: 'Menção / Localização',
                    desc: 'Selo @usuario ou pino de local com ajuste automático de largura.',
                    icon: AtSign,
                    preview: (
                      <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#222226] border border-[#323238] px-3 py-1.5 text-[11px] font-semibold text-[#F4F4F5]">
                        <span>@seu.perfil</span>
                      </div>
                    ),
                  },
                  {
                    type: 'taskList' as WidgetType,
                    title: 'Lista de Tarefas',
                    desc: 'Checklist do dia com título editável, itens e percentual de progresso.',
                    icon: ListChecks,
                    preview: (
                      <div className="flex items-center gap-2 text-[11px] text-[#F4F4F5]">
                        <ListChecks size={16} className="text-green-400 shrink-0" />
                        <span className="font-semibold">3/4 tarefas</span>
                      </div>
                    ),
                  },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => onAddWidget(item.type)}
                    className="w-full rounded-xl bg-[#18181B] border border-[#27272A] p-3 text-left hover:border-[#52525B] hover:bg-[#1E1E22] transition-all cursor-pointer group"
                  >
                    <div className="flex h-20 items-center justify-center rounded-lg bg-[#0D0D0F] border border-[#222226] px-3">
                      {item.preview}
                    </div>
                    <div className="mt-2.5 flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <Icon size={13} className="text-[#A1A1AA]" />
                        <span className="text-xs font-semibold text-[#F4F4F5]">
                          {item.title}
                        </span>
                      </div>
                      <span className="text-[11px] text-[#71717A] group-hover:text-[#F4F4F5] transition-colors">
                        + Inserir
                      </span>
                    </div>
                    <p className="text-[11px] text-[#8E8E93] mt-1 leading-relaxed">
                      {item.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          )}

          {/* TAB 4: TEMPLATES */}
          {activeTab === 'templates' && (
            <>
              {/* Save current design */}
              <form
                onSubmit={handleSaveTemplateSubmit}
                className="rounded-xl bg-[#18181B] border border-[#27272A] p-3 space-y-2.5"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F4F5]">
                  <BookmarkPlus size={14} className="text-[#A1A1AA]" />
                  <span>Salvar design atual</span>
                </div>
                <input
                  type="text"
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  placeholder="Nome do template..."
                  className="w-full rounded-lg bg-[#0F0F11] border border-[#27272A] px-2.5 py-1.5 text-xs text-[#F4F4F5] placeholder-[#71717A] focus:border-[#52525B] focus:outline-none"
                />
                <button
                  type="submit"
                  className="w-full rounded-lg bg-[#F4F4F5] py-1.5 text-xs font-semibold text-[#09090B] hover:bg-white transition-colors cursor-pointer"
                >
                  {savedFeedback ? 'Template salvo!' : 'Salvar nos Meus Templates'}
                </button>
              </form>

              {/* Built-in Templates */}
              <div className="space-y-2.5">
                <div className="text-[11px] font-medium text-[#8E8E93]">
                  Templates prontos
                </div>
                <div className="space-y-2">
                  {BUILT_IN_TEMPLATES.map((tpl) => {
                    const bgStyle: React.CSSProperties =
                      tpl.document.background.type === 'gradient'
                        ? { background: tpl.document.background.gradient }
                        : tpl.document.background.type === 'image' &&
                            tpl.document.background.mediaUrl
                          ? {
                              backgroundImage: `linear-gradient(rgba(0,0,0,0.45), rgba(0,0,0,0.45)), url(${tpl.document.background.mediaUrl})`,
                              backgroundSize: 'cover',
                              backgroundPosition: 'center',
                            }
                          : { backgroundColor: tpl.document.background.color };

                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => onApplyTemplate(tpl.document)}
                        className="w-full flex items-center gap-3 rounded-xl bg-[#18181B] border border-[#27272A] p-2.5 text-left hover:border-[#52525B] hover:bg-[#1E1E22] transition-all cursor-pointer"
                      >
                        <div
                          className="h-16 w-10 shrink-0 rounded-md border border-white/10"
                          style={bgStyle}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-[#F4F4F5] truncate">
                            {tpl.name}
                          </div>
                          <div className="text-[11px] text-[#8E8E93] mt-0.5 truncate">
                            {tpl.subtitle}
                          </div>
                          <div className="text-[10px] text-[#71717A] mt-1">
                            {tpl.document.layers.length} camadas · Clique para aplicar
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Saved LocalStorage Templates */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-[#8E8E93]">
                    Meus templates salvos
                  </span>
                  <span className="font-ui-mono text-[11px] text-[#71717A]">
                    {customTemplates.length}
                  </span>
                </div>

                {customTemplates.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[#27272A] px-3 py-5 text-center text-[11px] text-[#71717A]">
                    Nenhum template salvo ainda. Salve seu layout acima para reutilizá-lo rapidamente.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {customTemplates.map((tpl) => {
                      const bgStyle: React.CSSProperties =
                        tpl.document.background.type === 'gradient'
                          ? { background: tpl.document.background.gradient }
                          : tpl.document.background.type === 'image' &&
                              tpl.document.background.mediaUrl
                            ? {
                                backgroundImage: `url(${tpl.document.background.mediaUrl})`,
                                backgroundSize: 'cover',
                                backgroundPosition: 'center',
                              }
                            : { backgroundColor: tpl.document.background.color };

                      return (
                        <div
                          key={tpl.id}
                          className="flex items-center gap-2 rounded-xl bg-[#18181B] border border-[#27272A] p-2 hover:border-[#52525B] transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => onApplyTemplate(tpl.document)}
                            className="flex flex-1 items-center gap-2.5 text-left min-w-0 cursor-pointer"
                          >
                            <div
                              className="h-12 w-8 shrink-0 rounded border border-white/10"
                              style={bgStyle}
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-[#F4F4F5] truncate">
                                {tpl.name}
                              </div>
                              <div className="text-[10px] text-[#71717A] truncate">
                                {tpl.subtitle}
                              </div>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteTemplate(tpl.id)}
                            title="Excluir template"
                            className="shrink-0 rounded-md p-1.5 text-[#71717A] hover:bg-[#27272A] hover:text-[#F87171] transition-colors cursor-pointer"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
          {activeTab === 'favorites' && (
            <FavoritesList favorites={favorites} onInsert={onInsertFavorite} onRemove={onRemoveFavorite} />
          )}
        </div>
      </div>
    </aside>
  );
};

function FavoritesList({ favorites, onInsert, onRemove }: {
  favorites: FavoriteLayer[];
  onInsert: (favorite: FavoriteLayer) => void;
  onRemove: (id: string) => Promise<boolean>;
}) {
  const [removeFailed, setRemoveFailed] = useState(false);

  if (!favorites.length) {
    return (
      <p className="text-xs leading-relaxed text-[#A1A1AA]">
        Selecione um texto ou widget no story e use «Salvar nos favoritos» no inspetor.
      </p>
    );
  }

  return (
    <>
      <ul className="space-y-1.5">
        {favorites.map((favorite) => {
          const { layer } = favorite;
          const Icon = layer.type === 'text' ? Type : layer.widgetType === 'check' ? CheckCircle2
            : layer.widgetType === 'clock' ? Clock : layer.widgetType === 'mention' ? AtSign : ListChecks;
          const title = layer.type === 'text' ? layer.text.trim()
            : layer.check?.text || layer.mention?.label;
          const name = title || layer.name;
          return (
            <li key={favorite.id} className="flex items-center gap-1 rounded-lg border border-[#27272A] bg-[#18181B] p-1.5">
              <button
                type="button"
                onClick={() => onInsert(favorite)}
                title={name}
                aria-label={`Inserir ${name}`}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-md p-1.5 text-left text-xs text-[#F4F4F5] hover:bg-[#27272A]"
              >
                <Icon size={15} className="shrink-0 text-[#A1A1AA]" />
                <span className="truncate">{name}</span>
              </button>
              <button
                type="button"
                aria-label={`Remover dos favoritos: ${name}`}
                onClick={async () => setRemoveFailed(!await onRemove(favorite.id))}
                className="shrink-0 rounded-md p-1.5 text-[#A1A1AA] hover:bg-[#27272A] hover:text-[#F87171]"
              >
                <Trash2 size={13} />
              </button>
            </li>
          );
        })}
      </ul>
      {removeFailed && <p role="status" className="mt-2 text-xs text-[#FCA5A5]">O navegador não conseguiu remover o favorito.</p>}
    </>
  );
}
