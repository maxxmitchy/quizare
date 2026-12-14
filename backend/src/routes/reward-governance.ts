import { randomUUID } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { FieldPath, FieldValue } from "firebase-admin/firestore";
import { adminDb } from "../firebase.js";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import { buildRewardDisputeDocumentId, classifyRewardObligation, isIndependentDisputeReviewer, isValidRewardDisputeCursor, isValidRewardEvidenceReference } from "../domain/reward-governance.js";

export const rewardGovernanceRouter = Router();
rewardGovernanceRouter.use(["/admin", "/quizzes"], requireAuth, requireVerifiedEmail);

const clean = (value: unknown, max = 180) => typeof value === "string" ? value.trim().slice(0, max) : "";
const fail = (res: Response, status: number, code: string, message: string) =>
  res.status(status).json({ error: { code, message } });
const isAdmin = (req: Request) => {
  const user = req.firebaseUser;
  const roles = Array.isArray(user?.roles) ? user.roles : [];
  return user?.admin === true || roles.includes("ADMIN");
};
const actorName = (req: Request) => clean(req.firebaseUser?.name, 100) || "QUIZARE administrator";
const audit = (req: Request, action: string, targetId: string, summary: string) => ({
  actorId: req.firebaseUser!.uid, actorName: actorName(req), action, targetId, summary,
  createdAt: FieldValue.serverTimestamp(),
});
const allowedTypes = ["RESULT", "FAIRPLAY", "REWARD_WINNER", "PAYOUT", "REFUND", "CAMPAIGN"] as const;
const allowedDecisions = ["UPHELD", "OVERTURNED", "DISMISSED"] as const;

type TimestampLike = { toMillis?: () => number } | null | undefined;
type RewardDisputeDocument = {
  quizId?: unknown;
  type?: unknown;
  status?: unknown;
  reason?: unknown;
  appealOf?: unknown;
  appealSubmittedAt?: TimestampLike;
  createdAt?: TimestampLike;
  evidenceReferences?: unknown;
  decision?: { outcome?: unknown; note?: unknown; decidedAt?: TimestampLike } | null;
};
type AuditLogDocument = {
  action?: unknown;
  actorId?: unknown;
  targetId?: unknown;
  summary?: unknown;
  actorName?: unknown;
  createdAt?: TimestampLike;
};

/**
 * Dispute records preserve participant statements and opaque evidence references.
 * Evidence files themselves must live in an approved private storage system; this
 * API deliberately does not accept arbitrary URLs or file bytes.
 */
rewardGovernanceRouter.post("/quizzes/:quizId/disputes", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const quizId = clean(req.params.quizId, 80);
    const type = clean(req.body?.type, 40) as typeof allowedTypes[number];
    const reason = clean(req.body?.reason, 2000);
    const attemptId = clean(req.body?.attemptId, 100);
    const appealOf = clean(req.body?.appealOf, 128);
    const evidenceReferences = Array.isArray(req.body?.evidenceReferences)
      ? req.body.evidenceReferences.slice(0, 5) : [];
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(quizId) || !allowedTypes.includes(type)
      || (attemptId && !/^[A-Za-z0-9_-]{1,100}$/.test(attemptId))
      || (appealOf && !/^dispute_[a-f0-9]{48}$/.test(appealOf))
      || (req.body?.evidenceReferences !== undefined && !Array.isArray(req.body.evidenceReferences))) {
      return fail(res, 400, "INVALID_DISPUTE", "Choose a valid challenge and dispute category.");
    }
    if (reason.length < 20) return fail(res, 400, "DISPUTE_REASON_REQUIRED", "Explain the dispute in at least 20 characters.");
    if (!appealOf && ["RESULT", "FAIRPLAY"].includes(type) && !attemptId) {
      return fail(res, 400, "ATTEMPT_REQUIRED_FOR_DISPUTE", "Select the participant attempt this result or FairPlay dispute concerns.");
    }
    if (Array.isArray(req.body?.evidenceReferences)
      && (req.body.evidenceReferences.length > 5 || evidenceReferences.some((item: unknown) => !isValidRewardEvidenceReference(item)))) {
      return fail(res, 400, "INVALID_EVIDENCE_REFERENCE", "Provide up to five valid opaque evidence references. URLs and file contents are not accepted.");
    }
    const quizRef = adminDb.collection("quizzes").doc(quizId);
    const registrationRef = adminDb.collection("quiz_registrations").doc(`reg_${quizId}_${uid}`);
    const attemptRef = attemptId ? adminDb.collection("quiz_attempts").doc(attemptId) : null;
    const parentRef = appealOf ? adminDb.collection("reward_disputes").doc(appealOf) : null;
    const [quizSnapshot, registrationSnapshot, attemptSnapshot, parentSnapshot] = await Promise.all([
      quizRef.get(), registrationRef.get(), attemptRef?.get() ?? Promise.resolve(null), parentRef?.get() ?? Promise.resolve(null),
    ]);
    if (!quizSnapshot.exists) return fail(res, 404, "CHALLENGE_NOT_FOUND", "Challenge not found.");
    const quiz = quizSnapshot.data()!;
    const ownsAttempt = Boolean(attemptSnapshot?.exists && attemptSnapshot.data()?.quizId === quizId && attemptSnapshot.data()?.userId === uid);
    const ownsParentDispute = Boolean(parentSnapshot?.exists
      && parentSnapshot.data()?.submittedBy === uid
      && parentSnapshot.data()?.quizId === quizId
      && parentSnapshot.data()?.type === type);
    const hasConfirmedRegistration = registrationSnapshot.exists
      && ["FREE_CONFIRMED", "VERIFIED_PAID"].includes(String(registrationSnapshot.data()?.paymentStatus));
    if (!hasConfirmedRegistration && !ownsAttempt && !ownsParentDispute && quiz.creatorId !== uid) {
      return fail(res, 403, "DISPUTE_PARTICIPATION_REQUIRED", "Only a challenge participant or its creator can submit a dispute.");
    }
    if (attemptId && !ownsAttempt) return fail(res, 404, "ATTEMPT_NOT_FOUND", "The supplied attempt does not belong to this account and challenge.");
    if (["REWARD_WINNER", "PAYOUT", "REFUND"].includes(type) && quiz.challengeType !== "REWARD") {
      return fail(res, 400, "REWARD_DISPUTE_REQUIRES_REWARD_CHALLENGE", "This dispute category is only available for Reward Challenges.");
    }
    if (appealOf && (!parentSnapshot?.exists || parentSnapshot?.data()?.submittedBy !== uid
      || parentSnapshot?.data()?.quizId !== quizId || parentSnapshot?.data()?.status !== "DECIDED"
      || parentSnapshot?.data()?.type !== type || parentSnapshot?.data()?.appealOf
      || parentSnapshot?.data()?.appealSubmittedAt)) {
      return fail(res, 409, "APPEAL_NOT_AVAILABLE", "An appeal is available only to the original participant after a decision, and only once.");
    }
    const disputeRef = adminDb.collection("reward_disputes").doc(buildRewardDisputeDocumentId({
      quizId, submittedBy: uid, type, ...(attemptId ? { attemptId } : {}), ...(appealOf ? { appealOf } : {}),
    }));
    await adminDb.runTransaction(async (tx) => {
      const existing = await tx.get(disputeRef);
      if (existing.exists) throw Object.assign(new Error("A dispute of this category has already been submitted for this challenge."), { status: 409, code: "DUPLICATE_DISPUTE" });
      let linkedAttemptId = attemptId;
      if (parentRef) {
        const freshParent = await tx.get(parentRef);
        if (!freshParent.exists || freshParent.data()?.submittedBy !== uid
          || freshParent.data()?.quizId !== quizId
          || freshParent.data()?.status !== "DECIDED" || freshParent.data()?.type !== type
          || freshParent.data()?.appealOf || freshParent.data()?.appealSubmittedAt) {
          throw Object.assign(new Error("The original decision is no longer eligible for appeal."), { status: 409, code: "APPEAL_NOT_AVAILABLE" });
        }
        // Keep the attempt relationship intact when an appeal is represented
        // as a new immutable dispute record.
        linkedAttemptId = linkedAttemptId || clean(freshParent.data()?.attemptId, 100);
        if (["RESULT", "FAIRPLAY"].includes(type) && !linkedAttemptId) {
          throw Object.assign(new Error("The original result or FairPlay dispute has no linked attempt to carry into the appeal."), {
            status: 409, code: "APPEAL_ATTEMPT_LINK_MISSING",
          });
        }
        tx.update(parentRef, { appealSubmittedAt: FieldValue.serverTimestamp(), appealCaseId: disputeRef.id });
      }
      tx.create(disputeRef, {
        id: disputeRef.id, quizId, quizTitle: clean(quiz.title, 140), challengeType: clean(quiz.challengeType, 30),
        type, status: "OPEN", reason, evidenceReferences, submittedBy: uid,
        ...(linkedAttemptId ? { attemptId: linkedAttemptId } : {}),
        ...(appealOf ? { appealOf } : {}),
        evidencePolicy: "OPAQUE_REFERENCE_ONLY",
        createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(adminDb.collection("audit_logs").doc(randomUUID()), {
        actorId: uid, actorName: clean(req.firebaseUser?.name, 100) || "QUIZARE member",
        action: appealOf ? "CHALLENGE_DISPUTE_APPEALED" : "CHALLENGE_DISPUTE_SUBMITTED",
        targetId: disputeRef.id,
        summary: `${appealOf ? "Appealed" : "Submitted"} a ${type.toLowerCase()} dispute for challenge ${quizId}.`,
        createdAt: FieldValue.serverTimestamp(),
      });
    });
    return res.status(201).json({ dispute: { id: disputeRef.id, quizId, type, status: "OPEN" }, message: "Your dispute has been recorded for independent review." });
  } catch (error) { next(error); }
});

rewardGovernanceRouter.get("/quizzes/:quizId/disputes/mine", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const quizId = clean(req.params.quizId, 80);
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(quizId)) return fail(res, 400, "INVALID_QUIZ_REFERENCE", "A valid challenge reference is required.");
    const snapshot = await adminDb.collection("reward_disputes")
      .where("quizId", "==", quizId)
      .where("submittedBy", "==", uid)
      .orderBy("createdAt", "desc")
      .limit(25)
      .get();
    const disputes = snapshot.docs.map((doc) => ({ ...(doc.data() as RewardDisputeDocument), id: doc.id }))
      .map((item) => ({
        id: item.id, quizId, type: clean(item.type, 40), status: clean(item.status, 40),
        reason: clean(item.reason, 2000), appealOf: clean(item.appealOf, 128) || null,
        appealSubmittedAtMs: item.appealSubmittedAt?.toMillis?.() ?? null,
        createdAtMs: item.createdAt?.toMillis?.() ?? 0,
        evidenceReferences: Array.isArray(item.evidenceReferences) ? item.evidenceReferences.filter(isValidRewardEvidenceReference) : [],
        decision: item.decision ? {
          outcome: clean(item.decision.outcome, 40), note: clean(item.decision.note, 1000),
          decidedAtMs: item.decision.decidedAt?.toMillis?.() ?? 0,
        } : null,
      }));
    return res.json({ disputes });
  } catch (error) { next(error); }
});

rewardGovernanceRouter.get("/admin/disputes", async (req, res, next) => {
  try {
    if (!isAdmin(req)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required to review disputes.");
    const requestedLimit = Number.parseInt(String(req.query.limit ?? "50"), 10);
    const pageSize = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 50;
    const cursor = typeof req.query.cursor === "string" ? req.query.cursor.trim() : "";
    if (req.query.cursor !== undefined && !isValidRewardDisputeCursor(cursor)) {
      return fail(res, 400, "INVALID_DISPUTE_CURSOR", "The dispute page cursor is invalid.");
    }
    let query = adminDb.collection("reward_disputes").orderBy("createdAt", "desc").limit(pageSize + 1);
    if (cursor) {
      const cursorSnapshot = await adminDb.collection("reward_disputes").doc(cursor).get();
      if (!cursorSnapshot.exists) return fail(res, 400, "INVALID_DISPUTE_CURSOR", "The dispute page cursor is no longer available. Refresh the queue.");
      query = query.startAfter(cursorSnapshot);
    }
    const snapshot = await query.get();
    const hasMore = snapshot.size > pageSize;
    const pageDocs = hasMore ? snapshot.docs.slice(0, pageSize) : snapshot.docs;
    const rows = pageDocs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id, quizId: clean(data.quizId, 80), quizTitle: clean(data.quizTitle, 140),
        type: clean(data.type, 40), status: clean(data.status, 40), reason: clean(data.reason, 2000),
        submittedBy: clean(data.submittedBy, 128), attemptId: clean(data.attemptId, 100) || null,
        appealOf: clean(data.appealOf, 128) || null,
        evidenceReferences: Array.isArray(data.evidenceReferences) ? data.evidenceReferences.filter(isValidRewardEvidenceReference) : [],
        createdAtMs: data.createdAt?.toMillis?.() ?? 0,
        decision: data.decision ? {
          outcome: clean(data.decision.outcome, 40), note: clean(data.decision.note, 1000),
          reviewedBy: clean(data.decision.reviewedBy, 128), decidedAtMs: data.decision.decidedAt?.toMillis?.() ?? 0,
        } : null,
      };
    });
    return res.json({
      disputes: rows,
      scanned: rows.length,
      nextCursor: hasMore ? pageDocs[pageDocs.length - 1]?.id ?? null : null,
      scope: "CURRENT_PAGE_ONLY",
    });
  } catch (error) { next(error); }
});

rewardGovernanceRouter.patch("/admin/disputes/:disputeId/decision", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!isAdmin(req)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required to decide disputes.");
    const disputeId = clean(req.params.disputeId, 128);
    const outcome = clean(req.body?.outcome, 40) as typeof allowedDecisions[number];
    const note = clean(req.body?.note, 1000);
    if (!/^dispute_[a-f0-9]{48}$/.test(disputeId) || !allowedDecisions.includes(outcome) || note.length < 12) {
      return fail(res, 400, "INVALID_DISPUTE_DECISION", "Choose a decision and provide at least 12 characters explaining it.");
    }
    const disputeRef = adminDb.collection("reward_disputes").doc(disputeId);
    await adminDb.runTransaction(async (tx) => {
      const disputeSnapshot = await tx.get(disputeRef);
      if (!disputeSnapshot.exists) throw Object.assign(new Error("Dispute not found."), { status: 404, code: "DISPUTE_NOT_FOUND" });
      const dispute = disputeSnapshot.data()!;
      const quizRef = adminDb.collection("quizzes").doc(String(dispute.quizId ?? ""));
      const quizSnapshot = await tx.get(quizRef);
      if (!quizSnapshot.exists) throw Object.assign(new Error("The associated challenge no longer exists."), { status: 404, code: "CHALLENGE_NOT_FOUND" });
      const quiz = quizSnapshot.data()!;
      if (dispute.status !== "OPEN") throw Object.assign(new Error("This dispute has already been decided or is not open for review."), { status: 409, code: "DISPUTE_ALREADY_DECIDED" });
      let originalDecisionBy = "";
      if (dispute.appealOf) {
        const parentRef = adminDb.collection("reward_disputes").doc(String(dispute.appealOf));
        const parentSnapshot = await tx.get(parentRef);
        const parent = parentSnapshot.data();
        if (!parentSnapshot.exists || parent?.status !== "DECIDED"
          || parent?.appealOf || parent?.appealCaseId !== disputeId
          || parent?.quizId !== dispute.quizId
          || parent?.submittedBy !== dispute.submittedBy
          || parent?.type !== dispute.type) {
          throw Object.assign(new Error("The appeal is not linked to its original decided dispute."), {
            status: 409, code: "DISPUTE_APPEAL_LINK_INVALID",
          });
        }
        originalDecisionBy = clean(parent.decision?.reviewedBy, 128);
        if (!originalDecisionBy) {
          throw Object.assign(new Error("The original dispute decision-maker cannot be verified, so this appeal cannot be decided until the case is reconciled."), {
            status: 409, code: "DISPUTE_APPEAL_ORIGINAL_DECISION_MISSING",
          });
        }
      }
      if (!isIndependentDisputeReviewer({
        actorId: actor.uid, submittedBy: String(dispute.submittedBy ?? ""),
        creatorId: clean(quiz.creatorId, 128),
        reviewerId: clean(quiz.reviewerId, 128),
        moderatorId: clean(quiz.moderatorId, 128),
        originalDecisionBy,
      })) {
        throw Object.assign(new Error("A dispute must be decided by an administrator independent of the submitter, creator, assigned moderator, reviewer and original decision-maker on appeals."), { status: 403, code: "DISPUTE_REVIEW_CONFLICT" });
      }
      const decision = {
        outcome, note, reviewedBy: actor.uid, reviewedByName: actorName(req),
        decidedAt: FieldValue.serverTimestamp(),
      };
      tx.update(disputeRef, { status: "DECIDED", decision, updatedAt: FieldValue.serverTimestamp() });
      tx.create(disputeRef.collection("decisions").doc(randomUUID()), {
        ...decision, disputeId, immutable: true, createdAt: FieldValue.serverTimestamp(),
      });
      tx.create(adminDb.collection("audit_logs").doc(randomUUID()), audit(req, `CHALLENGE_DISPUTE_${outcome}`, disputeId,
        `Independent administrator decision for challenge ${dispute.quizId}: ${outcome}. ${note}`));
    });
    return res.json({ disputeId, status: "DECIDED", outcome, message: "The independent dispute decision and its audit history have been recorded." });
  } catch (error) { next(error); }
});

rewardGovernanceRouter.get("/admin/reward-obligations", async (req, res, next) => {
  try {
    if (!isAdmin(req)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required to monitor reward obligations.");
    const requestedLimit = Number.parseInt(String(req.query.limit ?? "100"), 10);
    const pageSize = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 100;
    const cursor = clean(req.query.cursor, 128);
    let query = adminDb.collection("quizzes").where("challengeType", "==", "REWARD")
      .orderBy(FieldPath.documentId()).limit(pageSize);
    if (cursor) query = query.startAfter(cursor);
    const challenges = await query.get();
    const nowMs = Date.now();
    const rows = (await Promise.all(challenges.docs.map(async (doc) => {
      const [payoutSnapshot, refundSnapshot, claimSnapshot, beneficiarySnapshot] = await Promise.all([
        adminDb.collection("reward_payouts").doc(`reward_payout_${doc.id}`).get(),
        adminDb.collection("reward_refunds").doc(doc.id).get(),
        adminDb.collection("reward_challenge_claims").doc(doc.id).get(),
        adminDb.collection("reward_payout_private").doc(doc.id).get(),
      ]);
      const quiz = doc.data();
      const candidates = [
        payoutSnapshot.exists ? { kind: "PAYOUT", data: payoutSnapshot.data()! } : null,
        refundSnapshot.exists ? { kind: "REFUND", data: refundSnapshot.data()! } : null,
        !payoutSnapshot.exists && !refundSnapshot.exists && claimSnapshot.data()?.confirmedWinnerUserId
          && String(claimSnapshot.data()?.status) === "CONFIRMED"
          ? {
            kind: "PAYOUT",
            data: {
              status: beneficiarySnapshot.data()?.verified === true ? "AWAITING_ADMIN_RELEASE" : "AWAITING_BENEFICIARY",
              amountMinor: claimSnapshot.data()?.amountMinor,
              currency: claimSnapshot.data()?.currency,
              confirmedAtMs: claimSnapshot.data()?.confirmedAtMs,
            },
          } : null,
      ].filter((item): item is { kind: string; data: FirebaseFirestore.DocumentData } => item !== null);
      return candidates.map(({ kind, data }) => {
        const status = clean(data.status, 40) || "UNKNOWN";
        const updatedAtMs = data.updatedAt?.toMillis?.() ?? data.createdAt?.toMillis?.() ?? (Number.isSafeInteger(data.confirmedAtMs) ? Number(data.confirmedAtMs) : 0);
        const ageMs = updatedAtMs > 0 ? Math.max(0, nowMs - updatedAtMs) : null;
        const classification = classifyRewardObligation({ kind: kind as "PAYOUT" | "REFUND", status, ageMs });
        if (!classification) return null;
        return {
          quizId: doc.id, title: clean(quiz.title, 140) || "Reward Challenge",
          kind, status, amountMinor: Number(data.amountMinor ?? 0), currency: clean(data.currency, 3) || "NGN",
          providerReferencePresent: Boolean(clean(data.providerReference ?? data.refundReference, 128)),
          updatedAtMs: updatedAtMs || null, ageHours: ageMs === null ? null : Math.floor(ageMs / 3_600_000),
          attention: classification.attention, guidance: classification.guidance,
        };
      });
    }))).flat().filter((row): row is NonNullable<typeof row> => row !== null);
    return res.json({
      rows, scanned: challenges.size,
      reconciliationCount: rows.filter((row) => row.attention === "RECONCILIATION_REQUIRED").length,
      olderThan24HoursCount: rows.filter((row) => row.attention === "OLDER_THAN_24_HOURS").length,
      followUpCount: rows.filter((row) => row.attention === "FOLLOW_UP").length,
      nextCursor: challenges.size === pageSize ? challenges.docs[challenges.docs.length - 1]?.id ?? null : null,
      scope: "CURRENT_PAGE_ONLY", slaPolicy: "ADVISORY_24_HOUR_AGE_INDICATOR_NOT_A_SETTLEMENT_SLA",
    });
  } catch (error) { next(error); }
});

rewardGovernanceRouter.get("/admin/audit-history", async (req, res, next) => {
  try {
    if (!isAdmin(req)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required to search audit history.");
    const requestedLimit = Number.parseInt(String(req.query.limit ?? "100"), 10);
    const pageSize = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 100;
    const cursor = clean(req.query.cursor, 128);
    let query = adminDb.collection("audit_logs").orderBy("createdAt", "desc").limit(pageSize);
    if (cursor) {
      const cursorSnapshot = await adminDb.collection("audit_logs").doc(cursor).get();
      if (cursorSnapshot.exists) query = query.startAfter(cursorSnapshot);
    }
    const snapshot = await query.get();
    const action = clean(req.query.action, 100).toLowerCase();
    const actorId = clean(req.query.actorId, 128);
    const targetId = clean(req.query.targetId, 128);
    const q = clean(req.query.q, 120).toLowerCase();
    const entries = snapshot.docs.map((doc) => ({ ...(doc.data() as AuditLogDocument), id: doc.id, createdAtMs: doc.data().createdAt?.toMillis?.() ?? 0 }))
      .filter((entry) => (!action || clean(entry.action, 100).toLowerCase().includes(action))
        && (!actorId || clean(entry.actorId, 128) === actorId)
        && (!targetId || clean(entry.targetId, 128) === targetId)
        && (!q || `${clean(entry.action, 100)} ${clean(entry.summary, 500)} ${clean(entry.actorName, 100)}`.toLowerCase().includes(q)));
    return res.json({
      entries, scanned: snapshot.size,
      nextCursor: snapshot.size === pageSize ? snapshot.docs[snapshot.docs.length - 1]?.id ?? null : null,
      scope: "CURRENT_PAGE_ONLY",
    });
  } catch (error) { next(error); }
});
