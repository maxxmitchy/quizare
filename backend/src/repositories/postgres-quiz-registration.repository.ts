import { createHash } from "node:crypto";
import { computeEnforcedRegistrationDeadline } from "../domain/quiz-lifecycle.js";
import type { SqlPool } from "./postgres-learning-progress.repository.js";
import type {
  ListRegistrationsQuery,
  QuizRegistrationRecord,
  QuizRegistrationRepository,
  RegisterForQuizCommand,
} from "./quiz-registration.repository.js";

const fail = (message: string, code: string, status = 409) =>
  Object.assign(new Error(message), { code, status });

type QuizRow = Record<string, unknown> & {
  id: string; status: string; creator_id: string | null; visibility: string | null;
  start_time_ms: number | string | null; registration_deadline_ms: number | string | null;
  entry_fee_minor: number | string | null; registered_count: number | string | null;
  title: string | null;
};
type RegistrationRow = Record<string, unknown> & {
  id: string; quiz_id: string; user_id: string; payment_status: string;
  transaction_id: string | null; registered_at_ms: number | string;
};
type ProfileRow = Record<string, unknown> & { suspended: boolean; display_name: string | null };

const SELECT_REGISTRATION = `id, quiz_id, user_id, payment_status, transaction_id, registered_at_ms`;

function toRecord(row: RegistrationRow): QuizRegistrationRecord {
  return {
    id: row.id, quizId: row.quiz_id, userId: row.user_id,
    paymentStatus: row.payment_status, transactionId: row.transaction_id,
    registeredAtMs: Number(row.registered_at_ms),
  };
}

const registrationId = (quizId: string, userId: string) => `reg_${quizId}_${userId}`;
const auditId = (quizId: string, userId: string) =>
  `audit_registration_${createHash("sha256").update(`${quizId}\0${userId}`).digest("hex").slice(0, 40)}`;

export class PostgresQuizRegistrationRepository implements QuizRegistrationRepository {
  constructor(private readonly pool: SqlPool) {}

  async register(command: RegisterForQuizCommand) {
    const connection = await this.pool.connect();
    try {
      await connection.query("BEGIN");
      // Lock order is quiz -> profile -> invitation -> registration. Every
      // registration request for this quiz serializes on the same quiz row,
      // preventing capacity/count races and duplicate concurrent membership.
      const quizResult = await connection.query<QuizRow>(
        `SELECT id, status, creator_id, visibility, start_time_ms,
           registration_deadline_ms, entry_fee_minor, registered_count,
           title
         FROM quizzes WHERE id=$1 FOR UPDATE`, [command.quizId],
      );
      const quiz = quizResult.rows[0];
      if (!quiz) throw fail("Competition not found.", "QUIZ_NOT_FOUND", 404);

      const existingResult = await connection.query<RegistrationRow>(
        `SELECT ${SELECT_REGISTRATION} FROM quiz_registrations
         WHERE quiz_id=$1 AND user_id=$2 FOR UPDATE`, [command.quizId, command.userId],
      );
      if (existingResult.rows[0]) {
        await connection.query("COMMIT");
        return {
          registration: { ...toRecord(existingResult.rows[0]), userName: command.userName },
          alreadyRegistered: true,
          registeredCount: Number(quiz.registered_count ?? 0),
        };
      }

      const profileResult = await connection.query<ProfileRow>(
        "SELECT suspended, display_name FROM users WHERE firebase_uid=$1 FOR SHARE", [command.userId],
      );
      const profile = profileResult.rows[0];
      if (!profile) throw fail("Complete your member profile before registering.", "PROFILE_REQUIRED", 422);
      if (profile.suspended) throw fail("This account is currently restricted from competitions.", "ACCOUNT_SUSPENDED", 403);
      if (quiz.creator_id === command.userId) throw fail("Hosts cannot register for their own competition.", "HOST_CANNOT_REGISTER", 403);
      if (quiz.visibility !== "PUBLIC" && quiz.visibility !== "PRIVATE") {
        throw fail("This competition has an invalid visibility setting.", "INVALID_QUIZ_VISIBILITY", 422);
      }

      if (quiz.visibility === "PRIVATE") {
        const invitation = await connection.query<{ invite_code: string }>(
          "SELECT invite_code FROM quiz_invitations WHERE quiz_id=$1 FOR SHARE", [command.quizId],
        );
        const supplied = (command.inviteCode ?? "").trim().toUpperCase();
        if (!supplied || !invitation.rows[0] || invitation.rows[0].invite_code !== supplied) {
          throw fail("A valid private invitation code is required.", "INVITATION_INVALID", 403);
        }
      }

      const nowMs = command.nowMs ?? Date.now();
      const startTimeMs = Number(quiz.start_time_ms ?? 0);
      const deadlineMs = computeEnforcedRegistrationDeadline(startTimeMs, Number(quiz.registration_deadline_ms ?? undefined));
      if (quiz.status !== "REGISTRATION_OPEN" || deadlineMs <= nowMs || startTimeMs <= nowMs) {
        throw fail("Registration is closed for this competition.", "REGISTRATION_CLOSED");
      }
      const entryFeeMinor = Number(quiz.entry_fee_minor ?? Number.NaN);
      if (entryFeeMinor > 0) throw fail("Paid registration is not available yet. No payment has been taken.", "PAID_REGISTRATION_UNAVAILABLE");
      if (entryFeeMinor !== 0) throw fail("This competition has an invalid entry fee.", "INVALID_ENTRY_FEE", 422);

      const id = registrationId(command.quizId, command.userId);
      await connection.query(
        `INSERT INTO quiz_registrations
          (id, quiz_id, user_id, payment_status, transaction_id, registered_at_ms, source_payload)
         VALUES ($1,$2,$3,'FREE_CONFIRMED',NULL,$4,'{}'::jsonb)`,
        [id, command.quizId, command.userId, nowMs],
      );
      await connection.query(
        "UPDATE quizzes SET registered_count=COALESCE(registered_count,0)+1, updated_at_ms=$2, updated_at=now() WHERE id=$1",
        [command.quizId, nowMs],
      );
      await connection.query(
        `INSERT INTO audit_logs (id, actor_id, actor_name, action, target_id, summary, created_at)
         VALUES ($1,$2,$3,'REGISTRATION_CONFIRMED',$4,$5,now())`,
        [auditId(command.quizId, command.userId), command.userId,
          (profile.display_name || command.userName).slice(0,120), command.quizId,
          `${(profile.display_name || command.userName).slice(0,120)} registered for "${String(quiz.title ?? "").slice(0,100)}".`],
      );
      await connection.query("COMMIT");
      return {
        registration: {
          id, quizId: command.quizId, userId: command.userId, userName: profile.display_name || command.userName,
          paymentStatus: "FREE_CONFIRMED", transactionId: null, registeredAtMs: nowMs,
        },
        alreadyRegistered: false,
        registeredCount: Number(quiz.registered_count ?? 0) + 1,
      };
    } catch (error) {
      try { await connection.query("ROLLBACK"); } catch { /* preserve original failure */ }
      throw error;
    } finally {
      connection.release();
    }
  }

  async listMine(query: ListRegistrationsQuery) {
    if (query.cursor) {
      const cursor = await this.pool.query<{ id: string; user_id: string }>(
        "SELECT id,user_id FROM quiz_registrations WHERE id=$1", [query.cursor],
      );
      if (!cursor.rows[0] || cursor.rows[0].user_id !== query.userId) {
        throw fail("The registration cursor is no longer available.", "INVALID_REGISTRATION_CURSOR", 400);
      }
    }
    const result = await this.pool.query<RegistrationRow>(
      `SELECT ${SELECT_REGISTRATION} FROM quiz_registrations
       WHERE user_id=$1 AND ($2::text IS NULL OR id>$2)
       ORDER BY id ASC LIMIT $3`,
      [query.userId, query.cursor ?? null, query.limit + 1],
    );
    const hasMore = result.rows.length > query.limit;
    const rows = hasMore ? result.rows.slice(0, query.limit) : result.rows;
    return {
      registrations: rows.map(toRecord),
      nextCursor: hasMore ? rows[rows.length - 1]?.id ?? null : null,
    };
  }
}
