-- Preserve Firestore's review-state semantics in the isolated PostgreSQL result ledger.
-- Under-review results remain excluded from publication until a moderator decision.
ALTER TABLE quiz_results
  DROP CONSTRAINT IF EXISTS quiz_results_completion_status_check;
ALTER TABLE quiz_results
  ADD CONSTRAINT quiz_results_completion_status_check
  CHECK (completion_status IN ('PENDING_VERIFICATION','UNDER_REVIEW','VERIFIED','DISQUALIFIED'));
