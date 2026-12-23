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
  onApplyTemplate: (template: SavedTemplate) => void;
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
  const [drawerOpen, setDrawerOpen] = useState(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 960
  );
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
      <div className="studio-light-table flex h-full rounded-2xl border border-ds-border-subtle overflow-hidden">
        {/* Magnetic Vertical Tool Dock */}
        <nav
          aria-label="Ferramentas do estúdio"
          className="flex w-[64px] lg:w-[70px] shrink-0 flex-col items-center justify-between bg-ds-rail py-3 border-r border-ds-divider"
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
            {/* Sliding Optical Ice active pill */}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute left-0 right-0 rounded-xl bg-ds-accent-bg ring-1 ring-inset ring-ds-accent-border shadow-[0_8px_20px_rgba(0,0,0,0.48)] transition-[transform,opacity] duration-250 studio-ease motion-reduce:transition-none ${
                drawerOpen ? 'opacity-100' : 'opacity-75'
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
                  className={`studio-press relative z-10 w-[54px] rounded-xl flex flex-col items-center justify-center gap-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-accent ${
                    isActive && drawerOpen
                      ? 'text-ds-accent'
                      : isActive
                        ? 'text-ds-text hover:text-white'
                        : 'text-ds-text-label hover:text-white'
                  }`}
                >
                  <span
                    className="relative flex items-center justify-center transition-transform duration-150 studio-ease motion-reduce:transition-none"
                    style={{ transform: `scale(${iconScale.toFixed(3)})` }}
                  >
                    <Icon size={17} />
                    {badgeCount > 0 && (
                      <span className="absolute -right-2.5 -top-1.5 min-w-[16px] rounded-full border border-ds-border-subtle bg-ds-hover px-1 text-center font-ui-mono text-[10px] font-semibold leading-[14px] text-ds-text">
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
            className="studio-press studio-btn-secondary flex h-9 w-9 items-center justify-center rounded-xl"
          >
            {drawerOpen ? <PanelLeftClose size={15} /> : <PanelLeftOpen size={15} />}
          </button>
        </nav>

        {/* Smooth Collapsible Light-Table Drawer */}
        <div
          aria-hidden={!drawerOpen}
          inert={!drawerOpen}
          className={`overflow-hidden transition-[width,opacity] duration-300 studio-ease motion-reduce:transition-none ${
            drawerOpen
              ? 'w-52 lg:w-[280px] xl:w-[296px] opacity-100'
              : 'w-0 opacity-0 pointer-events-none'
          }`}
        >
          <div className="w-52 lg:w-[280px] xl:w-[296px] flex flex-col h-full overflow-hidden">
            {/* Drawer Header */}
            <div className="px-4 py-3 border-b border-ds-divider shrink-0">
              <div key={activeTab} className="studio-panel-enter">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-semibold text-ds-text tracking-tight">
                    {activeTab === 'media' && 'Fundo e mídia'}
                    {activeTab === 'text' && 'Texto'}
                    {activeTab === 'widgets' && 'Widgets'}
                    {activeTab === 'templates' && 'Templates'}
                    {activeTab === 'favorites' && 'Favoritos'}
                  </h2>
                  <kbd className="rounded border border-ds-border-control bg-ds-control px-1.5 py-0.5 font-ui-mono text-[10px] text-ds-text-label">
                    {activeTabMeta.shortcut}
                  </kbd>
                </div>
                <p className="mt-1 text-[11px] text-ds-text-label leading-snug">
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
                      className={`space-y-2.5 rounded-xl transition-[background-color,padding] duration-200 ${
                        fileDragOver
                          ? 'bg-ds-control p-2.5 ring-2 ring-ds-accent'
                          : ''
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="studio-section-title">
                          {fileDragOver ? 'Solte o arquivo para aplicar' : 'Sua mídia'}
                        </span>
                        {!fileDragOver && (
                          <span className="text-[10px] font-normal text-ds-text-metadata">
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
                          className="studio-specimen studio-press studio-btn-secondary flex flex-col items-center justify-center gap-1 rounded-xl py-2.5 px-1.5 text-xs"
                        >
                          <Upload size={15} className="text-ds-text-secondary" />
                          <span>Imagem</span>
                          <span className="text-[10px] font-normal text-ds-text-metadata">JPG · PNG</span>
                        </button>
                        <button
                          type="button"
                          onPointerMove={trackSpecimenPointer}
                          onClick={() => videoInputRef.current?.click()}
                          title="Enviar vídeo do computador (MP4, WEBM, MOV)"
                          className="studio-specimen studio-press studio-btn-secondary flex flex-col items-center justify-center gap-1 rounded-xl py-2.5 px-1.5 text-xs"
                        >
                          <Film size={15} className="text-ds-text-secondary" />
                          <span>Vídeo</span>
                          <span className="text-[10px] font-normal text-ds-text-metadata">MP4 · MOV</span>
                        </button>
                        <button
                          type="button"
                          onPointerMove={trackSpecimenPointer}
                          onClick={onOpenPhoneUpload}
                          title="Enviar foto ou vídeo do celular via QR Code"
                          className="studio-specimen studio-press studio-btn-secondary flex flex-col items-center justify-center gap-1 rounded-xl py-2.5 px-1.5 text-xs"
                        >
                          <QrCode size={15} className="text-ds-text-secondary" />
                          <span>Celular</span>
                          <span className="text-[10px] font-normal text-ds-text-metadata">QR Code</span>
                        </button>
                      </div>

                      {(background.type === 'image' || background.type === 'video') &&
                        background.mediaUrl && (
                          <div className="studio-panel-enter flex items-center justify-between gap-2 rounded-xl border border-ds-border-subtle bg-ds-control px-3 py-2 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              {background.type === 'video' ? (
                                <Film size={13} className="shrink-0 text-ds-text-label" />
                              ) : (
                                <ImageIcon size={13} className="shrink-0 text-ds-text-label" />
                              )}
                              <span className="truncate text-ds-text-secondary">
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
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ds-text-label hover:bg-ds-hover hover:text-white focus-visible:outline-2 focus-visible:outline-ds-accent transition-colors cursor-pointer"
                            >
                              <X size={13} />
                            </button>
                          </div>
                        )}
                    </div>

                    {/* Preset Backgrounds with Live Artboard Hover Preview */}
                    <div
                      className="space-y-3 border-t border-ds-divider pt-5"
                      onPointerLeave={() => onPreviewBackground(null)}
                    >
                      <div className="studio-section-title">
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
                                className={`group relative aspect-[9/14] overflow-hidden rounded-xl transition-shadow duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-accent ${
                                  isSelected
                                    ? 'ring-2 ring-ds-accent ring-offset-2 ring-offset-ds-panel'
                                    : 'ring-1 ring-ds-border-control hover:ring-ds-border-hover'
                                }`}
                              >
                                <img
                                  src={photo.url}
                                  alt={photo.name}
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover transition-transform duration-300 studio-ease group-hover:scale-105 group-active:scale-[0.98]"
                                />
                                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-1.5">
                                  <span className="block truncate text-[10px] font-medium text-ds-text">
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
                                className={`studio-specimen group relative h-14 rounded-xl overflow-hidden text-left transition-shadow duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-accent ${
                                  isSelected
                                    ? 'ring-2 ring-ds-accent ring-offset-2 ring-offset-ds-panel'
                                    : 'ring-1 ring-ds-border-control hover:ring-ds-border-hover'
                                }`}
                              >
                                <span
                                  aria-hidden="true"
                                  className="absolute inset-0 transition-transform duration-300 studio-ease group-hover:scale-105"
                                  style={{ background: grad.value }}
                                />
                                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-2 py-1">
                                  <span className="text-[10px] font-medium text-ds-text">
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
                                  className="group relative h-9 rounded-lg cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-accent"
                                >
                                  <span
                                    aria-hidden="true"
                                    className={`block h-full w-full rounded-lg transition-transform duration-150 studio-ease group-hover:scale-105 group-active:scale-95 ${
                                      isSelected
                                        ? 'ring-2 ring-ds-accent ring-offset-2 ring-offset-ds-panel'
                                        : 'ring-1 ring-ds-border-control hover:ring-ds-border-hover'
                                    }`}
                                    style={{ backgroundColor: c.value }}
                                  />
                                </button>
                              );
                            })}
                          </div>
                          <label className="studio-specimen studio-btn-secondary flex items-center justify-between rounded-xl px-3 py-2 text-xs focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ds-accent">
                            <span>Cor personalizada</span>
                            <input
                              type="color"
                              aria-label="Cor personalizada do fundo"
                              value={background.color}
                              onChange={(e) =>
                                onUpdateBackground({
                                  type: 'solid',
                                  color: e.target.value,
                                })
                              }
                              className="h-5 w-6 rounded border border-ds-border-control bg-transparent cursor-pointer"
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
                      className="studio-press studio-btn-primary w-full flex items-center justify-center gap-2 rounded-xl py-2.5 px-4 text-xs"
                    >
                      <Plus size={15} strokeWidth={2.4} />
                      <span>Adicionar texto</span>
                    </button>

                    <div className="space-y-3 border-t border-ds-divider pt-5">
                      <div className="studio-section-title">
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
                            className="studio-specimen studio-press studio-btn-secondary w-full overflow-hidden rounded-xl text-left cursor-grab active:cursor-grabbing group"
                          >
                            <div className="flex h-14 items-center justify-center border-b border-ds-divider bg-ds-well px-3 overflow-hidden">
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
                                <div className="text-xs font-medium text-ds-text truncate">
                                  {preset.name}
                                </div>
                                <p className="mt-0.5 text-[11px] text-ds-text-label truncate">
                                  {preset.description}
                                </p>
                              </div>
                              <GripVertical
                                size={14}
                                aria-hidden="true"
                                className="shrink-0 text-ds-text-metadata group-hover:text-ds-text transition-colors"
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
                            <div className="flex items-center gap-1.5 font-ui-mono text-sm font-bold text-ds-text">
                              <span className="rounded border border-ds-border-subtle bg-ds-control px-2 py-1">06</span>
                              <span className="text-ds-text-label">:</span>
                              <span className="rounded border border-ds-border-subtle bg-ds-control px-2 py-1">26</span>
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
                              <span className="text-[11px] font-bold text-ds-text">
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
                            <div className="inline-flex items-center gap-1.5 rounded-lg border border-ds-border-subtle bg-ds-control px-3 py-1.5 text-[11px] font-semibold text-ds-text">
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
                            <div className="flex items-center gap-2 text-[11px] text-ds-text">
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
                              <div className="flex items-baseline gap-1 font-ui-mono text-ds-text">
                                <span className="text-[10px] font-sans text-ds-text-label">dia</span>
                                <span className="text-sm font-bold leading-none">4</span>
                                <span className="text-[11px] text-ds-text-label">/21</span>
                              </div>
                              <div className="flex items-center gap-1">
                                {[true, true, true, true, false, false, false].map((done, idx) => (
                                  <span
                                    key={idx}
                                    className={`h-2 w-2 rounded-[2px] ${
                                      done ? 'bg-green-400' : 'bg-ds-border-subtle'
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
                          className="studio-specimen studio-press studio-btn-secondary w-full overflow-hidden rounded-xl text-left cursor-grab active:cursor-grabbing group"
                        >
                          <div className="flex h-16 items-center justify-center border-b border-ds-divider bg-ds-well px-3">
                            <div className="transition-transform duration-200 studio-ease group-hover:scale-[1.04]">
                              {item.preview}
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <Icon size={13} className="text-ds-text-muted shrink-0" />
                                <span className="text-xs font-medium text-ds-text truncate">
                                  {item.title}
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-ds-text-label truncate">
                                {item.desc}
                              </p>
                            </div>
                            <GripVertical
                              size={14}
                              aria-hidden="true"
                              className="shrink-0 text-ds-text-metadata group-hover:text-ds-text transition-colors"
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
                          className="studio-specimen studio-press studio-btn-secondary flex w-full items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-xs"
                        >
                          <BookmarkPlus size={14} className="text-ds-text-secondary" />
                          <span>{savedFeedback ? 'Template salvo!' : 'Salvar tela como template'}</span>
                        </button>
                      ) : (
                        <form
                          onSubmit={handleSaveTemplateSubmit}
                          className="studio-panel-enter rounded-xl border border-ds-border-control bg-ds-control p-3 space-y-2.5"
                        >
                          <div className="flex items-center justify-between text-xs font-medium text-ds-text">
                            <span>Salvar tela atual</span>
                            <button
                              type="button"
                              onClick={() => setSaveFormOpen(false)}
                              aria-label="Fechar formulário"
                              className="flex h-7 w-7 items-center justify-center rounded-md text-ds-text-label hover:bg-ds-hover hover:text-white focus-visible:outline-2 focus-visible:outline-ds-accent cursor-pointer"
                            >
                              <X size={13} />
                            </button>
                          </div>
                          <input
                            type="text"
                            aria-label="Nome do template"
                            autoFocus
                            value={templateName}
                            onChange={(e) => setTemplateName(e.target.value)}
                            placeholder="Nome do template..."
                            className="studio-input w-full rounded-lg px-2.5 py-1.5 text-xs"
                          />
                          <button
                            type="submit"
                            className="studio-press studio-btn-primary w-full rounded-lg py-1.5 text-xs"
                          >
                            Salvar template
                          </button>
                        </form>
                      )}
                    </div>

                    {/* Built-in Templates */}
                    <div className="space-y-2.5 border-t border-ds-divider pt-5">
                      <div className="studio-section-title">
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
                              onClick={() => onApplyTemplate(tpl)}
                              className="studio-specimen studio-press studio-btn-secondary group w-full flex items-center gap-3 rounded-xl p-2.5 text-left"
                            >
                              <div
                                className="h-14 w-9 shrink-0 rounded-md ring-1 ring-white/20 transition-transform duration-200 studio-ease group-hover:scale-[1.04]"
                                style={bgStyle}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-medium text-ds-text truncate">
                                  {tpl.name}
                                </div>
                                <div className="text-[11px] text-ds-text-label mt-0.5 truncate">
                                  {tpl.subtitle}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Saved Templates */}
                    <div className="space-y-2.5 border-t border-ds-divider pt-5">
                      <div className="flex items-center justify-between">
                        <span className="studio-section-title">
                          Salvos por você
                        </span>
                        <span className="font-ui-mono text-[11px] text-ds-text-label">
                          {customTemplates.length}
                        </span>
                      </div>

                      {customTemplates.length === 0 ? (
                        <p className="text-xs leading-relaxed text-ds-text-label">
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
                                className="studio-specimen group flex items-center gap-2 rounded-xl border border-ds-border-control bg-ds-control p-2 hover:bg-ds-hover hover:border-ds-border-hover transition-colors"
                              >
                                <button
                                  type="button"
                                  onClick={() => onApplyTemplate(tpl)}
                                  className="flex flex-1 items-center gap-2.5 text-left min-w-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-ds-accent rounded-md"
                                >
                                  <div
                                    className="h-11 w-7 shrink-0 rounded ring-1 ring-white/20"
                                    style={bgStyle}
                                  />
                                  <div className="min-w-0">
                                    <div className="text-xs font-medium text-ds-text truncate">
                                      {tpl.name}
                                    </div>
                                    <div className="text-[11px] text-ds-text-label truncate">
                                      {tpl.subtitle}
                                    </div>
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteTemplate(tpl.id)}
                                  aria-label={`Excluir template ${tpl.name}`}
                                  title="Excluir template"
                                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ds-text-metadata hover:bg-ds-danger-bg hover:text-ds-danger-text focus-visible:outline-2 focus-visible:outline-ds-accent transition-colors cursor-pointer"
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
      <p className="text-xs leading-relaxed text-ds-text-label">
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
              className="studio-specimen group flex items-center gap-1 rounded-xl border border-ds-border-control bg-ds-control p-1.5 hover:bg-ds-hover hover:border-ds-border-hover transition-colors cursor-grab active:cursor-grabbing"
            >
              <button
                type="button"
                onClick={() => onInsert(favorite)}
                title={`${name} · Clique ou arraste para a tela`}
                aria-label={`Inserir ${name}`}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-md p-1.5 text-left text-xs text-ds-text focus-visible:outline-2 focus-visible:outline-ds-accent cursor-grab active:cursor-grabbing"
              >
                <Icon size={15} className="shrink-0 text-ds-text-muted" />
                <span className="truncate">{name}</span>
              </button>
              <button
                type="button"
                aria-label={`Remover dos favoritos: ${name}`}
                onClick={async () => setRemoveFailed(!await onRemove(favorite.id))}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ds-text-metadata hover:bg-ds-danger-bg hover:text-ds-danger-text focus-visible:outline-2 focus-visible:outline-ds-accent transition-colors cursor-pointer"
              >
                <Trash2 size={13} />
              </button>
            </li>
          );
        })}
      </ul>
      {removeFailed && <p role="status" className="mt-2 text-xs text-ds-danger-text">O navegador não conseguiu remover o favorito.</p>}
    </>
  );
}
