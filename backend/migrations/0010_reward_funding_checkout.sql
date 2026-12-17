-- Sandbox reward-funding checkout reservation and idempotency.
-- This is a non-production engineering schema; Firestore remains the live authority.
CREATE TABLE IF NOT EXISTS reward_funding_attempts (
  id text PRIMARY KEY,
  quiz_id text NOT NULL REFERENCES quizzes(id),
  creator_id text NOT NULL,
  provider text NOT NULL CHECK (provider = 'TRANSACTPAY'),
  merchant_reference text NOT NULL UNIQUE,
  provider_reference text,
  idempotency_key text NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL CHECK (currency = 'NGN'),
  status text NOT NULL CHECK (status IN ('CREATED','AWAITING_PAYMENT','VERIFIED','FAILED','RECONCILIATION_REQUIRED')),
  checkout_url text,
  created_at_ms bigint NOT NULL CHECK (created_at_ms > 0),
  updated_at_ms bigint NOT NULL CHECK (updated_at_ms >= created_at_ms),
  verified_at_ms bigint,
  UNIQUE (quiz_id,id)
);

CREATE INDEX IF NOT EXISTS reward_funding_attempts_quiz_status_idx
  ON reward_funding_attempts (quiz_id,status,created_at_ms DESC);

CREATE UNIQUE INDEX IF NOT EXISTS reward_funding_one_active_attempt_idx
  ON reward_funding_attempts (quiz_id)
  WHERE status IN ('CREATED','AWAITING_PAYMENT');

CREATE TABLE IF NOT EXISTS reward_funding (
  quiz_id text PRIMARY KEY REFERENCES quizzes(id),
  creator_id text NOT NULL,
  provider text NOT NULL CHECK (provider = 'TRANSACTPAY'),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL CHECK (currency = 'NGN'),
  status text NOT NULL CHECK (status IN ('PENDING','VERIFIED','RECONCILIATION_REQUIRED')),
  current_attempt_id text,
  provider_reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  verified_at timestamptz,
  FOREIGN KEY (quiz_id,current_attempt_id)
    REFERENCES reward_funding_attempts (quiz_id,id)
    DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE IF NOT EXISTS reward_funding_idempotency (
  idempotency_key_hash char(64) PRIMARY KEY CHECK (idempotency_key_hash ~ '^[0-9a-f]{64}$'),
  user_id text NOT NULL,
  quiz_id text NOT NULL,
  attempt_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (quiz_id,attempt_id),
  FOREIGN KEY (quiz_id,attempt_id)
    REFERENCES reward_funding_attempts (quiz_id,id)
);

CREATE INDEX IF NOT EXISTS reward_funding_idempotency_user_quiz_idx
  ON reward_funding_idempotency (user_id,quiz_id,created_at DESC);
