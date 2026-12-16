-- Relational quiz registration and participation evidence.
-- This is a staging-capable schema only; Firestore registration writes remain authoritative.
-- Unknown payment states may be retained, but only FREE_CONFIRMED and VERIFIED_PAID
-- are eligible to establish participation for dispute submissions.

CREATE TABLE IF NOT EXISTS quiz_registrations (
  id text PRIMARY KEY,
  quiz_id text NOT NULL REFERENCES quizzes(id),
  user_id text NOT NULL,
  payment_status text NOT NULL CHECK (length(trim(payment_status)) BETWEEN 1 AND 40),
  transaction_id text,
  registered_at_ms bigint NOT NULL CHECK (registered_at_ms >= 0),
  source_payload jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(source_payload) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (quiz_id, user_id)
);

CREATE INDEX IF NOT EXISTS quiz_registrations_user_registered_idx
  ON quiz_registrations (user_id, registered_at_ms DESC, id);
CREATE INDEX IF NOT EXISTS quiz_registrations_quiz_payment_status_idx
  ON quiz_registrations (quiz_id, payment_status, user_id);

COMMENT ON TABLE quiz_registrations IS
  'Relational representation of quiz_registrations; Firestore remains the production registration authority.';
COMMENT ON COLUMN quiz_registrations.payment_status IS
  'Only FREE_CONFIRMED and VERIFIED_PAID establish participant eligibility; other retained states are ineligible.';
COMMENT ON COLUMN quiz_registrations.source_payload IS
  'Optional normalized import metadata only; must not contain credentials, payment secrets or uploaded file bytes.';
