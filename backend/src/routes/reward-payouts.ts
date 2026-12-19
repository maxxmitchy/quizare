import { randomUUID } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { FieldPath, FieldValue } from "firebase-admin/firestore";
import { adminDb } from "../firebase.js";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import { applyRewardPayoutStatusLookup, prepareRewardPayout } from "../domain/reward-finance.js";
import type { RewardClaim } from "../domain/reward-challenges.js";
import { TransactPaySandboxClient } from "../integrations/transactpay-sandbox-client.js";
import { emitRewardReconciliationEvent } from "../observability/operational-events.js";
import { readInBatches } from "../domain/firestore-queries.js";

export const rewardPayoutRouter = Router();
rewardPayoutRouter.use(["/admin", "/quizzes"], requireAuth, requireVerifiedEmail);

const fail = (res: Response, status: number, code: string, message: string) =>
  res.status(status).json({ error: { code, message } });
const clean = (value: unknown, max = 180) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";
const validId = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(value);
const isAdmin = (req: Request) => {
  const user = req.firebaseUser;
  const roles = Array.isArray(user?.roles) ? user.roles : [];
  return user?.admin === true || roles.includes("ADMIN");
};
const sandboxClient = () => {
  if (process.env.TRANSACTPAY_ENABLED !== "true" || (process.env.TRANSACTPAY_MODE ?? "sandbox") !== "sandbox") {
    throw Object.assign(new Error("Reward payouts are not enabled."), { status: 503, code: "REWARD_PAYOUT_DISABLED" });
  }
  if (!clean(process.env.TRANSACTPAY_PUBLIC_KEY, 500)
    || !clean(process.env.TRANSACTPAY_SECRET_KEY, 500)
    || !clean(process.env.TRANSACTPAY_ENCRYPTION_PUBLIC_KEY, 8_000)) {
    throw Object.assign(new Error("TransactPay sandbox payout credentials are not configured."), { status: 503, code: "REWARD_PAYOUT_NOT_CONFIGURED" });
  }
  return new TransactPaySandboxClient(process.env);
};
const payoutRef = (quizId: string) => adminDb.collection("reward_payouts").doc(`reward_payout_${quizId}`);
const privateBeneficiaryRef = (quizId: string) => adminDb.collection("reward_payout_private").doc(quizId);
const audit = (uid: string, action: string, quizId: string, summary: string) => ({
  actorId: uid, action, targetId: quizId, summary,
  createdAt: FieldValue.serverTimestamp(),
});


rewardPayoutRouter.get("/admin/reward-payouts", async (req, res, next) => {
  try {
    if (!isAdmin(req)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required to view the Reward Challenge payout queue.");
    const requestedLimit = Number.parseInt(String(req.query.limit ?? "100"), 10);
    const pageSize = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 100;
    const cursor = clean(req.query.cursor, 128);
    let challengeQuery = adminDb.collection("quizzes").where("challengeType", "==", "REWARD")
      .orderBy(FieldPath.documentId()).limit(pageSize);
    if (cursor) challengeQuery = challengeQuery.startAfter(cursor);
    const challenges = await challengeQuery.get();
    const challengeDocs = challenges.docs;
    const claimSnapshots = challengeDocs.length
      ? await readInBatches(
          challengeDocs.map((quizDoc) => adminDb.collection("reward_challenge_claims").doc(quizDoc.id)),
          (refs) => adminDb.getAll(...refs),
          100,
        )
      : [];
    const eligibleEntries = challengeDocs
      .map((quizDoc, index) => ({ quizDoc, claim: claimSnapshots[index]?.data() as RewardClaim | undefined }))
      .filter((entry): entry is { quizDoc: FirebaseFirestore.QueryDocumentSnapshot; claim: RewardClaim & { confirmedWinnerUserId: string } } =>
        Boolean(entry.claim?.confirmedWinnerUserId && ["CONFIRMED", "SETTLED"].includes(entry.claim.status)));
    const winnerIds = [...new Set(eligibleEntries.map((entry) => entry.claim.confirmedWinnerUserId))];
    const [fundingSnapshots, beneficiarySnapshots, payoutSnapshots, winnerSnapshots] = eligibleEntries.length
      ? await Promise.all([
          readInBatches(eligibleEntries.map(({ quizDoc }) => adminDb.collection("reward_funding").doc(quizDoc.id)), (refs) => adminDb.getAll(...refs), 100),
          readInBatches(eligibleEntries.map(({ quizDoc }) => privateBeneficiaryRef(quizDoc.id)), (refs) => adminDb.getAll(...refs), 100),
          readInBatches(eligibleEntries.map(({ quizDoc }) => payoutRef(quizDoc.id)), (refs) => adminDb.getAll(...refs), 100),
          readInBatches(winnerIds.map((winnerId) => adminDb.collection("users").doc(winnerId)), (refs) => adminDb.getAll(...refs), 100),
        ])
      : [[], [], [], []];
    const winnersById = new Map(winnerIds.map((winnerId, index) => [winnerId, winnerSnapshots[index]?.data()]));
    const rows = eligibleEntries.map(({ quizDoc, claim }, index) => {
      const quiz = quizDoc.data();
      const quizId = quizDoc.id;
      const bank = beneficiarySnapshots[index]?.data();
      const payout = payoutSnapshots[index]?.data();
      const funding = fundingSnapshots[index]?.data();
      const winner = winnersById.get(claim.confirmedWinnerUserId);
      return {
        quizId, title: clean(quiz.title, 140) || "Reward Challenge",
        quizStatus: clean(quiz.status, 40),
        rewardStatus: clean(quiz.rewardChallenge?.status, 40),
        winnerUserId: claim.confirmedWinnerUserId,
        winnerName: clean(winner?.displayName, 100) || "QUIZARE participant",
        amountMinor: claim.amountMinor, currency: claim.currency,
        fundingStatus: clean(funding?.status, 40) || clean(quiz.rewardChallenge?.fundingStatus, 40),
        beneficiary: bank ? {
          verified: bank.verified === true,
          accountName: clean(bank.accountName, 100),
          accountNumberLast4: clean(bank.accountNumberLast4, 4),
          bankCode: clean(bank.bankCode, 6),
        } : null,
        payout: payout ? {
          status: clean(payout.status, 40),
          providerReference: clean(payout.providerReference, 128) || null,
          amountMinor: Number(payout.amountMinor ?? 0),
          currency: clean(payout.currency, 3),
        } : null,
      };
    });
    return res.json({ payouts: rows,
      nextCursor: challenges.size === pageSize ? challenges.docs[challenges.docs.length - 1]?.id ?? null : null });
  } catch (error) { next(error); }
});

rewardPayoutRouter.get("/quizzes/:quizId/reward-payout", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const quizId = clean(req.params.quizId, 80);
    if (!validId(quizId)) return fail(res, 400, "INVALID_QUIZ_REFERENCE", "A valid challenge reference is required.");
    const [quiz, claim, payout, beneficiary] = await Promise.all([
      adminDb.collection("quizzes").doc(quizId).get(),
      adminDb.collection("reward_challenge_claims").doc(quizId).get(),
      payoutRef(quizId).get(),
      privateBeneficiaryRef(quizId).get(),
    ]);
    if (!quiz.exists || quiz.data()?.challengeType !== "REWARD") return fail(res, 404, "REWARD_CHALLENGE_NOT_FOUND", "The Reward Challenge was not found.");
    const winnerId = claim.data()?.confirmedWinnerUserId;
    if (!isAdmin(req) && winnerId !== uid) return fail(res, 403, "REWARD_PAYOUT_FORBIDDEN", "Only the confirmed winner or an administrator can view payout status.");
    const bank = beneficiary.data();
    const transfer = payout.data();
    return res.json({
      quizId,
      winnerConfirmed: claim.data()?.status === "CONFIRMED" || claim.data()?.status === "SETTLED",
      beneficiary: bank ? {
        verified: bank.verified === true,
        accountName: clean(bank.accountName, 100),
        bankCode: clean(bank.bankCode, 6),
        accountNumberLast4: clean(bank.accountNumberLast4, 4),
      } : null,
      payout: transfer ? {
        status: clean(transfer.status, 40),
        amountMinor: Number(transfer.amountMinor ?? 0),
        currency: clean(transfer.currency, 3),
        createdAtMs: transfer.createdAt?.toMillis?.() ?? null,
        updatedAtMs: transfer.updatedAt?.toMillis?.() ?? null,
      } : null,
    });
  } catch (error) { next(error); }
});

rewardPayoutRouter.post("/quizzes/:quizId/reward-payout/beneficiary", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const quizId = clean(req.params.quizId, 80);
    const accountNumber = clean(req.body?.accountNumber, 10);
    const bankCode = clean(req.body?.bankCode, 6);
    if (!validId(quizId) || !/^\d{10}$/.test(accountNumber) || !/^\d{6}$/.test(bankCode)) {
      return fail(res, 400, "INVALID_PAYOUT_BENEFICIARY", "Enter a valid 10-digit Nigerian account number and six-digit bank code.");
    }
    const [quizSnapshot, claimSnapshot, existingPayout] = await Promise.all([
      adminDb.collection("quizzes").doc(quizId).get(),
      adminDb.collection("reward_challenge_claims").doc(quizId).get(),
      payoutRef(quizId).get(),
    ]);
    const claim = claimSnapshot.data() as RewardClaim | undefined;
    if (!quizSnapshot.exists || quizSnapshot.data()?.challengeType !== "REWARD"
      || claim?.status !== "CONFIRMED" || claim.confirmedWinnerUserId !== uid) {
      return fail(res, 403, "CONFIRMED_WINNER_REQUIRED", "Only the confirmed Reward Challenge winner can submit payout details.");
    }
    if (existingPayout.exists) return fail(res, 409, "PAYOUT_ALREADY_PREPARED", "Payout details can no longer be changed after payout preparation has started.");
    let verified: Awaited<ReturnType<TransactPaySandboxClient["verifyPayoutBeneficiary"]>>;
    try {
      verified = await sandboxClient().verifyPayoutBeneficiary({ accountNumber, bankCode });
    } catch {
      return fail(res, 422, "BENEFICIARY_VERIFICATION_FAILED", "TransactPay could not verify this account. Check the bank and account details, then try again.");
    }
    const quizRef = adminDb.collection("quizzes").doc(quizId);
    const claimRef = adminDb.collection("reward_challenge_claims").doc(quizId);
    const bankRef = privateBeneficiaryRef(quizId);
    await adminDb.runTransaction(async (tx) => {
      const [freshQuiz, freshClaim, freshPayout] = await Promise.all([tx.get(quizRef), tx.get(claimRef), tx.get(payoutRef(quizId))]);
      const fresh = freshClaim.data() as RewardClaim | undefined;
      if (!freshQuiz.exists || fresh?.status !== "CONFIRMED" || fresh.confirmedWinnerUserId !== uid || freshPayout.exists) {
        throw Object.assign(new Error("Winner or payout state changed while verifying the beneficiary."), { status: 409, code: "PAYOUT_BENEFICIARY_STATE_CHANGED" });
      }
      tx.set(bankRef, {
        quizId, userId: uid, provider: "TRANSACTPAY",
        accountNumber: verified.accountNumber, bankCode: verified.bankCode,
        accountName: verified.accountName, accountNumberLast4: verified.accountNumber.slice(-4),
        verified: true, verifiedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(adminDb.collection("audit_logs").doc(randomUUID()), audit(uid, "REWARD_PAYOUT_BENEFICIARY_VERIFIED", quizId,
        `Winner verified a TransactPay beneficiary ending ${verified.accountNumber.slice(-4)}.`));
    });
    return res.json({
      verified: true, accountName: verified.accountName,
      bankCode: verified.bankCode, accountNumberLast4: verified.accountNumber.slice(-4),
      message: "Bank account verified. The reward remains pending administrator payout release.",
    });
  } catch (error) { next(error); }
});

rewardPayoutRouter.post("/quizzes/:quizId/reward-payout/release", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const quizId = clean(req.params.quizId, 80);
    const reason = clean(req.body?.reason, 500);
    if (!isAdmin(req)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator approval is required to release a Reward Challenge payout.");
    if (reason.length < 8) return fail(res, 400, "PAYOUT_RELEASE_REASON_REQUIRED", "Provide an explanation of at least eight characters before requesting a payout.");
    if (!validId(quizId)) return fail(res, 400, "INVALID_QUIZ_REFERENCE", "A valid challenge reference is required.");
    let client: TransactPaySandboxClient;
    try { client = sandboxClient(); }
    catch (error) {
      const typed = error as { status?: number; code?: string; message?: string };
      return fail(res, typed.status ?? 503, typed.code ?? "REWARD_PAYOUT_UNAVAILABLE", typed.message ?? "Reward payout is unavailable.");
    }
    const quizRef = adminDb.collection("quizzes").doc(quizId);
    const claimRef = adminDb.collection("reward_challenge_claims").doc(quizId);
    const fundingRef = adminDb.collection("reward_funding").doc(quizId);
    const bankRef = privateBeneficiaryRef(quizId);
    const transferRef = payoutRef(quizId);
    const prepared = await adminDb.runTransaction(async (tx) => {
      const [quizSnapshot, claimSnapshot, fundingSnapshot, bankSnapshot, payoutSnapshot] = await Promise.all([
        tx.get(quizRef), tx.get(claimRef), tx.get(fundingRef), tx.get(bankRef), tx.get(transferRef),
      ]);
      if (!quizSnapshot.exists || quizSnapshot.data()?.challengeType !== "REWARD") {
        throw Object.assign(new Error("Reward Challenge not found."), { status: 404, code: "REWARD_CHALLENGE_NOT_FOUND" });
      }
      if (payoutSnapshot.exists) return { existing: true, data: payoutSnapshot.data()! };
      const quiz = quizSnapshot.data()!;
      const claim = claimSnapshot.data() as RewardClaim | undefined;
      const bank = bankSnapshot.data();
      if (!claim || claim.status !== "CONFIRMED" || !claim.confirmedWinnerUserId || !claim.confirmedWinnerAttemptId) {
        throw Object.assign(new Error("A moderator-confirmed winner is required before payout."), { status: 409, code: "REWARD_WINNER_NOT_CONFIRMED" });
      }
      if (claim.confirmedWinnerUserId === uid) {
        throw Object.assign(new Error("An administrator cannot release their own Reward Challenge payout."), { status: 403, code: "PAYOUT_CONFLICT_OF_INTEREST" });
      }
      if (quiz.status !== "COMPLETED" || quiz.rewardChallenge?.status !== "AWARDED"
        || quiz.rewardChallenge?.fundingStatus !== "VERIFIED" || fundingSnapshot.data()?.status !== "VERIFIED"
        || Number(fundingSnapshot.data()?.amountMinor) !== claim.amountMinor
        || String(fundingSnapshot.data()?.currency ?? "") !== claim.currency
        || Number(quiz.rewardChallenge?.amountMinor) !== claim.amountMinor
        || String(quiz.rewardChallenge?.currency ?? "") !== claim.currency) {
        throw Object.assign(new Error("Verified full reward funding is required before payout."), { status: 409, code: "REWARD_NOT_FUNDED" });
      }
      if (!bank || bank.verified !== true || bank.userId !== claim.confirmedWinnerUserId
        || !/^\d{10}$/.test(String(bank.accountNumber ?? "")) || !/^\d{6}$/.test(String(bank.bankCode ?? ""))) {
        throw Object.assign(new Error("The confirmed winner must submit a verified Nigerian bank account before payout."), { status: 409, code: "PAYOUT_BENEFICIARY_REQUIRED" });
      }
      const domain = prepareRewardPayout({
        quizId, claimId: quizId, claim, fundingStatus: "VERIFIED",
        provider: "TRANSACTPAY", providerRecipientReference: `reward_beneficiary_${quizId}`,
        beneficiaryVerified: true, beneficiaryUserId: String(bank.userId ?? ""),
      });
      if (!domain.ok) throw Object.assign(new Error(domain.message), { status: 409, code: domain.code });
      const record = domain.value;
      const clientReference = record.id;
      tx.create(transferRef, {
        ...record, status: "PENDING", clientReference,
        batchReference: null, providerReference: null,
        releaseReason: reason, submissionStartedAt: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(adminDb.collection("audit_logs").doc(randomUUID()), audit(uid, "REWARD_PAYOUT_RELEASE_REQUESTED", quizId,
        `Administrator initiated the single-winner NGN reward payout of ${record.amountMinor} minor units. Reason: ${reason}`));
      return { existing: false, data: { ...record, clientReference, bank } };
    });
    if (prepared.existing) return res.status(200).json({
      payout: { status: clean(prepared.data.status, 40), amountMinor: Number(prepared.data.amountMinor ?? 0) },
      duplicate: true, message: "A payout record already exists. Use status reconciliation; a second payout will not be initiated.",
    });
    try {
      const bank = prepared.data.bank;
      const result = await client.initiatePayout({
        clientReference: prepared.data.clientReference,
        accountNumber: String(bank.accountNumber),
        bankCode: String(bank.bankCode),
        accountName: String(bank.accountName),
        amountMinor: prepared.data.amountMinor,
        currency: "NGN",
        description: `QUIZARE Reward Challenge ${quizId}`,
      });
      await adminDb.runTransaction(async (tx) => {
        const current = await tx.get(transferRef);
        if (!current.exists || current.data()?.status !== "PENDING") return;
        tx.update(transferRef, {
          status: "PROCESSING",
          providerReference: result.payoutReference,
          batchReference: result.batchReference,
          providerAcceptedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      });
      return res.status(202).json({
        payout: { status: "PROCESSING", amountMinor: prepared.data.amountMinor },
        message: "TransactPay accepted the payout request for processing. This is not confirmation that the winner has been credited.",
      });
    } catch {
      const outcome = await adminDb.runTransaction(async (tx) => {
        const current = await tx.get(transferRef);
        if (!current.exists) throw new Error("The persisted payout intent is missing after provider submission.");
        const status = String(current.data()?.status ?? "");
        if (["PAID", "FAILED", "REVERSED"].includes(status)) {
          return { status, changed: false };
        }
        tx.update(transferRef, {
          status: "RECONCILIATION_REQUIRED",
          reconciliationReason: "PROVIDER_OUTCOME_UNKNOWN",
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.create(adminDb.collection("audit_logs").doc(randomUUID()), audit(uid, "REWARD_PAYOUT_OUTCOME_UNKNOWN", quizId,
          "TransactPay payout submission outcome was uncertain. The existing payout intent was locked for reconciliation; no retry was issued."));
        return { status: "RECONCILIATION_REQUIRED", changed: true };
      });
      if (outcome.changed) {
        emitRewardReconciliationEvent({ subsystem: "PAYOUT", quizId, reasonCode: "PAYOUT_SUBMISSION_OUTCOME_UNKNOWN" });
      }
      return res.status(202).json({
        payout: { status: outcome.status, amountMinor: prepared.data.amountMinor },
        duplicate: !outcome.changed,
        message: outcome.status === "PAID" ? "The payout has already been reconciled as paid."
          : outcome.status === "FAILED" ? "The payout has already been reconciled as failed."
            : outcome.status === "REVERSED" ? "The payout has already been reconciled as reversed."
              : "The provider outcome is uncertain. Do not retry or create another payout; reconcile the existing reference.",
      });
    }
  } catch (error) { next(error); }
});

rewardPayoutRouter.post("/quizzes/:quizId/reward-payout/requery", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const quizId = clean(req.params.quizId, 80);
    const reason = clean(req.body?.reason, 500);
    if (!isAdmin(req)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required for payout reconciliation.");
    if (reason.length < 8) return fail(res, 400, "PAYOUT_REQUERY_REASON_REQUIRED", "Provide an explanation of at least eight characters before querying the provider.");
    if (!validId(quizId)) return fail(res, 400, "INVALID_QUIZ_REFERENCE", "A valid challenge reference is required.");
    let lookup: Awaited<ReturnType<TransactPaySandboxClient["requeryPayout"]>>;
    try {
      const snapshot = await payoutRef(quizId).get();
      if (!snapshot.exists) return fail(res, 404, "PAYOUT_NOT_FOUND", "No payout record exists for this challenge.");
      const payout = snapshot.data()!;
      if (!["PENDING", "PROCESSING", "RECONCILIATION_REQUIRED"].includes(String(payout.status))) {
        return res.json({ status: payout.status, duplicate: true, message: "This payout is already in a terminal state." });
      }
      await adminDb.collection("audit_logs").doc(randomUUID()).set(audit(req.firebaseUser!.uid, "REWARD_PAYOUT_REQUERY_REQUESTED", quizId, `Administrator requested provider reconciliation. Reason: ${reason}`));
      lookup = await sandboxClient().requeryPayout(String(payout.clientReference ?? ""));
      const reconciliation = await adminDb.runTransaction(async (tx) => {
        const [freshPayout, freshQuiz, freshClaim] = await Promise.all([
          tx.get(payoutRef(quizId)), tx.get(adminDb.collection("quizzes").doc(quizId)),
          tx.get(adminDb.collection("reward_challenge_claims").doc(quizId)),
        ]);
        if (!freshPayout.exists || freshPayout.data()?.clientReference !== payout.clientReference) {
          throw new Error("Payout record changed during reconciliation.");
        }
        const current = freshPayout.data()!;
        if (["PAID", "FAILED", "REVERSED"].includes(String(current.status))) {
          return { status: String(current.status), duplicate: true };
        }
        // Reconcile against the transaction's fresh ledger record so a slower lookup
        // cannot overwrite a terminal result committed by a concurrent administrator.
        const reconciled = applyRewardPayoutStatusLookup(current as Parameters<typeof applyRewardPayoutStatusLookup>[0], {
          clientReference: lookup.clientReference,
          providerReference: lookup.providerReference,
          amountMinor: lookup.amountMinor,
          currency: lookup.currency,
          status: lookup.status,
        }, Date.now());
        if (!reconciled.ok) throw Object.assign(new Error(reconciled.message), { status: 409, code: reconciled.code });
        const finalStatus = reconciled.value.status;
        const updates: Record<string, unknown> = {
          status: finalStatus, lastReconciledAt: FieldValue.serverTimestamp(),
          providerReference: reconciled.value.providerReference, updatedAt: FieldValue.serverTimestamp(),
        };
        if (finalStatus === "PAID") updates.paidAt = FieldValue.serverTimestamp();
        tx.update(freshPayout.ref, updates);
        if (finalStatus === "PAID") {
          if (freshClaim.data()?.status !== "CONFIRMED" || freshQuiz.data()?.rewardChallenge?.fundingStatus !== "VERIFIED") {
            throw new Error("Reward settlement preconditions changed during reconciliation.");
          }
          tx.update(freshClaim.ref, { status: "SETTLED", settledAt: FieldValue.serverTimestamp() });
          tx.update(freshQuiz.ref, { "rewardChallenge.status": "PAID", "rewardChallenge.paidAt": FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        }
        tx.create(adminDb.collection("audit_logs").doc(randomUUID()), audit(uid, "REWARD_PAYOUT_RECONCILED", quizId,
          `TransactPay payout requery returned ${finalStatus}; provider reference ${lookup.providerReference ?? "unavailable"}.`));
        return { status: finalStatus, duplicate: false };
      });
      const finalStatus = reconciliation.status;
      if (finalStatus === "RECONCILIATION_REQUIRED" && !reconciliation.duplicate) {
        emitRewardReconciliationEvent({ subsystem: "PAYOUT", quizId, reasonCode: "PAYOUT_REQUERY_NOT_EXACT" });
      }
      return res.json({
        status: finalStatus,
        duplicate: reconciliation.duplicate,
        message: finalStatus === "PAID" ? "TransactPay confirms the exact payout was successful and the reward is marked paid."
          : finalStatus === "PROCESSING" ? "The payout is still processing. Requery later."
            : finalStatus === "FAILED" ? "TransactPay reports a failed payout. No automatic retry was made."
              : "Provider details did not exactly match the payout record. Manual reconciliation is required.",
      });
    } catch (error) {
      if (error instanceof Error && "status" in error) throw error;
      emitRewardReconciliationEvent({ subsystem: "PAYOUT", quizId, reasonCode: "PAYOUT_REQUERY_UNAVAILABLE" });
      return fail(res, 503, "PAYOUT_REQUERY_UNAVAILABLE", "TransactPay could not conclusively reconcile the payout. The existing payout record remains in place.");
    }
  } catch (error) { next(error); }
});
