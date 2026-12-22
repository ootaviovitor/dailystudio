BEGIN;
CREATE SCHEMA IF NOT EXISTS daily_studio;

-- Additive library table. daily_studio.documents and daily_studio.library stay
-- untouched so older code can still roll back and read the legacy workspace.
CREATE TABLE IF NOT EXISTS daily_studio.projects (
  account_id text NOT NULL,
  project_id text NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  mutation_id text NOT NULL,
  document jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (account_id, project_id)
);

CREATE INDEX IF NOT EXISTS projects_account_updated_idx
  ON daily_studio.projects (account_id, updated_at DESC);

WITH source AS (
  SELECT
    account_id,
    revision,
    mutation_id,
    document,
    coalesce(nullif(document->>'name', ''), nullif(document->>'projectName', ''), 'Sem título') AS name,
    (extract(epoch FROM now()) * 1000)::bigint AS now_ms
  FROM daily_studio.documents
),
converted AS (
  SELECT
    account_id,
    revision,
    mutation_id,
    CASE
      WHEN jsonb_typeof(document->'screens') = 'array' THEN
        jsonb_build_object(
          'version', 3,
          'id', 'legacy-main',
          'name', name,
          'projectName', name,
          'formatId', 'story',
          'screens', document->'screens',
          'createdAt', CASE WHEN jsonb_typeof(document->'createdAt') = 'number' THEN document->'createdAt' ELSE to_jsonb(now_ms) END,
          'updatedAt', CASE WHEN jsonb_typeof(document->'updatedAt') = 'number' THEN document->'updatedAt' ELSE to_jsonb(now_ms) END,
          'archivedAt', CASE WHEN jsonb_typeof(document->'archivedAt') = 'number' THEN document->'archivedAt' ELSE 'null'::jsonb END
        )
      ELSE
        jsonb_build_object(
          'version', 3,
          'id', 'legacy-main',
          'name', name,
          'projectName', name,
          'formatId', 'story',
          'screens', jsonb_build_array(jsonb_build_object(
            'id', 'screen-1',
            'name', 'Tela 1',
            'background', document->'background',
            'layers', coalesce(document->'layers', '[]'::jsonb)
          )),
          'createdAt', to_jsonb(now_ms),
          'updatedAt', to_jsonb(now_ms),
          'archivedAt', null
        )
    END AS document
  FROM source
)
INSERT INTO daily_studio.projects (
  account_id, project_id, revision, mutation_id, document, created_at, updated_at, deleted_at
)
SELECT account_id, 'legacy-main', revision, mutation_id, document, now(), now(), NULL
FROM converted
ON CONFLICT (account_id, project_id) DO NOTHING;

-- Keep the application role able to use the new table, matching the grants on
-- daily_studio.documents. The role may not exist on a fresh local database.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'daily_studio_app') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE ON daily_studio.projects TO daily_studio_app';
  END IF;
END
$$;

COMMIT;
