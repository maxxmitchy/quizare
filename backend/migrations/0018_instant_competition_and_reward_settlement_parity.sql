-- Phase 12: isolated PostgreSQL parity for Admin Instant Competition
-- (first-perfect-completion-wins finality) and reward settlement private
-- beneficiary references + signed provider webhook deduplication ledgers.
-- Firestore remains production authority; this schema is engineering-only
-- until a separately approved cutover.

ALTER TABLE quizzes
  ADD COLUMN IF NOT EXISTS creator_id text,
  ADD COLUMN IF NOT EXISTS start_time_ms bigint,
  ADD COLUMN IF NOT EXISTS end_time_ms bigint,
  ADD COLUMN IF NOT EXISTS duration_seconds integer,
  ADD COLUMN IF NOT EXISTS competition_mode text NOT NULL DEFAULT 'STANDARD',
  ADD COLUMN IF NOT EXISTS review_mode text NOT NULL DEFAULT 'MODERATOR_REVIEW',
  ADD COLUMN IF NOT EXISTS winner_policy text NOT NULL DEFAULT 'LEADERBOARD',
  ADD COLUMN IF NOT EXISTS instant_competition jsonb;

ALTER TABLE quizzes DROP CONSTRAINT IF EXISTS quizzes_competition_mode_check;
ALTER TABLE quizzes ADD CONSTRAINT quizzes_competition_mode_check
  CHECK (competition_mode IN ('STANDARD','ADMIN_INSTANT_COMPETITION'));

ALTER TABLE quizzes DROP CONSTRAINT IF EXISTS quizzes_review_mode_check;
ALTER TABLE quizzes ADD CONSTRAINT quizzes_review_mode_check
  CHECK (review_mode IN ('MODERATOR_REVIEW','ADMIN_ZERO_REVIEW'));

ALTER TABLE quizzes DROP CONSTRAINT IF EXISTS quizzes_winner_policy_check;
ALTER TABLE quizzes ADD CONSTRAINT quizzes_winner_policy_check
  CHECK (winner_policy IN ('LEADERBOARD','FIRST_PERFECT_COMPLETION'));

ALTER TABLE member_attempt_progress
  ADD COLUMN IF NOT EXISTS quizzes_won bigint NOT NULL DEFAULT 0 CHECK (quizzes_won >= 0);

CREATE TABLE IF NOT EXISTS quiz_competition_winners (
  quiz_id text PRIMARY KEY REFERENCES quizzes(id),
  attempt_id text NOT NULL UNIQUE REFERENCES quiz_attempts(id),
  user_id text NOT NULL,
  user_name text NOT NULL,
  handle text NOT NULL,
  score integer NOT NULL,
  correct_count integer NOT NULL CHECK (correct_count > 0),
  total_questions integer NOT NULL CHECK (total_questions > 0 AND correct_count = total_questions),
  total_response_ms bigint NOT NULL CHECK (total_response_ms >= 0),
  accepted_at_ms bigint NOT NULL CHECK (accepted_at_ms > 0),
  confirmed_at_ms bigint NOT NULL CHECK (confirmed_at_ms >= accepted_at_ms),
  qualification_reason text NOT NULL DEFAULT 'FIRST_PERFECT_COMPLETION'
    CHECK (qualification_reason = 'FIRST_PERFECT_COMPETLETION'),
  idempotency_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS quiz_competition_winners_user_idx
  ON quiz_competition_winners (user_id, confirmed_at_ms DESC);

CREATE OR REPLACE FUNCTION prevent_quiz_competition_winner_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'quiz_competition_winners is immutable once confirmed';
END;
$$;
DROP TRIGGER IF EXISTS quiz_competition_winners_no_update ON quiz_competition_winners;
CREATE TRIGGER quiz_competition_winners_no_update
  BEFORE UPDATE OR DELETE ON quiz_competition_winners
  FOR EACH ROW EXECUTE FUNCTION prevent_quiz_competition_winner_mutation();

CREATE TABLE IF NOT EXISTS instant_competition_audit_events (
  id text PRIMARY KEY,
  quiz_id text NOT NULL REFERENCES quizzes(id),
  attempt_id text REFERENCES quiz_attempts(id),
  user_id text NOT NULL,
  actor_name text NOT NULL,
  action text NOT NULL CHECK (action IN (
    'ADMIN_INSTANT_COMPETITION_WINNER_CONFIRMED',
    'ADMIN_INSTANT_COMPETITION_CLOSED_NO_WINNER',
    'ADMIN_INSTANT_COMPETITION_CANCELLED'
  )),
  idempotency_key text NOT NULL UNIQUE,
  summary text NOT NULL,
  occurred_at_ms bigint NOT NULL CHECK (occurred_at_ms > 0),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS instant_competition_audit_events_quiz_idx
  ON instant_competition_audit_events (quiz_id, occurred_at_ms DESC, id);

CREATE OR REPLACE FUNCTION prevent_instant_competition_audit_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'instant_competition_audit_events is append-only audit history';
END;
$$;
DROP TRIGGER IF EXISTS instant_competition_audit_events_no_update ON instant_competition_audit_events;
CREATE TRIGGER instant_competition_audit_events_no_update
  BEFORE UPDATE OR DELETE ON instant_competition_audit_events
  FOR EACH ROW EXECUTE FUNCTION prevent_instant_competition_audit_mutation();

-- Private beneficiary payout destination references (mirrors Firestore reward_payout_private/{quizId}).
-- Stores opaque provider references and SHA-256 fingerprints only; never stores raw bank details publicly.
CREATE TABLE IF NOT EXISTS reward_payout_private_destinations (
  quiz_id text PRIMARY KEY REFERENCES reward_payouts(quiz_id),
  beneficiary_user_id text NOT NULL,
  provider text NOT NULL CHECK (provider = 'TRANSACTPAY'),
  provider_recipient_ref text NOT NULL CHECK (char_length(btrim(provider_recipient_ref)) BETWEEN 4 AND 160),
  destination_fingerprint_sha256 char(64) NOT NULL CHECK (destination_fingerprint_sha256 ~ '^[0-9a-f]{64}$'),
  verified_by_admin_id text NOT NULL CHECK (char_length(btrim(verified_by_admin_id)) BETWEEN 1 AND 128),
  verified_at_ms bigint NOT NULL CHECK (verified_at_ms > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reward_payout_private_destinations_beneficiary_idx
  ON reward_payout_private_destinations (beneficiary_user_id, verified_at_ms DESC);

-- Signed provider webhook ingestion & deduplication ledger (fail-closed: signature_verified MUST be true).
CREATE TABLE IF NOT EXISTS reward_provider_webhooks (
  event_id text PRIMARY KEY CHECK (char_length(btrim(event_id)) BETWEEN 4 AND 160),
  provider text NOT NULL CHECK (provider = 'TRANSACTPAY'),
  subsystem text NOT NULL CHECK (subsystem IN ('FUNDING','PAYOUT','REFUND')),
  quiz_id text NOT NULL REFERENCES quizzes(id),
  attempt_id text,
  provider_reference text NOT NULL CHECK (char_length(btrim(provider_reference)) BETWEEN 3 AND 160),
  event_type text NOT NULL CHECK (char_length(btrim(event_type)) BETWEEN 2 AND 80),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL CHECK (currency = 'NGN'),
  signature_verified boolean NOT NULL CHECK (signature_verified = true),
  payload_sha256 char(64) NOT NULL CHECK (payload_sha256 ~ '^[0-9a-f]{64}$'),
  occurred_at_ms bigint NOT NULL CHECK (occurred_at_ms > 0),
  received_at_ms bigint NOT NULL CHECK (received_at_ms > 0),
  disposition text NOT NULL CHECK (disposition IN ('APPLIED','RECONCILIATION_REQUIRED','IGNORED')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reward_provider_webhooks_quiz_idx
  ON reward_provider_webhooks (quiz_id, subsystem, received_at_ms DESC, event_id);

CREATE OR REPLACE FUNCTION prevent_reward_provider_webhook_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'reward_provider_webhooks is append-only; duplicate deliveries must not mutate prior records';
END;
$$;
DROP TRIGGER IF EXISTS reward_provider_webhooks_no_update ON reward_provider_webhooks;
CREATE TRIGGER reward_provider_webhooks_no_update
  BEFORE UPDATE OR DELETE ON reward_provider_webhooks
  FOR EACH ROW EXECUTE FUNCTION prevent_reward_provider_webhook_mutation();

ALTER TABLE reward_financial_events DROP CONSTRAINT IF EXISTS reward_financial_events_subsystem_check;
ALTER TABLE reward_financial_events ADD CONSTRAINT reward_financial_events_subsystem_check
  CHECK (subsystem IN ('FUNDING','PAYOUT','REFUND'));
