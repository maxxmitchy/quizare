import { randomUUID } from "node:crypto";
import type { SqlPool } from "./postgres-learning-progress.repository.js";
import type {
  DecideFairPlayAppealCommand,
  DecideFairPlayAppealResult,
  FairPlayAppealRepository,
  SubmitFairPlayAppealCommand,
  UserNotificationDeliveryStatus,
  UserNotificationRecord,
} from "./fairplay-appeal.repository.js";
import {
  buildCorrectionProcedureForOutcome,
  buildFairPlayAppealId,
  FAIRPLAY_DISQUALIFICATION_APPEAL_WINDOW_MS,
  validateFairPlayAppealDecision,
  validateFairPlayAppealSubmission,
  type FairPlayAppealCorrectionProcedure,
  type FairPlayAppealOutcome,
  type FairPlayAppealStatus,
  type FairPlayDisqualificationAppealRecord,
} from "../domain/fairplay-appeals.js";

class FairPlayAppealRepositoryError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

type AppealRow = {
  id: string;
  attempt_id: string;
  quiz_id: string;
  user_id: string;
  stage: "POST_DISQUALIFICATION_APPEAL";
  status: FairPlayAppealStatus;
  reason: string;
  evidence_references: string[] | null;
  disqualification_reason: string;
  disqualified_at_ms: string | number;
  appeal_deadline_ms: string | number;
  original_decision_by: string | null;
  quiz_creator_id: string | null;
  quiz_reviewer_id: string | null;
  submitted_at_ms: string | number;
  decided_at_ms: string | number | null;
  decided_by: string | null;
  decision_note: string | null;
  correction_procedure: FairPlayAppealCorrectionProcedure | null;
};

function mapAppealRow(row: AppealRow): FairPlayDisqualificationAppealRecord {
  const isDecided = row.status !== "SUBMITTED" && row.decided_by && row.decided_at_ms !== null;
  return {
    id: row.id,
    attemptId: row.attempt_id,
    quizId: row.quiz_id,
    quizTitle: "",
    participantId: row.user_id,
    participantName: "",
    originalDecisionBy: row.original_decision_by ?? "",
    originalDecisionNote: row.disqualification_reason,
    disqualifiedAtMs: Number(row.disqualified_at_ms),
    deadlineAtMs: Number(row.appeal_deadline_ms),
    status: row.status,
    reason: row.reason,
    evidenceReferences: Array.isArray(row.evidence_references) ? row.evidence_references : [],
    submittedAtMs: Number(row.submitted_at_ms),
    decision: isDecided
      ? {
          outcome: row.status as FairPlayAppealOutcome,
          reason: row.decision_note ?? "",
          reviewedBy: row.decided_by!,
          reviewedByName: "",
          decidedAtMs: Number(row.decided_at_ms),
          correctionProcedure:
            row.correction_procedure ??
            buildCorrectionProcedureForOutcome(row.status as FairPlayAppealOutcome, row.attempt_id),
        }
      : null,
  };
}

/**
 * Engineering-only PostgreSQL adapter for Stage 2 FairPlay disqualification appeals.
 * Not mounted in production traffic while Firestore remains the sole datastore authority.
 */
export class PostgresFairPlayAppealRepository implements FairPlayAppealRepository {
  constructor(private readonly pool: SqlPool) {}

  async submitAppeal(command: SubmitFairPlayAppealCommand): Promise<{
    appeal: FairPlayDisqualificationAppealRecord;
    notification: UserNotificationRecord;
  }> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");

      const existingRes = await client.query<{ id: string }>(
        "SELECT id FROM fairplay_disqualification_appeals WHERE attempt_id=$1 FOR UPDATE",
        [command.attemptId],
      );
      const validation = validateFairPlayAppealSubmission({
        attemptId: command.attemptId,
        participantId: command.userId,
        actorId: command.userId,
        completionStatus: "DISQUALIFIED",
        fairPlayStatus: "DISQUALIFIED_BY_MODERATOR",
        resultFinalized: true,
        originalDecisionBy: command.originalDecisionBy,
        disqualifiedAtMs: command.disqualifiedAtMs,
        reason: command.reason,
        evidenceReferences: command.evidenceReferences,
        alreadyAppealed: Boolean(existingRes.rows[0]?.id),
        nowMs: command.nowMs,
      });

      if (!validation.ok) {
        const err = validation as { ok: false; status: number; code: string; message: string };
        throw new FairPlayAppealRepositoryError(err.code, err.message, err.status);
      }

      const appealId = buildFairPlayAppealId(command.attemptId);
      const appealDeadlineMs = command.disqualifiedAtMs + FAIRPLAY_DISQUALIFICATION_APPEAL_WINDOW_MS;
      const insertRes = await client.query<AppealRow>(
        `INSERT INTO fairplay_disqualification_appeals (
          id, attempt_id, quiz_id, user_id, stage, status, reason, evidence_references,
          disqualification_reason, disqualified_at_ms, appeal_deadline_ms,
          original_decision_by, quiz_creator_id, quiz_reviewer_id,
          submitted_at_ms, created_at_ms, updated_at_ms
        ) VALUES ($1,$2,$3,$4,'POST_DISQUALIFICATION_APPEAL','SUBMITTED',$5,$6::jsonb,$7,$8,$9,$10,$11,$12,$13,$13,$13)
        RETURNING *`,
        [
          appealId,
          command.attemptId,
          command.quizId,
          command.userId,
          validation.reason,
          JSON.stringify(validation.evidenceReferences),
          command.disqualificationReason,
          command.disqualifiedAtMs,
          appealDeadlineMs,
          command.originalDecisionBy,
          command.quizCreatorId,
          command.quizReviewerId,
          command.nowMs,
        ],
      );

      const notificationId = `notif_${randomUUID()}`;
      const notification: UserNotificationRecord = {
        id: notificationId,
        userId: command.userId,
        type: "FAIRPLAY_APPEAL_SUBMITTED",
        title: "FairPlay disqualification appeal received",
        body: `Your appeal (${appealId}) has been logged for independent review. Finalized standings and reward ledgers remain unchanged pending review.`,
        relatedEntityType: "fairplay_appeal",
        relatedEntityId: appealId,
        deliveryStatus: "DELIVERED",
        deliveryAttempts: 1,
        lastErrorCode: null,
        createdAtMs: command.nowMs,
        deliveredAtMs: command.nowMs,
        readAtMs: null,
      };

      await client.query(
        `INSERT INTO user_notifications (
          id, user_id, type, title, body, related_entity_type, related_entity_id,
          delivery_status, delivery_attempts, last_error_code, created_at_ms, delivered_at_ms
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          notification.id,
          notification.userId,
          notification.type,
          notification.title,
          notification.body,
          notification.relatedEntityType,
          notification.relatedEntityId,
          notification.deliveryStatus,
          notification.deliveryAttempts,
          notification.lastErrorCode,
          notification.createdAtMs,
          notification.deliveredAtMs,
        ],
      );

      await client.query("COMMIT");
      const appeal = mapAppealRow(insertRes.rows[0]!);
      return { appeal, notification };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async decideAppeal(command: DecideFairPlayAppealCommand): Promise<DecideFairPlayAppealResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");

      const currentRes = await client.query<AppealRow>(
        "SELECT * FROM fairplay_disqualification_appeals WHERE id=$1 FOR UPDATE",
        [command.appealId],
      );
      if (!currentRes.rows[0]) {
        throw new FairPlayAppealRepositoryError("APPEAL_NOT_FOUND", "FairPlay disqualification appeal not found.", 404);
      }

      const raw = currentRes.rows[0];
      const current = mapAppealRow(raw);
      const validation = validateFairPlayAppealDecision({
        attemptId: current.attemptId,
        currentStatus: current.status,
        alreadyDecided: Boolean(current.decision),
        actorId: command.actorUid,
        actorIsPlatformModerator: command.actorIsPlatformModerator ?? true,
        participantId: current.participantId,
        creatorId: raw.quiz_creator_id ?? "",
        reviewerId: raw.quiz_reviewer_id ?? "",
        originalDecisionBy: current.originalDecisionBy,
        outcome: command.outcome,
        reason: command.note,
      });

      if (!validation.ok) {
        const err = validation as { ok: false; status: number; code: string; message: string };
        throw new FairPlayAppealRepositoryError(err.code, err.message, err.status);
      }

      const correctionProcedure = validation.correctionProcedure;

      // Never silently mutate finalized quiz_results or financial reward ledgers here.
      const updatedRes = await client.query<AppealRow>(
        `UPDATE fairplay_disqualification_appeals
         SET status=$2, decided_at_ms=$3, decided_by=$4, decision_note=$5,
             correction_procedure=$6::jsonb, updated_at_ms=$3
         WHERE id=$1
         RETURNING *`,
        [
          current.id,
          validation.outcome,
          command.nowMs,
          command.actorUid,
          validation.reason,
          JSON.stringify(correctionProcedure),
        ],
      );

      const notificationId = `notif_${randomUUID()}`;
      const notification: UserNotificationRecord = {
        id: notificationId,
        userId: current.participantId,
        type: "FAIRPLAY_APPEAL_DECIDED",
        title:
          validation.outcome === "OVERTURNED_CORRECTION_REQUIRED"
            ? "FairPlay appeal upheld for manual correction"
            : `FairPlay appeal decision: ${validation.outcome}`,
        body:
          validation.outcome === "OVERTURNED_CORRECTION_REQUIRED"
            ? `Independent review overturned the disqualification for appeal ${current.id}. No finalized standings or financial records were silently altered; an auditable manual correction ticket is required.`
            : `Independent review recorded a final ${validation.outcome} decision for appeal ${current.id}.`,
        relatedEntityType: "fairplay_appeal",
        relatedEntityId: current.id,
        deliveryStatus: "DELIVERED",
        deliveryAttempts: 1,
        lastErrorCode: null,
        createdAtMs: command.nowMs,
        deliveredAtMs: command.nowMs,
        readAtMs: null,
      };

      await client.query(
        `INSERT INTO user_notifications (
          id, user_id, type, title, body, related_entity_type, related_entity_id,
          delivery_status, delivery_attempts, last_error_code, created_at_ms, delivered_at_ms
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          notification.id,
          notification.userId,
          notification.type,
          notification.title,
          notification.body,
          notification.relatedEntityType,
          notification.relatedEntityId,
          notification.deliveryStatus,
          notification.deliveryAttempts,
          notification.lastErrorCode,
          notification.createdAtMs,
          notification.deliveredAtMs,
        ],
      );

      await client.query("COMMIT");
      return {
        appeal: mapAppealRow(updatedRes.rows[0]!),
        correctionProcedure,
        notification,
      };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async listByUser(userId: string, limit = 50): Promise<FairPlayDisqualificationAppealRecord[]> {
    const safeLimit = Math.min(100, Math.max(1, Math.trunc(limit)));
    const result = await this.pool.query<AppealRow>(
      "SELECT * FROM fairplay_disqualification_appeals WHERE user_id=$1 ORDER BY submitted_at_ms DESC LIMIT $2",
      [userId, safeLimit],
    );
    return result.rows.map(mapAppealRow);
  }

  async listQueue(options: { status?: string; limit?: number } = {}): Promise<FairPlayDisqualificationAppealRecord[]> {
    const safeLimit = Math.min(100, Math.max(1, Math.trunc(options.limit ?? 50)));
    if (options.status) {
      const result = await this.pool.query<AppealRow>(
        "SELECT * FROM fairplay_disqualification_appeals WHERE status=$1 ORDER BY submitted_at_ms DESC LIMIT $2",
        [options.status, safeLimit],
      );
      return result.rows.map(mapAppealRow);
    }
    const result = await this.pool.query<AppealRow>(
      "SELECT * FROM fairplay_disqualification_appeals ORDER BY submitted_at_ms DESC LIMIT $1",
      [safeLimit],
    );
    return result.rows.map(mapAppealRow);
  }

  async recordNotificationDeliveryResult(input: {
    notificationId: string;
    deliveryStatus: UserNotificationDeliveryStatus;
    errorCode?: string | null;
    nowMs: number;
  }): Promise<void> {
    await this.pool.query(
      `UPDATE user_notifications
       SET delivery_status=$2,
           delivery_attempts=delivery_attempts + 1,
           last_error_code=$3,
           delivered_at_ms=CASE WHEN $2 = 'DELIVERED' THEN $4 ELSE delivered_at_ms END
       WHERE id=$1`,
      [input.notificationId, input.deliveryStatus, input.errorCode ?? null, input.nowMs],
    );
  }
}
