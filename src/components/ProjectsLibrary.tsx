import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AlertTriangle, Archive, ArchiveRestore, ArrowLeft, ArrowRightLeft, ChevronDown, Copy, ExternalLink,
  FolderPlus, Info, LayoutGrid, LoaderCircle, LogOut, MoreHorizontal, Pencil, Plus, Search, Trash2,
  UserRound, X,
} from 'lucide-react';
import { PROJECT_FORMAT_LIST, getFormat, type ProjectFormatId } from '../formats';
import type { AccountProfile } from '../types';
import {
  copyProjectName, libraryProjects, type LibraryProject, type WorkspaceNotice,
} from '../store/workspaceData';
import type { WorkspaceController } from '../store/useWorkspace';
import { AppLogo } from './AppLogo';
import { ProjectThumbnail } from './ProjectThumbnail';
import {
  ConvertProjectDialog, DeleteProjectDialog, NewProjectDialog, RenameProjectDialog,
} from './ProjectDialogs';

interface ProjectsLibraryProps {
  account: string;
  workspace: WorkspaceController;
  profile: AccountProfile;
  offline: boolean;
  canClose: boolean;
  onClose: () => void;
  onSignOut: () => Promise<void>;
  signingOut: boolean;
  signOutError?: string;
}

type FormatFilter = 'all' | ProjectFormatId;
type LibraryView = 'active' | 'archived';
type DialogState =
  | { kind: 'new' }
  | { kind: 'rename' | 'convert' | 'delete'; project: LibraryProject };

const dateFormatter = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const relativeFormatter = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'always' });

function fold(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
}

function relativeTime(timestamp: number, now: number): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return 'sem data';
  const elapsed = Math.max(0, now - timestamp);
  const seconds = Math.floor(elapsed / 1000);
  if (seconds < 45) return 'agora mesmo';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return relativeFormatter.format(-minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return relativeFormatter.format(-hours, 'hour');
  const days = Math.floor(hours / 24);
  if (days < 30) return relativeFormatter.format(-days, 'day');
  const months = Math.floor(days / 30);
  if (months < 12) return relativeFormatter.format(-months, 'month');
  return relativeFormatter.format(-Math.floor(months / 12), 'year');
}

function formatExactDate(timestamp: number): string {
  return Number.isFinite(timestamp) && timestamp > 0 ? dateFormatter.format(timestamp) : 'Data desconhecida';
}

function isNoticeRecoverable(notice: WorkspaceNotice, workspace: WorkspaceController): boolean {
  return Boolean(notice.recoveryProjectId
    && workspace.data.recoveries.some((recovery) => recovery.projectId === notice.recoveryProjectId));
}

export function ProjectsLibrary({
  account,
  workspace,
  profile,
  offline,
  canClose,
  onClose,
  onSignOut,
  signingOut,
  signOutError,
}: ProjectsLibraryProps) {
  const { data } = workspace;
  const [query, setQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState<FormatFilter>('all');
  const [view, setView] = useState<LibraryView>('active');
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [failedImage, setFailedImage] = useState<string>();
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'info' | 'warning' | 'error'; message: string } | null>(null);
  const accountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!accountOpen) return;
    const onMouseDown = (event: MouseEvent) => {
      if (accountRef.current && !accountRef.current.contains(event.target as Node)) setAccountOpen(false);
    };
    window.addEventListener('mousedown', onMouseDown);
    return () => window.removeEventListener('mousedown', onMouseDown);
  }, [accountOpen]);

  const allProjects = useMemo(() => libraryProjects(data), [data]);
  const openDialogProjectId = dialog && dialog.kind !== 'new' ? dialog.project.id : null;
  useEffect(() => {
    if (openDialogProjectId && !allProjects.some((project) => project.id === openDialogProjectId)) {
      setDialog(null);
    }
  }, [allProjects, openDialogProjectId]);
  const activeCount = allProjects.filter((project) => project.archivedAt === null).length;
  const archivedCount = allProjects.length - activeCount;
  const viewProjects = allProjects.filter((project) =>
    view === 'active' ? project.archivedAt === null : project.archivedAt !== null);
  const hasFilters = query.trim().length > 0 || formatFilter !== 'all';
  const visibleProjects = viewProjects
    .filter((project) => formatFilter === 'all' || project.formatId === formatFilter)
    .filter((project) => !query.trim() || fold(project.name).includes(fold(query.trim())))
    .sort((left, right) => right.updatedAt - left.updatedAt || left.name.localeCompare(right.name, 'pt-BR'));

  const pendingDrafts = Object.values(data.projects).filter((entry) => entry.draft || entry.conflict).length;
  const hasPending = pendingDrafts > 0 || data.pendingDeletions.length > 0 || data.pending.length > 0;
  const syncState = workspace.storageError
    ? { label: 'Falha ao salvar', tone: 'error' as const }
    : workspace.localWrites
      ? { label: 'Salvando…', tone: 'saving' as const }
      : offline
        ? { label: 'Offline', tone: 'offline' as const }
        : workspace.syncError
          ? { label: 'Sync pendente', tone: 'warning' as const }
          : workspace.hasSynced && !hasPending
            ? { label: 'Sincronizado', tone: 'ok' as const }
            : { label: 'Salvo localmente', tone: 'ok' as const };
  const syncDotClass = syncState.tone === 'error'
    ? 'bg-[#FCA5A5]'
    : syncState.tone === 'warning' || syncState.tone === 'offline'
      ? 'bg-amber-300'
      : syncState.tone === 'saving'
        ? 'bg-[#D4D4D8] animate-pulse'
        : 'bg-emerald-400/80';

  async function openProject(project: LibraryProject) {
    if (busyAction) return;
    setMenuOpenId(null);
    setBusyAction(`open:${project.id}`);
    setFeedback(null);
    try {
      const opened = await workspace.openProject(project.id);
      if (opened) onClose();
      else {
        setFeedback({
          tone: 'error',
          message: 'Não foi possível abrir o projeto. Ele pode ter sido arquivado ou excluído em outra sessão, ou a conexão está indisponível.',
        });
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function restoreProject(project: LibraryProject) {
    if (busyAction) return;
    setMenuOpenId(null);
    setBusyAction(`restore:${project.id}`);
    setFeedback(null);
    try {
      const restored = await workspace.restoreProject(project.id);
      if (!restored) {
        setFeedback({ tone: 'error', message: 'Não foi possível restaurar o projeto. Confira a conexão e tente novamente.' });
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function archiveProject(project: LibraryProject) {
    if (busyAction) return;
    setMenuOpenId(null);
    setBusyAction(`archive:${project.id}`);
    setFeedback(null);
    try {
      const archived = await workspace.archiveProject(project.id);
      if (!archived) {
        setFeedback({ tone: 'error', message: 'Não foi possível arquivar o projeto. Confira a conexão e tente novamente.' });
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function duplicateProject(project: LibraryProject) {
    if (busyAction) return;
    setMenuOpenId(null);
    setBusyAction(`duplicate:${project.id}`);
    setFeedback(null);
    try {
      const result = await workspace.duplicateProject(project.id);
      if (!result.projectId) {
        setFeedback({ tone: 'error', message: 'Não foi possível duplicar o projeto. Se ele veio da conta, conecte-se e tente novamente.' });
      } else if (result.missingMediaIds.length > 0) {
        setFeedback({
          tone: 'warning',
          message: `A cópia foi criada, mas ${result.missingMediaIds.length} ${result.missingMediaIds.length === 1 ? 'referência de mídia está ausente' : 'referências de mídia estão ausentes'} neste navegador. Abra a cópia para selecionar o arquivo.`,
        });
      } else {
        const copy = allProjects.find((entry) => entry.id === result.projectId);
        setFeedback({
          tone: 'info',
          message: `Cópia ativa “${copy?.name ?? copyProjectName(project.name)}” criada na lista de projetos ativos.`,
        });
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function createProject(name: string, formatId: ProjectFormatId): Promise<boolean> {
    setFeedback(null);
    const projectId = await workspace.createProject(name, formatId);
    if (!projectId) return false;
    onClose();
    return true;
  }

  async function convertProject(projectId: string, formatId: ProjectFormatId): Promise<boolean> {
    setFeedback(null);
    const result = await workspace.convertProject(projectId, formatId);
    if (!result.projectId) return false;
    onClose();
    return true;
  }

  async function recoverProject(notice: WorkspaceNotice) {
    if (!notice.recoveryProjectId || busyAction) return;
    setBusyAction(`recover:${notice.recoveryProjectId}`);
    setFeedback(null);
    try {
      const result = await workspace.recoverDeletedProject(notice.recoveryProjectId);
      if (!result.projectId) {
        setFeedback({ tone: 'error', message: 'Não foi possível recuperar a edição local. Tente novamente.' });
      } else {
        onClose();
      }
    } finally {
      setBusyAction(null);
    }
  }

  function clearFilters() {
    setQuery('');
    setFormatFilter('all');
  }

  const formatFilterLabel = formatFilter === 'all' ? '' : ` · ${getFormat(formatFilter).aspectLabel}`;
  const dialogProject = dialog && dialog.kind !== 'new' ? dialog.project : null;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#09090B] text-[#F4F4F5]">
      <header className="relative z-30 flex h-[52px] shrink-0 items-center justify-between gap-3 border-b border-[#1F1F23] bg-[#111113] px-3 select-none sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#F4F4F5] text-[#191919]">
              <AppLogo className="h-[18px] w-auto" />
            </div>
            <span className="hidden text-sm font-semibold tracking-tight text-[#F4F4F5] whitespace-nowrap sm:inline">
              Daily Studio
            </span>
          </div>
          <span className="hidden text-[#3F3F46] sm:inline" aria-hidden="true">/</span>
          <h1 className="truncate text-sm font-semibold tracking-tight text-[#F4F4F5]">Projetos</h1>
          <span className="hidden rounded-full border border-[#27272A] bg-[#18181B] px-2 py-0.5 font-ui-mono text-[10px] text-[#A1A1AA] md:inline">
            {activeCount} {activeCount === 1 ? 'ativo' : 'ativos'}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <span role="status" title={syncState.label} className="hidden items-center gap-1.5 text-[11px] text-[#8E8E93] lg:inline-flex">
            <span className={`h-1.5 w-1.5 rounded-full ${syncDotClass}`} aria-hidden="true" />
            <span>{syncState.label}</span>
          </span>
          {canClose && (
            <button
              type="button"
              onClick={onClose}
              className="studio-press inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#27272A] px-2.5 text-xs font-medium text-[#D4D4D8] hover:bg-[#1F1F23] hover:text-white cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E4E4E7]"
            >
              <ArrowLeft size={13} aria-hidden="true" />
              <span className="hidden md:inline">Voltar ao editor</span>
              <span className="md:hidden">Editor</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => { setMenuOpenId(null); setDialog({ kind: 'new' }); }}
            className="studio-press inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#F4F4F5] px-3 text-xs font-semibold text-[#09090B] hover:bg-white cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E4E4E7]"
          >
            <Plus size={14} strokeWidth={2.4} aria-hidden="true" />
            <span>Novo projeto</span>
          </button>
          <div className="relative" ref={accountRef}>
            <button
              type="button"
              aria-expanded={accountOpen}
              aria-label="Conta"
              title={profile.email ?? 'Conta'}
              onClick={() => setAccountOpen((open) => !open)}
              className="studio-press grid size-8 place-items-center overflow-hidden rounded-full bg-[#222226] text-xs font-semibold text-[#E4E4E7] ring-1 ring-inset ring-[#2E2E34] hover:bg-[#27272A] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E4E4E7]"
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
                    <span>{syncState.label}</span>
                  </p>
                </div>
                <div className="my-1 h-px bg-[#27272A]" />
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={() => void onSignOut()}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-[#E4E4E7] hover:bg-[#222226] disabled:opacity-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E4E4E7]"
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
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 sm:py-7 lg:px-8">
          <div className="space-y-2.5">
            {workspace.storageError && (
              <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-[#4C1D24] bg-[#1F1215] px-4 py-3 text-xs text-[#FCA5A5]">
                <span>Falha no salvamento neste navegador. Suas alterações podem não persistir.</span>
                <button type="button" className="font-medium underline underline-offset-4 hover:text-white cursor-pointer" onClick={workspace.retryLoad}>
                  Tentar novamente
                </button>
              </div>
            )}
            {feedback && (
              <div
                role={feedback.tone === 'error' ? 'alert' : 'status'}
                className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
                  feedback.tone === 'error'
                    ? 'border-[#4C1D24] bg-[#1F1215] text-[#FCA5A5]'
                    : feedback.tone === 'warning'
                      ? 'border-amber-500/25 bg-amber-500/10 text-amber-200'
                      : 'border-[#27272A] bg-[#141417] text-[#D4D4D8]'
                }`}
              >
                <span className="leading-relaxed">{feedback.message}</span>
                <button type="button" onClick={() => setFeedback(null)} aria-label="Fechar aviso" className="shrink-0 rounded p-0.5 hover:bg-white/10 cursor-pointer">
                  <X size={13} aria-hidden="true" />
                </button>
              </div>
            )}
            {data.notices.map((notice) => {
              const recoverable = isNoticeRecoverable(notice, workspace);
              const strong = notice.kind !== 'project-deleted';
              return (
                <div
                  key={notice.id}
                  role="status"
                  className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border px-4 py-3 text-xs ${
                    strong
                      ? 'border-amber-500/25 bg-amber-500/10 text-amber-100'
                      : 'border-[#27272A] bg-[#141417] text-[#D4D4D8]'
                  }`}
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    {strong
                      ? <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-300" aria-hidden="true" />
                      : <Info size={15} className="mt-0.5 shrink-0 text-[#A1A1AA]" aria-hidden="true" />}
                    <span className="leading-relaxed">{notice.message}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {recoverable && (
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => void recoverProject(notice)}
                        className="studio-press inline-flex h-7 items-center gap-1.5 rounded-md bg-[#F4F4F5] px-2.5 text-[11px] font-semibold text-[#09090B] hover:bg-white disabled:opacity-50 cursor-pointer"
                      >
                        {busyAction?.startsWith('recover:')
                          ? <LoaderCircle size={12} className="animate-spin" aria-hidden="true" />
                          : <Copy size={12} aria-hidden="true" />}
                        Recuperar como cópia
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void workspace.dismissNotice(notice.id)}
                      className="rounded-md px-2 py-1 text-[11px] font-medium text-current opacity-75 underline underline-offset-4 hover:opacity-100 cursor-pointer"
                    >
                      Dispensar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {allProjects.length > 0 && (
            <div className="mt-5 space-y-3">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="relative w-full lg:max-w-sm">
                  <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#71717A]" aria-hidden="true" />
                  <input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Buscar projetos pelo nome"
                    aria-label="Buscar projetos pelo nome"
                    className="h-9 w-full rounded-lg border border-[#27272A] bg-[#111113] pl-9 pr-9 text-xs text-[#F4F4F5] placeholder-[#71717A] outline-none transition-colors focus:border-[#52525B]"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label="Limpar busca"
                      className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded text-[#A1A1AA] hover:bg-[#1F1F23] hover:text-white cursor-pointer"
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-lg border border-[#27272A] bg-[#111113] p-0.5" role="tablist" aria-label="Lista de projetos">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={view === 'active'}
                      onClick={() => setView('active')}
                      className={`studio-press rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${view === 'active' ? 'bg-[#F4F4F5] text-[#09090B]' : 'text-[#A1A1AA] hover:text-[#F4F4F5]'}`}
                    >
                      Ativos <span className="font-ui-mono text-[10px] opacity-70">{activeCount}</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={view === 'archived'}
                      onClick={() => setView('archived')}
                      className={`studio-press rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${view === 'archived' ? 'bg-[#F4F4F5] text-[#09090B]' : 'text-[#A1A1AA] hover:text-[#F4F4F5]'}`}
                    >
                      Arquivados <span className="font-ui-mono text-[10px] opacity-70">{archivedCount}</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar por formato">
                <button
                  type="button"
                  aria-pressed={formatFilter === 'all'}
                  onClick={() => setFormatFilter('all')}
                  className={`studio-press rounded-full border px-3 py-1 text-[11px] font-medium cursor-pointer ${
                    formatFilter === 'all'
                      ? 'border-[#F4F4F5] bg-[#F4F4F5] text-[#09090B]'
                      : 'border-[#27272A] bg-[#111113] text-[#A1A1AA] hover:border-[#3F3F46] hover:text-[#F4F4F5]'
                  }`}
                >
                  Todos os formatos
                </button>
                {PROJECT_FORMAT_LIST.map((format) => (
                  <button
                    key={format.id}
                    type="button"
                    aria-pressed={formatFilter === format.id}
                    title={`${format.label} · ${format.width}×${format.height}`}
                    onClick={() => setFormatFilter(format.id)}
                    className={`studio-press rounded-full border px-3 py-1 text-[11px] font-medium cursor-pointer ${
                      formatFilter === format.id
                        ? 'border-[#F4F4F5] bg-[#F4F4F5] text-[#09090B]'
                        : 'border-[#27272A] bg-[#111113] text-[#A1A1AA] hover:border-[#3F3F46] hover:text-[#F4F4F5]'
                    }`}
                  >
                    {format.aspectLabel}
                  </button>
                ))}
                {visibleProjects.length > 0 && (
                  <span className="ml-auto text-[11px] text-[#71717A]">
                    {visibleProjects.length} {visibleProjects.length === 1 ? 'projeto' : 'projetos'}{formatFilterLabel}
                  </span>
                )}
              </div>
            </div>
          )}

          <section className="mt-5" aria-label="Projetos">
            {allProjects.length === 0 ? (
              <div className="studio-panel-enter mx-auto mt-8 max-w-lg rounded-2xl border border-dashed border-[#27272A] bg-[#111113] px-6 py-12 text-center sm:px-10">
                <div className="mx-auto grid size-12 place-items-center rounded-xl border border-[#27272A] bg-[#18181B] text-[#D4D4D8]">
                  <LayoutGrid size={20} aria-hidden="true" />
                </div>
                <h2 className="mt-4 text-base font-semibold tracking-tight text-[#F4F4F5]">Sua biblioteca está vazia</h2>
                <p className="mx-auto mt-2 max-w-sm text-xs leading-relaxed text-[#A1A1AA]">
                  Crie seu primeiro projeto escolhendo story, feed ou quadrado. Ele fica salvo neste navegador e sincroniza na sua conta quando houver conexão.
                </p>
                <button
                  type="button"
                  onClick={() => setDialog({ kind: 'new' })}
                  className="studio-press mx-auto mt-5 inline-flex h-9 items-center gap-2 rounded-lg bg-[#F4F4F5] px-4 text-xs font-semibold text-[#09090B] hover:bg-white cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E4E4E7]"
                >
                  <Plus size={14} strokeWidth={2.4} aria-hidden="true" />
                  Criar primeiro projeto
                </button>
              </div>
            ) : visibleProjects.length === 0 ? (
              <div className="mx-auto mt-8 max-w-lg rounded-2xl border border-dashed border-[#27272A] bg-[#111113] px-6 py-10 text-center">
                <div className="mx-auto grid size-11 place-items-center rounded-xl border border-[#27272A] bg-[#18181B] text-[#A1A1AA]">
                  {view === 'archived' && archivedCount === 0
                    ? <Archive size={18} aria-hidden="true" />
                    : <FolderPlus size={18} aria-hidden="true" />}
                </div>
                <h2 className="mt-4 text-sm font-semibold tracking-tight text-[#F4F4F5]">
                  {view === 'archived' && archivedCount === 0
                    ? 'Nenhum projeto arquivado'
                    : hasFilters
                      ? 'Nenhum projeto encontrado'
                      : view === 'archived'
                        ? 'Nenhum projeto arquivado'
                        : 'Nenhum projeto ativo'}
                </h2>
                <p className="mx-auto mt-2 max-w-sm text-xs leading-relaxed text-[#A1A1AA]">
                  {view === 'archived' && archivedCount === 0
                    ? 'Projetos arquivados saem da lista principal, mas continuam guardados e podem ser restaurados quando você quiser.'
                    : hasFilters
                      ? 'Tente outro nome ou remova o filtro de formato para ver todos os projetos desta lista.'
                      : view === 'archived'
                        ? 'Arquive um projeto na lista de ativos para guardá-lo fora da operação do dia a dia.'
                        : 'Restaure um projeto arquivado ou crie um novo projeto para começar.'}
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {hasFilters && (
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="studio-press inline-flex h-8 items-center rounded-lg border border-[#27272A] px-3 text-xs font-medium text-[#E4E4E7] hover:bg-[#1F1F23] cursor-pointer"
                    >
                      Limpar filtros
                    </button>
                  )}
                  {view === 'active' && archivedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => { setView('archived'); clearFilters(); }}
                      className="studio-press inline-flex h-8 items-center rounded-lg border border-[#27272A] px-3 text-xs font-medium text-[#E4E4E7] hover:bg-[#1F1F23] cursor-pointer"
                    >
                      Ver arquivados
                    </button>
                  )}
                  {view === 'archived' && archivedCount === 0 && activeCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setView('active')}
                      className="studio-press inline-flex h-8 items-center rounded-lg border border-[#27272A] px-3 text-xs font-medium text-[#E4E4E7] hover:bg-[#1F1F23] cursor-pointer"
                    >
                      Ver ativos
                    </button>
                  )}
                  {view === 'active' && !hasFilters && (
                    <button
                      type="button"
                      onClick={() => setDialog({ kind: 'new' })}
                      className="studio-press inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#F4F4F5] px-3 text-xs font-semibold text-[#09090B] hover:bg-white cursor-pointer"
                    >
                      <Plus size={13} aria-hidden="true" /> Novo projeto
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                {visibleProjects.map((project) => {
                  const format = getFormat(project.formatId);
                  const archived = project.archivedAt !== null;
                  const isActive = data.activeProjectId === project.id;
                  const isOpenBusy = busyAction === `open:${project.id}`;
                  const isRestoreBusy = busyAction === `restore:${project.id}`;
                  const isDuplicateBusy = busyAction === `duplicate:${project.id}`;
                  const isArchiveBusy = busyAction === `archive:${project.id}`;
                  const menuOpen = menuOpenId === project.id;
                  const relative = relativeTime(project.updatedAt, Date.now());
                  const exactDate = formatExactDate(project.updatedAt);
                  const thumbnail = (
                    <div className={archived ? 'opacity-80 transition-opacity group-hover:opacity-100' : ''}>
                      <ProjectThumbnail project={project} account={account} />
                    </div>
                  );

                  return (
                    <article
                      key={project.id}
                      className={`studio-panel-enter group relative flex flex-col rounded-2xl border bg-[#111113] p-3 transition-colors ${
                        isActive ? 'border-[#3F3F46]' : 'border-[#1F1F23] hover:border-[#2E2E34]'
                      }`}
                    >
                      {archived ? thumbnail : (
                        <button
                          type="button"
                          onClick={() => void openProject(project)}
                          disabled={Boolean(busyAction)}
                          aria-label={`Abrir ${project.name}`}
                          className="block w-full rounded-xl text-left disabled:cursor-wait focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E4E4E7] cursor-pointer"
                        >
                          {thumbnail}
                        </button>
                      )}

                      <div className="mt-3 flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <h3 className="truncate text-sm font-semibold tracking-tight text-[#F4F4F5]" title={project.name}>
                            {project.name}
                          </h3>
                          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#A1A1AA]">
                            <span>{format.label}</span>
                            <span aria-hidden="true" className="text-[#52525B]">·</span>
                            <span className="font-ui-mono">{format.width}×{format.height}</span>
                          </p>
                          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#71717A]">
                            <span>{project.screenCount} {project.screenCount === 1 ? 'tela' : 'telas'}</span>
                            <span aria-hidden="true">·</span>
                            <span title={exactDate}>Atualizado {relative}</span>
                          </p>
                        </div>
                        <div className="relative shrink-0">
                          <button
                            type="button"
                            aria-label={`Ações de ${project.name}`}
                            aria-expanded={menuOpen}
                            aria-haspopup="menu"
                            onClick={() => setMenuOpenId(menuOpen ? null : project.id)}
                            className="studio-press grid size-7 place-items-center rounded-lg text-[#A1A1AA] hover:bg-[#1F1F23] hover:text-[#F4F4F5] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E4E4E7]"
                          >
                            <MoreHorizontal size={15} aria-hidden="true" />
                          </button>
                          {menuOpen && (
                            <>
                              <button
                                type="button"
                                aria-label="Fechar menu de ações"
                                tabIndex={-1}
                                onClick={() => setMenuOpenId(null)}
                                className="fixed inset-0 z-20 cursor-default"
                              />
                              <div role="menu" className="studio-popover absolute right-0 top-full z-30 mt-1 w-52 rounded-xl border border-[#27272A] bg-[#18181B] p-1 shadow-2xl">
                                {!archived && (
                                  <MenuButton icon={<ExternalLink size={13} />} label="Abrir" onClick={() => void openProject(project)} />
                                )}
                                {archived && (
                                  <MenuButton
                                    icon={<ArchiveRestore size={13} />}
                                    label="Restaurar"
                                    disabled={Boolean(busyAction)}
                                    onClick={() => void restoreProject(project)}
                                  />
                                )}
                                <MenuButton
                                  icon={<Pencil size={13} />}
                                  label="Renomear"
                                  onClick={() => { setMenuOpenId(null); setDialog({ kind: 'rename', project }); }}
                                />
                                <MenuButton
                                  icon={isDuplicateBusy ? <LoaderCircle size={13} className="animate-spin" /> : <Copy size={13} />}
                                  label={isDuplicateBusy ? 'Duplicando…' : 'Duplicar'}
                                  disabled={Boolean(busyAction)}
                                  onClick={() => void duplicateProject(project)}
                                />
                                <MenuButton
                                  icon={<ArrowRightLeft size={13} />}
                                  label="Converter para outro formato"
                                  onClick={() => { setMenuOpenId(null); setDialog({ kind: 'convert', project }); }}
                                />
                                {!archived && (
                                  <MenuButton
                                    icon={isArchiveBusy ? <LoaderCircle size={13} className="animate-spin" /> : <Archive size={13} />}
                                    label={isArchiveBusy ? 'Arquivando…' : 'Arquivar'}
                                    disabled={Boolean(busyAction)}
                                    onClick={() => void archiveProject(project)}
                                  />
                                )}
                                <div className="my-1 h-px bg-[#27272A]" />
                                <MenuButton
                                  icon={<Trash2 size={13} />}
                                  label="Excluir"
                                  danger
                                  onClick={() => { setMenuOpenId(null); setDialog({ kind: 'delete', project }); }}
                                />
                              </div>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="mt-2.5 flex min-h-[20px] flex-wrap items-center gap-1.5">
                        {archived && (
                          <span className="rounded-full border border-[#27272A] bg-[#18181B] px-2 py-0.5 text-[10px] font-medium text-[#A1A1AA]">
                            Arquivado
                          </span>
                        )}
                        {isActive && !archived && (
                          <span className="rounded-full border border-[#27272A] bg-[#18181B] px-2 py-0.5 text-[10px] font-medium text-[#D4D4D8]">
                            Aberto neste navegador
                          </span>
                        )}
                        {project.conflict && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                            <AlertTriangle size={10} aria-hidden="true" /> Conflito de edição
                          </span>
                        )}
                        {!project.conflict && project.pendingDraft && (
                          <span className="rounded-full border border-[#2E2E34] bg-[#18181B] px-2 py-0.5 text-[10px] font-medium text-[#A1A1AA]">
                            Alterações locais
                          </span>
                        )}
                        {!project.pendingDraft && !project.conflict && !project.hasLocalDocument && (
                          <span className="rounded-full border border-[#2E2E34] bg-[#18181B] px-2 py-0.5 text-[10px] font-medium text-[#A1A1AA]">
                            Na conta
                          </span>
                        )}
                      </div>

                      <div className="mt-3">
                        {archived ? (
                          <button
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() => void restoreProject(project)}
                            className="studio-press inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-[#2E2E34] bg-[#18181B] px-3 text-xs font-semibold text-[#E4E4E7] hover:bg-[#222226] disabled:opacity-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E4E4E7]"
                          >
                            {isRestoreBusy
                              ? <LoaderCircle size={13} className="animate-spin" aria-hidden="true" />
                              : <ArchiveRestore size={13} aria-hidden="true" />}
                            Restaurar
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() => void openProject(project)}
                            className="studio-press inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-[#F4F4F5] px-3 text-xs font-semibold text-[#09090B] hover:bg-white disabled:opacity-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E4E4E7]"
                          >
                            {isOpenBusy
                              ? <LoaderCircle size={13} className="animate-spin" aria-hidden="true" />
                              : <ExternalLink size={13} aria-hidden="true" />}
                            Abrir
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </main>

      {dialog?.kind === 'new' && (
        <NewProjectDialog onClose={() => setDialog(null)} onCreate={createProject} />
      )}
      {dialog?.kind === 'rename' && dialogProject && (
        <RenameProjectDialog
          project={dialogProject}
          onClose={() => setDialog(null)}
          onRename={async (name) => workspace.renameProject(dialogProject.id, name)}
        />
      )}
      {dialog?.kind === 'convert' && dialogProject && (
        <ConvertProjectDialog
          project={dialogProject}
          onClose={() => setDialog(null)}
          onConvert={async (formatId) => convertProject(dialogProject.id, formatId)}
        />
      )}
      {dialog?.kind === 'delete' && dialogProject && (
        <DeleteProjectDialog
          project={dialogProject}
          onClose={() => setDialog(null)}
          onDelete={() => workspace.deleteProject(dialogProject.id)}
        />
      )}
    </div>
  );
}

function MenuButton({
  icon,
  label,
  onClick,
  danger = false,
  disabled = false,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer ${
        danger
          ? 'text-[#FCA5A5] hover:bg-[#2A161A]'
          : 'text-[#D4D4D8] hover:bg-[#242429] hover:text-[#F4F4F5]'
      }`}
    >
      <span className="shrink-0" aria-hidden="true">{icon}</span>
      <span className="min-w-0">{label}</span>
    </button>
  );
}
