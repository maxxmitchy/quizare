import { randomUUID } from "node:crypto";
import { Router } from "express";
import { FieldPath, FieldValue } from "firebase-admin/firestore";
import { adminDb } from "../firebase.js";
import {
  acknowledgeRewardRefund,
  confirmRewardRefundWithEvidence,
  createRewardRefundIntent,
  markRewardRefundOutcomeUnknown,
  prepareRewardRefund,
  type RewardFundingLedgerRecord,
  type RewardRefundLedgerRecord,
} from "../domain/reward-finance.js";
import type { RewardClaim } from "../domain/reward-challenges.js";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import { TransactPaySandboxClient } from "../integrations/transactpay-sandbox-client.js";
import { emitRewardReconciliationEvent } from "../observability/operational-events.js";
import { readInBatches } from "../domain/firestore-queries.js";

export const rewardRefundRouter = Router();
rewardRefundRouter.use("/admin", requireAuth, requireVerifiedEmail);

const fail = (res: import("express").Response, status: number, code: string, message: string) =>
  res.status(status).json({ error: { code, message } });
const clean = (value: unknown, max = 180) => typeof value === "string" ? value.trim().slice(0, max) : "";
const validId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const isAdmin = (req: import("express").Request) => {
  const user = req.firebaseUser;
  const roles = Array.isArray(user?.roles) ? user.roles : [];
  return user?.admin === true || roles.includes("ADMIN");
};
const quizRef = (id: string) => adminDb.collection("quizzes").doc(id);
const fundingRef = (id: string) => adminDb.collection("reward_funding").doc(id);
const claimRef = (id: string) => adminDb.collection("reward_challenge_claims").doc(id);
const refundRef = (id: string) => adminDb.collection("reward_refunds").doc(id);
const audit = (uid: string, action: string, quizId: string, summary: string) => ({
  actorId: uid, action, targetId: quizId, summary, createdAt: FieldValue.serverTimestamp(),
});

const sandboxClient = () => {
  if (process.env.TRANSACTPAY_ENABLED !== "true" || (process.env.TRANSACTPAY_MODE ?? "sandbox") !== "sandbox") {
    throw Object.assign(new Error("Reward refunds are not enabled."), { status: 503, code: "REWARD_REFUND_DISABLED" });
  }
  if (!clean(process.env.TRANSACTPAY_SECRET_KEY, 500) || !clean(process.env.TRANSACTPAY_PUBLIC_KEY, 500)) {
    throw Object.assign(new Error("TransactPay sandbox public and secret keys are not configured for refunds."), { status: 503, code: "REWARD_REFUND_NOT_CONFIGURED" });
  }
  return new TransactPaySandboxClient(process.env);
};

rewardRefundRouter.post("/admin/reward-challenges/expire-sweep", async (req, res, next) => {
  try {
    if (!isAdmin(req)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required to expire Reward Challenges.");
    const uid = req.firebaseUser!.uid;
    const nowMs = Date.now();
    const requestedLimit = Number.parseInt(String(req.query.limit ?? "100"), 10);
    const pageSize = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 100;
    const cursor = clean(req.query.cursor, 128);
    let challengeQuery = adminDb.collection("quizzes").where("challengeType", "==", "REWARD")
      .orderBy(FieldPath.documentId()).limit(pageSize);
    if (cursor) challengeQuery = challengeQuery.startAfter(cursor);
    const challenges = await challengeQuery.get();
    let expired = 0;
    let waitingForScoring = 0;
    let protectedClaims = 0;
    for (const snapshot of challenges.docs) {
      const preQuiz = snapshot.data();
      const preReward = preQuiz.rewardChallenge ?? {};
      if (preQuiz.status === "SUSPENDED"
        || !["LIVE", "WINNER_PENDING_VERIFICATION"].includes(String(preReward.status))
        || !Number.isSafeInteger(preReward.endsAtMs) || preReward.endsAtMs < 1 || nowMs <= preReward.endsAtMs
        || preReward.fundingStatus !== "VERIFIED") {
        continue;
      }
      const ref = quizRef(snapshot.id);
      const result = await adminDb.runTransaction(async (tx) => {
        const [freshQuiz, claimSnapshot, fundingSnapshot, candidateSnapshot] = await Promise.all([
          tx.get(ref), tx.get(claimRef(snapshot.id)), tx.get(fundingRef(snapshot.id)),
          tx.get(claimRef(snapshot.id).collection("candidates").limit(451)),
        ]);
        if (!freshQuiz.exists || freshQuiz.data()?.challengeType !== "REWARD") return "SKIPPED";
        const quiz = freshQuiz.data()!;
        if (quiz.status === "SUSPENDED") return "SKIPPED";
        const reward = quiz.rewardChallenge ?? {};
        const endsAtMs = reward.endsAtMs;
        const rewardAmountMinor = reward.amountMinor;
        if (!["LIVE", "WINNER_PENDING_VERIFICATION"].includes(String(reward.status))
          || !Number.isSafeInteger(endsAtMs) || endsAtMs < 1 || nowMs <= endsAtMs
          || !Number.isSafeInteger(rewardAmountMinor) || rewardAmountMinor <= 0
          || String(reward.currency ?? "").toUpperCase() !== "NGN"
          || reward.fundingStatus !== "VERIFIED" || fundingSnapshot.data()?.status !== "VERIFIED"
          || fundingSnapshot.data()?.provider !== "TRANSACTPAY"
          || fundingSnapshot.data()?.amountMinor !== rewardAmountMinor
          || String(fundingSnapshot.data()?.currency ?? "").toUpperCase() !== "NGN") return "SKIPPED";
        const claim = claimSnapshot.exists ? claimSnapshot.data() as RewardClaim : null;
        const candidateHistoryTruncated = candidateSnapshot.size > 450;
        const unresolvedCandidates = candidateSnapshot.docs.some((candidate) => candidate.data().reviewStatus !== "DISQUALIFIED");
        if ((!claimSnapshot.exists && !candidateSnapshot.empty)
          || (reward.status === "WINNER_PENDING_VERIFICATION" && !claimSnapshot.exists)
          || (claim?.status === "OPEN" && (candidateHistoryTruncated || unresolvedCandidates))) {
          if (quiz.status !== "COMPLETED") {
            tx.update(ref, { status: "COMPLETED", updatedAt: FieldValue.serverTimestamp(), updatedAtMs: nowMs });
            tx.create(adminDb.collection("audit_logs").doc(randomUUID()), audit(uid, "REWARD_CHALLENGE_CLOSED_FOR_CANDIDATE_RECONCILIATION", snapshot.id,
              "Participation closed after expiry, but unresolved perfect-score candidate history or claim state requires reconciliation before any refund."));
          }
          return "PROTECTED";
        }
        const accepted = reward.acceptedSubmissionCount;
        const scored = reward.scoredSubmissionCount;
        if (!Number.isSafeInteger(accepted) || !Number.isSafeInteger(scored) || accepted < 0 || scored < 0 || scored > accepted) return "SKIPPED";
        if (accepted !== scored) return "SCORING";
        if (claim && claim.status !== "OPEN") {
          if (quiz.status !== "COMPLETED") {
            tx.update(ref, { status: "COMPLETED", updatedAt: FieldValue.serverTimestamp(), updatedAtMs: nowMs });
            tx.create(adminDb.collection("audit_logs").doc(randomUUID()), audit(uid, "REWARD_CHALLENGE_CLOSED_PENDING_WINNER_REVIEW", snapshot.id,
              "Participation closed after expiry while a provisional or otherwise protected reward claim remains under review."));
          }
          return "PROTECTED";
        }
        if (!claimSnapshot.exists) {
          tx.create(claimRef(snapshot.id), {
            quizId: snapshot.id, amountMinor: rewardAmountMinor,
            currency: String(reward.currency ?? "NGN"), status: "OPEN",
            provisionalWinnerUserId: null, provisionalWinnerAttemptId: null,
            confirmedWinnerUserId: null, confirmedWinnerAttemptId: null,
            reservedAtMs: null, confirmedAtMs: null,
          } satisfies RewardClaim);
        }
        tx.update(ref, {
          status: "COMPLETED",
          "rewardChallenge.status": "EXPIRED",
          "rewardChallenge.expiredAt": FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
          updatedAtMs: nowMs,
        });
        tx.create(adminDb.collection("audit_logs").doc(randomUUID()), audit(uid, "REWARD_CHALLENGE_EXPIRED_NO_WINNER", snapshot.id,
          "Reward Challenge expired after all accepted submissions were scored with no eligible winner claim."));
        return "EXPIRED";
      });
      if (result === "EXPIRED") expired += 1;
      if (result === "SCORING") waitingForScoring += 1;
      if (result === "PROTECTED") protectedClaims += 1;
    }
    return res.json({ scanned: challenges.size, expired, waitingForScoring, protectedClaims,
      nextCursor: challenges.size === pageSize ? challenges.docs[challenges.docs.length - 1]?.id ?? null : null,
      message: "Only past-expiry, fully scored, funded challenges with no reserved or confirmed winner were expired." });
  } catch (error) { next(error); }
});

rewardRefundRouter.get("/admin/reward-refunds", async (req, res, next) => {
  try {
    if (!isAdmin(req)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required to view Reward Challenge refunds.");
    const requestedLimit = Number.parseInt(String(req.query.limit ?? "100"), 10);
    const pageSize = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 100;
    const cursor = clean(req.query.cursor, 128);
    let challengeQuery = adminDb.collection("quizzes").where("challengeType", "==", "REWARD")
      .orderBy(FieldPath.documentId()).limit(pageSize);
    if (cursor) challengeQuery = challengeQuery.startAfter(cursor);
    const challenges = await challengeQuery.get();
    const challengeDocs = challenges.docs;
    const [claimSnapshots, fundingSnapshots, refundSnapshots] = challengeDocs.length
      ? await Promise.all([
          readInBatches(challengeDocs.map((snapshot) => claimRef(snapshot.id)), (refs) => adminDb.getAll(...refs), 100),
          readInBatches(challengeDocs.map((snapshot) => fundingRef(snapshot.id)), (refs) => adminDb.getAll(...refs), 100),
          readInBatches(challengeDocs.map((snapshot) => refundRef(snapshot.id)), (refs) => adminDb.getAll(...refs), 100),
        ])
      : [[], [], []];
    const nowMs = Date.now();
    const rows = challengeDocs.map((snapshot, index) => {
      const claimSnapshot = claimSnapshots[index]!;
      const fundingSnapshot = fundingSnapshots[index]!;
      const refundSnapshot = refundSnapshots[index]!;
      const quiz = snapshot.data();
      const funding = fundingSnapshot.data();
      const refund = refundSnapshot.data();
      const claim = claimSnapshot.data();
      const eligible = quiz.status === "COMPLETED" && quiz.rewardChallenge?.status === "EXPIRED"
        && funding?.status === "VERIFIED" && funding.provider === "TRANSACTPAY"
        && quiz.rewardChallenge?.fundingStatus === "VERIFIED"
        && Number(funding.amountMinor) === Number(quiz.rewardChallenge?.amountMinor)
        && String(funding.currency ?? "").toUpperCase() === "NGN"
        && String(quiz.rewardChallenge?.currency ?? "").toUpperCase() === "NGN"
        && (!claim || claim.status === "OPEN")
        && Number.isSafeInteger(quiz.rewardChallenge?.acceptedSubmissionCount)
        && Number.isSafeInteger(quiz.rewardChallenge?.scoredSubmissionCount)
        && Number(quiz.rewardChallenge?.acceptedSubmissionCount) >= 0
        && Number(quiz.rewardChallenge?.scoredSubmissionCount) >= 0
        && Number(quiz.rewardChallenge?.acceptedSubmissionCount) === Number(quiz.rewardChallenge?.scoredSubmissionCount)
        && Number.isSafeInteger(Number(quiz.rewardChallenge?.endsAtMs ?? 0))
        && Number(quiz.rewardChallenge?.endsAtMs ?? 0) > 0
        && nowMs > Number(quiz.rewardChallenge?.endsAtMs ?? Number.MAX_SAFE_INTEGER);
      if (!eligible && !refund) return null;
      return {
        quizId: snapshot.id, title: clean(quiz.title, 140) || "Reward Challenge",
        rewardStatus: clean(quiz.rewardChallenge?.status, 40),
        fundingStatus: clean(funding?.status, 40),
        amountMinor: Number(funding?.amountMinor ?? quiz.rewardChallenge?.amountMinor ?? 0),
        currency: clean(funding?.currency ?? quiz.rewardChallenge?.currency, 3),
        eligible,
        refund: refund ? {
          status: clean(refund.status, 40),
          refundReference: clean(refund.refundReference, 128) || null,
          requestedBy: clean(refund.requestedBy, 128),
          reconciliationRequestedBy: clean(refund.reconciliationRequestedBy, 128) || null,
          reconciliationNote: clean(refund.reconciliationNote, 500) || null,
          reconciliationEvidenceReference: clean(refund.reconciliationEvidenceReference, 128) || null,
          confirmedBy: clean(refund.confirmedBy, 128) || null,
        } : null,
      };
    });
    return res.json({ refunds: rows.filter((item): item is NonNullable<typeof item> => item !== null),
      nextCursor: challenges.size === pageSize ? challenges.docs[challenges.docs.length - 1]?.id ?? null : null });
  } catch (error) { next(error); }
});

rewardRefundRouter.post("/admin/quizzes/:quizId/reward-refund/release", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const quizId = clean(req.params.quizId, 80);
    const reason = clean(req.body?.reason, 500);
    if (!isAdmin(req)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator approval is required to release a Reward Challenge refund.");
    if (reason.length < 8) return fail(res, 400, "REFUND_RELEASE_REASON_REQUIRED", "Provide an explanation of at least eight characters before requesting a refund.");
    if (!validId(quizId)) return fail(res, 400, "INVALID_QUIZ_REFERENCE", "A valid challenge reference is required.");
    let client: TransactPaySandboxClient;
    try { client = sandboxClient(); }
    catch (error) {
      const typed = error as { status?: number; code?: string; message?: string };
      return fail(res, typed.status ?? 503, typed.code ?? "REWARD_REFUND_UNAVAILABLE", typed.message ?? "Reward refund is unavailable.");
    }

    const prepared = await adminDb.runTransaction(async (tx) => {
      const [quizSnapshot, claimSnapshot, fundingSnapshot, refundSnapshot] = await Promise.all([
        tx.get(quizRef(quizId)), tx.get(claimRef(quizId)),
        tx.get(fundingRef(quizId)), tx.get(refundRef(quizId)),
      ]);
      if (!quizSnapshot.exists || quizSnapshot.data()?.challengeType !== "REWARD") {
        throw Object.assign(new Error("Reward Challenge not found."), { status: 404, code: "REWARD_CHALLENGE_NOT_FOUND" });
      }
      const quiz = quizSnapshot.data()!;
      if (quiz.creatorId === uid) throw Object.assign(new Error("An administrator who created this Reward Challenge cannot request its refund."), { status: 403, code: "REFUND_CONFLICT_OF_INTEREST" });
      if (refundSnapshot.exists) return { existing: true as const, data: refundSnapshot.data()! };
      const funding = fundingSnapshot.data() as RewardFundingLedgerRecord | undefined;
      const claim = claimSnapshot.data() as RewardClaim | undefined;
      if (!funding || funding.status !== "VERIFIED" || funding.provider !== "TRANSACTPAY"
        || quiz.rewardChallenge?.fundingStatus !== "VERIFIED"
        || !funding.providerReference || !Number.isSafeInteger(funding.amountMinor)
        || funding.amountMinor !== Number(quiz.rewardChallenge?.amountMinor)
        || funding.currency !== "NGN" || String(quiz.rewardChallenge?.currency).toUpperCase() !== "NGN") {
        throw Object.assign(new Error("Exact verified TransactPay funding is required before a refund can be prepared."), { status: 409, code: "REWARD_FUNDING_NOT_REFUNDABLE" });
      }
      const claimStatus = claim ? String(claim.status ?? "") : "OPEN";
      if (quiz.status !== "COMPLETED") throw Object.assign(new Error("The parent challenge must be completed before a no-winner refund can be released."), { status: 409, code: "REWARD_CHALLENGE_NOT_COMPLETED" });
      const eligibility = {
        challengeStatus: String(quiz.rewardChallenge?.status ?? ""),
        fundingStatus: String(funding.status),
        claimStatus,
        acceptedSubmissionCount: Number(quiz.rewardChallenge?.acceptedSubmissionCount),
        scoredSubmissionCount: Number(quiz.rewardChallenge?.scoredSubmissionCount),
        nowMs: Date.now(),
        endsAtMs: Number(quiz.rewardChallenge?.endsAtMs),
      };
      const preparedFunding = prepareRewardRefund({
        record: funding, challengeStatus: eligibility.challengeStatus,
        claimStatus, acceptedSubmissionCount: eligibility.acceptedSubmissionCount,
        scoredSubmissionCount: eligibility.scoredSubmissionCount,
        nowMs: eligibility.nowMs, endsAtMs: eligibility.endsAtMs,
      });
      if (!preparedFunding.ok) {
        throw Object.assign(new Error(preparedFunding.message), { status: 409, code: preparedFunding.code });
      }
      const intent = createRewardRefundIntent({
        quizId, creatorId: String(quiz.creatorId ?? ""), provider: "TRANSACTPAY",
        originalProviderReference: funding.providerReference,
        amountMinor: funding.amountMinor, currency: funding.currency,
        requestedBy: uid, nowMs: eligibility.nowMs, eligibility,
      });
      if (!intent.ok) throw Object.assign(new Error(intent.message), { status: 409, code: intent.code });
      tx.create(refundRef(quizId), {
        ...intent.value, requestReason: reason, createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.update(fundingRef(quizId), { ...preparedFunding.value, updatedAt: FieldValue.serverTimestamp() });
      tx.update(quizRef(quizId), {
        "rewardChallenge.status": "REFUND_PENDING",
        "rewardChallenge.fundingStatus": "REFUND_PENDING",
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(adminDb.collection("audit_logs").doc(randomUUID()), audit(uid, "REWARD_REFUND_REQUESTED", quizId,
        `Administrator requested a full NGN reward refund of ${funding.amountMinor} minor units. Reason: ${reason}`));
      return { existing: false as const, data: intent.value };
    });

    if (prepared.existing) return res.status(200).json({
      refund: { status: clean(prepared.data.status, 40), amountMinor: Number(prepared.data.amountMinor ?? 0) },
      duplicate: true,
      message: "A refund intent already exists. Do not submit another provider refund request; reconcile the existing reference.",
    });

    try {
      const result = await client.requestRefund({
        originalProviderReference: prepared.data.originalProviderReference,
        amountMinor: prepared.data.amountMinor, currency: "NGN",
        reason: `Reward Challenge ${quizId} expired without an eligible winner`,
      });
      const acknowledged = acknowledgeRewardRefund(prepared.data as RewardRefundLedgerRecord, {
        originalProviderReference: result.originalProviderReference,
        refundReference: result.refundReference, nowMs: Date.now(),
      });
      if (!acknowledged.ok) throw new Error(acknowledged.message);
      await refundRef(quizId).update({
        ...acknowledged.value, updatedAt: FieldValue.serverTimestamp(),
      });
      await adminDb.collection("audit_logs").doc(randomUUID()).set(audit(uid, "REWARD_REFUND_PROVIDER_ACKNOWLEDGED", quizId,
        "TransactPay acknowledged the refund request; settlement remains pending external confirmation."));
      return res.status(202).json({
        refund: { status: "REFUND_PENDING", amountMinor: prepared.data.amountMinor, refundReference: result.refundReference },
        message: "TransactPay acknowledged the refund request. This is not confirmation that the creator has been refunded.",
      });
    } catch {
      const outcome = await adminDb.runTransaction(async (tx) => {
        const [currentRefund, currentFunding, currentQuiz] = await Promise.all([
          tx.get(refundRef(quizId)), tx.get(fundingRef(quizId)), tx.get(quizRef(quizId)),
        ]);
        if (!currentRefund.exists || !currentFunding.exists || !currentQuiz.exists) {
          throw new Error("The persisted refund obligation changed during provider submission.");
        }
        const refund = currentRefund.data() as RewardRefundLedgerRecord;
        if (refund.status === "REFUNDED") return { status: "REFUNDED", changed: false };
        const uncertain = markRewardRefundOutcomeUnknown(refund);
        tx.update(currentRefund.ref, { ...uncertain, updatedAt: FieldValue.serverTimestamp() });
        tx.update(currentFunding.ref, { status: "RECONCILIATION_REQUIRED", updatedAt: FieldValue.serverTimestamp() });
        tx.update(currentQuiz.ref, { "rewardChallenge.fundingStatus": "RECONCILIATION_REQUIRED", updatedAt: FieldValue.serverTimestamp() });
        tx.create(adminDb.collection("audit_logs").doc(randomUUID()), audit(uid, "REWARD_REFUND_OUTCOME_UNKNOWN", quizId,
          "TransactPay refund submission outcome was uncertain. The existing intent was locked for reconciliation; no retry was issued."));
        return { status: uncertain.status, changed: true };
      });
      if (outcome.changed) {
        emitRewardReconciliationEvent({ subsystem: "REFUND", quizId, reasonCode: "REFUND_SUBMISSION_OUTCOME_UNKNOWN" });
      }
      return res.status(202).json({
        refund: { status: outcome.status, amountMinor: prepared.data.amountMinor },
        duplicate: !outcome.changed,
        message: outcome.status === "REFUNDED" ? "The refund has already been independently confirmed."
          : "The refund outcome is uncertain. Do not retry the provider request; reconcile the original refund in TransactPay first.",
      });
    }
  } catch (error) { next(error); }
});

rewardRefundRouter.post("/admin/quizzes/:quizId/reward-refund/confirm", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const quizId = clean(req.params.quizId, 80);
    const evidenceReference = clean(req.body?.evidenceReference, 128);
    const note = clean(req.body?.note, 500);
    if (!isAdmin(req)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required to confirm a refund.");
    if (!validId(quizId)) return fail(res, 400, "INVALID_QUIZ_REFERENCE", "A valid challenge reference is required.");
    const result = await adminDb.runTransaction(async (tx) => {
      const [refundSnapshot, fundingSnapshot, quizSnapshot] = await Promise.all([
        tx.get(refundRef(quizId)), tx.get(fundingRef(quizId)), tx.get(quizRef(quizId)),
      ]);
      if (!refundSnapshot.exists || !fundingSnapshot.exists || !quizSnapshot.exists) {
        throw Object.assign(new Error("The refund records could not be found."), { status: 404, code: "REWARD_REFUND_NOT_FOUND" });
      }
      const refund = refundSnapshot.data() as RewardRefundLedgerRecord;
      const funding = fundingSnapshot.data()!;
      const quiz = quizSnapshot.data()!;
      if (quiz.creatorId === uid) throw Object.assign(new Error("A challenge creator cannot independently confirm their own reward refund."), { status: 403, code: "REFUND_CONFLICT_OF_INTEREST" });
      if (refund.status === "REFUNDED") return { duplicate: true, refund };
      if (quiz.challengeType !== "REWARD" || quiz.status !== "COMPLETED" || refund.quizId !== quizId
        || refund.provider !== "TRANSACTPAY" || funding.provider !== "TRANSACTPAY"
        || !["REFUND_PENDING", "RECONCILIATION_REQUIRED"].includes(String(funding.status))
        || funding.status !== quiz.rewardChallenge?.fundingStatus
        || funding.providerReference !== refund.originalProviderReference
        || Number(funding.amountMinor) !== refund.amountMinor
        || funding.currency !== refund.currency
        || quiz.rewardChallenge?.status !== "REFUND_PENDING") {
        throw Object.assign(new Error("The refund, funding and challenge records do not reconcile to the same pending obligation."), { status: 409, code: "REWARD_REFUND_RECORD_MISMATCH" });
      }
      const confirmed = confirmRewardRefundWithEvidence(refund, {
        administratorId: uid, evidenceReference, note, nowMs: Date.now(),
      });
      if (!confirmed.ok) throw Object.assign(new Error(confirmed.message), { status: 409, code: confirmed.code });
      tx.update(refundSnapshot.ref, { ...confirmed.value, updatedAt: FieldValue.serverTimestamp() });
      tx.update(fundingSnapshot.ref, { status: "REFUNDED", refundedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      tx.update(quizSnapshot.ref, {
        "rewardChallenge.status": "REFUNDED",
        "rewardChallenge.fundingStatus": "REFUNDED",
        "rewardChallenge.refundedAt": FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(adminDb.collection("audit_logs").doc(randomUUID()), audit(uid, "REWARD_REFUND_CONFIRMED", quizId,
        `A second administrator confirmed refund settlement using provider evidence ${evidenceReference}: ${note}`));
      return { duplicate: false, refund: confirmed.value };
    });
    return res.json({
      status: "REFUNDED", duplicate: result.duplicate,
      message: result.duplicate ? "This refund was already confirmed." : "Refund settlement recorded after independent administrator evidence review.",
    });
  } catch (error) { next(error); }
});
