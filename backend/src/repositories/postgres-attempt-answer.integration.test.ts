import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { AttemptAnswerService, AttemptAnswerError } from "../services/attempt-answer.service.js";
import { PostgresAttemptAnswerRepository } from "./postgres-attempt-answer.repository.js";
import { attemptAnswerDocumentId } from "./attempt-answer.repository.js";
import type { SqlPool } from "./postgres-learning-progress.repository.js";

const databaseUrl = process.env.QUIZARE_TEST_DATABASE_URL;

test("PostgreSQL attempt-answer adapter preserves atomic submission and idempotent retries", {
  skip: !databaseUrl,
}, async () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 4 });
  const suffix = randomUUID().replace(/-/g, "");
  const quizId = `answer-quiz-${suffix}`;
  const attemptId = `answer-attempt-${suffix}`;
  const uid = `answer-user-${suffix}`;
  const questionId = "question-one";
  const rollbackAttemptId = `answer-rollback-${suffix}`;
  const rewardQuizId = `answer-reward-quiz-${suffix}`;
  const rewardAttemptId = `answer-reward-attempt-${suffix}`;

  try {
    const baseMigration = await readFile(new URL("../../migrations/0004_quiz_attempts.sql", import.meta.url), "utf8");
    const timingMigration = await readFile(new URL("../../migrations/0012_attempt_lifecycle_timing.sql", import.meta.url), "utf8");
    await pool.query(baseMigration);
    await pool.query(timingMigration);
    await pool.query(
      "INSERT INTO quizzes (id, status, challenge_type, question_timer_seconds, reward_challenge) VALUES ($1,'LIVE','FREE',5,'{}'::jsonb)",
      [quizId],
    );
    await pool.query(
      "INSERT INTO quiz_questions (quiz_id, id, options, timer_seconds) VALUES ($1,$2,$3::jsonb,5)",
      [quizId, questionId, JSON.stringify(["A", "B"])],
    );
    await pool.query(
      `INSERT INTO quiz_attempts
        (id, quiz_id, user_id, status, question_order, current_question_index, question_started_at_ms, quiz_ends_at_ms, is_admin_preview, started_at_ms, quiz_duration_seconds)
       VALUES ($1,$2,$3,'IN_PROGRESS',ARRAY[$4]::text[],0,1000,10000,false,900,9)`,
      [attemptId, quizId, uid, questionId],
    );
    await pool.query(
      `INSERT INTO quiz_attempts
        (id, quiz_id, user_id, status, question_order, current_question_index, question_started_at_ms, quiz_ends_at_ms, is_admin_preview, started_at_ms, quiz_duration_seconds)
       VALUES ($1,$2,$3,'IN_PROGRESS',ARRAY[$4]::text[],0,1000,10000,false,900,9)`,
      [rollbackAttemptId, quizId, uid, questionId],
    );

    await pool.query(
      "INSERT INTO quizzes (id, status, challenge_type, question_timer_seconds, reward_challenge) VALUES ($1,'LIVE','REWARD',5,$2::jsonb)",
      [rewardQuizId, JSON.stringify({ status: "LIVE", fundingStatus: "VERIFIED", endsAtMs: 10_000, acceptedSubmissionCount: 0 })],
    );
    await pool.query(
      "INSERT INTO quiz_questions (quiz_id, id, options, timer_seconds) VALUES ($1,$2,$3::jsonb,5)",
      [rewardQuizId, questionId, JSON.stringify(["A", "B"])],
    );
    await pool.query(
      `INSERT INTO quiz_attempts
        (id, quiz_id, user_id, status, question_order, current_question_index, question_started_at_ms, quiz_ends_at_ms, is_admin_preview, started_at_ms, quiz_duration_seconds)
       VALUES ($1,$2,$3,'IN_PROGRESS',ARRAY[$4]::text[],0,1000,10000,false,900,9)`,
      [rewardAttemptId, rewardQuizId, uid, questionId],
    );

    const repository = new PostgresAttemptAnswerRepository(pool as unknown as SqlPool);
    const service = new AttemptAnswerService(repository, () => 1_200);
    const result = await service.submit({
      attemptId, uid, selectedOptionIndex: 1, expectedQuestionId: questionId, expectedQuestionIndex: 0,
    });
    assert.equal(result.accepted, true);
    assert.equal(result.complete, true);
    assert.equal(result.nextQuestionIndex, 1);
    assert.equal(result.responseMs, 200);

    const duplicate = await service.submit({
      attemptId, uid, selectedOptionIndex: 1, expectedQuestionId: questionId, expectedQuestionIndex: 0,
    });
    assert.equal(duplicate.duplicate, true);
    assert.equal(duplicate.complete, true);

    await assert.rejects(
      () => service.submit({
        attemptId, uid, selectedOptionIndex: 0, expectedQuestionId: questionId, expectedQuestionIndex: 0,
      }),
      (error: unknown) => error instanceof AttemptAnswerError && error.code === "ANSWER_ALREADY_RECORDED",
    );

    const answerId = attemptAnswerDocumentId(attemptId, questionId);
    const answer = await pool.query("SELECT selected_option_index, response_ms FROM quiz_answers WHERE id = $1", [answerId]);
    assert.equal(answer.rows.length, 1);
    assert.equal(Number(answer.rows[0]?.selected_option_index), 1);

    const attempt = await pool.query("SELECT status, current_question_index FROM quiz_attempts WHERE id = $1", [attemptId]);
    assert.equal(attempt.rows[0]?.status, "SUBMITTED");
    assert.equal(Number(attempt.rows[0]?.current_question_index), 1);
    const timing = await pool.query(
      "SELECT started_at_ms, quiz_duration_seconds FROM quiz_attempts WHERE id = $1",
      [attemptId],
    );
    assert.equal(Number(timing.rows[0]?.started_at_ms), 900);
    assert.equal(Number(timing.rows[0]?.quiz_duration_seconds), 9);

    const lateService = new AttemptAnswerService(repository, () => 7_000);
    await assert.rejects(
      () => lateService.submit({
        attemptId: rollbackAttemptId, uid, selectedOptionIndex: 0, expectedQuestionId: questionId, expectedQuestionIndex: 0,
      }),
      (error: unknown) => error instanceof AttemptAnswerError && error.code === "ANSWER_TOO_LATE",
    );
    const rolledBackAnswer = await pool.query(
      "SELECT id FROM quiz_answers WHERE attempt_id = $1",
      [rollbackAttemptId],
    );
    assert.equal(rolledBackAnswer.rows.length, 0);
    const untouchedAttempt = await pool.query(
      "SELECT status, current_question_index FROM quiz_attempts WHERE id = $1",
      [rollbackAttemptId],
    );
    assert.equal(untouchedAttempt.rows[0]?.status, "IN_PROGRESS");
    assert.equal(Number(untouchedAttempt.rows[0]?.current_question_index), 0);

    const rewardResult = await service.submit({
      attemptId: rewardAttemptId, uid, selectedOptionIndex: 1, expectedQuestionId: questionId, expectedQuestionIndex: 0,
    });
    assert.equal(rewardResult.rewardAcceptedOrdinal, 1);
    await service.submit({
      attemptId: rewardAttemptId, uid, selectedOptionIndex: 1, expectedQuestionId: questionId, expectedQuestionIndex: 0,
    });
    const rewardQuiz = await pool.query(
      "SELECT reward_challenge->>'acceptedSubmissionCount' AS accepted_count FROM quizzes WHERE id = $1",
      [rewardQuizId],
    );
    assert.equal(Number(rewardQuiz.rows[0]?.accepted_count), 1);
    const rewardAttempt = await pool.query(
      "SELECT reward_accepted_ordinal FROM quiz_attempts WHERE id = $1",
      [rewardAttemptId],
    );
    assert.equal(Number(rewardAttempt.rows[0]?.reward_accepted_ordinal), 1);
  } finally {
    await pool.query("DELETE FROM quiz_answers WHERE quiz_id = $1 OR quiz_id = $2", [quizId, rewardQuizId]);
    await pool.query("DELETE FROM quiz_preview_answers WHERE quiz_id = $1", [quizId]);
    await pool.query("DELETE FROM quiz_attempts WHERE quiz_id = $1 OR quiz_id = $2", [quizId, rewardQuizId]);
    await pool.query("DELETE FROM quiz_questions WHERE quiz_id = $1 OR quiz_id = $2", [quizId, rewardQuizId]);
    await pool.query("DELETE FROM quizzes WHERE id = $1 OR id = $2", [quizId, rewardQuizId]);
    await pool.end();
  }
});
