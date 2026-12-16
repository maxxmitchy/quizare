import { Router, type Request, type Response } from "express";
import { FieldPath } from "firebase-admin/firestore";
import { adminDb } from "../firebase.js";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import { readInBatches } from "../domain/firestore-queries.js";

export const campaignOversightRouter = Router();
campaignOversightRouter.use("/admin", requireAuth, requireVerifiedEmail);

const clean = (value: unknown, max = 180) => typeof value === "string" ? value.trim().slice(0, max) : "";
const fail = (res: Response, status: number, code: string, message: string) =>
  res.status(status).json({ error: { code, message } });
const isAdmin = (req: Request) => {
  const user = req.firebaseUser;
  const roles = Array.isArray(user?.roles) ? user.roles : [];
  return user?.admin === true || roles.includes("ADMIN");
};
const activeOrPublicStatuses = ["APPROVED", "PUBLISHED", "REGISTRATION_OPEN", "REGISTRATION_CLOSED", "LIVE", "COMPLETED", "RESULTS_FINALIZED"];
const rewardActiveStatuses = ["LIVE", "WINNER_PENDING_VERIFICATION", "AWARDED", "PAID"];

campaignOversightRouter.get("/admin/campaign-oversight", async (req, res, next) => {
  try {
    if (!isAdmin(req)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required for campaign oversight.");
    const parsedLimit = Number.parseInt(String(req.query.limit ?? "100"), 10);
    const pageSize = Number.isFinite(parsedLimit) ? Math.min(100, Math.max(1, parsedLimit)) : 100;
    const cursor = clean(req.query.cursor, 128);
    let query = adminDb.collection("quizzes").orderBy(FieldPath.documentId()).limit(pageSize);
    if (cursor) query = query.startAfter(cursor);
    const snapshot = await query.get();

    const rewardQuizIds = snapshot.docs
      .filter((doc) => {
        const quiz = doc.data();
        const reward = quiz.rewardChallenge && typeof quiz.rewardChallenge === "object" ? quiz.rewardChallenge : null;
        return clean(quiz.challengeType, 20) === "REWARD" || Boolean(reward);
      })
      .map((doc) => doc.id);
    const fundingSnapshots = rewardQuizIds.length
      ? await readInBatches(
          rewardQuizIds.map((quizId) => adminDb.collection("reward_funding").doc(quizId)),
          (refs) => adminDb.getAll(...refs),
          100,
        )
      : [];
    const fundingByQuizId = new Map<string, FirebaseFirestore.DocumentData | undefined>(
      rewardQuizIds.map((quizId, index) => [quizId, fundingSnapshots[index]?.data()]),
    );

    const rows = snapshot.docs.map((doc) => {
      const quiz = doc.data();
      const quizId = doc.id;
      const status = clean(quiz.status, 48);
      const reward = quiz.rewardChallenge && typeof quiz.rewardChallenge === "object" ? quiz.rewardChallenge : null;
      const signals: { code: string; severity: "HIGH" | "MEDIUM"; explanation: string }[] = [];
      const isPublishedOrLater = activeOrPublicStatuses.includes(status);

      if (isPublishedOrLater && quiz.reviewerApproved !== true) {
        signals.push({ code: "REVIEW_APPROVAL_MISSING", severity: "HIGH", explanation: "The challenge has progressed beyond draft/review but reviewer approval is not recorded." });
      }
      const creatorId = clean(quiz.creatorId, 128);
      const reviewerId = clean(quiz.reviewerId, 128);
      const moderatorId = clean(quiz.moderatorId, 128);
      if (reviewerId && creatorId && reviewerId === creatorId) {
        signals.push({ code: "CREATOR_REVIEWER_CONFLICT", severity: "HIGH", explanation: "The creator is also assigned as the independent reviewer." });
      }
      // New publishing is a two-actor workflow: creator + assigned independent reviewer.
      // Legacy moderatorId is display-only compatibility metadata and does not gate publishing.
      if (isPublishedOrLater && !reviewerId) {
        signals.push({ code: "INDEPENDENT_REVIEWER_MISSING", severity: "HIGH", explanation: "The challenge has progressed beyond draft/review without an assigned independent reviewer." });
      }

      let funding: FirebaseFirestore.DocumentData | undefined;
      if (clean(quiz.challengeType, 20) === "REWARD" || reward) {
        funding = fundingByQuizId.get(quizId);
        if (!reward) {
          signals.push({ code: "REWARD_CONFIGURATION_MISSING", severity: "HIGH", explanation: "The challenge is marked as a Reward Challenge but its reward configuration is missing." });
        } else {
          const amount = reward.amountMinor;
          const currency = clean(reward.currency, 3).toUpperCase();
          if (!Number.isSafeInteger(amount) || Number(amount) <= 0 || currency !== "NGN") {
            signals.push({ code: "REWARD_TERMS_INVALID", severity: "HIGH", explanation: "The stored reward amount or currency is invalid for the configured NGN reward flow." });
          }
          if (rewardActiveStatuses.includes(clean(reward.status, 48)) && reward.fundingStatus !== "VERIFIED") {
            signals.push({ code: "ACTIVE_REWARD_NOT_FUNDED", severity: "HIGH", explanation: "The reward is live or awarded but its canonical funding state is not VERIFIED." });
          }
          if (reward.fundingStatus === "VERIFIED" && !funding) {
            signals.push({ code: "VERIFIED_FUNDING_RECORD_MISSING", severity: "HIGH", explanation: "The challenge says funding is verified but no corresponding funding ledger document exists." });
          }
          if (funding && clean(funding.status, 48) !== clean(reward.fundingStatus, 48)) {
            signals.push({ code: "FUNDING_STATE_DISAGREEMENT", severity: "HIGH", explanation: "The funding ledger status differs from the challenge's canonical funding status." });
          }
          if (funding && Number.isSafeInteger(amount) && funding.amountMinor !== amount) {
            signals.push({ code: "FUNDING_AMOUNT_DISAGREEMENT", severity: "HIGH", explanation: "The funding ledger amount differs from the configured reward amount." });
          }
          if (funding && currency && clean(funding.currency, 3).toUpperCase() !== currency) {
            signals.push({ code: "FUNDING_CURRENCY_DISAGREEMENT", severity: "HIGH", explanation: "The funding ledger currency differs from the configured reward currency." });
          }
        }
      }

      const severityRank = signals.some((signal) => signal.severity === "HIGH") ? "HIGH"
        : signals.length ? "MEDIUM" : "NONE";
      return {
        quizId, title: clean(quiz.title, 140) || "Untitled challenge",
        challengeType: clean(quiz.challengeType, 20) === "REWARD" || reward ? "REWARD" : "STANDARD",
        status, visibility: clean(quiz.visibility, 20),
        creatorName: clean(quiz.creatorName, 100) || "Unknown creator",
        creatorId, reviewerId, moderatorId,
        registeredCount: Number.isSafeInteger(quiz.registeredCount) ? quiz.registeredCount : 0,
        questionCount: Number.isSafeInteger(quiz.questionCount) ? quiz.questionCount : 0,
        rewardAmountMinor: reward && Number.isSafeInteger(reward.amountMinor) ? reward.amountMinor : null,
        currency: reward ? clean(reward.currency, 3).toUpperCase() : clean(quiz.currency, 3).toUpperCase(),
        fundingStatus: reward ? clean(reward.fundingStatus, 48) : "NOT_APPLICABLE",
        signalCount: signals.length, severity: severityRank, signals,
      };
    });

    const flagged = rows.filter((row) => row.signalCount > 0);
    return res.json({
      rows, scanned: rows.length, flaggedCount: flagged.length,
      highSeverityCount: flagged.filter((row) => row.severity === "HIGH").length,
      mediumSeverityCount: flagged.filter((row) => row.severity === "MEDIUM").length,
      cleanCount: rows.length - flagged.length,
      nextCursor: snapshot.size === pageSize ? snapshot.docs[snapshot.docs.length - 1]?.id ?? null : null,
      scope: "CURRENT_PAGE_ONLY",
      policy: "ADVISORY_HUMAN_REVIEW_ONLY",
    });
  } catch (error) { next(error); }
});
