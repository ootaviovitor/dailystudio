type AuthFailure = { code?: string; status?: number };

export function getAuthFailure(error: unknown): AuthFailure {
  const failure = (error ?? {}) as AuthFailure & { error?: AuthFailure };
  // The Neon adapter normalizes thrown errors and keeps the upstream code under .error.
  return {
    code: failure.error?.code ?? failure.code,
    status: failure.error?.status ?? failure.status,
  };
}
