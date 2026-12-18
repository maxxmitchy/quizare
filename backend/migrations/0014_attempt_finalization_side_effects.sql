-- Phase 12: atomic attempt-finalization side effects.
-- This remains an isolated PostgreSQL slice; Firestore is still production authority.

CREATE TABLE IF NOT EXISTS attempt_audit_events (
  id text PRIMARY KEY,
  attempt_id text NOT NULL UNIQUE REFERENCES quiz_attempts(id),
  quiz_id text NOT NULL REFERENCES quizzes(id),
  user_id text NOT NULL,
  actor_name text NOT NULL,
  action text NOT NULL CHECK (action = 'ATTEMPT_SUBMITTED'),
  summary text NOT NULL,
  occurred_at_ms bigint NOT NULL CHECK (occurred_at_ms > 0),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS attempt_audit_events_user_idx
  ON attempt_audit_events (user_id, occurred_at_ms DESC);

CREATE TABLE IF NOT EXISTS fairplay_cases (
  id text PRIMARY KEY,
  attempt_id text NOT NULL UNIQUE REFERENCES quiz_attempts(id),
  quiz_id text NOT NULL REFERENCES quizzes(id),
  user_id text NOT NULL,
  user_name text NOT NULL,
  risk_score integer NOT NULL CHECK (risk_score BETWEEN 0 AND 100),
  signals jsonb NOT NULL CHECK (jsonb_typeof(signals) = 'array'),
  status text NOT NULL CHECK (status IN ('FLAGGED_FOR_REVIEW','UNDER_REVIEW','CLEARED','ACTIONED')),
  created_at_ms bigint NOT NULL CHECK (created_at_ms > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fairplay_cases_review_queue_idx
  ON fairplay_cases (status, created_at_ms, id);

CREATE TABLE IF NOT EXISTS member_attempt_progress (
  user_id text PRIMARY KEY,
  quizzes_played bigint NOT NULL DEFAULT 0 CHECK (quizzes_played >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS reward_challenge_claims (
  quiz_id text PRIMARY KEY REFERENCES quizzes(id),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL,
  status text NOT NULL CHECK (status IN ('OPEN','RESERVED','AWAITING_REVIEW','CONFIRMED','DISQUALIFIED','SETTLED')),
  provisional_winner_user_id text,
  provisional_winner_attempt_id text,
  confirmed_winner_user_id text,
  confirmed_winner_attempt_id text,
  reserved_at_ms bigint,
  confirmed_at_ms bigint,
  provisional_winner_ordinal bigint,
  candidate_count bigint NOT NULL DEFAULT 0 CHECK (candidate_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'OPEN' AND provisional_winner_attempt_id IS NULL)
    OR status <> 'OPEN')
);
CREATE TABLE IF NOT EXISTS reward_challenge_candidates (
  attempt_id text PRIMARY KEY REFERENCES quiz_attempts(id),
  quiz_id text NOT NULL REFERENCES quizzes(id),
  user_id text NOT NULL,
  user_name text NOT NULL,
  correct_count integer NOT NULL CHECK (correct_count >= 0),
  incorrect_count integer NOT NULL CHECK (incorrect_count >= 0),
  unanswered_count integer NOT NULL CHECK (unanswered_count >= 0),
  total_questions integer NOT NULL CHECK (total_questions > 0),
  accepted_ordinal bigint NOT NULL CHECK (accepted_ordinal > 0),
  accepted_at_ms bigint NOT NULL CHECK (accepted_at_ms > 0),
  score integer NOT NULL,
  completion_status text NOT NULL CHECK (completion_status IN ('PENDING_VERIFICATION','UNDER_REVIEW')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (quiz_id, accepted_ordinal),
  CHECK (correct_count = total_questions AND incorrect_count = 0 AND unanswered_count = 0)
);
CREATE INDEX IF NOT EXISTS reward_challenge_candidates_order_idx
  ON reward_challenge_candidates (quiz_id, accepted_ordinal);
