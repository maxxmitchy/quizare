-- Engineering-only PostgreSQL parity for:
-- 1. FairPlay second-stage independent post-disqualification appeals
-- 2. Participant notification delivery tracking
-- 3. Identity role assignments and append-only identity governance audit events
--
-- Firestore remains the sole production datastore; no dual writes or cutover occur here.

CREATE TABLE IF NOT EXISTS fairplay_disqualification_appeals (
  id TEXT PRIMARY KEY,
  attempt_id TEXT NOT NULL UNIQUE REFERENCES quiz_attempts(id) ON DELETE RESTRICT,
  quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL,
  stage TEXT NOT NULL DEFAULT 'POST_DISQUALIFICATION_APPEAL'
    CHECK (stage = 'POST_DISQUALIFICATION_APPEAL'),
  status TEXT NOT NULL
    CHECK (status IN ('SUBMITTED', 'UPHELD', 'OVERTURNED_CORRECTION_REQUIRED', 'DISMISSED')),
  reason TEXT NOT NULL
    CHECK (char_length(btrim(reason)) >= 20 AND char_length(reason) <= 1500),
  evidence_references JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(evidence_references) = 'array' AND jsonb_array_length(evidence_references) <= 6),
  disqualification_reason TEXT NOT NULL,
  disqualified_at_ms BIGINT NOT NULL CHECK (disqualified_at_ms > 0),
  appeal_deadline_ms BIGINT NOT NULL CHECK (appeal_deadline_ms >= disqualified_at_ms),
  original_decision_by TEXT,
  quiz_creator_id TEXT,
  quiz_reviewer_id TEXT,
  submitted_at_ms BIGINT NOT NULL
    CHECK (submitted_at_ms >= disqualified_at_ms AND submitted_at_ms <= appeal_deadline_ms),
  decided_at_ms BIGINT,
  decided_by TEXT,
  decision_note TEXT,
  correction_procedure JSONB,
  created_at_ms BIGINT NOT NULL CHECK (created_at_ms > 0),
  updated_at_ms BIGINT NOT NULL CHECK (updated_at_ms >= created_at_ms),
  CONSTRAINT fairplay_appeal_conflict_of_interest_chk CHECK (
    decided_by IS NULL OR (
      decided_by <> user_id
      AND (original_decision_by IS NULL OR decided_by <> original_decision_by)
      AND (quiz_creator_id IS NULL OR decided_by <> quiz_creator_id)
      AND (quiz_reviewer_id IS NULL OR decided_by <> quiz_reviewer_id)
    )
  ),
  CONSTRAINT fairplay_appeal_terminal_completeness_chk CHECK (
    (
      status = 'SUBMITTED'
      AND decided_at_ms IS NULL
      AND decided_by IS NULL
      AND decision_note IS NULL
      AND correction_procedure IS NULL
    )
    OR (
      status IN ('UPHELD', 'OVERTURNED_CORRECTION_REQUIRED', 'DISMISSED')
      AND decided_at_ms IS NOT NULL
      AND decided_by IS NOT NULL
      AND char_length(btrim(decision_note)) >= 12
    )
  ),
  CONSTRAINT fairplay_appeal_correction_procedure_chk CHECK (
    status <> 'OVERTURNED_CORRECTION_REQUIRED'
    OR (correction_procedure IS NOT NULL AND jsonb_typeof(correction_procedure) = 'object')
  )
);

CREATE INDEX IF NOT EXISTS idx_fairplay_appeals_status_submitted
  ON fairplay_disqualification_appeals (status, submitted_at_ms DESC);

CREATE INDEX IF NOT EXISTS idx_fairplay_appeals_user_submitted
  ON fairplay_disqualification_appeals (user_id, submitted_at_ms DESC);

CREATE INDEX IF NOT EXISTS idx_fairplay_appeals_quiz
  ON fairplay_disqualification_appeals (quiz_id, submitted_at_ms DESC);

CREATE OR REPLACE FUNCTION enforce_fairplay_appeal_immutability()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'FairPlay disqualification appeal records are immutable and cannot be deleted.';
  END IF;
  IF OLD.status <> 'SUBMITTED' THEN
    RAISE EXCEPTION 'Decided FairPlay disqualification appeal % is immutable (status=%).', OLD.id, OLD.status;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_fairplay_appeal_immutability ON fairplay_disqualification_appeals;
CREATE TRIGGER trg_fairplay_appeal_immutability
  BEFORE UPDATE OR DELETE ON fairplay_disqualification_appeals
  FOR EACH ROW
  EXECUTE FUNCTION enforce_fairplay_appeal_immutability();

CREATE TABLE IF NOT EXISTS user_notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL CHECK (char_length(btrim(title)) >= 1 AND char_length(title) <= 200),
  body TEXT NOT NULL CHECK (char_length(btrim(body)) >= 1 AND char_length(body) <= 2000),
  related_entity_type TEXT,
  related_entity_id TEXT,
  delivery_status TEXT NOT NULL DEFAULT 'DELIVERED'
    CHECK (delivery_status IN ('PENDING', 'DELIVERED', 'FAILED')),
  delivery_attempts INTEGER NOT NULL DEFAULT 1 CHECK (delivery_attempts >= 0),
  last_error_code TEXT,
  created_at_ms BIGINT NOT NULL CHECK (created_at_ms > 0),
  delivered_at_ms BIGINT,
  read_at_ms BIGINT
);

CREATE INDEX IF NOT EXISTS idx_user_notifications_user_created
  ON user_notifications (user_id, created_at_ms DESC);

CREATE INDEX IF NOT EXISTS idx_user_notifications_delivery_status
  ON user_notifications (delivery_status, created_at_ms DESC);

CREATE TABLE IF NOT EXISTS identity_role_assignments (
  user_id TEXT PRIMARY KEY,
  roles TEXT[] NOT NULL DEFAULT ARRAY['PARTICIPANT']::TEXT[]
    CHECK (roles <@ ARRAY['PARTICIPANT', 'CREATOR', 'REVIEWER', 'MODERATOR', 'ADMIN']::TEXT[]),
  suspended BOOLEAN NOT NULL DEFAULT FALSE,
  suspension_reason TEXT,
  updated_by TEXT NOT NULL,
  updated_at_ms BIGINT NOT NULL CHECK (updated_at_ms > 0),
  CONSTRAINT identity_suspension_reason_chk CHECK (
    suspended = FALSE OR (suspension_reason IS NOT NULL AND char_length(btrim(suspension_reason)) >= 8)
  )
);

CREATE TABLE IF NOT EXISTS identity_audit_events (
  id TEXT PRIMARY KEY,
  actor_uid TEXT NOT NULL,
  actor_roles TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  target_uid TEXT NOT NULL,
  action TEXT NOT NULL CHECK (char_length(btrim(action)) >= 2),
  summary TEXT NOT NULL CHECK (char_length(btrim(summary)) >= 4),
  reason TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at_ms BIGINT NOT NULL CHECK (created_at_ms > 0)
);

CREATE INDEX IF NOT EXISTS idx_identity_audit_events_target_created
  ON identity_audit_events (target_uid, created_at_ms DESC);

CREATE INDEX IF NOT EXISTS idx_identity_audit_events_actor_created
  ON identity_audit_events (actor_uid, created_at_ms DESC);

CREATE OR REPLACE FUNCTION enforce_identity_audit_append_only()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'identity_audit_events is append-only; UPDATE and DELETE are forbidden.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_identity_audit_append_only ON identity_audit_events;
CREATE TRIGGER trg_identity_audit_append_only
  BEFORE UPDATE OR DELETE ON identity_audit_events
  FOR EACH ROW
  EXECUTE FUNCTION enforce_identity_audit_append_only();
