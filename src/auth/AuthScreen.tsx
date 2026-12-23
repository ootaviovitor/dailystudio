import { useEffect, useRef, type ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';
import { AppLogo } from '../components/AppLogo';

export const primaryButton = 'studio-press studio-btn-primary min-h-11 w-full rounded-lg px-4 py-2.5 text-sm disabled:cursor-wait disabled:opacity-60';
export const textButton = 'min-h-9 rounded-sm text-sm font-medium text-ds-text-secondary underline decoration-ds-border-control underline-offset-4 hover:text-white hover:decoration-ds-text focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ds-accent disabled:cursor-wait disabled:opacity-60 cursor-pointer';
export const fieldInput = 'studio-input min-h-11 w-full rounded-lg px-3 text-base';

export function AuthScreen({ title, description, children }: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [title]);

  return (
    <main className="h-dvh overflow-auto bg-ds-canvas px-5 py-8 sm:px-8" aria-labelledby="auth-title">
      <div className="mx-auto flex min-h-full w-full max-w-[440px] flex-col justify-center">
        <div className="rounded-2xl border border-ds-border-subtle bg-ds-panel p-6 shadow-[0_24px_60px_rgba(0,0,0,0.6)] sm:p-8">
          <div className="mb-5 flex h-10 w-10 items-center justify-center rounded-lg border border-ds-border-subtle bg-ds-control text-ds-text">
            <AppLogo className="h-6 w-auto" />
          </div>
          <div key={title} className="studio-panel-enter">
            <h1 ref={heading} id="auth-title" tabIndex={-1} className="text-[1.75rem] leading-tight font-semibold tracking-tight text-ds-text outline-none sm:text-[2rem]">
              {title}
            </h1>
            {description && <p className="mt-2.5 text-sm leading-6 text-ds-text-label wrap-anywhere">{description}</p>}
            <div className="mt-6">{children}</div>
          </div>
        </div>
      </div>
    </main>
  );
}

export function AuthErrorMessage({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-2.5 rounded-lg border border-ds-danger-border bg-ds-danger-bg px-3 py-2.5 text-sm leading-5 text-ds-danger-text">
      <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}
