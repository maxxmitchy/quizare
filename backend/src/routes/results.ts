import { Router } from "express";
import { FieldValue } from "firebase-admin/firestore";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import { adminDb } from "../firebase.js";
import { buildFinalStandings, unresolvedModeratorTies, type ResultCandidate } from "../domain/results.js";
import { confirmRewardWinner, disqualifyRewardWinner, promoteNextRewardQualifier, type RewardClaim, type RewardQualifier } from "../domain/reward-challenges.js";
import { collectAllQueryPages, normalizeResultsForUser, requireCompleteFinancialFallback, runIndexedQueryWithFallback, type UserResultRow } from "../domain/firestore-queries.js";

export const resultsRouter = Router();
resultsRouter.use(requireAuth, requireVerifiedEmail);

const fail = (res: import("express").Response, status: number, code: string, message: string) =>
  res.status(status).json({ error: { code, message } });

function isQuizModerator(quiz: FirebaseFirestore.DocumentData, uid: string, user: NonNullable<Express.Request["firebaseUser"]>) {
  const roles = Array.isArray(user.roles) ? user.roles : [];
  return user.admin === true || roles.includes("ADMIN") || roles.includes("MODERATOR") || quiz.moderatorId === uid;
}

async function loadQuiz(quizId: string) {
  const ref = adminDb.collection("quizzes").doc(quizId);
  const snapshot = await ref.get();
  return { ref, snapshot, quiz: snapshot.data() };
}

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
    const uid = req.firebaseUser!.uid;
    const { snapshot, quiz } = await loadQuiz(String(req.params.quizId ?? ""));
    if (!snapshot.exists || !quiz) return fail(res, 404, "QUIZ_NOT_FOUND", "Competition not found.");
    if (!isQuizModerator(quiz, uid, req.firebaseUser!)) return fail(res, 403, "MODERATOR_REQUIRED", "Only the appointed competition moderator can review and finalize results.");
    const rewardClaimRef = adminDb.collection("reward_challenge_claims").doc(snapshot.id);
    const [attempts, results, registrations, flaggedCases, rewardClaim, rewardCandidates] = await Promise.all([
      adminDb.collection("quiz_attempts").where("quizId", "==", snapshot.id).limit(451).get(),
      adminDb.collection("quiz_results").where("quizId", "==", snapshot.id).limit(450).get(),
      adminDb.collection("quiz_registrations").where("quizId", "==", snapshot.id).limit(450).get(),
      adminDb.collection("fairplay_cases").where("quizId", "==", snapshot.id).limit(450).get(),
      rewardClaimRef.get(),
      rewardClaimRef.collection("candidates").orderBy("acceptedOrdinal").limit(450).get(),
    ]);
    const resultAttemptIds = new Set(results.docs.map((item) => item.id));
    const scoredAttemptStatuses = new Set(["SUBMITTED", "VERIFIED", "DISQUALIFIED"]);
    const missingResultsCount = attempts.docs.filter((item) =>
      scoredAttemptStatuses.has(String(item.data().status)) && !resultAttemptIds.has(item.id)
    ).length;
    const reviewCapacityExceeded = attempts.docs.length > 450 || results.docs.length >= 450;

    return res.json({
      quiz: { id: snapshot.id, title: quiz.title, status: quiz.status, moderatorId: quiz.moderatorId, questionCount: quiz.questionCount, currency: quiz.currency, tieBreakerRule: quiz.scoringConfig?.tieBreakerRule ?? "FASTEST_TOTAL_TIME" },
      attempts: attempts.docs.map((item) => ({ id: item.id, userId: item.data().userId, status: item.data().status, focusLossCount: Number(item.data().focusLossCount ?? 0), startedAtMs: item.data().startedAtMs, completedAtMs: item.data().completedAtMs })),
      results: results.docs.map((item) => ({ ...item.data(), attemptId: item.id })),
      registrationsCount: registrations.size,
      fairPlayCases: flaggedCases.docs.map((item) => ({ ...item.data(), id: item.id })),
      rewardClaim: rewardClaim.exists ? rewardClaim.data() : null,
      rewardReviewReady: quiz.challengeType === "REWARD"
        && Number(quiz.rewardChallenge?.scoredSubmissionCount ?? 0) >= Number(quiz.rewardChallenge?.acceptedSubmissionCount ?? 0),
      rewardScoringProgress: {
        accepted: Number(quiz.rewardChallenge?.acceptedSubmissionCount ?? 0),
        scored: Number(quiz.rewardChallenge?.scoredSubmissionCount ?? 0),
      },
      rewardCandidates: rewardCandidates.docs.map((item) => {
        const candidate = item.data();
        const fairPlay = flaggedCases.docs.find((entry) => entry.data().attemptId === item.id)?.data();
        return {
          ...candidate,
          id: item.id,
          ...(fairPlay ? { fairPlayCase: {
            status: String(fairPlay.status ?? ""),
            riskScore: Number(fairPlay.riskScore ?? 0),
            signals: Array.isArray(fairPlay.signals) ? fairPlay.signals : [],
            appealNote: typeof fairPlay.appealNote === "string" ? fairPlay.appealNote : "",
          } } : {}),
        };
      }),
      missingResultsCount,
      reviewCapacityExceeded,
      canFinalize: quiz.challengeType !== "REWARD"
        && quiz.status === "COMPLETED"
        && !reviewCapacityExceeded
        && missingResultsCount === 0
        && results.docs.length > 0
        && results.docs.every((item) => ["VERIFIED", "DISQUALIFIED"].includes(String(item.data().completionStatus)))
        && unresolvedModeratorTies(results.docs.map(toCandidate), quiz.scoringConfig?.tieBreakerRule ?? "FASTEST_TOTAL_TIME").length === 0,
    });
  } catch (error) { next(error); }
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
        if (!isQuizModerator(quiz, uid, req.firebaseUser!)) throw Object.assign(new Error("Only the appointed moderator can close this competition."), { status: 403, code: "MODERATOR_REQUIRED" });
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
    if (!isQuizModerator(quiz, uid, req.firebaseUser!)) return fail(res, 403, "MODERATOR_REQUIRED", "Only the appointed moderator can review participant results.");
    if (!["COMPLETED", "RESULTS_FINALIZED"].includes(String(quiz.status))) return fail(res, 409, "COMPETITION_NOT_CLOSED", "Close the competition before reviewing results.");
    const resultRef = adminDb.collection("quiz_results").doc(attemptId);
    const attemptRef = adminDb.collection("quiz_attempts").doc(attemptId);
    const profileRef = adminDb.collection("users").doc(uid);
    const fairPlayRef = adminDb.collection("fairplay_cases").doc(`fp_${attemptId}`);
    const result = await adminDb.runTransaction(async (tx) => {
      const [resultSnapshot, attemptSnapshot, profileSnapshot, fairPlaySnapshot] = await Promise.all([tx.get(resultRef), tx.get(attemptRef), tx.get(profileRef), tx.get(fairPlayRef)]);
      if (!resultSnapshot.exists || !attemptSnapshot.exists || attemptSnapshot.data()?.quizId !== quizId || resultSnapshot.data()?.quizId !== quizId) {
        throw Object.assign(new Error("Participant result not found for this competition."), { status: 404, code: "RESULT_NOT_FOUND" });
      }
      if (quiz.status === "RESULTS_FINALIZED" || resultSnapshot.data()?.finalized === true) {
        throw Object.assign(new Error("Finalized results cannot be changed."), { status: 409, code: "RESULTS_LOCKED" });
      }
      const status = decision === "CLEARED" ? "VERIFIED" : "DISQUALIFIED";
      tx.update(resultRef, { completionStatus: status, moderatorDecision: decision, moderatorDecisionNote: note, reviewedBy: uid, reviewedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      tx.update(attemptRef, { status: decision === "CLEARED" ? "VERIFIED" : "DISQUALIFIED", updatedAt: FieldValue.serverTimestamp() });
      if (fairPlaySnapshot.exists) {
        tx.update(fairPlayRef, {
          status: decision === "CLEARED" ? "CLEARED_BY_MODERATOR" : "DISQUALIFIED_BY_MODERATOR",
          moderatorDecisionNote: note,
          resolvedBy: uid,
          resolvedAt: FieldValue.serverTimestamp(),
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
      if (!isQuizModerator(quiz, uid, req.firebaseUser!)) {
        throw Object.assign(new Error("Only the appointed moderator can verify a Reward Challenge winner."), { status: 403, code: "MODERATOR_REQUIRED" });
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
      const [resultSnapshot, attemptSnapshot, candidateSnapshot, candidatesSnapshot, fairPlaySnapshot] = await Promise.all([
        tx.get(resultRef), tx.get(attemptRef), tx.get(candidateRef),
        tx.get(claimRef.collection("candidates").orderBy("acceptedOrdinal").limit(450)),
        tx.get(fairPlayRef),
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
      tx.update(resultRef, { completionStatus: "DISQUALIFIED", moderatorDecision: "DISQUALIFIED", moderatorDecisionNote: note, reviewedBy: uid, reviewedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      tx.update(attemptRef, { status: "DISQUALIFIED", updatedAt: FieldValue.serverTimestamp() });
      tx.update(candidateRef, { reviewStatus: "DISQUALIFIED", reviewedBy: uid, reviewNote: note, reviewedAt: FieldValue.serverTimestamp() });
      if (fairPlaySnapshot.exists) tx.update(fairPlayRef, {
        status: "DISQUALIFIED_BY_MODERATOR", moderatorDecisionNote: note,
        resolvedBy: uid, resolvedAt: FieldValue.serverTimestamp(),
      });
      const candidates = candidatesSnapshot.docs
        .filter((item) => item.data().reviewStatus !== "DISQUALIFIED")
        .map((item) => item.data() as RewardQualifier);
      const promoted = promoteNextRewardQualifier(disqualified, candidates, [attemptId], now);
      if (!promoted) throw Object.assign(new Error("Unable to reopen the reward claim after disqualification."), { status: 409, code: "REWARD_REOPEN_FAILED" });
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
    if (!Number.isFinite(score) || !Array.isArray(attemptIds) || attemptIds.length < 2 || attemptIds.length > 20 || new Set(attemptIds).size !== attemptIds.length || attemptIds.some((id) => typeof id !== "string") || note.length < 8) {
      return fail(res, 400, "INVALID_TIE_BREAK", "Provide the tied participants in final order and a review note of at least 8 characters.");
    }
    const { snapshot, quiz } = await loadQuiz(quizId);
    if (!snapshot.exists || !quiz) return fail(res, 404, "QUIZ_NOT_FOUND", "Competition not found.");
    if (!isQuizModerator(quiz, uid, req.firebaseUser!)) return fail(res, 403, "MODERATOR_REQUIRED", "Only the appointed moderator can resolve standings ties.");
    if (quiz.status !== "COMPLETED" || quiz.scoringConfig?.tieBreakerRule !== "MODERATOR_REVIEW") return fail(res, 409, "TIE_BREAK_UNAVAILABLE", "This competition is not awaiting a moderator tie-break.");
    const refs = attemptIds.map((id: string) => adminDb.collection("quiz_results").doc(id));
    const quizRef = adminDb.collection("quizzes").doc(quizId);
    await adminDb.runTransaction(async (tx) => {
      const allResultsQuery = adminDb.collection("quiz_results").where("quizId", "==", quizId).limit(451);
      const [currentQuiz, allResults, ...docs] = await Promise.all([
        tx.get(quizRef),
        tx.get(allResultsQuery),
        ...refs.map((ref) => tx.get(ref)),
      ]);
      if (!currentQuiz.exists || currentQuiz.data()?.status !== "COMPLETED") {
        throw Object.assign(new Error("The competition has already been finalized or is no longer accepting tie-break decisions."), { status: 409, code: "RESULTS_LOCKED" });
      }
      if (allResults.size > 450) {
        throw Object.assign(new Error("This competition exceeds the safe tie-review limit. Contact operations."), { status: 409, code: "RESULT_LIMIT_REACHED" });
      }
      if (docs.some((doc) => !doc.exists || doc.data()?.finalized === true || doc.data()?.quizId !== quizId || Number(doc.data()?.score) !== score || doc.data()?.completionStatus !== "VERIFIED")) {
        throw Object.assign(new Error("The supplied participants are not a valid verified tie group."), { status: 409, code: "TIE_GROUP_MISMATCH" });
      }
      const completeTieGroup = allResults.docs
        .filter((doc) => Number(doc.data().score) === score && doc.data().completionStatus === "VERIFIED")
        .map((doc) => doc.id)
        .sort();
      const suppliedTieGroup = [...attemptIds].sort();
      if (completeTieGroup.length < 2 || completeTieGroup.length !== suppliedTieGroup.length
        || completeTieGroup.some((id, index) => id !== suppliedTieGroup[index])) {
        throw Object.assign(new Error("The supplied participants must include every verified participant tied at this score."), { status: 409, code: "TIE_GROUP_MISMATCH" });
      }
      refs.forEach((ref, index) => tx.update(ref, { moderatorRank: index + 1, tieBreakNote: note, tieBrokenBy: uid, tieBrokenAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }));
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
    const leaderboardRef = adminDb.collection("leaderboards").doc(quizId);
    const profileRef = adminDb.collection("users").doc(uid);
    const resultQuery = adminDb.collection("quiz_results").where("quizId", "==", quizId).limit(450);
    const attemptQuery = adminDb.collection("quiz_attempts").where("quizId", "==", quizId).limit(451);

    const runFinalizeTransaction = (useCompositeIndex: boolean) => {
      const transactionQuery = useCompositeIndex
        ? adminDb.collection("transactions").where("quizId", "==", quizId).where("status", "==", "VERIFIED").limit(451)
        : adminDb.collection("transactions").where("quizId", "==", quizId).limit(451);
      return adminDb.runTransaction(async (tx) => {
        const [quizSnapshot, resultSnapshots, attemptSnapshots, transactionSnapshots, profileSnapshot, existingBoard] = await Promise.all([
          tx.get(quizRef), tx.get(resultQuery), tx.get(attemptQuery), tx.get(transactionQuery), tx.get(profileRef), tx.get(leaderboardRef),
        ]);
        if (!quizSnapshot.exists) throw Object.assign(new Error("Competition not found."), { status: 404, code: "QUIZ_NOT_FOUND" });
        const quiz = quizSnapshot.data()!;
        if (!isQuizModerator(quiz, uid, req.firebaseUser!)) throw Object.assign(new Error("Only the appointed competition moderator can finalize results."), { status: 403, code: "MODERATOR_REQUIRED" });
        if (quiz.challengeType === "REWARD") throw Object.assign(new Error("Reward Challenges use the dedicated single-winner verification workflow and cannot enter standard prize-pool finalization."), { status: 409, code: "REWARD_FINALIZATION_SEPARATE" });
        if (quiz.status === "RESULTS_FINALIZED" && existingBoard.exists) {
          return { alreadyFinalized: true, leaderboard: existingBoard.data()?.entries ?? [], prizePoolMinor: Number(existingBoard.data()?.prizePoolMinor ?? 0) };
        }
        if (quiz.status !== "COMPLETED") throw Object.assign(new Error("Close the competition before finalizing results."), { status: 409, code: "COMPETITION_NOT_CLOSED" });
        if (resultSnapshots.empty) throw Object.assign(new Error("There are no submitted participant results to finalize."), { status: 409, code: "NO_RESULTS" });
        if (resultSnapshots.size >= 450) throw Object.assign(new Error("This competition exceeds the current finalization batch limit. Contact operations."), { status: 409, code: "RESULT_LIMIT_REACHED" });
        if (attemptSnapshots.size > 450) throw Object.assign(new Error("This competition exceeds the safe attempt reconciliation limit. Contact operations before finalizing."), { status: 409, code: "ATTEMPT_LIMIT_REACHED" });
        const resultAttemptIds = new Set(resultSnapshots.docs.map((item) => item.id));
        const scoredAttemptStatuses = new Set(["SUBMITTED", "VERIFIED", "DISQUALIFIED"]);
        const missingResultAttempts = attemptSnapshots.docs.filter((item) =>
          scoredAttemptStatuses.has(String(item.data().status)) && !resultAttemptIds.has(item.id)
        );
        if (missingResultAttempts.length > 0) {
          throw Object.assign(new Error(
            `${missingResultAttempts.length} completed attempt(s) have no scored result record. Reconcile those submissions before publishing standings.`,
          ), { status: 409, code: "SUBMITTED_ATTEMPTS_MISSING_RESULTS" });
        }

        const candidates = resultSnapshots.docs.map(toCandidate);
        const unresolved = candidates.filter((item) => !["VERIFIED", "DISQUALIFIED"].includes(item.completionStatus));
        if (unresolved.length) throw Object.assign(new Error(`${unresolved.length} participant result(s) still require moderator review.`), { status: 409, code: "RESULTS_AWAITING_REVIEW" });
        const tieRule = quiz.scoringConfig?.tieBreakerRule ?? "FASTEST_TOTAL_TIME";
        const ties = unresolvedModeratorTies(candidates, tieRule);
        if (ties.length) throw Object.assign(new Error(`${ties.length} score tie group(s) require an explicit moderator ordering.`), { status: 409, code: "TIES_AWAITING_REVIEW" });

        if (transactionSnapshots.size > 450) {
          throw Object.assign(
            new Error("The transaction set exceeds the safe finalization limit while the composite index is unavailable. Wait for the index to finish building and retry."),
            { status: 503, code: "FINANCIAL_INDEX_REQUIRED" },
          );
        }
        const verifiedTransactions = useCompositeIndex
          ? transactionSnapshots.docs
          : requireCompleteFinancialFallback(transactionSnapshots.docs, 450).filter((item) => item.data().status === "VERIFIED");
        const poolMinor = verifiedTransactions.reduce((sum, item) => sum + Math.max(0, Number(item.data().netPrizeContributionMinor ?? 0)), 0);
        const entries = buildFinalStandings(candidates, {
          tieBreakerRule: tieRule,
          prizeSplit: quiz.prizeSplit ?? { firstPercent: 60, secondPercent: 25, thirdPercent: 15 },
        }, poolMinor);
        const winnerProfileRef = entries[0] ? adminDb.collection("users").doc(entries[0].userId) : null;
        const winnerProfile = winnerProfileRef ? await tx.get(winnerProfileRef) : null;
        tx.create(leaderboardRef, {
          id: quizId, quizId, status: "FINALIZED", entries,
          participantCount: entries.length, disqualifiedCount: candidates.length - entries.length,
          prizePoolMinor: poolMinor, currency: quiz.currency ?? "NGN",
          finalizedBy: uid, finalizedAt: FieldValue.serverTimestamp(),
          createdAt: FieldValue.serverTimestamp(),
        });
        for (const item of resultSnapshots.docs) {
          tx.update(item.ref, { finalized: true, finalizedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        }
        if (winnerProfileRef && winnerProfile?.exists) {
          tx.update(winnerProfileRef, { quizzesWon: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
        }
        for (const entry of entries.slice(0, 3)) {
          if (entry.prizeAllocationMinor <= 0) continue;
          const allocationRef = adminDb.collection("prize_allocations").doc(`prize_${quizId}_${entry.userId}`);
          tx.create(allocationRef, {
            id: allocationRef.id, quizId, userId: entry.userId, userName: entry.userName,
            rank: entry.rank, amountMinor: entry.prizeAllocationMinor, currency: quiz.currency ?? "NGN",
            status: "ALLOCATED", createdAt: FieldValue.serverTimestamp(),
          });
        }
        tx.update(quizRef, { status: "RESULTS_FINALIZED", updatedAt: FieldValue.serverTimestamp(), updatedAtMs: Date.now() });
        tx.create(adminDb.collection("audit_logs").doc(), {
          actorId: uid, actorName: String(profileSnapshot.data()?.displayName ?? "Competition Moderator"),
          action: "RESULTS_FINALIZED", targetId: quizId,
          summary: `Moderator finalized ${entries.length} participant result(s); verified prize pool: ${poolMinor} minor units.`,
          createdAt: FieldValue.serverTimestamp(),
        });
        return { alreadyFinalized: false, leaderboard: entries, prizePoolMinor: poolMinor };
      });
    };

    const finalized = await runIndexedQueryWithFallback(
      () => runFinalizeTransaction(true),
      () => runFinalizeTransaction(false),
    );
    return res.json({
      message: finalized.alreadyFinalized ? "Results are already finalized." : "Verified leaderboard published.",
      leaderboard: finalized.leaderboard,
      prizePoolMinor: finalized.prizePoolMinor,
    });
  } catch (error) { next(error); }
});

resultsRouter.get("/quizzes/:quizId/leaderboard", async (req, res, next) => {
  try {
    const quizId = String(req.params.quizId ?? "");
    const { snapshot, quiz } = await loadQuiz(quizId);
    if (!snapshot.exists || !quiz) return fail(res, 404, "QUIZ_NOT_FOUND", "Competition not found.");
    if (quiz.status !== "RESULTS_FINALIZED") return fail(res, 409, "RESULTS_NOT_PUBLISHED", "The verified leaderboard has not been published yet.");
    const board = await adminDb.collection("leaderboards").doc(quizId).get();
    if (!board.exists || board.data()?.status !== "FINALIZED") return fail(res, 404, "LEADERBOARD_NOT_FOUND", "Verified leaderboard not found.");
    return res.json({ leaderboard: board.data()!.entries, participantCount: board.data()!.participantCount, prizePoolMinor: board.data()!.prizePoolMinor, currency: board.data()!.currency, finalizedAt: board.data()!.finalizedAt?.toDate?.().toISOString?.() ?? null });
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
      const [resultSnapshot, fairPlaySnapshot, profileSnapshot] = await Promise.all([tx.get(resultRef), tx.get(fairPlayRef), tx.get(profileRef)]);
      if (!resultSnapshot.exists || resultSnapshot.data()?.userId !== uid || !fairPlaySnapshot.exists) {
        throw Object.assign(new Error("No appealable FairPlay review was found for this attempt."), { status: 404, code: "APPEAL_NOT_FOUND" });
      }
      if (resultSnapshot.data()?.finalized === true || fairPlaySnapshot.data()?.status !== "FLAGGED_FOR_REVIEW") {
        throw Object.assign(new Error("This review is no longer accepting appeals."), { status: 409, code: "APPEAL_CLOSED" });
      }
      tx.update(fairPlayRef, { status: "APPEAL_SUBMITTED", appealNote: reason, appealedAt: FieldValue.serverTimestamp() });
      tx.update(resultRef, { appealNote: reason, updatedAt: FieldValue.serverTimestamp() });
      tx.create(adminDb.collection("audit_logs").doc(), {
        actorId: uid,
        actorName: String(profileSnapshot.data()?.displayName ?? "QUIZARE member"),
        action: "FAIRPLAY_APPEAL_SUBMITTED",
        targetId: attemptId,
        summary: "Participant submitted an appeal against an advisory FairPlay review.",
        createdAt: FieldValue.serverTimestamp(),
      });
    });
    return res.json({ message: "Your appeal has been sent to the competition moderator." });
  } catch (error) { next(error); }
});

const mapUserResult = (item: FirebaseFirestore.QueryDocumentSnapshot): UserResultRow => ({
  ...item.data(),
  attemptId: item.id,
});

resultsRouter.get("/mine/verified", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const results = await runIndexedQueryWithFallback(
      async () => {
        const snapshot = await adminDb.collection("quiz_results")
          .where("userId", "==", uid)
          .where("completionStatus", "==", "VERIFIED")
          .where("finalized", "==", true)
          .orderBy("completedAtMs", "desc")
          .limit(100)
          .get();
        return snapshot.docs.map(mapUserResult).filter((item) => item.finalized === true);
      },
      async () => {
        const docs = await collectAllQueryPages(async (cursor: FirebaseFirestore.QueryDocumentSnapshot | null) => {
          let query = adminDb.collection("quiz_results").where("userId", "==", uid).limit(500);
          if (cursor) query = query.startAfter(cursor);
          const snapshot = await query.get();
          return {
            items: snapshot.docs,
            nextCursor: snapshot.size === 500 ? snapshot.docs[snapshot.docs.length - 1] ?? null : null,
          };
        });
        return normalizeResultsForUser(docs.map(mapUserResult).filter((item) => item.finalized === true), { verifiedOnly: true, limit: 100 });
      },
    );
    return res.json({ results });
  } catch (error) { next(error); }
});

resultsRouter.get("/mine", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const results = await runIndexedQueryWithFallback(
      async () => {
        const snapshot = await adminDb.collection("quiz_results")
          .where("userId", "==", uid)
          .orderBy("completedAtMs", "desc")
          .limit(100)
          .get();
        // Participants need pending and under-review attempts here so they can see status and submit FairPlay appeals.
        return snapshot.docs.map(mapUserResult);
      },
      async () => {
        const docs = await collectAllQueryPages(async (cursor: FirebaseFirestore.QueryDocumentSnapshot | null) => {
          let query = adminDb.collection("quiz_results").where("userId", "==", uid).limit(500);
          if (cursor) query = query.startAfter(cursor);
          const snapshot = await query.get();
          return {
            items: snapshot.docs,
            nextCursor: snapshot.size === 500 ? snapshot.docs[snapshot.docs.length - 1] ?? null : null,
          };
        });
        return normalizeResultsForUser(docs.map(mapUserResult).filter((item) => item.finalized === true), { verifiedOnly: false, limit: 100 });
      },
    );
    return res.json({ results });
  } catch (error) { next(error); }
});
