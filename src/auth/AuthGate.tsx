import { lazy, Suspense, useState } from 'react';
import { canImportLegacyEditorData, claimLegacyEditorData, declineLegacyEditorData } from '../store/editorStorage';
import { AuthForms } from './AuthForms';
import { AuthErrorMessage, AuthScreen, primaryButton, textButton } from './AuthScreen';
import { authClient } from './client';
import { getAuthFailure } from './errors';

const Editor = lazy(() => import('../App'));

function AccountWorkspace({ userId, signOut }: { userId: string; signOut: () => Promise<void> }) {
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
          <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-t border-zinc-800 pt-3">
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
    <Suspense fallback={<AuthScreen title="Daily Studio"><p role="status" className="text-sm text-zinc-400">Abrindo editor…</p></AuthScreen>}>
      <Editor userId={userId} onSignOut={leave} signingOut={signingOut} signOutError={signOutError} />
    </Suspense>
  );
}

export function AuthGate() {
  const session = authClient.useSession();
  const user = session.data?.user;
  const [lastCheck, setLastCheck] = useState<'initial' | 'ready' | 'error'>('initial');
  const sessionError = session.error && getAuthFailure(session.error).status !== 401;

  if (!session.isPending && !session.isRefetching) {
    const check = sessionError ? 'error' : 'ready';
    if (check !== lastCheck) setLastCheck(check);
  }

  async function signOut() {
    const result = await authClient.signOut();
    if (result.error) throw result.error;
    await session.refetch();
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
    return <AuthScreen title="Daily Studio"><p role="status" className="text-sm text-zinc-400">Verificando sessão…</p></AuthScreen>;
  }

  if (!session.data?.session || !user?.emailVerified) {
    return <AuthForms unverifiedEmail={user?.email} onSessionChange={session.refetch} />;
  }

  return <AccountWorkspace key={user.id} userId={user.id} signOut={signOut} />;
}
