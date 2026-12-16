import type { SqlPool } from "./postgres-learning-progress.repository.js";
import type {
  ResultPublicationBatch,
  ResultPublicationOutcome,
  ResultPublicationRepository,
} from "./result-publication.repository.js";

type JobRow = Record<string, unknown> & {
  status: string;
  entry_count: number | string;
  participant_count: number | string;
  disqualified_count: number | string;
  prize_pool_minor: number | string;
  currency: string;
  tie_breaker_rule: ResultPublicationBatch["tieBreakerRule"];
  prepared_by: string | null;
  processed_count: number | string;
  last_attempt_id: string | null;
};

export class PostgresResultPublicationRepository implements ResultPublicationRepository {
  constructor(private readonly pool: SqlPool) {}

  async publishBatch(batch: ResultPublicationBatch): Promise<ResultPublicationOutcome> {
    const connection = await this.pool.connect();
    try {
      await connection.query("BEGIN");
      // Lock both the job and quiz so concurrent retries serialize against one
      // authoritative processing cursor and cannot publish competing boards.
      const jobResult = await connection.query<JobRow>(
        `SELECT status, entry_count, participant_count, disqualified_count,
          prize_pool_minor, currency, tie_breaker_rule, prepared_by,
          processed_count, last_attempt_id
         FROM result_finalization_jobs WHERE quiz_id = $1 FOR UPDATE`,
        [batch.quizId],
      );
      const job = jobResult.rows[0];
      if (!job) throw Object.assign(new Error("Result finalization job not found."), { code: "FINALIZATION_JOB_NOT_FOUND", status: 404 });
      if (job.status === "COMPLETE") {
        const snapshotMatches =
          Number(job.entry_count) === batch.expectedEntryCount &&
          Number(job.participant_count) === batch.participantCount &&
          Number(job.disqualified_count) === batch.disqualifiedCount &&
          Number(job.prize_pool_minor) === batch.prizePoolMinor &&
          job.currency.trim() === batch.currency &&
          job.tie_breaker_rule === batch.tieBreakerRule &&
          String(job.prepared_by ?? "") === batch.finalizedBy &&
          batch.processedCount + batch.entries.length === batch.expectedEntryCount &&
          Number(job.processed_count) === Number(job.entry_count);
        if (!snapshotMatches) {
          throw Object.assign(new Error("The completed finalization snapshot does not match this retry."), { code: "FINALIZATION_SNAPSHOT_CHANGED", status: 409 });
        }
        const existing = await connection.query(
          "SELECT participant_count, disqualified_count, prize_pool_minor, currency, finalized_by FROM leaderboards WHERE quiz_id = $1",
          [batch.quizId],
        );
        const board = existing.rows[0];
        if (!board) throw Object.assign(new Error("Completed job is missing its leaderboard."), { code: "FINALIZATION_LEDGER_INCONSISTENT", status: 409 });
        if (Number(board.participant_count) !== batch.participantCount ||
            Number(board.disqualified_count) !== batch.disqualifiedCount ||
            Number(board.prize_pool_minor) !== batch.prizePoolMinor ||
            String(board.currency).trim() !== batch.currency ||
            board.finalized_by !== batch.finalizedBy) {
          throw Object.assign(new Error("The completed leaderboard does not match its finalization job."), { code: "FINALIZATION_LEDGER_INCONSISTENT", status: 409 });
        }
        await connection.query("COMMIT");
        return {
          complete: true,
          alreadyComplete: true,
          processedCount: Number(job.processed_count),
          participantCount: Number(board.participant_count),
          prizePoolMinor: Number(board.prize_pool_minor),
        };
      }
      if (job.status !== "READY" && job.status !== "PROCESSING") {
        throw Object.assign(new Error("The finalization job is not ready to publish."), { code: "FINALIZATION_JOB_NOT_READY", status: 409 });
      }
      const lockedQuiz = await connection.query<{ status: string; challenge_type: string | null }>(
        "SELECT status, challenge_type FROM quizzes WHERE id = $1 FOR UPDATE",
        [batch.quizId],
      );
      const quiz = lockedQuiz.rows[0];
      if (!quiz || quiz.status !== "COMPLETED" || quiz.challenge_type === "REWARD") {
        throw Object.assign(new Error("Only a completed standard quiz can publish verified results."), { code: "COMPETITION_NOT_ELIGIBLE", status: 409 });
      }
      const expected = {
        entryCount: Number(job.entry_count),
        participantCount: Number(job.participant_count),
        disqualifiedCount: Number(job.disqualified_count),
        prizePoolMinor: Number(job.prize_pool_minor),
        currency: job.currency.trim(),
        tieBreakerRule: job.tie_breaker_rule,
        finalizedBy: String(job.prepared_by ?? ""),
        processedCount: Number(job.processed_count),
        lastAttemptId: job.last_attempt_id,
      };
      if (expected.entryCount !== batch.expectedEntryCount ||
          expected.participantCount !== batch.participantCount ||
          expected.disqualifiedCount !== batch.disqualifiedCount ||
          expected.prizePoolMinor !== batch.prizePoolMinor ||
          expected.currency !== batch.currency ||
          expected.tieBreakerRule !== batch.tieBreakerRule ||
          expected.finalizedBy !== batch.finalizedBy) {
        throw Object.assign(new Error("The supplied finalization batch does not match the persisted moderation snapshot."), { code: "FINALIZATION_SNAPSHOT_CHANGED", status: 409 });
      }
      if (batch.entries.length === 0 && !batch.complete) {
        throw Object.assign(new Error("An empty non-terminal finalization batch cannot advance the job."), { code: "EMPTY_FINALIZATION_BATCH", status: 409 });
      }
      if (batch.processedCount !== 0 && expected.lastAttemptId === null) {
        throw Object.assign(new Error("Finalization cursor is missing after progress has been recorded."), { code: "FINALIZATION_CURSOR_MISSING", status: 409 });
      }
      if (batch.entries.length > 0) {
        const orderedIds = batch.entries.map((entry) => entry.attemptId);
        const sortedIds = [...orderedIds].sort((a, b) => a.localeCompare(b));
        if (orderedIds.some((id, index) => id !== sortedIds[index])) {
          throw Object.assign(new Error("Finalization batches must be ordered by attempt ID."), { code: "FINALIZATION_BATCH_ORDER_INVALID", status: 400 });
        }
        if (batch.entries.some((entry, index) => entry.rank !== batch.processedCount + index + 1)) {
          throw Object.assign(new Error("Finalization ranks must be contiguous across committed batches."), { code: "FINALIZATION_RANK_SEQUENCE_INVALID", status: 409 });
        }
      }

      const attemptIds = batch.entries.map((entry) => entry.attemptId);
      const replayedCommittedBatch =
        batch.entries.length > 0 &&
        expected.processedCount === batch.processedCount + batch.entries.length &&
        expected.lastAttemptId === batch.entries[batch.entries.length - 1]!.attemptId;
      if (replayedCommittedBatch) {
        const committed = await connection.query<{
          attempt_id: string; user_id: string; rank: number | string; score: number | string;
          correct_count: number | string; total_questions: number | string;
          total_response_ms: number | string; completed_at_ms: number | string;
          prize_allocation_minor: number | string;
        }>(
          `SELECT attempt_id, user_id, rank, score, correct_count, total_questions,
            total_response_ms, completed_at_ms, prize_allocation_minor
           FROM leaderboard_entries WHERE quiz_id = $1 AND attempt_id = ANY($2::text[])
           ORDER BY attempt_id`,
          [batch.quizId, attemptIds],
        );
        const committedById = new Map(committed.rows.map((row) => [row.attempt_id, row]));
        const isExactReplay = committed.rows.length === batch.entries.length && batch.entries.every((entry) => {
          const row = committedById.get(entry.attemptId);
          return row !== undefined &&
            row.user_id === entry.userId &&
            Number(row.rank) === entry.rank &&
            Number(row.score) === entry.score &&
            Number(row.correct_count) === entry.correctCount &&
            Number(row.total_questions) === entry.totalQuestions &&
            Number(row.total_response_ms) === entry.totalResponseMs &&
            Number(row.completed_at_ms) === entry.completedAtMs &&
            Number(row.prize_allocation_minor) === entry.prizeAllocationMinor;
        });
        if (!isExactReplay) {
          throw Object.assign(new Error("The previously committed batch differs from this retry."), { code: "FINALIZATION_REPLAY_MISMATCH", status: 409 });
        }
        await connection.query("COMMIT");
        return {
          complete: false,
          alreadyComplete: true,
          processedCount: expected.processedCount,
          participantCount: expected.participantCount,
          prizePoolMinor: expected.prizePoolMinor,
        };
      }
      if (batch.entries.length > 0 && expected.lastAttemptId !== null &&
          batch.entries[0]!.attemptId.localeCompare(expected.lastAttemptId) <= 0) {
        throw Object.assign(new Error("The batch must continue after the persisted attempt cursor."), { code: "FINALIZATION_CURSOR_REWIND", status: 409 });
      }
      if (batch.processedCount !== expected.processedCount) {
        throw Object.assign(new Error("Finalization batch cursor does not match the persisted job cursor."), { code: "FINALIZATION_CURSOR_MISMATCH", status: 409 });
      }
      if (attemptIds.length > 0) {
        const results = await connection.query<{
          id: string; quiz_id: string; user_id: string; completion_status: string;
          finalized: boolean; finalization_job_id: string | null;
        }>(
          `SELECT attempt_id AS id, quiz_id, user_id, completion_status, finalized, finalization_job_id
           FROM quiz_results WHERE quiz_id = $1 AND attempt_id = ANY($2::text[])
           ORDER BY attempt_id FOR UPDATE`,
          [batch.quizId, attemptIds],
        );
        if (results.rows.length !== attemptIds.length) {
          throw Object.assign(new Error("One or more staged result records are missing or belong to another quiz."), { code: "FINALIZATION_RESULT_MISSING", status: 409 });
        }
        const byId = new Map(results.rows.map((row) => [row.id, row]));
        for (const entry of batch.entries) {
          const row = byId.get(entry.attemptId);
          if (!row || row.user_id !== entry.userId || row.completion_status !== "VERIFIED" ||
              (row.finalized && row.finalization_job_id !== batch.quizId)) {
            throw Object.assign(new Error("A result changed after moderation or was finalized by another job."), { code: "FINALIZATION_RESULT_CHANGED", status: 409 });
          }
        }
      }

      if (batch.entries.length > 0) {
        if (expected.lastAttemptId === null && batch.processedCount !== 0) {
          throw Object.assign(new Error("The persisted finalization cursor is inconsistent."), { code: "FINALIZATION_CURSOR_MISMATCH", status: 409 });
        }
        await connection.query(
          `UPDATE quiz_results SET finalized = true, finalization_job_id = $3,
             finalized_at = now(), updated_at = now()
           WHERE quiz_id = $1 AND attempt_id = ANY($2::text[])`,
          [batch.quizId, attemptIds, batch.quizId],
        );
        for (const entry of batch.entries) {
          await connection.query(
            `INSERT INTO leaderboard_entries
              (quiz_id, attempt_id, user_id, user_name, handle, rank, score,
               correct_count, total_questions, total_response_ms, completed_at_ms, prize_allocation_minor)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
            [batch.quizId, entry.attemptId, entry.userId, entry.userName, entry.handle, entry.rank,
              entry.score, entry.correctCount, entry.totalQuestions, entry.totalResponseMs,
              entry.completedAtMs, entry.prizeAllocationMinor],
          );
        }
      }

      const processedCount = batch.processedCount + batch.entries.length;
      if (!batch.complete) {
        if (batch.entries.length === 0) {
          throw Object.assign(new Error("An empty non-terminal finalization batch cannot advance the job."), { code: "EMPTY_FINALIZATION_BATCH", status: 409 });
        }
        const lastAttemptId = batch.entries[batch.entries.length - 1]!.attemptId;
        await connection.query(
          `UPDATE result_finalization_jobs SET status = 'PROCESSING',
             processed_count = $2, last_attempt_id = $3, updated_at = now()
           WHERE quiz_id = $1`,
          [batch.quizId, processedCount, lastAttemptId],
        );
        await connection.query("COMMIT");
        return {
          complete: false,
          alreadyComplete: false,
          processedCount,
          participantCount: batch.participantCount,
          prizePoolMinor: batch.prizePoolMinor,
        };
      }

      if (processedCount !== batch.expectedEntryCount) {
        throw Object.assign(new Error("Finalization count does not match the complete staged result set."), { code: "FINALIZATION_COUNT_MISMATCH", status: 409 });
      }
      const committed = await connection.query<{ count: number | string }>(
        "SELECT count(*)::integer AS count FROM leaderboard_entries WHERE quiz_id = $1",
        [batch.quizId],
      );
      if (Number(committed.rows[0]?.count ?? 0) !== processedCount) {
        throw Object.assign(new Error("Persisted leaderboard rows do not match the finalization cursor."), { code: "FINALIZATION_ENTRY_COUNT_MISMATCH", status: 409 });
      }
      const existingBoard = await connection.query("SELECT quiz_id FROM leaderboards WHERE quiz_id = $1", [batch.quizId]);
      if (existingBoard.rows.length > 0) {
        throw Object.assign(new Error("A leaderboard already exists before this finalization completed."), { code: "LEADERBOARD_ALREADY_EXISTS", status: 409 });
      }
      await connection.query(
        `INSERT INTO leaderboards
          (quiz_id, status, participant_count, disqualified_count, prize_pool_minor,
           currency, finalized_by, finalized_at)
         VALUES ($1,'FINALIZED',$2,$3,$4,$5,$6,now())`,
        [batch.quizId, batch.participantCount, batch.disqualifiedCount, batch.prizePoolMinor,
          batch.currency, batch.finalizedBy],
      );
      const topEntries = await connection.query<{
        attempt_id: string; user_id: string; user_name: string; rank: number | string; prize_allocation_minor: number | string;
      }>(
        "SELECT attempt_id, user_id, user_name, rank, prize_allocation_minor FROM leaderboard_entries WHERE quiz_id = $1 AND rank <= 3 AND prize_allocation_minor > 0 ORDER BY rank",
        [batch.quizId],
      );
      if (topEntries.rows.length > 0) {
        for (const entry of topEntries.rows) {
          await connection.query(
            `INSERT INTO prize_allocations
              (id, quiz_id, attempt_id, user_id, user_name, rank, amount_minor, currency, status)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'ALLOCATED')`,
            [`prize_${batch.quizId}_${entry.user_id}`, batch.quizId, entry.attempt_id,
              entry.user_id, entry.user_name, Number(entry.rank), Number(entry.prize_allocation_minor), batch.currency],
          );
        }
      }
      const statusUpdate = await connection.query(
        "UPDATE quizzes SET status = 'RESULTS_FINALIZED', updated_at = now(), updated_at_ms = (extract(epoch from now()) * 1000)::bigint WHERE id = $1 AND status = 'COMPLETED'",
        [batch.quizId],
      );
      if (statusUpdate.rowCount !== 1) {
        throw Object.assign(new Error("Competition changed before leaderboard publication completed."), { code: "COMPETITION_STATE_CHANGED", status: 409 });
      }
      await connection.query(
        "UPDATE result_finalization_jobs SET status = 'COMPLETE', processed_count = $2, completed_at = now(), updated_at = now() WHERE quiz_id = $1",
        [batch.quizId, processedCount],
      );
      await connection.query("COMMIT");
      return {
        complete: true,
        alreadyComplete: false,
        processedCount,
        participantCount: batch.participantCount,
        prizePoolMinor: batch.prizePoolMinor,
      };
    } catch (error) {
      try { await connection.query("ROLLBACK"); } catch { /* preserve original failure */ }
      throw error;
    } finally {
      connection.release();
    }
  }
}
