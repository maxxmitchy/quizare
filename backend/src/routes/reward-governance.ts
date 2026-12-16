import { randomUUID } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { FieldPath, FieldValue } from "firebase-admin/firestore";
import { adminDb } from "../firebase.js";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import { buildRewardDisputeDocumentId, classifyRewardObligation, isIndependentDisputeReviewer, isValidRewardDisputeCursor, isValidRewardEvidenceReference } from "../domain/reward-governance.js";
import { readInBatches } from "../domain/firestore-queries.js";
import { FirestoreResultDisputeRepository } from "../repositories/firestore-result-dispute.repository.js";
import { ResultDisputeService } from "../services/result-dispute.service.js";

export const rewardGovernanceRouter = Router();
const disputeService = new ResultDisputeService(new FirestoreResultDisputeRepository());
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


/**
 * Dispute records preserve participant statements and opaque evidence references.
 * Evidence files themselves must live in an approved private storage system; this
 * API deliberately does not accept arbitrary URLs or file bytes.
 */
rewardGovernanceRouter.post("/quizzes/:quizId/disputes", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const quizId = clean(req.params.quizId, 80);
    const type = clean(req.body?.type, 40) as import("../repositories/result-dispute.repository.js").ResultDisputeType;
    const reason = clean(req.body?.reason, 2000);
    const attemptId = clean(req.body?.attemptId, 100);
    const appealOf = clean(req.body?.appealOf, 128);
    if (req.body?.evidenceReferences !== undefined && !Array.isArray(req.body.evidenceReferences)) {
      throw Object.assign(new Error("Provide up to five valid opaque evidence references. URLs and file contents are not accepted."), {
        status: 400, code: "INVALID_EVIDENCE_REFERENCE",
      });
    }
    const evidenceReferences = Array.isArray(req.body?.evidenceReferences) ? req.body.evidenceReferences : [];
    const result = await disputeService.submit({
      quizId, submittedBy: uid, type, reason, evidenceReferences,
      submittedByName: clean(req.firebaseUser?.name, 100) || "QUIZARE member",
      ...(attemptId ? { attemptId } : {}), ...(appealOf ? { appealOf } : {}),
    });
    return res.status(201).json({
      dispute: { id: result.dispute.id, quizId, type, status: "OPEN" },
      message: "Your dispute has been recorded for independent review.",
    });
  } catch (error) { next(error); }
});

rewardGovernanceRouter.get("/quizzes/:quizId/disputes/mine", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const quizId = clean(req.params.quizId, 80);
    const disputes = await disputeService.listMine(quizId, uid);
    return res.json({ disputes: disputes.map((item) => ({
      id: item.id, quizId, type: item.type, status: item.status, reason: item.reason,
      appealOf: item.appealOf, appealSubmittedAtMs: item.appealSubmittedAtMs,
      createdAtMs: item.createdAtMs, evidenceReferences: item.evidenceReferences,
      decision: item.decision ? {
        outcome: item.decision.outcome, note: item.decision.note,
        decidedAtMs: item.decision.decidedAtMs,
      } : null,
    })) });
  } catch (error) { next(error); }
});

rewardGovernanceRouter.get("/admin/disputes", async (req, res, next) => {
  try {
    const requestedLimit = Number.parseInt(String(req.query.limit ?? "50"), 10);
    const pageSize = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 50;
    if (req.query.cursor !== undefined && typeof req.query.cursor !== "string") {
      throw Object.assign(new Error("The dispute page cursor is invalid."), { status: 400, code: "INVALID_DISPUTE_CURSOR" });
    }
    const cursor = typeof req.query.cursor === "string" ? req.query.cursor.trim() : undefined;
    const page = await disputeService.listForReview({
      isAdministrator: isAdmin(req), isVerifiedEmail: true,
    }, pageSize, cursor);
    return res.json({
      disputes: page.disputes.map((item) => ({
        id: item.id, quizId: item.quizId, quizTitle: item.quizTitle ?? "", type: item.type, status: item.status,
        reason: item.reason, submittedBy: item.submittedBy, attemptId: item.attemptId,
        appealOf: item.appealOf, evidenceReferences: item.evidenceReferences,
        createdAtMs: item.createdAtMs, decision: item.decision ? {
          outcome: item.decision.outcome, note: item.decision.note,
          reviewedBy: item.decision.reviewedBy, decidedAtMs: item.decision.decidedAtMs,
        } : null,
      })),
      scanned: page.disputes.length, nextCursor: page.nextCursor, scope: "CURRENT_PAGE_ONLY",
    });
  } catch (error) { next(error); }
});

rewardGovernanceRouter.patch("/admin/disputes/:disputeId/decision", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    const disputeId = clean(req.params.disputeId, 128);
    const outcome = clean(req.body?.outcome, 40) as import("../repositories/result-dispute.repository.js").ResultDisputeOutcome;
    const note = clean(req.body?.note, 1000);
    await disputeService.decide({
      disputeId, actorId: actor.uid, actorName: actorName(req), outcome, note,
    }, { isAdministrator: isAdmin(req), isVerifiedEmail: true });
    return res.json({
      disputeId, status: "DECIDED", outcome,
      message: "The independent dispute decision and its audit history have been recorded.",
    });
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
    const challengeDocs = challenges.docs;
    const [payoutSnapshots, refundSnapshots, claimSnapshots] = challengeDocs.length
      ? await Promise.all([
          readInBatches(challengeDocs.map((doc) => adminDb.collection("reward_payouts").doc(`reward_payout_${doc.id}`)), (refs) => adminDb.getAll(...refs), 100),
          readInBatches(challengeDocs.map((doc) => adminDb.collection("reward_refunds").doc(doc.id)), (refs) => adminDb.getAll(...refs), 100),
          readInBatches(challengeDocs.map((doc) => adminDb.collection("reward_challenge_claims").doc(doc.id)), (refs) => adminDb.getAll(...refs), 100),
        ])
      : [[], [], []];
    const beneficiaryQuizIds = challengeDocs
      .filter((_doc, index) => {
        const payoutSnapshot = payoutSnapshots[index]!;
        const refundSnapshot = refundSnapshots[index]!;
        const claimSnapshot = claimSnapshots[index]!;
        return !payoutSnapshot.exists
          && !refundSnapshot.exists
          && Boolean(claimSnapshot.data()?.confirmedWinnerUserId)
          && String(claimSnapshot.data()?.status) === "CONFIRMED";
      })
      .map((doc) => doc.id);
    const beneficiarySnapshots = beneficiaryQuizIds.length
      ? await readInBatches(
          beneficiaryQuizIds.map((quizId) => adminDb.collection("reward_payout_private").doc(quizId)),
          (refs) => adminDb.getAll(...refs),
          100,
        )
      : [];
    const beneficiaryByQuizId = new Map(beneficiaryQuizIds.map((quizId, index) => [quizId, beneficiarySnapshots[index]]));
    const rows = challengeDocs.map((doc, index) => {
      const payoutSnapshot = payoutSnapshots[index]!;
      const refundSnapshot = refundSnapshots[index]!;
      const claimSnapshot = claimSnapshots[index]!;
      const beneficiarySnapshot = beneficiaryByQuizId.get(doc.id);
      const quiz = doc.data();
      const candidates = [
        payoutSnapshot.exists ? { kind: "PAYOUT", data: payoutSnapshot.data()! } : null,
        refundSnapshot.exists ? { kind: "REFUND", data: refundSnapshot.data()! } : null,
        !payoutSnapshot.exists && !refundSnapshot.exists && claimSnapshot.data()?.confirmedWinnerUserId
          && String(claimSnapshot.data()?.status) === "CONFIRMED"
          ? {
            kind: "PAYOUT",
            data: {
              status: beneficiarySnapshot?.data()?.verified === true ? "AWAITING_ADMIN_RELEASE" : "AWAITING_BENEFICIARY",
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
    }).flat().filter((row): row is NonNullable<typeof row> => row !== null);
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
