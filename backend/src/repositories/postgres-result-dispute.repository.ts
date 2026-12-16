import { createHash } from "node:crypto";
import {
  buildRewardDisputeDocumentId,
  isValidRewardEvidenceReference,
} from "../domain/reward-governance.js";
import type { SqlPool } from "./postgres-learning-progress.repository.js";
import type {
  DecideResultDisputeCommand,
  DisputeDecisionOutcome,
  DisputeWriteOutcome,
  ResultDisputeRecord,
  ResultDisputeRepository,
  ResultDisputeType,
  SubmitResultDisputeCommand,
} from "./result-dispute.repository.js";

const fail = (message: string, code: string, status = 409) =>
  Object.assign(new Error(message), { code, status });

type DisputeRow = Record<string, unknown> & {
  id: string; quiz_id: string; attempt_id: string | null; submitted_by: string;
  type: ResultDisputeType; status: "OPEN" | "DECIDED"; reason: string;
  evidence_references: unknown; appeal_of: string | null;
  appeal_submitted_at: Date | string | null; appeal_case_id: string | null; created_at: Date | string;
  decision_outcome: "UPHELD" | "OVERTURNED" | "DISMISSED" | null;
  decision_note: string | null; reviewed_by: string | null; reviewed_at: Date | string | null;
  reviewed_by_name?: string | null;
};

const epoch = (value: Date | string | null): number | null =>
  value === null ? null : new Date(value).getTime();

function toRecord(row: DisputeRow): ResultDisputeRecord {
  const refs = Array.isArray(row.evidence_references)
    ? row.evidence_references.filter(isValidRewardEvidenceReference) : [];
  return {
    id: row.id, quizId: row.quiz_id, attemptId: row.attempt_id,
    submittedBy: row.submitted_by, type: row.type, status: row.status,
    reason: row.reason, evidenceReferences: refs, appealOf: row.appeal_of,
    appealSubmittedAtMs: epoch(row.appeal_submitted_at),
    createdAtMs: epoch(row.created_at) ?? 0,
    decision: row.status === "DECIDED" && row.decision_outcome && row.decision_note && row.reviewed_by
      ? {
          outcome: row.decision_outcome, note: row.decision_note, reviewedBy: row.reviewed_by,
          reviewedByName: row.reviewed_by_name ?? "QUIZARE administrator",
          decidedAtMs: epoch(row.reviewed_at) ?? 0,
        } : null,
  };
}

const SELECT_COLUMNS = `d.id, d.quiz_id, d.attempt_id, d.submitted_by, d.type, d.status,
  d.reason, d.evidence_references, d.appeal_of, d.appeal_submitted_at, d.appeal_case_id, d.created_at,
  d.decision_outcome, d.decision_note, d.reviewed_by, d.reviewed_at,
  COALESCE(dec.reviewed_by_name, 'QUIZARE administrator') AS reviewed_by_name`;
const SELECT_DISPUTE = `SELECT ${SELECT_COLUMNS} FROM result_disputes d
  LEFT JOIN result_dispute_decisions dec ON dec.dispute_id = d.id`;

const decisionId = (disputeId: string) =>
  `decision_${createHash("sha256").update(disputeId).digest("hex").slice(0, 48)}`;

export class PostgresResultDisputeRepository implements ResultDisputeRepository {
  constructor(private readonly pool: SqlPool) {}

  async submit(command: SubmitResultDisputeCommand): Promise<DisputeWriteOutcome> {
    const connection = await this.pool.connect();
    try {
      await connection.query("BEGIN");
      const quizResult = await connection.query<{
        creator_id: string | null; challenge_type: string | null;
      }>("SELECT creator_id, challenge_type FROM quizzes WHERE id = $1 FOR SHARE", [command.quizId]);
      const quiz = quizResult.rows[0];
      if (!quiz) throw fail("Challenge not found.", "CHALLENGE_NOT_FOUND", 404);
      if (["REWARD_WINNER", "PAYOUT", "REFUND"].includes(command.type) && quiz.challenge_type !== "REWARD") {
        throw fail("This dispute category is only available for Reward Challenges.", "REWARD_DISPUTE_REQUIRES_REWARD_CHALLENGE", 400);
      }

      let linkedAttemptId = command.attemptId ?? null;
      if (linkedAttemptId) {
        const attempt = await connection.query<{ user_id: string; quiz_id: string }>(
          "SELECT user_id, quiz_id FROM quiz_attempts WHERE id = $1 FOR SHARE", [linkedAttemptId],
        );
        if (!attempt.rows[0] || attempt.rows[0].quiz_id !== command.quizId || attempt.rows[0].user_id !== command.submittedBy) {
          throw fail("The supplied attempt does not belong to this account and challenge.", "ATTEMPT_NOT_FOUND", 404);
        }
      } else if (quiz.creator_id !== command.submittedBy && !command.appealOf) {
        // Registration-backed disputes remain served by the existing Firestore route.
        // The relational registration schema is not part of the approved migration slices yet.
        throw fail("A linked participant attempt or challenge creator is required for this PostgreSQL dispute slice.", "DISPUTE_PARTICIPATION_REQUIRED", 403);
      }

      let parent: DisputeRow | undefined;
      if (command.appealOf) {
        const parentResult = await connection.query<DisputeRow>(
          `${SELECT_DISPUTE} WHERE d.id = $1 FOR UPDATE OF d`, [command.appealOf],
        );
        parent = parentResult.rows[0];
        if (!parent || parent.submitted_by !== command.submittedBy || parent.quiz_id !== command.quizId
          || parent.type !== command.type || parent.status !== "DECIDED" || parent.appeal_of
          ) {
          throw fail("An appeal is available only to the original participant after a decision, and only once.", "APPEAL_NOT_AVAILABLE");
        }
        if (command.attemptId && command.attemptId !== parent.attempt_id) {
          throw fail("An appeal must preserve the original dispute attempt.", "APPEAL_ATTEMPT_MISMATCH");
        }
        linkedAttemptId = parent.attempt_id;
        if (["RESULT", "FAIRPLAY"].includes(command.type) && !linkedAttemptId) {
          throw fail("The original result or FairPlay dispute has no linked attempt to carry into the appeal.", "APPEAL_ATTEMPT_LINK_MISSING");
        }
      }

      const id = buildRewardDisputeDocumentId({
        quizId: command.quizId, submittedBy: command.submittedBy, type: command.type,
        ...(linkedAttemptId ? { attemptId: linkedAttemptId } : {}),
        ...(command.appealOf ? { appealOf: command.appealOf } : {}),
      });
      // Serialize deterministic IDs before the existence check so concurrent exact retries
      // return the committed row instead of racing into a primary-key violation.
      await connection.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [id]);
      const existing = await connection.query<DisputeRow>(`${SELECT_DISPUTE} WHERE d.id = $1 FOR UPDATE OF d`, [id]);
      if (parent?.appeal_case_id && parent.appeal_case_id !== id) {
        throw fail('An appeal has already been submitted for this decision.', 'APPEAL_NOT_AVAILABLE');
      }
      if (existing.rows[0]) {
        const record = toRecord(existing.rows[0]);
        const matches = record.quizId === command.quizId && record.submittedBy === command.submittedBy
          && record.type === command.type && record.reason === command.reason
          && record.attemptId === linkedAttemptId && record.appealOf === (command.appealOf ?? null)
          && JSON.stringify(record.evidenceReferences) === JSON.stringify(command.evidenceReferences);
        if (!matches) throw fail("A dispute already exists for this idempotency scope with different content.", "DUPLICATE_DISPUTE");
        await connection.query("COMMIT");
        return { dispute: record, alreadyApplied: true };
      }

      await connection.query(
        `INSERT INTO result_disputes
          (id, quiz_id, attempt_id, submitted_by, type, reason, evidence_references, appeal_of)
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8)`,
        [id, command.quizId, linkedAttemptId, command.submittedBy, command.type,
          command.reason, JSON.stringify(command.evidenceReferences), command.appealOf ?? null],
      );
      if (parent) {
        await connection.query(
          "UPDATE result_disputes SET appeal_submitted_at = now(), appeal_case_id = $2, updated_at = now() WHERE id = $1",
          [parent.id, id],
        );
      }
      const inserted = await connection.query<DisputeRow>(`${SELECT_DISPUTE} WHERE d.id = $1`, [id]);
      await connection.query("COMMIT");
      return { dispute: toRecord(inserted.rows[0]!), alreadyApplied: false };
    } catch (error) {
      try { await connection.query("ROLLBACK"); } catch { /* preserve original failure */ }
      throw error;
    } finally { connection.release(); }
  }

  async decide(command: DecideResultDisputeCommand): Promise<DisputeDecisionOutcome> {
    const connection = await this.pool.connect();
    try {
      await connection.query("BEGIN");
      const target = await connection.query<{ quiz_id: string }>(
        "SELECT quiz_id FROM result_disputes WHERE id = $1", [command.disputeId],
      );
      if (!target.rows[0]) throw fail("Dispute not found.", "DISPUTE_NOT_FOUND", 404);
      const quizResult = await connection.query<{
        creator_id: string | null; reviewer_id: string | null; moderator_id: string | null;
      }>(
        "SELECT creator_id, reviewer_id, moderator_id FROM quizzes WHERE id = $1 FOR UPDATE",
        [target.rows[0].quiz_id],
      );
      const quiz = quizResult.rows[0];
      const result = await connection.query<DisputeRow>(
        `${SELECT_DISPUTE} WHERE d.id = $1 FOR UPDATE OF d`,
        [command.disputeId],
      );
      const dispute = result.rows[0];
      if (!quiz) throw fail("The associated challenge no longer exists.", "CHALLENGE_NOT_FOUND", 404);
      if (!dispute) throw fail("Dispute not found.", "DISPUTE_NOT_FOUND", 404);
      if (dispute.status === "DECIDED") {
        if (dispute.decision_outcome === command.outcome && dispute.decision_note === command.note
          && dispute.reviewed_by === command.actorId) {
          await connection.query("COMMIT");
          return { disputeId: command.disputeId, status: "DECIDED", outcome: command.outcome, alreadyApplied: true };
        }
        throw fail("This dispute has already been decided and cannot be overwritten.", "DISPUTE_ALREADY_DECIDED");
      }

      let originalDecisionBy: string | undefined;
      if (dispute.appeal_of) {
        const parent = await connection.query<{ status: string; reviewed_by: string | null; appeal_case_id: string | null }>(
          "SELECT status, reviewed_by, appeal_case_id FROM result_disputes WHERE id = $1 FOR SHARE", [dispute.appeal_of],
        );
        const original = parent.rows[0];
        if (!original || original.status !== "DECIDED" || original.appeal_case_id !== dispute.id || !original.reviewed_by) {
          throw fail("The appeal is not linked to its original decided dispute.", "DISPUTE_APPEAL_LINK_INVALID");
        }
        originalDecisionBy = original.reviewed_by;
      }
      if (!isIndependentReviewer({
        actorId: command.actorId, submittedBy: dispute.submitted_by,
        creatorId: quiz.creator_id ?? undefined, reviewerId: quiz.reviewer_id ?? undefined,
        moderatorId: quiz.moderator_id ?? undefined, originalDecisionBy,
      })) {
        throw fail("A dispute must be decided by an administrator independent of the submitter, creator, assigned moderator, reviewer and original decision-maker on appeals.", "DISPUTE_REVIEW_CONFLICT", 403);
      }

      await connection.query(
        `UPDATE result_disputes SET status='DECIDED', decision_outcome=$2, decision_note=$3,
          reviewed_by=$4, reviewed_at=now(), updated_at=now() WHERE id=$1`,
        [command.disputeId, command.outcome, command.note, command.actorId],
      );
      await connection.query(
        `INSERT INTO result_dispute_decisions (id, dispute_id, outcome, note, reviewed_by, reviewed_by_name)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [decisionId(command.disputeId), command.disputeId, command.outcome, command.note, command.actorId, command.actorName],
      );
      await connection.query("COMMIT");
      return { disputeId: command.disputeId, status: "DECIDED", outcome: command.outcome, alreadyApplied: false };
    } catch (error) {
      try { await connection.query("ROLLBACK"); } catch { /* preserve original failure */ }
      throw error;
    } finally { connection.release(); }
  }

  async listMine(quizId: string, submittedBy: string, limit: number): Promise<ResultDisputeRecord[]> {
    const result = await this.pool.query<DisputeRow>(
      `${SELECT_DISPUTE} WHERE d.quiz_id=$1 AND d.submitted_by=$2
       ORDER BY d.created_at DESC, d.id DESC LIMIT $3`, [quizId, submittedBy, limit],
    );
    return result.rows.map(toRecord);
  }

  async listForReview(limit: number, cursor?: string): Promise<{ disputes: ResultDisputeRecord[]; nextCursor: string | null }> {
    if (cursor) {
      const cursorExists = await this.pool.query<{ id: string }>(
        "SELECT id FROM result_disputes WHERE id = $1", [cursor],
      );
      if (!cursorExists.rows[0]) throw fail("The dispute page cursor is no longer available. Refresh the queue.", "INVALID_DISPUTE_CURSOR", 400);
    }
    const result = await this.pool.query<DisputeRow>(
      `${SELECT_DISPUTE}
       WHERE ($1::text IS NULL OR (d.created_at, d.id) <
         (SELECT c.created_at, c.id FROM result_disputes c WHERE c.id=$1))
       ORDER BY d.created_at DESC, d.id DESC LIMIT $2`,
      [cursor ?? null, limit + 1],
    );
    const hasMore = result.rows.length > limit;
    const rows = hasMore ? result.rows.slice(0, limit) : result.rows;
    return { disputes: rows.map(toRecord), nextCursor: hasMore ? rows[rows.length - 1]?.id ?? null : null };
  }
}

function isIndependentReviewer(input: {
  actorId: string; submittedBy: string; creatorId?: string; reviewerId?: string;
  moderatorId?: string; originalDecisionBy?: string;
}): boolean {
  return input.actorId.length > 0 && input.actorId !== input.submittedBy
    && (!input.creatorId || input.actorId !== input.creatorId)
    && (!input.reviewerId || input.actorId !== input.reviewerId)
    && (!input.moderatorId || input.actorId !== input.moderatorId)
    && (!input.originalDecisionBy || input.actorId !== input.originalDecisionBy);
}
