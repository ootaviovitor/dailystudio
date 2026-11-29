BEGIN;
CREATE SCHEMA IF NOT EXISTS daily_studio;

CREATE TABLE IF NOT EXISTS daily_studio.documents (
  account_id text PRIMARY KEY,
  revision integer NOT NULL CHECK (revision > 0),
  mutation_id text NOT NULL,
  document jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_studio.library (
  account_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('favorite', 'template')),
  item_id text NOT NULL,
  item jsonb,
  position bigint GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (account_id, kind, item_id)
);
COMMIT;
