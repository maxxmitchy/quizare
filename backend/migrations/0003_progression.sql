-- Transactional progression storage. Ledger rows and processed-event markers are
-- append-only/idempotent; account and daily totals are derived snapshots.
CREATE TABLE IF NOT EXISTS progression_accounts (
  uid text PRIMARY KEY,
  total_points bigint NOT NULL DEFAULT 0 CHECK (total_points >= 0),
  quizzes_completed bigint NOT NULL DEFAULT 0 CHECK (quizzes_completed >= 0),
  quizzes_won bigint NOT NULL DEFAULT 0 CHECK (quizzes_won >= 0 AND quizzes_won <= quizzes_completed),
  level jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS progression_ledger (
  id text PRIMARY KEY,
  uid text NOT NULL,
  points_delta bigint NOT NULL CHECK (points_delta <> 0),
  event text NOT NULL,
  source_id text NOT NULL,
  idempotency_key text NOT NULL UNIQUE,
  rule_version text NOT NULL,
  reason text,
  actor_id text,
  reversal_of text REFERENCES progression_ledger(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT progression_ledger_reversal_shape CHECK (
    (event = 'AWARD_REVERSAL' AND reversal_of IS NOT NULL AND points_delta < 0)
    OR (event <> 'AWARD_REVERSAL' AND reversal_of IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS progression_ledger_uid_created_idx
  ON progression_ledger (uid, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS progression_daily_totals (
  id text NOT NULL UNIQUE,
  uid text NOT NULL,
  day_utc date NOT NULL,
  points_awarded bigint NOT NULL DEFAULT 0 CHECK (points_awarded >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (uid, day_utc)
);

CREATE TABLE IF NOT EXISTS progression_processed_events (
  id text PRIMARY KEY,
  uid text NOT NULL,
  quiz_id text NOT NULL,
  ruleset_version text NOT NULL,
  processing_day_utc date NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (quiz_id, uid)
);

CREATE TABLE IF NOT EXISTS progression_milestones (
  id text PRIMARY KEY,
  uid text NOT NULL,
  milestone_id text NOT NULL,
  title text NOT NULL,
  description text NOT NULL,
  threshold bigint NOT NULL CHECK (threshold > 0),
  event text NOT NULL CHECK (event IN ('QUIZZES_COMPLETED', 'QUIZZES_WON')),
  earned_from_quiz_id text NOT NULL,
  earned_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'EARNED' CHECK (status IN ('EARNED', 'REVOKED')),
  ruleset_version text NOT NULL,
  revoked_at timestamptz,
  revoked_by text,
  reversal_entry_id text REFERENCES progression_ledger(id),
  UNIQUE (uid, milestone_id),
  CONSTRAINT progression_milestone_revocation_shape CHECK (
    (status = 'EARNED' AND revoked_at IS NULL)
    OR (status = 'REVOKED' AND revoked_at IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS progression_rulesets (
  id text PRIMARY KEY,
  name text NOT NULL,
  version text NOT NULL,
  status text NOT NULL CHECK (status IN ('DRAFT', 'ACTIVE', 'ARCHIVED')),
  rules jsonb NOT NULL,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  activated_at timestamptz,
  archived_at timestamptz,
  UNIQUE (version)
);

CREATE TABLE IF NOT EXISTS progression_config (
  id text PRIMARY KEY DEFAULT 'global' CHECK (id = 'global'),
  enabled boolean NOT NULL DEFAULT false,
  active_ruleset_id text REFERENCES progression_rulesets(id),
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS progression_jobs (
  quiz_id text PRIMARY KEY,
  ruleset_id text NOT NULL REFERENCES progression_rulesets(id),
  ruleset_version text NOT NULL,
  processing_day_utc date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS assessment_periods (
  id text PRIMARY KEY,
  name text NOT NULL,
  start_at_ms bigint NOT NULL,
  end_at_ms bigint NOT NULL,
  timezone text NOT NULL,
  status text NOT NULL CHECK (status IN ('DRAFT', 'ACTIVE', 'CLOSED', 'ARCHIVED')),
  standings_formula jsonb,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_at_ms > start_at_ms)
);
