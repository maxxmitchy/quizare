-- Correct the qualification reason CHECK introduced in 0018.
-- Keep 0018 immutable for checksum compatibility; this forward-only migration
-- repairs databases that have already recorded its checksum.
ALTER TABLE quiz_competition_winners
  DROP CONSTRAINT IF EXISTS quiz_competition_winners_qualification_reason_check;

ALTER TABLE quiz_competition_winners
  ADD CONSTRAINT quiz_competition_winners_qualification_reason_check
  CHECK (qualification_reason = 'FIRST_PERFECT_COMPLETION');
