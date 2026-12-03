import type { Pool } from 'pg';
import { handleNeonAuthRequest } from './neon-auth.ts';
import { databasePool } from './_lib/database.ts';
import { authenticateEditor } from './_lib/editorAuth.ts';
import { snapshotSchema, syncRequestSchema, type SyncRequest } from '../src/store/workspaceModel.ts';

const headers = { 'Cache-Control': 'no-store' };
const maxBytes = 3 * 1024 * 1024;

export async function syncWorkspace(database: Pool, account: string, changes?: SyncRequest) {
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
    const { rows: [row] } = await client.query(
      'SELECT document, COALESCE(revision, 0) AS revision, mutation_id AS "documentMutation", ' +
      "COALESCE(jsonb_agg(item ORDER BY position DESC) FILTER (WHERE kind = 'favorite' AND item IS NOT NULL), '[]') AS favorites, " +
      "COALESCE(jsonb_agg(item ORDER BY position DESC) FILTER (WHERE kind = 'template' AND item IS NOT NULL), '[]') AS templates " +
      'FROM (SELECT $1::text AS id) account LEFT JOIN daily_studio.documents ON account_id = account.id ' +
      'LEFT JOIN daily_studio.library library ON library.account_id = account.id GROUP BY document, revision, mutation_id',
      [account],
    );
    const snapshot = snapshotSchema.parse(row);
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

  const auth = await authenticateEditor(request, env, verifySession);
  if (auth instanceof Response) return auth;

  try {
    if (!env.EDITOR_DATABASE_URL) {
      return Response.json({ code: 'SYNC_UNAVAILABLE' }, { status: 503, headers });
    }
    const snapshot = await syncWorkspace(databasePool(env.EDITOR_DATABASE_URL), auth.userId, changes);
    return Response.json(snapshot, { headers });
  } catch (error) {
    console.error('Editor sync failed', error instanceof Error ? error.name : 'unknown');
    return Response.json({ code: 'SYNC_UNAVAILABLE' }, { status: 503, headers });
  }
}

export default { fetch: (request: Request) => handleEditorRequest(request) };
