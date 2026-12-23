import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Film,
  Image as ImageIcon,
  Loader2,
  Lock,
  Upload,
} from 'lucide-react';
import { AppLogo } from '../components/AppLogo';
import {
  readUploadStatus,
  sendFileToSession,
  UploadClientError,
  validateUploadFile,
  type UploadStatus,
} from './client';

type Phase = 'loading' | 'ready' | 'expired' | 'invalid' | 'error';

const errorMessages: Record<string, string> = {
  UPLOAD_SESSION_EXPIRED: 'Este código expirou. Volte ao editor e gere um novo QR Code.',
  UPLOAD_SESSION_NOT_FOUND: 'Este código não existe mais. Volte ao editor e gere um novo QR Code.',
  UPLOAD_RATE_LIMITED: 'Esta sessão chegou ao limite de arquivos. Gere um novo QR Code no editor.',
  UPLOAD_INVALID_TYPE: 'Formato não aceito. Use JPG, PNG, WEBP, MP4, WEBM ou MOV.',
  UPLOAD_TOO_LARGE: 'O arquivo passa do limite de 100 MB.',
  UPLOAD_UNAVAILABLE: 'O envio está indisponível agora. Tente novamente em instantes.',
};

function messageFor(error: unknown) {
  if (error instanceof UploadClientError) {
    return errorMessages[error.code] ?? 'Não foi possível enviar o arquivo. Tente novamente.';
  }
  return 'Não foi possível enviar o arquivo. Verifique a conexão e tente novamente.';
}

function formatRemaining(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

function formatSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

export function PhoneUploadPage() {
  const [token, setToken] = useState(() => window.location.hash.replace(/^#/, ''));
  const [phase, setPhase] = useState<Phase>('loading');
  const [status, setStatus] = useState<UploadStatus | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [done, setDone] = useState<{ name: string; size: number; type: string }[]>([]);
  const galleryInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const update = () => setToken(window.location.hash.replace(/^#/, ''));
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);

  useEffect(() => {
    let stopped = false;
    setStatus(null);
    setError(null);
    setDone([]);
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      setPhase('invalid');
      return;
    }
    setPhase('loading');
    void readUploadStatus(token).then((data) => {
      if (stopped) return;
      setStatus(data);
      setRemaining(data.session.remainingSeconds);
      setPhase('ready');
    }).catch((cause) => {
      if (stopped) return;
      if (cause instanceof UploadClientError && (cause.status === 410 || cause.code === 'UPLOAD_SESSION_EXPIRED')) {
        setPhase('expired');
      } else if (cause instanceof UploadClientError && (cause.status === 404 || cause.code === 'UPLOAD_SESSION_NOT_FOUND')) {
        setPhase('invalid');
      } else {
        setPhase('error');
        setError(messageFor(cause));
      }
    });
    return () => { stopped = true; };
  }, [token]);

  useEffect(() => {
    if (!status || phase !== 'ready') return;
    const timer = window.setInterval(() => {
      const seconds = Math.max(0, Math.floor((new Date(status.session.expiresAt).getTime() - Date.now()) / 1000));
      setRemaining(seconds);
      if (seconds === 0) setPhase('expired');
    }, 1000);
    return () => window.clearInterval(timer);
  }, [status, phase]);

  async function handleFile(file: File | undefined) {
    if (!file || !status || uploading) return;
    const invalid = validateUploadFile(file);
    if (invalid) {
      setError(invalid);
      return;
    }
    setError(null);
    setUploading(true);
    setProgress(0);
    const controller = new AbortController();
    uploadAbortRef.current = controller;
    try {
      await sendFileToSession({
        token,
        sessionId: status.session.id,
        file,
        abortSignal: controller.signal,
        onProgress: setProgress,
      });
      setDone((files) => [...files, { name: file.name, size: file.size, type: file.type }]);
      setProgress(100);
    } catch (cause) {
      if (controller.signal.aborted || (cause instanceof DOMException && cause.name === 'AbortError')) {
        setError(null);
        return;
      }
      setError(messageFor(cause));
      if (cause instanceof UploadClientError && (cause.status === 410 || cause.code === 'UPLOAD_SESSION_EXPIRED')) {
        setPhase('expired');
      } else if (cause instanceof UploadClientError && (cause.status === 404 || cause.code === 'UPLOAD_SESSION_NOT_FOUND')) {
        setPhase('invalid');
      }
    } finally {
      if (uploadAbortRef.current === controller) uploadAbortRef.current = null;
      setUploading(false);
      if (galleryInput.current) galleryInput.current.value = '';
      if (cameraInput.current) cameraInput.current.value = '';
    }
  }

  return (
    <div className="phone-shell">
      <header className="phone-header">
        <div className="phone-brand">
          <span className="phone-brand-mark"><AppLogo className="phone-brand-logo" /></span>
          <div>
            <p className="phone-brand-name">Daily Studio</p>
            <p className="phone-brand-sub">Envio pelo celular</p>
          </div>
        </div>
        <span className="phone-privacy"><Lock size={11} /> Sessão privada</span>
      </header>

      <main className="phone-main">
        {phase === 'loading' && (
          <section className="phone-card phone-center" aria-live="polite">
            <Loader2 size={22} className="phone-spin" />
            <p className="phone-muted">Conectando ao editor…</p>
          </section>
        )}

        {(phase === 'invalid' || phase === 'expired') && (
          <section className="phone-card phone-center">
            <span className="phone-alert-icon"><AlertCircle size={20} /></span>
            <h1 className="phone-title">
              {phase === 'expired' ? 'Este código expirou' : 'Link incompleto'}
            </h1>
            <p className="phone-muted">
              {phase === 'expired'
                ? 'Por segurança, cada código vale por 10 minutos. Volte ao editor e leia um novo QR Code.'
                : 'Este link não contém uma sessão válida. Volte ao editor e leia o QR Code novamente.'}
            </p>
          </section>
        )}

        {phase === 'error' && (
          <section className="phone-card phone-center">
            <span className="phone-alert-icon"><AlertCircle size={20} /></span>
            <h1 className="phone-title">Não foi possível conectar</h1>
            <p className="phone-muted">{error ?? 'Verifique sua conexão e recarregue a página.'}</p>
            <button type="button" className="phone-button phone-button-secondary" onClick={() => window.location.reload()}>
              Tentar novamente
            </button>
          </section>
        )}

        {phase === 'ready' && status && (
          <>
            <section className="phone-card">
              <div className="phone-session">
                <span className="phone-live-dot" />
                <span>Sessão ativa</span>
                <span className="phone-mono">{formatRemaining(remaining)}</span>
              </div>

              <h1 className="phone-title">Envie para o editor</h1>
              <p className="phone-muted">
                Escolha uma foto ou vídeo. O arquivo aparece na tela aberta no computador e é apagado depois de usado.
              </p>

              <input
                ref={galleryInput}
                type="file"
                accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
                className="phone-hidden"
                onChange={(event) => void handleFile(event.currentTarget.files?.[0])}
              />
              <input
                ref={cameraInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                className="phone-hidden"
                onChange={(event) => void handleFile(event.currentTarget.files?.[0])}
              />

              {uploading ? (
                <div className="phone-progress" role="status" aria-live="polite">
                  <div className="phone-progress-head">
                    <span>Enviando arquivo…</span>
                    <span className="phone-mono">{Math.round(progress)}%</span>
                  </div>
                  <div className="phone-progress-track">
                    <div className="phone-progress-bar" style={{ width: `${progress}%` }} />
                  </div>
                  <button
                    type="button"
                    className="phone-button phone-button-secondary"
                    style={{ marginTop: 12, minHeight: 40 }}
                    onClick={() => uploadAbortRef.current?.abort()}
                  >
                    Cancelar envio
                  </button>
                </div>
              ) : (
                <div className="phone-actions">
                  <button
                    type="button"
                    className="phone-button phone-button-primary"
                    onClick={() => galleryInput.current?.click()}
                  >
                    <Upload size={16} />
                    Escolher da galeria
                  </button>
                  <button
                    type="button"
                    className="phone-button phone-button-secondary"
                    onClick={() => cameraInput.current?.click()}
                  >
                    <Camera size={16} />
                    Tirar foto
                  </button>
                </div>
              )}

              {error && (
                <p className="phone-error" role="alert">
                  <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                  <span>{error}</span>
                </p>
              )}

              <div className="phone-limits">
                <span><ImageIcon size={12} /> JPG · PNG · WEBP</span>
                <span><Film size={12} /> MP4 · WEBM · MOV</span>
                <span>Até {Math.round(status.limits.maxBytes / (1024 * 1024))} MB por arquivo</span>
              </div>
            </section>

            {done.length > 0 && (
              <section className="phone-card phone-success" aria-live="polite">
                <div className="phone-success-head">
                  <CheckCircle2 size={17} />
                  <span>{done.length === 1 ? 'Arquivo enviado' : `${done.length} arquivos enviados`}</span>
                </div>
                <ul className="phone-file-list">
                  {done.map((file, index) => (
                    <li key={`${file.name}-${index}`}>
                      <span className="phone-file-icon">
                        {file.type.startsWith('video/') ? <Film size={13} /> : <ImageIcon size={13} />}
                      </span>
                      <span className="phone-file-name">{file.name}</span>
                      <span className="phone-file-size">{formatSize(file.size)}</span>
                    </li>
                  ))}
                </ul>
                <p className="phone-muted phone-small">
                  Pode enviar outro arquivo enquanto o código estiver ativo.
                </p>
              </section>
            )}
          </>
        )}
      </main>

      <footer className="phone-footer">
        <p>Os arquivos vão direto para o editor aberto.</p>
        <p>Nada da sua conta é exibido neste celular.</p>
      </footer>
    </div>
  );
}
