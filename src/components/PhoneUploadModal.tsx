import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { AlertCircle, Check, CheckCircle2, Copy, Loader2, RefreshCw, Smartphone, X } from 'lucide-react';
import {
  closeUploadSession,
  consumeUploadedFile,
  createUploadSession,
  downloadUploadedFile,
  readUploadSession,
  renewUploadSession,
  UploadClientError,
  type UploadSession,
  type UploadedFile,
} from '../phone/client';
import { uploadExtension, type UploadFileType } from '../phone/protocol';

type PhoneUploadModalProps = {
  open: boolean;
  userId: string;
  onClose: () => void;
  onFile: (file: File, type: UploadFileType) => Promise<boolean>;
};

type Phase = 'creating' | 'ready' | 'expired' | 'error';

const errorMessages: Record<string, string> = {
  UPLOAD_UNAVAILABLE: 'O envio pelo celular não está configurado neste ambiente.',
  UPLOAD_SESSION_EXPIRED: 'O código expirou. Gere um novo para continuar.',
  UPLOAD_SESSION_NOT_FOUND: 'Este código não existe mais. Gere um novo.',
  UPLOAD_RATE_LIMITED: 'O limite de arquivos desta sessão foi atingido.',
  UPLOAD_INVALID_TYPE: 'O formato do arquivo não é aceito.',
  UPLOAD_TOO_LARGE: 'O arquivo passa do limite de 100 MB.',
};

function messageFor(error: unknown) {
  if (error instanceof UploadClientError) {
    return errorMessages[error.code] ?? 'Não foi possível concluir o envio. Tente novamente.';
  }
  return 'Não foi possível concluir o envio. Tente novamente.';
}

function formatRemaining(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

export function PhoneUploadModal({ open, userId, onClose, onFile }: PhoneUploadModalProps) {
  const [phase, setPhase] = useState<Phase>('creating');
  const [session, setSession] = useState<(UploadSession & { token: string; url: string }) | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [received, setReceived] = useState(0);
  const [restart, setRestart] = useState(0);
  const [copiedLink, setCopiedLink] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const onFileRef = useRef(onFile);

  useEffect(() => {
    if (open) dialogRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!copiedLink) return;
    const timer = window.setTimeout(() => setCopiedLink(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copiedLink]);

  useEffect(() => {
    onFileRef.current = onFile;
  }, [onFile]);

  useEffect(() => {
    if (!open) return;
    let stopped = false;
    let active: (UploadSession & { token: string; url: string }) | null = null;
    const seen = new Set<string>();
    const processing = new Set<string>();
    const attempts = new Map<string, number>();

    setPhase('creating');
    setSession(null);
    setMessage(null);
    setReceived(0);
    setRemaining(0);

    const process = async (file: UploadedFile) => {
      if (stopped || seen.has(file.id) || processing.has(file.id)) return;
      processing.add(file.id);
      try {
        const blob = await downloadUploadedFile(userId, file);
        const incoming = new File(
          [blob],
          `celular-${file.id}.${uploadExtension(file.mime)}`,
          { type: file.mime },
        );
        const accepted = await onFileRef.current(incoming, file.type);
        if (stopped) return;
        if (!accepted) {
          seen.add(file.id);
          await consumeUploadedFile(userId, file.id).catch(() => {});
          setMessage('O arquivo chegou, mas não pôde ser aplicado nesta tela.');
          return;
        }
        seen.add(file.id);
        setReceived((count) => count + 1);
        setMessage(null);
        await consumeUploadedFile(userId, file.id).catch(() => {});
      } catch (error) {
        if (stopped) return;
        const count = (attempts.get(file.id) ?? 0) + 1;
        attempts.set(file.id, count);
        if (count >= 3) {
          seen.add(file.id);
          await consumeUploadedFile(userId, file.id).catch(() => {});
        }
        setMessage(messageFor(error));
      } finally {
        processing.delete(file.id);
      }
    };

    const poll = async () => {
      if (!active || stopped) return;
      try {
        const data = await readUploadSession(userId, active.id);
        if (stopped) return;
        setRemaining(Math.max(0, Math.floor((new Date(data.session.expiresAt).getTime() - Date.now()) / 1000)));
        for (const file of data.files) await process(file);
      } catch (error) {
        if (stopped) return;
        if (error instanceof UploadClientError && (error.status === 410 || error.status === 404)) {
          active = null;
          setPhase('expired');
          setRemaining(0);
        } else if (error instanceof UploadClientError && error.code === 'UNAUTHORIZED') {
          setPhase('error');
          setMessage('Sua sessão do editor expirou. Entre novamente para continuar.');
        }
      }
    };

    void (async () => {
      try {
        const created = await createUploadSession(userId);
        if (stopped) {
          void closeUploadSession(userId, created.id).catch(() => {});
          return;
        }
        active = created;
        setSession(created);
        setRemaining(Math.max(0, Math.floor((new Date(created.expiresAt).getTime() - Date.now()) / 1000)));
        setPhase('ready');
      } catch (error) {
        if (stopped) return;
        setPhase('error');
        setMessage(messageFor(error));
      }
    })();

    const pollTimer = window.setInterval(() => { void poll(); }, 1500);
    const renewTimer = window.setInterval(() => {
      if (!active || stopped) return;
      void renewUploadSession(userId, active.id).then((data) => {
        if (!stopped && active) {
          active = { ...active, expiresAt: data.session.expiresAt };
          setSession((current) => current ? { ...current, expiresAt: data.session.expiresAt } : current);
        }
      }).catch(() => {});
    }, 4 * 60 * 1000);
    const tickTimer = window.setInterval(() => {
      if (!active) return;
      const seconds = Math.max(0, Math.floor((new Date(active.expiresAt).getTime() - Date.now()) / 1000));
      setRemaining(seconds);
      if (seconds === 0) {
        active = null;
        setPhase('expired');
      }
    }, 1000);

    return () => {
      stopped = true;
      window.clearInterval(pollTimer);
      window.clearInterval(renewTimer);
      window.clearInterval(tickTimer);
      if (active) void closeUploadSession(userId, active.id).catch(() => {});
    };
  }, [open, userId, restart]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="studio-scrim fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="phone-upload-title"
        className="studio-dialog studio-popover-surface w-full max-w-md max-h-[calc(100vh-2rem)] overflow-y-auto rounded-xl text-ds-text outline-none"
      >
        <div className="flex items-start justify-between gap-3 border-b border-ds-divider px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-ds-border-subtle bg-ds-control text-ds-text">
              <Smartphone size={16} />
            </span>
            <div>
              <h2 id="phone-upload-title" className="text-sm font-semibold text-ds-text">
                Enviar do celular
              </h2>
              <p className="text-[11px] leading-5 text-ds-text-label">
                Aponte a câmera para o código. Nada da sua conta fica visível no celular.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar envio pelo celular"
            className="studio-press studio-btn-secondary flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
          >
            <X size={15} />
          </button>
        </div>

        <div key={phase} className="studio-panel-enter px-5 py-5">
          {phase === 'creating' && (
            <div className="flex flex-col items-center gap-3 py-10 text-ds-text-label" role="status">
              <Loader2 size={22} className="animate-spin" />
              <span className="text-xs">Preparando o código…</span>
            </div>
          )}

          {phase === 'ready' && session && (
            <div className="flex flex-col items-center gap-4">
              <div className="rounded-xl border border-ds-border-control bg-white p-3">
                <QRCodeSVG
                  value={session.url}
                  size={196}
                  level="M"
                  marginSize={2}
                  bgColor="#FFFFFF"
                  fgColor="#09090B"
                  title="Código para abrir o envio no celular"
                />
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <span className="inline-flex items-center gap-2 rounded-full border border-ds-success-border bg-ds-success-bg px-3 py-1 text-[11px] font-medium text-ds-success-text">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping motion-reduce:animate-none rounded-full bg-ds-success-text opacity-60" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-ds-success-text" />
                  </span>
                  <span>Aguardando o celular</span>
                </span>
                <span className="font-ui-mono text-[11px] text-ds-text-label">
                  expira em {formatRemaining(remaining)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(session.url).then(() => setCopiedLink(true)).catch(() => {});
                }}
                className="studio-press studio-btn-secondary flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs"
              >
                {copiedLink ? <Check size={13} className="text-ds-success-text" /> : <Copy size={13} />}
                <span>{copiedLink ? 'Link copiado' : 'Copiar link'}</span>
              </button>
              <ol className="w-full space-y-2 rounded-lg border border-ds-border-subtle bg-ds-well p-3 text-[11px] leading-5 text-ds-text-secondary">
                <li><span className="mr-1.5 font-ui-mono font-semibold text-ds-accent">1.</span>Abra a câmera do celular e leia o código (ou copie o link).</li>
                <li><span className="mr-1.5 font-ui-mono font-semibold text-ds-accent">2.</span>Escolha uma foto ou vídeo de até 100 MB.</li>
                <li><span className="mr-1.5 font-ui-mono font-semibold text-ds-accent">3.</span>O arquivo entra nesta tela automaticamente.</li>
              </ol>
              {received > 0 && (
                <p role="status" className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-ds-success-border bg-ds-success-bg px-3 py-1.5 text-xs font-medium text-ds-success-text">
                  <CheckCircle2 size={14} />
                  {received === 1 ? '1 arquivo recebido' : `${received} arquivos recebidos`}
                </p>
              )}
            </div>
          )}

          {phase === 'expired' && (
            <div className="flex flex-col items-center gap-4 py-6 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-full border border-ds-danger-border bg-ds-danger-bg text-ds-danger-text">
                <AlertCircle size={18} />
              </span>
              <div className="space-y-1">
                <p className="text-xs font-medium text-ds-text">Este código expirou</p>
                <p className="text-[11px] leading-5 text-ds-text-label">
                  Por segurança, cada código vale por 10 minutos. Gere outro para continuar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRestart((value) => value + 1)}
                className="studio-press studio-btn-primary flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs"
              >
                <RefreshCw size={13} />
                Gerar novo código
              </button>
            </div>
          )}

          {phase === 'error' && (
            <div className="flex flex-col items-center gap-4 py-6 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-full border border-ds-danger-border bg-ds-danger-bg text-ds-danger-text">
                <AlertCircle size={18} />
              </span>
              <p role="alert" className="text-[11px] leading-5 text-ds-danger-text">
                {message ?? 'Não foi possível preparar o envio.'}
              </p>
              <button
                type="button"
                onClick={() => setRestart((value) => value + 1)}
                className="studio-press studio-btn-secondary flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs"
              >
                <RefreshCw size={13} />
                Tentar novamente
              </button>
            </div>
          )}

          {phase === 'ready' && message && (
            <p role="alert" className="mt-4 rounded-lg border border-ds-danger-border bg-ds-danger-bg px-3 py-2 text-[11px] leading-5 text-ds-danger-text">
              {message}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-ds-divider bg-ds-panel px-5 py-3 text-[11px] text-ds-text-metadata">
          <span>O código é único desta sessão.</span>
          <button
            type="button"
            onClick={onClose}
            className="studio-press studio-btn-secondary h-8 rounded-lg px-3 text-xs"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
