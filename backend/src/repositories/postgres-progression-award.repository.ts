import type { SqlConnection, SqlPool } from "./postgres-learning-progress.repository.js";
import type {
  ProgressionAwardAccount,
  ProgressionAwardRepository,
  ProgressionAwardTransaction,
} from "./progression-award.repository.js";

type AccountRow = Record<string, unknown> & {
  uid: string; total_points: number | string; quizzes_completed: number | string; quizzes_won: number | string;
};
type DailyRow = Record<string, unknown> & { points_awarded: number | string };

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export class PostgresProgressionAwardRepository implements ProgressionAwardRepository {
  constructor(private readonly pool: SqlPool) {}

  async runInTransaction<T>(work: (transaction: ProgressionAwardTransaction) => Promise<T>): Promise<T> {
    const connection = await this.pool.connect();
    try {
      await connection.query("BEGIN");
      const transaction: ProgressionAwardTransaction = {
        getAccount: async (uid) => {
          await connection.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [uid]);
          const result = await connection.query<AccountRow>(
            "SELECT uid, total_points, quizzes_completed, quizzes_won FROM progression_accounts WHERE uid = $1 FOR UPDATE",
            [uid],
          );
          const row = result.rows[0];
          return row ? {
            uid: row.uid,
            totalPoints: Number(row.total_points),
            quizzesCompleted: Number(row.quizzes_completed),
            quizzesWon: Number(row.quizzes_won),
          } : null;
        },
        getDailyTotal: async (uid, dayUtc) => {
          const result = await connection.query<DailyRow>(
            "SELECT points_awarded FROM progression_daily_totals WHERE uid = $1 AND day_utc = $2::date FOR UPDATE",
            [uid, dayUtc],
          );
          return result.rows[0] ? { pointsAwarded: Number(result.rows[0].points_awarded) } : null;
        },
        hasProcessedEvent: async (eventId) => {
          const result = await connection.query(
            "SELECT 1 FROM progression_processed_events WHERE id = $1",
            [eventId],
          );
          return result.rows.length > 0;
        },
        hasLedgerEntries: async (entryIds) => {
          if (entryIds.length === 0) return [];
          const result = await connection.query<Record<string, unknown> & { id: string }>(
            "SELECT id FROM progression_ledger WHERE id = ANY($1::text[])",
            [[...entryIds]],
          );
          const found = new Set(result.rows.map((row) => row.id));
          return entryIds.map((id) => found.has(id));
        },
        hasMilestones: async (uid, milestoneIds) => {
          if (milestoneIds.length === 0) return [];
          const ids = milestoneIds.map((id) => `${uid}_${id}`);
          const result = await connection.query<Record<string, unknown> & { id: string }>(
            "SELECT id FROM progression_milestones WHERE id = ANY($1::text[])",
            [ids],
          );
          const found = new Set(result.rows.map((row) => row.id));
          return ids.map((id) => found.has(id));
        },
        createLedgerEntry: async (entryId, record) => {
          await connection.query(
            `INSERT INTO progression_ledger
              (id, uid, points_delta, event, source_id, idempotency_key, rule_version, reason, actor_id, reversal_of)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
            [entryId, record.uid, record.pointsDelta, record.event, record.sourceId,
              record.idempotencyKey, record.ruleVersion, record.reason ?? null, record.actorId ?? null,
              record.reversalOf ?? null],
          );
        },
        saveAccount: async (account) => {
          await connection.query(
            `INSERT INTO progression_accounts
              (uid, total_points, quizzes_completed, quizzes_won, level, updated_at)
             VALUES ($1,$2,$3,$4,$5::jsonb,now())
             ON CONFLICT (uid) DO UPDATE SET total_points = EXCLUDED.total_points,
               quizzes_completed = EXCLUDED.quizzes_completed, quizzes_won = EXCLUDED.quizzes_won,
               level = EXCLUDED.level, updated_at = now()`,
            [account.uid, account.totalPoints, account.quizzesCompleted, account.quizzesWon,
              JSON.stringify(account.level)],
          );
        },
        saveDailyTotal: async (uid, dayUtc, pointsAwarded) => {
          const id = `${uid}_${dayUtc}`;
          await connection.query(
            `INSERT INTO progression_daily_totals (id, uid, day_utc, points_awarded, updated_at)
             VALUES ($1,$2,$3::date,$4,now())
             ON CONFLICT (uid, day_utc) DO UPDATE SET points_awarded = EXCLUDED.points_awarded, updated_at = now()`,
            [id, uid, dayUtc, pointsAwarded],
          );
        },
        createProcessedEvent: async (eventId, record) => {
          await connection.query(
            `INSERT INTO progression_processed_events (id, uid, quiz_id, ruleset_version, processing_day_utc, processed_at)
             VALUES ($1,$2,$3,$4,$5::date,now())`,
            [eventId, record.uid, record.quizId, record.rulesetVersion, record.processingDayUtc],
          );
        },
        createMilestone: async (uid, milestoneId, record) => {
          await connection.query(
            `INSERT INTO progression_milestones
              (id, uid, milestone_id, title, description, threshold, event, earned_from_quiz_id, earned_at, status, ruleset_version)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,now(),'EARNED',$9)`,
            [`${uid}_${milestoneId}`, uid, milestoneId, record.title, record.description,
              record.threshold, record.event, record.earnedFromQuizId, record.rulesetVersion],
          );
        },
      };
      const result = await work(transaction);
      await connection.query("COMMIT");
      return result;
    } catch (error) {
      try { await connection.query("ROLLBACK"); } catch { /* preserve the original error */ }
      throw error;
    } finally {
      connection.release();
    }
  }
}
