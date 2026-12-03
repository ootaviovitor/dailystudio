BEGIN;
CREATE SCHEMA IF NOT EXISTS daily_studio;

CREATE TABLE IF NOT EXISTS daily_studio.upload_sessions (
  id uuid PRIMARY KEY,
  user_id text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS upload_sessions_user_id_idx
  ON daily_studio.upload_sessions (user_id);
CREATE INDEX IF NOT EXISTS upload_sessions_expires_at_idx
  ON daily_studio.upload_sessions (expires_at);

CREATE TABLE IF NOT EXISTS daily_studio.upload_files (
  id uuid PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES daily_studio.upload_sessions (id) ON DELETE CASCADE,
  blob_url text NOT NULL UNIQUE,
  tipo text NOT NULL CHECK (tipo IN ('image', 'video')),
  mime text NOT NULL CHECK (mime ~ '^(image|video)/[a-z0-9.+-]+$'),
  tamanho bigint NOT NULL CHECK (tamanho > 0 AND tamanho <= 104857600),
  created_at timestamptz NOT NULL DEFAULT now(),
  consumed_at timestamptz
);

CREATE INDEX IF NOT EXISTS upload_files_session_id_idx
  ON daily_studio.upload_files (session_id);
CREATE INDEX IF NOT EXISTS upload_files_consumed_at_idx
  ON daily_studio.upload_files (consumed_at);
COMMIT;
