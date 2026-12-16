import { randomUUID } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "../firebase.js";
import {
  buildRewardDisputeDocumentId,
  isIndependentDisputeReviewer,
  isConfirmedQuizRegistrationStatus,
  isValidRewardEvidenceReference,
} from "../domain/reward-governance.js";
import type {
  DecideResultDisputeCommand,
  DisputeDecisionOutcome,
  DisputeWriteOutcome,
  ResultDisputeRecord,
  ResultDisputeRepository,
  ResultDisputeOutcome,
  ResultDisputeType,
  SubmitResultDisputeCommand,
} from "./result-dispute.repository.js";

const fail = (message: string, code: string, status = 409) =>
  Object.assign(new Error(message), { code, status });
const clean = (value: unknown, max = 180) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";
type TimestampLike = { toMillis?: () => number } | null | undefined;

type FirestoreDecision = {
  outcome?: unknown; note?: unknown; reviewedBy?: unknown; reviewedByName?: unknown; decidedAt?: TimestampLike;
};
type FirestoreDisputeData = {
  quizId?: unknown; quizTitle?: unknown; attemptId?: unknown; submittedBy?: unknown;
  type?: unknown; status?: unknown; reason?: unknown; evidenceReferences?: unknown;
  appealOf?: unknown; appealSubmittedAt?: TimestampLike; createdAt?: TimestampLike;
  decision?: FirestoreDecision | null;
};

function toRecord(id: string, value: FirestoreDisputeData): ResultDisputeRecord {
  const decision = value.decision && typeof value.decision === "object" ? value.decision : null;
  return {
    id,
    quizId: clean(value.quizId, 80),
    quizTitle: clean(value.quizTitle, 140),
    attemptId: clean(value.attemptId, 100) || null,
    submittedBy: clean(value.submittedBy, 128),
    type: value.type as ResultDisputeType,
    status: value.status as "OPEN" | "DECIDED",
    reason: clean(value.reason, 2000),
    evidenceReferences: Array.isArray(value.evidenceReferences)
      ? value.evidenceReferences.filter(isValidRewardEvidenceReference) : [],
    appealOf: clean(value.appealOf, 128) || null,
    appealSubmittedAtMs: value.appealSubmittedAt?.toMillis?.() ?? null,
    createdAtMs: value.createdAt?.toMillis?.() ?? 0,
    decision: decision ? {
      outcome: decision.outcome as ResultDisputeOutcome,
      note: clean(decision.note, 1000),
      reviewedBy: clean(decision.reviewedBy, 128),
      reviewedByName: clean(decision.reviewedByName, 100),
      decidedAtMs: decision.decidedAt?.toMillis?.() ?? 0,
    } : null,
  };
}

export class FirestoreResultDisputeRepository implements ResultDisputeRepository {
  async submit(command: SubmitResultDisputeCommand): Promise<DisputeWriteOutcome> {
    const { quizId, submittedBy, type } = command;
    const quizRef = adminDb.collection("quizzes").doc(quizId);
    const registrationRef = adminDb.collection("quiz_registrations").doc(`reg_${quizId}_${submittedBy}`);
    const attemptRef = command.attemptId ? adminDb.collection("quiz_attempts").doc(command.attemptId) : null;
    const parentRef = command.appealOf ? adminDb.collection("reward_disputes").doc(command.appealOf) : null;
    const [quizSnapshot, registrationSnapshot, attemptSnapshot, parentSnapshot] = await Promise.all([
      quizRef.get(), registrationRef.get(), attemptRef?.get() ?? Promise.resolve(null),
      parentRef?.get() ?? Promise.resolve(null),
    ]);
    if (!quizSnapshot.exists) throw fail("Challenge not found.", "CHALLENGE_NOT_FOUND", 404);
    const quiz = quizSnapshot.data()!;
    const ownsAttempt = Boolean(attemptSnapshot?.exists
      && attemptSnapshot.data()?.quizId === quizId && attemptSnapshot.data()?.userId === submittedBy);
    const ownsParent = Boolean(parentSnapshot?.exists
      && parentSnapshot.data()?.submittedBy === submittedBy
      && parentSnapshot.data()?.quizId === quizId && parentSnapshot.data()?.type === type);
    const hasConfirmedRegistration = registrationSnapshot.exists
      && isConfirmedQuizRegistrationStatus(registrationSnapshot.data()?.paymentStatus);
    if (!hasConfirmedRegistration && !ownsAttempt && !ownsParent && quiz.creatorId !== submittedBy) {
      throw fail("Only a challenge participant or its creator can submit a dispute.", "DISPUTE_PARTICIPATION_REQUIRED", 403);
    }
    if (command.attemptId && !ownsAttempt) {
      throw fail("The supplied attempt does not belong to this account and challenge.", "ATTEMPT_NOT_FOUND", 404);
    }
    if (["REWARD_WINNER", "PAYOUT", "REFUND"].includes(type) && quiz.challengeType !== "REWARD") {
      throw fail("This dispute category is only available for Reward Challenges.", "REWARD_DISPUTE_REQUIRES_REWARD_CHALLENGE", 400);
    }
    if (command.appealOf && (!parentSnapshot?.exists || parentSnapshot.data()?.submittedBy !== submittedBy
      || parentSnapshot.data()?.quizId !== quizId || parentSnapshot.data()?.status !== "DECIDED"
      || parentSnapshot.data()?.type !== type || parentSnapshot.data()?.appealOf
      || parentSnapshot.data()?.appealSubmittedAt)) {
      throw fail("An appeal is available only to the original participant after a decision, and only once.", "APPEAL_NOT_AVAILABLE");
    }

    const disputeId = buildRewardDisputeDocumentId({
      quizId, submittedBy, type,
      ...(command.attemptId ? { attemptId: command.attemptId } : {}),
      ...(command.appealOf ? { appealOf: command.appealOf } : {}),
    });
    const disputeRef = adminDb.collection("reward_disputes").doc(disputeId);
    await adminDb.runTransaction(async (tx) => {
      const existing = await tx.get(disputeRef);
      if (existing.exists) throw fail("A dispute of this category has already been submitted for this challenge.", "DUPLICATE_DISPUTE");
      let linkedAttemptId = command.attemptId;
      if (parentRef) {
        const freshParent = await tx.get(parentRef);
        if (!freshParent.exists || freshParent.data()?.submittedBy !== submittedBy
          || freshParent.data()?.quizId !== quizId || freshParent.data()?.status !== "DECIDED"
          || freshParent.data()?.type !== type || freshParent.data()?.appealOf
          || freshParent.data()?.appealSubmittedAt) {
          throw fail("The original decision is no longer eligible for appeal.", "APPEAL_NOT_AVAILABLE");
        }
        const parentAttemptId = clean(freshParent.data()?.attemptId, 100);
        if (linkedAttemptId && linkedAttemptId !== parentAttemptId) {
          throw fail("An appeal must preserve the original dispute attempt.", "APPEAL_ATTEMPT_MISMATCH");
        }
        linkedAttemptId = parentAttemptId;
        if (["RESULT", "FAIRPLAY"].includes(type) && !linkedAttemptId) {
          throw fail("The original result or FairPlay dispute has no linked attempt to carry into the appeal.", "APPEAL_ATTEMPT_LINK_MISSING");
        }
        tx.update(parentRef, { appealSubmittedAt: FieldValue.serverTimestamp(), appealCaseId: disputeId });
      }
      tx.create(disputeRef, {
        id: disputeId, quizId, quizTitle: clean(quiz.title, 140),
        challengeType: clean(quiz.challengeType, 30), type, status: "OPEN",
        reason: command.reason, evidenceReferences: command.evidenceReferences,
        submittedBy, ...(linkedAttemptId ? { attemptId: linkedAttemptId } : {}),
        ...(command.appealOf ? { appealOf: command.appealOf } : {}),
        evidencePolicy: "OPAQUE_REFERENCE_ONLY",
        createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(adminDb.collection("audit_logs").doc(randomUUID()), {
        actorId: submittedBy, actorName: command.submittedByName || "QUIZARE member",
        action: command.appealOf ? "CHALLENGE_DISPUTE_APPEALED" : "CHALLENGE_DISPUTE_SUBMITTED",
        targetId: disputeId,
        summary: `${command.appealOf ? "Appealed" : "Submitted"} a ${type.toLowerCase()} dispute for challenge ${quizId}.`,
        createdAt: FieldValue.serverTimestamp(),
      });
    });
    const saved = await disputeRef.get();
    return { dispute: toRecord(disputeId, (saved.data() ?? {}) as FirestoreDisputeData), alreadyApplied: false };
  }

  async decide(command: DecideResultDisputeCommand): Promise<DisputeDecisionOutcome> {
    const disputeRef = adminDb.collection("reward_disputes").doc(command.disputeId);
    await adminDb.runTransaction(async (tx) => {
      const disputeSnapshot = await tx.get(disputeRef);
      if (!disputeSnapshot.exists) throw fail("Dispute not found.", "DISPUTE_NOT_FOUND", 404);
      const dispute = disputeSnapshot.data()!;
      const quizRef = adminDb.collection("quizzes").doc(String(dispute.quizId ?? ""));
      const quizSnapshot = await tx.get(quizRef);
      if (!quizSnapshot.exists) throw fail("The associated challenge no longer exists.", "CHALLENGE_NOT_FOUND", 404);
      const quiz = quizSnapshot.data()!;
      if (dispute.status !== "OPEN") throw fail("This dispute has already been decided or is not open for review.", "DISPUTE_ALREADY_DECIDED");
      let originalDecisionBy = "";
      if (dispute.appealOf) {
        const parentRef = adminDb.collection("reward_disputes").doc(String(dispute.appealOf));
        const parentSnapshot = await tx.get(parentRef);
        const parent = parentSnapshot.data();
        if (!parentSnapshot.exists || parent?.status !== "DECIDED" || parent?.appealOf
          || parent?.appealCaseId !== command.disputeId || parent?.quizId !== dispute.quizId
          || parent?.submittedBy !== dispute.submittedBy || parent?.type !== dispute.type) {
          throw fail("The appeal is not linked to its original decided dispute.", "DISPUTE_APPEAL_LINK_INVALID");
        }
        originalDecisionBy = clean(parent.decision?.reviewedBy, 128);
        if (!originalDecisionBy) {
          throw fail("The original dispute decision-maker cannot be verified.", "DISPUTE_APPEAL_ORIGINAL_DECISION_MISSING");
        }
      }
      if (!isIndependentDisputeReviewer({
        actorId: command.actorId, submittedBy: String(dispute.submittedBy ?? ""),
        creatorId: clean(quiz.creatorId, 128), reviewerId: clean(quiz.reviewerId, 128),
        moderatorId: clean(quiz.moderatorId, 128), originalDecisionBy,
      })) {
        throw fail("A dispute must be decided by an administrator independent of the submitter, creator, assigned moderator, reviewer and original decision-maker on appeals.", "DISPUTE_REVIEW_CONFLICT", 403);
      }
      const decision = {
        outcome: command.outcome, note: command.note, reviewedBy: command.actorId,
        reviewedByName: command.actorName, decidedAt: FieldValue.serverTimestamp(),
      };
      tx.update(disputeRef, { status: "DECIDED", decision, updatedAt: FieldValue.serverTimestamp() });
      tx.create(disputeRef.collection("decisions").doc(randomUUID()), {
        ...decision, disputeId: command.disputeId, immutable: true, createdAt: FieldValue.serverTimestamp(),
      });
      tx.create(adminDb.collection("audit_logs").doc(randomUUID()), {
        actorId: command.actorId, actorName: command.actorName,
        action: `CHALLENGE_DISPUTE_${command.outcome}`, targetId: command.disputeId,
        summary: `Independent administrator decision for challenge ${dispute.quizId}: ${command.outcome}. ${command.note}`,
        createdAt: FieldValue.serverTimestamp(),
      });
    });
    return { disputeId: command.disputeId, status: "DECIDED", outcome: command.outcome, alreadyApplied: false };
  }

  async listMine(quizId: string, submittedBy: string, limit: number): Promise<ResultDisputeRecord[]> {
    const snapshot = await adminDb.collection("reward_disputes")
      .where("quizId", "==", quizId).where("submittedBy", "==", submittedBy)
      .orderBy("createdAt", "desc").limit(limit).get();
    return snapshot.docs.map((doc) => toRecord(doc.id, doc.data() as FirestoreDisputeData));
  }

  async listForReview(limit: number, cursor?: string): Promise<{ disputes: ResultDisputeRecord[]; nextCursor: string | null }> {
    let query = adminDb.collection("reward_disputes").orderBy("createdAt", "desc").limit(limit + 1);
    if (cursor) {
      const cursorSnapshot = await adminDb.collection("reward_disputes").doc(cursor).get();
      if (!cursorSnapshot.exists) throw fail("The dispute page cursor is no longer available. Refresh the queue.", "INVALID_DISPUTE_CURSOR", 400);
      query = query.startAfter(cursorSnapshot);
    }
    const snapshot = await query.get();
    const hasMore = snapshot.size > limit;
    const page = hasMore ? snapshot.docs.slice(0, limit) : snapshot.docs;
    return {
      disputes: page.map((doc) => toRecord(doc.id, doc.data())),
      nextCursor: hasMore ? page[page.length - 1]?.id ?? null : null,
    };
  }
}
