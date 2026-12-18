import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import type { SqlPool } from "./postgres-learning-progress.repository.js";
import { PostgresAttemptStartRepository } from "./postgres-attempt-start.repository.js";

const databaseUrl = process.env.QUIZARE_TEST_DATABASE_URL;

test("PostgreSQL attempt start persists the fixed server timing snapshot exactly once", { skip: !databaseUrl }, async () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 4 });
  const suffix = randomUUID().replace(/-/g, "");
  const quizId = `attempt-start-quiz-${suffix}`;
  const attemptId = `attempt-start-${suffix}`;
  const input = {
    attemptId, quizId, userId: `member-${suffix}`, isAdminPreview: false,
    questionOrder: ["q1","q2"], startedAtMs: 1_800_000_000_000,
    quizDurationSeconds: 90, quizEndsAtMs: 1_800_000_090_000, actorName: "Test Member",
  };
  try {
    await pool.query(await readFile(new URL("../../migrations/0004_quiz_attempts.sql", import.meta.url), "utf8"));
    await pool.query(await readFile(new URL("../../migrations/0010_reward_funding_checkout.sql", import.meta.url), "utf8"));
    const leaseConstraint = await pool.query(
      "SELECT 1 FROM pg_constraint WHERE conname='reward_funding_reconciliation_claim_pair_check' AND conrelid='reward_funding_attempts'::regclass",
    );
    if (leaseConstraint.rows.length === 0) {
      await pool.query(await readFile(new URL("../../migrations/0011_reward_funding_reconciliation_leases.sql", import.meta.url), "utf8"));
    }
    await pool.query(await readFile(new URL("../../migrations/0012_attempt_lifecycle_timing.sql", import.meta.url), "utf8"));
    await pool.query(await readFile(new URL("../../migrations/0013_attempt_and_reward_settlement_ledgers.sql", import.meta.url), "utf8"));
    await pool.query("INSERT INTO quizzes (id,status,challenge_type,reward_challenge) VALUES ($1,'LIVE','FREE','{}'::jsonb)", [quizId]);
    const repository = new PostgresAttemptStartRepository(pool as unknown as SqlPool);
    assert.equal(await repository.createIfAbsent(input), true);
    assert.equal(await repository.createIfAbsent(input), false);
    const stored = await pool.query(
      "SELECT status,question_order,started_at_ms,quiz_duration_seconds,quiz_ends_at_ms FROM quiz_attempts WHERE id=$1",
      [attemptId],
    );
    assert.equal(stored.rows.length, 1);
    assert.equal(stored.rows[0]?.status, "IN_PROGRESS");
    assert.deepEqual(stored.rows[0]?.question_order, ["q1","q2"]);
    assert.equal(Number(stored.rows[0]?.started_at_ms), input.startedAtMs);
    assert.equal(Number(stored.rows[0]?.quiz_duration_seconds), input.quizDurationSeconds);
    assert.equal(Number(stored.rows[0]?.quiz_ends_at_ms), input.quizEndsAtMs);
    const events = await pool.query("SELECT COUNT(*)::int AS count FROM attempt_start_events WHERE attempt_id=$1", [attemptId]);
    assert.equal(Number(events.rows[0]?.count), 1);
    await assert.rejects(() => repository.createIfAbsent({ ...input, quizDurationSeconds: 91 }));
    await assert.rejects(() => pool.query("DELETE FROM attempt_start_events WHERE attempt_id=$1", [attemptId]));
  } finally {
    // Immutable attempt-start evidence is retained in the ephemeral CI database.
    await pool.query("DELETE FROM quiz_attempts WHERE id=$1", [attemptId]);
    await pool.query("DELETE FROM quizzes WHERE id=$1", [quizId]);
    await pool.end();
  }
});
