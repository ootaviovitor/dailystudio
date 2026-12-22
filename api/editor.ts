import type { Pool, PoolClient } from 'pg';
import { handleNeonAuthRequest } from './neon-auth.ts';
import { databasePool } from './_lib/database.ts';
import { authenticateEditor } from './_lib/editorAuth.ts';
import {
  favoriteSchema, normalizeProject, projectSchema, snapshotSchema, syncRequestSchema, templateSchema,
  type EditorSnapshot, type ItemChange, type ProjectSummary, type ProjectWriteResult, type SyncRequest,
} from '../src/store/workspaceModel.ts';
import type { DesignProject, FavoriteLayer, SavedTemplate } from '../src/types.ts';

const headers = { 'Cache-Control': 'no-store' };
const maxBytes = 3 * 1024 * 1024;
const legacyProjectId = 'legacy-main';
const projectIdPattern = /^[\w-]{1,128}$/;

export interface StoredProject {
  projectId: string;
  revision: number;
  mutationId: string;
  document: DesignProject;
  deleted: boolean;
}

export interface EditorClient {
  getProject(accountId: string, projectId: string): Promise<StoredProject | null>;
  listProjects(accountId: string): Promise<StoredProject[]>;
  insertProject(
    accountId: string, projectId: string, revision: number, mutationId: string, document: DesignProject,
  ): Promise<boolean>;
  updateProject(
    accountId: string, projectId: string, baseRevision: number, mutationId: string, document: DesignProject,
  ): Promise<boolean>;
  tombstoneProject(accountId: string, projectId: string, baseRevision: number, mutationId: string): Promise<boolean>;
  upsertItem(accountId: string, change: ItemChange): Promise<void>;
  listFavorites(accountId: string): Promise<FavoriteLayer[]>;
  listTemplates(accountId: string): Promise<SavedTemplate[]>;
}

type ProjectRow = {
  project_id: string;
  revision: number;
  mutation_id: string;
  document: unknown;
  deleted_at: Date | string | null;
};

function storedProject(row: ProjectRow): StoredProject {
  return {
    projectId: row.project_id,
    revision: row.revision,
    mutationId: row.mutation_id,
    document: normalizeProject(row.document),
    deleted: row.deleted_at !== null,
  };
}

class SqlEditorClient implements EditorClient {
  private readonly client: PoolClient;

  constructor(client: PoolClient) {
    this.client = client;
  }

  async getProject(accountId: string, projectId: string) {
    const { rows } = await this.client.query<ProjectRow>(
      'SELECT project_id, revision, mutation_id, document, deleted_at ' +
      'FROM daily_studio.projects WHERE account_id = $1 AND project_id = $2 FOR UPDATE',
      [accountId, projectId],
    );
    return rows[0] ? storedProject(rows[0]) : null;
  }

  async listProjects(accountId: string) {
    const { rows } = await this.client.query<ProjectRow>(
      'SELECT project_id, revision, mutation_id, document, deleted_at ' +
      'FROM daily_studio.projects WHERE account_id = $1 ORDER BY updated_at DESC, project_id ASC',
      [accountId],
    );
    return rows.map(storedProject);
  }

  async insertProject(
    accountId: string, projectId: string, revision: number, mutationId: string, document: DesignProject,
  ) {
    const result = await this.client.query(
      'INSERT INTO daily_studio.projects (account_id, project_id, revision, mutation_id, document) ' +
      'VALUES ($1, $2, $3, $4, $5) ON CONFLICT (account_id, project_id) DO NOTHING',
      [accountId, projectId, revision, mutationId, document],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async updateProject(
    accountId: string, projectId: string, baseRevision: number, mutationId: string, document: DesignProject,
  ) {
    const result = await this.client.query(
      'UPDATE daily_studio.projects SET revision = $3 + 1, mutation_id = $4, document = $5, updated_at = now() ' +
      'WHERE account_id = $1 AND project_id = $2 AND revision = $3 AND deleted_at IS NULL AND mutation_id <> $4',
      [accountId, projectId, baseRevision, mutationId, document],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async tombstoneProject(accountId: string, projectId: string, baseRevision: number, mutationId: string) {
    const result = await this.client.query(
      'UPDATE daily_studio.projects SET deleted_at = now(), revision = $3 + 1, mutation_id = $4, updated_at = now() ' +
      'WHERE account_id = $1 AND project_id = $2 AND revision = $3 AND deleted_at IS NULL',
      [accountId, projectId, baseRevision, mutationId],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async upsertItem(accountId: string, change: ItemChange) {
    // A null item is a tombstone. Replaying an older import cannot recreate it.
    await this.client.query(
      'INSERT INTO daily_studio.library (account_id, kind, item_id, item) VALUES ($1, $2, $3, $4) ' +
      'ON CONFLICT (account_id, kind, item_id) DO UPDATE SET item = NULL WHERE excluded.item IS NULL',
      [accountId, change.kind, change.id, change.value],
    );
  }

  async listFavorites(accountId: string) {
    const { rows } = await this.client.query<{ item: unknown }>(
      "SELECT item FROM daily_studio.library WHERE account_id = $1 AND kind = 'favorite' AND item IS NOT NULL " +
      'ORDER BY position DESC',
      [accountId],
    );
    return rows.map((row) => favoriteSchema.parse(row.item));
  }

  async listTemplates(accountId: string) {
    const { rows } = await this.client.query<{ item: unknown }>(
      "SELECT item FROM daily_studio.library WHERE account_id = $1 AND kind = 'template' AND item IS NOT NULL " +
      'ORDER BY position DESC',
      [accountId],
    );
    return rows.map((row) => templateSchema.parse(row.item));
  }
}

type DraftWrite = {
  projectId: string;
  mutationId: string;
  baseRevision: number;
  document: DesignProject;
};

function summarize(project: StoredProject): ProjectSummary {
  const { document } = project;
  return {
    id: project.projectId,
    name: document.name,
    formatId: document.formatId,
    screenCount: document.screens.length,
    revision: project.revision,
    updatedAt: document.updatedAt,
    archivedAt: document.archivedAt,
    mutationId: project.mutationId,
  };
}

function conflictResult(projectId: string, project: StoredProject | null): ProjectWriteResult {
  if (project?.deleted) {
    return {
      projectId,
      status: 'deleted',
      revision: project.revision,
      mutationId: project.mutationId,
    };
  }
  return {
    projectId,
    status: 'conflict',
    revision: project?.revision ?? 0,
    mutationId: project?.mutationId ?? null,
    document: project?.document ?? null,
  };
}

function deletedResult(projectId: string, project: StoredProject | null): ProjectWriteResult {
  return {
    projectId,
    status: 'deleted',
    revision: project?.revision ?? 0,
    mutationId: project?.mutationId ?? null,
  };
}

export async function applyEditorSync(
  client: EditorClient,
  account: string,
  changes?: SyncRequest,
  options: { projectId?: string | null } = {},
): Promise<EditorSnapshot> {
  const results: ProjectWriteResult[] = [];
  const writes: DraftWrite[] = (changes?.drafts ?? []).map((draft) => ({
    projectId: draft.projectId,
    mutationId: draft.mutationId,
    baseRevision: draft.baseRevision,
    document: draft.document,
  }));
  if (changes?.draft) {
    // Older clients still send one draft for the legacy project. It is mapped
    // to legacy-main and goes through the same optimistic revision check.
    writes.push({
      projectId: legacyProjectId,
      mutationId: changes.draft.id,
      baseRevision: changes.draft.baseRevision,
      document: projectSchema.parse({ ...changes.draft.document, id: legacyProjectId }),
    });
  }

  for (const write of writes) {
    const existing = await client.getProject(account, write.projectId);
    if (existing?.deleted) {
      results.push(deletedResult(write.projectId, existing));
      continue;
    }
    if (existing && existing.mutationId === write.mutationId) {
      results.push({
        projectId: write.projectId,
        status: 'saved',
        revision: existing.revision,
        mutationId: write.mutationId,
      });
      continue;
    }
    if (!existing) {
      if (write.baseRevision !== 0) {
        results.push(conflictResult(write.projectId, null));
        continue;
      }
      const inserted = await client.insertProject(account, write.projectId, 1, write.mutationId, write.document);
      if (inserted) {
        results.push({ projectId: write.projectId, status: 'saved', revision: 1, mutationId: write.mutationId });
      } else {
        // Another request created the row between our read and insert.
        const current = await client.getProject(account, write.projectId);
        if (current && !current.deleted && current.mutationId === write.mutationId) {
          results.push({
            projectId: write.projectId,
            status: 'saved',
            revision: current.revision,
            mutationId: write.mutationId,
          });
        } else {
          results.push(conflictResult(write.projectId, current));
        }
      }
      continue;
    }
    if (existing.revision !== write.baseRevision) {
      // A legacy or stale client can never overwrite a project saved with a newer revision.
      results.push(conflictResult(write.projectId, existing));
      continue;
    }
    const updated = await client.updateProject(
      account, write.projectId, write.baseRevision, write.mutationId, write.document,
    );
    if (updated) {
      results.push({
        projectId: write.projectId,
        status: 'saved',
        revision: write.baseRevision + 1,
        mutationId: write.mutationId,
      });
    } else {
      const current = await client.getProject(account, write.projectId);
      if (current && !current.deleted && current.mutationId === write.mutationId) {
        results.push({
          projectId: write.projectId,
          status: 'saved',
          revision: current.revision,
          mutationId: write.mutationId,
        });
      } else {
        results.push(conflictResult(write.projectId, current));
      }
    }
  }

  for (const deletion of changes?.deletions ?? []) {
    const existing = await client.getProject(account, deletion.projectId);
    if (!existing) {
      results.push(deletedResult(deletion.projectId, null));
      continue;
    }
    if (existing.deleted) {
      results.push(
        existing.mutationId === deletion.mutationId
          ? { projectId: deletion.projectId, status: 'saved', revision: existing.revision, mutationId: deletion.mutationId }
          : deletedResult(deletion.projectId, existing),
      );
      continue;
    }
    if (existing.revision !== deletion.baseRevision) {
      results.push(conflictResult(deletion.projectId, existing));
      continue;
    }
    const tombstoned = await client.tombstoneProject(
      account, deletion.projectId, deletion.baseRevision, deletion.mutationId,
    );
    if (tombstoned) {
      results.push({
        projectId: deletion.projectId,
        status: 'saved',
        revision: deletion.baseRevision + 1,
        mutationId: deletion.mutationId,
      });
    } else {
      const current = await client.getProject(account, deletion.projectId);
      results.push(current?.deleted ? deletedResult(deletion.projectId, current) : conflictResult(deletion.projectId, current));
    }
  }

  for (const change of changes?.items ?? []) {
    await client.upsertItem(account, change);
  }

  const rows = await client.listProjects(account);
  const activeRows = rows.filter((row) => !row.deleted);
  const summaries = activeRows.map(summarize).sort((left, right) =>
    right.updatedAt - left.updatedAt || right.revision - left.revision || left.id.localeCompare(right.id));
  const requested = options.projectId ?? null;
  const target = requested
    ? activeRows.find((row) => row.projectId === requested) ?? null
    : activeRows.find((row) => row.projectId === legacyProjectId)
      ?? activeRows.slice().sort((left, right) =>
        right.document.updatedAt - left.document.updatedAt || right.revision - left.revision || left.projectId.localeCompare(right.projectId))[0]
      ?? null;
  const [favorites, templates] = await Promise.all([
    client.listFavorites(account),
    client.listTemplates(account),
  ]);
  return snapshotSchema.parse({
    projects: summaries,
    document: target ? projectSchema.parse(target.document) : null,
    projectId: target?.projectId ?? null,
    revision: target?.revision ?? 0,
    documentMutation: target?.mutationId ?? null,
    favorites,
    templates,
    results,
  });
}

export async function syncWorkspace(
  database: Pool,
  account: string,
  changes?: SyncRequest,
  options: { projectId?: string | null } = {},
) {
  const client = await database.connect();
  try {
    await client.query('BEGIN');
    const snapshot = await applyEditorSync(new SqlEditorClient(client), account, changes, options);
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
  const url = new URL(request.url);
  const origin = url.origin;
  if (request.method !== 'GET' && request.method !== 'POST') {
    return Response.json({ code: 'METHOD_NOT_ALLOWED' }, { status: 405, headers });
  }
  if (request.method === 'POST' && request.headers.get('Origin') !== origin) {
    return Response.json({ code: 'INVALID_ORIGIN' }, { status: 403, headers });
  }
  const queryProjectId = url.searchParams.get('projectId') ?? undefined;
  if (queryProjectId !== undefined && !projectIdPattern.test(queryProjectId)) {
    return Response.json({ code: 'INVALID_PROJECT' }, { status: 400, headers });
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
    const snapshot = await syncWorkspace(databasePool(env.EDITOR_DATABASE_URL), auth.userId, changes, {
      projectId: changes?.projectId ?? queryProjectId ?? null,
    });
    return Response.json(snapshot, { headers });
  } catch (error) {
    console.error('Editor sync failed', error instanceof Error ? error.name : 'unknown');
    return Response.json({ code: 'SYNC_UNAVAILABLE' }, { status: 503, headers });
  }
}

export default { fetch: (request: Request) => handleEditorRequest(request) };
