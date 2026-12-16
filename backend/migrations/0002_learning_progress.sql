-- First domain adapter migration. Kept isolated from the staging ledger so
-- Firestore remains authoritative until an explicitly approved cutover.
CREATE TABLE IF NOT EXISTS learning_progress (
  id text NOT NULL UNIQUE,
  uid text NOT NULL,
  lesson_id text NOT NULL,
  path_version integer NOT NULL CHECK (path_version > 0),
  status text NOT NULL CHECK (status IN ('in_progress', 'completed')),
  started_at_ms bigint NOT NULL CHECK (started_at_ms >= 0),
  completed_at_ms bigint,
  current_slide_index integer NOT NULL DEFAULT 0 CHECK (current_slide_index >= 0),
  updated_at_ms bigint NOT NULL CHECK (updated_at_ms >= 0),
  PRIMARY KEY (uid, lesson_id),
  CONSTRAINT learning_progress_id_matches_owner
    CHECK (id = uid || '_' || lesson_id),
  CONSTRAINT learning_progress_completion_consistent
    CHECK (
      (status = 'in_progress' AND completed_at_ms IS NULL)
      OR (status = 'completed' AND completed_at_ms IS NOT NULL AND completed_at_ms >= started_at_ms)
    )
);

CREATE INDEX IF NOT EXISTS learning_progress_uid_status_idx
  ON learning_progress (uid, status, started_at_ms DESC);
