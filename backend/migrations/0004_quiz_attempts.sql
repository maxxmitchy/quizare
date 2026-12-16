-- Transactional quiz attempt/answer submission schema.
-- Answer rows are immutable and unique per attempt/question.
CREATE TABLE IF NOT EXISTS quizzes (
  id text PRIMARY KEY,
  status text NOT NULL,
  challenge_type text,
  question_timer_seconds integer CHECK (question_timer_seconds IS NULL OR question_timer_seconds BETWEEN 1 AND 600),
  reward_challenge jsonb NOT NULL DEFAULT '{}'::jsonb,
  completed_at_ms bigint,
  updated_at_ms bigint,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS quiz_questions (
  quiz_id text NOT NULL REFERENCES quizzes(id),
  id text NOT NULL,
  options jsonb NOT NULL CHECK (jsonb_typeof(options) = 'array'),
  timer_seconds integer CHECK (timer_seconds IS NULL OR timer_seconds BETWEEN 1 AND 600),
  source_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (quiz_id, id)
);

CREATE TABLE IF NOT EXISTS quiz_attempts (
  id text PRIMARY KEY,
  quiz_id text NOT NULL REFERENCES quizzes(id),
  user_id text NOT NULL,
  status text NOT NULL CHECK (status IN ('IN_PROGRESS', 'SUBMITTED', 'EXPIRED', 'FLAGGED_FOR_REVIEW', 'VERIFIED')),
  question_order text[] NOT NULL,
  current_question_index integer NOT NULL DEFAULT 0 CHECK (current_question_index >= 0),
  question_started_at_ms bigint,
  quiz_ends_at_ms bigint,
  is_admin_preview boolean NOT NULL DEFAULT false,
  completed_at_ms bigint,
  expired_at_ms bigint,
  focus_loss_count integer NOT NULL DEFAULT 0 CHECK (focus_loss_count >= 0),
  reward_accepted_ordinal bigint,
  reward_accepted_at_ms bigint,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS quiz_attempts_user_status_idx ON quiz_attempts (user_id, status);
CREATE INDEX IF NOT EXISTS quiz_attempts_quiz_status_idx ON quiz_attempts (quiz_id, status);

CREATE TABLE IF NOT EXISTS quiz_preview_attempts (LIKE quiz_attempts INCLUDING ALL);

CREATE TABLE IF NOT EXISTS quiz_answers (
  id text PRIMARY KEY,
  attempt_id text NOT NULL REFERENCES quiz_attempts(id),
  quiz_id text NOT NULL,
  user_id text NOT NULL,
  question_id text NOT NULL,
  selected_option_index integer NOT NULL CHECK (selected_option_index BETWEEN -1 AND 7),
  response_ms integer NOT NULL CHECK (response_ms >= 0),
  timed_out boolean NOT NULL DEFAULT false,
  submitted_at_ms bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (attempt_id, question_id),
  FOREIGN KEY (quiz_id, question_id) REFERENCES quiz_questions (quiz_id, id)
);
CREATE INDEX IF NOT EXISTS quiz_answers_user_submitted_idx ON quiz_answers (user_id, submitted_at_ms DESC);

CREATE TABLE IF NOT EXISTS quiz_preview_answers (
  id text PRIMARY KEY,
  attempt_id text NOT NULL REFERENCES quiz_preview_attempts(id),
  quiz_id text NOT NULL,
  user_id text NOT NULL,
  question_id text NOT NULL,
  selected_option_index integer NOT NULL CHECK (selected_option_index BETWEEN -1 AND 7),
  response_ms integer NOT NULL CHECK (response_ms >= 0),
  timed_out boolean NOT NULL DEFAULT false,
  submitted_at_ms bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (attempt_id, question_id),
  FOREIGN KEY (quiz_id, question_id) REFERENCES quiz_questions (quiz_id, id)
);

CREATE TABLE IF NOT EXISTS quiz_answer_keys (
  quiz_id text NOT NULL,
  question_id text NOT NULL,
  correct_option_index integer NOT NULL CHECK (correct_option_index >= 0),
  explanation text,
  PRIMARY KEY (quiz_id, question_id),
  FOREIGN KEY (quiz_id, question_id) REFERENCES quiz_questions (quiz_id, id)
);
