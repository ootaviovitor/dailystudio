import { useEffect, useRef, type ReactNode } from 'react';
import { AppLogo } from '../components/AppLogo';

export const primaryButton = 'min-h-11 w-full rounded-lg bg-zinc-100 px-4 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-zinc-200 disabled:cursor-wait disabled:opacity-60';
export const textButton = 'min-h-9 rounded-sm text-sm font-medium text-zinc-200 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-zinc-200 disabled:cursor-wait disabled:opacity-60';
export const fieldInput = 'min-h-11 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 focus-visible:border-zinc-300 focus-visible:outline-none';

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
    <main className="h-dvh overflow-auto px-5 py-8 sm:px-8" aria-labelledby="auth-title">
      <div className="mx-auto flex min-h-full w-full max-w-100 flex-col justify-center">
        <div className="mb-5 flex h-10 w-10 items-center justify-center rounded-lg bg-[#F4F4F5] text-[#191919]">
          <AppLogo className="h-6 w-auto" />
        </div>
        <div key={title} className="studio-panel-enter">
          <h1 ref={heading} id="auth-title" tabIndex={-1} className="text-[1.75rem] leading-tight font-semibold tracking-tight outline-none sm:text-[2rem]">
            {title}
          </h1>
          {description && <p className="mt-2.5 text-sm leading-6 text-zinc-400 wrap-anywhere">{description}</p>}
          <div className="mt-7">{children}</div>
        </div>
      </div>
    </main>
  );
}

export function AuthErrorMessage({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-lg border border-[#4C1D24] bg-[#1F1215] px-3 py-2.5 text-sm leading-5 text-[#FCA5A5]">
      {children}
    </p>
  );
}
