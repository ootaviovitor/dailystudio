import { randomUUID } from 'node:crypto';
import { del } from '@vercel/blob';
import { handleNeonAuthRequest } from './neon-auth.ts';
import { authenticateEditor } from './_lib/editorAuth.ts';
import { databasePool } from './_lib/database.ts';
import { cleanupUploads } from './_lib/uploadCleanup.ts';
import {
  UPLOAD_SESSION_MS,
} from '../src/phone/protocol.ts';
import {
  UploadError,
  createSessionToken,
  hashToken,
  isExpired,
  isUuid,
  jsonError,
  readJson,
  sameOrigin,
  uploadHeaders,
  uploadPageUrl,
} from './_lib/uploadShared.ts';
import { createUploadStore, type UploadStore } from './_lib/uploadStore.ts';

type Deps = {
  store: UploadStore;
  verifySession: typeof handleNeonAuthRequest;
  now: () => Date;
  createToken: () => string;
  deleteBlobs: (urls: string[]) => Promise<void>;
};

function sessionJson(session: { id: string; expiresAt: Date }) {
  return { id: session.id, expiresAt: session.expiresAt.toISOString() };
}

export async function handleUploadSessionsRequest(
  request: Request,
  env = process.env,
  deps: Partial<Deps> = {},
): Promise<Response> {
  if (!['GET', 'POST', 'PATCH', 'DELETE'].includes(request.method)) {
    return Response.json({ code: 'METHOD_NOT_ALLOWED' }, {
      status: 405, headers: { ...uploadHeaders, Allow: 'GET, POST, PATCH, DELETE' },
    });
  }
  if (request.method !== 'GET' && !sameOrigin(request)) {
    return jsonError('INVALID_ORIGIN', 403);
  }

  const auth = await authenticateEditor(request, env, deps.verifySession ?? handleNeonAuthRequest);
  if (auth instanceof Response) return auth;

  if (!deps.store && !env.EDITOR_DATABASE_URL) return jsonError('UPLOAD_UNAVAILABLE', 503);
  if (request.method === 'POST' && !deps.store && !env.BLOB_READ_WRITE_TOKEN) {
    return jsonError('UPLOAD_UNAVAILABLE', 503);
  }

  const store = deps.store ?? createUploadStore(databasePool(env.EDITOR_DATABASE_URL!));
  const now = deps.now ?? (() => new Date());
  const deleteBlobs = deps.deleteBlobs ?? ((urls: string[]) => del(urls, { token: env.BLOB_READ_WRITE_TOKEN }));
  const current = now();

  try {
    if (request.method === 'POST') {
      const token = (deps.createToken ?? createSessionToken)();
      const expiresAt = new Date(current.getTime() + UPLOAD_SESSION_MS);
      const created = await store.createSession({
        id: randomUUID(),
        userId: auth.userId,
        tokenHash: hashToken(token),
        expiresAt,
      });
      await cleanupUploads(store, deleteBlobs, current).catch(() => {});
      return Response.json({
        session: { ...sessionJson(created), token, url: uploadPageUrl(request, token) },
      }, { status: 201, headers: uploadHeaders });
    }

    const id = new URL(request.url).searchParams.get('id');
    if (!isUuid(id)) return jsonError('INVALID_SESSION', 400);

    if (request.method === 'GET') {
      const session = await store.findSessionForUser(id, auth.userId);
      if (!session) return jsonError('UPLOAD_SESSION_NOT_FOUND', 404);
      if (isExpired(session.expiresAt, current)) {
        await cleanupUploads(store, deleteBlobs, current).catch(() => {});
        return jsonError('UPLOAD_SESSION_EXPIRED', 410);
      }
      const files = await store.listPendingFiles(session.id);
      return Response.json({
        session: sessionJson(session),
        files: files.map((file) => ({
          id: file.id,
          type: file.type,
          mime: file.mime,
          size: file.size,
          url: file.blobUrl,
          createdAt: file.createdAt.toISOString(),
        })),
      }, { headers: uploadHeaders });
    }

    if (request.method === 'PATCH') {
      const body = await readJson(request);
      if (!isUuid(body?.id)) return jsonError('INVALID_SESSION', 400);
      const session = await store.findSessionForUser(body.id, auth.userId);
      if (!session) return jsonError('UPLOAD_SESSION_NOT_FOUND', 404);
      if (isExpired(session.expiresAt, current)) return jsonError('UPLOAD_SESSION_EXPIRED', 410);
      const renewed = await store.renewSession(
        session.id,
        auth.userId,
        new Date(current.getTime() + UPLOAD_SESSION_MS),
      );
      if (!renewed) return jsonError('UPLOAD_SESSION_EXPIRED', 410);
      return Response.json({ session: sessionJson(renewed) }, { headers: uploadHeaders });
    }

    const session = await store.findSessionForUser(id, auth.userId);
    if (session) {
      const urls = await store.deleteSession(session.id, auth.userId);
      if (urls.length) await deleteBlobs(urls).catch(() => {});
    }
    await cleanupUploads(store, deleteBlobs, current).catch(() => {});
    return new Response(null, { status: 204, headers: uploadHeaders });
  } catch (error) {
    if (error instanceof UploadError) return jsonError(error.code, error.status);
    console.error('Upload session request failed', error instanceof Error ? error.name : 'unknown');
    return jsonError('UPLOAD_UNAVAILABLE', 503);
  }
}

export default { fetch: (request: Request) => handleUploadSessionsRequest(request) };
