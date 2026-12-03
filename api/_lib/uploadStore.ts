import type { Pool } from 'pg';
import type { UploadFileType } from '../../src/phone/protocol.ts';

export interface UploadSessionRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  createdAt: Date;
}

export interface UploadFileRecord {
  id: string;
  sessionId: string;
  blobUrl: string;
  type: UploadFileType;
  mime: string;
  size: number;
  createdAt: Date;
  consumedAt: Date | null;
}

export interface UploadUsage {
  files: number;
  bytes: number;
}

export interface UploadStore {
  createSession(input: { id: string; userId: string; tokenHash: string; expiresAt: Date }): Promise<UploadSessionRecord>;
  findSessionByTokenHash(tokenHash: string): Promise<UploadSessionRecord | null>;
  findSessionById(id: string): Promise<UploadSessionRecord | null>;
  findSessionForUser(id: string, userId: string): Promise<UploadSessionRecord | null>;
  renewSession(id: string, userId: string, expiresAt: Date): Promise<UploadSessionRecord | null>;
  deleteSession(id: string, userId: string): Promise<string[]>;
  listPendingFiles(sessionId: string): Promise<UploadFileRecord[]>;
  usage(sessionId: string): Promise<UploadUsage>;
  findFileByBlobUrl(blobUrl: string): Promise<UploadFileRecord | null>;
  addFile(input: {
    id: string; sessionId: string; blobUrl: string; type: UploadFileType; mime: string; size: number;
  }): Promise<UploadFileRecord>;
  claimFile(id: string, userId: string): Promise<UploadFileRecord | null>;
  releaseFile(id: string): Promise<void>;
  deleteFiles(ids: string[]): Promise<void>;
  takeExpiredFiles(now: Date, limit: number): Promise<UploadFileRecord[]>;
  takeConsumedFiles(now: Date, limit: number): Promise<UploadFileRecord[]>;
  deleteExpiredSessions(now: Date): Promise<void>;
}

type SessionRow = {
  id: string; user_id: string; token_hash: string; expires_at: Date; created_at: Date;
};

type FileRow = {
  id: string; session_id: string; blob_url: string; tipo: UploadFileType;
  mime: string; tamanho: string | number; created_at: Date; consumed_at: Date | null;
};

function session(row: SessionRow): UploadSessionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    tokenHash: row.token_hash,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  };
}

function file(row: FileRow): UploadFileRecord {
  return {
    id: row.id,
    sessionId: row.session_id,
    blobUrl: row.blob_url,
    type: row.tipo,
    mime: row.mime,
    size: Number(row.tamanho),
    createdAt: row.created_at,
    consumedAt: row.consumed_at,
  };
}

const fileColumns = 'id, session_id, blob_url, tipo, mime, tamanho, created_at, consumed_at';

export function createUploadStore(pool: Pool): UploadStore {
  return {
    async createSession({ id, userId, tokenHash, expiresAt }) {
      const { rows: [row] } = await pool.query<SessionRow>(
        'INSERT INTO daily_studio.upload_sessions (id, user_id, token_hash, expires_at) ' +
        'VALUES ($1, $2, $3, $4) RETURNING *',
        [id, userId, tokenHash, expiresAt],
      );
      return session(row);
    },

    async findSessionByTokenHash(tokenHash) {
      const { rows: [row] } = await pool.query<SessionRow>(
        'SELECT * FROM daily_studio.upload_sessions WHERE token_hash = $1',
        [tokenHash],
      );
      return row ? session(row) : null;
    },

    async findSessionById(id) {
      const { rows: [row] } = await pool.query<SessionRow>(
        'SELECT * FROM daily_studio.upload_sessions WHERE id = $1',
        [id],
      );
      return row ? session(row) : null;
    },

    async findSessionForUser(id, userId) {
      const { rows: [row] } = await pool.query<SessionRow>(
        'SELECT * FROM daily_studio.upload_sessions WHERE id = $1 AND user_id = $2',
        [id, userId],
      );
      return row ? session(row) : null;
    },

    async renewSession(id, userId, expiresAt) {
      const { rows: [row] } = await pool.query<SessionRow>(
        'UPDATE daily_studio.upload_sessions SET expires_at = $3 ' +
        'WHERE id = $1 AND user_id = $2 AND expires_at > now() RETURNING *',
        [id, userId, expiresAt],
      );
      return row ? session(row) : null;
    },

    async deleteSession(id, userId) {
      const { rows } = await pool.query<{ blob_url: string }>(
        'SELECT f.blob_url FROM daily_studio.upload_files f ' +
        'JOIN daily_studio.upload_sessions s ON s.id = f.session_id ' +
        'WHERE s.id = $1 AND s.user_id = $2',
        [id, userId],
      );
      await pool.query('DELETE FROM daily_studio.upload_sessions WHERE id = $1 AND user_id = $2', [id, userId]);
      return rows.map((row) => row.blob_url);
    },

    async listPendingFiles(sessionId) {
      const { rows } = await pool.query<FileRow>(
        `SELECT ${fileColumns} FROM daily_studio.upload_files ` +
        'WHERE session_id = $1 AND consumed_at IS NULL ORDER BY created_at',
        [sessionId],
      );
      return rows.map(file);
    },

    async usage(sessionId) {
      const { rows: [row] } = await pool.query<{ files: number; bytes: string }>(
        'SELECT count(*)::int AS files, COALESCE(sum(tamanho), 0)::bigint AS bytes ' +
        'FROM daily_studio.upload_files WHERE session_id = $1',
        [sessionId],
      );
      return { files: row.files, bytes: Number(row.bytes) };
    },

    async findFileByBlobUrl(blobUrl) {
      const { rows: [row] } = await pool.query<FileRow>(
        `SELECT ${fileColumns} FROM daily_studio.upload_files WHERE blob_url = $1`,
        [blobUrl],
      );
      return row ? file(row) : null;
    },

    async addFile({ id, sessionId, blobUrl, type, mime, size }) {
      const { rows: [row] } = await pool.query<FileRow>(
        'INSERT INTO daily_studio.upload_files (id, session_id, blob_url, tipo, mime, tamanho) ' +
        'VALUES ($1, $2, $3, $4, $5, $6) ' +
        'ON CONFLICT (blob_url) DO UPDATE SET blob_url = EXCLUDED.blob_url RETURNING ' + fileColumns,
        [id, sessionId, blobUrl, type, mime, size],
      );
      return file(row);
    },

    async claimFile(id, userId) {
      const { rows: [row] } = await pool.query<FileRow>(
        'UPDATE daily_studio.upload_files f SET consumed_at = now() ' +
        'FROM daily_studio.upload_sessions s ' +
        'WHERE f.id = $1 AND f.session_id = s.id AND s.user_id = $2 AND f.consumed_at IS NULL ' +
        'AND s.expires_at > now() ' +
        'RETURNING f.id, f.session_id, f.blob_url, f.tipo, f.mime, f.tamanho, f.created_at, f.consumed_at',
        [id, userId],
      );
      return row ? file(row) : null;
    },

    async releaseFile(id) {
      await pool.query(
        'UPDATE daily_studio.upload_files SET consumed_at = NULL WHERE id = $1 AND consumed_at IS NOT NULL',
        [id],
      );
    },

    async deleteFiles(ids) {
      if (!ids.length) return;
      await pool.query('DELETE FROM daily_studio.upload_files WHERE id = ANY($1::uuid[])', [ids]);
    },

    async takeExpiredFiles(now, limit) {
      const { rows } = await pool.query<FileRow>(
        `SELECT ${fileColumns.split(', ').map((column) => `f.${column}`).join(', ')} ` +
        'FROM daily_studio.upload_files f JOIN daily_studio.upload_sessions s ON s.id = f.session_id ' +
        'WHERE s.expires_at < $1 ORDER BY s.expires_at LIMIT $2',
        [now, limit],
      );
      return rows.map(file);
    },

    async takeConsumedFiles(now, limit) {
      const { rows } = await pool.query<FileRow>(
        `SELECT ${fileColumns} FROM daily_studio.upload_files ` +
        "WHERE consumed_at IS NOT NULL AND consumed_at < $1 - interval '1 hour' " +
        'ORDER BY consumed_at LIMIT $2',
        [now, limit],
      );
      return rows.map(file);
    },

    async deleteExpiredSessions(now) {
      await pool.query(
        'DELETE FROM daily_studio.upload_sessions s WHERE s.expires_at < $1 ' +
        'AND NOT EXISTS (SELECT 1 FROM daily_studio.upload_files f WHERE f.session_id = s.id)',
        [now],
      );
    },
  };
}
