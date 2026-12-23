import { upload } from '@vercel/blob/client';
import {
  ALLOWED_UPLOAD_TYPES,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_FILES,
  MAX_UPLOAD_SESSION_BYTES,
  uploadExtension,
  uploadFileType,
  type UploadFileType,
} from './protocol.ts';

export type UploadSession = {
  id: string;
  expiresAt: string;
  token?: string;
  url?: string;
};

export type UploadLimits = {
  maxBytes: number;
  maxFiles: number;
  maxSessionBytes: number;
  allowedTypes: string[];
};

export type UploadStatus = {
  session: { id: string; expiresAt: string; remainingSeconds: number };
  limits: UploadLimits;
};

export type UploadedFile = {
  id: string;
  type: UploadFileType;
  mime: string;
  size: number;
  url: string;
  createdAt: string;
};

export class UploadClientError extends Error {
  code: string;
  status: number;

  constructor(code: string, status: number) {
    super(code);
    this.name = 'UploadClientError';
    this.code = code;
    this.status = status;
  }
}

async function readResponse<T>(response: Response): Promise<T> {
  if (response.ok) {
    if (response.status === 204) return undefined as T;
    return await response.json() as T;
  }
  let code = 'UPLOAD_UNAVAILABLE';
  try {
    const body = await response.json() as { code?: unknown };
    if (typeof body.code === 'string') code = body.code;
  } catch {
    // Mantém o código genérico quando a resposta não é JSON.
  }
  throw new UploadClientError(code, response.status);
}

function editorHeaders(userId: string) {
  return { 'X-Editor-Account': userId };
}

export async function createUploadSession(userId: string): Promise<UploadSession & { token: string; url: string }> {
  const response = await fetch('/api/upload-sessions', {
    method: 'POST',
    headers: editorHeaders(userId),
  });
  const body = await readResponse<{ session: UploadSession & { token: string; url: string } }>(response);
  return body.session;
}

export async function readUploadSession(userId: string, id: string) {
  const response = await fetch(`/api/upload-sessions?id=${encodeURIComponent(id)}`, {
    headers: editorHeaders(userId),
  });
  return readResponse<{ session: UploadSession; files: UploadedFile[] }>(response);
}

export async function renewUploadSession(userId: string, id: string) {
  const response = await fetch('/api/upload-sessions', {
    method: 'PATCH',
    headers: { ...editorHeaders(userId), 'Content-Type': 'application/json' },
    body: JSON.stringify({ id }),
  });
  return readResponse<{ session: UploadSession }>(response);
}

export async function closeUploadSession(userId: string, id: string) {
  const response = await fetch(`/api/upload-sessions?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: editorHeaders(userId),
  });
  await readResponse<void>(response);
}

export async function readUploadStatus(token: string) {
  const response = await fetch('/api/upload-status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  return readResponse<UploadStatus>(response);
}

export async function consumeUploadedFile(userId: string, id: string) {
  const response = await fetch('/api/upload-file', {
    method: 'POST',
    headers: { ...editorHeaders(userId), 'Content-Type': 'application/json' },
    body: JSON.stringify({ id }),
  });
  await readResponse<void>(response);
}

export async function downloadUploadedFile(userId: string, file: UploadedFile) {
  try {
    const direct = await fetch(file.url, { cache: 'no-store' });
    if (direct.ok) return await direct.blob();
  } catch {
    // O proxy autenticado é a alternativa quando o Blob não permite CORS.
  }
  const response = await fetch(`/api/upload-file?id=${encodeURIComponent(file.id)}`, {
    headers: editorHeaders(userId),
  });
  if (!response.ok) throw new UploadClientError('UPLOAD_DOWNLOAD_FAILED', response.status);
  return await response.blob();
}

export function resolveUploadMime(file: File): string | null {
  if (uploadFileType(file.type)) return file.type;
  const extension = file.name.split('.').pop()?.toLowerCase();
  switch (extension) {
    case 'jpg':
    case 'jpeg': return 'image/jpeg';
    case 'png': return 'image/png';
    case 'webp': return 'image/webp';
    case 'mp4': return 'video/mp4';
    case 'webm': return 'video/webm';
    case 'mov': return 'video/quicktime';
    default: return null;
  }
}

export function validateUploadFile(file: File): string | null {
  if (!resolveUploadMime(file)) return 'Formato não aceito. Use JPG, PNG, WEBP, MP4, WEBM ou MOV.';
  if (file.size <= 0) return 'O arquivo está vazio.';
  if (file.size > MAX_UPLOAD_BYTES) return 'O arquivo passa do limite de 100 MB.';
  return null;
}

export async function sendFileToSession(input: {
  token: string;
  sessionId: string;
  file: File;
  abortSignal?: AbortSignal;
  onProgress?: (percentage: number) => void;
}) {
  const mime = resolveUploadMime(input.file);
  const type = mime ? uploadFileType(mime) : null;
  if (!mime || !type) throw new UploadClientError('UPLOAD_INVALID_TYPE', 415);
  const pathname = `uploads/${input.sessionId}/${crypto.randomUUID()}.${uploadExtension(mime)}`;

  const blob = await upload(pathname, input.file, {
    access: 'public',
    handleUploadUrl: '/api/upload',
    clientPayload: JSON.stringify({
      token: input.token,
      type: mime,
      size: input.file.size,
    }),
    contentType: mime,
    multipart: input.file.size > 8 * 1024 * 1024,
    abortSignal: input.abortSignal,
    onUploadProgress: ({ percentage }) => input.onProgress?.(percentage),
  });

  const response = await fetch('/api/upload-complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: input.abortSignal,
    body: JSON.stringify({ token: input.token, url: blob.url }),
  });
  return readResponse<{ file: Omit<UploadedFile, 'url'> }>(response);
}

export { ALLOWED_UPLOAD_TYPES, MAX_UPLOAD_BYTES, MAX_UPLOAD_FILES, MAX_UPLOAD_SESSION_BYTES };
