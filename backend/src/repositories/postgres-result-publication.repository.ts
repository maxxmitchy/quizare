import type { SqlPool } from "./postgres-learning-progress.repository.js";
import type {
  ResultPublicationBatch,
  ResultPublicationOutcome,
  ResultPublicationRepository,
} from "./result-publication.repository.js";

type JobRow = {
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

type ResultRow = {
  attempt_id: string;
  quiz_id: string;
  user_id: string;
  user_name: string;
  handle: string;
  score: number | string;
  correct_count: number | string;
  total_questions: number | string;
  total_response_ms: number | string;
  completed_at_ms: number | string;
  completion_status: string;
  finalized: boolean;
  finalization_job_id: string | null;
};

type LeaderboardEntryRow = {
  attempt_id: string;
  user_id: string;
  user_name: string;
  handle: string;
  rank: number | string;
  score: number | string;
  correct_count: number | string;
  total_questions: number | string;
  total_response_ms: number | string;
  completed_at_ms: number | string;
  prize_allocation_minor: number | string;
};

const fail = (message: string, code: string, status = 409) =>
  Object.assign(new Error(message), { code, status });

const compareIds = (left: string, right: string) => left < right ? -1 : left > right ? 1 : 0;

export class PostgresResultPublicationRepository implements ResultPublicationRepository {
  constructor(private readonly pool: SqlPool) {}

  async publishBatch(batch: ResultPublicationBatch): Promise<ResultPublicationOutcome> {
    const connection = await this.pool.connect();
    try {
      await connection.query("BEGIN");
      // The job lock serializes publishers and retries for one quiz.
      const jobResult = await connection.query<JobRow>(
        `SELECT status, entry_count, participant_count, disqualified_count,
          prize_pool_minor, currency, tie_breaker_rule, prepared_by,
          processed_count, last_attempt_id
         FROM result_finalization_jobs WHERE quiz_id = $1 FOR UPDATE`,
        [batch.quizId],
      );
      const job = jobResult.rows[0];
      if (!job) throw fail("Result finalization job not found.", "FINALIZATION_JOB_NOT_FOUND", 404);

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
      const snapshotMatches =
        expected.entryCount === batch.expectedEntryCount &&
        expected.participantCount === batch.participantCount &&
        expected.disqualifiedCount === batch.disqualifiedCount &&
        expected.prizePoolMinor === batch.prizePoolMinor &&
        expected.currency === batch.currency &&
        expected.tieBreakerRule === batch.tieBreakerRule &&
        expected.finalizedBy === batch.finalizedBy;
      if (!snapshotMatches) {
        throw fail("The supplied finalization batch does not match the persisted moderation snapshot.", "FINALIZATION_SNAPSHOT_CHANGED");
      }

      const attemptIds = batch.processedAttemptIds;
      const entryById = new Map(batch.entries.map((entry) => [entry.attemptId, entry]));
      const resultRows = attemptIds.length > 0
        ? await connection.query<ResultRow>(
          `SELECT attempt_id, quiz_id, user_id, user_name, handle, score, correct_count,
             total_questions, total_response_ms, completed_at_ms, completion_status,
             finalized, finalization_job_id
           FROM quiz_results
           WHERE quiz_id = $1 AND attempt_id = ANY($2::text[])
           ORDER BY attempt_id COLLATE "C" FOR UPDATE`,
          [batch.quizId, attemptIds],
        )
        : { rows: [] as ResultRow[] };

      if (resultRows.rows.length !== attemptIds.length) {
        throw fail("One or more staged results are missing or belong to another quiz.", "FINALIZATION_RESULT_MISSING");
      }
      const resultById = new Map(resultRows.rows.map((row) => [row.attempt_id, row]));
      for (const attemptId of attemptIds) {
        const row = resultById.get(attemptId);
        const entry = entryById.get(attemptId);
        if (!row || row.quiz_id !== batch.quizId ||
            (row.completion_status !== "VERIFIED" && row.completion_status !== "DISQUALIFIED") ||
            (row.completion_status === "VERIFIED" && !entry) ||
            (row.completion_status === "DISQUALIFIED" && entry) ||
            (entry && (
              row.user_id !== entry.userId ||
              row.user_name !== entry.userName ||
              row.handle !== entry.handle ||
              Number(row.score) !== entry.score ||
              Number(row.correct_count) !== entry.correctCount ||
              Number(row.total_questions) !== entry.totalQuestions ||
              Number(row.total_response_ms) !== entry.totalResponseMs ||
              Number(row.completed_at_ms) !== entry.completedAtMs
            ))) {
          throw fail("A staged result no longer matches its verified or disqualified publication state.", "FINALIZATION_RESULT_CHANGED");
        }
      }

      const readAndVerifyCommittedEntries = async () => {
        if (batch.entries.length === 0) return true;
        const committed = await connection.query<LeaderboardEntryRow>(
          `SELECT attempt_id, user_id, user_name, handle, rank, score, correct_count,
             total_questions, total_response_ms, completed_at_ms, prize_allocation_minor
           FROM leaderboard_entries
           WHERE quiz_id = $1 AND attempt_id = ANY($2::text[])
           ORDER BY attempt_id COLLATE "C"`,
          [batch.quizId, batch.entries.map((entry) => entry.attemptId)],
        );
        if (committed.rows.length !== batch.entries.length) return false;
        const committedById = new Map(committed.rows.map((row) => [row.attempt_id, row]));
        return batch.entries.every((entry) => {
          const row = committedById.get(entry.attemptId);
          return row !== undefined &&
            row.user_id === entry.userId &&
            row.user_name === entry.userName &&
            row.handle === entry.handle &&
            Number(row.rank) === entry.rank &&
            Number(row.score) === entry.score &&
            Number(row.correct_count) === entry.correctCount &&
            Number(row.total_questions) === entry.totalQuestions &&
            Number(row.total_response_ms) === entry.totalResponseMs &&
            Number(row.completed_at_ms) === entry.completedAtMs &&
            Number(row.prize_allocation_minor) === entry.prizeAllocationMinor;
        });
      };

      if (job.status === "COMPLETE") {
        const isTerminalRetry = batch.complete &&
          batch.processedCount + attemptIds.length === batch.expectedEntryCount &&
          expected.processedCount === expected.entryCount &&
          (attemptIds.length === 0 || expected.lastAttemptId === attemptIds[attemptIds.length - 1]);
        const resultsWereFinalized = resultRows.rows.every((row) =>
          row.finalized && row.finalization_job_id === batch.quizId);
        const entriesMatch = await readAndVerifyCommittedEntries();
        if (!isTerminalRetry || !resultsWereFinalized || !entriesMatch) {
          throw fail("The completed finalization does not match this retry.", "FINALIZATION_REPLAY_MISMATCH");
        }
        const existing = await connection.query<{
          participant_count: number | string;
          disqualified_count: number | string;
          prize_pool_minor: number | string;
          currency: string;
          finalized_by: string;
        }>(
          `SELECT participant_count, disqualified_count, prize_pool_minor, currency, finalized_by
           FROM leaderboards WHERE quiz_id = $1`,
          [batch.quizId],
        );
        const board = existing.rows[0];
        if (!board ||
            Number(board.participant_count) !== batch.participantCount ||
            Number(board.disqualified_count) !== batch.disqualifiedCount ||
            Number(board.prize_pool_minor) !== batch.prizePoolMinor ||
            board.currency.trim() !== batch.currency ||
            board.finalized_by !== batch.finalizedBy) {
          throw fail("The completed leaderboard does not match its finalization job.", "FINALIZATION_LEDGER_INCONSISTENT");
        }
        const [finalizedResults, publishedEntries] = await Promise.all([
          connection.query<{ count: number | string }>(
            "SELECT count(*)::integer AS count FROM quiz_results WHERE quiz_id = $1 AND finalized = true AND finalization_job_id = $2",
            [batch.quizId, batch.quizId],
          ),
          connection.query<{ count: number | string }>(
            "SELECT count(*)::integer AS count FROM leaderboard_entries WHERE quiz_id = $1",
            [batch.quizId],
          ),
        ]);
        if (Number(finalizedResults.rows[0]?.count ?? 0) !== batch.expectedEntryCount ||
            Number(publishedEntries.rows[0]?.count ?? 0) !== batch.participantCount) {
          throw fail("The completed result and leaderboard counts are inconsistent.", "FINALIZATION_LEDGER_INCONSISTENT");
        }
        await connection.query("COMMIT");
        return {
          complete: true,
          alreadyComplete: true,
          processedCount: expected.processedCount,
          participantCount: Number(board.participant_count),
          prizePoolMinor: Number(board.prize_pool_minor),
        };
      }

      if (job.status !== "READY" && job.status !== "PROCESSING") {
        throw fail("The finalization job is not ready to publish.", "FINALIZATION_JOB_NOT_READY");
      }

      const lockedQuiz = await connection.query<{ status: string; challenge_type: string | null }>(
        "SELECT status, challenge_type FROM quizzes WHERE id = $1 FOR UPDATE",
        [batch.quizId],
      );
      const quiz = lockedQuiz.rows[0];
      if (!quiz || quiz.status !== "COMPLETED" || quiz.challenge_type === "REWARD") {
        throw fail("Only a completed standard quiz can publish verified results.", "COMPETITION_NOT_ELIGIBLE");
      }

      if (attemptIds.length > 0) {
        if (attemptIds.some((id, index) => index > 0 && compareIds(id, attemptIds[index - 1]!) <= 0)) {
          throw fail("Staged result IDs must be strictly ordered by attempt ID.", "FINALIZATION_BATCH_ORDER_INVALID", 400);
        }
        const replayedCommittedBatch =
          expected.processedCount === batch.processedCount + attemptIds.length &&
          expected.lastAttemptId === attemptIds[attemptIds.length - 1];
        if (replayedCommittedBatch) {
          const finalizedByThisJob = resultRows.rows.every((row) =>
            row.finalized && row.finalization_job_id === batch.quizId);
          const entriesMatch = await readAndVerifyCommittedEntries();
          if (!finalizedByThisJob || !entriesMatch) {
            throw fail("The previously committed batch differs from this retry.", "FINALIZATION_REPLAY_MISMATCH");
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

        if (expected.lastAttemptId !== null &&
            compareIds(attemptIds[0]!, expected.lastAttemptId) <= 0) {
          throw fail("The batch must continue after the persisted attempt cursor.", "FINALIZATION_CURSOR_REWIND");
        }
      }

      if (batch.processedCount !== expected.processedCount) {
        throw fail("Finalization batch cursor does not match the persisted job cursor.", "FINALIZATION_CURSOR_MISMATCH");
      }
      if (resultRows.rows.some((row) => row.finalized)) {
        throw fail("A result in this batch has already been finalized outside the current retry.", "RESULT_ALREADY_FINALIZED");
      }

      if (attemptIds.length > 0) {
        await connection.query(
          `UPDATE quiz_results SET finalized = true, finalization_job_id = $3,
             finalized_at = now(), updated_at = now()
           WHERE quiz_id = $1 AND attempt_id = ANY($2::text[])`,
          [batch.quizId, attemptIds, batch.quizId],
        );
      }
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

      const processedCount = batch.processedCount + attemptIds.length;
      if (!batch.complete) {
        const lastAttemptId = attemptIds[attemptIds.length - 1];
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
        throw fail("Finalization count does not match the complete staged result set.", "FINALIZATION_COUNT_MISMATCH");
      }
      const [finalizedResults, committedEntries] = await Promise.all([
        connection.query<{ count: number | string }>(
          "SELECT count(*)::integer AS count FROM quiz_results WHERE quiz_id = $1 AND finalized = true AND finalization_job_id = $2",
          [batch.quizId, batch.quizId],
        ),
        connection.query<{ count: number | string }>(
          "SELECT count(*)::integer AS count FROM leaderboard_entries WHERE quiz_id = $1",
          [batch.quizId],
        ),
      ]);
      if (Number(finalizedResults.rows[0]?.count ?? 0) !== processedCount) {
        throw fail("Finalized result rows do not match the finalization cursor.", "FINALIZATION_RESULT_COUNT_MISMATCH");
      }
      if (Number(committedEntries.rows[0]?.count ?? 0) !== batch.participantCount) {
        throw fail("Published leaderboard rows do not match the verified participant count.", "FINALIZATION_ENTRY_COUNT_MISMATCH");
      }

      const existingBoard = await connection.query("SELECT quiz_id FROM leaderboards WHERE quiz_id = $1", [batch.quizId]);
      if (existingBoard.rows.length > 0) {
        throw fail("A leaderboard already exists before this finalization completed.", "LEADERBOARD_ALREADY_EXISTS");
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
      for (const entry of topEntries.rows) {
        await connection.query(
          `INSERT INTO prize_allocations
            (id, quiz_id, attempt_id, user_id, user_name, rank, amount_minor, currency, status)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'ALLOCATED')`,
          [`prize_${batch.quizId}_${entry.user_id}`, batch.quizId, entry.attempt_id,
            entry.user_id, entry.user_name, Number(entry.rank), Number(entry.prize_allocation_minor), batch.currency],
        );
      }

      const statusUpdate = await connection.query(
        "UPDATE quizzes SET status = 'RESULTS_FINALIZED', updated_at = now(), updated_at_ms = (extract(epoch from now()) * 1000)::bigint WHERE id = $1 AND status = 'COMPLETED'",
        [batch.quizId],
      );
      if (statusUpdate.rowCount !== 1) {
        throw fail("Competition changed before leaderboard publication completed.", "COMPETITION_STATE_CHANGED");
      }
      await connection.query(
        `UPDATE result_finalization_jobs SET status = 'COMPLETE', processed_count = $2,
           last_attempt_id = COALESCE($3, last_attempt_id), completed_at = now(), updated_at = now()
         WHERE quiz_id = $1`,
        [batch.quizId, processedCount, attemptIds[attemptIds.length - 1] ?? null],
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
