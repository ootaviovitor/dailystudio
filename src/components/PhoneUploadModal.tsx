import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { AlertCircle, CheckCircle2, Loader2, RefreshCw, Smartphone, X } from 'lucide-react';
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
  const onFileRef = useRef(onFile);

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
      className="studio-scrim fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="phone-upload-title"
        className="studio-dialog w-full max-w-md max-h-[calc(100vh-2rem)] overflow-y-auto rounded-xl border border-[#27272A] bg-[#141417] text-[#F4F4F5] shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#1F1F23] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#27272A] bg-[#18181B] text-[#E4E4E7]">
              <Smartphone size={16} />
            </span>
            <div>
              <h2 id="phone-upload-title" className="text-sm font-semibold text-[#F4F4F5]">
                Enviar do celular
              </h2>
              <p className="text-[11px] leading-5 text-[#8E8E93]">
                Aponte a câmera para o código. Nada da sua conta fica visível no celular.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar envio pelo celular"
            className="rounded-md p-1.5 text-[#8E8E93] transition-colors hover:bg-[#222226] hover:text-[#F4F4F5]"
          >
            <X size={16} />
          </button>
        </div>

        <div key={phase} className="studio-panel-enter px-5 py-5">
          {phase === 'creating' && (
            <div className="flex flex-col items-center gap-3 py-10 text-[#A1A1AA]" role="status">
              <Loader2 size={22} className="animate-spin" />
              <span className="text-xs">Preparando o código…</span>
            </div>
          )}

          {phase === 'ready' && session && (
            <div className="flex flex-col items-center gap-4">
              <div className="rounded-xl border border-[#27272A] bg-white p-3">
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
              <div className="flex items-center gap-2 text-[11px] text-[#A1A1AA]">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#A1A1AA] opacity-60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-[#E4E4E7]" />
                </span>
                <span>Aguardando o celular</span>
                <span className="font-mono text-[#71717A]">· expira em {formatRemaining(remaining)}</span>
              </div>
              <ol className="w-full space-y-2 rounded-lg border border-[#1F1F23] bg-[#111113] p-3 text-[11px] leading-5 text-[#A1A1AA]">
                <li><span className="mr-1.5 font-mono text-[#71717A]">1.</span>Abra a câmera do celular e leia o código.</li>
                <li><span className="mr-1.5 font-mono text-[#71717A]">2.</span>Escolha uma foto ou vídeo de até 100 MB.</li>
                <li><span className="mr-1.5 font-mono text-[#71717A]">3.</span>O arquivo entra nesta tela automaticamente.</li>
              </ol>
              {received > 0 && (
                <p role="status" className="flex items-center gap-1.5 text-[11px] text-[#D4D4D8]">
                  <CheckCircle2 size={13} className="text-[#E4E4E7]" />
                  {received === 1 ? '1 arquivo recebido' : `${received} arquivos recebidos`}
                </p>
              )}
            </div>
          )}

          {phase === 'expired' && (
            <div className="flex flex-col items-center gap-4 py-6 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-full border border-[#4C1D24] bg-[#1F1215] text-[#FCA5A5]">
                <AlertCircle size={18} />
              </span>
              <div className="space-y-1">
                <p className="text-xs font-medium text-[#E4E4E7]">Este código expirou</p>
                <p className="text-[11px] leading-5 text-[#8E8E93]">
                  Por segurança, cada código vale por 10 minutos. Gere outro para continuar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRestart((value) => value + 1)}
                className="flex h-8 items-center gap-1.5 rounded-lg bg-[#F4F4F5] px-3 text-xs font-semibold text-[#09090B] transition-colors hover:bg-white"
              >
                <RefreshCw size={13} />
                Gerar novo código
              </button>
            </div>
          )}

          {phase === 'error' && (
            <div className="flex flex-col items-center gap-4 py-6 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-full border border-[#4C1D24] bg-[#1F1215] text-[#FCA5A5]">
                <AlertCircle size={18} />
              </span>
              <p role="alert" className="text-[11px] leading-5 text-[#FCA5A5]">
                {message ?? 'Não foi possível preparar o envio.'}
              </p>
              <button
                type="button"
                onClick={() => setRestart((value) => value + 1)}
                className="flex h-8 items-center gap-1.5 rounded-lg border border-[#27272A] bg-[#18181B] px-3 text-xs font-medium text-[#E4E4E7] transition-colors hover:bg-[#222226]"
              >
                <RefreshCw size={13} />
                Tentar novamente
              </button>
            </div>
          )}

          {phase === 'ready' && message && (
            <p role="alert" className="mt-4 rounded-lg border border-[#4C1D24] bg-[#1F1215] px-3 py-2 text-[11px] leading-5 text-[#FCA5A5]">
              {message}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[#1F1F23] px-5 py-3 text-[10px] text-[#71717A]">
          <span>O código é único desta sessão.</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-2 py-1 text-[11px] font-medium text-[#A1A1AA] transition-colors hover:bg-[#222226] hover:text-[#F4F4F5]"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
