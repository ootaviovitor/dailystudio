import assert from 'node:assert/strict';
import test from 'node:test';
import { handleUploadSessionsRequest } from '../api/upload-sessions.ts';
import { handleUploadStatusRequest } from '../api/upload-status.ts';
import { handleUploadFileRequest } from '../api/upload-file.ts';
import { authorizeUpload, recordCompletedUpload } from '../api/_lib/uploadRules.ts';
import { createSessionToken, hashToken, UploadError } from '../api/_lib/uploadShared.ts';
import type {
  UploadFileRecord,
  UploadSessionRecord,
  UploadStore,
  UploadUsage,
} from '../api/_lib/uploadStore.ts';
import type { UploadFileType } from '../src/phone/protocol.ts';

const ORIGIN = 'https://editor.test';
const USER = 'user-1';

type MemoryStore = UploadStore & {
  sessions: Map<string, UploadSessionRecord>;
  files: Map<string, UploadFileRecord>;
};

function memoryStore(): MemoryStore {
  const sessions = new Map<string, UploadSessionRecord>();
  const files = new Map<string, UploadFileRecord>();

  const store: MemoryStore = {
    sessions,
    files,

    async createSession(input) {
      const record = { ...input, createdAt: new Date() };
      sessions.set(record.id, record);
      return record;
    },
    async findSessionByTokenHash(tokenHash) {
      return [...sessions.values()].find((session) => session.tokenHash === tokenHash) ?? null;
    },
    async findSessionById(id) {
      return sessions.get(id) ?? null;
    },
    async findSessionForUser(id, userId) {
      const session = sessions.get(id);
      return session?.userId === userId ? session : null;
    },
    async renewSession(id, userId, expiresAt) {
      const session = sessions.get(id);
      if (!session || session.userId !== userId) return null;
      session.expiresAt = expiresAt;
      return session;
    },
    async deleteSession(id, userId) {
      const session = sessions.get(id);
      if (!session || session.userId !== userId) return [];
      const urls = [...files.values()].filter((file) => file.sessionId === id).map((file) => file.blobUrl);
      for (const [fileId, file] of files) if (file.sessionId === id) files.delete(fileId);
      sessions.delete(id);
      return urls;
    },
    async listPendingFiles(sessionId) {
      return [...files.values()].filter((file) => file.sessionId === sessionId && !file.consumedAt);
    },
    async usage(sessionId): Promise<UploadUsage> {
      const scoped = [...files.values()].filter((file) => file.sessionId === sessionId);
      return { files: scoped.length, bytes: scoped.reduce((total, file) => total + file.size, 0) };
    },
    async findFileByBlobUrl(blobUrl) {
      return [...files.values()].find((file) => file.blobUrl === blobUrl) ?? null;
    },
    async addFile(input) {
      const record = { ...input, createdAt: new Date(), consumedAt: null };
      files.set(record.id, record);
      return record;
    },
    async claimFile(id, userId) {
      const file = files.get(id);
      const session = file && sessions.get(file.sessionId);
      if (!file || !session || session.userId !== userId || file.consumedAt) return null;
      file.consumedAt = new Date();
      return file;
    },
    async releaseFile(id) {
      const file = files.get(id);
      if (file) file.consumedAt = null;
    },
    async deleteFiles(ids) {
      for (const id of ids) files.delete(id);
    },
    async takeExpiredFiles(now, limit) {
      return [...files.values()]
        .filter((file) => (sessions.get(file.sessionId)?.expiresAt.getTime() ?? 0) < now.getTime())
        .slice(0, limit);
    },
    async takeConsumedFiles(now, limit) {
      return [...files.values()]
        .filter((file) => file.consumedAt && file.consumedAt.getTime() < now.getTime() - 3_600_000)
        .slice(0, limit);
    },
    async deleteExpiredSessions(now) {
      for (const [id, session] of sessions) {
        if (session.expiresAt.getTime() >= now.getTime()) continue;
        if ([...files.values()].some((file) => file.sessionId === id)) continue;
        sessions.delete(id);
      }
    },
  };
  return store;
}

function authRequest(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set('Cookie', 'token=fixture');
  headers.set('X-Editor-Account', USER);
  headers.set('Origin', ORIGIN);
  return new Request(`${ORIGIN}${path}`, { ...init, headers });
}

const verifiedSession = async () => Response.json({
  user: { id: USER, emailVerified: true },
  session: { id: 'session-1' },
});

function jsonRequest(path: string, body: unknown, init: RequestInit = {}) {
  return authRequest(path, {
    ...init,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function createSession(store: UploadStore, now = new Date()) {
  const response = await handleUploadSessionsRequest(
    authRequest('/api/upload-sessions', { method: 'POST' }),
    {},
    { store, now: () => now, verifySession: verifiedSession },
  );
  assert.equal(response.status, 201);
  return response.json() as Promise<{
    session: { id: string; token: string; url: string; expiresAt: string };
  }>;
}

async function addFile(store: MemoryStore, sessionId: string, input: Partial<UploadFileRecord> = {}) {
  return store.addFile({
    id: input.id ?? crypto.randomUUID(),
    sessionId,
    blobUrl: input.blobUrl ?? `https://blob.test/uploads/${sessionId}/file-${crypto.randomUUID()}.jpg`,
    type: (input.type ?? 'image') as UploadFileType,
    mime: input.mime ?? 'image/jpeg',
    size: input.size ?? 1024,
  });
}

test('an authenticated editor creates a short-lived session and receives the phone URL', async () => {
  const store = memoryStore();
  const now = new Date('2026-01-01T00:00:00Z');
  const body = await createSession(store, now);
  const session = [...store.sessions.values()][0];

  assert.equal(session.userId, USER);
  assert.equal(session.tokenHash, hashToken(body.session.token));
  assert.notEqual(session.tokenHash, body.session.token);
  assert.equal(session.expiresAt.getTime(), now.getTime() + 10 * 60 * 1000);
  assert.equal(body.session.url, `${ORIGIN}/enviar#${body.session.token}`);
  assert.equal(body.session.expiresAt, session.expiresAt.toISOString());
});

test('session creation rejects unauthenticated requests and cross-origin writes', async () => {
  const store = memoryStore();
  const unauthenticated = await handleUploadSessionsRequest(
    new Request(`${ORIGIN}/api/upload-sessions`, { method: 'POST' }),
    {},
    { store },
  );
  assert.equal(unauthenticated.status, 401);

  const crossOrigin = await handleUploadSessionsRequest(
    new Request(`${ORIGIN}/api/upload-sessions`, {
      method: 'POST',
      headers: {
        Cookie: 'token=fixture',
        'X-Editor-Account': USER,
        Origin: 'https://other.test',
      },
    }),
    {},
    { store, verifySession: verifiedSession },
  );
  assert.equal(crossOrigin.status, 403);
});

test('the mobile status endpoint hides the session for an invalid token', async () => {
  const store = memoryStore();
  const missing = await handleUploadStatusRequest(
    new Request(`${ORIGIN}/api/upload-status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ token: createSessionToken() }),
    }),
    {},
    { store },
  );
  assert.equal(missing.status, 404);

  const malformed = await handleUploadStatusRequest(
    new Request(`${ORIGIN}/api/upload-status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ token: 'short' }),
    }),
    {},
    { store },
  );
  assert.equal(malformed.status, 400);
});

test('an expired session is rejected and cannot authorize new uploads', async () => {
  const store = memoryStore();
  const now = new Date('2026-01-01T00:00:00Z');
  const body = await createSession(store, now);
  const later = new Date(now.getTime() + 11 * 60 * 1000);

  await assert.rejects(
    authorizeUpload({
      pathname: `uploads/${body.session.id}/photo.jpg`,
      clientPayload: JSON.stringify({ token: body.session.token, type: 'image/jpeg', size: 1024 }),
      store,
      now: later,
    }),
    (error: unknown) => error instanceof UploadError && error.code === 'UPLOAD_SESSION_EXPIRED',
  );

  const status = await handleUploadStatusRequest(
    new Request(`${ORIGIN}/api/upload-status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ token: body.session.token }),
    }),
    {},
    { store, now: () => later },
  );
  assert.equal(status.status, 410);
});

test('the upload rules reject invalid types and oversized files', async () => {
  const store = memoryStore();
  const now = new Date();
  const body = await createSession(store, now);
  const sessionId = body.session.id;

  await assert.rejects(
    authorizeUpload({
      pathname: `uploads/${sessionId}/photo.gif`,
      clientPayload: JSON.stringify({ token: body.session.token, type: 'image/gif', size: 1024 }),
      store,
      now,
    }),
    (error: unknown) => error instanceof UploadError && error.code === 'UPLOAD_INVALID_TYPE',
  );

  await assert.rejects(
    authorizeUpload({
      pathname: `uploads/${sessionId}/photo.jpg`,
      clientPayload: JSON.stringify({ token: body.session.token, type: 'image/jpeg', size: 101 * 1024 * 1024 }),
      store,
      now,
    }),
    (error: unknown) => error instanceof UploadError && error.code === 'UPLOAD_TOO_LARGE',
  );

  await assert.rejects(
    authorizeUpload({
      pathname: `uploads/other-session/photo.jpg`,
      clientPayload: JSON.stringify({ token: body.session.token, type: 'image/jpeg', size: 1024 }),
      store,
      now,
    }),
    (error: unknown) => error instanceof UploadError && error.code === 'UPLOAD_INVALID_PATH',
  );
});

test('a session stops authorizing uploads after ten files', async () => {
  const store = memoryStore();
  const now = new Date();
  const body = await createSession(store, now);
  for (let index = 0; index < 10; index += 1) {
    await addFile(store, body.session.id, { size: 1024 });
  }

  await assert.rejects(
    authorizeUpload({
      pathname: `uploads/${body.session.id}/photo.jpg`,
      clientPayload: JSON.stringify({ token: body.session.token, type: 'image/jpeg', size: 1024 }),
      store,
      now,
    }),
    (error: unknown) => error instanceof UploadError && error.code === 'UPLOAD_RATE_LIMITED',
  );
});

test('a completed upload is verified against the blob metadata and registered once', async () => {
  const store = memoryStore();
  const now = new Date();
  const body = await createSession(store, now);
  const session = store.sessions.get(body.session.id)!;
  const url = `https://blob.test/uploads/${session.id}/photo.jpg`;
  const deleted: string[] = [];
  let heads = 0;

  const head = async () => {
    heads += 1;
    return { size: 2048, contentType: 'image/jpeg', pathname: `uploads/${session.id}/photo.jpg`, url };
  };
  const input = {
    session,
    blobUrl: url,
    store,
    head,
    deleteBlobs: async (urls: string[]) => { deleted.push(...urls); },
    now,
  };

  const first = await recordCompletedUpload(input);
  const second = await recordCompletedUpload(input);
  assert.equal(first.id, second.id);
  assert.equal(heads, 1);
  assert.equal(deleted.length, 0);
  assert.deepEqual(await store.usage(session.id), { files: 1, bytes: 2048 });
});

test('an invalid completed blob is deleted and not registered', async () => {
  const store = memoryStore();
  const now = new Date();
  const body = await createSession(store, now);
  const session = store.sessions.get(body.session.id)!;
  const deleted: string[] = [];

  await assert.rejects(
    recordCompletedUpload({
      session,
      blobUrl: `https://blob.test/uploads/${session.id}/clip.mp4`,
      store,
      head: async () => ({
        size: 2048,
        contentType: 'application/pdf',
        pathname: `uploads/${session.id}/clip.mp4`,
        url: `https://blob.test/uploads/${session.id}/clip.mp4`,
      }),
      deleteBlobs: async (urls: string[]) => { deleted.push(...urls); },
      now,
    }),
    (error: unknown) => error instanceof UploadError && error.code === 'UPLOAD_INVALID_TYPE',
  );
  assert.deepEqual(deleted, [`https://blob.test/uploads/${session.id}/clip.mp4`]);
  assert.equal((await store.usage(session.id)).files, 0);
});

test('the editor consumes a pending file once and the blob is removed', async () => {
  const store = memoryStore();
  const body = await createSession(store);
  const file = await addFile(store, body.session.id);
  const deleted: string[] = [];
  const deps = {
    store,
    verifySession: verifiedSession,
    deleteBlobs: async (urls: string[]) => { deleted.push(...urls); },
  };

  const response = await handleUploadFileRequest(
    jsonRequest('/api/upload-file', { id: file.id }),
    {},
    deps,
  );
  assert.equal(response.status, 204);
  assert.deepEqual(deleted, [file.blobUrl]);

  const again = await handleUploadFileRequest(
    jsonRequest('/api/upload-file', { id: file.id }),
    {},
    deps,
  );
  assert.equal(again.status, 410);
  assert.deepEqual(deleted, [file.blobUrl]);
});

test('the authenticated download proxy streams the file and removes the blob', async () => {
  const store = memoryStore();
  const body = await createSession(store);
  const file = await addFile(store, body.session.id, { size: 5, mime: 'image/png' });
  const deleted: string[] = [];

  const response = await handleUploadFileRequest(
    authRequest(`/api/upload-file?id=${file.id}`),
    {},
    {
      store,
      verifySession: verifiedSession,
      fetchBlob: async () => new Response('hello', {
        headers: { 'Content-Type': 'image/png' },
      }),
      deleteBlobs: async (urls: string[]) => { deleted.push(...urls); },
    },
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Type'), 'image/png');
  assert.equal(await response.text(), 'hello');
  assert.deepEqual(deleted, [file.blobUrl]);
});

test('closing a session removes its pending files and blobs', async () => {
  const store = memoryStore();
  const body = await createSession(store);
  const file = await addFile(store, body.session.id);
  const deleted: string[] = [];

  const response = await handleUploadSessionsRequest(
    authRequest(`/api/upload-sessions?id=${body.session.id}`, { method: 'DELETE' }),
    {},
    {
      store,
      verifySession: verifiedSession,
      deleteBlobs: async (urls: string[]) => { deleted.push(...urls); },
    },
  );
  assert.equal(response.status, 204);
  assert.equal(store.sessions.size, 0);
  assert.equal(store.files.size, 0);
  assert.deepEqual(deleted, [file.blobUrl]);
});
