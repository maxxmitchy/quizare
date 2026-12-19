-- Optional PostgreSQL adapter schema for challenge sponsors.
-- Firestore remains the production source of truth; this table is for the
-- isolated adapter/migration path and is not wired into production writes.
ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS creator_id text;
CREATE TABLE IF NOT EXISTS quiz_sponsors (
  id text PRIMARY KEY,
  quiz_id text NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  creator_id text NOT NULL,
  display_order smallint NOT NULL CHECK (display_order BETWEEN 0 AND 9),
  name varchar(80) NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  website_url text NOT NULL CHECK (website_url ~ '^https://[^[:space:]]+$'),
  logo_asset_id uuid NOT NULL,
  logo_storage_path text NOT NULL CHECK (logo_storage_path ~ '^sponsor-logos/[A-Za-z0-9_-]{1,128}/[a-f0-9-]{36}$'),
  logo_url text NOT NULL CHECK (logo_url ~ '^https://[^[:space:]]+$'),
  logo_provider text NOT NULL DEFAULT 'R2' CHECK (logo_provider = 'R2'),
  created_at_ms bigint NOT NULL,
  updated_at_ms bigint NOT NULL,
  UNIQUE (quiz_id, id),
  UNIQUE (quiz_id, display_order),
  UNIQUE (quiz_id, logo_asset_id)
);
CREATE INDEX IF NOT EXISTS quiz_sponsors_creator_idx ON quiz_sponsors (creator_id, quiz_id, display_order);
CREATE INDEX IF NOT EXISTS quiz_sponsors_quiz_idx ON quiz_sponsors (quiz_id, display_order);
