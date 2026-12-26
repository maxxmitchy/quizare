import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import type { SqlPool } from "./postgres-learning-progress.repository.js";
import { PostgresAttemptResultFinalizationRepository } from "./postgres-attempt-result-finalization.repository.js";

const databaseUrl = process.env.QUIZARE_TEST_DATABASE_URL;
const migrationNames = [
  "0004_quiz_attempts.sql",
  "0005_results_publication.sql",
  "0010_reward_funding_checkout.sql",
  "0012_attempt_lifecycle_timing.sql",
  "0013_attempt_and_reward_settlement_ledgers.sql",
  "0014_attempt_finalization_side_effects.sql",
  "0015_attempt_under_review_status.sql",
  "0018_instant_competition_and_reward_settlement_parity.sql",
];

test("PostgreSQL reward claims promote the earliest accepted ordinal deterministically, freeze review and count exactly once", { skip: !databaseUrl }, async () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 8 });
  const suffix = randomUUID().replace(/-/g, "");
  const quizId = `reward-claim-quiz-${suffix}`;
  const users = [1, 2, 3].map((n) => `reward-user-${n}-${suffix}`);
  const attempts = [
    { id: `reward-attempt-later-${suffix}`, ordinal: 2, userId: users[0]! },
    { id: `reward-attempt-first-${suffix}`, ordinal: 1, userId: users[1]! },
    { id: `reward-attempt-frozen-${suffix}`, ordinal: 3, userId: users[2]! },
  ];
  const repository = new PostgresAttemptResultFinalizationRepository(pool as unknown as SqlPool);
  try {
    for (const name of migrationNames) {
      await pool.query(await readFile(new URL(`../../migrations/${name}`, import.meta.url), "utf8"));
    }
    const leaseConstraint = await pool.query(
      "SELECT 1 FROM pg_constraint WHERE conname='reward_funding_reconciliation_claim_pair_check' AND conrelid='reward_funding_attempts'::regclass",
    );
    if (leaseConstraint.rows.length === 0) {
      await pool.query(await readFile(new URL("../../migrations/0011_reward_funding_reconciliation_leases.sql", import.meta.url), "utf8"));
    }

    await pool.query(
      `INSERT INTO quizzes (id,status,challenge_type,scoring_config,reward_challenge)
       VALUES ($1,'COMPLETED','REWARD',$2::jsonb,$3::jsonb)`,
      [quizId, JSON.stringify({ pointsPerCorrect: 10, negativeMarking: 0 }),
        JSON.stringify({ status: "LIVE", startsAtMs: 1_800_000_000_000, endsAtMs: 1_800_000_060_000, amountMinor: 50000, currency: "NGN", scoredSubmissionCount: 0 })],
    );
    await pool.query(
      `INSERT INTO quiz_questions (quiz_id,id,options) VALUES ($1,'q1',$2::jsonb)`,
      [quizId, JSON.stringify(["A", "B"])],
    );
    await pool.query(
      "INSERT INTO quiz_answer_keys (quiz_id,question_id,correct_option_index) VALUES ($1,'q1',1)",
      [quizId],
    );
    await pool.query(
      `INSERT INTO reward_funding (quiz_id,creator_id,provider,amount_minor,currency,status)
       VALUES ($1,'reward-creator','TRANSACTPAY',50000,'NGN','VERIFIED')`,
      [quizId],
    );

    for (const attempt of attempts) {
      const acceptedAtMs = 1_800_000_000_100 + attempt.ordinal;
      await pool.query(
        `INSERT INTO quiz_attempts
         (id,quiz_id,user_id,status,question_order,current_question_index,completed_at_ms,focus_loss_count,
          started_at_ms,quiz_duration_seconds,quiz_ends_at_ms,reward_accepted_ordinal,reward_accepted_at_ms,is_admin_preview)
         VALUES ($1,$2,$3,'SUBMITTED',ARRAY['q1']::text[],1,$4,0,1800000000000,60,1800000060000,$5,$6,false)`,
        [attempt.id,quizId,attempt.userId,acceptedAtMs + 10,attempt.ordinal,acceptedAtMs],
      );
      await pool.query(
        `INSERT INTO quiz_answers
         (id,attempt_id,quiz_id,user_id,question_id,selected_option_index,response_ms,timed_out,submitted_at_ms)
         VALUES ($1,$2,$3,$4,'q1',1,900,false,$5)`,
        [`answer-${attempt.ordinal}-${suffix}`,attempt.id,quizId,attempt.userId,acceptedAtMs + 5],
      );
    }

    const finalize = (attempt: typeof attempts[number]) => repository.finalize({
      attemptId: attempt.id,
      userId: attempt.userId,
      userName: `Learner ${attempt.ordinal}`,
      handle: `learner-${attempt.ordinal}`,
      finalizedAtMs: 1_800_000_001_000 + attempt.ordinal,
    });

    // Force the later accepted ordinal to become provisional first. This
    // makes the promotion path deterministic instead of relying on Promise.all
    // scheduling or PostgreSQL lock acquisition order.
    const laterResult = await finalize(attempts[0]!);
    assert.equal(laterResult.correctCount, 1);
    const initialClaim = await pool.query(
      "SELECT status,provisional_winner_attempt_id,provisional_winner_user_id,provisional_winner_ordinal,candidate_count FROM reward_challenge_claims WHERE quiz_id=$1",
      [quizId],
    );
    assert.equal(initialClaim.rows[0]?.status, "RESERVED");
    assert.equal(initialClaim.rows[0]?.provisional_winner_attempt_id, attempts[0]!.id);
    assert.equal(initialClaim.rows[0]?.provisional_winner_user_id, attempts[0]!.userId);
    assert.equal(Number(initialClaim.rows[0]?.provisional_winner_ordinal), 2);
    assert.equal(Number(initialClaim.rows[0]?.candidate_count), 1);

    // Finalizing ordinal 1 after ordinal 2 must promote the earlier accepted
    // candidate while retaining both relational candidate records.
    const firstResult = await finalize(attempts[1]!);
    assert.equal(firstResult.correctCount, 1);
    const reserved = await pool.query(
      "SELECT status,provisional_winner_attempt_id,provisional_winner_user_id,provisional_winner_ordinal,candidate_count FROM reward_challenge_claims WHERE quiz_id=$1",
      [quizId],
    );
    assert.equal(reserved.rows[0]?.status, "RESERVED");
    assert.equal(reserved.rows[0]?.provisional_winner_attempt_id, attempts[1]!.id);
    assert.equal(reserved.rows[0]?.provisional_winner_user_id, attempts[1]!.userId);
    assert.equal(Number(reserved.rows[0]?.provisional_winner_ordinal), 1);
    assert.equal(Number(reserved.rows[0]?.candidate_count), 2);

    // Once review begins, the provisional winner is frozen. The third
    // eligible candidate must still be retained without replacing the claim.
    await pool.query(
      "UPDATE reward_challenge_claims SET status='AWAITING_REVIEW' WHERE quiz_id=$1",
      [quizId],
    );
    const frozenResult = await finalize(attempts[2]!);
    assert.equal(frozenResult.correctCount, 1);

    // Repeated and concurrent finalization of the same attempt is a replay,
    // not a second candidate, progress increment or scored-submission count.
    const [replayA, replayB] = await Promise.all([
      finalize(attempts[2]!),
      finalize(attempts[2]!),
    ]);
    assert.equal(replayA.alreadyFinalized, true);
    assert.equal(replayB.alreadyFinalized, true);

    const finalClaim = await pool.query(
      "SELECT status,provisional_winner_attempt_id,provisional_winner_ordinal,candidate_count FROM reward_challenge_claims WHERE quiz_id=$1",
      [quizId],
    );
    assert.equal(finalClaim.rows[0]?.status, "AWAITING_REVIEW");
    assert.equal(finalClaim.rows[0]?.provisional_winner_attempt_id, attempts[1]!.id);
    assert.equal(Number(finalClaim.rows[0]?.provisional_winner_ordinal), 1);
    assert.equal(Number(finalClaim.rows[0]?.candidate_count), 3);

    const candidates = await pool.query(
      "SELECT attempt_id,accepted_ordinal FROM reward_challenge_candidates WHERE quiz_id=$1 ORDER BY accepted_ordinal",
      [quizId],
    );
    assert.deepEqual(candidates.rows.map((row) => [row.attempt_id, Number(row.accepted_ordinal)]), [
      [attempts[1]!.id, 1],
      [attempts[0]!.id, 2],
      [attempts[2]!.id, 3],
    ]);

    const challenge = await pool.query(
      "SELECT reward_challenge->>'status' AS status,(reward_challenge->>'scoredSubmissionCount')::int AS scored_count FROM quizzes WHERE id=$1",
      [quizId],
    );
    assert.equal(challenge.rows[0]?.status, "WINNER_PENDING_VERIFICATION");
    assert.equal(Number(challenge.rows[0]?.scored_count), 3);

    for (const userId of users) {
      const progress = await pool.query("SELECT quizzes_played FROM member_attempt_progress WHERE user_id=$1", [userId]);
      assert.equal(Number(progress.rows[0]?.quizzes_played), 1);
    }
    const audit = await pool.query("SELECT COUNT(*)::int AS count FROM attempt_audit_events WHERE quiz_id=$1", [quizId]);
    assert.equal(Number(audit.rows[0]?.count), 3);
    const results = await pool.query("SELECT COUNT(*)::int AS count FROM quiz_results WHERE quiz_id=$1", [quizId]);
    assert.equal(Number(results.rows[0]?.count), 3);
  } finally {
    const attemptIds = attempts.map((attempt) => attempt.id);
    await pool.query("DELETE FROM attempt_audit_events WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM fairplay_cases WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM member_attempt_progress WHERE user_id=ANY($1::text[])", [users]);
    await pool.query("DELETE FROM reward_challenge_candidates WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM reward_challenge_claims WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM quiz_results WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM quiz_answers WHERE attempt_id=ANY($1::text[])", [attemptIds]);
    await pool.query("DELETE FROM quiz_attempts WHERE id=ANY($1::text[])", [attemptIds]);
    await pool.query("DELETE FROM reward_funding WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM quiz_answer_keys WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM quiz_questions WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM quizzes WHERE id=$1", [quizId]);
    await pool.end();
  }
});
