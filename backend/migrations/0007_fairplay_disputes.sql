-- PostgreSQL representation of the existing Firestore dispute/appeal contract.
-- This is an isolated persistence slice; Firestore remains authoritative.
-- Appeal decisions never rewrite quiz_results, leaderboards or prize_allocations.

ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS moderator_id text;

CREATE TABLE IF NOT EXISTS result_disputes (
  id text PRIMARY KEY CHECK (id ~ '^dispute_[a-f0-9]{48}$'),
  quiz_id text NOT NULL REFERENCES quizzes(id),
  attempt_id text REFERENCES quiz_attempts(id),
  submitted_by text NOT NULL,
  type text NOT NULL CHECK (type IN ('RESULT','FAIRPLAY','REWARD_WINNER','PAYOUT','REFUND','CAMPAIGN')),
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','DECIDED')),
  reason text NOT NULL CHECK (length(trim(reason)) >= 20),
  evidence_references jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(evidence_references) = 'array' AND jsonb_array_length(evidence_references) <= 5),
  evidence_policy text NOT NULL DEFAULT 'OPAQUE_REFERENCE_ONLY'
    CHECK (evidence_policy = 'OPAQUE_REFERENCE_ONLY'),
  appeal_of text REFERENCES result_disputes(id),
  appeal_submitted_at timestamptz,
  appeal_case_id text UNIQUE REFERENCES result_disputes(id),
  decision_outcome text CHECK (decision_outcome IS NULL OR decision_outcome IN ('UPHELD','OVERTURNED','DISMISSED')),
  decision_note text CHECK (decision_note IS NULL OR length(trim(decision_note)) >= 12),
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (status = 'OPEN' AND decision_outcome IS NULL AND decision_note IS NULL AND reviewed_by IS NULL AND reviewed_at IS NULL)
    OR
    (status = 'DECIDED' AND decision_outcome IS NOT NULL AND decision_note IS NOT NULL AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
  ),
  CHECK (appeal_of IS NULL OR appeal_of <> id)
);
CREATE UNIQUE INDEX IF NOT EXISTS result_disputes_one_appeal_per_parent_idx
  ON result_disputes (appeal_of) WHERE appeal_of IS NOT NULL;
CREATE INDEX IF NOT EXISTS result_disputes_quiz_created_idx
  ON result_disputes (quiz_id, created_at DESC, id);
CREATE INDEX IF NOT EXISTS result_disputes_submitter_created_idx
  ON result_disputes (submitted_by, quiz_id, created_at DESC);
CREATE INDEX IF NOT EXISTS result_disputes_open_queue_idx
  ON result_disputes (created_at, id) WHERE status = 'OPEN';

CREATE TABLE IF NOT EXISTS result_dispute_decisions (
  id text PRIMARY KEY,
  dispute_id text NOT NULL REFERENCES result_disputes(id),
  outcome text NOT NULL CHECK (outcome IN ('UPHELD','OVERTURNED','DISMISSED')),
  note text NOT NULL CHECK (length(trim(note)) >= 12),
  reviewed_by text NOT NULL,
  reviewed_by_name text NOT NULL DEFAULT 'QUIZARE administrator',
  decided_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (dispute_id)
);
CREATE INDEX IF NOT EXISTS result_dispute_decisions_reviewer_idx
  ON result_dispute_decisions (reviewed_by, decided_at DESC);

-- Appeals may only be decided by someone independent of the submitter,
-- creator, assigned reviewer, assigned moderator and original decision-maker.
CREATE OR REPLACE FUNCTION enforce_result_dispute_reviewer_independence()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  dispute_row result_disputes%ROWTYPE;
  quiz_creator text;
  quiz_reviewer text;
  quiz_moderator text;
  original_decider text;
BEGIN
  SELECT * INTO dispute_row FROM result_disputes WHERE id = NEW.dispute_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dispute not found for decision.' USING ERRCODE = '23503';
  END IF;
  SELECT creator_id, reviewer_id, moderator_id
    INTO quiz_creator, quiz_reviewer, quiz_moderator
    FROM quizzes WHERE id = dispute_row.quiz_id;
  IF NEW.reviewed_by = dispute_row.submitted_by
    OR (quiz_creator IS NOT NULL AND NEW.reviewed_by = quiz_creator)
    OR (quiz_reviewer IS NOT NULL AND NEW.reviewed_by = quiz_reviewer)
    OR (quiz_moderator IS NOT NULL AND NEW.reviewed_by = quiz_moderator) THEN
    RAISE EXCEPTION 'Dispute reviewer has a conflict of interest.' USING ERRCODE = '23514';
  END IF;
  IF dispute_row.appeal_of IS NOT NULL THEN
    SELECT reviewed_by INTO original_decider
      FROM result_disputes WHERE id = dispute_row.appeal_of AND status = 'DECIDED';
    IF original_decider IS NULL THEN
      RAISE EXCEPTION 'Original dispute decision-maker cannot be verified.' USING ERRCODE = '23514';
    END IF;
    IF NEW.reviewed_by = original_decider THEN
      RAISE EXCEPTION 'Appeal reviewer must differ from the original decision-maker.' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS result_dispute_decisions_independent_reviewer ON result_dispute_decisions;
CREATE TRIGGER result_dispute_decisions_independent_reviewer
  BEFORE INSERT ON result_dispute_decisions
  FOR EACH ROW EXECUTE FUNCTION enforce_result_dispute_reviewer_independence();

-- A dispute's submitted statement, evidence and parentage cannot be rewritten.
-- The only permitted case mutation is OPEN -> DECIDED or the one-time parent appeal pointer.
CREATE OR REPLACE FUNCTION protect_result_dispute_history()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'result_disputes are retained for audit; deletion is prohibited.';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.quiz_id IS DISTINCT FROM OLD.quiz_id
    OR NEW.attempt_id IS DISTINCT FROM OLD.attempt_id
    OR NEW.submitted_by IS DISTINCT FROM OLD.submitted_by
    OR NEW.type IS DISTINCT FROM OLD.type
    OR NEW.reason IS DISTINCT FROM OLD.reason
    OR NEW.evidence_references IS DISTINCT FROM OLD.evidence_references
    OR NEW.evidence_policy IS DISTINCT FROM OLD.evidence_policy
    OR NEW.appeal_of IS DISTINCT FROM OLD.appeal_of
    OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Dispute submission and evidence are immutable.';
  END IF;
  IF OLD.status = 'DECIDED' AND (
    NEW.status IS DISTINCT FROM OLD.status
    OR NEW.decision_outcome IS DISTINCT FROM OLD.decision_outcome
    OR NEW.decision_note IS DISTINCT FROM OLD.decision_note
    OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
    OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
  ) THEN
    RAISE EXCEPTION 'A dispute decision is immutable.';
  END IF;
  IF OLD.status = 'OPEN' AND NEW.status NOT IN ('OPEN','DECIDED') THEN
    RAISE EXCEPTION 'Invalid dispute state transition.';
  END IF;
  IF OLD.status = 'OPEN' AND NEW.status = 'DECIDED'
    AND (NEW.decision_outcome IS NULL OR NEW.decision_note IS NULL OR NEW.reviewed_by IS NULL OR NEW.reviewed_at IS NULL) THEN
    RAISE EXCEPTION 'A decision requires an outcome, rationale, reviewer and timestamp.';
  END IF;
  IF OLD.appeal_submitted_at IS NOT NULL AND (
    NEW.appeal_submitted_at IS DISTINCT FROM OLD.appeal_submitted_at
    OR NEW.appeal_case_id IS DISTINCT FROM OLD.appeal_case_id
  ) THEN
    RAISE EXCEPTION 'An appeal can only be linked once.';
  END IF;
  IF OLD.appeal_submitted_at IS NULL AND NEW.appeal_submitted_at IS NOT NULL
    AND (OLD.status <> 'DECIDED' OR NEW.appeal_case_id IS NULL) THEN
    RAISE EXCEPTION 'Only a decided dispute can be linked to one appeal.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS result_disputes_history_protection ON result_disputes;
CREATE TRIGGER result_disputes_history_protection
  BEFORE UPDATE OR DELETE ON result_disputes
  FOR EACH ROW EXECUTE FUNCTION protect_result_dispute_history();

CREATE OR REPLACE FUNCTION prevent_result_dispute_decision_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'result_dispute_decisions is append-only.';
END;
$$;
DROP TRIGGER IF EXISTS result_dispute_decisions_no_update ON result_dispute_decisions;
CREATE TRIGGER result_dispute_decisions_no_update
  BEFORE UPDATE OR DELETE ON result_dispute_decisions
  FOR EACH ROW EXECUTE FUNCTION prevent_result_dispute_decision_mutation();

CREATE OR REPLACE FUNCTION enforce_result_dispute_case_decision_independence()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  quiz_creator text;
  quiz_reviewer text;
  quiz_moderator text;
  original_decider text;
BEGIN
  IF NEW.status = 'DECIDED' AND OLD.status = 'OPEN' THEN
    SELECT creator_id, reviewer_id, moderator_id
      INTO quiz_creator, quiz_reviewer, quiz_moderator
      FROM quizzes WHERE id = NEW.quiz_id;
    IF NEW.reviewed_by = NEW.submitted_by
      OR (quiz_creator IS NOT NULL AND NEW.reviewed_by = quiz_creator)
      OR (quiz_reviewer IS NOT NULL AND NEW.reviewed_by = quiz_reviewer)
      OR (quiz_moderator IS NOT NULL AND NEW.reviewed_by = quiz_moderator) THEN
      RAISE EXCEPTION 'Dispute reviewer has a conflict of interest.' USING ERRCODE = '23514';
    END IF;
    IF NEW.appeal_of IS NOT NULL THEN
      SELECT reviewed_by INTO original_decider
        FROM result_disputes WHERE id = NEW.appeal_of AND status = 'DECIDED';
      IF original_decider IS NULL OR NEW.reviewed_by = original_decider THEN
        RAISE EXCEPTION 'Appeal reviewer must differ from the original decision-maker.' USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS result_disputes_independent_decider ON result_disputes;
CREATE TRIGGER result_disputes_independent_decider
  BEFORE UPDATE OF status, decision_outcome, decision_note, reviewed_by, reviewed_at ON result_disputes
  FOR EACH ROW EXECUTE FUNCTION enforce_result_dispute_case_decision_independence();

CREATE OR REPLACE FUNCTION validate_result_dispute_appeal_parent()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  parent result_disputes%ROWTYPE;
BEGIN
  IF NEW.appeal_of IS NOT NULL THEN
    SELECT * INTO parent FROM result_disputes WHERE id = NEW.appeal_of FOR UPDATE;
    IF NOT FOUND OR parent.status <> 'DECIDED' OR parent.appeal_of IS NOT NULL
      OR parent.appeal_submitted_at IS NOT NULL OR parent.appeal_case_id IS NOT NULL
      OR parent.quiz_id <> NEW.quiz_id OR parent.submitted_by <> NEW.submitted_by
      OR parent.type <> NEW.type OR parent.attempt_id IS DISTINCT FROM NEW.attempt_id THEN
      RAISE EXCEPTION 'An appeal must be the original submitter\'s one-time appeal of a decided matching dispute.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS result_disputes_appeal_parent_validation ON result_disputes;
CREATE TRIGGER result_disputes_appeal_parent_validation
  BEFORE INSERT ON result_disputes
  FOR EACH ROW EXECUTE FUNCTION validate_result_dispute_appeal_parent();

CREATE OR REPLACE FUNCTION validate_result_dispute_appeal_pointer()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  appeal result_disputes%ROWTYPE;
BEGIN
  IF OLD.appeal_submitted_at IS NULL AND NEW.appeal_submitted_at IS NOT NULL THEN
    SELECT * INTO appeal FROM result_disputes WHERE id = NEW.appeal_case_id;
    IF NOT FOUND OR appeal.appeal_of <> NEW.id OR appeal.quiz_id <> NEW.quiz_id
      OR appeal.submitted_by <> NEW.submitted_by OR appeal.type <> NEW.type
      OR appeal.attempt_id IS DISTINCT FROM NEW.attempt_id OR NEW.status <> 'DECIDED' THEN
      RAISE EXCEPTION 'Appeal pointer must reference the matching linked appeal case.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS result_disputes_appeal_pointer_validation ON result_disputes;
CREATE TRIGGER result_disputes_appeal_pointer_validation
  BEFORE UPDATE OF appeal_submitted_at, appeal_case_id ON result_disputes
  FOR EACH ROW EXECUTE FUNCTION validate_result_dispute_appeal_pointer();
