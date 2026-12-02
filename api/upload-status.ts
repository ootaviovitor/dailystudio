import { del } from '@vercel/blob';
import { databasePool } from './_lib/database.ts';
import { cleanupUploads } from './_lib/uploadCleanup.ts';
import {
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_FILES,
  MAX_UPLOAD_SESSION_BYTES,
  ALLOWED_UPLOAD_TYPES,
} from '../src/phone/protocol.ts';
import {
  UploadError,
  hashToken,
  isExpired,
  isSessionToken,
  jsonError,
  readJson,
  sameOrigin,
  uploadHeaders,
} from './_lib/uploadShared.ts';
import { createUploadStore, type UploadStore } from './_lib/uploadStore.ts';

type Deps = {
  store: UploadStore;
  now: () => Date;
  deleteBlobs: (urls: string[]) => Promise<void>;
};

export async function handleUploadStatusRequest(
  request: Request,
  env = process.env,
  deps: Partial<Deps> = {},
): Promise<Response> {
  if (request.method !== 'POST') {
    return Response.json({ code: 'METHOD_NOT_ALLOWED' }, {
      status: 405, headers: { ...uploadHeaders, Allow: 'POST' },
    });
  }
  if (!sameOrigin(request)) return jsonError('INVALID_ORIGIN', 403);
  if (!deps.store && !env.EDITOR_DATABASE_URL) return jsonError('UPLOAD_UNAVAILABLE', 503);

  const body = await readJson(request);
  if (!isSessionToken(body?.token)) return jsonError('UPLOAD_TOKEN_REQUIRED', 400);

  const store = deps.store ?? createUploadStore(databasePool(env.EDITOR_DATABASE_URL!));
  const now = deps.now ?? (() => new Date());
  const deleteBlobs = deps.deleteBlobs ?? ((urls: string[]) => del(urls, { token: env.BLOB_READ_WRITE_TOKEN }));
  const current = now();

  try {
    const session = await store.findSessionByTokenHash(hashToken(body.token));
    if (!session) return jsonError('UPLOAD_SESSION_NOT_FOUND', 404);
    if (isExpired(session.expiresAt, current)) {
      await cleanupUploads(store, deleteBlobs, current).catch(() => {});
      return jsonError('UPLOAD_SESSION_EXPIRED', 410);
    }
    await cleanupUploads(store, deleteBlobs, current).catch(() => {});
    return Response.json({
      session: {
        id: session.id,
        expiresAt: session.expiresAt.toISOString(),
        remainingSeconds: Math.max(0, Math.floor((session.expiresAt.getTime() - current.getTime()) / 1000)),
      },
      limits: {
        maxBytes: MAX_UPLOAD_BYTES,
        maxFiles: MAX_UPLOAD_FILES,
        maxSessionBytes: MAX_UPLOAD_SESSION_BYTES,
        allowedTypes: [...ALLOWED_UPLOAD_TYPES],
      },
    }, { headers: uploadHeaders });
  } catch (error) {
    if (error instanceof UploadError) return jsonError(error.code, error.status);
    console.error('Upload status failed', error instanceof Error ? error.name : 'unknown');
    return jsonError('UPLOAD_UNAVAILABLE', 503);
  }
}

export default { fetch: (request: Request) => handleUploadStatusRequest(request) };
