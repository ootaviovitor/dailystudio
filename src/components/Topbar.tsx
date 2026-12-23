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
    <header className="z-40 flex h-[52px] shrink-0 items-center justify-between gap-3 border-b border-[#1F1F23] bg-[#111113] px-3 select-none sm:px-4">
      {/* Left Zone: Brand + Project Name + Quiet Sync Indicator */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#F4F4F5] text-[#191919]">
            <AppLogo className="h-[18px] w-auto" />
          </div>
          <span className="hidden text-sm font-semibold tracking-tight text-[#F4F4F5] whitespace-nowrap lg:inline">
            Daily Studio
          </span>
        </div>

        <span className="hidden text-[#3F3F46] lg:inline" aria-hidden="true">/</span>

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
          className="w-28 truncate rounded-md bg-transparent px-2 py-1 text-xs font-medium text-[#E4E4E7] placeholder-[#8E8E93] border border-transparent hover:bg-[#18181B] focus:border-[#3F3F46] focus:bg-[#18181B] focus:outline-none transition-colors sm:w-40 lg:w-[176px]"
        />

        <span
          title={`${format.label} · ${format.width}×${format.height}`}
          className="hidden shrink-0 rounded-full border border-[#27272A] bg-[#18181B] px-2 py-0.5 font-ui-mono text-[10px] text-[#A1A1AA] sm:inline"
        >
          {format.aspectLabel}
        </span>

        <button
          type="button"
          onClick={onOpenProjects}
          title="Abrir biblioteca de projetos"
          className="studio-press flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[#27272A] px-2.5 text-xs font-medium text-[#D4D4D8] hover:bg-[#1E1E22] hover:text-[#FFFFFF] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E4E4E7]"
        >
          <FolderOpen size={13} aria-hidden="true" />
          <span>Projetos</span>
        </button>

        <span
          role="status"
          title={syncLabel}
          className="hidden items-center gap-1.5 text-[11px] text-[#8E8E93] xl:inline-flex shrink-0"
        >
          <span className={`h-1.5 w-1.5 rounded-full ${syncDotClass}`} aria-hidden="true" />
          <span>{syncLabel}</span>
        </span>
      </div>

      {/* Center Zone: Lightweight Canvas Controls */}
      <div className="flex items-center gap-1 shrink-0">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Desfazer"
            title="Desfazer (Ctrl+Z)"
            className="studio-press flex h-8 w-8 items-center justify-center rounded-lg text-[#D4D4D8] hover:bg-[#1E1E22] hover:text-[#FFFFFF] disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-[#E4E4E7]"
          >
            <Undo2 size={14} />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Refazer"
            title="Refazer (Ctrl+Y)"
            className="studio-press flex h-8 w-8 items-center justify-center rounded-lg text-[#D4D4D8] hover:bg-[#1E1E22] hover:text-[#FFFFFF] disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-[#E4E4E7]"
          >
            <Redo2 size={14} />
          </button>
        </div>

        <div className="mx-1.5 h-4 w-px bg-[#222226]" aria-hidden="true" />

        {/* Zoom selector */}
        <div className="relative" ref={zoomMenuRef}>
          <button
            type="button"
            onClick={() => setZoomMenuOpen((o) => !o)}
            aria-expanded={zoomMenuOpen}
            title={zoomMode === 'fit' ? 'Zoom ajustado à tela' : 'Nível de zoom'}
            className="studio-press flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[#D4D4D8] hover:bg-[#1E1E22] hover:text-[#FFFFFF] whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E4E4E7]"
          >
            <span className="font-ui-mono">{currentZoomLabel}</span>
            <ChevronDown size={13} className={`text-[#8E8E93] transition-transform duration-200 studio-ease ${zoomMenuOpen ? 'rotate-180' : ''}`} />
          </button>

          {zoomMenuOpen && (
            <div className="studio-popover-left absolute left-0 top-full mt-1.5 w-44 rounded-lg bg-[#18181B] border border-[#27272A] p-1 shadow-2xl z-40">
              {ZOOM_OPTIONS.map((opt) => {
                const isActive = zoomMode === opt.value;
                return (
                  <button
                    key={String(opt.value)}
                    type="button"
                    onClick={() => {
                      onChangeZoom(opt.value);
                      setZoomMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between rounded-md px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#27272A] text-[#FFFFFF] font-medium'
                        : 'text-[#A1A1AA] hover:bg-[#222226] hover:text-[#F4F4F5]'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {isActive && <span className="text-[10px] text-[#E4E4E7]">Ativo</span>}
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
            className={`studio-press flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E4E4E7] ${
              showSafeArea
                ? 'bg-[#F4F4F5] text-[#09090B]'
                : 'text-[#A1A1AA] hover:bg-[#1E1E22] hover:text-[#F4F4F5]'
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
            className="studio-press grid size-8 place-items-center overflow-hidden rounded-full bg-[#222226] text-xs font-semibold text-[#E4E4E7] ring-1 ring-inset ring-[#2E2E34] hover:bg-[#27272A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E4E4E7] cursor-pointer"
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
            <div className="studio-popover absolute right-0 top-full z-40 mt-1.5 w-60 rounded-lg border border-[#27272A] bg-[#18181B] p-1.5 shadow-2xl">
              <div className="px-2.5 py-2">
                <p className="break-all text-xs font-medium text-[#F4F4F5]">{profile.email || 'Conta'}</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#8E8E93]">
                  <span className={`h-1.5 w-1.5 rounded-full ${syncDotClass}`} aria-hidden="true" />
                  <span>{syncLabel}</span>
                </p>
              </div>
              <div className="my-1 h-px bg-[#27272A]" />
              <button
                type="button"
                disabled={signingOut}
                onClick={() => void onSignOut()}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-[#E4E4E7] hover:bg-[#222226] focus-visible:outline-2 focus-visible:outline-[#E4E4E7] disabled:opacity-50 cursor-pointer"
              >
                <LogOut size={14} aria-hidden="true" /> {signingOut ? 'Saindo…' : 'Sair'}
              </button>
            </div>
          )}
          {signOutError && (
            <p role="alert" className="absolute right-0 top-full z-50 mt-1.5 w-60 rounded-lg border border-[#4C1D24] bg-[#1F1215] p-2.5 text-xs text-[#FCA5A5]">
              {signOutError}
            </p>
          )}
        </div>
        <div className="relative" ref={exportMenuRef}>
          <button
            type="button"
            disabled={isExporting}
            aria-expanded={exportMenuOpen}
            onClick={() => setExportMenuOpen((o) => !o)}
            className="studio-press flex h-8 items-center gap-2 rounded-lg bg-[#F4F4F5] px-4 text-xs font-semibold text-[#09090B] hover:bg-white disabled:opacity-50 whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E4E4E7]"
          >
            <Download size={14} strokeWidth={2.2} />
            <span>Exportar</span>
            <ChevronDown size={13} className={`transition-transform duration-200 studio-ease ${exportMenuOpen ? 'rotate-180' : ''}`} />
          </button>

          {exportMenuOpen && (
            <div className="studio-popover absolute right-0 top-full mt-1.5 w-64 rounded-xl bg-[#18181B] border border-[#27272A] p-1.5 shadow-2xl z-40">
              <button
                type="button"
                onClick={() => {
                  setExportMenuOpen(false);
                  onExportPng();
                }}
                className="w-full flex items-start gap-3 rounded-lg p-2.5 text-left hover:bg-[#242429] transition-colors cursor-pointer"
              >
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#27272A] text-[#F4F4F5]">
                  <ImageIcon size={14} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#F4F4F5]">
                    Exportar Imagem (PNG)
                  </div>
                  <div className="text-[11px] text-[#8E8E93] mt-0.5">
                    Alta definição · {dimensionsLabel} px
                  </div>
                </div>
              </button>

              <div className="my-1 h-px bg-[#27272A]" />

              <button
                type="button"
                disabled={!hasVideoBackground}
                onClick={() => {
                  setExportMenuOpen(false);
                  onExportVideo();
                }}
                className="w-full flex items-start gap-3 rounded-lg p-2.5 text-left hover:bg-[#242429] disabled:opacity-45 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#27272A] text-[#F4F4F5]">
                  <Film size={14} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#F4F4F5]">
                    Exportar Vídeo (MP4 / WebM)
                  </div>
                  <div className="text-[11px] text-[#8E8E93] mt-0.5">
                    {hasVideoBackground
                      ? `Vídeo de fundo + camadas em ${dimensionsLabel}`
                      : 'Envie um vídeo no fundo para ativar'}
                  </div>
                </div>
              </button>

              {screenCount > 1 && (
                <>
                  <div className="my-1.5 h-px bg-[#27272A]" />
                  <div className="px-2.5 pt-1 pb-1 text-[10px] font-medium uppercase tracking-wider text-[#71717A]">
                    Projeto completo ({screenCount} telas)
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      onExportBatchAuto();
                    }}
                    className="w-full flex items-start gap-3 rounded-lg p-2.5 text-left hover:bg-[#242429] transition-colors cursor-pointer"
                  >
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#27272A] text-[#F4F4F5]">
                      <FolderArchive size={14} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#F4F4F5]">
                        Exportar Projeto (.zip)
                      </div>
                      <div className="text-[11px] text-[#8E8E93] mt-0.5">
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
                      className="w-full flex items-start gap-3 rounded-lg p-2.5 text-left hover:bg-[#242429] transition-colors cursor-pointer"
                    >
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#27272A] text-[#F4F4F5]">
                        <ImageIcon size={14} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#F4F4F5]">
                          Exportar Todas em PNG (.zip)
                        </div>
                        <div className="text-[11px] text-[#8E8E93] mt-0.5">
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
