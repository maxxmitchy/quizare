-- Align PostgreSQL FairPlay appeal constraints with the canonical domain contract.
-- Migration 0020 is immutable; this additive migration corrects its initial bounds.

ALTER TABLE fairplay_disqualification_appeals
  DROP CONSTRAINT IF EXISTS fairplay_disqualification_appeals_reason_check,
  ADD CONSTRAINT fairplay_disqualification_appeals_reason_check
    CHECK (char_length(btrim(reason)) >= 20 AND char_length(reason) <= 2000);

ALTER TABLE fairplay_disqualification_appeals
  DROP CONSTRAINT IF EXISTS fairplay_disqualification_appeals_evidence_references_check,
  ADD CONSTRAINT fairplay_disqualification_appeals_evidence_references_check
    CHECK (
      jsonb_typeof(evidence_references) = 'array'
      AND jsonb_array_length(evidence_references) <= 5
    );

ALTER TABLE fairplay_disqualification_appeals
  DROP CONSTRAINT IF EXISTS fairplay_appeal_terminal_completeness_chk,
  ADD CONSTRAINT fairplay_appeal_terminal_completeness_chk CHECK (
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
      AND decision_note IS NOT NULL
      AND char_length(btrim(decision_note)) >= 12
      AND char_length(decision_note) <= 1000
    )
  );
