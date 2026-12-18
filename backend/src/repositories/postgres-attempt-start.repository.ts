import type { SqlPool } from "./postgres-learning-progress.repository.js";
import type { AttemptStartInput, AttemptStartRepository } from "./attempt-start.repository.js";

const reject = (message: string, code: string, status = 409) =>
  Object.assign(new Error(message), { code, status });

export class PostgresAttemptStartRepository implements AttemptStartRepository {
  constructor(private readonly pool: SqlPool) {}

  async createIfAbsent(input: AttemptStartInput): Promise<boolean> {
    if (!input.attemptId || !input.quizId || !input.userId
      || !Number.isSafeInteger(input.startedAtMs) || input.startedAtMs < 1
      || !Number.isSafeInteger(input.quizDurationSeconds) || input.quizDurationSeconds < 1
      || !Number.isSafeInteger(input.quizEndsAtMs)
      || input.quizEndsAtMs <= input.startedAtMs
      || input.questionOrder.length < 1 || new Set(input.questionOrder).size !== input.questionOrder.length) {
      throw reject("The attempt start snapshot is invalid.", "INVALID_ATTEMPT_START", 400);
    }
    const table = input.isAdminPreview ? "quiz_preview_attempts" : "quiz_attempts";
    const connection = await this.pool.connect();
    try {
      await connection.query("BEGIN");
      const quizResult = await connection.query<{
        status: string; challenge_type: string | null; reward_challenge: unknown;
      }>("SELECT status,challenge_type,reward_challenge FROM quizzes WHERE id=$1 FOR UPDATE", [input.quizId]);
      const quiz = quizResult.rows[0];
      if (!quiz || (!input.isAdminPreview && quiz.status !== "LIVE")) {
        throw reject("This competition has closed and is no longer accepting new attempts.", "COMPETITION_NOT_LIVE");
      }
      if (!input.isAdminPreview && quiz.challenge_type === "REWARD") {
        const reward = typeof quiz.reward_challenge === "string"
          ? JSON.parse(quiz.reward_challenge) as Record<string, unknown>
          : quiz.reward_challenge as Record<string, unknown>;
        if (reward?.status !== "LIVE" || reward?.fundingStatus !== "VERIFIED"
          || !Number.isSafeInteger(reward?.endsAtMs) || input.startedAtMs >= Number(reward.endsAtMs)) {
          throw reject("This Reward Challenge is not accepting new attempts.", "REWARD_CHALLENGE_CLOSED");
        }
      }
      const inserted = await connection.query(
        `INSERT INTO ${table}
          (id,quiz_id,user_id,status,question_order,current_question_index,
           question_started_at_ms,quiz_ends_at_ms,is_admin_preview,started_at_ms,
           quiz_duration_seconds,actor_name,focus_loss_count,updated_at)
         VALUES ($1,$2,$3,'IN_PROGRESS',$4::text[],0,NULL,$5,$6,$7,$8,$9,0,now())
         ON CONFLICT (id) DO NOTHING RETURNING id`,
        [input.attemptId, input.quizId, input.userId, input.questionOrder, input.quizEndsAtMs,
          input.isAdminPreview, input.startedAtMs, input.quizDurationSeconds, input.actorName.slice(0,120)],
      );
      if (inserted.rows.length === 0) {
        const existing = await connection.query<{
          quiz_id: string; user_id: string; is_admin_preview: boolean;
          question_order: string[]; started_at_ms: number | string;
          quiz_duration_seconds: number | string; quiz_ends_at_ms: number | string;
          actor_name: string;
        }>(
          `SELECT quiz_id,user_id,is_admin_preview,question_order,started_at_ms,
                  quiz_duration_seconds,quiz_ends_at_ms,actor_name
           FROM ${table} WHERE id=$1 FOR UPDATE`, [input.attemptId],
        );
        const prior = existing.rows[0];
        if (!prior || prior.quiz_id !== input.quizId || prior.user_id !== input.userId
          || prior.is_admin_preview !== input.isAdminPreview
          || JSON.stringify(prior.question_order) !== JSON.stringify(input.questionOrder)
          || Number(prior.started_at_ms) !== input.startedAtMs
          || Number(prior.quiz_duration_seconds) !== input.quizDurationSeconds
          || Number(prior.quiz_ends_at_ms) !== input.quizEndsAtMs
          || prior.actor_name !== input.actorName.slice(0, 120)) {
          throw reject("The attempt identifier is already owned by another session.", "ATTEMPT_ID_CONFLICT");
        }
        await connection.query("COMMIT");
        return false;
      }
      await connection.query(
        `INSERT INTO attempt_start_events
          (id,attempt_id,quiz_id,user_id,is_admin_preview,started_at_ms,quiz_duration_seconds,quiz_ends_at_ms)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [`start_${input.attemptId}`, input.attemptId, input.quizId, input.userId,
          input.isAdminPreview, input.startedAtMs, input.quizDurationSeconds, input.quizEndsAtMs],
      );
      await connection.query("COMMIT");
      return true;
    } catch (error) {
      try { await connection.query("ROLLBACK"); } catch { /* preserve original */ }
      throw error;
    } finally { connection.release(); }
  }
}
