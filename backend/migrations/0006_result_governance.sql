-- Moderator result governance: immutable decision history plus current result state.
-- This slice does not publish leaderboards, alter payout obligations or change runtime authority.

ALTER TABLE quizzes
  ADD COLUMN IF NOT EXISTS creator_id text,
  ADD COLUMN IF NOT EXISTS reviewer_id text,
  ADD COLUMN IF NOT EXISTS result_review_version integer NOT NULL DEFAULT 0
    CHECK (result_review_version >= 0),
  ADD COLUMN IF NOT EXISTS tie_breaker_rule text NOT NULL DEFAULT 'FASTEST_TOTAL_TIME'
    CHECK (tie_breaker_rule IN ('FASTEST_TOTAL_TIME','EARLIEST_SUBMISSION','MODERATOR_REVIEW'));

ALTER TABLE quiz_attempts DROP CONSTRAINT IF EXISTS quiz_attempts_status_check;
ALTER TABLE quiz_attempts ADD CONSTRAINT quiz_attempts_status_check
  CHECK (status IN ('IN_PROGRESS','SUBMITTED','EXPIRED','FLAGGED_FOR_REVIEW','VERIFIED','DISQUALIFIED'));

ALTER TABLE quiz_results
  ADD COLUMN IF NOT EXISTS moderator_decision text
    CHECK (moderator_decision IS NULL OR moderator_decision IN ('CLEARED','DISQUALIFIED')),
  ADD COLUMN IF NOT EXISTS moderator_decision_note text,
  ADD COLUMN IF NOT EXISTS reviewed_by text,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS tie_break_note text,
  ADD COLUMN IF NOT EXISTS tie_broken_by text,
  ADD COLUMN IF NOT EXISTS tie_broken_at timestamptz,
  ADD COLUMN IF NOT EXISTS appeal_note text;

CREATE TABLE IF NOT EXISTS result_governance_events (
  id text PRIMARY KEY,
  quiz_id text NOT NULL REFERENCES quizzes(id),
  attempt_id text REFERENCES quiz_attempts(id),
  actor_id text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('RESULT_CLEARED','RESULT_DISQUALIFIED','TIE_BREAK_RECORDED')),
  note text NOT NULL CHECK (length(trim(note)) >= 8),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS result_governance_events_quiz_created_idx
  ON result_governance_events (quiz_id, created_at, id);
CREATE INDEX IF NOT EXISTS result_governance_events_attempt_created_idx
  ON result_governance_events (attempt_id, created_at, id);

-- Governance history is append-only. Corrections are represented by a later event.
CREATE OR REPLACE FUNCTION prevent_result_governance_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'result_governance_events is append-only; record a compensating event instead';
END;
$$;

DROP TRIGGER IF EXISTS result_governance_events_no_update ON result_governance_events;
CREATE TRIGGER result_governance_events_no_update
  BEFORE UPDATE OR DELETE ON result_governance_events
  FOR EACH ROW EXECUTE FUNCTION prevent_result_governance_event_mutation();
