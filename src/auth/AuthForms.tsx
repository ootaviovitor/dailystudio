import { useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { SegmentedControl } from '../components/SegmentedControl';
import { authClient } from './client';
import { AuthErrorMessage, AuthScreen, fieldInput, primaryButton, textButton } from './AuthScreen';
import { getAuthFailure } from './errors';

type Step = 'signIn' | 'signUp' | 'verify' | 'forgot' | 'reset';

const steps: Record<Step, { title: string; submit: string }> = {
  signIn: { title: 'Entrar no Daily Studio', submit: 'Entrar' },
  signUp: { title: 'Criar conta', submit: 'Criar conta' },
  verify: { title: 'Verificar e-mail', submit: 'Verificar código' },
  forgot: { title: 'Recuperar senha', submit: 'Enviar código' },
  reset: { title: 'Criar nova senha', submit: 'Salvar nova senha' },
};

async function requireSuccess(request: Promise<{ error: unknown }>) {
  const { error } = await request;
  if (error) throw error;
}

function errorMessage(error: unknown, fallback: string): string {
  const { code, status } = getAuthFailure(error);
  if (status === 429 || code === 'TOO_MANY_ATTEMPTS') {
    return 'Limite de tentativas atingido. Aguarde um pouco e solicite um novo código, se necessário.';
  }
  switch (code) {
    case 'INVALID_EMAIL_OR_PASSWORD':
      return 'E-mail ou senha incorretos.';
    case 'USER_ALREADY_EXISTS':
    case 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL':
      return 'Não foi possível criar a conta com este e-mail. Tente entrar ou recuperar a senha.';
    case 'INVALID_OTP':
      return 'Código incorreto. Confira o e-mail e tente novamente.';
    case 'OTP_EXPIRED':
      return 'O código expirou. Solicite um novo código.';
    case 'PASSWORD_TOO_SHORT':
    case 'PASSWORD_TOO_LONG':
      return 'Use uma senha de 8 a 128 caracteres.';
    case 'AUTH_UNAVAILABLE':
    case 'NETWORK_DNS':
    case 'NETWORK_TIMEOUT':
      return 'Não foi possível conectar à autenticação. Tente novamente.';
    default:
      return error instanceof TypeError ? 'Falha de conexão. Tente novamente.' : fallback;
  }
}

export function AuthForms({ unverifiedEmail, onSessionChange }: {
  unverifiedEmail?: string;
  onSessionChange: () => Promise<void>;
}) {
  const [step, setStep] = useState<Step>(unverifiedEmail ? 'verify' : 'signIn');
  const [email, setEmail] = useState(unverifiedEmail ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [showPassword, setShowPassword] = useState(false);
  const isCodeStep = step === 'verify' || step === 'reset';
  const needsPassword = step === 'signIn' || step === 'signUp' || step === 'reset';

  function goTo(next: Step, message?: string) {
    setStep(next);
    setError(undefined);
    setNotice(message);
    setShowPassword(false);
  }

  async function run(action: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      await action();
    } catch (failure) {
      setError(errorMessage(failure, fallback));
    } finally {
      setBusy(false);
    }
  }

  async function sendResetCode() {
    try {
      await requireSuccess(authClient.emailOtp.requestPasswordReset({ email: email.trim() }));
    } catch (failure) {
      if (getAuthFailure(failure).code !== 'USER_NOT_FOUND') throw failure;
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const address = email.trim();
    const password = String(form.get('password') ?? '');
    const otp = String(form.get('otp') ?? '');

    void run(async () => {
      switch (step) {
        case 'signIn': {
          try {
            await requireSuccess(authClient.signIn.email({ email: address, password }));
          } catch (failure) {
            if (getAuthFailure(failure).code !== 'EMAIL_NOT_VERIFIED') throw failure;
            goTo('verify');
            return;
          }
          await onSessionChange();
          break;
        }
        case 'signUp': {
          const name = String(form.get('name') ?? '').trim();
          if (!name) {
            setError('Informe seu nome.');
            return;
          }
          await requireSuccess(authClient.signUp.email({ email: address, password, name }));
          goTo('verify');
          break;
        }
        case 'verify': {
          await requireSuccess(authClient.emailOtp.verifyEmail({ email: address, otp }));
          goTo('signIn', 'E-mail verificado. Entre com sua senha para continuar.');
          await onSessionChange();
          break;
        }
        case 'forgot':
          await sendResetCode();
          goTo('reset');
          break;
        case 'reset': {
          await requireSuccess(authClient.emailOtp.resetPassword({ email: address, otp, password }));
          goTo('signIn', 'Senha atualizada. Entre com sua nova senha.');
          await onSessionChange();
          break;
        }
      }
    }, 'Não foi possível concluir esta etapa. Tente novamente.');
  }

  function resend() {
    void run(async () => {
      if (step === 'verify') {
        await requireSuccess(authClient.emailOtp.sendVerificationOtp({ email: email.trim(), type: 'email-verification' }));
        setNotice('Enviamos outro código. Confira sua caixa de entrada.');
      } else {
        await sendResetCode();
        setNotice('Se o e-mail estiver cadastrado, você receberá outro código.');
      }
    }, 'Não foi possível enviar um novo código. Tente novamente.');
  }

  const description = step === 'verify'
    ? `Digite o código enviado para ${email}.`
    : step === 'reset'
      ? `Se ${email} estiver cadastrado, você receberá um código para trocar a senha.`
      : step === 'forgot'
        ? 'Informe o e-mail da sua conta para receber o código de recuperação.'
        : undefined;

  return (
    <AuthScreen title={steps[step].title} description={description}>
      {(step === 'signIn' || step === 'signUp') && (
        <div className="mb-5">
          <SegmentedControl
            value={step}
            onChange={(next) => { if (!busy) goTo(next); }}
            ariaLabel="Modo de autenticação"
            roleMode="tablist"
            options={[
              { value: 'signIn' as const, label: 'Entrar' },
              { value: 'signUp' as const, label: 'Criar conta' },
            ]}
          />
        </div>
      )}
      <form key={step} onSubmit={submit} className="space-y-4" aria-busy={busy}>
        <fieldset disabled={busy} className="space-y-4">
          {step === 'signUp' && (
            <label className="block space-y-1.5 text-sm font-medium text-ds-text-secondary">
              <span>Nome</span>
              <input className={fieldInput} name="name" autoComplete="name" required />
            </label>
          )}
          {!isCodeStep && (
            <label className="block space-y-1.5 text-sm font-medium text-ds-text-secondary">
              <span>E-mail</span>
              <input className={fieldInput} name="email" type="email" autoComplete="email" value={email}
                onChange={(event) => setEmail(event.target.value)} required />
            </label>
          )}
          {isCodeStep && (
            <label className="block space-y-1.5 text-sm font-medium text-ds-text-secondary">
              <span>Código de verificação</span>
              <input className={`${fieldInput} font-ui-mono`} name="otp" inputMode="numeric" autoComplete="one-time-code"
                placeholder="000000" pattern="[0-9]+" required />
            </label>
          )}
          {needsPassword && (
            <label className="block space-y-1.5 text-sm font-medium text-ds-text-secondary">
              <span>{step === 'reset' ? 'Nova senha' : 'Senha'}</span>
              <div className="relative">
                <input
                  className={`${fieldInput} pr-11`}
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  maxLength={128}
                  minLength={step === 'signIn' ? undefined : 8}
                  autoComplete={step === 'signIn' ? 'current-password' : 'new-password'}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((current) => !current)}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  aria-pressed={showPassword}
                  className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-ds-text-label hover:bg-ds-hover hover:text-white focus-visible:outline-2 focus-visible:outline-ds-accent cursor-pointer"
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              {step !== 'signIn' && <span className="block text-xs font-normal text-ds-text-label">Use pelo menos 8 caracteres.</span>}
            </label>
          )}
        </fieldset>
        {error && <AuthErrorMessage>{error}</AuthErrorMessage>}
        {notice && (
          <p role="status" className="rounded-lg border border-ds-border-subtle bg-ds-control px-3 py-2.5 text-sm leading-5 text-ds-text-secondary">
            {notice}
          </p>
        )}
        <button type="submit" className={primaryButton} disabled={busy}>{busy ? 'Aguarde…' : steps[step].submit}</button>
      </form>
      <div className="mt-4 flex flex-wrap justify-between gap-x-4 gap-y-1 border-t border-ds-divider pt-3">
        {step === 'signIn' ? (
          <>
            <button type="button" className={textButton} onClick={() => goTo('signUp')} disabled={busy}>Criar conta</button>
            <button type="button" className={textButton} onClick={() => goTo('forgot')} disabled={busy}>Esqueci minha senha</button>
          </>
        ) : (
          <>
            <button type="button" className={textButton} onClick={() => goTo('signIn')} disabled={busy}>Voltar para entrar</button>
            {isCodeStep && <button type="button" className={textButton} onClick={resend} disabled={busy}>Reenviar código</button>}
          </>
        )}
      </div>
    </AuthScreen>
  );
}
