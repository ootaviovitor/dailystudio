import { del } from '@vercel/blob';
import { handleNeonAuthRequest } from './neon-auth.ts';
import { authenticateEditor } from './_lib/editorAuth.ts';
import { databasePool } from './_lib/database.ts';
import { uploadExtension } from '../src/phone/protocol.ts';
import {
  UploadError,
  isUuid,
  jsonError,
  readJson,
  sameOrigin,
  uploadHeaders,
} from './_lib/uploadShared.ts';
import { createUploadStore, type UploadStore } from './_lib/uploadStore.ts';

type Deps = {
  store: UploadStore;
  verifySession: typeof handleNeonAuthRequest;
  fetchBlob: (url: string) => Promise<Response>;
  deleteBlobs: (urls: string[]) => Promise<void>;
};

export async function handleUploadFileRequest(
  request: Request,
  env = process.env,
  deps: Partial<Deps> = {},
): Promise<Response> {
  if (!['GET', 'POST'].includes(request.method)) {
    return Response.json({ code: 'METHOD_NOT_ALLOWED' }, {
      status: 405, headers: { ...uploadHeaders, Allow: 'GET, POST' },
    });
  }
  if (request.method === 'POST' && !sameOrigin(request)) return jsonError('INVALID_ORIGIN', 403);

  const auth = await authenticateEditor(request, env, deps.verifySession ?? handleNeonAuthRequest);
  if (auth instanceof Response) return auth;
  if (!deps.store && !env.EDITOR_DATABASE_URL) return jsonError('UPLOAD_UNAVAILABLE', 503);

  const store = deps.store ?? createUploadStore(databasePool(env.EDITOR_DATABASE_URL!));
  const deleteBlobs = deps.deleteBlobs ?? ((urls: string[]) => del(urls, { token: env.BLOB_READ_WRITE_TOKEN }));

  try {
    if (request.method === 'POST') {
      const body = await readJson(request);
      if (!isUuid(body?.id)) return jsonError('INVALID_FILE', 400);
      const file = await store.claimFile(body.id, auth.userId);
      if (!file) return jsonError('UPLOAD_FILE_UNAVAILABLE', 410);
      await deleteBlobs([file.blobUrl]).catch(() => {});
      return new Response(null, { status: 204, headers: uploadHeaders });
    }

    const id = new URL(request.url).searchParams.get('id');
    if (!isUuid(id)) return jsonError('INVALID_FILE', 400);
    const file = await store.claimFile(id, auth.userId);
    if (!file) return jsonError('UPLOAD_FILE_UNAVAILABLE', 410);

    const response = await (deps.fetchBlob ?? ((url: string) => fetch(url, { cache: 'no-store' })))(file.blobUrl);
    if (!response.ok || !response.body) {
      await store.releaseFile(file.id).catch(() => {});
      return jsonError('UPLOAD_DOWNLOAD_FAILED', 502);
    }

    const reader = response.body.getReader();
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const { done, value } = await reader.read();
          if (done) {
            controller.close();
            await deleteBlobs([file.blobUrl]).catch(() => {});
            return;
          }
          controller.enqueue(value);
        } catch (error) {
          controller.error(error);
          await deleteBlobs([file.blobUrl]).catch(() => {});
        }
      },
      async cancel() {
        await reader.cancel().catch(() => {});
        await deleteBlobs([file.blobUrl]).catch(() => {});
      },
    });

    return new Response(stream, {
      headers: {
        ...uploadHeaders,
        'Content-Type': file.mime,
        'Content-Length': String(file.size),
        'Content-Disposition': `attachment; filename="celular-${file.id}.${uploadExtension(file.mime)}"`,
      },
    });
  } catch (error) {
    if (error instanceof UploadError) return jsonError(error.code, error.status);
    console.error('Upload file request failed', error instanceof Error ? error.name : 'unknown');
    return jsonError('UPLOAD_UNAVAILABLE', 503);
  }
}

export default { fetch: (request: Request) => handleUploadFileRequest(request) };
