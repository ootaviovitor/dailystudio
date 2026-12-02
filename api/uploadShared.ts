import { createHash, randomBytes } from 'node:crypto';

export const uploadHeaders = { 'Cache-Control': 'no-store' };
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class UploadError extends Error {
  code: string;
  status: number;

  constructor(code: string, status: number) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export function jsonError(code: string, status: number) {
  return Response.json({ code }, { status, headers: uploadHeaders });
}

export function createSessionToken() {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export function isSessionToken(value: unknown): value is string {
  return typeof value === 'string' && TOKEN_PATTERN.test(value);
}

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

export function isExpired(expiresAt: Date, now: Date) {
  return expiresAt.getTime() <= now.getTime();
}

export function sameOrigin(request: Request) {
  const origin = request.headers.get('Origin');
  // O callback do Vercel Blob chega sem Origin. Navegadores sempre enviam.
  return origin === null || origin === new URL(request.url).origin;
}

export function uploadPageUrl(request: Request, token: string) {
  const url = new URL('/enviar', request.url);
  url.hash = token;
  return url.toString();
}

export function normalizedPathname(pathname: string) {
  return pathname.replace(/^\/+/, '');
}

export function uploadPathPrefix(sessionId: string) {
  return `uploads/${sessionId}/`;
}

export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const value = await request.json();
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch {
    return null;
  }
}
