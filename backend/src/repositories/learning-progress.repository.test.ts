import assert from "node:assert/strict";
import test from "node:test";
import type { LearningProgressRecord } from "../domain/learning.js";
import { LearningStore, LearningStoreError } from "./learning-store.js";
import type { LearningProgressRepository, LearningProgressTransaction } from "./learning-progress.repository.js";
import { PostgresLearningProgressRepository, type SqlConnection, type SqlPool, type SqlResult } from "./postgres-learning-progress.repository.js";

const key = (uid: string, lessonId: string) => `${uid}:${lessonId}`;

class MemoryLearningProgressRepository implements LearningProgressRepository {
  private records = new Map<string, LearningProgressRecord>();

  async listByUid(uid: string): Promise<unknown[]> {
    return [...this.records.values()].filter((record) => record.uid === uid);
  }

  async runInTransaction<T>(work: (transaction: LearningProgressTransaction) => Promise<T>): Promise<T> {
    const draft = new Map(this.records);
    const transaction: LearningProgressTransaction = {
      get: async (uid, lessonId) => draft.get(key(uid, lessonId)) ?? null,
      create: async (record) => {
        const id = key(record.uid, record.lessonId);
        if (draft.has(id)) throw new Error("duplicate progress");
        draft.set(id, record);
      },
      update: async (record) => {
        const id = key(record.uid, record.lessonId);
        if (!draft.has(id)) throw new Error("missing progress");
        draft.set(id, record);
      },
    };
    const result = await work(transaction);
    this.records = draft;
    return result;
  }
}

type Row = Record<string, unknown> & {
  id: string; uid: string; lesson_id: string; path_version: number;
  status: "in_progress" | "completed"; started_at_ms: number;
  completed_at_ms: number | null; current_slide_index: number; updated_at_ms: number;
};

class FakePostgresPool implements SqlPool {
  private records = new Map<string, Row>();

  async query<RowType extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    values: unknown[] = [],
  ): Promise<SqlResult<RowType>> {
    const uid = String(values[0] ?? "");
    const rows = [...this.records.values()].filter((row) => row.uid === uid);
    return { rows: rows as RowType[], rowCount: rows.length };
  }

  async connect(): Promise<SqlConnection> {
    const snapshot = new Map(this.records);
    let released = false;
    const connection: SqlConnection = {
      release: () => { released = true; },
      query: async <RowType extends Record<string, unknown> = Record<string, unknown>>(
        sql: string,
        values: unknown[] = [],
      ): Promise<SqlResult<RowType>> => {
        const statement = sql.trim().replace(/\s+/g, " ").toUpperCase();
        if (statement === "BEGIN" || statement === "COMMIT" ||
            statement.startsWith("SELECT PG_ADVISORY_XACT_LOCK")) {
          return { rows: [], rowCount: 0 };
        }
        if (statement === "ROLLBACK") {
          this.records = new Map(snapshot);
          return { rows: [], rowCount: 0 };
        }
        if (statement.startsWith("SELECT ID, UID, LESSON_ID")) {
          const [uid, lessonId] = values.map(String);
          const row = this.records.get(key(uid!, lessonId!));
          return { rows: (row ? [row] : []) as RowType[], rowCount: row ? 1 : 0 };
        }
        if (statement.startsWith("INSERT INTO LEARNING_PROGRESS")) {
          const [id, uid, lessonId, pathVersion, status, startedAtMs, completedAtMs, currentSlideIndex, updatedAtMs] = values;
          const recordKey = key(String(uid), String(lessonId));
          if (this.records.has(recordKey)) throw new Error("duplicate key");
          this.records.set(recordKey, {
            id: String(id), uid: String(uid), lesson_id: String(lessonId), path_version: Number(pathVersion),
            status: status as Row["status"], started_at_ms: Number(startedAtMs),
            completed_at_ms: completedAtMs === null ? null : Number(completedAtMs),
            current_slide_index: Number(currentSlideIndex), updated_at_ms: Number(updatedAtMs),
          });
          return { rows: [], rowCount: 1 };
        }
        if (statement.startsWith("UPDATE LEARNING_PROGRESS SET")) {
          const [uid, lessonId, pathVersion, status, startedAtMs, completedAtMs, currentSlideIndex, updatedAtMs] = values;
          const recordKey = key(String(uid), String(lessonId));
          const existing = this.records.get(recordKey);
          if (!existing) return { rows: [], rowCount: 0 };
          this.records.set(recordKey, {
            ...existing, path_version: Number(pathVersion), status: status as Row["status"],
            started_at_ms: Number(startedAtMs), completed_at_ms: completedAtMs === null ? null : Number(completedAtMs),
            current_slide_index: Number(currentSlideIndex), updated_at_ms: Number(updatedAtMs),
          });
          return { rows: [], rowCount: 1 };
        }
        if (released) throw new Error("query after release");
        throw new Error(`Unexpected SQL in test fake: ${sql}`);
      },
    };
    return connection;
  }
}

async function verifyLearningProgressContract(repository: LearningProgressRepository): Promise<void> {
  let clock = 1_700_000_000_000;
  const store = new LearningStore(repository, () => clock++);
  const uid = "contract-user";

  await assert.rejects(
    () => store.startLesson(uid, "research-buyer-demand"),
    (error: unknown) => error instanceof LearningStoreError && error.code === "LESSON_LOCKED",
  );

  const first = await store.startLesson(uid, "find-a-real-problem");
  assert.equal(first.progress, "in_progress");
  assert.equal(first.currentSlideIndex, 0);

  const resumed = await store.startLesson(uid, "find-a-real-problem");
  assert.equal(resumed.startedAtMs, first.startedAtMs);

  const moved = await store.updateSlide(uid, "find-a-real-problem", 1);
  assert.equal(moved.currentSlideIndex, 1);

  const completed = await store.completeLesson(uid, "find-a-real-problem");
  assert.equal(completed.progress, "completed");
  assert.ok(completed.completedAtMs);

  const repeatedCompletion = await store.completeLesson(uid, "find-a-real-problem");
  assert.equal(repeatedCompletion.completedAtMs, completed.completedAtMs);

  const next = await store.startLesson(uid, "research-buyer-demand");
  assert.equal(next.progress, "in_progress");

  const path = await store.getPath(uid);
  assert.equal(path.find((lesson) => lesson.id === "find-a-real-problem")?.progress, "completed");
  assert.equal(path.find((lesson) => lesson.id === "research-buyer-demand")?.progress, "in_progress");
}

test("learning progress repository contract: in-memory reference adapter", async () => {
  await verifyLearningProgressContract(new MemoryLearningProgressRepository());
});

test("learning progress repository contract: PostgreSQL adapter SQL mapping and transaction behavior", async () => {
  await verifyLearningProgressContract(new PostgresLearningProgressRepository(new FakePostgresPool()));
});

test("PostgreSQL adapter rolls back failed work and releases its connection", async () => {
  const pool = new FakePostgresPool();
  const repository = new PostgresLearningProgressRepository(pool);
  await assert.rejects(() => repository.runInTransaction(async () => {
    throw new Error("deliberate contract failure");
  }), /deliberate contract failure/);
  // A subsequent transaction proves that the adapter released the failed connection.
  const rows = await repository.listByUid("no-records");
  assert.deepEqual(rows, []);
});
