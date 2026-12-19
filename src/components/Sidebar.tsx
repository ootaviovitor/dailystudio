import React, { useEffect, useRef, useState } from 'react';
import {
  AtSign,
  BookmarkPlus,
  CheckCircle2,
  Clock,
  Film,
  GripVertical,
  Image as ImageIcon,
  LayoutGrid,
  LayoutTemplate,
  ListChecks,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  QrCode,
  Star,
  Target,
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
import { SegmentedControl } from './SegmentedControl';
import { writeStudioDragItem, type StudioDragItem } from '../utils/studioDrag';

interface SidebarProps {
  activeTab: SidebarTab;
  onChangeTab: (tab: SidebarTab) => void;
  background: BackgroundConfig;
  onUpdateBackground: (patch: Partial<BackgroundConfig>, recordHistory?: boolean) => void;
  onPreviewBackground: (patch: Partial<BackgroundConfig> | null) => void;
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
  onDragItemChange: (item: StudioDragItem | null) => void;
}

const RAIL_TABS: {
  id: SidebarTab;
  label: string;
  shortcut: string;
  subtitle: string;
  icon: React.ComponentType<{ size?: number }>;
}[] = [
  { id: 'media', label: 'Mídia', shortcut: '1', subtitle: 'Passe o mouse para testar no story', icon: ImageIcon },
  { id: 'text', label: 'Texto', shortcut: '2', subtitle: 'Clique ou arraste direto para a tela', icon: Type },
  { id: 'widgets', label: 'Widgets', shortcut: '3', subtitle: 'Clique ou arraste direto para a tela', icon: LayoutGrid },
  { id: 'templates', label: 'Templates', shortcut: '4', subtitle: 'Aplique um layout pronto em 1 clique', icon: LayoutTemplate },
  { id: 'favorites', label: 'Favoritos', shortcut: '5', subtitle: 'Seus elementos salvos prontos para uso', icon: Star },
];

const RAIL_ITEM_HEIGHT = 54;
const RAIL_ITEM_GAP = 6;
const RAIL_STRIDE = RAIL_ITEM_HEIGHT + RAIL_ITEM_GAP;

function trackSpecimenPointer(event: React.PointerEvent<HTMLElement>) {
  const rect = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty('--mx', `${event.clientX - rect.left}px`);
  event.currentTarget.style.setProperty('--my', `${event.clientY - rect.top}px`);
}

function detectDroppedMedia(file: File): 'image' | 'video' | null {
  if (file.type.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(file.name)) return 'image';
  if (file.type.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(file.name)) return 'video';
  return null;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onChangeTab,
  background,
  onUpdateBackground,
  onPreviewBackground,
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
  onDragItemChange,
}) => {
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const railTrackRef = useRef<HTMLDivElement>(null);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [railPointerY, setRailPointerY] = useState<number | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [fileDragOver, setFileDragOver] = useState(false);
  const [bgCategory, setBgCategory] = useState<'scenes' | 'gradients' | 'solid'>(() =>
    background.type === 'solid'
      ? 'solid'
      : background.type === 'gradient'
        ? 'gradients'
        : 'scenes'
  );
  const [saveFormOpen, setSaveFormOpen] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [savedFeedback, setSavedFeedback] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setPrefersReducedMotion(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  // Clear live hover preview whenever tab or category changes
  useEffect(() => {
    onPreviewBackground(null);
  }, [activeTab, bgCategory, drawerOpen, onPreviewBackground]);

  // Fast 1–5 keyboard shortcuts to jump between studio tools
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const match = RAIL_TABS.find((tab) => tab.shortcut === event.key);
      if (match) {
        event.preventDefault();
        setDrawerOpen(true);
        onChangeTab(match.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onChangeTab]);

  const handleSaveTemplateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!await onSaveTemplate(templateName)) return;
    setTemplateName('');
    setSaveFormOpen(false);
    setSavedFeedback(true);
    window.setTimeout(() => setSavedFeedback(false), 1800);
  };

  const handleRailClick = (tabId: SidebarTab) => {
    if (tabId === activeTab) {
      setDrawerOpen((open) => !open);
    } else {
      onChangeTab(tabId);
      setDrawerOpen(true);
    }
  };

  const handleMediaDrop = (event: React.DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.files?.length) return;
    event.preventDefault();
    setFileDragOver(false);
    const file = event.dataTransfer.files[0];
    const mediaType = detectDroppedMedia(file);
    if (mediaType) {
      void onSelectMedia(file, mediaType);
    }
  };

  const startItemDrag = (event: React.DragEvent<HTMLElement>, item: StudioDragItem) => {
    writeStudioDragItem(event.dataTransfer, item);
    onDragItemChange(item);
  };

  const endItemDrag = () => {
    onDragItemChange(null);
  };

  const activeTabIndex = Math.max(0, RAIL_TABS.findIndex((tab) => tab.id === activeTab));
  const activeTabMeta = RAIL_TABS[activeTabIndex];

  return (
    <aside className="flex h-full shrink-0 p-2.5 pr-0 select-none z-20">
      <div className="studio-light-table flex h-full rounded-2xl border border-[#242429] overflow-hidden">
        {/* Magnetic Vertical Tool Dock */}
        <nav
          aria-label="Ferramentas do estúdio"
          className="flex w-[64px] lg:w-[70px] shrink-0 flex-col items-center justify-between bg-[#0B0B0D]/80 py-3 border-r border-[#1F1F23]/90"
        >
          <div
            ref={railTrackRef}
            onPointerMove={(event) => {
              if (prefersReducedMotion) return;
              const rect = event.currentTarget.getBoundingClientRect();
              setRailPointerY(event.clientY - rect.top);
            }}
            onPointerLeave={() => setRailPointerY(null)}
            className="relative flex flex-col gap-1.5"
          >
            {/* Sliding porcelain-rimmed active pill */}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute left-0 right-0 rounded-xl bg-[#222226] ring-1 ring-inset ring-white/15 shadow-[0_8px_20px_rgba(0,0,0,0.48)] transition-[transform,opacity] duration-250 studio-ease motion-reduce:transition-none ${
                drawerOpen ? 'opacity-100' : 'opacity-45'
              }`}
              style={{
                height: `${RAIL_ITEM_HEIGHT}px`,
                transform: `translateY(${activeTabIndex * RAIL_STRIDE}px)`,
              }}
            />

            {RAIL_TABS.map((tab, index) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              const centerY = index * RAIL_STRIDE + RAIL_ITEM_HEIGHT / 2;
              const proximity =
                railPointerY !== null && !prefersReducedMotion
                  ? Math.max(0, 1 - Math.abs(railPointerY - centerY) / 96)
                  : 0;
              const eased = proximity * proximity * (3 - 2 * proximity);
              const iconScale = 1 + eased * 0.16;
              const badgeCount =
                tab.id === 'favorites'
                  ? favorites.length
                  : tab.id === 'templates'
                    ? customTemplates.length
                    : 0;

              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={isActive && drawerOpen}
                  title={`${tab.label} (tecla ${tab.shortcut})`}
                  onClick={() => handleRailClick(tab.id)}
                  style={{ height: `${RAIL_ITEM_HEIGHT}px` }}
                  className={`studio-press relative z-10 w-[54px] rounded-xl flex flex-col items-center justify-center gap-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E4E4E7] ${
                    isActive && drawerOpen
                      ? 'text-[#FFFFFF]'
                      : isActive
                        ? 'text-[#E4E4E7] hover:text-white'
                        : 'text-[#8E8E93] hover:text-[#F4F4F5]'
                  }`}
                >
                  <span
                    className="relative flex items-center justify-center transition-transform duration-150 studio-ease motion-reduce:transition-none"
                    style={{ transform: `scale(${iconScale.toFixed(3)})` }}
                  >
                    <Icon size={17} />
                    {badgeCount > 0 && (
                      <span className="absolute -right-2.5 -top-1.5 min-w-[14px] rounded-full bg-[#2E2E34] px-1 text-center font-ui-mono text-[9px] font-semibold leading-[14px] text-[#E4E4E7] ring-1 ring-[#0B0B0D]">
                        {badgeCount > 9 ? '9+' : badgeCount}
                      </span>
                    )}
                  </span>
                  <span className="text-[10px] font-medium leading-none">{tab.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setDrawerOpen((open) => !open)}
            aria-label={drawerOpen ? 'Recolher painel de ferramentas' : 'Abrir painel de ferramentas'}
            title={drawerOpen ? 'Recolher painel' : 'Abrir painel'}
            className="studio-press flex h-9 w-9 items-center justify-center rounded-xl text-[#8E8E93] hover:bg-[#1B1B1F] hover:text-[#F4F4F5] focus-visible:outline-2 focus-visible:outline-[#E4E4E7] cursor-pointer"
          >
            {drawerOpen ? <PanelLeftClose size={15} /> : <PanelLeftOpen size={15} />}
          </button>
        </nav>

        {/* Smooth Collapsible Light-Table Drawer */}
        <div
          aria-hidden={!drawerOpen}
          className={`overflow-hidden transition-[width,opacity] duration-300 studio-ease motion-reduce:transition-none ${
            drawerOpen
              ? 'w-52 lg:w-[280px] xl:w-[296px] opacity-100'
              : 'w-0 opacity-0 pointer-events-none'
          }`}
        >
          <div className="w-52 lg:w-[280px] xl:w-[296px] flex flex-col h-full overflow-hidden">
            {/* Drawer Header */}
            <div className="px-4 py-3 border-b border-[#1F1F23] shrink-0">
              <div key={activeTab} className="studio-panel-enter">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-semibold text-[#F4F4F5] tracking-tight">
                    {activeTab === 'media' && 'Fundo e mídia'}
                    {activeTab === 'text' && 'Texto'}
                    {activeTab === 'widgets' && 'Widgets'}
                    {activeTab === 'templates' && 'Templates'}
                    {activeTab === 'favorites' && 'Favoritos'}
                  </h2>
                  <kbd className="rounded bg-[#18181B] px-1.5 py-0.5 font-ui-mono text-[10px] text-[#8E8E93] ring-1 ring-[#27272A]">
                    {activeTabMeta.shortcut}
                  </kbd>
                </div>
                <p className="mt-1 text-[11px] text-[#8E8E93] leading-snug">
                  {activeTabMeta.subtitle}
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              <div key={activeTab} className="studio-panel-enter space-y-6">
                {/* TAB 1: MEDIA / BACKGROUND */}
                {activeTab === 'media' && (
                  <div
                    onDragOver={(event) => {
                      if (event.dataTransfer.types.includes('Files')) {
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'copy';
                        setFileDragOver(true);
                      }
                    }}
                    onDragLeave={(event) => {
                      if (!event.currentTarget.contains(event.relatedTarget as Node)) {
                        setFileDragOver(false);
                      }
                    }}
                    onDrop={handleMediaDrop}
                    className="space-y-6"
                  >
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

                    {/* Upload Controls + OS File Drop Zone */}
                    <div
                      className={`space-y-2.5 rounded-xl transition-all duration-200 ${
                        fileDragOver
                          ? 'bg-[#1D1D22] p-2.5 ring-1 ring-[#F4F4F5]/70'
                          : ''
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px] font-medium text-[#A1A1AA]">
                        <span>{fileDragOver ? 'Solte o arquivo para aplicar' : 'Sua mídia'}</span>
                        {!fileDragOver && (
                          <span className="text-[10px] font-normal text-[#8E8E93]">
                            ou arraste aqui
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          onPointerMove={trackSpecimenPointer}
                          onClick={() => imageInputRef.current?.click()}
                          title="Enviar imagem do computador (JPG, PNG, WEBP)"
                          className="studio-specimen studio-press flex flex-col items-center justify-center gap-1.5 rounded-xl bg-[#18181B] py-3 px-2 text-xs font-medium text-[#E4E4E7] hover:bg-[#202025] focus-visible:outline-2 focus-visible:outline-[#E4E4E7] cursor-pointer"
                        >
                          <Upload size={15} className="text-[#A1A1AA]" />
                          <span>Imagem</span>
                        </button>
                        <button
                          type="button"
                          onPointerMove={trackSpecimenPointer}
                          onClick={() => videoInputRef.current?.click()}
                          title="Enviar vídeo do computador (MP4, WEBM, MOV)"
                          className="studio-specimen studio-press flex flex-col items-center justify-center gap-1.5 rounded-xl bg-[#18181B] py-3 px-2 text-xs font-medium text-[#E4E4E7] hover:bg-[#202025] focus-visible:outline-2 focus-visible:outline-[#E4E4E7] cursor-pointer"
                        >
                          <Film size={15} className="text-[#A1A1AA]" />
                          <span>Vídeo</span>
                        </button>
                        <button
                          type="button"
                          onPointerMove={trackSpecimenPointer}
                          onClick={onOpenPhoneUpload}
                          title="Enviar foto ou vídeo do celular via QR Code"
                          className="studio-specimen studio-press flex flex-col items-center justify-center gap-1.5 rounded-xl bg-[#18181B] py-3 px-2 text-xs font-medium text-[#E4E4E7] hover:bg-[#202025] focus-visible:outline-2 focus-visible:outline-[#E4E4E7] cursor-pointer"
                        >
                          <QrCode size={15} className="text-[#A1A1AA]" />
                          <span>Celular</span>
                        </button>
                      </div>

                      {(background.type === 'image' || background.type === 'video') &&
                        background.mediaUrl && (
                          <div className="studio-panel-enter flex items-center justify-between gap-2 rounded-xl bg-[#18181B] px-3 py-2 text-xs">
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
                              aria-label="Remover mídia de fundo"
                              title="Remover mídia de fundo"
                              className="shrink-0 rounded p-1 text-[#A1A1AA] hover:bg-[#27272A] hover:text-[#F4F4F5] transition-colors cursor-pointer"
                            >
                              <X size={13} />
                            </button>
                          </div>
                        )}
                    </div>

                    {/* Preset Backgrounds with Live Artboard Hover Preview */}
                    <div
                      className="space-y-3 border-t border-[#1F1F23] pt-5"
                      onPointerLeave={() => onPreviewBackground(null)}
                    >
                      <div className="text-[11px] font-medium text-[#A1A1AA]">
                        Fundos prontos
                      </div>

                      <SegmentedControl
                        value={bgCategory}
                        onChange={setBgCategory}
                        ariaLabel="Categoria de fundo"
                        roleMode="tablist"
                        options={[
                          { value: 'scenes', label: 'Cenas' },
                          { value: 'gradients', label: 'Gradientes' },
                          { value: 'solid', label: 'Cores' },
                        ]}
                      />

                      {bgCategory === 'scenes' && (
                        <div key="scenes" className="studio-panel-enter grid grid-cols-3 gap-2">
                          {FOCUS_SCENE_PHOTOS.map((photo) => {
                            const isSelected =
                              background.type === 'image' && background.mediaUrl === photo.url;
                            const scenePatch: Partial<BackgroundConfig> = {
                              type: 'image',
                              mediaUrl: photo.url,
                              mediaName: photo.name,
                              imageSizing: undefined,
                              scale: 1,
                              offsetX: 0,
                              offsetY: 0,
                              overlayOpacity: 0.35,
                            };
                            return (
                              <button
                                key={photo.id}
                                type="button"
                                onPointerEnter={() => onPreviewBackground(scenePatch)}
                                onFocus={() => onPreviewBackground(scenePatch)}
                                onBlur={() => onPreviewBackground(null)}
                                onClick={() => {
                                  onPreviewBackground(null);
                                  onUpdateBackground(scenePatch);
                                }}
                                title={photo.name}
                                className={`group relative aspect-[9/14] overflow-hidden rounded-xl transition-shadow duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E4E4E7] ${
                                  isSelected
                                    ? 'ring-2 ring-[#F4F4F5]'
                                    : 'ring-1 ring-[#27272A] hover:ring-[#71717A]'
                                }`}
                              >
                                <img
                                  src={photo.url}
                                  alt={photo.name}
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover transition-transform duration-300 studio-ease group-hover:scale-105 group-active:scale-[0.98]"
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
                      )}

                      {bgCategory === 'gradients' && (
                        <div key="gradients" className="studio-panel-enter grid grid-cols-2 gap-2">
                          {GRADIENT_PRESETS.map((grad) => {
                            const isSelected =
                              background.type === 'gradient' && background.gradient === grad.value;
                            const gradPatch: Partial<BackgroundConfig> = {
                              type: 'gradient',
                              gradient: grad.value,
                            };
                            return (
                              <button
                                key={grad.id}
                                type="button"
                                onPointerMove={trackSpecimenPointer}
                                onPointerEnter={() => onPreviewBackground(gradPatch)}
                                onFocus={() => onPreviewBackground(gradPatch)}
                                onBlur={() => onPreviewBackground(null)}
                                onClick={() => {
                                  onPreviewBackground(null);
                                  onUpdateBackground(gradPatch);
                                }}
                                className={`studio-specimen group relative h-14 rounded-xl overflow-hidden text-left transition-shadow duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E4E4E7] ${
                                  isSelected
                                    ? 'ring-2 ring-[#F4F4F5]'
                                    : 'ring-1 ring-[#27272A] hover:ring-[#71717A]'
                                }`}
                              >
                                <span
                                  aria-hidden="true"
                                  className="absolute inset-0 transition-transform duration-300 studio-ease group-hover:scale-105"
                                  style={{ background: grad.value }}
                                />
                                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-2 py-1">
                                  <span className="text-[10px] font-medium text-[#F4F4F5]">
                                    {grad.name}
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {bgCategory === 'solid' && (
                        <div key="solid" className="studio-panel-enter space-y-3">
                          <div className="grid grid-cols-5 gap-2">
                            {SOLID_COLORS.map((c) => {
                              const isSelected =
                                background.type === 'solid' &&
                                background.color.toLowerCase() === c.value.toLowerCase();
                              const colorPatch: Partial<BackgroundConfig> = {
                                type: 'solid',
                                color: c.value,
                              };
                              return (
                                <button
                                  key={c.value}
                                  type="button"
                                  title={c.name}
                                  aria-label={c.name}
                                  onPointerEnter={() => onPreviewBackground(colorPatch)}
                                  onFocus={() => onPreviewBackground(colorPatch)}
                                  onBlur={() => onPreviewBackground(null)}
                                  onClick={() => {
                                    onPreviewBackground(null);
                                    onUpdateBackground(colorPatch);
                                  }}
                                  className="group relative h-9 rounded-lg cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E4E4E7]"
                                >
                                  <span
                                    aria-hidden="true"
                                    className={`block h-full w-full rounded-lg transition-transform duration-150 studio-ease group-hover:scale-105 group-active:scale-95 ${
                                      isSelected
                                        ? 'ring-2 ring-[#FFFFFF] ring-offset-2 ring-offset-[#111113]'
                                        : 'ring-1 ring-[#2E2E34]'
                                    }`}
                                    style={{ backgroundColor: c.value }}
                                  />
                                </button>
                              );
                            })}
                          </div>
                          <label className="studio-specimen flex items-center justify-between rounded-xl bg-[#18181B] px-3 py-2 text-xs text-[#D4D4D8] hover:bg-[#222226] transition-colors cursor-pointer">
                            <span>Cor personalizada</span>
                            <input
                              type="color"
                              value={background.color}
                              onChange={(e) =>
                                onUpdateBackground({
                                  type: 'solid',
                                  color: e.target.value,
                                })
                              }
                              className="h-5 w-6 rounded border border-[#3F3F46] bg-transparent cursor-pointer"
                            />
                          </label>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 2: TEXT & PRESETS (Click or Drag to Canvas) */}
                {activeTab === 'text' && (
                  <>
                    <button
                      type="button"
                      onClick={() => onAddText('clean')}
                      className="studio-press w-full flex items-center justify-center gap-2 rounded-xl bg-[#F4F4F5] py-2.5 px-4 text-xs font-semibold text-[#09090B] hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E4E4E7] cursor-pointer"
                    >
                      <Plus size={15} strokeWidth={2.4} />
                      <span>Adicionar texto</span>
                    </button>

                    <div className="space-y-3 border-t border-[#1F1F23] pt-5">
                      <div className="text-[11px] font-medium text-[#A1A1AA]">
                        Estilos rápidos
                      </div>

                      <div className="space-y-2.5">
                        {TEXT_STYLE_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            draggable
                            onPointerMove={trackSpecimenPointer}
                            onDragStart={(e) =>
                              startItemDrag(e, {
                                kind: 'text',
                                preset: preset.id,
                                label: preset.name,
                              })
                            }
                            onDragEnd={endItemDrag}
                            onClick={() => onAddText(preset.id)}
                            className="studio-specimen studio-press w-full overflow-hidden rounded-xl bg-[#18181B] text-left hover:bg-[#202025] focus-visible:outline-2 focus-visible:outline-[#E4E4E7] cursor-grab active:cursor-grabbing group"
                          >
                            <div className="flex h-14 items-center justify-center bg-[#0B0B0D] px-3 overflow-hidden">
                              <div className="transition-transform duration-200 studio-ease group-hover:scale-[1.04]">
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
                                {preset.id === 'lineHighlight' && (
                                  <div
                                    className="flex flex-col items-center gap-[2px] text-[11px] font-bold leading-none text-[#09090B]"
                                    style={{ fontFamily: '"Inter", sans-serif' }}
                                  >
                                    <span className="bg-white px-2 py-[3px]">
                                      Destaque por
                                    </span>
                                    <span className="bg-white px-2 py-[3px]">
                                      linha
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                              <div className="min-w-0">
                                <div className="text-xs font-medium text-[#F4F4F5] truncate">
                                  {preset.name}
                                </div>
                                <p className="mt-0.5 text-[11px] text-[#8E8E93] truncate">
                                  {preset.description}
                                </p>
                              </div>
                              <GripVertical
                                size={14}
                                aria-hidden="true"
                                className="shrink-0 text-[#71717A] opacity-0 group-hover:opacity-100 transition-opacity"
                              />
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {/* TAB 3: WIDGETS (Click or Drag to Canvas) */}
                {activeTab === 'widgets' && (
                  <div className="space-y-2.5">
                    {(
                      [
                        {
                          type: 'clock' as WidgetType,
                          title: 'Relógio',
                          desc: 'Hora atual automática ou manual.',
                          icon: Clock,
                          preview: (
                            <div className="flex items-center gap-1.5 font-ui-mono text-sm font-bold text-[#F4F4F5]">
                              <span className="rounded bg-[#222226] px-2 py-1">06</span>
                              <span className="opacity-60">:</span>
                              <span className="rounded bg-[#222226] px-2 py-1">26</span>
                            </div>
                          ),
                        },
                        {
                          type: 'check' as WidgetType,
                          title: 'Check de Treino',
                          desc: 'Selo com texto editável.',
                          icon: CheckCircle2,
                          preview: (
                            <div className="flex items-center gap-2">
                              <CheckCircle2 size={20} className="shrink-0 text-green-400" />
                              <span className="text-[11px] font-bold text-[#F4F4F5]">
                                Treino concluído!
                              </span>
                            </div>
                          ),
                        },
                        {
                          type: 'mention' as WidgetType,
                          title: 'Menção ou local',
                          desc: 'Selo @usuário ou pino de localização.',
                          icon: AtSign,
                          preview: (
                            <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#222226] px-3 py-1.5 text-[11px] font-semibold text-[#F4F4F5]">
                              <span>@seu.perfil</span>
                            </div>
                          ),
                        },
                        {
                          type: 'taskList' as WidgetType,
                          title: 'Lista de tarefas',
                          desc: 'Checklist com título e progresso.',
                          icon: ListChecks,
                          preview: (
                            <div className="flex items-center gap-2 text-[11px] text-[#F4F4F5]">
                              <ListChecks size={16} className="text-green-400 shrink-0" />
                              <span className="font-semibold">3/4 tarefas</span>
                            </div>
                          ),
                        },
                        {
                          type: 'focusDays' as WidgetType,
                          title: 'Dias de Foco',
                          desc: 'Contador dia/período ou quadro de checks.',
                          icon: Target,
                          preview: (
                            <div className="flex flex-col items-center gap-1.5">
                              <div className="flex items-baseline gap-1 font-ui-mono text-[#F4F4F5]">
                                <span className="text-[10px] font-sans text-[#A1A1AA]">dia</span>
                                <span className="text-sm font-bold leading-none">4</span>
                                <span className="text-[11px] text-[#A1A1AA]">/21</span>
                              </div>
                              <div className="flex items-center gap-1">
                                {[true, true, true, true, false, false, false].map((done, idx) => (
                                  <span
                                    key={idx}
                                    className={`h-2 w-2 rounded-[2px] ${
                                      done ? 'bg-green-400' : 'bg-[#27272A]'
                                    }`}
                                  />
                                ))}
                              </div>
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
                          draggable
                          onPointerMove={trackSpecimenPointer}
                          onDragStart={(e) =>
                            startItemDrag(e, {
                              kind: 'widget',
                              widgetType: item.type,
                              label: item.title,
                            })
                          }
                          onDragEnd={endItemDrag}
                          onClick={() => onAddWidget(item.type)}
                          className="studio-specimen studio-press w-full overflow-hidden rounded-xl bg-[#18181B] text-left hover:bg-[#202025] focus-visible:outline-2 focus-visible:outline-[#E4E4E7] cursor-grab active:cursor-grabbing group"
                        >
                          <div className="flex h-16 items-center justify-center bg-[#0B0B0D] px-3">
                            <div className="transition-transform duration-200 studio-ease group-hover:scale-[1.04]">
                              {item.preview}
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <Icon size={13} className="text-[#A1A1AA] shrink-0" />
                                <span className="text-xs font-medium text-[#F4F4F5] truncate">
                                  {item.title}
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-[#8E8E93] truncate">
                                {item.desc}
                              </p>
                            </div>
                            <GripVertical
                              size={14}
                              aria-hidden="true"
                              className="shrink-0 text-[#71717A] opacity-0 group-hover:opacity-100 transition-opacity"
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* TAB 4: TEMPLATES */}
                {activeTab === 'templates' && (
                  <>
                    <div className="space-y-2">
                      {!saveFormOpen ? (
                        <button
                          type="button"
                          onPointerMove={trackSpecimenPointer}
                          onClick={() => setSaveFormOpen(true)}
                          className="studio-specimen studio-press flex w-full items-center justify-center gap-2 rounded-xl bg-[#18181B] py-2.5 px-3 text-xs font-medium text-[#E4E4E7] hover:bg-[#202025] focus-visible:outline-2 focus-visible:outline-[#E4E4E7] cursor-pointer"
                        >
                          <BookmarkPlus size={14} className="text-[#A1A1AA]" />
                          <span>{savedFeedback ? 'Template salvo!' : 'Salvar tela como template'}</span>
                        </button>
                      ) : (
                        <form
                          onSubmit={handleSaveTemplateSubmit}
                          className="studio-panel-enter rounded-xl bg-[#18181B] p-3 space-y-2.5"
                        >
                          <div className="flex items-center justify-between text-xs font-medium text-[#F4F4F5]">
                            <span>Salvar tela atual</span>
                            <button
                              type="button"
                              onClick={() => setSaveFormOpen(false)}
                              aria-label="Fechar formulário"
                              className="rounded p-0.5 text-[#8E8E93] hover:text-[#F4F4F5] cursor-pointer"
                            >
                              <X size={13} />
                            </button>
                          </div>
                          <input
                            type="text"
                            autoFocus
                            value={templateName}
                            onChange={(e) => setTemplateName(e.target.value)}
                            placeholder="Nome do template..."
                            className="w-full rounded-lg bg-[#0F0F11] border border-[#27272A] px-2.5 py-1.5 text-xs text-[#F4F4F5] placeholder-[#8E8E93] focus:border-[#52525B] focus:outline-none"
                          />
                          <button
                            type="submit"
                            className="studio-press w-full rounded-lg bg-[#27272A] py-1.5 text-xs font-semibold text-[#F4F4F5] hover:bg-[#323238] cursor-pointer"
                          >
                            Salvar template
                          </button>
                        </form>
                      )}
                    </div>

                    {/* Built-in Templates */}
                    <div className="space-y-2.5 border-t border-[#1F1F23] pt-5">
                      <div className="text-[11px] font-medium text-[#A1A1AA]">
                        Prontos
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
                              onPointerMove={trackSpecimenPointer}
                              onClick={() => onApplyTemplate(tpl.document)}
                              className="studio-specimen studio-press group w-full flex items-center gap-3 rounded-xl bg-[#18181B] p-2.5 text-left hover:bg-[#202025] focus-visible:outline-2 focus-visible:outline-[#E4E4E7] cursor-pointer"
                            >
                              <div
                                className="h-14 w-9 shrink-0 rounded-md ring-1 ring-white/10 transition-transform duration-200 studio-ease group-hover:scale-[1.04]"
                                style={bgStyle}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-medium text-[#F4F4F5] truncate">
                                  {tpl.name}
                                </div>
                                <div className="text-[11px] text-[#8E8E93] mt-0.5 truncate">
                                  {tpl.subtitle}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Saved Templates */}
                    <div className="space-y-2.5 border-t border-[#1F1F23] pt-5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-medium text-[#A1A1AA]">
                          Salvos por você
                        </span>
                        <span className="font-ui-mono text-[11px] text-[#8E8E93]">
                          {customTemplates.length}
                        </span>
                      </div>

                      {customTemplates.length === 0 ? (
                        <p className="text-xs leading-relaxed text-[#8E8E93]">
                          Salve um layout acima para reutilizá-lo quando precisar.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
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
                                onPointerMove={trackSpecimenPointer}
                                className="studio-specimen group flex items-center gap-2 rounded-xl bg-[#18181B] p-2 hover:bg-[#202025] transition-colors"
                              >
                                <button
                                  type="button"
                                  onClick={() => onApplyTemplate(tpl.document)}
                                  className="flex flex-1 items-center gap-2.5 text-left min-w-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E4E4E7] rounded-md"
                                >
                                  <div
                                    className="h-11 w-7 shrink-0 rounded ring-1 ring-white/10"
                                    style={bgStyle}
                                  />
                                  <div className="min-w-0">
                                    <div className="text-xs font-medium text-[#F4F4F5] truncate">
                                      {tpl.name}
                                    </div>
                                    <div className="text-[11px] text-[#8E8E93] truncate">
                                      {tpl.subtitle}
                                    </div>
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteTemplate(tpl.id)}
                                  aria-label={`Excluir template ${tpl.name}`}
                                  title="Excluir template"
                                  className="shrink-0 rounded-md p-1.5 text-[#8E8E93] opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-[#2E2E34] hover:text-[#FCA5A5] transition-all cursor-pointer"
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
                  <FavoritesList
                    favorites={favorites}
                    onInsert={onInsertFavorite}
                    onRemove={onRemoveFavorite}
                    onDragStartItem={startItemDrag}
                    onDragEndItem={endItemDrag}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
};

function FavoritesList({
  favorites,
  onInsert,
  onRemove,
  onDragStartItem,
  onDragEndItem,
}: {
  favorites: FavoriteLayer[];
  onInsert: (favorite: FavoriteLayer) => void;
  onRemove: (id: string) => Promise<boolean>;
  onDragStartItem: (event: React.DragEvent<HTMLElement>, item: StudioDragItem) => void;
  onDragEndItem: () => void;
}) {
  const [removeFailed, setRemoveFailed] = useState(false);

  if (!favorites.length) {
    return (
      <p className="text-xs leading-relaxed text-[#A1A1AA]">
        Selecione um texto ou widget no story e clique na estrela no inspetor para salvar aqui.
      </p>
    );
  }

  return (
    <>
      <ul className="space-y-1.5">
        {favorites.map((favorite) => {
          const { layer } = favorite;
          const Icon = layer.type === 'text' ? Type
            : layer.widgetType === 'check' ? CheckCircle2
              : layer.widgetType === 'clock' ? Clock
                : layer.widgetType === 'mention' ? AtSign
                  : layer.widgetType === 'focusDays' ? Target
                    : ListChecks;
          const title = layer.type === 'text' ? layer.text.trim()
            : layer.check?.text || layer.mention?.label || layer.focusDays?.title || layer.taskList?.title;
          const name = title || layer.name;
          return (
            <li
              key={favorite.id}
              draggable
              onPointerMove={trackSpecimenPointer}
              onDragStart={(e) =>
                onDragStartItem(e, {
                  kind: 'favorite',
                  favoriteId: favorite.id,
                  label: name,
                })
              }
              onDragEnd={onDragEndItem}
              className="studio-specimen group flex items-center gap-1 rounded-xl bg-[#18181B] p-1.5 hover:bg-[#202025] transition-colors cursor-grab active:cursor-grabbing"
            >
              <button
                type="button"
                onClick={() => onInsert(favorite)}
                title={`${name} · Clique ou arraste para a tela`}
                aria-label={`Inserir ${name}`}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-md p-1.5 text-left text-xs text-[#F4F4F5] focus-visible:outline-2 focus-visible:outline-[#E4E4E7] cursor-grab active:cursor-grabbing"
              >
                <Icon size={15} className="shrink-0 text-[#A1A1AA]" />
                <span className="truncate">{name}</span>
              </button>
              <button
                type="button"
                aria-label={`Remover dos favoritos: ${name}`}
                onClick={async () => setRemoveFailed(!await onRemove(favorite.id))}
                className="shrink-0 rounded-md p-1.5 text-[#8E8E93] opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-[#2E2E34] hover:text-[#FCA5A5] transition-all cursor-pointer"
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
