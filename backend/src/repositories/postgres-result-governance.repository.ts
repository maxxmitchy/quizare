import { createHash } from "node:crypto";
import type { SqlPool } from "./postgres-learning-progress.repository.js";
import type {
  ResultGovernanceRepository, ResultGovernanceOutcome, ResultReviewCommand, TieBreakCommand,
} from "./result-governance.repository.js";

const fail = (message: string, code: string, status = 409) =>
  Object.assign(new Error(message), { code, status });

const eventId = (parts: string[]) =>
  `governance_${createHash("sha256").update(parts.join(":")).digest("hex").slice(0, 48)}`;

export class PostgresResultGovernanceRepository implements ResultGovernanceRepository {
  constructor(private readonly pool: SqlPool) {}

  async reviewResult(command: ResultReviewCommand): Promise<ResultGovernanceOutcome> {
    const connection = await this.pool.connect();
    try {
      await connection.query("BEGIN");
      const quizResult = await connection.query<{
        status: string; challenge_type: string | null; result_review_version: number | string;
      }>(
        "SELECT status, challenge_type, result_review_version FROM quizzes WHERE id = $1 FOR UPDATE",
        [command.quizId],
      );
      const quiz = quizResult.rows[0];
      if (!quiz) throw fail("Competition not found.", "QUIZ_NOT_FOUND", 404);
      if (quiz.status !== "COMPLETED" || quiz.challenge_type === "REWARD") {
        throw fail("Only a completed standard competition accepts this review operation.", "RESULT_REVIEW_UNAVAILABLE");
      }
      const version = Number(quiz.result_review_version);
      if (version !== command.expectedReviewVersion) {
        throw fail("Participant reviews changed. Refresh the review queue before deciding.", "RESULT_REVIEW_STATE_CHANGED");
      }
      const job = await connection.query<{ status: string }>(
        "SELECT status FROM result_finalization_jobs WHERE quiz_id = $1 FOR UPDATE", [command.quizId],
      );
      if (["PREPARING", "READY", "PROCESSING", "COMPLETE"].includes(job.rows[0]?.status ?? "")) {
        throw fail("Result review is locked while finalization is prepared or processed.", "FINALIZATION_IN_PROGRESS");
      }
      const result = await connection.query<{
        user_id: string; completion_status: string; finalized: boolean; moderator_decision: string | null;
        moderator_decision_note: string | null; reviewed_by: string | null;
      }>(
        "SELECT user_id, completion_status, finalized, moderator_decision, moderator_decision_note, reviewed_by FROM quiz_results WHERE quiz_id = $1 AND attempt_id = $2 FOR UPDATE",
        [command.quizId, command.attemptId],
      );
      const row = result.rows[0];
      if (!row) throw fail("Participant result not found.", "RESULT_NOT_FOUND", 404);
      if (row.finalized) throw fail("Finalized results cannot be changed.", "RESULTS_LOCKED");
      if (row.completion_status === "VERIFIED" || row.completion_status === "DISQUALIFIED") {
        if (row.moderator_decision === command.decision
          && row.moderator_decision_note === command.note
          && row.reviewed_by === command.actorId) {
          await connection.query("COMMIT");
          return { reviewVersion: version, alreadyApplied: true };
        }
        throw fail("This result already has a moderator decision; use the appeal workflow rather than overwriting it.", "RESULT_ALREADY_REVIEWED");
      }
      if (row.completion_status !== "PENDING_VERIFICATION") {
        throw fail("This result is not awaiting moderator verification.", "RESULT_NOT_REVIEWABLE");
      }
      const nextStatus = command.decision === "CLEARED" ? "VERIFIED" : "DISQUALIFIED";
      await connection.query(
        `UPDATE quiz_results SET completion_status = $3, moderator_decision = $4,
          moderator_decision_note = $5, reviewed_by = $6, reviewed_at = now(), updated_at = now()
         WHERE quiz_id = $1 AND attempt_id = $2`,
        [command.quizId, command.attemptId, nextStatus, command.decision, command.note, command.actorId],
      );
      await connection.query(
        "UPDATE quiz_attempts SET status = $3, updated_at = now() WHERE quiz_id = $1 AND id = $2",
        [command.quizId, command.attemptId, nextStatus],
      );
      const nextVersion = version + 1;
      await connection.query(
        "UPDATE quizzes SET result_review_version = $2, updated_at = now() WHERE id = $1",
        [command.quizId, nextVersion],
      );
      await connection.query(
        `INSERT INTO result_governance_events (id, quiz_id, attempt_id, actor_id, event_type, note, payload)
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)`,
        [eventId([command.quizId, command.attemptId, String(nextVersion)]), command.quizId, command.attemptId,
          command.actorId, command.decision === "CLEARED" ? "RESULT_CLEARED" : "RESULT_DISQUALIFIED",
          command.note, JSON.stringify({ previousStatus: row.completion_status, nextStatus, reviewVersion: nextVersion })],
      );
      await connection.query("COMMIT");
      return { reviewVersion: nextVersion, alreadyApplied: false };
    } catch (error) {
      try { await connection.query("ROLLBACK"); } catch { /* preserve original failure */ }
      throw error;
    } finally { connection.release(); }
  }

  async recordTieBreak(command: TieBreakCommand): Promise<ResultGovernanceOutcome> {
    const connection = await this.pool.connect();
    try {
      await connection.query("BEGIN");
      const quizResult = await connection.query<{
        status: string; challenge_type: string | null; result_review_version: number | string; tie_breaker_rule: string;
      }>(
        "SELECT status, challenge_type, result_review_version, tie_breaker_rule FROM quizzes WHERE id = $1 FOR UPDATE",
        [command.quizId],
      );
      const quiz = quizResult.rows[0];
      if (!quiz) throw fail("Competition not found.", "QUIZ_NOT_FOUND", 404);
      if (quiz.status !== "COMPLETED" || quiz.challenge_type === "REWARD" || quiz.tie_breaker_rule !== "MODERATOR_REVIEW") {
        throw fail("Tie-breaks are available only for completed standard competitions configured for moderator review.", "TIE_BREAK_UNAVAILABLE");
      }
      const version = Number(quiz.result_review_version);
      if (version !== command.expectedReviewVersion) {
        throw fail("Participant reviews changed. Refresh the review queue before resolving this tie.", "TIE_BREAK_STATE_CHANGED");
      }
      const job = await connection.query<{ status: string }>(
        "SELECT status FROM result_finalization_jobs WHERE quiz_id = $1 FOR UPDATE", [command.quizId],
      );
      if (["PREPARING", "READY", "PROCESSING", "COMPLETE"].includes(job.rows[0]?.status ?? "")) {
        throw fail("Tie-break decisions are locked during result finalization.", "FINALIZATION_IN_PROGRESS");
      }
      const tieRows = await connection.query<{ attempt_id: string }>(
        `SELECT attempt_id FROM quiz_results
         WHERE quiz_id = $1 AND score = $2 AND completion_status = 'VERIFIED' AND finalized = false
         ORDER BY attempt_id COLLATE "C" FOR UPDATE`,
        [command.quizId, command.score],
      );
      const actual = tieRows.rows.map((row) => row.attempt_id).sort();
      const supplied = [...command.attemptIds].sort();
      if (actual.length < 2 || actual.length !== supplied.length ||
          actual.some((id, index) => id !== supplied[index])) {
        throw fail("The supplied participants must include every verified participant tied at this score.", "TIE_GROUP_MISMATCH");
      }
      const nextVersion = version + 1;
      for (const [index, attemptId] of command.attemptIds.entries()) {
        await connection.query(
          `UPDATE quiz_results SET moderator_rank = $3, tie_break_note = $4,
            tie_broken_by = $5, tie_broken_at = now(), updated_at = now()
           WHERE quiz_id = $1 AND attempt_id = $2`,
          [command.quizId, attemptId, index + 1, command.note, command.actorId],
        );
      }
      await connection.query(
        "UPDATE quizzes SET result_review_version = $2, updated_at = now() WHERE id = $1",
        [command.quizId, nextVersion],
      );
      await connection.query(
        `INSERT INTO result_governance_events (id, quiz_id, actor_id, event_type, note, payload)
         VALUES ($1,$2,$3,'TIE_BREAK_RECORDED',$4,$5::jsonb)`,
        [eventId([command.quizId, "tie", String(command.score), String(nextVersion)]), command.quizId,
          command.actorId, command.note, JSON.stringify({ score: command.score, attemptIds: command.attemptIds, reviewVersion: nextVersion })],
      );
      await connection.query("COMMIT");
      return { reviewVersion: nextVersion, alreadyApplied: false };
    } catch (error) {
      try { await connection.query("ROLLBACK"); } catch { /* preserve original failure */ }
      throw error;
    } finally { connection.release(); }
  }
}
