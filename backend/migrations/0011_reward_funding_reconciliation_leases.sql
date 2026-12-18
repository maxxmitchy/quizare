-- Durable, expiring worker leases for non-production reward-funding reconciliation.
-- Claims are committed before provider I/O; no database lock spans a network call.
ALTER TABLE reward_funding_attempts
  ADD COLUMN IF NOT EXISTS reconciliation_claim_token text,
  ADD COLUMN IF NOT EXISTS reconciliation_claim_expires_at_ms bigint;

DO $
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'reward_funding_reconciliation_claim_pair_check'
      AND conrelid = 'reward_funding_attempts'::regclass
  ) THEN
    ALTER TABLE reward_funding_attempts
      ADD CONSTRAINT reward_funding_reconciliation_claim_pair_check
      CHECK (
        (reconciliation_claim_token IS NULL AND reconciliation_claim_expires_at_ms IS NULL)
        OR
        (reconciliation_claim_token IS NOT NULL
          AND reconciliation_claim_expires_at_ms IS NOT NULL
          AND reconciliation_claim_expires_at_ms > 0)
      );
  END IF;
END;
$;

CREATE INDEX IF NOT EXISTS reward_funding_reconciliation_claim_idx
  ON reward_funding_attempts (reconciliation_claim_expires_at_ms, updated_at_ms, created_at_ms)
  WHERE status IN ('AWAITING_PAYMENT','RECONCILIATION_REQUIRED');
