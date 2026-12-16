import { Router, type Request, type Response } from "express";
import { FieldPath } from "firebase-admin/firestore";
import { adminDb } from "../firebase.js";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import { readInBatches } from "../domain/firestore-queries.js";

export const rewardReconciliationRouter = Router();
rewardReconciliationRouter.use("/admin", requireAuth, requireVerifiedEmail);

const clean = (value: unknown, max = 180) => typeof value === "string" ? value.trim().slice(0, max) : "";
const fail = (res: Response, status: number, code: string, message: string) =>
  res.status(status).json({ error: { code, message } });
const isAdmin = (req: Request) => {
  const user = req.firebaseUser;
  const roles = Array.isArray(user?.roles) ? user.roles : [];
  return user?.admin === true || roles.includes("ADMIN");
};
const minor = (value: unknown) => Number.isSafeInteger(value) && Number(value) >= 0 ? Number(value) : null;

/**
 * Read-only cross-ledger control. It compares each Reward Challenge's canonical
 * reward terms against its funding, claim, refund and payout records. It never
 * repairs or changes a financial record.
 */
rewardReconciliationRouter.get("/admin/reward-reconciliation", async (req, res, next) => {
  try {
    if (!isAdmin(req)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required for financial reconciliation.");
    const requestedLimit = Number.parseInt(String(req.query.limit ?? "100"), 10);
    const pageSize = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 100;
    const cursor = clean(req.query.cursor, 128);
    let query = adminDb.collection("quizzes").where("challengeType", "==", "REWARD")
      .orderBy(FieldPath.documentId()).limit(pageSize);
    if (cursor) query = query.startAfter(cursor);
    const snapshot = await query.get();
    const docs = snapshot.docs;
    const [fundingSnapshots, claimSnapshots, refundSnapshots, payoutSnapshots] = docs.length
      ? await Promise.all([
          readInBatches(docs.map((doc) => adminDb.collection("reward_funding").doc(doc.id)), (refs) => adminDb.getAll(...refs), 100),
          readInBatches(docs.map((doc) => adminDb.collection("reward_challenge_claims").doc(doc.id)), (refs) => adminDb.getAll(...refs), 100),
          readInBatches(docs.map((doc) => adminDb.collection("reward_refunds").doc(doc.id)), (refs) => adminDb.getAll(...refs), 100),
          readInBatches(docs.map((doc) => adminDb.collection("reward_payouts").doc(`reward_payout_${doc.id}`)), (refs) => adminDb.getAll(...refs), 100),
        ])
      : [[], [], [], []];
    const rows = docs.map((doc, index) => {
      const quiz = doc.data();
      const quizId = doc.id;
      const fundingSnapshot = fundingSnapshots[index]!;
      const claimSnapshot = claimSnapshots[index]!;
      const refundSnapshot = refundSnapshots[index]!;
      const payoutSnapshot = payoutSnapshots[index]!;
      const reward = quiz.rewardChallenge ?? {};
      const funding = fundingSnapshot.data();
      const claim = claimSnapshot.data();
      const refund = refundSnapshot.data();
      const payout = payoutSnapshot.data();
      const expectedAmount = minor(reward.amountMinor);
      const expectedCurrency = clean(reward.currency, 3).toUpperCase();
      const issues: string[] = [];
      if (!funding) {
        if (reward.fundingStatus === "VERIFIED" || ["AWARDED", "PAID", "REFUND_PENDING", "REFUNDED"].includes(clean(reward.status, 40))) {
          issues.push("MISSING_FUNDING_LEDGER");
        }
      } else {
        if (expectedAmount === null || minor(funding.amountMinor) !== expectedAmount) issues.push("FUNDING_AMOUNT_MISMATCH");
        if (expectedCurrency !== clean(funding.currency, 3).toUpperCase()) issues.push("FUNDING_CURRENCY_MISMATCH");
        if (clean(funding.status, 40) !== clean(reward.fundingStatus, 40)) issues.push("FUNDING_STATUS_MISMATCH");
        if (funding.status === "VERIFIED" && (!clean(funding.providerReference, 128) || !clean(funding.provider, 40))) issues.push("VERIFIED_FUNDING_REFERENCE_MISSING");
      }
      if (refund) {
        if (!funding) issues.push("REFUND_WITHOUT_FUNDING");
        else {
          if (refund.originalProviderReference !== funding.providerReference) issues.push("REFUND_ORIGINAL_REFERENCE_MISMATCH");
          if (minor(refund.amountMinor) !== minor(funding.amountMinor)) issues.push("REFUND_AMOUNT_MISMATCH");
          if (clean(refund.currency, 3) !== clean(funding.currency, 3)) issues.push("REFUND_CURRENCY_MISMATCH");
          if (["REFUNDED"].includes(clean(refund.status, 40)) !== (funding.status === "REFUNDED")) issues.push("REFUND_SETTLEMENT_STATUS_MISMATCH");
        }
      }
      if (payout) {
        if (!claim || !claim.confirmedWinnerUserId) issues.push("PAYOUT_WITHOUT_CONFIRMED_WINNER");
        else if (payout.winnerUserId !== claim.confirmedWinnerUserId) issues.push("PAYOUT_WINNER_MISMATCH");
        if (claim && (minor(payout.amountMinor) !== minor(claim.amountMinor)
          || clean(payout.currency, 3) !== clean(claim.currency, 3))) issues.push("PAYOUT_CLAIM_AMOUNT_MISMATCH");
        if (payout.status === "PAID" && (claim?.status !== "SETTLED" || reward.status !== "PAID")) issues.push("PAID_PAYOUT_NOT_REFLECTED");
        if (payout.status === "REVERSED" && reward.status === "PAID") issues.push("REVERSED_PAYOUT_REQUIRES_REVIEW");
      }
      if (refund && payout && ["REFUND_PENDING", "REFUNDED"].includes(clean(refund.status, 40))
        && ["PENDING", "PROCESSING", "PAID"].includes(clean(payout.status, 40))) issues.push("REFUND_AND_PAYOUT_OVERLAP");
      return {
        quizId, title: clean(quiz.title, 140) || "Reward Challenge",
        challengeStatus: clean(quiz.status, 40), rewardStatus: clean(reward.status, 40),
        expectedAmountMinor: expectedAmount, currency: expectedCurrency || "NGN",
        funding: funding ? { status: clean(funding.status, 40), amountMinor: minor(funding.amountMinor), currency: clean(funding.currency, 3), provider: clean(funding.provider, 40), referencePresent: Boolean(clean(funding.providerReference, 128)) } : null,
        claim: claim ? { status: clean(claim.status, 40), winnerPresent: Boolean(clean(claim.confirmedWinnerUserId, 128)) } : null,
        refund: refund ? { status: clean(refund.status, 40), amountMinor: minor(refund.amountMinor) } : null,
        payout: payout ? { status: clean(payout.status, 40), amountMinor: minor(payout.amountMinor) } : null,
        issues,
      };
    });
    const populated = rows.filter((row) => row.issues.length > 0);
    const totalsByCurrency: Record<string, { challengeCount: number; expectedAmountMinor: number }> = {};
    for (const row of rows) {
      const currency = row.currency || "UNKNOWN";
      const total = totalsByCurrency[currency] ?? { challengeCount: 0, expectedAmountMinor: 0 };
      total.challengeCount += 1;
      if (row.expectedAmountMinor !== null) total.expectedAmountMinor += row.expectedAmountMinor;
      totalsByCurrency[currency] = total;
    }
    return res.json({
      rows, scanned: rows.length, issueCount: populated.length,
      cleanCount: rows.length - populated.length,
      totalsByCurrency,
      nextCursor: snapshot.size === pageSize ? snapshot.docs[snapshot.docs.length - 1]?.id ?? null : null,
      scope: "CURRENT_PAGE_ONLY",
      readOnly: true,
    });
  } catch (error) { next(error); }
});
