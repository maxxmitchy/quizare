import type { LearningProgressRecord } from "../domain/learning.js";
import type { LearningProgressRepository, LearningProgressTransaction } from "./learning-progress.repository.js";

export interface SqlResult<Row extends Record<string, unknown> = Record<string, unknown>> {
  rows: Row[];
  rowCount: number | null;
}

export interface SqlConnection {
  query<Row extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    values?: unknown[],
  ): Promise<SqlResult<Row>>;
  release(): void;
}

export interface SqlPool {
  connect(): Promise<SqlConnection>;
  query<Row extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    values?: unknown[],
  ): Promise<SqlResult<Row>>;
}

type LearningProgressRow = Record<string, unknown> & {
  id: string;
  uid: string;
  lesson_id: string;
  path_version: number;
  status: "in_progress" | "completed";
  started_at_ms: number | string;
  completed_at_ms: number | string | null;
  current_slide_index: number;
  updated_at_ms: number | string;
};

function toRecord(row: LearningProgressRow): LearningProgressRecord {
  return {
    id: row.id,
    uid: row.uid,
    lessonId: row.lesson_id,
    pathVersion: Number(row.path_version),
    status: row.status,
    startedAtMs: Number(row.started_at_ms),
    completedAtMs: row.completed_at_ms === null ? null : Number(row.completed_at_ms),
    currentSlideIndex: Number(row.current_slide_index),
    updatedAtMs: Number(row.updated_at_ms),
  };
}

const SELECT_COLUMNS = `id, uid, lesson_id, path_version, status, started_at_ms,
  completed_at_ms, current_slide_index, updated_at_ms`;

export class PostgresLearningProgressRepository implements LearningProgressRepository {
  constructor(private readonly pool: SqlPool) {}

  async listByUid(uid: string): Promise<unknown[]> {
    const result = await this.pool.query<LearningProgressRow>(
      `SELECT ${SELECT_COLUMNS} FROM learning_progress WHERE uid = $1 ORDER BY lesson_id ASC LIMIT 100`,
      [uid],
    );
    return result.rows.map(toRecord);
  }

  async runInTransaction<T>(work: (transaction: LearningProgressTransaction) => Promise<T>): Promise<T> {
    const connection = await this.pool.connect();
    try {
      await connection.query("BEGIN");
      const transaction: LearningProgressTransaction = {
        get: async (uid, lessonId) => {
          // Serialize this learner's progression so two concurrent requests
          // cannot both pass a prerequisite check against stale state.
          await connection.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [uid]);
          const result = await connection.query<LearningProgressRow>(
            `SELECT ${SELECT_COLUMNS} FROM learning_progress WHERE uid = $1 AND lesson_id = $2 FOR UPDATE`,
            [uid, lessonId],
          );
          return result.rows[0] ? toRecord(result.rows[0]) : null;
        },
        create: async (record) => {
          await connection.query(
            `INSERT INTO learning_progress
              (id, uid, lesson_id, path_version, status, started_at_ms, completed_at_ms, current_slide_index, updated_at_ms)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
            [record.id, record.uid, record.lessonId, record.pathVersion, record.status,
              record.startedAtMs, record.completedAtMs, record.currentSlideIndex ?? 0, record.updatedAtMs],
          );
        },
        update: async (record) => {
          const result = await connection.query(
            `UPDATE learning_progress SET
              path_version = $3, status = $4, started_at_ms = $5, completed_at_ms = $6,
              current_slide_index = $7, updated_at_ms = $8
             WHERE uid = $1 AND lesson_id = $2`,
            [record.uid, record.lessonId, record.pathVersion, record.status, record.startedAtMs,
              record.completedAtMs, record.currentSlideIndex ?? 0, record.updatedAtMs],
          );
          if (result.rowCount !== 1) throw new Error("Learning progress update lost its target row.");
        },
      };
      const result = await work(transaction);
      await connection.query("COMMIT");
      return result;
    } catch (error) {
      try { await connection.query("ROLLBACK"); } catch { /* preserve the original failure */ }
      throw error;
    } finally {
      connection.release();
    }
  }
}
