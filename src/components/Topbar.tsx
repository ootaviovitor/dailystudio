import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  Film,
  Image as ImageIcon,
  LogOut,
  Redo2,
  Smartphone,
  Undo2,
  UserRound,
} from 'lucide-react';
import type { AccountProfile, ZoomMode } from '../types';
import { AppLogo } from './AppLogo';

interface TopbarProps {
  projectName: string;
  onChangeProjectName: (name: string) => void;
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
  isExporting: boolean;
  onExportPng: () => void;
  onExportVideo: () => void;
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
  onChangeProjectName,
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
  isExporting,
  onExportPng,
  onExportVideo,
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

  const currentZoomLabel =
    zoomMode === 'fit'
      ? `Ajustar (${Math.round(effectiveScale * 100)}%)`
      : `${Math.round(zoomMode * 100)}%`;

  return (
    <header className="z-40 flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-[#222226] bg-[#111113] px-3 py-2 select-none sm:min-h-[52px] sm:px-4">
      {/* Left Zone: Brand + Editable Project Name */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#F4F4F5] text-[#191919]">
            <AppLogo className="h-[18px] w-auto" />
          </div>
          <span className="hidden text-sm font-semibold tracking-tight text-[#F4F4F5] whitespace-nowrap md:inline">
            Daily Studio
          </span>
        </div>

        <div className="h-4 w-px bg-[#27272A] shrink-0" />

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
          className="w-28 truncate rounded-md bg-transparent px-2 py-1 text-xs font-medium text-[#E4E4E7] placeholder-[#71717A] border border-transparent hover:border-[#27272A] focus:border-[#52525B] focus:bg-[#18181B] focus:outline-none transition-colors sm:w-40 lg:w-[180px] xl:w-[220px]"
        />
      </div>

      {/* Center Zone: History, Zoom & Safe Area */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="flex items-center gap-0.5 bg-[#18181B] border border-[#222226] rounded-lg p-0.5">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Desfazer (Ctrl+Z)"
            className="flex h-7 w-8 items-center justify-center rounded-md text-[#E4E4E7] hover:bg-[#27272A] disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Undo2 size={14} />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Refazer (Ctrl+Y)"
            className="flex h-7 w-8 items-center justify-center rounded-md text-[#E4E4E7] hover:bg-[#27272A] disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Redo2 size={14} />
          </button>
        </div>

        <div className="h-4 w-px bg-[#27272A] mx-1" />

        {/* Zoom selector */}
        <div className="relative" ref={zoomMenuRef}>
          <button
            type="button"
            onClick={() => setZoomMenuOpen((o) => !o)}
            className="flex h-8 items-center gap-2 rounded-lg bg-[#18181B] border border-[#222226] px-3 text-xs font-medium text-[#E4E4E7] hover:bg-[#222226] transition-colors whitespace-nowrap cursor-pointer"
          >
            <span className="font-ui-mono">{currentZoomLabel}</span>
            <ChevronDown size={13} className="text-[#8E8E93]" />
          </button>

          {zoomMenuOpen && (
            <div className="absolute left-0 top-full mt-1.5 w-44 rounded-lg bg-[#18181B] border border-[#27272A] p-1 shadow-2xl z-40">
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

        <div className="h-4 w-px bg-[#27272A] mx-1" />

        {/* Safe Area Toggle */}
        <button
          type="button"
          onClick={onToggleSafeArea}
          title="Exibir margens seguras do Instagram e WhatsApp"
          className={`flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
            showSafeArea
              ? 'bg-[#F4F4F5] text-[#09090B] border-[#F4F4F5]'
              : 'bg-[#18181B] text-[#D4D4D8] border-[#222226] hover:bg-[#222226] hover:text-[#FFFFFF]'
          }`}
        >
          <Smartphone size={13} />
          <span>Safe Area</span>
        </button>
      </div>

      {/* Right Zone: Primary Export CTA */}
      <div className="relative ml-auto flex shrink-0 items-center gap-2">
        <div ref={accountRef} onKeyDown={(event) => {
          if (event.key === 'Escape' && accountOpen) {
            event.stopPropagation();
            setAccountOpen(false);
            accountButton.current?.focus();
          }
        }}>
          <button type="button" ref={accountButton} aria-expanded={accountOpen}
            aria-label="Conta" title={profile.email ?? 'Conta'}
            onClick={() => setAccountOpen((open) => !open)}
            className="flex h-8 items-center gap-2 rounded-lg border border-zinc-800 bg-[#18181B] px-1.5 text-xs text-zinc-200 hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-zinc-200">
            <span className="grid size-6 shrink-0 place-items-center overflow-hidden rounded-full bg-zinc-700 text-[11px] font-semibold text-zinc-100" aria-hidden="true">
              {profile.image && failedImage !== profile.image ? (
                <img src={profile.image} alt="" referrerPolicy="no-referrer" className="size-full object-cover"
                  onError={() => setFailedImage(profile.image ?? undefined)} />
              ) : profile.email ? profile.email.trim().charAt(0).toLocaleUpperCase('pt-BR') : <UserRound size={13} />}
            </span>
            {profile.email && <span className="hidden max-w-36 truncate lg:inline">{profile.email}</span>}
          </button>
          {accountOpen && (
            <div className="absolute right-0 top-full z-40 mt-1.5 w-60 rounded-lg border border-zinc-700 bg-[#18181B] p-1.5 shadow-xl">
              <p className="break-all px-2.5 py-2 text-xs font-medium text-zinc-100">{profile.email || 'Conta'}</p>
              <div className="my-1 h-px bg-zinc-800" />
              <button type="button" disabled={signingOut} onClick={() => void onSignOut()}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-zinc-200 hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-zinc-200 disabled:opacity-50">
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
            className="flex h-8 items-center gap-2 rounded-lg bg-[#F4F4F5] px-4 text-xs font-semibold text-[#09090B] hover:bg-white disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download size={14} strokeWidth={2.2} />
            <span>Exportar</span>
            <ChevronDown size={13} />
          </button>

          {exportMenuOpen && (
            <div className="absolute right-0 top-full mt-1.5 w-64 rounded-xl bg-[#18181B] border border-[#27272A] p-1.5 shadow-2xl z-40">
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
                    Alta definição · 1080×1920 px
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
                      ? 'Vídeo de fundo + camadas em 1080×1920'
                      : 'Envie um vídeo no fundo para ativar'}
                  </div>
                </div>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
