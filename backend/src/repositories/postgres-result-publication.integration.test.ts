import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import type { SqlPool } from "./postgres-learning-progress.repository.js";
import { PostgresResultPublicationRepository } from "./postgres-result-publication.repository.js";
import { ResultPublicationService } from "../services/result-publication.service.js";
import type { FinalStanding } from "../domain/results.js";

const databaseUrl = process.env.QUIZARE_TEST_DATABASE_URL;

test("PostgreSQL result publication processes disqualified rows and publishes verified standings", {
  skip: !databaseUrl,
}, async () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 4 });
  const suffix = randomUUID().replace(/-/g, "");
  const quizId = `result-quiz-${suffix}`;
  const attemptIds: [string, string, string, string] = [
    `result-attempt-a-${suffix}`, `result-attempt-b-${suffix}`,
    `result-attempt-c-${suffix}`, `result-attempt-d-${suffix}`,
  ];
  const uid = `result-user-${suffix}`;
  const userIds: [string, string, string, string] = [
    `${uid}-1`, `${uid}-2`, `${uid}-3`, `${uid}-4`,
  ];
  const userIdByAttempt = new Map(attemptIds.map((attemptId, index) => [attemptId, userIds[index]!]));
  const userIdFor = (attemptId: string) => userIdByAttempt.get(attemptId)!;
  const moderator = `result-moderator-${suffix}`;
  const [first, disqualified, second, third] = attemptIds;

  const standing = (attemptId: string, rank: number): FinalStanding => ({
    attemptId, userId: userIdFor(attemptId), userName: `Participant ${rank}`, handle: "",
    score: 100 - rank, correctCount: 10 - rank, totalQuestions: 10,
    totalResponseMs: 1000 + rank, completedAtMs: 1_800_000_000_000 + rank,
    completionStatus: "VERIFIED", rank,
    prizeAllocationMinor: rank === 1 ? 600 : rank === 2 ? 250 : 150,
  });

  try {
    const schema = await pool.query(
      `SELECT
         to_regclass('public.quizzes') IS NOT NULL
         AND to_regclass('public.quiz_attempts') IS NOT NULL
         AND to_regclass('public.quiz_results') IS NOT NULL
         AND to_regclass('public.result_finalization_jobs') IS NOT NULL AS ready`,
    );
    assert.equal(
      schema.rows[0]?.ready,
      true,
      "Apply the numbered PostgreSQL migrations before running adapter integration tests.",
    );

    await pool.query(
      "INSERT INTO quizzes (id, status, challenge_type) VALUES ($1,'COMPLETED','FREE')",
      [quizId],
    );
    for (const [index, attemptId] of attemptIds.entries()) {
      const isDisqualified = attemptId === disqualified;
      const rank = index === 0 ? 1 : index === 2 ? 2 : index === 3 ? 3 : null;
      const userName = rank === null ? "Disqualified participant" : `Participant ${rank}`;
      const score = rank === null ? 0 : 100 - rank;
      const correctCount = rank === null ? 0 : 10 - rank;
      const totalResponseMs = rank === null ? 0 : 1000 + rank;
      const completedAtMs = rank === null ? 1_800_000_000_000 : 1_800_000_000_000 + rank;
      await pool.query(
        `INSERT INTO quiz_attempts
          (id, quiz_id, user_id, status, question_order, current_question_index, is_admin_preview)
         VALUES ($1,$2,$3,'VERIFIED',ARRAY['question-${index}']::text[],1,false)`,
        [attemptId, quizId, userIdFor(attemptId)],
      );
      await pool.query(
        `INSERT INTO quiz_results
          (id, quiz_id, attempt_id, user_id, user_name, handle, score, correct_count, total_questions,
           total_response_ms, completed_at_ms, completion_status)
         VALUES ($1,$2,$3,$4,$5,'',$6,$7,$8,$9,$10,$11)`,
        [attemptId, quizId, attemptId, userIdFor(attemptId), userName, score, correctCount,
          10, totalResponseMs, completedAtMs, isDisqualified ? "DISQUALIFIED" : "VERIFIED"],
      );
    }
    await pool.query(
      `INSERT INTO result_finalization_jobs
        (quiz_id, status, prepared_by, entry_count, participant_count, disqualified_count,
         prize_pool_minor, currency, tie_breaker_rule)
       VALUES ($1,'READY',$2,4,3,1,1000,'NGN','FASTEST_TOTAL_TIME')`,
      [quizId, moderator],
    );

    const service = new ResultPublicationService(new PostgresResultPublicationRepository(pool as unknown as SqlPool));
    const outOfOrderFirstBatch = () => service.publishBatch({
      quizId, finalizedBy: moderator, processedAttemptIds: [disqualified, first],
      entries: [standing(first, 1)],
      complete: false, expectedEntryCount: 4, processedCount: 0, participantCount: 3,
      disqualifiedCount: 1, prizePoolMinor: 1000, currency: "NGN", tieBreakerRule: "FASTEST_TOTAL_TIME",
    });
    await assert.rejects(outOfOrderFirstBatch, (error: unknown) =>
      error instanceof Error && "code" in error && error.code === "FINALIZATION_BATCH_ORDER_INVALID");

    const firstBatch = await service.publishBatch({
      quizId, finalizedBy: moderator, processedAttemptIds: [first, disqualified],
      entries: [standing(first, 1)],
      complete: false, expectedEntryCount: 4, processedCount: 0, participantCount: 3,
      disqualifiedCount: 1, prizePoolMinor: 1000, currency: "NGN", tieBreakerRule: "FASTEST_TOTAL_TIME",
    });
    assert.equal(firstBatch.complete, false);
    assert.equal(firstBatch.processedCount, 2);

    const replayedFirstBatch = await service.publishBatch({
      quizId, finalizedBy: moderator, processedAttemptIds: [first, disqualified],
      entries: [standing(first, 1)],
      complete: false, expectedEntryCount: 4, processedCount: 0, participantCount: 3,
      disqualifiedCount: 1, prizePoolMinor: 1000, currency: "NGN", tieBreakerRule: "FASTEST_TOTAL_TIME",
    });
    assert.equal(replayedFirstBatch.alreadyComplete, true);
    assert.equal(replayedFirstBatch.processedCount, 2);

    const cursorRewind = () => service.publishBatch({
      quizId, finalizedBy: moderator, processedAttemptIds: [first], entries: [standing(first, 1)],
      complete: false, expectedEntryCount: 4, processedCount: 2, participantCount: 3,
      disqualifiedCount: 1, prizePoolMinor: 1000, currency: "NGN", tieBreakerRule: "FASTEST_TOTAL_TIME",
    });
    await assert.rejects(cursorRewind, (error: unknown) =>
      error instanceof Error && "code" in error && error.code === "FINALIZATION_CURSOR_REWIND");

    const finalBatch = await service.publishBatch({
      quizId, finalizedBy: moderator, processedAttemptIds: [second, third],
      entries: [standing(second, 2), standing(third, 3)],
      complete: true, expectedEntryCount: 4, processedCount: 2, participantCount: 3,
      disqualifiedCount: 1, prizePoolMinor: 1000, currency: "NGN", tieBreakerRule: "FASTEST_TOTAL_TIME",
    });
    assert.equal(finalBatch.complete, true);
    assert.equal(finalBatch.processedCount, 4);

    const duplicate = await service.publishBatch({
      quizId, finalizedBy: moderator, processedAttemptIds: [], entries: [],
      complete: true, expectedEntryCount: 4, processedCount: 4, participantCount: 3,
      disqualifiedCount: 1, prizePoolMinor: 1000, currency: "NGN", tieBreakerRule: "FASTEST_TOTAL_TIME",
    });
    assert.equal(duplicate.alreadyComplete, true);
    assert.equal(duplicate.processedCount, 4);

    const quiz = await pool.query("SELECT status FROM quizzes WHERE id = $1", [quizId]);
    assert.equal(quiz.rows[0]?.status, "RESULTS_FINALIZED");
    const board = await pool.query("SELECT participant_count, disqualified_count, prize_pool_minor FROM leaderboards WHERE quiz_id = $1", [quizId]);
    assert.equal(board.rows.length, 1);
    assert.equal(Number(board.rows[0]?.participant_count), 3);
    assert.equal(Number(board.rows[0]?.disqualified_count), 1);
    assert.equal(Number(board.rows[0]?.prize_pool_minor), 1000);

    const rows = await pool.query("SELECT rank, prize_allocation_minor FROM leaderboard_entries WHERE quiz_id = $1 ORDER BY rank", [quizId]);
    assert.deepEqual(rows.rows.map((row) => Number(row.rank)), [1,2,3]);
    assert.deepEqual(rows.rows.map((row) => Number(row.prize_allocation_minor)), [600,250,150]);
    const allocations = await pool.query("SELECT amount_minor, rank FROM prize_allocations WHERE quiz_id = $1 ORDER BY rank", [quizId]);
    assert.equal(allocations.rows.length, 3);
    assert.equal(allocations.rows.reduce((sum, row) => sum + Number(row.amount_minor), 0), 1000);

    const finalized = await pool.query(
      "SELECT count(*)::integer AS count FROM quiz_results WHERE quiz_id = $1 AND finalized = true AND finalization_job_id = $2",
      [quizId, quizId],
    );
    assert.equal(finalized.rows[0]?.count, 4);
    const finalizedDisqualified = await pool.query(
      "SELECT finalized FROM quiz_results WHERE quiz_id = $1 AND attempt_id = $2",
      [quizId, disqualified],
    );
    assert.equal(finalizedDisqualified.rows[0]?.finalized, true);

    await assert.rejects(() => service.publishBatch({
      quizId, finalizedBy: moderator, processedAttemptIds: [], entries: [],
      complete: true, expectedEntryCount: 4, processedCount: 4, participantCount: 3,
      disqualifiedCount: 1, prizePoolMinor: 999, currency: "NGN", tieBreakerRule: "FASTEST_TOTAL_TIME",
    }), (error: unknown) => error instanceof Error && "code" in error && error.code === "FINALIZATION_SNAPSHOT_CHANGED");
    await assert.rejects(() => service.publishBatch({
      quizId, finalizedBy: "another-moderator", processedAttemptIds: [], entries: [],
      complete: true, expectedEntryCount: 4, processedCount: 4, participantCount: 3,
      disqualifiedCount: 1, prizePoolMinor: 1000, currency: "NGN", tieBreakerRule: "FASTEST_TOTAL_TIME",
    }), (error: unknown) => error instanceof Error && "code" in error && error.code === "FINALIZATION_SNAPSHOT_CHANGED");
  } finally {
    await pool.query("DELETE FROM prize_allocations WHERE quiz_id = $1", [quizId]);
    await pool.query("DELETE FROM leaderboard_entries WHERE quiz_id = $1", [quizId]);
    await pool.query("DELETE FROM leaderboards WHERE quiz_id = $1", [quizId]);
    await pool.query("DELETE FROM result_finalization_jobs WHERE quiz_id = $1", [quizId]);
    await pool.query("DELETE FROM quiz_results WHERE quiz_id = $1", [quizId]);
    await pool.query("DELETE FROM quiz_attempts WHERE quiz_id = $1", [quizId]);
    await pool.query("DELETE FROM quizzes WHERE id = $1", [quizId]);
    await pool.end();
  }
});
