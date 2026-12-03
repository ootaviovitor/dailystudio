import { randomUUID } from 'node:crypto';
import {
  ALLOWED_UPLOAD_TYPES,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_FILES,
  MAX_UPLOAD_SESSION_BYTES,
  uploadFileType,
} from '../../src/phone/protocol.ts';
import {
  UploadError,
  hashToken,
  isExpired,
  isSessionToken,
  normalizedPathname,
  uploadPathPrefix,
} from './uploadShared.ts';
import type { UploadFileRecord, UploadSessionRecord, UploadStore } from './uploadStore.ts';

export type HeadBlob = (url: string, options?: { token?: string }) => Promise<{
  size: number;
  contentType: string;
  pathname: string;
  url: string;
}>;

type TokenPayload = {
  sessionId: string;
  mime: string;
};

type ClientPayload = {
  token: string;
  type: string;
  size: number;
};

function parseJson(value: string | null | undefined): Record<string, unknown> | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function authorizeUpload(input: {
  pathname: string;
  clientPayload: string | null;
  store: UploadStore;
  now: Date;
}): Promise<{
  allowedContentTypes: string[];
  maximumSizeInBytes: number;
  addRandomSuffix: boolean;
  validUntil: number;
  tokenPayload: string;
}> {
  const payload = parseJson(input.clientPayload);
  if (!payload || !isSessionToken(payload.token) || typeof payload.type !== 'string'
    || typeof payload.size !== 'number' || !Number.isFinite(payload.size)) {
    throw new UploadError('UPLOAD_INVALID_PAYLOAD', 400);
  }
  const client = payload as ClientPayload;

  const session = await input.store.findSessionByTokenHash(hashToken(client.token));
  if (!session) throw new UploadError('UPLOAD_SESSION_NOT_FOUND', 404);
  if (isExpired(session.expiresAt, input.now)) throw new UploadError('UPLOAD_SESSION_EXPIRED', 410);

  const pathname = normalizedPathname(input.pathname);
  if (!pathname.startsWith(uploadPathPrefix(session.id))) {
    throw new UploadError('UPLOAD_INVALID_PATH', 400);
  }

  const type = uploadFileType(client.type);
  if (!type) throw new UploadError('UPLOAD_INVALID_TYPE', 415);
  if (client.size <= 0 || client.size > MAX_UPLOAD_BYTES) {
    throw new UploadError('UPLOAD_TOO_LARGE', 413);
  }

  const usage = await input.store.usage(session.id);
  if (usage.files >= MAX_UPLOAD_FILES || usage.bytes + client.size > MAX_UPLOAD_SESSION_BYTES) {
    throw new UploadError('UPLOAD_RATE_LIMITED', 429);
  }

  return {
    allowedContentTypes: [...ALLOWED_UPLOAD_TYPES],
    maximumSizeInBytes: MAX_UPLOAD_BYTES,
    addRandomSuffix: true,
    validUntil: session.expiresAt.getTime(),
    tokenPayload: JSON.stringify({ sessionId: session.id, mime: client.type } satisfies TokenPayload),
  };
}

export async function recordCompletedUpload(input: {
  session: UploadSessionRecord;
  blobUrl: string;
  store: UploadStore;
  head: HeadBlob;
  deleteBlobs: (urls: string[]) => Promise<void>;
  now: Date;
  token?: string;
}): Promise<UploadFileRecord> {
  if (isExpired(input.session.expiresAt, input.now)) {
    await deleteBlobsBestEffort(input.deleteBlobs, [input.blobUrl]);
    throw new UploadError('UPLOAD_SESSION_EXPIRED', 410);
  }

  const existing = await input.store.findFileByBlobUrl(input.blobUrl);
  if (existing) {
    if (existing.sessionId !== input.session.id) throw new UploadError('UPLOAD_INVALID_BLOB', 400);
    return existing;
  }

  let info;
  try {
    info = await input.head(input.blobUrl, { token: input.token });
  } catch {
    throw new UploadError('UPLOAD_BLOB_NOT_FOUND', 404);
  }

  const pathname = normalizedPathname(info.pathname);
  if (!pathname.startsWith(uploadPathPrefix(input.session.id))) {
    await deleteBlobsBestEffort(input.deleteBlobs, [input.blobUrl]);
    throw new UploadError('UPLOAD_INVALID_PATH', 400);
  }

  const type = uploadFileType(info.contentType);
  if (!type) {
    await deleteBlobsBestEffort(input.deleteBlobs, [input.blobUrl]);
    throw new UploadError('UPLOAD_INVALID_TYPE', 415);
  }
  if (info.size <= 0 || info.size > MAX_UPLOAD_BYTES) {
    await deleteBlobsBestEffort(input.deleteBlobs, [input.blobUrl]);
    throw new UploadError('UPLOAD_TOO_LARGE', 413);
  }

  const usage = await input.store.usage(input.session.id);
  if (usage.files >= MAX_UPLOAD_FILES || usage.bytes + info.size > MAX_UPLOAD_SESSION_BYTES) {
    await deleteBlobsBestEffort(input.deleteBlobs, [input.blobUrl]);
    throw new UploadError('UPLOAD_RATE_LIMITED', 429);
  }

  return input.store.addFile({
    id: randomUUID(),
    sessionId: input.session.id,
    blobUrl: input.blobUrl,
    type,
    mime: info.contentType,
    size: info.size,
  }).then((file) => {
    if (file.sessionId !== input.session.id) throw new UploadError('UPLOAD_INVALID_BLOB', 400);
    return file;
  });
}

export async function recordCompletedUploadFromTokenPayload(input: {
  tokenPayload: string | null | undefined;
  blobUrl: string;
  store: UploadStore;
  head: HeadBlob;
  deleteBlobs: (urls: string[]) => Promise<void>;
  now: Date;
  token?: string;
}): Promise<UploadFileRecord> {
  const payload = parseJson(input.tokenPayload);
  if (!payload || typeof payload.sessionId !== 'string') {
    throw new UploadError('UPLOAD_INVALID_PAYLOAD', 400);
  }
  const session = await input.store.findSessionById(payload.sessionId);
  if (!session) {
    await deleteBlobsBestEffort(input.deleteBlobs, [input.blobUrl]);
    throw new UploadError('UPLOAD_SESSION_NOT_FOUND', 404);
  }
  return recordCompletedUpload({ ...input, session });
}

async function deleteBlobsBestEffort(
  deleteBlobs: (urls: string[]) => Promise<void>,
  urls: string[],
) {
  try {
    await deleteBlobs(urls);
  } catch {
    // A falha ao apagar não deve impedir a resposta de validação.
  }
}
