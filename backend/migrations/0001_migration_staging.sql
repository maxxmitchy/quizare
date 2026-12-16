CREATE TABLE IF NOT EXISTS schema_migrations (
  version text PRIMARY KEY,
  checksum char(64) NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
);

-- Migration staging is intentionally separate from application tables.
-- It preserves Firestore paths and source payloads for reconciliation before
-- any domain-specific relational import is approved.
CREATE TABLE IF NOT EXISTS migration_staging_documents (
  document_path text PRIMARY KEY,
  run_id text NOT NULL,
  collection_name text NOT NULL,
  parent_path text NOT NULL,
  document_id text NOT NULL,
  payload jsonb NOT NULL,
  payload_sha256 char(64) NOT NULL,
  source_project_id text NOT NULL,
  source_database_id text NOT NULL,
  exported_at timestamptz NOT NULL,
  staged_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT migration_staging_document_path_nonempty CHECK (length(document_path) > 0),
  CONSTRAINT migration_staging_collection_nonempty CHECK (length(collection_name) > 0),
  CONSTRAINT migration_staging_payload_hash CHECK (payload_sha256 ~ '^[0-9a-f]{64}$')
);

CREATE INDEX IF NOT EXISTS migration_staging_collection_path_idx
  ON migration_staging_documents (collection_name, document_path);
CREATE INDEX IF NOT EXISTS migration_staging_run_id_idx
  ON migration_staging_documents (run_id, document_path);

CREATE TABLE IF NOT EXISTS migration_staging_runs (
  run_id text PRIMARY KEY,
  source_project_id text NOT NULL,
  source_database_id text NOT NULL,
  exported_at timestamptz NOT NULL,
  document_count bigint NOT NULL CHECK (document_count >= 0),
  collection_counts jsonb NOT NULL,
  export_sha256 char(64) NOT NULL,
  status text NOT NULL CHECK (status IN ('EXPORTED', 'STAGED', 'RECONCILED', 'REJECTED')),
  created_at timestamptz NOT NULL DEFAULT now()
);
