-- Phase 12: isolated PostgreSQL attempt-start and reward settlement ledgers.
-- Firestore remains the live authority. These tables are engineering-only until
-- a separately approved cutover and historical backfill.
ALTER TABLE quiz_attempts
  ADD COLUMN IF NOT EXISTS actor_name text NOT NULL DEFAULT 'QUIZARE member';
ALTER TABLE quiz_preview_attempts
  ADD COLUMN IF NOT EXISTS actor_name text NOT NULL DEFAULT 'QUIZARE member';


ALTER TABLE quiz_attempts
  ADD COLUMN IF NOT EXISTS result_finalized_at_ms bigint,
  ADD COLUMN IF NOT EXISTS score integer,
  ADD COLUMN IF NOT EXISTS correct_count integer;
ALTER TABLE quiz_preview_attempts
  ADD COLUMN IF NOT EXISTS result_finalized_at_ms bigint,
  ADD COLUMN IF NOT EXISTS score integer,
  ADD COLUMN IF NOT EXISTS correct_count integer;
ALTER TABLE quizzes
  ADD COLUMN IF NOT EXISTS scoring_config jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS attempt_start_events (
  id text PRIMARY KEY,
  attempt_id text NOT NULL UNIQUE,
  quiz_id text NOT NULL REFERENCES quizzes(id),
  user_id text NOT NULL,
  is_admin_preview boolean NOT NULL DEFAULT false,
  started_at_ms bigint NOT NULL CHECK (started_at_ms > 0),
  quiz_duration_seconds integer NOT NULL CHECK (quiz_duration_seconds > 0),
  quiz_ends_at_ms bigint NOT NULL CHECK (quiz_ends_at_ms > started_at_ms),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS attempt_start_events_quiz_created_idx
  ON attempt_start_events (quiz_id, created_at DESC, id);

ALTER TABLE reward_funding DROP CONSTRAINT IF EXISTS reward_funding_status_check;
ALTER TABLE reward_funding ADD CONSTRAINT reward_funding_status_check
  CHECK (status IN ('PENDING','VERIFIED','RECONCILIATION_REQUIRED','REFUNDED'));

CREATE TABLE IF NOT EXISTS reward_payouts (
  quiz_id text PRIMARY KEY REFERENCES quizzes(id),
  winner_user_id text NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL CHECK (currency = 'NGN'),
  provider text NOT NULL CHECK (provider = 'TRANSACTPAY'),
  status text NOT NULL CHECK (status IN ('PENDING','PROCESSING','PAID','FAILED','REVERSED','RECONCILIATION_REQUIRED')),
  current_attempt_id text,
  provider_reference text,
  created_at_ms bigint NOT NULL CHECK (created_at_ms > 0),
  updated_at_ms bigint NOT NULL CHECK (updated_at_ms >= created_at_ms),
  paid_at_ms bigint,
  UNIQUE (quiz_id, current_attempt_id)
);
CREATE TABLE IF NOT EXISTS reward_payout_attempts (
  id text PRIMARY KEY,
  quiz_id text NOT NULL REFERENCES reward_payouts(quiz_id),
  idempotency_key_hash char(64) NOT NULL UNIQUE CHECK (idempotency_key_hash ~ '^[0-9a-f]{64}$'),
  provider_reference text UNIQUE,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL CHECK (currency = 'NGN'),
  status text NOT NULL CHECK (status IN ('CREATED','PROCESSING','PAID','FAILED','UNKNOWN','REVERSED','RECONCILIATION_REQUIRED')),
  outcome_code text,
  created_at_ms bigint NOT NULL CHECK (created_at_ms > 0),
  updated_at_ms bigint NOT NULL CHECK (updated_at_ms >= created_at_ms),
  UNIQUE (quiz_id,id)
);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='reward_payouts_current_attempt_fk') THEN
    ALTER TABLE reward_payouts
      ADD CONSTRAINT reward_payouts_current_attempt_fk
      FOREIGN KEY (quiz_id,current_attempt_id)
      REFERENCES reward_payout_attempts (quiz_id,id)
      DEFERRABLE INITIALLY DEFERRED;
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS reward_refunds (
  quiz_id text PRIMARY KEY REFERENCES quizzes(id),
  original_funding_attempt_id text NOT NULL,
  original_provider_reference text NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL CHECK (currency = 'NGN'),
  provider text NOT NULL CHECK (provider = 'TRANSACTPAY'),
  status text NOT NULL CHECK (status IN ('PENDING','PROCESSING','REFUNDED','FAILED','RECONCILIATION_REQUIRED')),
  current_attempt_id text,
  provider_reference text,
  created_at_ms bigint NOT NULL CHECK (created_at_ms > 0),
  updated_at_ms bigint NOT NULL CHECK (updated_at_ms >= created_at_ms),
  refunded_at_ms bigint
);
CREATE TABLE IF NOT EXISTS reward_refund_attempts (
  id text PRIMARY KEY,
  quiz_id text NOT NULL REFERENCES reward_refunds(quiz_id),
  idempotency_key_hash char(64) NOT NULL UNIQUE CHECK (idempotency_key_hash ~ '^[0-9a-f]{64}$'),
  provider_reference text UNIQUE,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL CHECK (currency = 'NGN'),
  status text NOT NULL CHECK (status IN ('CREATED','PROCESSING','REFUNDED','FAILED','UNKNOWN','RECONCILIATION_REQUIRED')),
  outcome_code text,
  created_at_ms bigint NOT NULL CHECK (created_at_ms > 0),
  updated_at_ms bigint NOT NULL CHECK (updated_at_ms >= created_at_ms),
  UNIQUE (quiz_id,id)
);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='reward_refunds_current_attempt_fk') THEN
    ALTER TABLE reward_refunds
      ADD CONSTRAINT reward_refunds_current_attempt_fk
      FOREIGN KEY (quiz_id,current_attempt_id)
      REFERENCES reward_refund_attempts (quiz_id,id)
      DEFERRABLE INITIALLY DEFERRED;
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS reward_financial_events (
  id text PRIMARY KEY,
  quiz_id text NOT NULL REFERENCES quizzes(id),
  subsystem text NOT NULL CHECK (subsystem IN ('PAYOUT','REFUND')),
  attempt_id text NOT NULL,
  event_key_hash char(64) NOT NULL UNIQUE CHECK (event_key_hash ~ '^[0-9a-f]{64}$'),
  from_status text,
  to_status text NOT NULL,
  provider_reference text,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL CHECK (currency = 'NGN'),
  occurred_at_ms bigint NOT NULL CHECK (occurred_at_ms > 0),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object')
);
CREATE INDEX IF NOT EXISTS reward_financial_events_quiz_idx
  ON reward_financial_events (quiz_id, subsystem, occurred_at_ms DESC, id);

CREATE TABLE IF NOT EXISTS reward_reconciliation_runs (
  id text PRIMARY KEY,
  subsystem text NOT NULL CHECK (subsystem IN ('FUNDING','PAYOUT','REFUND','ALL')),
  started_at_ms bigint NOT NULL CHECK (started_at_ms > 0),
  completed_at_ms bigint,
  scanned_count integer NOT NULL DEFAULT 0 CHECK (scanned_count >= 0),
  verified_count integer NOT NULL DEFAULT 0 CHECK (verified_count >= 0),
  failed_count integer NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
  deferred_count integer NOT NULL DEFAULT 0 CHECK (deferred_count >= 0),
  expired_lease_count integer NOT NULL DEFAULT 0 CHECK (expired_lease_count >= 0),
  status text NOT NULL CHECK (status IN ('RUNNING','COMPLETED','FAILED')),
  CHECK (completed_at_ms IS NULL OR completed_at_ms >= started_at_ms)
);
CREATE INDEX IF NOT EXISTS reward_reconciliation_runs_recent_idx
  ON reward_reconciliation_runs (subsystem, started_at_ms DESC, id);

CREATE OR REPLACE FUNCTION prevent_reward_financial_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'reward_financial_events is append-only; record a compensating event instead';
END;
$$;
DROP TRIGGER IF EXISTS reward_financial_events_no_update ON reward_financial_events;
CREATE TRIGGER reward_financial_events_no_update
  BEFORE UPDATE OR DELETE ON reward_financial_events
  FOR EACH ROW EXECUTE FUNCTION prevent_reward_financial_event_mutation();

CREATE OR REPLACE FUNCTION prevent_attempt_start_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'attempt_start_events is immutable audit history';
END;
$$;
DROP TRIGGER IF EXISTS attempt_start_events_no_update ON attempt_start_events;
CREATE TRIGGER attempt_start_events_no_update
  BEFORE UPDATE OR DELETE ON attempt_start_events
  FOR EACH ROW EXECUTE FUNCTION prevent_attempt_start_event_mutation();
