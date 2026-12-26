import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";

const databaseUrl = process.env.QUIZARE_TEST_DATABASE_URL;

test("PostgreSQL competition winner schema accepts its default qualification reason and rejects misspellings", {
  skip: !databaseUrl,
}, async () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 2 });
  const client = await pool.connect();
  const suffix = randomUUID().replace(/-/g, "");
  const quizId = `winner-schema-quiz-${suffix}`;
  const attemptId = `winner-schema-attempt-${suffix}`;
  const nowMs = 1_800_000_000_000;
  try {
    await client.query("BEGIN");
    await client.query(
      "INSERT INTO quizzes (id,status,challenge_type,scoring_config) VALUES ($1,'COMPLETED','FREE','{}'::jsonb)",
      [quizId],
    );
    await client.query(
      `INSERT INTO quiz_attempts
       (id,quiz_id,user_id,status,question_order,current_question_index,completed_at_ms,focus_loss_count,started_at_ms,quiz_duration_seconds,quiz_ends_at_ms)
       VALUES ($1,$2,'winner-schema-user','SUBMITTED',ARRAY['q1']::text[],1,$3,0,$4,60,$5)`,
      [attemptId, quizId, nowMs + 100, nowMs, nowMs + 60_000],
    );
    await client.query(
      `INSERT INTO quiz_competition_winners
       (quiz_id,attempt_id,user_id,user_name,handle,score,correct_count,total_questions,total_response_ms,accepted_at_ms,confirmed_at_ms,idempotency_key)
       VALUES ($1,$2,'winner-schema-user','Schema Test','schema-test',100,1,1,1000,$3,$4,$5)`,
      [quizId, attemptId, nowMs, nowMs + 100, `winner-schema-key-${suffix}`],
    );
    const saved = await client.query(
      "SELECT qualification_reason FROM quiz_competition_winners WHERE quiz_id=$1",
      [quizId],
    );
    assert.equal(saved.rows[0]?.qualification_reason, "FIRST_PERFECT_COMPLETION");

    await assert.rejects(
      client.query(
        `INSERT INTO quiz_competition_winners
         (quiz_id,attempt_id,user_id,user_name,handle,score,correct_count,total_questions,total_response_ms,accepted_at_ms,confirmed_at_ms,qualification_reason,idempotency_key)
         VALUES ($1,$2,'winner-schema-user','Schema Test','schema-test',100,1,1,1000,$3,$4,'FIRST_PERFECT_COMPETLETION',$5)`,
        [quizId, attemptId, nowMs, nowMs + 100, `winner-schema-invalid-${suffix}`],
      ),
      (error) => Boolean(error && typeof error === "object" && "code" in error && error.code === "23514"),
    );
  } finally {
    await client.query("ROLLBACK").catch(() => undefined);
    client.release();
    await pool.end();
  }
});
