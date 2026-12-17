-- Preserve the server-issued attempt start and fixed duration in relational storage.
-- Existing rows remain nullable for safe historical backfill; new lifecycle writes
-- must populate both fields before an attempt can be resumed from PostgreSQL.

ALTER TABLE quiz_attempts
  ADD COLUMN IF NOT EXISTS started_at_ms bigint,
  ADD COLUMN IF NOT EXISTS quiz_duration_seconds integer;

ALTER TABLE quiz_preview_attempts
  ADD COLUMN IF NOT EXISTS started_at_ms bigint,
  ADD COLUMN IF NOT EXISTS quiz_duration_seconds integer;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'quiz_attempts_started_at_ms_nonnegative'
      AND conrelid = 'quiz_attempts'::regclass
  ) THEN
    ALTER TABLE quiz_attempts
      ADD CONSTRAINT quiz_attempts_started_at_ms_nonnegative
      CHECK (started_at_ms IS NULL OR started_at_ms >= 0);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'quiz_attempts_duration_positive'
      AND conrelid = 'quiz_attempts'::regclass
  ) THEN
    ALTER TABLE quiz_attempts
      ADD CONSTRAINT quiz_attempts_duration_positive
      CHECK (quiz_duration_seconds IS NULL OR quiz_duration_seconds > 0);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'quiz_preview_attempts_started_at_ms_nonnegative'
      AND conrelid = 'quiz_preview_attempts'::regclass
  ) THEN
    ALTER TABLE quiz_preview_attempts
      ADD CONSTRAINT quiz_preview_attempts_started_at_ms_nonnegative
      CHECK (started_at_ms IS NULL OR started_at_ms >= 0);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'quiz_preview_attempts_duration_positive'
      AND conrelid = 'quiz_preview_attempts'::regclass
  ) THEN
    ALTER TABLE quiz_preview_attempts
      ADD CONSTRAINT quiz_preview_attempts_duration_positive
      CHECK (quiz_duration_seconds IS NULL OR quiz_duration_seconds > 0);
  END IF;
END;
$$;
