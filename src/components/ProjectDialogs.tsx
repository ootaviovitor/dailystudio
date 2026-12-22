import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { AlertTriangle, LoaderCircle, X } from 'lucide-react';
import { PROJECT_FORMAT_LIST, getFormat, getFormatDimensionsLabel, type ProjectFormatId } from '../formats';
import { defaultProjectName, type LibraryProject } from '../store/workspaceData';

function DialogFrame({
  title,
  description,
  onClose,
  children,
  size = 'md',
  busy = false,
}: {
  title: string;
  description?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  size?: 'sm' | 'md';
  busy?: boolean;
}) {
  const titleId = useId();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  return (
    <div
      className="studio-scrim fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`studio-dialog my-auto w-full ${size === 'sm' ? 'max-w-md' : 'max-w-xl'} rounded-2xl border border-[#27272A] bg-[#141417] p-5 shadow-[0_28px_80px_rgba(0,0,0,0.65)] sm:p-6`}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-semibold tracking-tight text-[#F4F4F5]">{title}</h2>
            {description && <div className="mt-1.5 text-xs leading-relaxed text-[#A1A1AA]">{description}</div>}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Fechar"
            className="studio-press -mr-1 -mt-1 grid size-8 shrink-0 place-items-center rounded-lg text-[#A1A1AA] hover:bg-[#1F1F23] hover:text-[#F4F4F5] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-[#E4E4E7]"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
        <div className="mt-5">{children}</div>
      </div>
    </div>
  );
}

export function FormatPicker({
  value,
  onChange,
  disabledFormatId,
  disabled = false,
}: {
  value: ProjectFormatId | null;
  onChange: (formatId: ProjectFormatId) => void;
  disabledFormatId?: ProjectFormatId;
  disabled?: boolean;
}) {
  return (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2" role="group" aria-label="Formato do projeto">
      {PROJECT_FORMAT_LIST.map((format) => {
        const selected = value === format.id;
        const isDisabled = disabled || disabledFormatId === format.id;
        return (
          <button
            key={format.id}
            type="button"
            aria-pressed={selected}
            disabled={isDisabled}
            onClick={() => onChange(format.id)}
            className={`studio-press flex items-center gap-3 rounded-xl border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E4E4E7] ${
              selected
                ? 'border-[#F4F4F5] bg-[#1E1E22]'
                : 'border-[#27272A] bg-[#111113] hover:border-[#3F3F46]'
            } ${isDisabled ? 'cursor-not-allowed opacity-40' : 'cursor-pointer'}`}
          >
            <span className="grid h-16 w-16 shrink-0 place-items-center rounded-lg border border-[#27272A] bg-[#0C0C0F]">
              <span
                className={`block rounded-[3px] ${selected ? 'bg-[#F4F4F5]' : 'bg-[#71717A]'}`}
                style={{ aspectRatio: `${format.width} / ${format.height}`, height: '68%' }}
                aria-hidden="true"
              />
            </span>
            <span className="min-w-0">
              <span className="block text-xs font-semibold text-[#F4F4F5]">{format.label}</span>
              <span className="mt-1 block text-[11px] text-[#A1A1AA]">{format.usage}</span>
              <span className="mt-1 block font-ui-mono text-[10px] text-[#71717A]">
                {format.aspectLabel} · {format.width}×{format.height}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

const primaryButtonClass =
  'studio-press inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-[#F4F4F5] px-4 text-xs font-semibold text-[#09090B] hover:bg-white disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E4E4E7]';
const secondaryButtonClass =
  'studio-press inline-flex h-9 items-center justify-center rounded-lg border border-[#27272A] bg-transparent px-4 text-xs font-medium text-[#E4E4E7] hover:bg-[#1F1F23] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E4E4E7]';

function DialogError({ message }: { message?: string }) {
  if (!message) return null;
  return <p role="alert" className="mb-3 rounded-lg border border-[#4C1D24] bg-[#1F1215] px-3 py-2 text-xs text-[#FCA5A5]">{message}</p>;
}

export function NewProjectDialog({
  onClose,
  onCreate,
}: {
  onClose: () => void;
  onCreate: (name: string, formatId: ProjectFormatId) => Promise<boolean>;
}) {
  const [name, setName] = useState('');
  const [formatId, setFormatId] = useState<ProjectFormatId>('story');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(undefined);
    const ok = await onCreate(name, formatId);
    setBusy(false);
    if (ok) onClose();
    else setError('Não foi possível criar o projeto neste navegador. Tente novamente.');
  }

  return (
    <DialogFrame title="Novo projeto" description="Escolha o formato da peça. O projeto nasce em branco, com uma tela e o fundo padrão." onClose={onClose} busy={busy}>
      <form onSubmit={(event) => void submit(event)}>
        <DialogError message={error} />
        <label className="block">
          <span className="text-xs font-medium text-[#D4D4D8]">Nome do projeto</span>
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoFocus
            maxLength={120}
            placeholder={defaultProjectName()}
            className="mt-1.5 h-10 w-full rounded-lg border border-[#27272A] bg-[#0C0C0F] px-3 text-sm text-[#F4F4F5] placeholder-[#52525B] outline-none transition-colors focus:border-[#52525B]"
          />
          <span className="mt-1.5 block text-[11px] text-[#71717A]">
            Opcional. Em branco, usamos o nome com a data de hoje. Você pode renomear depois.
          </span>
        </label>

        <div className="mt-5">
          <span className="text-xs font-medium text-[#D4D4D8]">Formato</span>
          <div className="mt-2">
            <FormatPicker value={formatId} onChange={setFormatId} disabled={busy} />
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className={secondaryButtonClass} onClick={onClose} disabled={busy}>Cancelar</button>
          <button type="submit" className={primaryButtonClass} disabled={busy}>
            {busy && <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />}
            Criar projeto
          </button>
        </div>
      </form>
    </DialogFrame>
  );
}

export function ConvertProjectDialog({
  project,
  onClose,
  onConvert,
}: {
  project: LibraryProject;
  onClose: () => void;
  onConvert: (formatId: ProjectFormatId) => Promise<boolean>;
}) {
  const current = getFormat(project.formatId);
  const [formatId, setFormatId] = useState<ProjectFormatId | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !formatId || formatId === project.formatId) return;
    setBusy(true);
    setError(undefined);
    const ok = await onConvert(formatId);
    setBusy(false);
    if (ok) onClose();
    else setError('Não foi possível converter o projeto. Confira a conexão e tente novamente.');
  }

  return (
    <DialogFrame
      title="Converter para outro formato"
      description={<>Uma cópia de <strong className="font-medium text-[#E4E4E7]">{project.name}</strong> será criada em outro formato e aberta no editor. O original ({current.aspectLabel}) permanece intacto na biblioteca.</>}
      onClose={onClose}
      busy={busy}
    >
      <form onSubmit={(event) => void submit(event)}>
        <DialogError message={error} />
        <FormatPicker
          value={formatId}
          onChange={setFormatId}
          disabledFormatId={project.formatId}
          disabled={busy}
        />
        <p className="mt-3 text-[11px] leading-relaxed text-[#71717A]">
          A conversão reposiciona camadas proporcionalmente e regenera ids. Ela entrega uma cópia editável, não uma arte refeita.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className={secondaryButtonClass} onClick={onClose} disabled={busy}>Cancelar</button>
          <button type="submit" className={primaryButtonClass} disabled={busy || !formatId || formatId === project.formatId}>
            {busy && <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />}
            Converter e abrir cópia
          </button>
        </div>
      </form>
    </DialogFrame>
  );
}

export function RenameProjectDialog({
  project,
  onClose,
  onRename,
}: {
  project: LibraryProject;
  onClose: () => void;
  onRename: (name: string) => Promise<boolean>;
}) {
  const [name, setName] = useState(project.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Digite um nome para o projeto.');
      return;
    }
    setBusy(true);
    setError(undefined);
    const ok = await onRename(trimmed);
    setBusy(false);
    if (ok) onClose();
    else setError('Não foi possível renomear agora. Tente novamente.');
  }

  return (
    <DialogFrame title="Renomear projeto" onClose={onClose} size="sm" busy={busy}>
      <form onSubmit={(event) => void submit(event)}>
        <DialogError message={error} />
        <label className="block">
          <span className="text-xs font-medium text-[#D4D4D8]">Nome</span>
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoFocus
            maxLength={120}
            onFocus={(event) => event.currentTarget.select()}
            className="mt-1.5 h-10 w-full rounded-lg border border-[#27272A] bg-[#0C0C0F] px-3 text-sm text-[#F4F4F5] outline-none transition-colors focus:border-[#52525B]"
          />
        </label>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className={secondaryButtonClass} onClick={onClose} disabled={busy}>Cancelar</button>
          <button type="submit" className={primaryButtonClass} disabled={busy || !name.trim()}>
            {busy && <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />}
            Salvar nome
          </button>
        </div>
      </form>
    </DialogFrame>
  );
}

export function DeleteProjectDialog({
  project,
  onClose,
  onDelete,
}: {
  project: LibraryProject;
  onClose: () => void;
  onDelete: () => Promise<boolean>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(undefined);
    const ok = await onDelete();
    setBusy(false);
    if (ok) onClose();
    else setError('Não foi possível excluir o projeto agora. Tente novamente.');
  }

  return (
    <DialogFrame
      title="Excluir projeto?"
      description={<>O projeto <strong className="font-medium text-[#F4F4F5]">“{project.name}”</strong> será excluído da sua conta e dos outros navegadores. Esta ação não pode ser desfeita.</>}
      onClose={onClose}
      size="sm"
      busy={busy}
    >
      <form onSubmit={(event) => void submit(event)}>
        <DialogError message={error} />
        <div className="flex items-start gap-2.5 rounded-lg border border-[#4C1D24] bg-[#1F1215] px-3 py-2.5 text-xs text-[#FCA5A5]">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>Para guardar sem excluir, use Arquivar. Projetos arquivados podem ser restaurados depois.</span>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className={secondaryButtonClass} onClick={onClose} disabled={busy}>Cancelar</button>
          <button
            type="submit"
            disabled={busy}
            className="studio-press inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-[#DC2626] px-4 text-xs font-semibold text-white hover:bg-[#EF4444] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FCA5A5]"
          >
            {busy && <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />}
            Excluir projeto
          </button>
        </div>
      </form>
    </DialogFrame>
  );
}
