-- Relational result publication aggregate.
-- This migration stores only verified, moderator-approved result snapshots.
-- It does not initiate payouts or mutate progression accounts.

CREATE TABLE IF NOT EXISTS quiz_results (
  id text PRIMARY KEY,
  quiz_id text NOT NULL REFERENCES quizzes(id),
  attempt_id text NOT NULL REFERENCES quiz_attempts(id),
  user_id text NOT NULL,
  user_name text NOT NULL DEFAULT 'QUIZARE member',
  handle text NOT NULL DEFAULT '',
  score integer NOT NULL CHECK (score >= 0),
  correct_count integer NOT NULL CHECK (correct_count >= 0),
  total_questions integer NOT NULL CHECK (total_questions >= 0),
  total_response_ms bigint NOT NULL CHECK (total_response_ms >= 0),
  completed_at_ms bigint NOT NULL CHECK (completed_at_ms >= 0),
  completion_status text NOT NULL CHECK (completion_status IN ('PENDING_VERIFICATION','VERIFIED','DISQUALIFIED')),
  moderator_rank integer CHECK (moderator_rank IS NULL OR moderator_rank > 0),
  finalized boolean NOT NULL DEFAULT false,
  finalization_job_id text,
  finalized_at timestamptz,
  source_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (attempt_id),
  UNIQUE (quiz_id, attempt_id),
  CHECK (
    (finalized = false AND finalized_at IS NULL)
    OR (finalized = true AND finalized_at IS NOT NULL AND finalization_job_id IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS quiz_results_quiz_status_idx
  ON quiz_results (quiz_id, completion_status, id);
CREATE INDEX IF NOT EXISTS quiz_results_user_completed_idx
  ON quiz_results (user_id, completed_at_ms DESC, id);
CREATE INDEX IF NOT EXISTS quiz_results_user_quiz_completed_idx
  ON quiz_results (user_id, quiz_id, completed_at_ms DESC);

CREATE TABLE IF NOT EXISTS result_finalization_jobs (
  quiz_id text PRIMARY KEY REFERENCES quizzes(id),
  status text NOT NULL CHECK (status IN ('PREPARING','READY','PROCESSING','BLOCKED','COMPLETE')),
  prepared_by text,
  entry_count integer NOT NULL DEFAULT 0 CHECK (entry_count >= 0),
  participant_count integer NOT NULL DEFAULT 0 CHECK (participant_count >= 0),
  disqualified_count integer NOT NULL DEFAULT 0 CHECK (disqualified_count >= 0),
  prize_pool_minor bigint NOT NULL DEFAULT 0 CHECK (prize_pool_minor >= 0),
  currency char(3) NOT NULL DEFAULT 'NGN',
  tie_breaker_rule text NOT NULL CHECK (tie_breaker_rule IN ('FASTEST_TOTAL_TIME','EARLIEST_SUBMISSION','MODERATOR_REVIEW')),
  winner_user_id text,
  top_allocations jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(top_allocations) = 'array'),
  last_attempt_id text,
  processed_count integer NOT NULL DEFAULT 0 CHECK (processed_count >= 0),
  blocked_reason text,
  blocked_message text,
  preparation_started_at timestamptz,
  prepared_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (processed_count <= entry_count),
  CHECK (participant_count + disqualified_count <= entry_count)
);

CREATE TABLE IF NOT EXISTS leaderboards (
  quiz_id text PRIMARY KEY REFERENCES quizzes(id),
  status text NOT NULL CHECK (status IN ('FINALIZED')),
  participant_count integer NOT NULL CHECK (participant_count >= 0),
  disqualified_count integer NOT NULL CHECK (disqualified_count >= 0),
  prize_pool_minor bigint NOT NULL CHECK (prize_pool_minor >= 0),
  currency char(3) NOT NULL,
  finalized_by text NOT NULL,
  finalized_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS leaderboard_entries (
  quiz_id text NOT NULL REFERENCES leaderboards(quiz_id),
  attempt_id text NOT NULL REFERENCES quiz_attempts(id),
  user_id text NOT NULL,
  user_name text NOT NULL,
  handle text NOT NULL DEFAULT '',
  rank integer NOT NULL CHECK (rank > 0),
  score integer NOT NULL CHECK (score >= 0),
  correct_count integer NOT NULL CHECK (correct_count >= 0),
  total_questions integer NOT NULL CHECK (total_questions >= 0),
  total_response_ms bigint NOT NULL CHECK (total_response_ms >= 0),
  completed_at_ms bigint NOT NULL CHECK (completed_at_ms >= 0),
  prize_allocation_minor bigint NOT NULL DEFAULT 0 CHECK (prize_allocation_minor >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (quiz_id, attempt_id),
  UNIQUE (quiz_id, rank)
);
CREATE INDEX IF NOT EXISTS leaderboard_entries_user_rank_idx
  ON leaderboard_entries (user_id, quiz_id, rank);

CREATE TABLE IF NOT EXISTS prize_allocations (
  id text PRIMARY KEY,
  quiz_id text NOT NULL REFERENCES leaderboards(quiz_id),
  attempt_id text NOT NULL REFERENCES quiz_attempts(id),
  user_id text NOT NULL,
  user_name text NOT NULL,
  rank integer NOT NULL CHECK (rank BETWEEN 1 AND 3),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL,
  status text NOT NULL CHECK (status IN ('ALLOCATED','HELD','CANCELLED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (quiz_id, user_id),
  UNIQUE (quiz_id, rank)
);
