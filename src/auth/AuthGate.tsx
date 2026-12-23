import { lazy, Suspense, useEffect, useState } from 'react';
import { canImportLegacyEditorData, claimLegacyEditorData, declineLegacyEditorData } from '../store/editorStorage';
import { AuthForms } from './AuthForms';
import { AuthErrorMessage, AuthScreen, primaryButton, textButton } from './AuthScreen';
import { authClient } from './client';
import { getAuthFailure } from './errors';
import type { AccountProfile } from '../types';

const Editor = lazy(() => import('../App'));

const OFFLINE_ACCOUNT = 'daily-studio-offline-account';
const PENDING_SIGN_OUT = 'daily-studio-pending-sign-out';
type OfflineAccount = AccountProfile & { userId: string; expiresAt: number };

function readOfflineAccount(): OfflineAccount | null {
  try {
    const account = JSON.parse(localStorage.getItem(OFFLINE_ACCOUNT) ?? 'null');
    if (typeof account?.userId !== 'string' || !Number.isFinite(account.expiresAt) || account.expiresAt <= Date.now()) return null;
    return {
      userId: account.userId,
      expiresAt: account.expiresAt,
      email: typeof account.email === 'string' ? account.email : undefined,
      image: typeof account.image === 'string' ? account.image : undefined,
    };
  } catch {
    return null;
  }
}

function pendingSignOut() {
  try {
    return localStorage.getItem(PENDING_SIGN_OUT) === '1';
  } catch {
    return false;
  }
}

function AccountWorkspace({ userId, profile, signOut, offline, canSync }: {
  userId: string;
  profile: AccountProfile;
  signOut: () => Promise<void>;
  offline: boolean;
  canSync: boolean;
}) {
  const [offerImport, setOfferImport] = useState(() => canImportLegacyEditorData(userId));
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string>();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string>();

  async function importData() {
    setImporting(true);
    setImportError(undefined);
    try {
      if (await claimLegacyEditorData(userId)) {
        setOfferImport(false);
      } else {
        setImportError('Os dados deste navegador já foram vinculados a outra conta.');
      }
    } catch {
      setImportError('Não foi possível importar os dados. Tente novamente ou continue sem importar.');
    } finally {
      setImporting(false);
    }
  }

  async function leave() {
    setSigningOut(true);
    setSignOutError(undefined);
    try {
      await signOut();
    } catch {
      setSignOutError('Não foi possível sair. Tente novamente.');
    } finally {
      setSigningOut(false);
    }
  }

  if (offerImport) {
    return (
      <AuthScreen title="Importar dados deste navegador"
        description="Vincule à sua conta o projeto, os templates e os favoritos salvos neste endereço. Os dados que você já salvou na conta têm prioridade.">
        <div className="space-y-4">
          {importError && <AuthErrorMessage>{importError}</AuthErrorMessage>}
          {signOutError && <AuthErrorMessage>{signOutError}</AuthErrorMessage>}
          <button type="button" className={primaryButton} onClick={importData} disabled={importing || signingOut}>
            {importing ? 'Importando…' : 'Confirmar importação'}
          </button>
          <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-t border-ds-divider pt-3">
            <button type="button" className={textButton} disabled={importing || signingOut} onClick={() => {
              declineLegacyEditorData(userId);
              setOfferImport(false);
            }}>
              Continuar sem importar
            </button>
            <button type="button" className={textButton} onClick={leave} disabled={importing || signingOut}>
              {signingOut ? 'Saindo…' : 'Sair'}
            </button>
          </div>
        </div>
      </AuthScreen>
    );
  }

  return (
    <Suspense fallback={<AuthScreen title="Daily Studio"><p role="status" className="text-sm text-ds-text-label">Abrindo editor…</p></AuthScreen>}>
      <Editor userId={userId} profile={profile} offline={offline} canSync={canSync} onSignOut={leave} signingOut={signingOut} signOutError={signOutError} />
    </Suspense>
  );
}

export function AuthGate() {
  const session = authClient.useSession();
  const user = session.data?.user;
  const email = user?.email;
  const image = user?.image;
  const expiry = new Date(session.data?.session?.expiresAt ?? 0).getTime();
  const verifiedId = user?.emailVerified === true && session.data?.session && expiry > Date.now() ? user.id : undefined;
  const [lastCheck, setLastCheck] = useState<'initial' | 'ready' | 'error'>('initial');
  const [connected, setConnected] = useState(navigator.onLine);
  const [permission, setPermission] = useState(readOfflineAccount);
  const [signedOut, setSignedOut] = useState(pendingSignOut);
  const [finishingSignOut, setFinishingSignOut] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const sessionError = session.error && getAuthFailure(session.error).status !== 401;
  const failureCode = getAuthFailure(session.error).code;
  const offline = !connected || session.error instanceof TypeError || failureCode?.startsWith('NETWORK_') === true;

  if (!session.isPending && !session.isRefetching) {
    const check = sessionError ? 'error' : 'ready';
    if (check !== lastCheck) setLastCheck(check);
  }

  const refetch = session.refetch;
  useEffect(() => {
    const onOnline = () => {
      setConnected(true);
      void refetch();
    };
    const onOffline = () => setConnected(false);
    const onStorage = (event: StorageEvent) => {
      if (event.key === OFFLINE_ACCOUNT) setPermission(readOfflineAccount());
      if (event.key === PENDING_SIGN_OUT) setSignedOut(pendingSignOut());
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('storage', onStorage);
    };
  }, [refetch]);

  useEffect(() => {
    if (signedOut || offline || sessionError || session.isPending || session.isRefetching) return;
    const next = verifiedId ? { userId: verifiedId, expiresAt: expiry, email, image } : null;
    try {
      if (next) localStorage.setItem(OFFLINE_ACCOUNT, JSON.stringify(next));
      else localStorage.removeItem(OFFLINE_ACCOUNT);
    } catch {
      // The in-memory session still works when browser storage is unavailable.
    }
    setPermission(next);
  }, [signedOut, offline, sessionError, session.isPending, session.isRefetching, verifiedId, expiry, email, image]);

  useEffect(() => {
    if (!permission) return;
    const timer = setTimeout(() => setPermission(null), Math.min(2147483647, Math.max(0, permission.expiresAt - Date.now())));
    return () => clearTimeout(timer);
  }, [permission]);

  useEffect(() => {
    if (!signedOut || !connected) return;
    let stopped = false;
    const finish = async () => {
      setFinishingSignOut(true);
      try {
        const result = await authClient.signOut();
        if (result.error) throw result.error;
        await refetch();
        if (stopped) return;
        localStorage.removeItem(PENDING_SIGN_OUT);
        setSignedOut(false);
        setSignOutFailed(false);
      } catch {
        if (!stopped) setSignOutFailed(true);
      } finally {
        if (!stopped) setFinishingSignOut(false);
      }
    };
    void finish();
    return () => { stopped = true; };
  }, [signedOut, connected, refetch]);

  async function signOut() {
    localStorage.setItem(PENDING_SIGN_OUT, '1');
    localStorage.removeItem(OFFLINE_ACCOUNT);
    setPermission(null);
    setSignedOut(true);
  }

  if (signedOut || (offline && !permission)) {
    return (
      <AuthScreen title={signedOut ? 'Sessão encerrada neste navegador' : 'Conecte-se para entrar'}
        description={finishingSignOut ? 'Encerrando a sessão no servidor…' : 'O acesso ao editor requer uma sessão válida.'}>
        {signOutFailed && <button type="button" className={primaryButton} onClick={() => window.location.reload()}>Tentar novamente</button>}
      </AuthScreen>
    );
  }

  if (offline && permission && permission.expiresAt > Date.now()) {
    return <AccountWorkspace key={permission.userId} userId={permission.userId} profile={permission} signOut={signOut} offline canSync={false} />;
  }

  if (sessionError || (lastCheck === 'error' && session.isRefetching)) {
    return (
      <AuthScreen title="Não foi possível verificar sua sessão"
        description="Confira sua conexão e tente novamente.">
        <button type="button" className={primaryButton} disabled={session.isRefetching}
          onClick={() => void session.refetch()}>
          {session.isRefetching ? 'Verificando…' : 'Tentar novamente'}
        </button>
      </AuthScreen>
    );
  }

  // Anonymous revalidation also happens when someone returns from their email inbox.
  if (lastCheck === 'initial' && session.isPending) {
    return <AuthScreen title="Daily Studio"><p role="status" className="text-sm text-ds-text-label">Verificando sessão…</p></AuthScreen>;
  }

  if (!verifiedId) {
    return <AuthForms unverifiedEmail={user?.email} onSessionChange={session.refetch} />;
  }

  return <AccountWorkspace key={verifiedId} userId={verifiedId} profile={{ email, image }} signOut={signOut} offline={false} canSync={!session.isRefetching} />;
}
