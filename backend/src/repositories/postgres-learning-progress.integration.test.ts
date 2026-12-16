import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { LearningStore, LearningStoreError } from "./learning-store.js";
import { PostgresLearningProgressRepository, type SqlPool } from "./postgres-learning-progress.repository.js";

const databaseUrl = process.env.QUIZARE_TEST_DATABASE_URL;

test("PostgreSQL learning progress adapter honours the real migration and domain contract", {
  skip: !databaseUrl,
}, async () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 4 });
  const uid = `pg-contract-${randomUUID()}`;
  try {
    const migration = await readFile(new URL("../../migrations/0002_learning_progress.sql", import.meta.url), "utf8");
    await pool.query(migration);
    const repository = new PostgresLearningProgressRepository(pool as unknown as SqlPool);
    let clock = 1_800_000_000_000;
    const store = new LearningStore(repository, () => clock++);

    await assert.rejects(
      () => store.startLesson(uid, "research-buyer-demand"),
      (error: unknown) => error instanceof LearningStoreError && error.code === "LESSON_LOCKED",
    );

    const first = await store.startLesson(uid, "find-a-real-problem");
    assert.equal(first.progress, "in_progress");
    const resumed = await store.startLesson(uid, "find-a-real-problem");
    assert.equal(resumed.startedAtMs, first.startedAtMs);

    const moved = await store.updateSlide(uid, "find-a-real-problem", 1);
    assert.equal(moved.currentSlideIndex, 1);

    const completed = await store.completeLesson(uid, "find-a-real-problem");
    assert.equal(completed.progress, "completed");
    const repeated = await store.completeLesson(uid, "find-a-real-problem");
    assert.equal(repeated.completedAtMs, completed.completedAtMs);

    const next = await store.startLesson(uid, "research-buyer-demand");
    assert.equal(next.progress, "in_progress");
    const path = await store.getPath(uid);
    assert.equal(path.find((lesson) => lesson.id === "find-a-real-problem")?.progress, "completed");
    assert.equal(path.find((lesson) => lesson.id === "research-buyer-demand")?.progress, "in_progress");
  } finally {
    await pool.query("DELETE FROM learning_progress WHERE uid = $1", [uid]);
    await pool.end();
  }
});
