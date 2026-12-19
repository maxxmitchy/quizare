-- Persist and enforce the payout recipient as the confirmed challenge winner.
-- This migration applies only to the isolated PostgreSQL engineering adapter;
-- Firestore remains production authority until separately approved migration.
ALTER TABLE reward_payouts
  ADD COLUMN IF NOT EXISTS beneficiary_user_id text;

UPDATE reward_payouts
SET beneficiary_user_id = winner_user_id
WHERE beneficiary_user_id IS NULL;

ALTER TABLE reward_payouts
  ALTER COLUMN beneficiary_user_id SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'reward_payouts_beneficiary_matches_winner'
      AND conrelid = 'reward_payouts'::regclass
  ) THEN
    ALTER TABLE reward_payouts
      ADD CONSTRAINT reward_payouts_beneficiary_matches_winner
      CHECK (beneficiary_user_id = winner_user_id);
  END IF;
END;
$$;
