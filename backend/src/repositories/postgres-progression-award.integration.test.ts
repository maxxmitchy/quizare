import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { ProgressionAwardService } from "../services/progression-award.service.js";
import { PostgresProgressionAwardRepository } from "./postgres-progression-award.repository.js";
import type { SqlPool } from "./postgres-learning-progress.repository.js";
import type { ProgressionAwardRuleset } from "./progression-award.repository.js";

const databaseUrl = process.env.QUIZARE_TEST_DATABASE_URL;

test("PostgreSQL progression adapter enforces idempotency, caps and milestone atomicity", {
  skip: !databaseUrl,
}, async () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 4 });
  const uid = `pg-progression-${randomUUID()}`;
  try {
    const migration = await readFile(new URL("../../migrations/0003_progression.sql", import.meta.url), "utf8");
    await pool.query(migration);
    const service = new ProgressionAwardService(new PostgresProgressionAwardRepository(pool as unknown as SqlPool));
    const ruleset: ProgressionAwardRuleset = {
      version: "contract-v1",
      pointsByEvent: { QUIZ_COMPLETED: 10, QUIZ_WON: 20 },
      caps: { perQuizPoints: 25, dailyPoints: 15 },
      levels: [
        { level: 1, title: "Starter", pointsRequired: 0 },
        { level: 2, title: "Builder", pointsRequired: 15 },
      ],
      milestones: [
        { id: "completed-one", title: "First completion", description: "Complete a first quiz.", event: "QUIZZES_COMPLETED", threshold: 1 },
        { id: "won-one", title: "First win", description: "Win a first quiz.", event: "QUIZZES_WON", threshold: 1 },
      ],
    };
    const processingDayUtc = "2026-12-16";

    assert.equal(await service.processEntry({ uid, quizId: "quiz-one", rank: 1, processingDayUtc, ruleset }), true);
    assert.equal(await service.processEntry({ uid, quizId: "quiz-one", rank: 1, processingDayUtc, ruleset }), false);
    assert.equal(await service.processEntry({ uid, quizId: "quiz-two", rank: 2, processingDayUtc, ruleset }), true);

    const account = await pool.query(
      "SELECT total_points, quizzes_completed, quizzes_won, level FROM progression_accounts WHERE uid = $1",
      [uid],
    );
    assert.equal(Number(account.rows[0]?.total_points), 15);
    assert.equal(Number(account.rows[0]?.quizzes_completed), 2);
    assert.equal(Number(account.rows[0]?.quizzes_won), 1);

    const daily = await pool.query(
      "SELECT points_awarded FROM progression_daily_totals WHERE uid = $1 AND day_utc = $2::date",
      [uid, processingDayUtc],
    );
    assert.equal(Number(daily.rows[0]?.points_awarded), 15);

    const ledger = await pool.query("SELECT id, points_delta FROM progression_ledger WHERE uid = $1", [uid]);
    assert.equal(ledger.rows.length, 2);
    assert.equal(ledger.rows.reduce((sum, row) => sum + Number(row.points_delta), 0), 15);

    const milestones = await pool.query("SELECT id FROM progression_milestones WHERE uid = $1", [uid]);
    assert.equal(milestones.rows.length, 2);
    const processed = await pool.query("SELECT id FROM progression_processed_events WHERE uid = $1", [uid]);
    assert.equal(processed.rows.length, 2);
  } finally {
    await pool.query("DELETE FROM progression_milestones WHERE uid = $1", [uid]);
    await pool.query("DELETE FROM progression_processed_events WHERE uid = $1", [uid]);
    await pool.query("DELETE FROM progression_ledger WHERE uid = $1", [uid]);
    await pool.query("DELETE FROM progression_daily_totals WHERE uid = $1", [uid]);
    await pool.query("DELETE FROM progression_accounts WHERE uid = $1", [uid]);
    await pool.end();
  }
});
