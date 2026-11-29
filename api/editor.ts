import pg from 'pg';
import { attachDatabasePool } from '@vercel/functions';
import { handleNeonAuthRequest } from './neon-auth.ts';
import { syncRequestSchema, type EditorSnapshot, type SyncRequest } from '../src/store/workspaceModel.ts';

const headers = { 'Cache-Control': 'no-store' };
const maxBytes = 3 * 1024 * 1024;
let pool: pg.Pool | undefined;

function workspacePool(connectionString: string) {
  if (!pool) {
    pool = new pg.Pool({ connectionString, max: 4, connectionTimeoutMillis: 6000 });
    if (process.env.VERCEL) attachDatabasePool(pool);
  }
  return pool;
}

export async function syncWorkspace(database: pg.Pool, account: string, changes?: SyncRequest): Promise<EditorSnapshot> {
  const client = await database.connect();
  try {
    await client.query('BEGIN');
    const draft = changes?.draft;
    if (draft) {
      const values = [account, draft.baseRevision, draft.id, draft.document];
      if (draft.baseRevision === 0) {
        await client.query(
          'INSERT INTO daily_studio.documents VALUES ($1, $2::integer + 1, $3, $4) ON CONFLICT DO NOTHING',
          values,
        );
      } else {
        await client.query(
          'UPDATE daily_studio.documents SET revision = revision + 1, mutation_id = $3, document = $4 WHERE account_id = $1 AND revision = $2 AND mutation_id <> $3',
          values,
        );
      }
    }
    for (const change of changes?.items ?? []) {
      // A null item is a tombstone. Replaying an older import cannot recreate it.
      await client.query(
        'INSERT INTO daily_studio.library (account_id, kind, item_id, item) VALUES ($1, $2, $3, $4) ' +
        'ON CONFLICT (account_id, kind, item_id) DO UPDATE SET item = NULL WHERE excluded.item IS NULL',
        [account, change.kind, change.id, change.value],
      );
    }
    const { rows: [snapshot] } = await client.query<EditorSnapshot>(
      'SELECT document, COALESCE(revision, 0) AS revision, mutation_id AS "documentMutation", ' +
      "COALESCE(jsonb_agg(item ORDER BY position DESC) FILTER (WHERE kind = 'favorite' AND item IS NOT NULL), '[]') AS favorites, " +
      "COALESCE(jsonb_agg(item ORDER BY position DESC) FILTER (WHERE kind = 'template' AND item IS NOT NULL), '[]') AS templates " +
      'FROM (SELECT $1::text AS id) account LEFT JOIN daily_studio.documents ON account_id = account.id ' +
      'LEFT JOIN daily_studio.library library ON library.account_id = account.id GROUP BY document, revision, mutation_id',
      [account],
    );
    await client.query('COMMIT');
    return snapshot;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function handleEditorRequest(
  request: Request,
  env = process.env,
  verifySession = handleNeonAuthRequest,
): Promise<Response> {
  const origin = new URL(request.url).origin;
  if (request.method !== 'GET' && request.method !== 'POST') {
    return Response.json({ code: 'METHOD_NOT_ALLOWED' }, { status: 405, headers });
  }
  if (request.method === 'POST' && request.headers.get('Origin') !== origin) {
    return Response.json({ code: 'INVALID_ORIGIN' }, { status: 403, headers });
  }
  const cookie = request.headers.get('Cookie');
  const expectedAccount = request.headers.get('X-Editor-Account');
  if (!cookie || !expectedAccount) return Response.json({ code: 'UNAUTHORIZED' }, { status: 401, headers });

  let changes: SyncRequest | undefined;
  if (request.method === 'POST') {
    try {
      if (Number(request.headers.get('Content-Length')) > maxBytes) {
        return Response.json({ code: 'TOO_LARGE' }, { status: 413, headers });
      }
      const body = await request.text();
      if (body.length > maxBytes) return Response.json({ code: 'TOO_LARGE' }, { status: 413, headers });
      changes = syncRequestSchema.parse(JSON.parse(body));
    } catch {
      return Response.json({ code: 'INVALID_MONTAGE' }, { status: 400, headers });
    }
  }

  try {
    const response = await verifySession(new Request(new URL('/api/auth/get-session', origin), {
      headers: { Cookie: cookie, Origin: origin },
    }), env);
    if (!response.ok && response.status !== 401) {
      return Response.json({ code: 'AUTH_UNAVAILABLE' }, { status: 503, headers });
    }
    const session = response.ok ? await response.json() : null;
    if (!session?.session || session.user?.emailVerified !== true || session.user.id !== expectedAccount) {
      return Response.json({ code: 'UNAUTHORIZED' }, { status: 401, headers });
    }
    if (!env.EDITOR_DATABASE_URL) {
      return Response.json({ code: 'SYNC_UNAVAILABLE' }, { status: 503, headers });
    }
    const snapshot = await syncWorkspace(workspacePool(env.EDITOR_DATABASE_URL), session.user.id, changes);
    return Response.json(snapshot, { headers });
  } catch (error) {
    console.error('Editor sync failed', error instanceof Error ? error.name : 'unknown');
    return Response.json({ code: 'SYNC_UNAVAILABLE' }, { status: 503, headers });
  }
}

export default { fetch: (request: Request) => handleEditorRequest(request) };
