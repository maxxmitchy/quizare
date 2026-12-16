import { attemptCollectionName } from "../domain/admin-preview.js";
import type { SqlPool } from "./postgres-learning-progress.repository.js";
import { attemptAnswerDocumentId } from "./attempt-answer.repository.js";
import type {
  AttemptAnswerAttempt,
  AttemptAnswerQuestion,
  AttemptAnswerRepository,
  AttemptAnswerTransaction,
  AttemptAnswerQuiz,
  AttemptAnswerRecord,
  AttemptAnswerPatch,
  AttemptQuizPatch,
} from "./attempt-answer.repository.js";

type AttemptRow = Record<string, unknown> & {
  id: string; quiz_id: string; user_id: string; status: string; question_order: string[];
  current_question_index: number | string; question_started_at_ms: number | string | null;
  quiz_ends_at_ms: number | string | null; is_admin_preview: boolean;
};
type QuizRow = Record<string, unknown> & {
  id: string; status: string; challenge_type: string | null; question_timer_seconds: number | string | null;
  reward_challenge: unknown;
};

function jsonObject(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    try { const parsed = JSON.parse(value); return parsed && typeof parsed === "object" ? parsed as Record<string, unknown> : {}; }
    catch { return {}; }
  }
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export class PostgresAttemptAnswerRepository implements AttemptAnswerRepository {
  constructor(private readonly pool: SqlPool) {}

  async runInTransaction<T>(work: (transaction: AttemptAnswerTransaction) => Promise<T>): Promise<T> {
    const connection = await this.pool.connect();
    try {
      await connection.query("BEGIN");
      const transaction: AttemptAnswerTransaction = {
        getAttempt: async (attemptId): Promise<AttemptAnswerAttempt | null> => {
          const table = attemptCollectionName(attemptId);
          const result = await connection.query<AttemptRow>(
            `SELECT id, quiz_id, user_id, status, question_order, current_question_index,
              question_started_at_ms, quiz_ends_at_ms, is_admin_preview FROM ${table} WHERE id = $1 FOR UPDATE`,
            [attemptId],
          );
          const row = result.rows[0];
          if (!row) return null;
          return {
            id: row.id,
            quizId: row.quiz_id,
            userId: row.user_id,
            status: row.status,
            questionOrder: Array.isArray(row.question_order) ? row.question_order : [],
            currentQuestionIndex: Number(row.current_question_index),
            questionStartedAtMs: row.question_started_at_ms === null ? null : Number(row.question_started_at_ms),
            quizEndsAtMs: row.quiz_ends_at_ms === null ? null : Number(row.quiz_ends_at_ms),
            isAdminPreview: table === "quiz_preview_attempts",
          };
        },
        getAnswer: async (attemptId, questionId, isAdminPreview) => {
          const table = isAdminPreview ? "quiz_preview_answers" : "quiz_answers";
          const result = await connection.query(
            `SELECT selected_option_index, response_ms FROM ${table} WHERE id = $1 FOR UPDATE`,
            [attemptAnswerDocumentId(attemptId, questionId)],
          );
          const row = result.rows[0];
          return row ? {
            selectedOptionIndex: Number(row.selected_option_index),
            responseMs: Number(row.response_ms),
          } : null;
        },
        getQuiz: async (quizId): Promise<AttemptAnswerQuiz | null> => {
          const result = await connection.query<QuizRow>(
            "SELECT id, status, challenge_type, question_timer_seconds, reward_challenge FROM quizzes WHERE id = $1 FOR UPDATE",
            [quizId],
          );
          const row = result.rows[0];
          if (!row) return null;
          const reward = jsonObject(row.reward_challenge);
          return {
            id: row.id,
            status: row.status,
            challengeType: row.challenge_type ?? undefined,
            questionTimerSeconds: row.question_timer_seconds === null ? undefined : Number(row.question_timer_seconds),
            rewardChallenge: reward as AttemptAnswerQuiz["rewardChallenge"],
          };
        },
        getQuestion: async (quizId, questionId): Promise<AttemptAnswerQuestion | null> => {
          const result = await connection.query(
            "SELECT id, options, timer_seconds FROM quiz_questions WHERE quiz_id = $1 AND id = $2 FOR SHARE",
            [quizId, questionId],
          );
          const row = result.rows[0];
          if (!row) return null;
          const options = Array.isArray(row.options) ? row.options : jsonObject(row.options).items;
          return {
            id: String(row.id),
            options: Array.isArray(options) ? options : [],
            timerSeconds: row.timer_seconds === null ? undefined : Number(row.timer_seconds),
          };
        },
        createAnswer: async (record: AttemptAnswerRecord, isAdminPreview) => {
          const table = isAdminPreview ? "quiz_preview_answers" : "quiz_answers";
          await connection.query(
            `INSERT INTO ${table}
              (id, attempt_id, quiz_id, user_id, question_id, selected_option_index, response_ms, timed_out, submitted_at_ms)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
            [record.id, record.attemptId, record.quizId, record.userId, record.questionId,
              record.selectedOptionIndex, record.responseMs, record.timedOut, record.submittedAtMs],
          );
        },
        updateAttempt: async (attemptId, patch: AttemptAnswerPatch, isAdminPreview) => {
          const table = attemptCollectionName(attemptId);
          const assignments: string[] = ["updated_at = now()"];
          const values: unknown[] = [attemptId];
          const add = (column: string, value: unknown) => {
            values.push(value);
            assignments.push(`${column} = $${values.length}`);
          };
          if (patch.status !== undefined) add("status", patch.status);
          if (patch.expiredAtMs !== undefined) add("expired_at_ms", patch.expiredAtMs);
          if (patch.currentQuestionIndex !== undefined) add("current_question_index", patch.currentQuestionIndex);
          if (patch.questionStartedAtMs !== undefined) add("question_started_at_ms", patch.questionStartedAtMs);
          if (patch.completedAtMs !== undefined) add("completed_at_ms", patch.completedAtMs);
          if (patch.rewardAcceptedOrdinal !== undefined) add("reward_accepted_ordinal", patch.rewardAcceptedOrdinal);
          if (patch.rewardAcceptedAtMs !== undefined) add("reward_accepted_at_ms", patch.rewardAcceptedAtMs);
          await connection.query(`UPDATE ${table} SET ${assignments.join(", ")} WHERE id = $1`, values);
        },
        updateQuiz: async (quizId, patch: AttemptQuizPatch) => {
          const assignments: string[] = ["updated_at = now()"];
          const values: unknown[] = [quizId];
          const add = (column: string, value: unknown) => {
            values.push(value);
            assignments.push(`${column} = $${values.length}`);
          };
          if (patch.status !== undefined) {
            add("status", patch.status);
            if (patch.completedAtMs !== undefined) {
              add("completed_at_ms", patch.completedAtMs);
              assignments.push(`updated_at_ms = ${values.length}`);
            }
          }
          if (patch.acceptedSubmissionCount !== undefined) {
            values.push(patch.acceptedSubmissionCount);
            assignments.push(`reward_challenge = jsonb_set(COALESCE(reward_challenge, '{}'::jsonb), '{acceptedSubmissionCount}', to_jsonb($${values.length}::integer), true)`);
          }
          await connection.query(`UPDATE quizzes SET ${assignments.join(", ")} WHERE id = $1`, values);
        },
      };
      const result = await work(transaction);
      await connection.query("COMMIT");
      return result;
    } catch (error) {
      try { await connection.query("ROLLBACK"); } catch { /* preserve original failure */ }
      throw error;
    } finally {
      connection.release();
    }
  }
}
