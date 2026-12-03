import { del, head } from '@vercel/blob';
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { databasePool } from './_lib/database.ts';
import { authorizeUpload, recordCompletedUploadFromTokenPayload } from './_lib/uploadRules.ts';
import { UploadError, jsonError, sameOrigin, uploadHeaders } from './_lib/uploadShared.ts';
import { createUploadStore, type UploadStore } from './_lib/uploadStore.ts';

type Deps = {
  store: UploadStore;
  now: () => Date;
  head: typeof head;
  deleteBlobs: (urls: string[]) => Promise<void>;
};

export async function handleUploadRequest(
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

  let body: HandleUploadBody;
  try {
    body = await request.json() as HandleUploadBody;
  } catch {
    return jsonError('UPLOAD_INVALID_REQUEST', 400);
  }

  const store = deps.store ?? createUploadStore(databasePool(env.EDITOR_DATABASE_URL!));
  const now = deps.now ?? (() => new Date());
  const headBlob = deps.head ?? head;
  const deleteBlobs = deps.deleteBlobs ?? ((urls: string[]) => del(urls, { token: env.BLOB_READ_WRITE_TOKEN }));

  try {
    const result = await handleUpload({
      body,
      request,
      token: env.BLOB_READ_WRITE_TOKEN,
      onBeforeGenerateToken: (pathname, clientPayload) => authorizeUpload({
        pathname,
        clientPayload,
        store,
        now: now(),
      }),
      onUploadCompleted: async ({ blob, tokenPayload }) => {
        try {
          await recordCompletedUploadFromTokenPayload({
            tokenPayload,
            blobUrl: blob.url,
            store,
            head: headBlob,
            deleteBlobs,
            now: now(),
            token: env.BLOB_READ_WRITE_TOKEN,
          });
        } catch (error) {
          console.error('Blob completion callback failed', error instanceof Error ? error.name : 'unknown');
        }
      },
    });
    return Response.json(result, { headers: uploadHeaders });
  } catch (error) {
    if (error instanceof UploadError) return jsonError(error.code, error.status);
    console.error('Blob upload token failed', error instanceof Error ? error.name : 'unknown');
    return jsonError('UPLOAD_INVALID_REQUEST', 400);
  }
}

export default { fetch: (request: Request) => handleUploadRequest(request) };
