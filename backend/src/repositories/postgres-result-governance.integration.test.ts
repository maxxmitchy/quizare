import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import type { SqlPool } from "./postgres-learning-progress.repository.js";
import { PostgresResultGovernanceRepository } from "./postgres-result-governance.repository.js";
import { ResultGovernanceService } from "../services/result-governance.service.js";

const databaseUrl = process.env.QUIZARE_TEST_DATABASE_URL;

test("PostgreSQL result governance records review decisions and ordered tie-breaks atomically", { skip: !databaseUrl }, async () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 3 });
  const suffix = randomUUID().replace(/-/g, "");
  const quizId = `governance-quiz-${suffix}`;
  const attempts = [`governance-a-${suffix}`, `governance-b-${suffix}`, `governance-c-${suffix}`];
  const users = attempts.map((_, i) => `governance-user-${i}-${suffix}`);
  const actor = `governance-moderator-${suffix}`;
  try {
    for (const path of ["0004_quiz_attempts.sql", "0005_results_publication.sql", "0006_result_governance.sql"]) {
      await pool.query(await readFile(new URL(`../../migrations/${path}`, import.meta.url), "utf8"));
    }
    await pool.query(
      "INSERT INTO quizzes (id,status,challenge_type,tie_breaker_rule) VALUES ($1,'COMPLETED','FREE','MODERATOR_REVIEW')",
      [quizId],
    );
    for (let i = 0; i < attempts.length; i++) {
      await pool.query(
        `INSERT INTO quiz_attempts (id,quiz_id,user_id,status,question_order,current_question_index)
         VALUES ($1,$2,$3,'SUBMITTED',ARRAY['q1']::text[],1)`,
        [attempts[i], quizId, users[i]],
      );
      await pool.query(
        `INSERT INTO quiz_results
         (id,quiz_id,attempt_id,user_id,user_name,score,correct_count,total_questions,total_response_ms,completed_at_ms,completion_status)
         VALUES ($1,$2,$1,$3,$4,$5,9,10,$6,$7,$8)`,
        [attempts[i], quizId, users[i], `Participant ${i}`, i === 0 ? 80 : 90, 1000 + i,
          1_800_000_000_000 + i, i === 0 ? "PENDING_VERIFICATION" : "VERIFIED"],
      );
    }
    const service = new ResultGovernanceService(new PostgresResultGovernanceRepository(pool as unknown as SqlPool));
    const reviewed = await service.reviewResult({
      quizId, attemptId: attempts[0]!, actorId: actor, decision: "DISQUALIFIED",
      note: "Evidence confirms prohibited assistance", expectedReviewVersion: 0,
    });
    assert.deepEqual(reviewed, { reviewVersion: 1, alreadyApplied: false });
    const retry = await service.reviewResult({
      quizId, attemptId: attempts[0]!, actorId: actor, decision: "DISQUALIFIED",
      note: "Evidence confirms prohibited assistance", expectedReviewVersion: 1,
    });
    assert.deepEqual(retry, { reviewVersion: 1, alreadyApplied: true });

    const tie = await service.recordTieBreak({
      quizId, actorId: actor, score: 90, attemptIds: [attempts[2]!, attempts[1]!],
      note: "Reviewed tie evidence and ordered submissions", expectedReviewVersion: 1,
    });
    assert.deepEqual(tie, { reviewVersion: 2, alreadyApplied: false });
    await assert.rejects(() => service.recordTieBreak({
      quizId, actorId: actor, score: 90, attemptIds: [attempts[1]!, attempts[2]!],
      note: "Stale moderator order", expectedReviewVersion: 1,
    }), (error: unknown) => error instanceof Error && "code" in error && error.code === "TIE_BREAK_STATE_CHANGED");

    const states = await pool.query(
      "SELECT r.attempt_id,r.completion_status,r.moderator_rank,a.status AS attempt_status FROM quiz_results r JOIN quiz_attempts a ON a.id=r.attempt_id WHERE r.quiz_id=$1 ORDER BY r.attempt_id",
      [quizId],
    );
    const byAttempt = new Map(states.rows.map((row) => [row.attempt_id, row]));
    assert.equal(byAttempt.get(attempts[0])?.completion_status, "DISQUALIFIED");
    assert.equal(byAttempt.get(attempts[0])?.attempt_status, "DISQUALIFIED");
    assert.equal(Number(byAttempt.get(attempts[2])?.moderator_rank), 1);
    assert.equal(Number(byAttempt.get(attempts[1])?.moderator_rank), 2);
    const events = await pool.query("SELECT event_type FROM result_governance_events WHERE quiz_id=$1 ORDER BY event_type", [quizId]);
    assert.deepEqual(events.rows.map((row) => row.event_type), ["RESULT_DISQUALIFIED", "TIE_BREAK_RECORDED"]);
    const quiz = await pool.query("SELECT result_review_version FROM quizzes WHERE id=$1", [quizId]);
    assert.equal(Number(quiz.rows[0]?.result_review_version), 2);
  } finally {
    await pool.query("DELETE FROM result_governance_events WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM quiz_results WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM quiz_attempts WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM quizzes WHERE id=$1", [quizId]);
    await pool.end();
  }
});
