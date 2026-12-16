-- Relational registration lifecycle dependencies and transaction-side audit evidence.
-- Firestore remains the production write authority until separately approved cutover.
ALTER TABLE quizzes
  ADD COLUMN IF NOT EXISTS creator_id text,
  ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'PUBLIC',
  ADD COLUMN IF NOT EXISTS start_time_ms bigint,
  ADD COLUMN IF NOT EXISTS registration_deadline_ms bigint,
  ADD COLUMN IF NOT EXISTS entry_fee_minor bigint,
  ADD COLUMN IF NOT EXISTS registered_count integer NOT NULL DEFAULT 0 CHECK (registered_count >= 0),
  ADD COLUMN IF NOT EXISTS title text;

CREATE TABLE IF NOT EXISTS users (
  firebase_uid text PRIMARY KEY,
  display_name text,
  suspended boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS quiz_invitations (
  quiz_id text PRIMARY KEY REFERENCES quizzes(id),
  invite_code text NOT NULL CHECK (length(trim(invite_code)) BETWEEN 1 AND 128),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id text PRIMARY KEY,
  actor_id text NOT NULL,
  actor_name text NOT NULL,
  action text NOT NULL,
  target_id text NOT NULL,
  summary text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS audit_logs_target_actor_action_idx
  ON audit_logs (target_id, actor_id, action, created_at DESC);
CREATE INDEX IF NOT EXISTS quiz_registrations_user_id_id_idx
  ON quiz_registrations (user_id, id);
