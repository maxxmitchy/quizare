import { createHash } from "node:crypto";
import { Router } from "express";
import { FieldPath, FieldValue } from "firebase-admin/firestore";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import { adminDb } from "../firebase.js";
import { buildFinalStandings, parseLeaderboardRankCursor, unresolvedModeratorTies, type ResultCandidate } from "../domain/results.js";
import { calculateAttemptScore } from "../domain/attempt-scoring.js";
import { confirmRewardWinner, disqualifyRewardWinner, promoteNextRewardQualifier, type RewardClaim, type RewardQualifier } from "../domain/reward-challenges.js";
import { collectAllQueryPages, collectBoundedQueryPages, normalizeResultsForUser, readInBatches, runIndexedQueryWithFallback, type UserResultRow } from "../domain/firestore-queries.js";
import { isIndependentFairPlayAppealReviewer } from "../domain/reward-governance.js";
import {
  isAdminInstantCompetition,
  resolveEffectiveInstantQuizStatus,
  toPublicInstantWinner,
} from "../domain/admin-instant-competition.js";
import {
  buildFairPlayAppealId,
  validateFairPlayAppealDecision,
  validateFairPlayAppealSubmission,
  type FairPlayDisqualificationAppealRecord,
} from "../domain/fairplay-appeals.js";

export const resultsRouter = Router();
resultsRouter.use(requireAuth, requireVerifiedEmail);

const fail = (res: import("express").Response, status: number, code: string, message: string) =>
  res.status(status).json({ error: { code, message } });

function isPlatformModerator(user: NonNullable<Express.Request["firebaseUser"]>) {
  const roles = Array.isArray(user.roles) ? user.roles : [];
  return user.admin === true || roles.includes("ADMIN") || roles.includes("MODERATOR");
}

const FINALIZATION_STAGE_PAGE_SIZE = 400;
const FINALIZATION_COMMIT_PAGE_SIZE = 200;
const FINALIZATION_MAX_RESULTS = 20_000;
const REWARD_CANDIDATE_PROMOTION_SCAN_LIMIT = 5_000;

async function fetchQuizCollectionPages(collectionName: string, quizId: string) {
  return collectBoundedQueryPages(async (
    cursor: FirebaseFirestore.QueryDocumentSnapshot | null,
    pageSize: number,
  ) => {
    let query = adminDb.collection(collectionName)
      .where("quizId", "==", quizId)
      .orderBy(FieldPath.documentId())
      .limit(pageSize);
    if (cursor) query = query.startAfter(cursor);
    const page = await query.get();
    return {
      items: page.docs,
      nextCursor: page.size === pageSize ? page.docs[page.docs.length - 1] ?? null : null,
    };
  }, FINALIZATION_MAX_RESULTS, FINALIZATION_STAGE_PAGE_SIZE);
}

async function fetchVerifiedTransactions(quizId: string) {
  return runIndexedQueryWithFallback(
    () => collectBoundedQueryPages(async (
      cursor: FirebaseFirestore.QueryDocumentSnapshot | null,
      pageSize: number,
    ) => {
      let query = adminDb.collection("transactions")
        .where("quizId", "==", quizId)
        .where("status", "==", "VERIFIED")
        .orderBy(FieldPath.documentId())
        .limit(pageSize);
      if (cursor) query = query.startAfter(cursor);
      const page = await query.get();
      return {
        items: page.docs,
        nextCursor: page.size === pageSize ? page.docs[page.docs.length - 1] ?? null : null,
      };
    }, FINALIZATION_MAX_RESULTS, FINALIZATION_STAGE_PAGE_SIZE),
    async () => {
      const allTransactions = await fetchQuizCollectionPages("transactions", quizId);
      // fetchQuizCollectionPages returns max + 1 on overflow. Do not filter
      // before checking this sentinel: doing so could mistake a truncated
      // unverified transaction set for a complete verified prize pool.
      return allTransactions.length > FINALIZATION_MAX_RESULTS
        ? allTransactions
        : allTransactions.filter((item) => item.data().status === "VERIFIED");
    },
  );
}

async function loadQuiz(quizId: string) {
  const ref = adminDb.collection("quizzes").doc(quizId);
  const snapshot = await ref.get();
  return { ref, snapshot, quiz: snapshot.data() };
}

const recoveryAnswerDocumentId = (attemptId: string, questionId: string) =>
  `answer_${createHash("sha256").update(`${attemptId}:${questionId}`).digest("hex").slice(0, 48)}`;

function toCandidate(snapshot: FirebaseFirestore.QueryDocumentSnapshot): ResultCandidate {
  const data = snapshot.data();
  return {
    attemptId: snapshot.id,
    userId: String(data.userId ?? ""),
    userName: String(data.userName ?? "QUIZARE member"),
    handle: String(data.handle ?? ""),
    score: Number(data.score ?? 0),
    correctCount: Number(data.correctCount ?? 0),
    totalQuestions: Number(data.totalQuestions ?? 0),
    totalResponseMs: Number(data.totalResponseMs ?? 0),
    completedAtMs: Number(data.completedAtMs ?? 0),
    completionStatus: String(data.completionStatus ?? "PENDING_VERIFICATION"),
    ...(Number.isInteger(data.moderatorRank) ? { moderatorRank: Number(data.moderatorRank) } : {}),
  };
}

resultsRouter.get("/quizzes/:quizId/review", async (req, res, next) => {
  try {
    const { snapshot, quiz } = await loadQuiz(String(req.params.quizId ?? ""));
    if (!snapshot.exists || !quiz) return fail(res, 404, "QUIZ_NOT_FOUND", "Competition not found.");
    if (!isPlatformModerator(req.firebaseUser!)) return fail(res, 403, "PLATFORM_MODERATOR_REQUIRED", "Only a platform moderator or administrator can review and finalize results.");
    const requestedLimit = Number.parseInt(String(req.query.limit ?? "200"), 10);
    const resultPageSize = Number.isFinite(requestedLimit) ? Math.min(200, Math.max(1, requestedLimit)) : 200;
    const resultCursor = typeof req.query.cursor === "string" ? req.query.cursor.trim() : "";
    if (resultCursor && !/^[A-Za-z0-9_-]{1,128}$/.test(resultCursor)) {
      return fail(res, 400, "INVALID_RESULT_CURSOR", "The participant result cursor is invalid.");
    }
    const fairPlayPageSize = 100;
    const fairPlayCursor = typeof req.query.fairPlayCursor === "string" ? req.query.fairPlayCursor.trim() : "";
    if (req.query.fairPlayCursor !== undefined && !/^[A-Za-z0-9_-]{1,128}$/.test(fairPlayCursor)) {
      return fail(res, 400, "INVALID_FAIRPLAY_CURSOR", "The FairPlay queue cursor is invalid.");
    }
    const rewardPageSize = 100;
    const rewardCursorValue = typeof req.query.rewardCursor === "string" ? req.query.rewardCursor.trim() : "";
    if (req.query.rewardCursor !== undefined && typeof req.query.rewardCursor !== "string") {
      return fail(res, 400, "INVALID_REWARD_CANDIDATE_CURSOR", "The Reward Challenge candidate cursor is invalid.");
    }
    const rewardCursor = parseLeaderboardRankCursor(rewardCursorValue);
    if (rewardCursor === undefined) return fail(res, 400, "INVALID_REWARD_CANDIDATE_CURSOR", "The Reward Challenge candidate cursor is invalid.");
    const rewardClaimRef = adminDb.collection("reward_challenge_claims").doc(snapshot.id);
    const resultsQuery = adminDb.collection("quiz_results")
      .where("quizId", "==", snapshot.id)
      .orderBy(FieldPath.documentId())
      .limit(resultPageSize + 1);
    const eligibleAttemptsQuery = adminDb.collection("quiz_attempts")
      .where("quizId", "==", snapshot.id)
      .where("status", "in", ["SUBMITTED", "VERIFIED", "DISQUALIFIED"]);
    const fairPlayQuery = adminDb.collection("fairplay_cases")
      .where("quizId", "==", snapshot.id)
      .orderBy(FieldPath.documentId())
      .limit(fairPlayPageSize + 1);
    const rewardCandidatesQuery = rewardClaimRef.collection("candidates")
      .orderBy("acceptedOrdinal")
      .limit(rewardPageSize + 1);
    const [resultPageSnapshot, totalResultsAggregate, resolvedResultsAggregate,
      eligibleAttemptsAggregate, activeAttemptsAggregate, fairPlayPageSnapshot,
      fairPlayCasesAggregate, resolvedFairPlayAggregate, rewardClaim, rewardCandidatePageSnapshot,
      rewardCandidatesAggregate, jobSnapshot] = await Promise.all([
      (async () => {
        let query = resultsQuery;
        if (resultCursor) query = query.startAfter(resultCursor);
        return query.get();
      })(),
      adminDb.collection("quiz_results").where("quizId", "==", snapshot.id).count().get(),
      adminDb.collection("quiz_results").where("quizId", "==", snapshot.id)
        .where("completionStatus", "in", ["VERIFIED", "DISQUALIFIED"]).count().get(),
      eligibleAttemptsQuery.count().get(),
      adminDb.collection("quiz_attempts").where("quizId", "==", snapshot.id)
        .where("status", "==", "IN_PROGRESS").count().get(),
      (async () => {
        let query = fairPlayQuery;
        if (fairPlayCursor) query = query.startAfter(fairPlayCursor);
        return query.get();
      })(),
      adminDb.collection("fairplay_cases").where("quizId", "==", snapshot.id).count().get(),
      adminDb.collection("fairplay_cases").where("quizId", "==", snapshot.id)
        .where("status", "in", ["CLEARED_BY_MODERATOR", "DISQUALIFIED_BY_MODERATOR"]).count().get(),
      rewardClaimRef.get(),
      (async () => {
        let query = rewardCandidatesQuery;
        if (rewardCursor !== null) query = query.startAfter(rewardCursor);
        return query.get();
      })(),
      rewardClaimRef.collection("candidates").count().get(),
      adminDb.collection("result_finalization_jobs").doc(snapshot.id).get(),
    ]);
    const totalResultsCount = totalResultsAggregate.data().count;
    // Derive unresolved from the total minus the two resolved states. Firestore
    // not-in queries omit documents with a missing completionStatus field,
    // which must remain visible as unresolved rather than disappearing from
    // the moderator's readiness count.
    const unresolvedResultsCount = Math.max(0,
      totalResultsCount - resolvedResultsAggregate.data().count);
    const missingResultsCount = Math.max(0, eligibleAttemptsAggregate.data().count - totalResultsCount);
    const resultPageHasMore = resultPageSnapshot.size > resultPageSize;
    const resultPageDocs = resultPageHasMore ? resultPageSnapshot.docs.slice(0, resultPageSize) : resultPageSnapshot.docs;
    const nextResultsCursor = resultPageHasMore ? resultPageDocs[resultPageDocs.length - 1]?.id ?? null : null;
    const fairPlayCasesCount = fairPlayCasesAggregate.data().count;
    // Missing or unknown FairPlay states are not resolved; derive unresolved
    // from total minus the two explicitly resolved states.
    const unresolvedFairPlayCasesCount = Math.max(0,
      fairPlayCasesCount - resolvedFairPlayAggregate.data().count);
    const fairPlayPageHasMore = fairPlayPageSnapshot.size > fairPlayPageSize;
    const fairPlayPageDocs = fairPlayPageHasMore ? fairPlayPageSnapshot.docs.slice(0, fairPlayPageSize) : fairPlayPageSnapshot.docs;
    const nextFairPlayCursor = fairPlayPageHasMore ? fairPlayPageDocs[fairPlayPageDocs.length - 1]?.id ?? null : null;
    const rewardCandidatesCount = rewardCandidatesAggregate.data().count;
    const rewardCandidatePageHasMore = rewardCandidatePageSnapshot.size > rewardPageSize;
    const rewardCandidatePageDocs = rewardCandidatePageHasMore ? rewardCandidatePageSnapshot.docs.slice(0, rewardPageSize) : rewardCandidatePageSnapshot.docs;
    const nextRewardCandidatesCursor = rewardCandidatePageHasMore ? String(rewardCandidatePageDocs[rewardCandidatePageDocs.length - 1]?.data().acceptedOrdinal ?? "") : null;
    const finalizationInProgress = ["PREPARING", "READY", "PROCESSING"].includes(String(jobSnapshot.data()?.status ?? ""));
    const tieRule = quiz.scoringConfig?.tieBreakerRule ?? "FASTEST_TOTAL_TIME";
    const rewardClaimData = rewardClaim.exists ? rewardClaim.data() : null;
    const provisionalWinnerAttemptId = String(rewardClaimData?.provisionalWinnerAttemptId ?? "");
    const [provisionalWinnerCandidateSnapshot, provisionalFairPlaySnapshot] = provisionalWinnerAttemptId
      ? await Promise.all([
          rewardClaimRef.collection("candidates").doc(provisionalWinnerAttemptId).get(),
          adminDb.collection("fairplay_cases").doc(`fp_${provisionalWinnerAttemptId}`).get(),
        ])
      : [null, null];
    const provisionalFairPlay = provisionalFairPlaySnapshot?.exists ? provisionalFairPlaySnapshot.data() : null;
    const provisionalWinnerCandidate = provisionalWinnerCandidateSnapshot?.exists ? {
      ...provisionalWinnerCandidateSnapshot.data(),
      id: provisionalWinnerCandidateSnapshot.id,
      ...(provisionalFairPlay ? { fairPlayCase: {
        status: String(provisionalFairPlay.status ?? ""),
        riskScore: Number(provisionalFairPlay.riskScore ?? 0),
        signals: Array.isArray(provisionalFairPlay.signals) ? provisionalFairPlay.signals : [],
        appealNote: typeof provisionalFairPlay.appealNote === "string" ? provisionalFairPlay.appealNote : "",
      } } : {}),
    } : null;
    return res.json({
      quiz: { id: snapshot.id, title: quiz.title, status: quiz.status, questionCount: quiz.questionCount, currency: quiz.currency, tieBreakerRule: tieRule },
      activeAttemptsCount: activeAttemptsAggregate.data().count,
      results: resultPageDocs.map((item) => ({ ...item.data(), attemptId: item.id })),
      totalResultsCount,
      unresolvedResultsCount,
      nextResultsCursor,
      registrationsCount: Number(quiz.registeredCount ?? 0),
      fairPlayCases: fairPlayPageDocs.map((item) => ({ ...item.data(), id: item.id })),
      fairPlayCasesCount,
      unresolvedFairPlayCasesCount,
      nextFairPlayCursor,
      rewardClaim: rewardClaimData,
      rewardReviewReady: quiz.challengeType === "REWARD"
        && Number(quiz.rewardChallenge?.scoredSubmissionCount ?? 0) >= Number(quiz.rewardChallenge?.acceptedSubmissionCount ?? 0),
      rewardScoringProgress: {
        accepted: Number(quiz.rewardChallenge?.acceptedSubmissionCount ?? 0),
        scored: Number(quiz.rewardChallenge?.scoredSubmissionCount ?? 0),
      },
      rewardCandidates: rewardCandidatePageDocs.map((item) => ({
        ...item.data(),
        id: item.id,
        ...(item.id === provisionalWinnerAttemptId && provisionalFairPlay ? { fairPlayCase: {
          status: String(provisionalFairPlay.status ?? ""),
          riskScore: Number(provisionalFairPlay.riskScore ?? 0),
          signals: Array.isArray(provisionalFairPlay.signals) ? provisionalFairPlay.signals : [],
          appealNote: typeof provisionalFairPlay.appealNote === "string" ? provisionalFairPlay.appealNote : "",
        } } : {}),
      })),
      rewardCandidatesCount,
      nextRewardCandidatesCursor,
      provisionalWinnerCandidate,
      missingResultsCount,
      reviewCapacityExceeded: false,
      finalizationInProgress,
      canFinalize: quiz.challengeType !== "REWARD"
        && quiz.status === "COMPLETED"
        && !finalizationInProgress
        && missingResultsCount === 0
        && totalResultsCount > 0
        && unresolvedResultsCount === 0
        && unresolvedFairPlayCasesCount === 0
        && !nextResultsCursor,
    });
  } catch (error) { next(error); }
});

/**
 * Controlled repair for an orphaned standard-challenge result. Preview is the
 * default. Applying a repair requires a moderator rationale and reconstructs
 * the result only from the original immutable answer and protected answer-key
 * records. Reward Challenges are excluded because their acceptance ordinal and
 * winner claim must be reconciled through the separate reward-scoring workflow.
 */
resultsRouter.post("/quizzes/:quizId/reconcile-missing-results", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const quizId = String(req.params.quizId ?? "");
    const apply = req.body?.apply === true;
    const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 1000) : "";
    const requestedLimit = Number.parseInt(String(req.body?.limit ?? 50), 10);
    const pageSize = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 50;
    const cursor = typeof req.body?.cursor === "string" ? req.body.cursor.trim().slice(0, 128) : "";
    if (apply && note.length < 12) {
      return fail(res, 400, "RECONCILIATION_NOTE_REQUIRED", "Applying result repairs requires an operator rationale of at least 12 characters.");
    }
    const quizRef = adminDb.collection("quizzes").doc(quizId);
    const quizSnapshot = await quizRef.get();
    if (!quizSnapshot.exists) return fail(res, 404, "QUIZ_NOT_FOUND", "Competition not found.");
    const quiz = quizSnapshot.data()!;
    if (!isPlatformModerator(req.firebaseUser!)) {
      return fail(res, 403, "PLATFORM_MODERATOR_REQUIRED", "Only a platform moderator or administrator can reconcile missing results.");
    }
    const activeFinalization = await adminDb.collection("result_finalization_jobs").doc(quizId).get();
    if (["PREPARING", "READY", "PROCESSING", "COMPLETE"].includes(String(activeFinalization.data()?.status ?? ""))) {
      return fail(res, 409, "FINALIZATION_IN_PROGRESS", "Result reconciliation is locked while or after a finalization job is active.");
    }
    if (quiz.challengeType === "REWARD") {
      return fail(res, 409, "REWARD_RECONCILIATION_SEPARATE", "Reward Challenge scoring must be reconciled through its dedicated accepted-submission and winner workflow.");
    }
    if (quiz.status !== "COMPLETED") {
      return fail(res, 409, "COMPETITION_NOT_CLOSED", "Only a closed competition can be reconciled.");
    }
    if (cursor && !/^[A-Za-z0-9_-]{1,128}$/.test(cursor)) {
      return fail(res, 400, "INVALID_RECONCILIATION_CURSOR", "The reconciliation cursor is invalid.");
    }

    let attemptsQuery = adminDb.collection("quiz_attempts")
      .where("quizId", "==", quizId)
      .where("status", "==", "SUBMITTED")
      .orderBy(FieldPath.documentId())
      .limit(pageSize);
    if (cursor) attemptsQuery = attemptsQuery.startAfter(cursor);
    const attemptsSnapshot = await attemptsQuery.get();
    const scoringConfig = {
      pointsPerCorrect: Number(quiz.scoringConfig?.pointsPerCorrect ?? 10),
      negativeMarking: Number(quiz.scoringConfig?.negativeMarking ?? 0),
    };

    const prepared = await Promise.all(attemptsSnapshot.docs.map(async (attemptDoc) => {
      const attempt = attemptDoc.data();
      const questionOrder = Array.isArray(attempt.questionOrder)
        ? attempt.questionOrder.filter((id: unknown): id is string => typeof id === "string")
        : [];
      if (attempt.isAdminPreview === true || !String(attempt.userId ?? "")
        || questionOrder.length < 1 || questionOrder.length > 200
        || new Set(questionOrder).size !== questionOrder.length
        || Number(attempt.currentQuestionIndex ?? 0) < questionOrder.length) {
        return { safe: false as const, attemptId: attemptDoc.id, reason: "ATTEMPT_METADATA_INCOMPLETE" };
      }

      const profileRef = adminDb.collection("users").doc(String(attempt.userId));
      const resultRef = adminDb.collection("quiz_results").doc(attemptDoc.id);
      const [identitySnapshots, questionSnapshots, answerSnapshots, keySnapshots] = await Promise.all([
        adminDb.getAll(profileRef, resultRef),
        readInBatches(questionOrder, (batch) => adminDb.getAll(
          ...batch.map((id) => quizRef.collection("questions").doc(id)),
        ), 100),
        readInBatches(questionOrder, (batch) => adminDb.getAll(
          ...batch.map((id) => adminDb.collection("quiz_answers").doc(recoveryAnswerDocumentId(attemptDoc.id, id))),
        ), 100),
        readInBatches(questionOrder, (batch) => adminDb.getAll(
          ...batch.map((id) => quizRef.collection("answer_keys").doc(id)),
        ), 100),
      ]);
      const profileSnapshot = identitySnapshots[0]!;
      const existingResult = identitySnapshots[1]!;
      if (existingResult.exists) return { safe: false as const, attemptId: attemptDoc.id, reason: "RESULT_ALREADY_EXISTS" };
      if (!profileSnapshot.exists) return { safe: false as const, attemptId: attemptDoc.id, reason: "PARTICIPANT_PROFILE_MISSING" };
      if (questionSnapshots.some((item) => !item.exists)) return { safe: false as const, attemptId: attemptDoc.id, reason: "QUESTION_RECORD_MISSING" };
      if (keySnapshots.some((item) => !item.exists)) return { safe: false as const, attemptId: attemptDoc.id, reason: "PROTECTED_ANSWER_KEY_MISSING" };
      if (answerSnapshots.some((item) => !item.exists)) return { safe: false as const, attemptId: attemptDoc.id, reason: "ANSWER_RECORD_MISSING" };

      const answers = answerSnapshots.map((item, index) => {
        const data = item.data()!;
        const questionId = questionOrder[index]!;
        const optionCount = Array.isArray(questionSnapshots[index]!.data()?.options)
          ? questionSnapshots[index]!.data()!.options.length
          : 0;
        const selectedOptionIndex = Number(data.selectedOptionIndex);
        const responseMs = Number(data.responseMs);
        const validAnswer = data.attemptId === attemptDoc.id
          && data.quizId === quizId
          && data.userId === attempt.userId
          && data.questionId === questionId
          && Number.isInteger(selectedOptionIndex)
          && selectedOptionIndex >= -1
          && selectedOptionIndex < optionCount
          && Number.isFinite(responseMs)
          && responseMs >= 0;
        if (!validAnswer) throw Object.assign(new Error("An original answer record is inconsistent."), { attemptId: attemptDoc.id, reason: "ANSWER_RECORD_INVALID" });
        return { questionId, selectedOptionIndex, responseMs, timedOut: data.timedOut === true };
      });
      const answerKeys = keySnapshots.map((item, index) => {
        const correctOptionIndex = Number(item.data()?.correctOptionIndex);
        const optionCount = Array.isArray(questionSnapshots[index]!.data()?.options)
          ? questionSnapshots[index]!.data()!.options.length
          : 0;
        if (!Number.isInteger(correctOptionIndex) || correctOptionIndex < 0 || correctOptionIndex >= optionCount) {
          throw Object.assign(new Error("A protected answer key is inconsistent."), { attemptId: attemptDoc.id, reason: "ANSWER_KEY_INVALID" });
        }
        return { questionId: item.id, correctOptionIndex };
      });
      const scoring = calculateAttemptScore(questionOrder, answers, answerKeys, scoringConfig);
      const completedAtMs = Number(attempt.completedAtMs ?? 0);
      if (!Number.isSafeInteger(completedAtMs) || completedAtMs <= 0) {
        return { safe: false as const, attemptId: attemptDoc.id, reason: "COMPLETION_TIMESTAMP_MISSING" };
      }
      const focusLossCount = Number.isSafeInteger(attempt.focusLossCount) && attempt.focusLossCount >= 0
        ? Number(attempt.focusLossCount)
        : 0;
      const user = profileSnapshot.data()!;
      const record = {
        attemptId: attemptDoc.id,
        quizId,
        userId: String(attempt.userId),
        userName: String(user.displayName ?? "QUIZARE member"),
        handle: String(user.handle ?? ""),
        ...scoring,
        totalQuestions: questionOrder.length,
        completedAtMs,
        finalized: false,
        completionStatus: focusLossCount >= 3 ? "UNDER_REVIEW" : "PENDING_VERIFICATION",
        focusLossCount,
        reconciliation: { method: "ORIGINAL_ANSWERS_AND_PROTECTED_KEYS", operatorId: uid },
      };
      return { safe: true as const, attemptId: attemptDoc.id, userId: String(attempt.userId), score: scoring.score, correctCount: scoring.correctCount, record, questionOrder, focusLossCount };
    }));

    const safeCandidates = prepared.filter((item): item is Extract<typeof item, { safe: true }> => item.safe);
    const skipped = prepared.filter((item) => !item.safe).map((item) => ({ attemptId: item.attemptId, reason: item.reason }));
    let repairedCount = 0;
    let duplicateCount = 0;
    if (apply) {
      for (const candidate of safeCandidates) {
        const attemptRef = adminDb.collection("quiz_attempts").doc(candidate.attemptId);
        const resultRef = adminDb.collection("quiz_results").doc(candidate.attemptId);
        const profileRef = adminDb.collection("users").doc(candidate.userId);
        const fairPlayRef = adminDb.collection("fairplay_cases").doc(`fp_${candidate.attemptId}`);
        const outcome = await adminDb.runTransaction(async (tx) => {
          const finalizationJobRef = adminDb.collection("result_finalization_jobs").doc(quizId);
          const [freshQuiz, freshAttempt, freshResult, freshProfile, fairPlay, finalizationJob] = await Promise.all([
            tx.get(quizRef), tx.get(attemptRef), tx.get(resultRef), tx.get(profileRef), tx.get(fairPlayRef), tx.get(finalizationJobRef),
          ]);
          if (["PREPARING", "READY", "PROCESSING", "COMPLETE"].includes(String(finalizationJob.data()?.status ?? ""))) {
            throw Object.assign(new Error("Result reconciliation is locked while a finalization job is active."), {
              status: 409, code: "FINALIZATION_IN_PROGRESS",
            });
          }
          if (freshResult.exists) return "DUPLICATE" as const;
          if (!freshQuiz.exists || freshQuiz.data()?.status !== "COMPLETED" || freshQuiz.data()?.challengeType === "REWARD"
            || !freshAttempt.exists || freshAttempt.data()?.quizId !== quizId
            || freshAttempt.data()?.userId !== candidate.userId || freshAttempt.data()?.status !== "SUBMITTED"
            || !freshProfile.exists
            || Number(freshQuiz.data()?.scoringConfig?.pointsPerCorrect ?? 10) !== scoringConfig.pointsPerCorrect
            || Number(freshQuiz.data()?.scoringConfig?.negativeMarking ?? 0) !== scoringConfig.negativeMarking
            || JSON.stringify(freshAttempt.data()?.questionOrder ?? []) !== JSON.stringify(candidate.questionOrder)) {
            throw Object.assign(new Error("The attempt or competition changed during reconciliation. Run a fresh preview before applying."), {
              status: 409, code: "RECONCILIATION_STATE_CHANGED",
            });
          }
          const existingAttemptSnapshot = freshAttempt.data()!;
          const alreadyCountedAsSubmitted = typeof existingAttemptSnapshot.result === "object"
            && existingAttemptSnapshot.result !== null;
          tx.create(resultRef, candidate.record);
          tx.update(attemptRef, {
            result: candidate.record,
            score: candidate.record.score,
            correctCount: candidate.record.correctCount,
            reconciledAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
          tx.update(quizRef, { resultReviewVersion: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
          if (!alreadyCountedAsSubmitted) {
            tx.update(profileRef, { quizzesPlayed: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
          }
          tx.create(adminDb.collection("audit_logs").doc(), {
            actorId: uid,
            actorName: String(req.firebaseUser?.name ?? "QUIZARE moderator"),
            action: "RESULT_RECONCILIATION_REPAIRED",
            targetId: candidate.attemptId,
            summary: `Moderator reconstructed a missing standard-challenge result from immutable answer records. Rationale: ${note}`,
            createdAt: FieldValue.serverTimestamp(),
          });
          if (candidate.focusLossCount >= 3 && !fairPlay.exists) {
            tx.create(fairPlayRef, {
              id: fairPlayRef.id, attemptId: candidate.attemptId, quizId,
              userId: candidate.userId, userName: candidate.record.userName,
              riskScore: Math.min(30, candidate.focusLossCount * 7),
              signals: [`Repeated focus-loss events recorded (${candidate.focusLossCount}) during the timed competition.`],
              status: "FLAGGED_FOR_REVIEW", createdAt: FieldValue.serverTimestamp(),
            });
          }
          return "REPAIRED" as const;
        });
        if (outcome === "REPAIRED") repairedCount += 1;
        else duplicateCount += 1;
      }
    }

    return res.json({
      mode: apply ? "APPLIED" : "PREVIEW",
      quizId,
      scanned: attemptsSnapshot.size,
      safeCandidateCount: safeCandidates.length,
      repairedCount,
      duplicateCount,
      skipped,
      candidates: safeCandidates.map(({ attemptId, userId, score, correctCount }) => ({ attemptId, userId, score, correctCount })),
      nextCursor: attemptsSnapshot.size === pageSize ? attemptsSnapshot.docs[attemptsSnapshot.docs.length - 1]?.id ?? null : null,
      message: apply
        ? `${repairedCount} orphaned result(s) repaired. Each repair is recorded in the audit history.`
        : `Preview found ${safeCandidates.length} safely reconstructable orphaned result(s). No records were changed.`,
    });
  } catch (error) {
    if (typeof error === "object" && error !== null && "attemptId" in error && "reason" in error) {
      return fail(res, 409, String((error as { reason?: unknown }).reason ?? "RECORD_INVALID"), "An answer or protected answer-key record is inconsistent; the attempt was not repaired.");
    }
    next(error);
  }
});

resultsRouter.post("/quizzes/:quizId/close", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const quizId = String(req.params.quizId ?? "");
    const quizRef = adminDb.collection("quizzes").doc(quizId);
    const profileRef = adminDb.collection("users").doc(uid);
    const runCloseTransaction = (useCompositeIndex: boolean) => {
      const activeQuery = useCompositeIndex
        ? adminDb.collection("quiz_attempts").where("quizId", "==", quizId).where("status", "==", "IN_PROGRESS").limit(451)
        : adminDb.collection("quiz_attempts").where("quizId", "==", quizId).limit(451);
      return adminDb.runTransaction(async (tx) => {
        const [quizSnapshot, attemptSnapshots, profile] = await Promise.all([tx.get(quizRef), tx.get(activeQuery), tx.get(profileRef)]);
        if (!quizSnapshot.exists) throw Object.assign(new Error("Competition not found."), { status: 404, code: "QUIZ_NOT_FOUND" });
        const quiz = quizSnapshot.data()!;
        if (!isPlatformModerator(req.firebaseUser!)) throw Object.assign(new Error("Only a platform moderator or administrator can close this competition."), { status: 403, code: "PLATFORM_MODERATOR_REQUIRED" });
        if (quiz.status === "COMPLETED" || quiz.status === "RESULTS_FINALIZED") return { alreadyClosed: true, abandonedAttempts: 0 };
        if (quiz.status !== "LIVE") throw Object.assign(new Error("Only a live competition can be closed."), { status: 409, code: "COMPETITION_NOT_LIVE" });
        const activeDocs = useCompositeIndex
          ? attemptSnapshots.docs
          : attemptSnapshots.docs.filter((item) => item.data().status === "IN_PROGRESS");
        if (attemptSnapshots.size > 450) throw Object.assign(new Error("This competition has too many attempts for safe closure while the composite index is unavailable. Wait for the index to finish building and retry."), { status: 503, code: "ATTEMPT_INDEX_REQUIRED" });
        const now = Date.now();
        const staleAfterMs = Math.max(5 * 60_000, Number(quiz.questionCount ?? 1) * 10_000 + 5 * 60_000);
        const staleAttempts = activeDocs.filter((item) => now - Number(item.data().startedAtMs ?? now) > staleAfterMs);
        const stillActive = activeDocs.filter((item) => !staleAttempts.some((stale) => stale.id === item.id));
        if (stillActive.length) throw Object.assign(new Error(`${stillActive.length} participant attempt(s) are still active. Allow them to finish before closing.`), { status: 409, code: "ATTEMPTS_STILL_ACTIVE" });
        for (const item of staleAttempts) {
          tx.update(item.ref, { status: "ABANDONED", abandonedAtMs: now, updatedAt: FieldValue.serverTimestamp() });
        }
        tx.update(quizRef, { status: "COMPLETED", updatedAt: FieldValue.serverTimestamp(), updatedAtMs: now });
        tx.create(adminDb.collection("audit_logs").doc(), {
          actorId: uid, actorName: String(profile.data()?.displayName ?? "Competition Moderator"),
          action: "COMPETITION_CLOSED", targetId: quizId,
          summary: `Moderator closed the live competition for result verification. ${staleAttempts.length} stale incomplete session(s) were marked abandoned.`,
          createdAt: FieldValue.serverTimestamp(),
        });
        return { alreadyClosed: false, abandonedAttempts: staleAttempts.length };
      });
    };
    const closed = await runIndexedQueryWithFallback(
      () => runCloseTransaction(true),
      () => runCloseTransaction(false),
    );
    return res.json({
      message: closed.alreadyClosed ? "Competition is already closed." : "Competition closed. Results are ready for moderator verification.",
      status: "COMPLETED",
      abandonedAttempts: closed.abandonedAttempts,
    });
  } catch (error) { next(error); }
});

resultsRouter.post("/quizzes/:quizId/attempts/:attemptId/review", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const quizId = String(req.params.quizId ?? "");
    const attemptId = String(req.params.attemptId ?? "");
    const decision = req.body?.decision;
    const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 1000) : "";
    if (!["CLEARED", "DISQUALIFIED"].includes(decision) || note.length < 8) return fail(res, 400, "INVALID_REVIEW", "Choose a valid decision and provide a review note of at least 8 characters.");
    const { snapshot, quiz } = await loadQuiz(quizId);
    if (!snapshot.exists || !quiz) return fail(res, 404, "QUIZ_NOT_FOUND", "Competition not found.");
    if (!isPlatformModerator(req.firebaseUser!)) return fail(res, 403, "PLATFORM_MODERATOR_REQUIRED", "Only a platform moderator or administrator can review participant results.");
    if (!["COMPLETED", "RESULTS_FINALIZED"].includes(String(quiz.status))) return fail(res, 409, "COMPETITION_NOT_CLOSED", "Close the competition before reviewing results.");
    const quizRef = adminDb.collection("quizzes").doc(quizId);
    const resultRef = adminDb.collection("quiz_results").doc(attemptId);
    const attemptRef = adminDb.collection("quiz_attempts").doc(attemptId);
    const profileRef = adminDb.collection("users").doc(uid);
    const fairPlayRef = adminDb.collection("fairplay_cases").doc(`fp_${attemptId}`);
    const finalizationJobRef = adminDb.collection("result_finalization_jobs").doc(quizId);
    const result = await adminDb.runTransaction(async (tx) => {
      const [currentQuiz, resultSnapshot, attemptSnapshot, profileSnapshot, fairPlaySnapshot, finalizationJob] = await Promise.all([
        tx.get(quizRef), tx.get(resultRef), tx.get(attemptRef), tx.get(profileRef), tx.get(fairPlayRef), tx.get(finalizationJobRef),
      ]);
      if (!resultSnapshot.exists || !attemptSnapshot.exists || attemptSnapshot.data()?.quizId !== quizId || resultSnapshot.data()?.quizId !== quizId) {
        throw Object.assign(new Error("Participant result not found for this competition."), { status: 404, code: "RESULT_NOT_FOUND" });
      }
      if (quiz.status === "RESULTS_FINALIZED" || resultSnapshot.data()?.finalized === true) {
        throw Object.assign(new Error("Finalized results cannot be changed."), { status: 409, code: "RESULTS_LOCKED" });
      }
      if (["PREPARING", "READY", "PROCESSING"].includes(String(finalizationJob.data()?.status ?? ""))) {
        throw Object.assign(new Error("Result review is locked while finalization is being prepared or processed."), { status: 409, code: "FINALIZATION_IN_PROGRESS" });
      }
      if (!currentQuiz.exists || currentQuiz.data()?.status !== "COMPLETED") {
        throw Object.assign(new Error("Competition state changed before the result review could be recorded."), { status: 409, code: "COMPETITION_STATE_CHANGED" });
      }
      const fairPlayStatus = String(fairPlaySnapshot.data()?.status ?? "");
      if (fairPlaySnapshot.exists
        && ["CLEARED_BY_MODERATOR", "DISQUALIFIED_BY_MODERATOR"].includes(fairPlayStatus)) {
        const appealWasSubmitted = Boolean(fairPlaySnapshot.data()?.appealedAt);
        throw Object.assign(new Error(appealWasSubmitted
          ? "This FairPlay appeal has already received its independent decision."
          : "This FairPlay case has already been resolved."), {
          status: 409,
          code: appealWasSubmitted ? "FAIRPLAY_APPEAL_ALREADY_DECIDED" : "FAIRPLAY_ALREADY_RESOLVED",
        });
      }
      if (fairPlayStatus === "APPEAL_SUBMITTED" && fairPlaySnapshot.data()?.appealDecisionAt) {
        throw Object.assign(new Error("This FairPlay appeal has already received its independent decision."), {
          status: 409, code: "FAIRPLAY_APPEAL_ALREADY_DECIDED",
        });
      }
      if (fairPlayStatus === "APPEAL_SUBMITTED") {
        const originalDecisionBy = String(fairPlaySnapshot.data()?.resolvedBy ?? "");
        if (fairPlaySnapshot.data()?.appealSubmittedFromStatus === "DISQUALIFIED_BY_MODERATOR"
          && !originalDecisionBy) {
          throw Object.assign(new Error("The original FairPlay decision-maker cannot be verified, so this appeal must be escalated for manual case reconciliation."), {
            status: 409, code: "FAIRPLAY_APPEAL_ORIGINAL_DECISION_MISSING",
          });
        }
        if (!isIndependentFairPlayAppealReviewer({
          actorId: uid,
          creatorId: String(currentQuiz.data()?.creatorId ?? ""),
          reviewerId: String(currentQuiz.data()?.reviewerId ?? ""),
          participantId: String(resultSnapshot.data()?.userId ?? ""),
          originalDecisionBy,
        })) {
          throw Object.assign(new Error("A FairPlay appeal must be decided by a moderator independent of the participant, creator, assigned reviewer and original decision-maker."), {
            status: 403, code: "FAIRPLAY_APPEAL_REVIEW_CONFLICT",
          });
        }
      }
      const status = decision === "CLEARED" ? "VERIFIED" : "DISQUALIFIED";
      tx.update(resultRef, { completionStatus: status, moderatorDecision: decision, moderatorDecisionNote: note, reviewedBy: uid, reviewedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      tx.update(attemptRef, { status: decision === "CLEARED" ? "VERIFIED" : "DISQUALIFIED", updatedAt: FieldValue.serverTimestamp() });
      tx.update(quizRef, { resultReviewVersion: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
      if (fairPlaySnapshot.exists) {
        const resolvingAppeal = fairPlayStatus === "APPEAL_SUBMITTED";
        tx.update(fairPlayRef, {
          status: decision === "CLEARED" ? "CLEARED_BY_MODERATOR" : "DISQUALIFIED_BY_MODERATOR",
          moderatorDecisionNote: note,
          resolvedBy: uid,
          resolvedAt: FieldValue.serverTimestamp(),
          ...(resolvingAppeal ? {
            appealDecision: decision,
            appealDecisionBy: uid,
            appealDecisionAt: FieldValue.serverTimestamp(),
          } : {}),
        });
      }
      tx.create(adminDb.collection("audit_logs").doc(), {
        actorId: uid, actorName: String(profileSnapshot.data()?.displayName ?? "Competition Moderator"),
        action: `RESULT_${decision}`, targetId: attemptId,
        summary: `Moderator ${decision.toLowerCase()} participant result: ${note}`,
        createdAt: FieldValue.serverTimestamp(),
      });
      return { attemptId, completionStatus: status, moderatorDecision: decision };
    });
    return res.json({ ...result, message: decision === "CLEARED" ? "Result cleared and marked verified." : "Attempt disqualified. The decision has been recorded." });
  } catch (error) { next(error); }
});

resultsRouter.post("/quizzes/:quizId/reward-claim/review", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const quizId = String(req.params.quizId ?? "");
    const decision = req.body?.decision;
    const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 1000) : "";
    if (!["CONFIRM", "DISQUALIFIED"].includes(decision) || note.length < 8) {
      return fail(res, 400, "INVALID_REWARD_REVIEW", "Choose a valid reward-winner decision and provide an evidence-based note of at least 8 characters.");
    }
    const quizRef = adminDb.collection("quizzes").doc(quizId);
    const claimRef = adminDb.collection("reward_challenge_claims").doc(quizId);
    const profileRef = adminDb.collection("users").doc(uid);
    const now = Date.now();
    const outcome = await adminDb.runTransaction(async (tx) => {
      const [quizSnapshot, claimSnapshot, profileSnapshot] = await Promise.all([
        tx.get(quizRef), tx.get(claimRef), tx.get(profileRef),
      ]);
      if (!quizSnapshot.exists || quizSnapshot.data()?.challengeType !== "REWARD") {
        throw Object.assign(new Error("Reward Challenge not found."), { status: 404, code: "REWARD_CHALLENGE_NOT_FOUND" });
      }
      const quiz = quizSnapshot.data()!;
      if (!isPlatformModerator(req.firebaseUser!)) {
        throw Object.assign(new Error("Only a platform moderator or administrator can verify a Reward Challenge winner."), { status: 403, code: "PLATFORM_MODERATOR_REQUIRED" });
      }
      if (!claimSnapshot.exists) throw Object.assign(new Error("No provisional reward claim is available for review."), { status: 409, code: "REWARD_CLAIM_NOT_FOUND" });
      const claim = claimSnapshot.data() as RewardClaim;
      if (claim.status !== "RESERVED" || !claim.provisionalWinnerAttemptId || !claim.provisionalWinnerUserId) {
        throw Object.assign(new Error("There is no provisional winner awaiting review."), { status: 409, code: "REWARD_CLAIM_NOT_REVIEWABLE" });
      }
      const acceptedSubmissionCount = Number(quiz.rewardChallenge?.acceptedSubmissionCount ?? 0);
      const scoredSubmissionCount = Number(quiz.rewardChallenge?.scoredSubmissionCount ?? 0);
      if (scoredSubmissionCount < acceptedSubmissionCount) {
        throw Object.assign(new Error("Winner review is paused until every server-accepted final submission has completed scoring. This protects the true first-perfect-score order."), { status: 409, code: "REWARD_SCORING_IN_PROGRESS" });
      }
      const attemptId = claim.provisionalWinnerAttemptId;
      const resultRef = adminDb.collection("quiz_results").doc(attemptId);
      const attemptRef = adminDb.collection("quiz_attempts").doc(attemptId);
      const candidateRef = claimRef.collection("candidates").doc(attemptId);
      const fairPlayRef = adminDb.collection("fairplay_cases").doc(`fp_${attemptId}`);
      const [resultSnapshot, attemptSnapshot, candidateSnapshot, fairPlaySnapshot] = await Promise.all([
        tx.get(resultRef), tx.get(attemptRef), tx.get(candidateRef), tx.get(fairPlayRef),
      ]);
      if (!resultSnapshot.exists || !attemptSnapshot.exists || !candidateSnapshot.exists
        || resultSnapshot.data()?.userId !== claim.provisionalWinnerUserId
        || resultSnapshot.data()?.quizId !== quizId
        || attemptSnapshot.data()?.quizId !== quizId) {
        throw Object.assign(new Error("The provisional winner's verified attempt record could not be reconciled."), { status: 409, code: "REWARD_CANDIDATE_MISMATCH" });
      }
      if (decision === "CONFIRM") {
        const confirmed = confirmRewardWinner({ ...claim, status: "AWAITING_REVIEW" }, now);
        if (!confirmed) throw Object.assign(new Error("The provisional winner could not be confirmed."), { status: 409, code: "REWARD_CONFIRMATION_FAILED" });
        tx.update(claimRef, { ...confirmed, reviewedBy: uid, reviewNote: note, updatedAt: FieldValue.serverTimestamp() });
        tx.update(quizRef, {
          status: "COMPLETED",
          completedAtMs: now,
          "rewardChallenge.status": "AWARDED",
          "rewardChallenge.provisionalWinnerUserId": null,
          "rewardChallenge.confirmedWinnerUserId": confirmed.confirmedWinnerUserId,
          updatedAt: FieldValue.serverTimestamp(),
          updatedAtMs: now,
        });
        tx.update(resultRef, { completionStatus: "VERIFIED", moderatorDecision: "REWARD_WINNER_CONFIRMED", moderatorDecisionNote: note, reviewedBy: uid, reviewedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        tx.update(attemptRef, { status: "VERIFIED", updatedAt: FieldValue.serverTimestamp() });
        tx.update(candidateRef, { reviewStatus: "CONFIRMED", reviewedBy: uid, reviewNote: note, reviewedAt: FieldValue.serverTimestamp() });
        if (fairPlaySnapshot.exists) tx.update(fairPlayRef, {
          status: "CLEARED_BY_MODERATOR", moderatorDecisionNote: note,
          resolvedBy: uid, resolvedAt: FieldValue.serverTimestamp(),
        });
        tx.create(adminDb.collection("audit_logs").doc(), {
          actorId: uid, actorName: String(profileSnapshot.data()?.displayName ?? "Competition Moderator"),
          action: "REWARD_WINNER_CONFIRMED", targetId: quizId,
          summary: `Moderator confirmed the first-perfect-score Reward Challenge winner: ${note}`,
          createdAt: FieldValue.serverTimestamp(),
        });
        return { status: "CONFIRMED", winnerAttemptId: attemptId, promotedAttemptId: null };
      }

      const disqualified = disqualifyRewardWinner(claim);
      if (!disqualified) throw Object.assign(new Error("The provisional winner could not be disqualified."), { status: 409, code: "REWARD_DISQUALIFICATION_FAILED" });
      // The claim is always reserved for the earliest accepted, non-disqualified
      // perfect score after all accepted submissions have been scored. Walk from
      // the current ordinal one record at a time; never truncate at 450 candidates.
      const candidateQuery = claimRef.collection("candidates").orderBy("acceptedOrdinal");
      let candidateCursor: FirebaseFirestore.DocumentSnapshot = candidateSnapshot;
      let nextCandidate: RewardQualifier | undefined;
      let scannedCandidates = 0;
      while (scannedCandidates < REWARD_CANDIDATE_PROMOTION_SCAN_LIMIT) {
        const pageSize = Math.min(100, REWARD_CANDIDATE_PROMOTION_SCAN_LIMIT - scannedCandidates);
        const page = await tx.get(candidateQuery.startAfter(candidateCursor).limit(pageSize));
        if (page.empty) break;
        for (const nextDocument of page.docs) {
          scannedCandidates += 1;
          candidateCursor = nextDocument;
          if (nextDocument.data().reviewStatus !== "DISQUALIFIED") {
            nextCandidate = nextDocument.data() as RewardQualifier;
            break;
          }
        }
        if (nextCandidate || page.size < pageSize) break;
      }
      if (!nextCandidate && scannedCandidates >= REWARD_CANDIDATE_PROMOTION_SCAN_LIMIT) {
        throw Object.assign(new Error("Reward candidate promotion exceeded the bounded review scan. The claim remains unchanged and requires an operator-assisted continuation."), { status: 409, code: "REWARD_CANDIDATE_SCAN_LIMIT" });
      }
      const promoted = promoteNextRewardQualifier(disqualified, nextCandidate ? [nextCandidate] : [], [attemptId], now);
      if (!promoted) throw Object.assign(new Error("Unable to reopen the reward claim after disqualification."), { status: 409, code: "REWARD_REOPEN_FAILED" });
      tx.update(resultRef, { completionStatus: "DISQUALIFIED", moderatorDecision: "DISQUALIFIED", moderatorDecisionNote: note, reviewedBy: uid, reviewedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      tx.update(attemptRef, { status: "DISQUALIFIED", updatedAt: FieldValue.serverTimestamp() });
      tx.update(candidateRef, { reviewStatus: "DISQUALIFIED", reviewedBy: uid, reviewNote: note, reviewedAt: FieldValue.serverTimestamp() });
      if (fairPlaySnapshot.exists) tx.update(fairPlayRef, {
        status: "DISQUALIFIED_BY_MODERATOR", moderatorDecisionNote: note,
        resolvedBy: uid, resolvedAt: FieldValue.serverTimestamp(),
      });
      tx.update(claimRef, { ...promoted, reviewedBy: uid, reviewNote: note, updatedAt: FieldValue.serverTimestamp() });
      const rewardWindowClosed = now > Number(quiz.rewardChallenge?.endsAtMs ?? 0);
      tx.update(quizRef, {
        ...(rewardWindowClosed ? { status: "COMPLETED", updatedAtMs: now } : {}),
        "rewardChallenge.status": promoted.status === "RESERVED" ? "WINNER_PENDING_VERIFICATION" : (rewardWindowClosed ? "EXPIRED" : "LIVE"),
        "rewardChallenge.provisionalWinnerUserId": promoted.provisionalWinnerUserId,
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(adminDb.collection("audit_logs").doc(), {
        actorId: uid, actorName: String(profileSnapshot.data()?.displayName ?? "Competition Moderator"),
        action: "REWARD_WINNER_DISQUALIFIED", targetId: quizId,
        summary: `Moderator disqualified a provisional Reward Challenge winner and advanced the claim: ${note}`,
        createdAt: FieldValue.serverTimestamp(),
      });
      return { status: promoted.status, winnerAttemptId: attemptId, promotedAttemptId: promoted.provisionalWinnerAttemptId };
    });
    return res.json({
      ...outcome,
      message: outcome.status === "CONFIRMED"
        ? "Reward winner verified. The reward is recorded as awarded and remains unpaid pending payout integration."
        : outcome.promotedAttemptId
          ? "Provisional winner disqualified. The next eligible perfect-score candidate is now awaiting review."
          : "Provisional winner disqualified. No further perfect-score candidate is currently available.",
    });
  } catch (error) { next(error); }
});

resultsRouter.post("/quizzes/:quizId/tie-break", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const quizId = String(req.params.quizId ?? "");
    const score = Number(req.body?.score);
    const attemptIds = req.body?.attemptIds;
    const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 1000) : "";
    if (!Number.isFinite(score) || !Array.isArray(attemptIds) || attemptIds.length < 2 || attemptIds.length > 200
      || new Set(attemptIds).size !== attemptIds.length || attemptIds.some((id) => typeof id !== "string")
      || note.length < 8) {
      return fail(res, 400, "INVALID_TIE_BREAK", "Provide the tied participants in final order and a review note of at least 8 characters.");
    }
    const { snapshot, quiz } = await loadQuiz(quizId);
    if (!snapshot.exists || !quiz) return fail(res, 404, "QUIZ_NOT_FOUND", "Competition not found.");
    if (!isPlatformModerator(req.firebaseUser!)) return fail(res, 403, "PLATFORM_MODERATOR_REQUIRED", "Only a platform moderator or administrator can resolve standings ties.");
    if (quiz.status !== "COMPLETED" || quiz.scoringConfig?.tieBreakerRule !== "MODERATOR_REVIEW") {
      return fail(res, 409, "TIE_BREAK_UNAVAILABLE", "This competition is not awaiting a moderator tie-break.");
    }
    const quizRef = adminDb.collection("quizzes").doc(quizId);
    const expectedReviewVersion = Number(quiz.resultReviewVersion ?? 0);
    const allResults = await fetchQuizCollectionPages("quiz_results", quizId);
    const completeTieGroup = allResults
      .filter((doc) => Number(doc.data().score) === score && doc.data().completionStatus === "VERIFIED")
      .map((doc) => doc.id)
      .sort();
    const suppliedTieGroup = [...attemptIds].sort();
    if (completeTieGroup.length < 2 || completeTieGroup.length !== suppliedTieGroup.length
      || completeTieGroup.some((id, index) => id !== suppliedTieGroup[index])) {
      return fail(res, 409, "TIE_GROUP_MISMATCH", "The supplied participants must include every verified participant tied at this score.");
    }
    const refs = attemptIds.map((id: string) => adminDb.collection("quiz_results").doc(id));
    await adminDb.runTransaction(async (tx) => {
      const finalizationJobRef = adminDb.collection("result_finalization_jobs").doc(quizId);
      const [currentQuiz, finalizationJob, ...docs] = await Promise.all([
        tx.get(quizRef), tx.get(finalizationJobRef), ...refs.map((ref) => tx.get(ref)),
      ]);
      if (["PREPARING", "READY", "PROCESSING"].includes(String(finalizationJob.data()?.status ?? ""))) {
        throw Object.assign(new Error("Tie-break decisions are locked while result finalization is being prepared or processed."), { status: 409, code: "FINALIZATION_IN_PROGRESS" });
      }
      if (!currentQuiz.exists || currentQuiz.data()?.status !== "COMPLETED"
        || currentQuiz.data()?.scoringConfig?.tieBreakerRule !== "MODERATOR_REVIEW") {
        throw Object.assign(new Error("The competition has already been finalized or is no longer accepting tie-break decisions."), { status: 409, code: "RESULTS_LOCKED" });
      }
      if (Number(currentQuiz.data()?.resultReviewVersion ?? 0) !== expectedReviewVersion) {
        throw Object.assign(new Error("Participant reviews changed while this tie-break was being prepared. Refresh the results and try again."), {
          status: 409, code: "TIE_BREAK_STATE_CHANGED",
        });
      }
      if (docs.some((doc) => !doc.exists || doc.data()?.finalized === true || doc.data()?.quizId !== quizId
        || Number(doc.data()?.score) !== score || doc.data()?.completionStatus !== "VERIFIED")) {
        throw Object.assign(new Error("The supplied participants are not a valid verified tie group."), { status: 409, code: "TIE_GROUP_MISMATCH" });
      }
      refs.forEach((ref, index) => tx.update(ref, {
        moderatorRank: index + 1, tieBreakNote: note, tieBrokenBy: uid,
        tieBrokenAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
      }));
      tx.update(quizRef, { resultReviewVersion: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
      tx.create(adminDb.collection("audit_logs").doc(), {
        actorId: uid, actorName: String(req.firebaseUser?.name ?? "Competition Moderator"),
        action: "RESULT_TIE_BROKEN", targetId: quizId,
        summary: `Moderator resolved a ${attemptIds.length}-participant tie: ${note}`,
        createdAt: FieldValue.serverTimestamp(),
      });
    });
    return res.json({ message: "Tie-break order recorded.", attemptIds });
  } catch (error) { next(error); }
});

resultsRouter.post("/quizzes/:quizId/finalize", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const quizId = String(req.params.quizId ?? "");
    const quizRef = adminDb.collection("quizzes").doc(quizId);
    const jobRef = adminDb.collection("result_finalization_jobs").doc(quizId);
    const leaderboardRef = adminDb.collection("leaderboards").doc(quizId);
    const blockPreparation = async (reasonCode: string, reasonMessage: string) => {
      await adminDb.runTransaction(async (tx) => {
        const current = await tx.get(jobRef);
        if (current.exists && current.data()?.status === "PREPARING" && current.data()?.preparedBy === uid) {
          tx.update(jobRef, {
            status: "BLOCKED", blockedReason: reasonCode, blockedMessage: reasonMessage.slice(0, 500),
            blockedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
          });
        }
      });
    };
    const initial = await loadQuiz(quizId);
    if (!initial.snapshot.exists || !initial.quiz) return fail(res, 404, "QUIZ_NOT_FOUND", "Competition not found.");
    if (!isPlatformModerator(req.firebaseUser!)) return fail(res, 403, "PLATFORM_MODERATOR_REQUIRED", "Only a platform moderator or administrator can finalize results.");
    if (initial.quiz.challengeType === "REWARD") return fail(res, 409, "REWARD_FINALIZATION_SEPARATE", "Reward Challenges use the dedicated single-winner verification workflow.");
    if (initial.quiz.status === "RESULTS_FINALIZED") {
      const existingBoard = await leaderboardRef.get();
      if (existingBoard.exists) return res.json({
        complete: true, alreadyFinalized: true, message: "Results are already finalized.",
        participantCount: Number(existingBoard.data()?.participantCount ?? 0),
        prizePoolMinor: Number(existingBoard.data()?.prizePoolMinor ?? 0),
      });
    }
    if (initial.quiz.status !== "COMPLETED") return fail(res, 409, "COMPETITION_NOT_CLOSED", "Close the competition before finalizing results.");

    let jobSnapshot = await jobRef.get();
    let jobStatus = String(jobSnapshot.data()?.status ?? "");
    // Older prepared jobs may predate the FairPlay readiness gate. Recheck
    // before resuming them; appeals are locked once these job states are active.
    if (["READY", "PROCESSING", "COMPLETE"].includes(jobStatus)) {
      const [allFairPlayCases, resolvedFairPlayCases] = await Promise.all([
        adminDb.collection("fairplay_cases").where("quizId", "==", quizId).count().get(),
        adminDb.collection("fairplay_cases").where("quizId", "==", quizId)
          .where("status", "in", ["CLEARED_BY_MODERATOR", "DISQUALIFIED_BY_MODERATOR"]).count().get(),
      ]);
      const unresolvedFairPlayCount = Math.max(0,
        allFairPlayCases.data().count - resolvedFairPlayCases.data().count);
      if (unresolvedFairPlayCount > 0) {
        const message = `${unresolvedFairPlayCount} FairPlay case(s) still require moderator review before results can be finalized.`;
        await adminDb.runTransaction(async (tx) => {
          const currentJob = await tx.get(jobRef);
          if (["READY", "PROCESSING", "COMPLETE"].includes(String(currentJob.data()?.status ?? ""))) {
            tx.update(jobRef, {
              status: "BLOCKED",
              blockedReason: "FAIRPLAY_CASES_AWAITING_REVIEW",
              blockedMessage: message.slice(0, 500),
              blockedAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
            });
          }
        });
        return fail(res, 409, "FAIRPLAY_CASES_AWAITING_REVIEW", message);
      }
    }
    if (!["READY", "PROCESSING", "COMPLETE"].includes(jobStatus)) {
      await adminDb.runTransaction(async (tx) => {
        const [freshQuiz, freshJob] = await Promise.all([tx.get(quizRef), tx.get(jobRef)]);
        if (!freshQuiz.exists || freshQuiz.data()?.status !== "COMPLETED") {
          throw Object.assign(new Error("Competition state changed before finalization could be prepared."), { status: 409, code: "COMPETITION_NOT_CLOSED" });
        }
        if (freshQuiz.data()?.challengeType === "REWARD") {
          throw Object.assign(new Error("Reward Challenges use their dedicated winner workflow."), { status: 409, code: "REWARD_FINALIZATION_SEPARATE" });
        }
        const status = String(freshJob.data()?.status ?? "");
        if (["READY", "PROCESSING", "COMPLETE"].includes(status)) return;
        if (status === "PREPARING" && freshJob.data()?.preparedBy !== uid && req.firebaseUser?.admin !== true) {
          throw Object.assign(new Error("Another moderator is preparing this finalization. Resume it through the assigned moderator."), { status: 409, code: "FINALIZATION_PREPARATION_LOCKED" });
        }
        tx.set(jobRef, {
          quizId, status: "PREPARING", preparedBy: uid,
          preparationStartedAt: FieldValue.serverTimestamp(),
          blockedReason: FieldValue.delete(),
          blockedMessage: FieldValue.delete(),
          blockedAt: FieldValue.delete(),
          updatedAt: FieldValue.serverTimestamp(),
        }, { merge: true });
      });

      const [attemptDocs, resultDocs, transactionDocs, unresolvedFairPlayAggregate] = await Promise.all([
        fetchQuizCollectionPages("quiz_attempts", quizId),
        fetchQuizCollectionPages("quiz_results", quizId),
        fetchVerifiedTransactions(quizId),
        (async () => {
          const [allFairPlayCases, resolvedFairPlayCases] = await Promise.all([
            adminDb.collection("fairplay_cases").where("quizId", "==", quizId).count().get(),
            adminDb.collection("fairplay_cases").where("quizId", "==", quizId)
              .where("status", "in", ["CLEARED_BY_MODERATOR", "DISQUALIFIED_BY_MODERATOR"]).count().get(),
          ]);
          return Math.max(0, allFairPlayCases.data().count - resolvedFairPlayCases.data().count);
        })(),
      ]);
      if (resultDocs.length === 0) {
        await blockPreparation("NO_RESULTS", "There are no submitted participant results to finalize.");
        return fail(res, 409, "NO_RESULTS", "There are no submitted participant results to finalize.");
      }
      if (unresolvedFairPlayAggregate > 0) {
        const message = `${unresolvedFairPlayAggregate} FairPlay case(s) still require moderator review before results can be finalized.`;
        await blockPreparation("FAIRPLAY_CASES_AWAITING_REVIEW", message);
        return fail(res, 409, "FAIRPLAY_CASES_AWAITING_REVIEW", message);
      }
      if (resultDocs.length > FINALIZATION_MAX_RESULTS || attemptDocs.length > FINALIZATION_MAX_RESULTS || transactionDocs.length > FINALIZATION_MAX_RESULTS) {
        const message = `This competition exceeds the current supported finalization size of ${FINALIZATION_MAX_RESULTS.toLocaleString()} records. Contact operations for a larger controlled run.`;
        await blockPreparation("RESULT_SET_TOO_LARGE", message);
        return fail(res, 409, "RESULT_SET_TOO_LARGE", message);
      }
      const resultIds = new Set(resultDocs.map((item) => item.id));
      const scoredStatuses = new Set(["SUBMITTED", "VERIFIED", "DISQUALIFIED"]);
      const missingAttempts = attemptDocs.filter((item) =>
        scoredStatuses.has(String(item.data().status)) && !resultIds.has(item.id)
      );
      if (missingAttempts.length) {
        const message = `${missingAttempts.length} completed attempt(s) have no scored result record. Reconcile them before publishing standings.`;
        await blockPreparation("SUBMITTED_ATTEMPTS_MISSING_RESULTS", message);
        return fail(res, 409, "SUBMITTED_ATTEMPTS_MISSING_RESULTS", message);
      }

      // Validate the reverse relationship as well. A result must belong to an
      // existing attempt for this challenge, and both records must identify the
      // same participant and compatible completion state.
      const attemptsById = new Map(attemptDocs.map((item) => [item.id, item]));
      const invalidResultLinks = resultDocs.filter((resultDoc) => {
        const result = resultDoc.data();
        const attempt = attemptsById.get(resultDoc.id)?.data();
        if (!attempt || String(attempt.userId ?? "") !== String(result.userId ?? "")) return true;
        const resultStatus = String(result.completionStatus ?? "PENDING_VERIFICATION");
        const attemptStatus = String(attempt.status ?? "");
        if (resultStatus === "VERIFIED") return attemptStatus !== "VERIFIED";
        if (resultStatus === "DISQUALIFIED") return attemptStatus !== "DISQUALIFIED";
        return !scoredStatuses.has(attemptStatus);
      });
      if (invalidResultLinks.length) {
        const message = `${invalidResultLinks.length} result record(s) do not match an eligible participant attempt. Reconcile the attempt ownership and status before publishing standings.`;
        await blockPreparation("RESULT_ATTEMPT_MISMATCH", message);
        return fail(res, 409, "RESULT_ATTEMPT_MISMATCH", message);
      }

      const candidates = resultDocs.map(toCandidate);
      const unresolved = candidates.filter((item) => !["VERIFIED", "DISQUALIFIED"].includes(item.completionStatus));
      if (unresolved.length) {
        const message = `${unresolved.length} participant result(s) still require moderator review.`;
        await blockPreparation("RESULTS_AWAITING_REVIEW", message);
        return fail(res, 409, "RESULTS_AWAITING_REVIEW", message);
      }
      const tieRule = initial.quiz.scoringConfig?.tieBreakerRule ?? "FASTEST_TOTAL_TIME";
      const unresolvedTies = unresolvedModeratorTies(candidates, tieRule);
      if (unresolvedTies.length) {
        const message = `${unresolvedTies.length} score tie group(s) require an explicit moderator ordering.`;
        await blockPreparation("TIES_AWAITING_REVIEW", message);
        return fail(res, 409, "TIES_AWAITING_REVIEW", message);
      }

      const poolMinor = transactionDocs.reduce((sum, item) => sum + Math.max(0, Number(item.data().netPrizeContributionMinor ?? 0)), 0);
      const standings = buildFinalStandings(candidates, {
        tieBreakerRule: tieRule,
        prizeSplit: initial.quiz.prizeSplit ?? { firstPercent: 60, secondPercent: 25, thirdPercent: 15 },
      }, poolMinor);
      const standingsByAttempt = new Map(standings.map((item) => [item.attemptId, item]));
      const disqualifiedCount = candidates.length - standings.length;

      // A summary document is created atomically with RESULTS_FINALIZED. If
      // one exists while the challenge is still COMPLETED, treat it as legacy
      // state requiring reconciliation; never delete its existing entries.
      const existingLeaderboardSummary = await leaderboardRef.get();
      if (existingLeaderboardSummary.exists) {
        const message = "A leaderboard summary already exists while the challenge is not finalized. Reconcile the legacy board before retrying.";
        await blockPreparation("LEADERBOARD_SUMMARY_ALREADY_EXISTS", message);
        return fail(res, 409, "LEADERBOARD_SUMMARY_ALREADY_EXISTS", message);
      }

      const stagingCollection = jobRef.collection("entries");
      const oldStageDocs = await collectAllQueryPages(async (cursor: FirebaseFirestore.QueryDocumentSnapshot | null) => {
        let query = stagingCollection.orderBy(FieldPath.documentId()).limit(FINALIZATION_STAGE_PAGE_SIZE);
        if (cursor) query = query.startAfter(cursor);
        const page = await query.get();
        return {
          items: page.docs,
          nextCursor: page.size === FINALIZATION_STAGE_PAGE_SIZE ? page.docs[page.docs.length - 1] ?? null : null,
        };
      });
      for (let offset = 0; offset < oldStageDocs.length; offset += 450) {
        const batch = adminDb.batch();
        for (const old of oldStageDocs.slice(offset, offset + 450)) batch.delete(old.ref);
        await batch.commit();
      }

      // A blocked legacy job may already have published some entry documents
      // before the new FairPlay gate was introduced. Remove those stale rows
      // before staging corrected standings so a retry cannot retain users who
      // are no longer eligible.
      const leaderboardEntriesRef = leaderboardRef.collection("entries");
      const oldLeaderboardEntries = await collectBoundedQueryPages(async (
        cursor: FirebaseFirestore.QueryDocumentSnapshot | null,
        pageSize: number,
      ) => {
        let query = leaderboardEntriesRef.orderBy(FieldPath.documentId()).limit(pageSize);
        if (cursor) query = query.startAfter(cursor);
        const page = await query.get();
        return {
          items: page.docs,
          nextCursor: page.size === pageSize ? page.docs[page.docs.length - 1] ?? null : null,
        };
      }, FINALIZATION_MAX_RESULTS, FINALIZATION_STAGE_PAGE_SIZE);
      if (oldLeaderboardEntries.length > FINALIZATION_MAX_RESULTS) {
        const message = "Existing partial leaderboard entries exceed the supported cleanup limit. Reconcile the old board before retrying finalization.";
        await blockPreparation("EXISTING_LEADERBOARD_ENTRIES_OVER_LIMIT", message);
        return fail(res, 409, "EXISTING_LEADERBOARD_ENTRIES_OVER_LIMIT", message);
      }
      for (let offset = 0; offset < oldLeaderboardEntries.length; offset += 450) {
        const batch = adminDb.batch();
        for (const old of oldLeaderboardEntries.slice(offset, offset + 450)) batch.delete(old.ref);
        await batch.commit();
      }

      for (let offset = 0; offset < resultDocs.length; offset += FINALIZATION_STAGE_PAGE_SIZE) {
        const batch = adminDb.batch();
        for (const resultDoc of resultDocs.slice(offset, offset + FINALIZATION_STAGE_PAGE_SIZE)) {
          const standing = standingsByAttempt.get(resultDoc.id);
          batch.set(stagingCollection.doc(resultDoc.id), {
            attemptId: resultDoc.id,
            completionStatus: String(resultDoc.data().completionStatus ?? ""),
            leaderboardEntry: standing ?? null,
            stagedAt: FieldValue.serverTimestamp(),
          });
        }
        await batch.commit();
      }
      const topAllocations = standings.slice(0, 3)
        .filter((entry) => entry.prizeAllocationMinor > 0)
        .map((entry) => ({
          userId: entry.userId, userName: entry.userName, rank: entry.rank,
          amountMinor: entry.prizeAllocationMinor,
        }));
      await adminDb.runTransaction(async (tx) => {
        const [freshQuiz, freshJob] = await Promise.all([tx.get(quizRef), tx.get(jobRef)]);
        if (!freshQuiz.exists || freshQuiz.data()?.status !== "COMPLETED"
          || freshJob.data()?.status !== "PREPARING" || freshJob.data()?.preparedBy !== uid) {
          throw Object.assign(new Error("Finalization preparation state changed. No standings were published."), { status: 409, code: "FINALIZATION_PREPARATION_CHANGED" });
        }
        tx.update(jobRef, {
          status: "READY",
          entryCount: resultDocs.length,
          participantCount: standings.length,
          disqualifiedCount,
          prizePoolMinor: poolMinor,
          currency: String(initial.quiz?.currency ?? "NGN"),
          tieBreakerRule: tieRule,
          preparedBy: uid,
          winnerUserId: standings[0]?.userId ?? null,
          topAllocations,
          lastAttemptId: null,
          processedCount: 0,
          preparedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      });
      jobSnapshot = await jobRef.get();
      jobStatus = String(jobSnapshot.data()?.status ?? "");
    }

    if (jobStatus === "COMPLETE") {
      return res.json({
        complete: true, alreadyFinalized: true,
        message: "Results are already finalized.",
        participantCount: Number(jobSnapshot.data()?.participantCount ?? 0),
        prizePoolMinor: Number(jobSnapshot.data()?.prizePoolMinor ?? 0),
      });
    }
    if (!["READY", "PROCESSING"].includes(jobStatus)) {
      return fail(res, 409, "FINALIZATION_NOT_READY", "The finalization job is not ready to process. Run preparation again.");
    }

    const outcome = await adminDb.runTransaction(async (tx) => {
      const freshJob = await tx.get(jobRef);
      if (!freshJob.exists || !["READY", "PROCESSING"].includes(String(freshJob.data()?.status))) {
        if (freshJob.data()?.status === "COMPLETE") return { complete: true, processed: 0, processedCount: Number(freshJob.data()?.processedCount ?? 0) };
        throw Object.assign(new Error("The finalization job is not in a resumable state."), { status: 409, code: "FINALIZATION_JOB_NOT_READY" });
      }
      const lastAttemptId = String(freshJob.data()?.lastAttemptId ?? "");
      let pageQuery = jobRef.collection("entries").orderBy(FieldPath.documentId()).limit(FINALIZATION_COMMIT_PAGE_SIZE);
      if (lastAttemptId) pageQuery = pageQuery.startAfter(lastAttemptId);
      const stagedPage = await tx.get(pageQuery);
      const resultSnapshots = await Promise.all(stagedPage.docs.map((item) =>
        tx.get(adminDb.collection("quiz_results").doc(String(item.data().attemptId)))
      ));
      const processedBefore = Number(freshJob.data()?.processedCount ?? 0);
      const processedCount = processedBefore + stagedPage.size;
      const isLastPage = stagedPage.size < FINALIZATION_COMMIT_PAGE_SIZE;
      if (stagedPage.empty && processedBefore < Number(freshJob.data()?.entryCount ?? 0)) {
        throw Object.assign(new Error("The staged finalization records are incomplete. No leaderboard was published."), { status: 409, code: "FINALIZATION_STAGING_INCOMPLETE" });
      }
      const willComplete = isLastPage && processedCount === Number(freshJob.data()?.entryCount ?? 0);
      let winnerProfileRef: FirebaseFirestore.DocumentReference | null = null;
      let winnerProfile: FirebaseFirestore.DocumentSnapshot | null = null;
      let quizSnapshot: FirebaseFirestore.DocumentSnapshot | null = null;
      let boardSnapshot: FirebaseFirestore.DocumentSnapshot | null = null;
      let actorProfile: FirebaseFirestore.DocumentSnapshot | null = null;
      if (willComplete) {
        const winnerUserId = String(freshJob.data()?.winnerUserId ?? "");
        winnerProfileRef = winnerUserId ? adminDb.collection("users").doc(winnerUserId) : null;
        [winnerProfile, quizSnapshot, boardSnapshot, actorProfile] = await Promise.all([
          winnerProfileRef ? tx.get(winnerProfileRef) : Promise.resolve(null),
          tx.get(quizRef),
          tx.get(leaderboardRef),
          tx.get(adminDb.collection("users").doc(uid)),
        ]);
        if (!quizSnapshot.exists || quizSnapshot.data()?.status !== "COMPLETED") {
          throw Object.assign(new Error("Competition status changed before leaderboard publication."), { status: 409, code: "COMPETITION_STATE_CHANGED" });
        }
        if (boardSnapshot.exists) {
          throw Object.assign(new Error("A leaderboard already exists; verify the finalization job before retrying."), { status: 409, code: "LEADERBOARD_ALREADY_EXISTS" });
        }
      }

      for (let index = 0; index < stagedPage.docs.length; index += 1) {
        const staged = stagedPage.docs[index]!.data();
        const resultSnapshot = resultSnapshots[index]!;
        if (!resultSnapshot.exists || resultSnapshot.data()?.quizId !== quizId) {
          throw Object.assign(new Error("A staged participant result is missing or belongs to another challenge."), { status: 409, code: "FINALIZATION_RESULT_MISSING" });
        }
        if (resultSnapshot.data()?.finalized === true && resultSnapshot.data()?.finalizationJobId !== quizId) {
          throw Object.assign(new Error("A participant result was finalized by another process."), { status: 409, code: "RESULT_ALREADY_FINALIZED" });
        }
        tx.update(resultSnapshot.ref, {
          finalized: true,
          finalizationJobId: quizId,
          finalizedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        if (staged.leaderboardEntry) {
          tx.set(leaderboardRef.collection("entries").doc(String(staged.attemptId)), staged.leaderboardEntry);
        }
      }

      if (!willComplete) {
        const last = stagedPage.docs[stagedPage.docs.length - 1]!;
        tx.update(jobRef, {
          status: "PROCESSING",
          ...(last ? { lastAttemptId: last.id } : {}),
          processedCount,
          updatedAt: FieldValue.serverTimestamp(),
        });
        return { complete: false, processed: stagedPage.size, processedCount };
      }

      if (processedCount !== Number(freshJob.data()?.entryCount ?? 0)) {
        throw Object.assign(new Error("Finalization progress does not match the staged result count."), { status: 409, code: "FINALIZATION_COUNT_MISMATCH" });
      }
      const boardSummary = {
        id: quizId, quizId, status: "FINALIZED",
        participantCount: Number(freshJob.data()?.participantCount ?? 0),
        disqualifiedCount: Number(freshJob.data()?.disqualifiedCount ?? 0),
        prizePoolMinor: Number(freshJob.data()?.prizePoolMinor ?? 0),
        currency: String(freshJob.data()?.currency ?? "NGN"),
        finalizedBy: uid,
        finalizedAt: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp(),
      };
      tx.create(leaderboardRef, boardSummary);
      if (winnerProfileRef && winnerProfile?.exists) {
        tx.update(winnerProfileRef, { quizzesWon: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
      }
      const allocations = Array.isArray(freshJob.data()?.topAllocations)
        ? freshJob.data()!.topAllocations as Array<{userId:string;userName:string;rank:number;amountMinor:number}>
        : [];
      for (const allocation of allocations) {
        const allocationRef = adminDb.collection("prize_allocations").doc(`prize_${quizId}_${allocation.userId}`);
        tx.set(allocationRef, {
          id: allocationRef.id, quizId, userId: allocation.userId, userName: allocation.userName,
          rank: allocation.rank, amountMinor: allocation.amountMinor, currency: boardSummary.currency,
          status: "ALLOCATED", createdAt: FieldValue.serverTimestamp(),
        });
      }
      tx.update(quizRef, { status: "RESULTS_FINALIZED", updatedAt: FieldValue.serverTimestamp(), updatedAtMs: Date.now() });
      tx.update(jobRef, {
        status: "COMPLETE", processedCount, completedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(adminDb.collection("audit_logs").doc(), {
        actorId: uid,
        actorName: String(actorProfile?.data()?.displayName ?? "Competition Moderator"),
        action: "RESULTS_FINALIZED", targetId: quizId,
        summary: `Moderator finalized ${boardSummary.participantCount} participant result(s) in resumable chunks; verified prize pool: ${boardSummary.prizePoolMinor} minor units.`,
        createdAt: FieldValue.serverTimestamp(),
      });
      return { complete: true, processed: stagedPage.size, processedCount };
    });

    const latestJob = await jobRef.get();
    return res.json({
      complete: outcome.complete,
      processed: outcome.processed,
      processedCount: Number(latestJob.data()?.processedCount ?? 0),
      entryCount: Number(latestJob.data()?.entryCount ?? 0),
      participantCount: Number(latestJob.data()?.participantCount ?? 0),
      prizePoolMinor: Number(latestJob.data()?.prizePoolMinor ?? 0),
      message: outcome.complete ? "Verified leaderboard published." : "Finalization batch committed. Continue to publish the leaderboard.",
    });
  } catch (error) {
    try {
      const uid = req.firebaseUser?.uid;
      const quizId = String(req.params.quizId ?? "");
      if (uid && quizId) {
        const jobRef = adminDb.collection("result_finalization_jobs").doc(quizId);
        await adminDb.runTransaction(async (tx) => {
          const current = await tx.get(jobRef);
          if (current.exists && current.data()?.status === "PREPARING" && current.data()?.preparedBy === uid) {
            tx.update(jobRef, {
              status: "BLOCKED",
              blockedReason: "PREPARATION_INTERRUPTED",
              blockedMessage: "Finalization preparation was interrupted. Retry to rebuild the snapshot safely.",
              blockedAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
            });
          }
        });
      }
    } catch {
      // Preserve the original error. Operators can inspect and recover a PREPARING job if the state write also fails.
    }
    next(error);
  }
});

resultsRouter.get("/quizzes/:quizId/leaderboard", async (req, res, next) => {
  try {
    const quizId = String(req.params.quizId ?? "");
    const { snapshot, quiz } = await loadQuiz(quizId);
    if (!snapshot.exists || !quiz) return fail(res, 404, "QUIZ_NOT_FOUND", "Competition not found.");
    const isInstant = isAdminInstantCompetition(quiz);
    const effectiveStatus = isInstant ? resolveEffectiveInstantQuizStatus(quiz) : String(quiz.status);
    if (effectiveStatus !== "RESULTS_FINALIZED") return fail(res, 409, "RESULTS_NOT_PUBLISHED", "The verified leaderboard has not been published yet.");
    const instantCompetitionWinner = isInstant ? toPublicInstantWinner(quiz.instantCompetition?.winner) : null;
    const boardRef = adminDb.collection("leaderboards").doc(quizId);
    const board = await boardRef.get();
    if (!board.exists || board.data()?.status !== "FINALIZED") {
      if (isInstant) {
        return res.json({
          leaderboard: [],
          myEntry: null,
          participantCount: 0,
          prizePoolMinor: 0,
          currency: String(quiz.currency ?? "NGN"),
          finalizedAt: quiz.instantCompetition?.endedWithoutWinnerAtMs
            ? new Date(Number(quiz.instantCompetition.endedWithoutWinnerAtMs)).toISOString()
            : null,
          nextCursor: null,
          instantCompetitionWinner,
          endedWithoutWinner: !instantCompetitionWinner,
        });
      }
      return fail(res, 404, "LEADERBOARD_NOT_FOUND", "Verified leaderboard not found.");
    }

    const requestedLimit = Number.parseInt(String(req.query.limit ?? "50"), 10);
    const pageSize = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 50;
    const cursorValue = typeof req.query.cursor === "string" ? req.query.cursor.trim() : "";
    if (req.query.cursor !== undefined && typeof req.query.cursor !== "string") {
      return fail(res, 400, "INVALID_LEADERBOARD_CURSOR", "The leaderboard cursor is invalid.");
    }
    const cursorRank = parseLeaderboardRankCursor(cursorValue);
    if (cursorRank === undefined) return fail(res, 400, "INVALID_LEADERBOARD_CURSOR", "The leaderboard cursor is invalid.");

    const summary = board.data()!;
    const entriesRef = boardRef.collection("entries");
    const [page, myEntrySnapshot] = await Promise.all([
      (async () => {
        let query = entriesRef.orderBy("rank", "asc").limit(pageSize + 1);
        if (cursorRank !== null) query = query.startAfter(cursorRank);
        return query.get();
      })(),
      entriesRef.where("userId", "==", req.firebaseUser!.uid).limit(1).get(),
    ]);
    const hasMore = page.size > pageSize;
    const visibleDocs = hasMore ? page.docs.slice(0, pageSize) : page.docs;
    const legacyEntries = Array.isArray(summary.entries) ? summary.entries as Record<string, unknown>[] : null;
    const useLegacyEntries = Boolean(legacyEntries?.length)
      && (page.empty || legacyEntries!.length > page.size);
    const mergedLegacyEntries = useLegacyEntries ? (() => {
      const entriesByRank = new Map<number, Record<string, unknown>>();
      legacyEntries!.forEach((entry) => entriesByRank.set(Number(entry.rank ?? 0), entry));
      page.docs.forEach((doc) => {
        const entry = doc.data();
        entriesByRank.set(Number(entry.rank ?? 0), entry);
      });
      return [...entriesByRank.values()];
    })() : [];
    const legacyPage = useLegacyEntries
      ? mergedLegacyEntries
          .filter((entry) => Number(entry.rank ?? 0) > (cursorRank ?? 0))
          .sort((a, b) => Number(a.rank ?? 0) - Number(b.rank ?? 0))
          .slice(0, pageSize + 1)
      : [];
    const legacyHasMore = legacyPage.length > pageSize;
    const legacyVisible = legacyHasMore ? legacyPage.slice(0, pageSize) : legacyPage;
    const leaderboard = useLegacyEntries ? legacyVisible : visibleDocs.map((item) => item.data());
    const nextCursor = useLegacyEntries
      ? (legacyHasMore ? String(legacyVisible[legacyVisible.length - 1]?.rank ?? "") : null)
      : (hasMore ? String(visibleDocs[visibleDocs.length - 1]?.data().rank ?? "") : null);
    const myEntry = myEntrySnapshot.empty
      ? (legacyEntries?.find((entry) => String(entry.userId ?? "") === req.firebaseUser!.uid) ?? null)
      : myEntrySnapshot.docs[0]?.data() ?? null;
    return res.json({
      leaderboard,
      myEntry,
      participantCount: Number(summary.participantCount ?? 0),
      prizePoolMinor: Number(summary.prizePoolMinor ?? 0),
      currency: String(summary.currency ?? quiz.currency ?? "NGN"),
      finalizedAt: summary.finalizedAt?.toDate?.().toISOString?.() ?? null,
      nextCursor,
      ...(isInstant ? {
        instantCompetitionWinner,
        endedWithoutWinner: !instantCompetitionWinner,
      } : {}),
    });
  } catch (error) { next(error); }
});

resultsRouter.post("/attempts/:attemptId/appeal", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const attemptId = String(req.params.attemptId ?? "");
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 1000) : "";
    if (reason.length < 12) return fail(res, 400, "INVALID_APPEAL", "Please provide at least 12 characters explaining your appeal.");
    const resultRef = adminDb.collection("quiz_results").doc(attemptId);
    const fairPlayRef = adminDb.collection("fairplay_cases").doc(`fp_${attemptId}`);
    const profileRef = adminDb.collection("users").doc(uid);
    await adminDb.runTransaction(async (tx) => {
      const resultSnapshot = await tx.get(resultRef);
      const quizId = String(resultSnapshot.data()?.quizId ?? "");
      if (!resultSnapshot.exists || !quizId) {
        throw Object.assign(new Error("No appealable FairPlay review was found for this attempt."), { status: 404, code: "APPEAL_NOT_FOUND" });
      }
      const quizRef = adminDb.collection("quizzes").doc(quizId);
      const finalizationJobRef = adminDb.collection("result_finalization_jobs").doc(quizId);
      const [fairPlaySnapshot, profileSnapshot, quizSnapshot, finalizationJob] = await Promise.all([
        tx.get(fairPlayRef), tx.get(profileRef), tx.get(quizRef), tx.get(finalizationJobRef),
      ]);
      if (resultSnapshot.data()?.userId !== uid || !fairPlaySnapshot.exists
        || fairPlaySnapshot.data()?.attemptId !== attemptId
        || fairPlaySnapshot.data()?.quizId !== quizId
        || fairPlaySnapshot.data()?.userId !== uid) {
        throw Object.assign(new Error("No appealable FairPlay review was found for this attempt."), { status: 404, code: "APPEAL_NOT_FOUND" });
      }

      const result = resultSnapshot.data()!;
      const fairPlay = fairPlaySnapshot.data()!;
      const fairPlayStatus = String(fairPlay.status ?? "");
      if (fairPlay.appealedAt) {
        throw Object.assign(new Error("A FairPlay case can be appealed only once."), {
          status: 409, code: "APPEAL_CLOSED",
        });
      }
      const advisoryAppeal = fairPlayStatus === "FLAGGED_FOR_REVIEW";
      const disqualificationAppeal = fairPlayStatus === "DISQUALIFIED_BY_MODERATOR"
        && result.completionStatus === "DISQUALIFIED"
        && result.moderatorDecision === "DISQUALIFIED";
      if (result.finalized === true || quizSnapshot.data()?.status === "RESULTS_FINALIZED"
        || ["PREPARING", "READY", "PROCESSING", "COMPLETE"].includes(String(finalizationJob.data()?.status ?? ""))) {
        throw Object.assign(new Error("Finalized or finalizing results cannot be appealed."), { status: 409, code: "APPEAL_CLOSED" });
      }
      if (!advisoryAppeal && !disqualificationAppeal) {
        throw Object.assign(new Error("This FairPlay decision is not accepting another appeal."), { status: 409, code: "APPEAL_CLOSED" });
      }

      tx.update(fairPlayRef, {
        status: "APPEAL_SUBMITTED",
        appealNote: reason,
        appealSubmittedFromStatus: fairPlayStatus,
        appealedAt: FieldValue.serverTimestamp(),
      });
      tx.update(resultRef, { appealNote: reason, updatedAt: FieldValue.serverTimestamp() });
      tx.create(adminDb.collection("audit_logs").doc(), {
        actorId: uid,
        actorName: String(profileSnapshot.data()?.displayName ?? "QUIZARE member"),
        action: "FAIRPLAY_APPEAL_SUBMITTED",
        targetId: attemptId,
        summary: disqualificationAppeal
          ? "Participant appealed a moderator disqualification. The original decision remains in force pending independent platform review."
          : "Participant submitted an appeal against an advisory FairPlay review.",
        createdAt: FieldValue.serverTimestamp(),
      });
    });
    return res.json({ message: "Your appeal has been sent to the platform moderation team." });
  } catch (error) { next(error); }
});

const mapUserResult = (item: FirebaseFirestore.QueryDocumentSnapshot): UserResultRow => ({
  ...item.data(),
  attemptId: item.id,
});

resultsRouter.get("/mine/verified", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const requestedLimit = Number.parseInt(String(req.query.limit ?? "50"), 10);
    const pageSize = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 50;
    const cursorValue = typeof req.query.cursor === "string" ? req.query.cursor.trim() : "";
    let cursor: { completedAtMs: number; attemptId: string } | null = null;
    if (req.query.cursor !== undefined && typeof req.query.cursor !== "string") {
      return fail(res, 400, "INVALID_VERIFIED_HISTORY_CURSOR", "The verified history cursor is invalid.");
    }
    if (cursorValue) {
      try {
        const decoded = JSON.parse(Buffer.from(cursorValue, "base64url").toString("utf8")) as unknown;
        if (!decoded || typeof decoded !== "object") throw new Error("Invalid cursor");
        const value = decoded as Record<string, unknown>;
        if (!Number.isSafeInteger(value.completedAtMs) || typeof value.attemptId !== "string"
          || !/^[A-Za-z0-9_-]{1,1500}$/.test(value.attemptId)) throw new Error("Invalid cursor");
        cursor = { completedAtMs: Number(value.completedAtMs), attemptId: value.attemptId };
      } catch {
        return fail(res, 400, "INVALID_VERIFIED_HISTORY_CURSOR", "The verified history cursor is invalid.");
      }
    }

    const baseQuery = () => adminDb.collection("quiz_results")
      .where("userId", "==", uid)
      .where("completionStatus", "==", "VERIFIED")
      .where("finalized", "==", true)
      .orderBy("completedAtMs", "desc")
      .orderBy(FieldPath.documentId(), "desc");
    const totalCountPromise = adminDb.collection("quiz_results")
      .where("userId", "==", uid)
      .where("completionStatus", "==", "VERIFIED")
      .where("finalized", "==", true)
      .orderBy("completedAtMs", "desc")
      .count().get();
    const pagePromise = runIndexedQueryWithFallback(
      async () => {
        let query = baseQuery().limit(pageSize + 1);
        if (cursor) query = query.startAfter(cursor.completedAtMs, cursor.attemptId);
        const snapshot = await query.get();
        return snapshot.docs.map(mapUserResult);
      },
      async () => {
        const docs = await collectAllQueryPages(async (documentCursor: FirebaseFirestore.QueryDocumentSnapshot | null) => {
          let query = adminDb.collection("quiz_results").where("userId", "==", uid).limit(500);
          if (documentCursor) query = query.startAfter(documentCursor);
          const snapshot = await query.get();
          return {
            items: snapshot.docs,
            nextCursor: snapshot.size === 500 ? snapshot.docs[snapshot.docs.length - 1] ?? null : null,
          };
        });
        const filtered = docs.map(mapUserResult)
          .filter((item) => item.finalized === true && item.completionStatus === "VERIFIED")
          .map((item) => ({ ...item, completedAtMs: Number(item.completedAtMs) }))
          .filter((item) => Number.isFinite(item.completedAtMs))
          .sort((a, b) => b.completedAtMs - a.completedAtMs || b.attemptId.localeCompare(a.attemptId))
          .filter((item) => !cursor || item.completedAtMs < cursor.completedAtMs
            || (item.completedAtMs === cursor.completedAtMs && item.attemptId < cursor.attemptId));
        return filtered.slice(0, pageSize + 1);
      },
    );
    const [pageResults, totalCountSnapshot] = await Promise.all([pagePromise, totalCountPromise]);
    const hasMore = pageResults.length > pageSize;
    const results = pageResults.slice(0, pageSize);
    const lastResult = results[results.length - 1];
    const nextCursor = hasMore && lastResult
      ? Buffer.from(JSON.stringify({ completedAtMs: lastResult.completedAtMs, attemptId: lastResult.attemptId })).toString("base64url")
      : null;

    // Attach each participant's own published standing in this one response.
    // This replaces a client-side request fan-out of one leaderboard call per quiz.
    const entryRefs = results.map((item) =>
      adminDb.collection("leaderboards").doc(String(item.quizId)).collection("entries").doc(item.attemptId)
    );
    const entrySnapshots = entryRefs.length
      ? await adminDb.getAll(...entryRefs)
      : [];
    // Only fetch legacy parent leaderboard docs for quizzes where no subcollection entry was found.
    const missingQuizIds = [...new Set(
      results
        .filter((_item, index) => !entrySnapshots[index]?.exists)
        .map((item) => String(item.quizId ?? ""))
        .filter(Boolean),
    )];
    const boardSnapshots = missingQuizIds.length
      ? await adminDb.getAll(...missingQuizIds.map((quizId) => adminDb.collection("leaderboards").doc(quizId)))
      : [];
    const boardByQuiz = new Map(missingQuizIds.map((quizId, index) => [quizId, boardSnapshots[index]?.data()]));
    const withStandings = results.map((item, index) => {
      const stored = entrySnapshots[index]?.exists ? entrySnapshots[index]!.data() : null;
      const legacy = boardByQuiz.get(String(item.quizId))?.entries;
      const legacyEntry = !stored && Array.isArray(legacy)
        ? legacy.find((entry: unknown) => entry && typeof entry === "object"
          && (String((entry as Record<string, unknown>).attemptId ?? "") === item.attemptId
            || String((entry as Record<string, unknown>).userId ?? "") === uid))
        : null;
      const entry = stored ?? (legacyEntry && typeof legacyEntry === "object" ? legacyEntry as Record<string, unknown> : null);
      const leaderboardEntry = entry ? {
        rank: entry.rank,
        userId: entry.userId,
        userName: entry.userName,
        handle: entry.handle,
        score: entry.score,
        correctCount: entry.correctCount,
        totalQuestions: entry.totalQuestions,
        totalResponseMs: entry.totalResponseMs,
        completedAtMs: entry.completedAtMs,
        completionStatus: entry.completionStatus,
        prizeAllocationMinor: entry.prizeAllocationMinor,
      } : null;
      return { ...item, leaderboardEntry };
    });
    return res.json({ results: withStandings, nextCursor, totalCount: totalCountSnapshot.data().count });
  } catch (error) { next(error); }
});

resultsRouter.get("/mine", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const requestedQuizId = typeof req.query.quizId === "string" ? req.query.quizId.trim() : "";
    if (req.query.quizId !== undefined && !/^[A-Za-z0-9_-]{1,80}$/.test(requestedQuizId)) {
      return fail(res, 400, "INVALID_QUIZ_REFERENCE", "A valid challenge reference is required.");
    }
    const rawLimit = req.query.limit;
    let pageSize = 50;
    if (rawLimit !== undefined) {
      if (typeof rawLimit !== "string" || !/^[1-9]\d*$/.test(rawLimit)) {
        return fail(res, 400, "INVALID_RESULT_HISTORY_LIMIT", "The result history limit must be an integer from 1 to 100.");
      }
      const requestedLimit = Number(rawLimit);
      if (!Number.isSafeInteger(requestedLimit) || requestedLimit > 100) {
        return fail(res, 400, "INVALID_RESULT_HISTORY_LIMIT", "The result history limit must be an integer from 1 to 100.");
      }
      pageSize = requestedLimit;
    }
    const cursorValue = typeof req.query.cursor === "string" ? req.query.cursor.trim() : "";
    let cursor: { completedAtMs: number; attemptId: string } | null = null;
    if (req.query.cursor !== undefined && typeof req.query.cursor !== "string") {
      return fail(res, 400, "INVALID_RESULT_HISTORY_CURSOR", "The result history cursor is invalid.");
    }
    if (cursorValue) {
      try {
        const decoded = JSON.parse(Buffer.from(cursorValue, "base64url").toString("utf8")) as unknown;
        if (!decoded || typeof decoded !== "object") throw new Error("Invalid cursor");
        const value = decoded as Record<string, unknown>;
        if (!Number.isSafeInteger(value.completedAtMs) || typeof value.attemptId !== "string"
          || !/^[A-Za-z0-9_-]{1,1500}$/.test(value.attemptId)) throw new Error("Invalid cursor");
        cursor = { completedAtMs: Number(value.completedAtMs), attemptId: value.attemptId };
      } catch {
        return fail(res, 400, "INVALID_RESULT_HISTORY_CURSOR", "The result history cursor is invalid.");
      }
    }
    const baseQuery = () => {
      let query: FirebaseFirestore.Query = adminDb.collection("quiz_results").where("userId", "==", uid);
      if (requestedQuizId) query = query.where("quizId", "==", requestedQuizId);
      return query;
    };
    const countQuery = baseQuery();
    const totalCountPromise = countQuery.count().get();
    const pageResults = await runIndexedQueryWithFallback(
      async () => {
        let query = baseQuery().orderBy("completedAtMs", "desc").orderBy(FieldPath.documentId(), "desc").limit(pageSize + 1);
        if (cursor) query = query.startAfter(cursor.completedAtMs, cursor.attemptId);
        const snapshot = await query.get();
        return snapshot.docs.map(mapUserResult);
      },
      async () => {
        const docs = await collectAllQueryPages(async (documentCursor: FirebaseFirestore.QueryDocumentSnapshot | null) => {
          let query = baseQuery().limit(500);
          if (documentCursor) query = query.startAfter(documentCursor);
          const snapshot = await query.get();
          return {
            items: snapshot.docs,
            nextCursor: snapshot.size === 500 ? snapshot.docs[snapshot.docs.length - 1] ?? null : null,
          };
        });
        return docs.map(mapUserResult)
          .map((item) => ({ ...item, completedAtMs: Number(item.completedAtMs ?? 0) }))
          .sort((a, b) => b.completedAtMs - a.completedAtMs || b.attemptId.localeCompare(a.attemptId))
          .filter((item) => !cursor || item.completedAtMs < cursor.completedAtMs
            || (item.completedAtMs === cursor.completedAtMs && item.attemptId < cursor.attemptId))
          .slice(0, pageSize + 1);
      },
    );
    const hasMore = pageResults.length > pageSize;
    const results = pageResults.slice(0, pageSize);
    const lastResult = results[results.length - 1];
    const nextCursor = hasMore && lastResult
      ? Buffer.from(JSON.stringify({ completedAtMs: Number(lastResult.completedAtMs), attemptId: lastResult.attemptId })).toString("base64url")
      : null;
    const totalCount = (await totalCountPromise).data().count;
    return res.json({ results, nextCursor, totalCount });
  } catch (error) { next(error); }
});

function toMillis(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
  if (value && typeof value === "object" && "toMillis" in value && typeof (value as { toMillis?: unknown }).toMillis === "function") {
    const ms = Number((value as { toMillis: () => number }).toMillis());
    return Number.isFinite(ms) && ms > 0 ? ms : null;
  }
  return null;
}

/**
 * Stage-2 FairPlay Disqualification Appeal:
 * Allows a participant to request an independent post-disqualification review
 * within the 7-day eligibility window, with validated opaque evidence references.
 * Decisions are immutable, audited, trigger participant notifications, and NEVER
 * silently alter finalized quiz_results or financial ledgers.
 */
resultsRouter.post("/attempts/:attemptId/disqualification-appeal", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const attemptId = String(req.params.attemptId ?? "").trim();
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(attemptId)) {
      return fail(res, 400, "INVALID_ATTEMPT_ID", "A valid attempt reference is required.");
    }
    const appealId = buildFairPlayAppealId(attemptId);
    const resultRef = adminDb.collection("quiz_results").doc(attemptId);
    const fairPlayRef = adminDb.collection("fairplay_cases").doc(`fp_${attemptId}`);
    const appealRef = adminDb.collection("fairplay_appeals").doc(appealId);
    const profileRef = adminDb.collection("users").doc(uid);
    const nowMs = Date.now();

    const created = await adminDb.runTransaction(async (tx) => {
      const [resultSnap, fairPlaySnap, existingAppealSnap, profileSnap] = await Promise.all([
        tx.get(resultRef),
        tx.get(fairPlayRef),
        tx.get(appealRef),
        tx.get(profileRef),
      ]);
      const resultData = resultSnap.data();
      const quizId = typeof resultData?.quizId === "string" ? resultData.quizId : "";
      if (!resultSnap.exists || !quizId) {
        throw Object.assign(new Error("No appealable FairPlay disqualification was found for this attempt."), {
          status: 404,
          code: "APPEAL_NOT_FOUND",
        });
      }
      const quizSnap = await tx.get(adminDb.collection("quizzes").doc(quizId));
      const quizData = quizSnap.data() ?? {};
      const fairPlayData = fairPlaySnap.data() ?? {};

      const originalDecisionBy =
        String(resultData?.reviewedBy ?? fairPlayData.resolvedBy ?? "").trim();
      const originalDecisionNote =
        String(resultData?.moderatorDecisionNote ?? fairPlayData.moderatorDecisionNote ?? "").trim().slice(0, 1000);
      const disqualifiedAtMs =
        toMillis(resultData?.reviewedAt) ??
        toMillis(fairPlayData.resolvedAt) ??
        toMillis(resultData?.updatedAt) ??
        toMillis(resultData?.completedAtMs);

      const validation = validateFairPlayAppealSubmission({
        attemptId,
        participantId: String(resultData?.userId ?? ""),
        actorId: uid,
        completionStatus: String(resultData?.completionStatus ?? ""),
        fairPlayStatus: String(fairPlayData.status ?? ""),
        resultFinalized: resultData?.finalized === true || quizData.status === "RESULTS_FINALIZED",
        originalDecisionBy,
        disqualifiedAtMs,
        reason: req.body?.reason,
        evidenceReferences: req.body?.evidenceReferences,
        alreadyAppealed: existingAppealSnap.exists,
        nowMs,
      });
      if (!validation.ok) {
        throw Object.assign(new Error(validation.message), {
          status: validation.status,
          code: validation.code,
        });
      }

      const participantName = String(profileSnap.data()?.displayName ?? resultData?.userName ?? "QUIZARE member").slice(0, 120);
      const quizTitle = String(quizData.title ?? "Challenge").slice(0, 140);
      const record: FairPlayDisqualificationAppealRecord = {
        id: appealId,
        attemptId,
        quizId,
        quizTitle,
        participantId: uid,
        participantName,
        originalDecisionBy,
        originalDecisionNote,
        disqualifiedAtMs: validation.disqualifiedAtMs,
        deadlineAtMs: validation.deadlineAtMs,
        status: "SUBMITTED",
        reason: validation.reason,
        evidenceReferences: validation.evidenceReferences,
        submittedAtMs: nowMs,
        decision: null,
      };

      // tx.create atomically blocks duplicate or racing appeals for the same attempt.
      tx.create(appealRef, {
        ...record,
        creatorId: String(quizData.creatorId ?? ""),
        reviewerId: String(quizData.reviewerId ?? ""),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(adminDb.collection("user_notifications").doc(), {
        userId: uid,
        type: "FAIRPLAY_APPEAL_SUBMITTED",
        title: "Second-stage FairPlay appeal received",
        body: `Your appeal for "${quizTitle}" has been logged for independent review. Published standings and financial records remain unchanged while under review.`,
        quizId,
        attemptId,
        appealId,
        deliveryStatus: "DELIVERED",
        readAtMs: null,
        createdAtMs: nowMs,
        createdAt: FieldValue.serverTimestamp(),
      });
      tx.create(adminDb.collection("audit_logs").doc(), {
        actorId: uid,
        actorName: participantName,
        action: "FAIRPLAY_DISQUALIFICATION_APPEAL_SUBMITTED",
        targetId: appealId,
        summary: `Participant submitted a second-stage FairPlay appeal for attempt ${attemptId} (${validation.evidenceReferences.length} evidence reference(s)).`,
        createdAt: FieldValue.serverTimestamp(),
      });
      return record;
    });

    return res.status(201).json({
      appeal: created,
      message: "Your second-stage FairPlay appeal has been recorded for independent moderator review.",
    });
  } catch (error) { next(error); }
});

resultsRouter.get("/fairplay-appeals/mine", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const quizId = typeof req.query.quizId === "string" ? req.query.quizId.trim() : "";
    let query: FirebaseFirestore.Query = adminDb.collection("fairplay_appeals").where("participantId", "==", uid);
    if (quizId) {
      if (!/^[A-Za-z0-9_-]{1,80}$/.test(quizId)) {
        return fail(res, 400, "INVALID_QUIZ_ID", "The challenge reference is invalid.");
      }
      query = query.where("quizId", "==", quizId);
    }
    const snapshot = await query.limit(50).get();
    const appeals = snapshot.docs
      .map((doc) => doc.data() as FairPlayDisqualificationAppealRecord)
      .sort((a, b) => Number(b.submittedAtMs ?? 0) - Number(a.submittedAtMs ?? 0));
    return res.json({ appeals });
  } catch (error) { next(error); }
});

resultsRouter.get("/fairplay-appeals", async (req, res, next) => {
  try {
    if (!isPlatformModerator(req.firebaseUser!)) {
      return fail(res, 403, "PLATFORM_MODERATOR_REQUIRED", "Platform moderator or administrator access is required.");
    }
    const uid = req.firebaseUser!.uid;
    const requestedLimit = Number.parseInt(String(req.query.limit ?? "50"), 10);
    const pageSize = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 50;
    const statusFilter = typeof req.query.status === "string" ? req.query.status.trim().toUpperCase() : "";
    const cursor = typeof req.query.cursor === "string" ? req.query.cursor.trim() : "";

    let query: FirebaseFirestore.Query = adminDb.collection("fairplay_appeals");
    if (statusFilter && ["SUBMITTED", "UPHELD", "OVERTURNED_CORRECTION_REQUIRED", "DISMISSED"].includes(statusFilter)) {
      query = query.where("status", "==", statusFilter);
    }
    query = query.orderBy(FieldPath.documentId()).limit(pageSize + 1);
    if (cursor) query = query.startAfter(cursor);

    const snapshot = await query.get();
    const hasMore = snapshot.docs.length > pageSize;
    const docs = snapshot.docs.slice(0, pageSize);
    const appeals = docs.map((doc) => {
      const data = doc.data();
      const canCurrentActorDecide =
        data.status === "SUBMITTED" &&
        isIndependentFairPlayAppealReviewer({
          actorId: uid,
          creatorId: String(data.creatorId ?? ""),
          reviewerId: String(data.reviewerId ?? ""),
          participantId: String(data.participantId ?? ""),
          originalDecisionBy: String(data.originalDecisionBy ?? ""),
        });
      return {
        id: doc.id,
        attemptId: String(data.attemptId ?? ""),
        quizId: String(data.quizId ?? ""),
        quizTitle: String(data.quizTitle ?? "Challenge"),
        participantId: String(data.participantId ?? ""),
        participantName: String(data.participantName ?? "Participant"),
        originalDecisionBy: String(data.originalDecisionBy ?? ""),
        originalDecisionNote: String(data.originalDecisionNote ?? ""),
        disqualifiedAtMs: Number(data.disqualifiedAtMs ?? 0),
        deadlineAtMs: Number(data.deadlineAtMs ?? 0),
        status: String(data.status ?? "SUBMITTED"),
        reason: String(data.reason ?? ""),
        evidenceReferences: Array.isArray(data.evidenceReferences) ? data.evidenceReferences : [],
        submittedAtMs: Number(data.submittedAtMs ?? 0),
        decision: data.decision ?? null,
        canCurrentActorDecide,
      };
    });
    return res.json({
      appeals,
      nextCursor: hasMore ? docs[docs.length - 1]?.id ?? null : null,
    });
  } catch (error) { next(error); }
});

resultsRouter.post("/fairplay-appeals/:appealId/decide", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const appealId = String(req.params.appealId ?? "").trim();
    if (!/^fpa_[A-Za-z0-9_-]{1,128}$/.test(appealId)) {
      return fail(res, 400, "INVALID_APPEAL_ID", "A valid FairPlay appeal identifier is required.");
    }
    const appealRef = adminDb.collection("fairplay_appeals").doc(appealId);
    const profileRef = adminDb.collection("users").doc(uid);
    const nowMs = Date.now();
    const actorIsMod = isPlatformModerator(req.firebaseUser!);

    const outcome = await adminDb.runTransaction(async (tx) => {
      const [appealSnap, profileSnap] = await Promise.all([tx.get(appealRef), tx.get(profileRef)]);
      if (!appealSnap.exists) {
        throw Object.assign(new Error("FairPlay appeal not found."), { status: 404, code: "APPEAL_NOT_FOUND" });
      }
      const data = appealSnap.data()!;
      const validation = validateFairPlayAppealDecision({
        attemptId: String(data.attemptId ?? ""),
        currentStatus: String(data.status ?? ""),
        alreadyDecided: Boolean(data.decision),
        actorId: uid,
        actorIsPlatformModerator: actorIsMod,
        participantId: String(data.participantId ?? ""),
        creatorId: String(data.creatorId ?? ""),
        reviewerId: String(data.reviewerId ?? ""),
        originalDecisionBy: String(data.originalDecisionBy ?? ""),
        outcome: req.body?.outcome,
        reason: req.body?.reason,
      });
      if (!validation.ok) {
        throw Object.assign(new Error(validation.message), {
          status: validation.status,
          code: validation.code,
        });
      }

      const reviewerName = String(profileSnap.data()?.displayName ?? "Independent Platform Moderator").slice(0, 120);
      const decisionRecord = {
        outcome: validation.outcome,
        reason: validation.reason,
        reviewedBy: uid,
        reviewedByName: reviewerName,
        decidedAtMs: nowMs,
        correctionProcedure: validation.correctionProcedure,
      };

      // Immutable decision write on fairplay_appeals only — NEVER silently mutates finalized quiz_results or ledgers.
      tx.update(appealRef, {
        status: validation.outcome,
        decision: decisionRecord,
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(adminDb.collection("user_notifications").doc(), {
        userId: String(data.participantId ?? ""),
        type: "FAIRPLAY_APPEAL_DECIDED",
        title:
          validation.outcome === "OVERTURNED_CORRECTION_REQUIRED"
            ? "FairPlay appeal overturned — correction procedure initiated"
            : `FairPlay appeal ${validation.outcome.toLowerCase()}`,
        body:
          validation.outcome === "OVERTURNED_CORRECTION_REQUIRED"
            ? `An independent reviewer overturned your disqualification on "${String(data.quizTitle ?? "Challenge")}". Reason: ${validation.reason} Published records are corrected via a separate auditable addendum.`
            : `An independent reviewer marked your appeal on "${String(data.quizTitle ?? "Challenge")}" as ${validation.outcome.toLowerCase()}. Reason: ${validation.reason}`,
        quizId: String(data.quizId ?? ""),
        attemptId: String(data.attemptId ?? ""),
        appealId,
        outcome: validation.outcome,
        deliveryStatus: "DELIVERED",
        readAtMs: null,
        createdAtMs: nowMs,
        createdAt: FieldValue.serverTimestamp(),
      });
      tx.create(adminDb.collection("audit_logs").doc(), {
        actorId: uid,
        actorName: reviewerName,
        action: "FAIRPLAY_DISQUALIFICATION_APPEAL_DECIDED",
        targetId: appealId,
        summary: `Independent moderator decided FairPlay appeal ${appealId} as ${validation.outcome}: ${validation.reason}`,
        createdAt: FieldValue.serverTimestamp(),
      });

      return {
        appealId,
        status: validation.outcome,
        decision: decisionRecord,
      };
    });

    return res.json({
      ...outcome,
      message:
        outcome.status === "OVERTURNED_CORRECTION_REQUIRED"
          ? "Appeal overturned. No finalized result or financial record was altered automatically; follow the documented correction procedure."
          : "Independent FairPlay appeal decision recorded immutably.",
    });
  } catch (error) { next(error); }
});
