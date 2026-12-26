import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import type { SqlPool } from "./postgres-learning-progress.repository.js";
import { PostgresAttemptResultFinalizationRepository } from "./postgres-attempt-result-finalization.repository.js";

const databaseUrl = process.env.QUIZARE_TEST_DATABASE_URL;

test("PostgreSQL attempt finalization scores from protected keys and is idempotent", { skip: !databaseUrl }, async () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 4 });
  const suffix = randomUUID().replace(/-/g, "");
  const quizId = `finalize-quiz-${suffix}`;
  const attemptId = `finalize-attempt-${suffix}`;
  const uid = `finalize-user-${suffix}`;
  try {
    for (const name of ["0004_quiz_attempts.sql","0005_results_publication.sql","0010_reward_funding_checkout.sql","0012_attempt_lifecycle_timing.sql","0013_attempt_and_reward_settlement_ledgers.sql","0014_attempt_finalization_side_effects.sql","0015_attempt_under_review_status.sql","0018_instant_competition_and_reward_settlement_parity.sql"]) {
      await pool.query(await readFile(new URL(`../../migrations/${name}`, import.meta.url), "utf8"));
    }
    const leaseConstraint = await pool.query(
      "SELECT 1 FROM pg_constraint WHERE conname='reward_funding_reconciliation_claim_pair_check' AND conrelid='reward_funding_attempts'::regclass",
    );
    if (leaseConstraint.rows.length === 0) {
      await pool.query(await readFile(new URL("../../migrations/0011_reward_funding_reconciliation_leases.sql", import.meta.url), "utf8"));
    }
    await pool.query(
      "INSERT INTO quizzes (id,status,challenge_type,scoring_config) VALUES ($1,'COMPLETED','FREE',$2::jsonb)",
      [quizId, JSON.stringify({ pointsPerCorrect: 5, negativeMarking: 1 })],
    );
    await pool.query(
      "INSERT INTO quiz_questions (quiz_id,id,options) VALUES ($1,'q1','[\"A\",\"B\"]'::jsonb),($1,'q2','[\"A\",\"B\"]'::jsonb)",
      [quizId],
    );
    await pool.query(
      `INSERT INTO quiz_answer_keys (quiz_id,question_id,correct_option_index) VALUES ($1,'q1',1),($1,'q2',0)`,
      [quizId],
    );
    await pool.query(
      `INSERT INTO quiz_attempts
       (id,quiz_id,user_id,status,question_order,current_question_index,completed_at_ms,focus_loss_count,started_at_ms,quiz_duration_seconds,quiz_ends_at_ms)
       VALUES ($1,$2,$3,'SUBMITTED',ARRAY['q1','q2']::text[],2,1800000000100,3,1800000000000,60,1800000060000)`,
      [attemptId,quizId,uid],
    );
    await pool.query(
      `INSERT INTO quiz_answers (id,attempt_id,quiz_id,user_id,question_id,selected_option_index,response_ms,timed_out,submitted_at_ms)
       VALUES ('a1',$1,$2,$3,'q1',1,1200,false,1800000000200),
             ('a2',$1,$2,$3,'q2',1,1500,false,1800000000300)`,
      [attemptId,quizId,uid],
    );
    const repository = new PostgresAttemptResultFinalizationRepository(pool as unknown as SqlPool);
    const command = { attemptId,userId:uid,userName:"Test Learner",handle:"test-learner",finalizedAtMs:1800000000400 };
    // Two workers may pick up the same submitted attempt concurrently.
    // The row lock must allow exactly one result writer and make the other
    // worker observe the committed result as an idempotent replay.
    const [first, concurrentReplay] = await Promise.all([
      repository.finalize(command),
      repository.finalize(command),
    ]);
    assert.deepEqual(
      [first.alreadyFinalized, concurrentReplay.alreadyFinalized].sort(),
      [false, true],
    );
    for (const finalized of [first, concurrentReplay]) {
      assert.equal(finalized.score,4);
      assert.equal(finalized.correctCount,1);
      assert.equal(finalized.incorrectCount,1);
      assert.equal(finalized.totalResponseMs,2700);
      assert.equal(finalized.completionStatus,"UNDER_REVIEW");
    }
    const replay = await repository.finalize(command);
    assert.equal(replay.alreadyFinalized,true);
    assert.equal(replay.completionStatus,"UNDER_REVIEW");
    assert.equal(replay.score,4);
    const rows = await pool.query("SELECT COUNT(*)::int AS count,MAX(completion_status) AS completion_status FROM quiz_results WHERE attempt_id=$1",[attemptId]);
    assert.equal(Number(rows.rows[0]?.count),1);
    assert.equal(rows.rows[0]?.completion_status,"UNDER_REVIEW");
    const persisted = await pool.query("SELECT result_finalized_at_ms,score,correct_count FROM quiz_attempts WHERE id=$1",[attemptId]);
    assert.equal(Number(persisted.rows[0]?.score),4);
    assert.equal(Number(persisted.rows[0]?.correct_count),1);
    const audit = await pool.query("SELECT COUNT(*)::int AS count FROM attempt_audit_events WHERE attempt_id=$1",[attemptId]);
    assert.equal(Number(audit.rows[0]?.count),1);
    const progress = await pool.query("SELECT quizzes_played FROM member_attempt_progress WHERE user_id=$1",[uid]);
    assert.equal(Number(progress.rows[0]?.quizzes_played),1);
    const fairplay = await pool.query("SELECT COUNT(*)::int AS count FROM fairplay_cases WHERE attempt_id=$1",[attemptId]);
    assert.equal(Number(fairplay.rows[0]?.count),1);
    const fairplayRisk = await pool.query("SELECT risk_score FROM fairplay_cases WHERE attempt_id=$1",[attemptId]);
    assert.equal(Number(fairplayRisk.rows[0]?.risk_score),21);
  } finally {
    await pool.query("DELETE FROM attempt_audit_events WHERE attempt_id=$1",[attemptId]);
    await pool.query("DELETE FROM fairplay_cases WHERE attempt_id=$1",[attemptId]);
    await pool.query("DELETE FROM member_attempt_progress WHERE user_id=$1",[uid]);
    await pool.query("DELETE FROM reward_challenge_candidates WHERE attempt_id=$1",[attemptId]);
    await pool.query("DELETE FROM quiz_results WHERE attempt_id=$1",[attemptId]);
    await pool.query("DELETE FROM quiz_answers WHERE attempt_id=$1",[attemptId]);
    await pool.query("DELETE FROM quiz_answer_keys WHERE quiz_id=$1",[quizId]);
    await pool.query("DELETE FROM quiz_attempts WHERE id=$1",[attemptId]);
    await pool.query("DELETE FROM quiz_questions WHERE quiz_id=$1",[quizId]);
    await pool.query("DELETE FROM quizzes WHERE id=$1",[quizId]);
    await pool.end();
  }
});
