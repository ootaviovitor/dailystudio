import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  Film,
  FolderArchive,
  FolderOpen,
  Image as ImageIcon,
  LogOut,
  Redo2,
  Smartphone,
  Undo2,
  UserRound,
} from 'lucide-react';
import type { AccountProfile, ProjectFormatId, ZoomMode } from '../types';
import { getFormat, getFormatDimensionsLabel } from '../formats';
import { AppLogo } from './AppLogo';

interface TopbarProps {
  projectName: string;
  formatId: ProjectFormatId;
  onChangeProjectName: (name: string) => void;
  onOpenProjects: () => void;
  syncLabel: string;
  syncTone: 'ok' | 'saving' | 'offline' | 'warning' | 'error';
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  zoomMode: ZoomMode;
  effectiveScale: number;
  onChangeZoom: (mode: ZoomMode) => void;
  showSafeArea: boolean;
  onToggleSafeArea: () => void;
  hasVideoBackground: boolean;
  screenCount: number;
  hasAnyVideoScreen: boolean;
  isExporting: boolean;
  onExportPng: () => void;
  onExportVideo: () => void;
  onExportBatchAuto: () => void;
  onExportBatchPng: () => void;
  profile: AccountProfile;
  onSignOut: () => Promise<void>;
  signingOut: boolean;
  signOutError?: string;
}

const ZOOM_OPTIONS: { label: string; value: ZoomMode }[] = [
  { label: 'Ajustar à tela', value: 'fit' },
  { label: '50%', value: 0.5 },
  { label: '75%', value: 0.75 },
  { label: '100%', value: 1 },
];

export const Topbar: React.FC<TopbarProps> = ({
  projectName,
  formatId,
  onChangeProjectName,
  onOpenProjects,
  syncLabel,
  syncTone,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  zoomMode,
  effectiveScale,
  onChangeZoom,
  showSafeArea,
  onToggleSafeArea,
  hasVideoBackground,
  screenCount,
  hasAnyVideoScreen,
  isExporting,
  onExportPng,
  onExportVideo,
  onExportBatchAuto,
  onExportBatchPng,
  profile,
  onSignOut,
  signingOut,
  signOutError,
}) => {
  const [nameDraft, setNameDraft] = useState(projectName);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [failedImage, setFailedImage] = useState<string>();
  const exportButtonRef = useRef<HTMLButtonElement>(null);
  const zoomButtonRef = useRef<HTMLButtonElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const zoomMenuRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const accountButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setNameDraft(projectName);
  }, [projectName]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
      if (zoomMenuRef.current && !zoomMenuRef.current.contains(e.target as Node)) {
        setZoomMenuOpen(false);
      }
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) setAccountOpen(false);
    };
    window.addEventListener('mousedown', handleOutsideClick);
    return () => window.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const commitProjectName = () => {
    const trimmed = nameDraft.trim() || 'Sem título';
    setNameDraft(trimmed);
    if (trimmed !== projectName) {
      onChangeProjectName(trimmed);
    }
  };

  const dimensionsLabel = getFormatDimensionsLabel(formatId);
  const format = getFormat(formatId);
  const currentZoomLabel =
    zoomMode === 'fit'
      ? `${Math.round(effectiveScale * 100)}%`
      : `${Math.round(zoomMode * 100)}%`;

  const syncDotClass =
    syncTone === 'error'
      ? 'bg-[#FCA5A5]'
      : syncTone === 'warning' || syncTone === 'offline'
        ? 'bg-amber-300'
        : syncTone === 'saving'
          ? 'bg-[#D4D4D8] animate-pulse'
          : 'bg-emerald-400/80';

  return (
    <header className="z-40 flex h-[52px] shrink-0 items-center justify-between gap-3 border-b border-ds-divider bg-ds-panel px-3 select-none sm:px-4">
      {/* Left Zone: Brand + Project Name + Sync Indicator */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex h-7 w-7 items-center justify-center rounded-md border border-ds-border-subtle bg-ds-control text-ds-text">
            <AppLogo className="h-[18px] w-auto" />
          </div>
          <h1 className="hidden text-sm font-semibold tracking-tight text-ds-text whitespace-nowrap lg:block m-0">
            Daily Studio
          </h1>
        </div>

        <span className="hidden text-ds-border-control lg:inline" aria-hidden="true">/</span>

        <input
          type="text"
          value={nameDraft}
          onChange={(e) => setNameDraft(e.target.value)}
          onBlur={commitProjectName}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              (e.target as HTMLInputElement).blur();
            }
          }}
          aria-label="Nome do projeto"
          title="Clique para renomear o projeto"
          className="studio-input w-28 truncate rounded-md px-2.5 py-1 text-xs font-medium sm:w-40 lg:w-[176px]"
        />

        <span
          title={`${format.label} · ${format.width}×${format.height}`}
          className="hidden shrink-0 rounded-md border border-ds-divider bg-ds-well px-2 py-0.5 font-ui-mono text-[10px] text-ds-text-label sm:inline"
        >
          {format.aspectLabel}
        </span>

        <button
          type="button"
          onClick={onOpenProjects}
          title="Abrir biblioteca de projetos"
          className="studio-press studio-btn-secondary flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs"
        >
          <FolderOpen size={13} aria-hidden="true" />
          <span>Projetos</span>
        </button>

        <span
          role="status"
          title={syncLabel}
          className="inline-flex items-center gap-1.5 text-[11px] text-ds-text-label shrink-0"
        >
          <span className={`h-2 w-2 rounded-full ${syncDotClass}`} aria-hidden="true" />
          <span className="hidden xl:inline">{syncLabel}</span>
        </span>
      </div>

      {/* Center Zone: Canvas Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="flex items-center rounded-lg border border-ds-border-control bg-ds-control p-0.5">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Desfazer"
            title="Desfazer (Ctrl+Z)"
            className="studio-press flex h-7 w-7 items-center justify-center rounded-md text-ds-text-secondary hover:bg-ds-hover hover:text-white disabled:text-ds-text-dimmed disabled:opacity-60 disabled:hover:bg-transparent cursor-pointer disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-ds-accent"
          >
            <Undo2 size={14} />
          </button>
          <div className="mx-0.5 h-4 w-px bg-ds-border-subtle" aria-hidden="true" />
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Refazer"
            title="Refazer (Ctrl+Y)"
            className="studio-press flex h-7 w-7 items-center justify-center rounded-md text-ds-text-secondary hover:bg-ds-hover hover:text-white disabled:text-ds-text-dimmed disabled:opacity-60 disabled:hover:bg-transparent cursor-pointer disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-ds-accent"
          >
            <Redo2 size={14} />
          </button>
        </div>

        {/* Zoom selector */}
        <div
          className="relative"
          ref={zoomMenuRef}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && zoomMenuOpen) {
              event.stopPropagation();
              setZoomMenuOpen(false);
              zoomButtonRef.current?.focus();
            }
          }}
        >
          <button
            ref={zoomButtonRef}
            type="button"
            onClick={() => setZoomMenuOpen((o) => !o)}
            aria-expanded={zoomMenuOpen}
            title={zoomMode === 'fit' ? 'Zoom ajustado à tela' : 'Nível de zoom'}
            className="studio-press studio-btn-secondary flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs whitespace-nowrap"
          >
            <span className="font-ui-mono">{currentZoomLabel}</span>
            <ChevronDown size={13} className={`text-ds-text-label transition-transform duration-200 studio-ease ${zoomMenuOpen ? 'rotate-180' : ''}`} />
          </button>

          {zoomMenuOpen && (
            <div className="studio-popover-left studio-popover-surface absolute left-0 top-full mt-1.5 w-44 rounded-lg p-1 z-40">
              {ZOOM_OPTIONS.map((opt) => {
                const isActive = zoomMode === opt.value;
                return (
                  <button
                    key={String(opt.value)}
                    type="button"
                    onClick={() => {
                      onChangeZoom(opt.value);
                      setZoomMenuOpen(false);
                      zoomButtonRef.current?.focus();
                    }}
                    className={`w-full flex items-center justify-between rounded-md px-2.5 py-1.5 text-xs transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ds-accent ${
                      isActive
                        ? 'border border-ds-accent-border bg-ds-accent-bg text-ds-text font-medium'
                        : 'border border-transparent text-ds-text-label hover:bg-ds-hover hover:text-white'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {isActive && <span className="text-[10px] font-semibold text-ds-accent">Ativo</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Safe Area Toggle (story/status only) */}
        {formatId === 'story' && (
          <button
            type="button"
            onClick={onToggleSafeArea}
            aria-pressed={showSafeArea}
            title="Exibir margens seguras do Instagram e WhatsApp"
            className={`studio-press flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-accent ${
              showSafeArea
                ? 'border-ds-accent-border bg-ds-accent-bg text-ds-accent hover:text-white'
                : 'border-ds-border-control bg-ds-control text-ds-text-secondary hover:bg-ds-hover hover:border-ds-border-hover hover:text-white'
            }`}
          >
            <Smartphone size={13} />
            <span className="hidden sm:inline">Safe Area</span>
          </button>
        )}
      </div>

      {/* Right Zone: Account Avatar + Solitary Primary Export CTA */}
      <div className="relative flex shrink-0 items-center gap-2.5">
        <div ref={accountRef} onKeyDown={(event) => {
          if (event.key === 'Escape' && accountOpen) {
            event.stopPropagation();
            setAccountOpen(false);
            accountButton.current?.focus();
          }
        }}>
          <button
            type="button"
            ref={accountButton}
            aria-expanded={accountOpen}
            aria-label="Conta"
            title={profile.email ?? 'Conta'}
            onClick={() => setAccountOpen((open) => !open)}
            className="studio-press grid size-8 place-items-center overflow-hidden rounded-full bg-ds-control text-xs font-semibold text-ds-text-secondary ring-1 ring-inset ring-ds-border-control hover:bg-ds-hover hover:ring-ds-border-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-accent cursor-pointer"
          >
            {profile.image && failedImage !== profile.image ? (
              <img
                src={profile.image}
                alt=""
                referrerPolicy="no-referrer"
                className="size-full object-cover"
                onError={() => setFailedImage(profile.image ?? undefined)}
              />
            ) : profile.email ? (
              profile.email.trim().charAt(0).toLocaleUpperCase('pt-BR')
            ) : (
              <UserRound size={14} />
            )}
          </button>
          {accountOpen && (
            <div className="studio-popover studio-popover-surface absolute right-0 top-full z-40 mt-1.5 w-60 rounded-lg p-1.5">
              <div className="px-2.5 py-2">
                <p className="break-all text-xs font-medium text-ds-text">{profile.email || 'Conta'}</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ds-text-label">
                  <span className={`h-1.5 w-1.5 rounded-full ${syncDotClass}`} aria-hidden="true" />
                  <span>{syncLabel}</span>
                </p>
              </div>
              <div className="my-1 h-px bg-ds-divider" />
              <button
                type="button"
                disabled={signingOut}
                onClick={() => void onSignOut()}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-ds-text-secondary hover:bg-ds-hover hover:text-white focus-visible:outline-2 focus-visible:outline-ds-accent disabled:opacity-50 cursor-pointer"
              >
                <LogOut size={14} aria-hidden="true" /> {signingOut ? 'Saindo…' : 'Sair'}
              </button>
            </div>
          )}
          {signOutError && (
            <p role="alert" className="absolute right-0 top-full z-50 mt-1.5 w-60 rounded-lg border border-ds-danger-border bg-ds-danger-bg p-2.5 text-xs text-ds-danger-text">
              {signOutError}
            </p>
          )}
        </div>
        <div
          className="relative"
          ref={exportMenuRef}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && exportMenuOpen) {
              event.stopPropagation();
              setExportMenuOpen(false);
              exportButtonRef.current?.focus();
            }
          }}
        >
          <button
            ref={exportButtonRef}
            type="button"
            disabled={isExporting}
            aria-expanded={exportMenuOpen}
            onClick={() => setExportMenuOpen((o) => !o)}
            className="studio-press studio-btn-primary flex h-8 items-center gap-2 rounded-lg px-4 text-xs disabled:opacity-50 whitespace-nowrap"
          >
            <Download size={14} strokeWidth={2.2} />
            <span>Exportar</span>
            <ChevronDown size={13} className={`transition-transform duration-200 studio-ease ${exportMenuOpen ? 'rotate-180' : ''}`} />
          </button>

          {exportMenuOpen && (
            <div className="studio-popover studio-popover-surface absolute right-0 top-full mt-1.5 w-64 rounded-xl p-1.5 z-40">
              <button
                type="button"
                onClick={() => {
                  setExportMenuOpen(false);
                  onExportPng();
                }}
                className="w-full flex items-start gap-3 rounded-lg p-2.5 text-left hover:bg-ds-hover focus-visible:outline-2 focus-visible:outline-ds-accent transition-colors cursor-pointer"
              >
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-ds-border-subtle bg-ds-control text-ds-text">
                  <ImageIcon size={14} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-ds-text">
                    Exportar Imagem (PNG)
                  </div>
                  <div className="text-[11px] text-ds-text-label mt-0.5">
                    Alta definição · {dimensionsLabel} px
                  </div>
                </div>
              </button>

              <div className="my-1 h-px bg-ds-divider" />

              <button
                type="button"
                disabled={!hasVideoBackground}
                onClick={() => {
                  setExportMenuOpen(false);
                  onExportVideo();
                }}
                className="w-full flex items-start gap-3 rounded-lg p-2.5 text-left hover:bg-ds-hover focus-visible:outline-2 focus-visible:outline-ds-accent disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <div className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-ds-border-subtle bg-ds-control ${hasVideoBackground ? 'text-ds-text' : 'text-ds-text-dimmed'}`}>
                  <Film size={14} />
                </div>
                <div className="min-w-0">
                  <div className={`text-xs font-semibold ${hasVideoBackground ? 'text-ds-text' : 'text-ds-text-dimmed'}`}>
                    Exportar Vídeo (MP4 / WebM)
                  </div>
                  <div className={`text-[11px] mt-0.5 ${hasVideoBackground ? 'text-ds-text-label' : 'text-ds-text-metadata'}`}>
                    {hasVideoBackground
                      ? `Vídeo de fundo + camadas em ${dimensionsLabel}`
                      : 'Envie um vídeo no fundo para ativar'}
                  </div>
                </div>
              </button>

              {screenCount > 1 && (
                <>
                  <div className="my-1.5 h-px bg-ds-divider" />
                  <div className="px-2.5 pt-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ds-text-metadata">
                    Projeto completo ({screenCount} telas)
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      onExportBatchAuto();
                    }}
                    className="w-full flex items-start gap-3 rounded-lg p-2.5 text-left hover:bg-ds-hover focus-visible:outline-2 focus-visible:outline-ds-accent transition-colors cursor-pointer"
                  >
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-ds-border-subtle bg-ds-control text-ds-text">
                      <FolderArchive size={14} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-ds-text">
                        Exportar Projeto (.zip)
                      </div>
                      <div className="text-[11px] text-ds-text-label mt-0.5">
                        {hasAnyVideoScreen
                          ? 'Vídeos em MP4 e imagens em PNG'
                          : `${screenCount} telas em PNG · ${dimensionsLabel} px`}
                      </div>
                    </div>
                  </button>

                  {hasAnyVideoScreen && (
                    <button
                      type="button"
                      onClick={() => {
                        setExportMenuOpen(false);
                        onExportBatchPng();
                      }}
                      className="w-full flex items-start gap-3 rounded-lg p-2.5 text-left hover:bg-ds-hover focus-visible:outline-2 focus-visible:outline-ds-accent transition-colors cursor-pointer"
                    >
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-ds-border-subtle bg-ds-control text-ds-text">
                        <ImageIcon size={14} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-ds-text">
                          Exportar Todas em PNG (.zip)
                        </div>
                        <div className="text-[11px] text-ds-text-label mt-0.5">
                          Imagens estáticas · {dimensionsLabel} px
                        </div>
                      </div>
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
