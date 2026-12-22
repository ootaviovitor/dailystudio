import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import pg from 'pg';

const migrationSql = readFileSync(new URL('../migrations/003_projects.sql', import.meta.url), 'utf8');

test('the projects migration is additive, idempotent and keeps legacy tables intact', () => {
  assert.match(migrationSql, /CREATE TABLE IF NOT EXISTS daily_studio\.projects/);
  assert.match(migrationSql, /PRIMARY KEY \(account_id, project_id\)/);
  assert.match(migrationSql, /deleted_at timestamptz/);
  assert.match(migrationSql, /CREATE INDEX IF NOT EXISTS projects_account_updated_idx[\s\S]*\(account_id, updated_at DESC\)/);
  assert.match(migrationSql, /'legacy-main'/);
  assert.match(migrationSql, /FROM daily_studio\.documents/);
  assert.match(migrationSql, /ON CONFLICT \(account_id, project_id\) DO NOTHING/);
  assert.doesNotMatch(migrationSql, /\bDROP\s+(TABLE|COLUMN|SCHEMA)\b/i);
  assert.doesNotMatch(migrationSql, /\bTRUNCATE\b/i);
  assert.doesNotMatch(migrationSql, /\bDELETE\s+FROM\b/i);
  assert.doesNotMatch(migrationSql, /\b(ALTER|UPDATE|DELETE)\s+(TABLE\s+)?daily_studio\.(documents|library)\b/i);
  assert.match(migrationSql, /'formatId', 'story'/);
  assert.match(migrationSql, /revision/);
});

const testDatabaseUrl = process.env.DAILY_STUDIO_MIGRATION_TEST_URL;

test('the projects migration can run twice on a test database without duplicating or resurrecting', {
  skip: !testDatabaseUrl,
}, async () => {
  const client = new pg.Client({ connectionString: testDatabaseUrl });
  await client.connect();
  const account = `migration-test-${crypto.randomUUID()}`;
  try {
    await client.query(
      'INSERT INTO daily_studio.documents (account_id, revision, mutation_id, document) VALUES ($1, 3, $2, $3)',
      [account, 'legacy-mutation', {
        projectName: 'Projeto legado',
        background: {
          type: 'gradient', color: '#000000', gradient: 'linear-gradient(#000, #111)',
          mediaUrl: null, mediaName: null, scale: 1, offsetX: 0, offsetY: 0,
          overlayOpacity: 0, overlayColor: '#000000',
        },
        layers: [],
      }],
    );
    await client.query(migrationSql);
    const first = await client.query(
      'SELECT project_id, revision, deleted_at, document FROM daily_studio.projects WHERE account_id = $1',
      [account],
    );
    assert.equal(first.rowCount, 1);
    assert.equal(first.rows[0].project_id, 'legacy-main');
    assert.equal(first.rows[0].revision, 3);
    assert.equal(first.rows[0].deleted_at, null);
    assert.equal(first.rows[0].document.formatId, 'story');
    assert.equal(first.rows[0].document.version, 3);
    assert.equal(first.rows[0].document.screens.length, 1);
    assert.equal(first.rows[0].document.screens[0].name, 'Tela 1');

    await client.query(
      'UPDATE daily_studio.projects SET deleted_at = now() WHERE account_id = $1 AND project_id = $2',
      [account, 'legacy-main'],
    );
    await client.query(migrationSql);
    const second = await client.query(
      'SELECT count(*)::int AS count, min(deleted_at) AS deleted_at FROM daily_studio.projects WHERE account_id = $1',
      [account],
    );
    assert.equal(second.rows[0].count, 1);
    assert.notEqual(second.rows[0].deleted_at, null);
    const legacy = await client.query(
      'SELECT revision FROM daily_studio.documents WHERE account_id = $1',
      [account],
    );
    assert.equal(legacy.rows[0].revision, 3);
  } finally {
    await client.query('DELETE FROM daily_studio.projects WHERE account_id = $1', [account]).catch(() => {});
    await client.query('DELETE FROM daily_studio.documents WHERE account_id = $1', [account]).catch(() => {});
    await client.end();
  }
});
