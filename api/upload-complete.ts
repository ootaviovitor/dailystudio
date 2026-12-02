import { del, head } from '@vercel/blob';
import { databasePool } from './_lib/database.ts';
import { recordCompletedUpload } from './_lib/uploadRules.ts';
import {
  UploadError,
  hashToken,
  isExpired,
  isSessionToken,
  jsonError,
  normalizedPathname,
  readJson,
  sameOrigin,
  uploadHeaders,
  uploadPathPrefix,
} from './_lib/uploadShared.ts';
import { createUploadStore, type UploadStore } from './_lib/uploadStore.ts';

type Deps = {
  store: UploadStore;
  now: () => Date;
  head: typeof head;
  deleteBlobs: (urls: string[]) => Promise<void>;
};

export async function handleUploadCompleteRequest(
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
  if (!env.BLOB_READ_WRITE_TOKEN && !deps.store) return jsonError('UPLOAD_UNAVAILABLE', 503);

  const body = await readJson(request);
  if (!isSessionToken(body?.token) || typeof body?.url !== 'string' || !URL.canParse(body.url)) {
    return jsonError('UPLOAD_INVALID_REQUEST', 400);
  }

  const store = deps.store ?? createUploadStore(databasePool(env.EDITOR_DATABASE_URL!));
  const now = deps.now ?? (() => new Date());
  const headBlob = deps.head ?? head;
  const deleteBlobs = deps.deleteBlobs ?? ((urls: string[]) => del(urls, { token: env.BLOB_READ_WRITE_TOKEN }));
  const current = now();

  try {
    const session = await store.findSessionByTokenHash(hashToken(body.token));
    if (!session) return jsonError('UPLOAD_SESSION_NOT_FOUND', 404);
    if (isExpired(session.expiresAt, current)) {
      await deleteBlobs([body.url]).catch(() => {});
      return jsonError('UPLOAD_SESSION_EXPIRED', 410);
    }

    const pathname = normalizedPathname(new URL(body.url).pathname);
    if (!pathname.startsWith(uploadPathPrefix(session.id))) {
      await deleteBlobs([body.url]).catch(() => {});
      return jsonError('UPLOAD_INVALID_PATH', 400);
    }

    const file = await recordCompletedUpload({
      session,
      blobUrl: body.url,
      store,
      head: headBlob,
      deleteBlobs,
      now: current,
      token: env.BLOB_READ_WRITE_TOKEN,
    });
    return Response.json({
      file: {
        id: file.id,
        type: file.type,
        mime: file.mime,
        size: file.size,
        createdAt: file.createdAt.toISOString(),
      },
    }, { headers: uploadHeaders });
  } catch (error) {
    if (error instanceof UploadError) return jsonError(error.code, error.status);
    console.error('Upload completion failed', error instanceof Error ? error.name : 'unknown');
    return jsonError('UPLOAD_UNAVAILABLE', 503);
  }
}

export default { fetch: (request: Request) => handleUploadCompleteRequest(request) };
