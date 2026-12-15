import { Router } from "express";
import { createHash, randomInt } from "node:crypto";
import { FieldValue, type DocumentReference } from "firebase-admin/firestore";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import { adminDb } from "../firebase.js";
import { calculateAttemptScore } from "../domain/attempt-scoring.js";
import { allocateRewardAcceptanceOrdinal, considerRewardQualifier, isRewardParticipationOpen, type RewardClaim } from "../domain/reward-challenges.js";
import { canParticipantViewResult } from "../domain/result-visibility.js";
import { calculateQuizDurationSeconds, resolveQuestionTimerSeconds } from "../domain/quiz-lifecycle.js";
import { attemptCollectionName, hasAdminPreviewAccess, isAdminPreviewAttemptId } from "../domain/admin-preview.js";
import { readInBatches } from "../domain/firestore-queries.js";

async function finalizeAttemptResult(
  attemptRef: DocumentReference,
  uid: string,
  fallbackName: string,
): Promise<void> {
    const latestAttempt = await attemptRef.get();
    if (!latestAttempt.exists || latestAttempt.data()?.userId !== uid || latestAttempt.data()?.status !== "SUBMITTED") {
      throw Object.assign(new Error("The submitted attempt could not be confirmed."), { status: 409, code: "ATTEMPT_NOT_SUBMITTED" });
    }
    const attempt = latestAttempt.data()!;
    const resultRef = adminDb.collection("quiz_results").doc(attemptRef.id);
    const existingResultSnapshot = await resultRef.get();
    if (existingResultSnapshot.exists) return;
    const quizRef = adminDb.collection("quizzes").doc(String(attempt.quizId));
    const [quizSnapshot, profileSnapshot] = await Promise.all([
      quizRef.get(),
      adminDb.collection("users").doc(uid).get(),
    ]);
    const quiz = quizSnapshot.data()!;
    // Answers are stored in the top-level protected collection. Fetch the exact
    // answer documents in the question order, without exposing answer keys.
    const questionIds = attempt.questionOrder as string[];
    const allAnswerRefs = questionIds.map((questionId: string) =>
      adminDb.collection("quiz_answers").doc(answerDocumentId(attemptRef.id, questionId))
    );
    const answerKeyRefs = questionIds.map((questionId: string) =>
      quizRef.collection("answer_keys").doc(questionId)
    );
    // Keep the two protected collections separate while reducing N individual
    // reads to bounded getAll batches. Snapshot order remains aligned to questionOrder.
    const [allAnswerSnapshots, keySnapshots] = await Promise.all([
      readInBatches(allAnswerRefs, (batch) => adminDb.getAll(...batch)),
      readInBatches(answerKeyRefs, (batch) => adminDb.getAll(...batch)),
    ]);
    const scoring = calculateAttemptScore(
      attempt.questionOrder as string[],
      allAnswerSnapshots.filter((item) => item.exists).map((item) => {
        const answer = item.data()!;
        return {
          questionId: String(answer.questionId),
          selectedOptionIndex: Number(answer.selectedOptionIndex),
          responseMs: Number(answer.responseMs ?? 0),
          timedOut: answer.timedOut === true,
        };
      }),
      keySnapshots.filter((item) => item.exists).map((item) => ({
        questionId: item.id,
        correctOptionIndex: Number(item.data()!.correctOptionIndex),
      })),
      {
        pointsPerCorrect: Number(quiz.scoringConfig?.pointsPerCorrect ?? 10),
        negativeMarking: Number(quiz.scoringConfig?.negativeMarking ?? 0),
      },
    );
    const completedAtMs = Number(attempt.completedAtMs ?? Date.now());
    const resultRecord = {
      attemptId: attemptRef.id,
      quizId: attempt.quizId,
      userId: uid,
      userName: String(profileSnapshot.data()?.displayName ?? fallbackName),
      handle: String(profileSnapshot.data()?.handle ?? ""),
      ...scoring,
      totalQuestions: (attempt.questionOrder as string[]).length,
      completedAtMs,
      finalized: false,
      completionStatus: Number(attempt.focusLossCount ?? 0) >= 3 ? "UNDER_REVIEW" : "PENDING_VERIFICATION",
      focusLossCount: Number(attempt.focusLossCount ?? 0),
    };
    const memberRef = adminDb.collection("users").doc(uid);
    const rewardQuizRef = adminDb.collection("quizzes").doc(String(attempt.quizId));
    const rewardClaimRef = adminDb.collection("reward_challenge_claims").doc(String(attempt.quizId));
    const rewardCandidateRef = rewardClaimRef.collection("candidates").doc(attemptRef.id);
    await adminDb.runTransaction(async (tx) => {
      const [current, existingResult, member, rewardQuiz, existingClaim, existingCandidate] = await Promise.all([
        tx.get(attemptRef), tx.get(resultRef), tx.get(memberRef), tx.get(rewardQuizRef),
        tx.get(rewardClaimRef), tx.get(rewardCandidateRef),
      ]);
      if (!current.exists || current.data()?.userId !== uid) return;
      if (existingResult.exists) return;
      tx.set(resultRef, resultRecord, { merge: true });
      tx.update(attemptRef, {
        result: resultRecord,
        score: resultRecord.score,
        correctCount: resultRecord.correctCount,
        resultFinalizedAtMs: Date.now(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      const resultWasAlreadyFinalized = current.data()?.resultFinalizedAtMs != null;
      const currentReward = rewardQuiz.data()?.rewardChallenge;
      const acceptedOrdinal = Number(current.data()?.rewardAcceptedOrdinal ?? 0);
      const acceptedAtMs = Number(current.data()?.rewardAcceptedAtMs ?? 0);
      const isRewardAttempt = rewardQuiz.data()?.challengeType === "REWARD"
        && acceptedOrdinal > 0
        && acceptedAtMs > 0;
      const isRewardQualifier = isRewardAttempt
        && resultRecord.correctCount === resultRecord.totalQuestions
        && resultRecord.incorrectCount === 0
        && resultRecord.unansweredCount === 0;
      let rewardChallengeNeedsReviewStatus = false;
      if (!resultWasAlreadyFinalized && isRewardQualifier && !existingCandidate.exists && rewardQuiz.exists
        && currentReward?.fundingStatus === "VERIFIED") {
        const qualifier = {
          attemptId: attemptRef.id,
          quizId: String(attempt.quizId),
          userId: uid,
          correctCount: resultRecord.correctCount,
          incorrectCount: resultRecord.incorrectCount,
          unansweredCount: resultRecord.unansweredCount,
          totalQuestions: resultRecord.totalQuestions,
          acceptedOrdinal,
          acceptedAtMs,
        };
        const emptyClaim: RewardClaim = {
          quizId: String(attempt.quizId),
          amountMinor: Number(currentReward.amountMinor),
          currency: String(currentReward.currency ?? "NGN"),
          status: "OPEN",
          provisionalWinnerUserId: null,
          provisionalWinnerAttemptId: null,
          confirmedWinnerUserId: null,
          confirmedWinnerAttemptId: null,
          reservedAtMs: null,
          confirmedAtMs: null,
          provisionalWinnerOrdinal: null,
        };
        const priorClaim = existingClaim.exists
          ? existingClaim.data() as RewardClaim
          : emptyClaim;
        const nextClaim = considerRewardQualifier(priorClaim, qualifier, acceptedAtMs);
        tx.create(rewardCandidateRef, {
          ...qualifier,
          userName: resultRecord.userName,
          score: resultRecord.score,
          completionStatus: resultRecord.completionStatus,
          createdAt: FieldValue.serverTimestamp(),
        });
        if (!existingClaim.exists && nextClaim) {
          tx.create(rewardClaimRef, { ...nextClaim, candidateCount: 1, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        } else if (existingClaim.exists) {
          tx.update(rewardClaimRef, {
            ...(nextClaim ?? {}),
            candidateCount: FieldValue.increment(1),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
        if (nextClaim?.status === "RESERVED" && currentReward.status !== "WINNER_PENDING_VERIFICATION") {
          rewardChallengeNeedsReviewStatus = true;
        }
      }
      const rewardQuizUpdates: Record<string, unknown> = {};
      if (!resultWasAlreadyFinalized && isRewardAttempt && rewardQuiz.exists) {
        rewardQuizUpdates["rewardChallenge.scoredSubmissionCount"] = FieldValue.increment(1);
      }
      if (rewardChallengeNeedsReviewStatus) {
        rewardQuizUpdates["rewardChallenge.status"] = "WINNER_PENDING_VERIFICATION";
      }
      if (Object.keys(rewardQuizUpdates).length > 0) {
        rewardQuizUpdates.updatedAt = FieldValue.serverTimestamp();
        tx.update(rewardQuizRef, rewardQuizUpdates);
      }
      if (!resultWasAlreadyFinalized && member.exists) {
        tx.update(memberRef, {
          quizzesPlayed: FieldValue.increment(1),
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.create(adminDb.collection("audit_logs").doc(), {
          actorId: uid,
          actorName: resultRecord.userName,
          action: "ATTEMPT_SUBMITTED",
          targetId: String(attempt.quizId),
          summary: `${resultRecord.userName} submitted a competition attempt for result verification.`,
          createdAt: FieldValue.serverTimestamp(),
        });
        if (resultRecord.focusLossCount >= 3) {
          tx.create(adminDb.collection("fairplay_cases").doc(`fp_${attemptRef.id}`), {
            id: `fp_${attemptRef.id}`,
            attemptId: attemptRef.id,
            quizId: attempt.quizId,
            userId: uid,
            userName: resultRecord.userName,
            riskScore: Math.min(30, resultRecord.focusLossCount * 7),
            signals: [`Repeated focus-loss events recorded (${resultRecord.focusLossCount}) during the timed competition.`],
            status: "FLAGGED_FOR_REVIEW",
            createdAt: FieldValue.serverTimestamp(),
          });
        }
      }
    });

}

export const attemptsRouter = Router();
attemptsRouter.use(requireAuth, requireVerifiedEmail);

const fail = (res: import("express").Response, status: number, code: string, message: string) =>
  res.status(status).json({ error: { code, message } });

const answerDocumentId = (attemptId: string, questionId: string) =>
  `answer_${createHash("sha256").update(`${attemptId}:${questionId}`).digest("hex").slice(0, 48)}`;

const attemptRefFor = (attemptId: string) => adminDb.collection(attemptCollectionName(attemptId)).doc(attemptId);

function shuffled<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    const value = result[i]!;
    result[i] = result[j]!;
    result[j] = value;
  }
  return result;
}

attemptsRouter.post("/quizzes/:quizId/start", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const quizId = String(req.params.quizId ?? "");
    const quizRef = adminDb.collection("quizzes").doc(quizId);
    const registrationRef = adminDb.collection("quiz_registrations").doc(`reg_${quizId}_${uid}`);
    const profileRef = adminDb.collection("users").doc(uid);

    const [initialQuizSnapshot, registrationSnapshot, profileSnapshot] = await Promise.all([
      quizRef.get(), registrationRef.get(), profileRef.get(),
    ]);
    const isAdmin = hasAdminPreviewAccess(req.firebaseUser);
    if (!initialQuizSnapshot.exists) return fail(res, 404, "QUIZ_NOT_FOUND", "Competition not found.");
    const isAdminPreview = isAdmin;
    const previewSessionId = typeof req.body?.previewSessionId === "string" && /^[A-Za-z0-9_-]{8,80}$/.test(req.body.previewSessionId)
      ? req.body.previewSessionId
      : "";
    if (isAdminPreview && !previewSessionId) return fail(res, 400, "PREVIEW_SESSION_REQUIRED", "Start a fresh administrator preview session.");
    const attemptId = isAdminPreview
      ? `preview_att_${createHash("sha256").update(`${quizId}:${uid}:${previewSessionId}`).digest("hex").slice(0, 40)}`
      : `att_${createHash("sha256").update(`${quizId}:${uid}`).digest("hex").slice(0, 40)}`;
    const attemptRef = adminDb.collection(isAdminPreview ? "quiz_preview_attempts" : "quiz_attempts").doc(attemptId);
    if (!isAdminPreview && (!registrationSnapshot.exists || !["FREE_CONFIRMED", "VERIFIED_PAID"].includes(String(registrationSnapshot.data()?.paymentStatus)))) {
      return fail(res, 403, "REGISTRATION_REQUIRED", "A confirmed registration is required to enter this competition.");
    }
    if (!profileSnapshot.exists || profileSnapshot.data()?.suspended === true) {
      return fail(res, 403, "ACCOUNT_UNAVAILABLE", "This account is not eligible to enter the competition.");
    }

    let quizSnapshot = initialQuizSnapshot;
    let quiz = quizSnapshot.data()!;
    if (!isAdminPreview && quiz.challengeType === "REWARD" && quiz.creatorId === uid) {
      return fail(res, 403, "REWARD_CREATOR_INELIGIBLE", "Challenge creators cannot participate in their own Reward Challenge.");
    }
    if (!isAdminPreview && !isRewardParticipationOpen({
      challengeType: quiz.challengeType, challengeStatus: quiz.rewardChallenge?.status,
      fundingStatus: quiz.rewardChallenge?.fundingStatus, endsAtMs: quiz.rewardChallenge?.endsAtMs,
      nowMs: Date.now(),
    })) {
      return fail(res, 409, "REWARD_CHALLENGE_CLOSED", "This Reward Challenge is not accepting attempts because it is not funded, is outside its live window, or has expired.");
    }
    if (!isAdminPreview && ["REGISTRATION_OPEN", "REGISTRATION_CLOSED"].includes(String(quiz.status)) && Number(quiz.startTimeMs) <= Date.now()) {
      await adminDb.runTransaction(async (tx) => {
        const current = await tx.get(quizRef);
        if (!current.exists) return;
        const currentQuiz = current.data()!;
        if (!isRewardParticipationOpen({
          challengeType: currentQuiz.challengeType,
          challengeStatus: currentQuiz.rewardChallenge?.status,
          fundingStatus: currentQuiz.rewardChallenge?.fundingStatus,
          endsAtMs: currentQuiz.rewardChallenge?.endsAtMs,
          nowMs: Date.now(),
        })) return;
        if (["REGISTRATION_OPEN", "REGISTRATION_CLOSED"].includes(String(currentQuiz.status)) && Number(currentQuiz.startTimeMs) <= Date.now()) {
          tx.update(quizRef, { status: "LIVE", updatedAt: FieldValue.serverTimestamp(), updatedAtMs: Date.now() });
          tx.create(adminDb.collection("audit_logs").doc(), {
            actorId: uid, actorName: String(profileSnapshot.data()?.displayName ?? "QUIZARE member"),
            action: "QUIZ_AUTO_STARTED", targetId: quizId,
            summary: "Competition entered its scheduled live window.",
            createdAt: FieldValue.serverTimestamp(),
          });
        }
      });
      quizSnapshot = await quizRef.get();
      quiz = quizSnapshot.data()!;
    }
    const alreadyExpiredQuiz = quiz.status === "COMPLETED"
      && Number.isFinite(Number(quiz.endTimeMs))
      && Date.now() >= Number(quiz.endTimeMs);
    if (!isAdminPreview && ((quiz.status !== "LIVE" && !alreadyExpiredQuiz) || Number(quiz.startTimeMs) > Date.now())) {
      return fail(res, 409, "COMPETITION_NOT_LIVE", "This competition is not live yet.");
    }

    const questionSnapshot = await quizRef.collection("questions").orderBy("orderIndex").get();
    const activeQuestionIds = Array.isArray(quiz.questionDocumentIds)
      ? new Set(quiz.questionDocumentIds.filter((id: unknown): id is string => typeof id === "string"))
      : null;
    const activeQuestionDocs = questionSnapshot.docs.filter((item) => !activeQuestionIds || activeQuestionIds.has(item.id));
    const questions = activeQuestionDocs.map((item) => item.id);
    if (questions.length !== Number(quiz.questionCount)) {
      return fail(res, 409, "QUESTION_SET_UNAVAILABLE", "The approved question set is incomplete. Contact the competition host.");
    }
    const quizDurationSeconds = calculateQuizDurationSeconds(activeQuestionDocs.map((item) => item.data().timerSeconds), quiz.questionTimerSeconds);
    const scheduledQuizEndsAtMs = Number(quiz.startTimeMs) + quizDurationSeconds * 1000;
    if (Number(quiz.durationSeconds) !== quizDurationSeconds || Number(quiz.endTimeMs) !== scheduledQuizEndsAtMs) {
      await quizRef.update({
        durationSeconds: quizDurationSeconds,
        endTimeMs: scheduledQuizEndsAtMs,
        updatedAt: FieldValue.serverTimestamp(),
        updatedAtMs: Date.now(),
      });
    }

    const existingAttempt = await attemptRef.get();
    if (existingAttempt.exists) {
      const data = existingAttempt.data()!;
      if (data.status === "SUBMITTED") {
        return res.json({ attemptId, status: data.status, currentQuestionIndex: data.currentQuestionIndex, questionCount: data.questionOrder?.length ?? 0, isAdminPreview: data.isAdminPreview === true });
      }
      if (data.status === "EXPIRED") {
        return res.json({ attemptId, status: "EXPIRED", currentQuestionIndex: data.currentQuestionIndex, questionCount: data.questionOrder?.length ?? 0, isAdminPreview: data.isAdminPreview === true, quizEndsAtMs: data.quizEndsAtMs, serverNowMs: Date.now() });
      }
      if (data.status !== "IN_PROGRESS") return fail(res, 409, "ATTEMPT_CLOSED", "This competition attempt is already closed.");
      const quizEndsAtMs = Number(data.quizEndsAtMs ?? (
        isAdminPreview ? Number(data.startedAtMs ?? Date.now()) + quizDurationSeconds * 1000
          : scheduledQuizEndsAtMs
      ));
      if (!Number.isFinite(data.quizEndsAtMs)) {
        await attemptRef.update({ quizDurationSeconds, quizEndsAtMs, updatedAt: FieldValue.serverTimestamp() });
      }
      if (Date.now() >= quizEndsAtMs) {
        await adminDb.runTransaction(async (tx) => {
          const [current, currentQuiz] = await Promise.all([tx.get(attemptRef), tx.get(quizRef)]);
          const expiredAtMs = Date.now();
          if (current.exists && current.data()?.status === "IN_PROGRESS") {
            tx.update(attemptRef, { status: "EXPIRED", expiredAtMs, updatedAt: FieldValue.serverTimestamp() });
          }
          if (!isAdminPreview && currentQuiz.exists && currentQuiz.data()?.status === "LIVE") {
            tx.update(quizRef, { status: "COMPLETED", completedAtMs: expiredAtMs, updatedAt: FieldValue.serverTimestamp(), updatedAtMs: expiredAtMs });
          }
        });
        return res.json({
          attemptId, status: "EXPIRED", currentQuestionIndex: data.currentQuestionIndex,
          questionCount: data.questionOrder?.length ?? 0, isAdminPreview: data.isAdminPreview === true,
          quizDurationSeconds, quizEndsAtMs, serverNowMs: Date.now(),
        });
      }
      return res.json({
        attemptId, status: data.status, currentQuestionIndex: data.currentQuestionIndex,
        questionCount: data.questionOrder?.length ?? 0, resumed: true,
        isAdminPreview: data.isAdminPreview === true, quizDurationSeconds, quizEndsAtMs,
        serverNowMs: Date.now(),
      });
    }

    const now = Date.now();
    const quizEndsAtMs = isAdminPreview ? now + quizDurationSeconds * 1000 : scheduledQuizEndsAtMs;
    if (!isAdminPreview && now >= quizEndsAtMs) {
      await quizRef.update({ status: "COMPLETED", completedAtMs: now, updatedAt: FieldValue.serverTimestamp(), updatedAtMs: now });
      return res.json({ attemptId, status: "EXPIRED", currentQuestionIndex: 0, questionCount: questions.length, isAdminPreview: false, quizDurationSeconds, quizEndsAtMs, serverNowMs: now });
    }
    const questionOrder = shuffled(questions);
    await adminDb.runTransaction(async (tx) => {
      const [current, currentQuiz] = await Promise.all([tx.get(attemptRef), tx.get(quizRef)]);
      if (!currentQuiz.exists || (!isAdminPreview && currentQuiz.data()?.status !== "LIVE")) {
        throw Object.assign(new Error("This competition has closed and is no longer accepting new attempts."), { status: 409, code: "COMPETITION_NOT_LIVE" });
      }
      if (!isAdminPreview && !isRewardParticipationOpen({
        challengeType: currentQuiz.data()?.challengeType,
        challengeStatus: currentQuiz.data()?.rewardChallenge?.status,
        fundingStatus: currentQuiz.data()?.rewardChallenge?.fundingStatus,
        endsAtMs: currentQuiz.data()?.rewardChallenge?.endsAtMs,
        nowMs: Date.now(),
      })) throw Object.assign(new Error("This Reward Challenge is not accepting new attempts."), { status: 409, code: "REWARD_CHALLENGE_CLOSED" });
      if (!isAdminPreview && Date.now() >= quizEndsAtMs) {
        throw Object.assign(new Error("The scheduled competition time limit has ended."), { status: 409, code: "QUIZ_TIME_EXPIRED" });
      }
      if (current.exists) return;
      tx.create(attemptRef, {
        id: attemptId,
        quizId,
        userId: uid,
        status: "IN_PROGRESS",
        questionOrder,
        currentQuestionIndex: 0,
        questionStartedAtMs: null,
        focusLossCount: 0,
        ...(isAdminPreview ? { isAdminPreview: true } : {}),
        startedAtMs: now,
        quizDurationSeconds,
        quizEndsAtMs,
        updatedAt: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp(),
      });
      if (!isAdminPreview) {
        tx.create(adminDb.collection("audit_logs").doc(), {
          actorId: uid,
          actorName: String(profileSnapshot.data()?.displayName ?? "QUIZARE member"),
          action: "ATTEMPT_STARTED",
          targetId: quizId,
          summary: "Participant entered the live competition arena.",
          createdAt: FieldValue.serverTimestamp(),
        });
      }
    });
    const latest = await attemptRef.get();
    const data = latest.data()!;
    return res.status(201).json({
      attemptId,
      status: data.status,
      currentQuestionIndex: data.currentQuestionIndex,
      questionCount: questionOrder.length,
      resumed: false,
      isAdminPreview,
      quizDurationSeconds,
      quizEndsAtMs,
      serverNowMs: Date.now(),
    });
  } catch (error) {
    next(error);
  }
});

attemptsRouter.get("/:attemptId/question", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const attemptRef = attemptRefFor(String(req.params.attemptId ?? ""));
    const attemptSnapshot = await attemptRef.get();
    if (!attemptSnapshot.exists || attemptSnapshot.data()?.userId !== uid) return fail(res, 404, "ATTEMPT_NOT_FOUND", "Competition attempt not found.");
    const attempt = attemptSnapshot.data()!;
    const quizRef = adminDb.collection("quizzes").doc(String(attempt.quizId));
    if (attempt.status !== "IN_PROGRESS") return res.json({ complete: true, status: attempt.status, quizEndsAtMs: attempt.quizEndsAtMs });
    const quizEndsAtMs = Number(attempt.quizEndsAtMs);
    if (Number.isFinite(quizEndsAtMs) && Date.now() >= quizEndsAtMs) {
      const now = Date.now();
      await adminDb.runTransaction(async (tx) => {
        const [current, currentQuiz] = await Promise.all([tx.get(attemptRef), tx.get(quizRef)]);
        if (current.exists && current.data()?.status === "IN_PROGRESS"
          && Number(current.data()?.quizEndsAtMs) <= now) {
          tx.update(attemptRef, { status: "EXPIRED", expiredAtMs: now, updatedAt: FieldValue.serverTimestamp() });
        }
        if (attempt.isAdminPreview !== true && currentQuiz.exists && currentQuiz.data()?.status === "LIVE") {
          tx.update(quizRef, { status: "COMPLETED", completedAtMs: now, updatedAt: FieldValue.serverTimestamp(), updatedAtMs: now });
        }
      });
      return res.json({ complete: true, status: "EXPIRED", quizEndsAtMs, serverNowMs: now });
    }
    const order = Array.isArray(attempt.questionOrder) ? attempt.questionOrder as string[] : [];
    const index = Number(attempt.currentQuestionIndex ?? 0);
    const questionId = order[index];
    if (!questionId) return fail(res, 409, "QUESTION_SEQUENCE_INVALID", "The competition question sequence is unavailable.");

    const quizSnapshot = await quizRef.get();
    if (!quizSnapshot.exists || (!attempt.isAdminPreview && quizSnapshot.data()?.status !== "LIVE")) return fail(res, 409, "COMPETITION_NOT_LIVE", "This competition is no longer live.");
    if (!attempt.isAdminPreview && !isRewardParticipationOpen({
      challengeType: quizSnapshot.data()?.challengeType,
      challengeStatus: quizSnapshot.data()?.rewardChallenge?.status,
      fundingStatus: quizSnapshot.data()?.rewardChallenge?.fundingStatus,
      endsAtMs: quizSnapshot.data()?.rewardChallenge?.endsAtMs,
      nowMs: Date.now(),
    })) return fail(res, 409, "REWARD_CHALLENGE_CLOSED", "This Reward Challenge has closed and no longer accepts questions.");
    const questionRef = quizRef.collection("questions").doc(questionId);
    const startedAtMs = await adminDb.runTransaction(async (tx) => {
      const current = await tx.get(attemptRef);
      if (!current.exists || current.data()?.userId !== uid || current.data()?.status !== "IN_PROGRESS") {
        throw Object.assign(new Error("This competition attempt is no longer active."), { status: 409, code: "ATTEMPT_CLOSED" });
      }
      const currentEndMs = Number(current.data()?.quizEndsAtMs);
      if (Number.isFinite(currentEndMs) && Date.now() >= currentEndMs) {
        tx.update(attemptRef, { status: "EXPIRED", expiredAtMs: Date.now(), updatedAt: FieldValue.serverTimestamp() });
        return null;
      }
      const existingStart = current.data()?.questionStartedAtMs;
      if (typeof existingStart === "number") return existingStart;
      const now = Date.now();
      tx.update(attemptRef, { questionStartedAtMs: now, updatedAt: FieldValue.serverTimestamp() });
      return now;
    });
    if (startedAtMs === null) {
      const expiredAtMs = Date.now();
      if (attempt.isAdminPreview !== true && quizSnapshot.data()?.status === "LIVE") {
        await quizRef.update({ status: "COMPLETED", completedAtMs: expiredAtMs, updatedAt: FieldValue.serverTimestamp(), updatedAtMs: expiredAtMs });
      }
      return res.json({ complete: true, status: "EXPIRED", quizEndsAtMs, serverNowMs: expiredAtMs });
    }
    const questionSnapshot = await questionRef.get();
    if (!questionSnapshot.exists) return fail(res, 409, "QUESTION_UNAVAILABLE", "The current question is unavailable.");
    const question = questionSnapshot.data()!;
    const timerSeconds = resolveQuestionTimerSeconds(question.timerSeconds, quizSnapshot.data()?.questionTimerSeconds);
    return res.json({
      complete: false,
      question: {
        id: question.id,
        prompt: question.prompt,
        options: question.options,
        difficulty: question.difficulty,
        categoryTag: question.categoryTag,
        timerSeconds,
        questionIndex: index,
        questionCount: order.length,
      },
      startedAtMs,
      expiresAtMs: startedAtMs + timerSeconds * 1000,
      quizEndsAtMs: Number(attempt.quizEndsAtMs),
      serverNowMs: Date.now(),
    });
  } catch (error) {
    next(error);
  }
});

attemptsRouter.post("/:attemptId/answer", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const attemptRef = attemptRefFor(String(req.params.attemptId ?? ""));
    const selectedOptionIndex = req.body?.selectedOptionIndex;
    const expectedQuestionId = typeof req.body?.questionId === "string" ? req.body.questionId : "";
    const expectedQuestionIndex = req.body?.questionIndex;
    if (!Number.isInteger(selectedOptionIndex) || selectedOptionIndex < -1 || selectedOptionIndex > 5) {
      return fail(res, 400, "INVALID_ANSWER", "Select one of the available options or submit a timed-out answer.");
    }
    if (!expectedQuestionId || !Number.isInteger(expectedQuestionIndex) || expectedQuestionIndex < 0) {
      return fail(res, 400, "QUESTION_CONTEXT_REQUIRED", "Reload the active question before submitting your answer.");
    }

    const result = await adminDb.runTransaction(async (tx) => {
      const attemptSnapshot = await tx.get(attemptRef);
      if (!attemptSnapshot.exists || attemptSnapshot.data()?.userId !== uid) {
        throw Object.assign(new Error("Competition attempt not found."), { status: 404, code: "ATTEMPT_NOT_FOUND" });
      }
      const attempt = attemptSnapshot.data()!;
      const order = Array.isArray(attempt.questionOrder) ? attempt.questionOrder as string[] : [];
      if (order[expectedQuestionIndex] !== expectedQuestionId) {
        throw Object.assign(new Error("This question does not belong to the active attempt sequence."), { status: 409, code: "STALE_QUESTION" });
      }
      const index = Number(attempt.currentQuestionIndex ?? 0);
      const answerRef = adminDb.collection(attempt.isAdminPreview === true ? "quiz_preview_answers" : "quiz_answers").doc(answerDocumentId(attemptRef.id, expectedQuestionId));
      const existingAnswer = await tx.get(answerRef);
      if (expectedQuestionIndex < index && existingAnswer.exists) {
        if (attempt.status !== "IN_PROGRESS" && attempt.status !== "SUBMITTED") {
          throw Object.assign(new Error("This competition attempt is already closed."), { status: 409, code: "ATTEMPT_CLOSED" });
        }
        const saved = existingAnswer.data()!;
        if (Number(saved.selectedOptionIndex) !== selectedOptionIndex) {
          throw Object.assign(new Error("A different answer has already been recorded for this question."), { status: 409, code: "ANSWER_ALREADY_RECORDED" });
        }
        return {
          accepted: true,
          duplicate: true,
          nextQuestionIndex: index,
          complete: attempt.status === "SUBMITTED",
          responseMs: Number(saved.responseMs ?? 0),
        };
      }
      if (attempt.status !== "IN_PROGRESS") throw Object.assign(new Error("This competition attempt is already closed."), { status: 409, code: "ATTEMPT_CLOSED" });
      if (expectedQuestionIndex !== index) {
        throw Object.assign(new Error("The active question has changed. Reload before answering."), { status: 409, code: "STALE_QUESTION" });
      }
      const questionId = order[index];
      if (!questionId) throw Object.assign(new Error("There are no unanswered questions remaining."), { status: 409, code: "NO_ACTIVE_QUESTION" });

      const quizRef = adminDb.collection("quizzes").doc(String(attempt.quizId));
      const questionRef = quizRef.collection("questions").doc(questionId);
      const [quizSnapshot, questionSnapshot] = await Promise.all([tx.get(quizRef), tx.get(questionRef)]);
      const quizEndsAtMs = Number(attempt.quizEndsAtMs);
      const nowMs = Date.now();
      if (Number.isFinite(quizEndsAtMs) && nowMs >= quizEndsAtMs) {
        tx.update(attemptRef, { status: "EXPIRED", expiredAtMs: nowMs, updatedAt: FieldValue.serverTimestamp() });
        if (attempt.isAdminPreview !== true && quizSnapshot.exists && quizSnapshot.data()?.status === "LIVE") {
          tx.update(quizRef, { status: "COMPLETED", completedAtMs: nowMs, updatedAt: FieldValue.serverTimestamp(), updatedAtMs: nowMs });
        }
        return { expired: true as const, accepted: false, complete: true, nextQuestionIndex: index };
      }
      if (!quizSnapshot.exists || (!attempt.isAdminPreview && quizSnapshot.data()?.status !== "LIVE")) throw Object.assign(new Error("This competition is no longer live."), { status: 409, code: "COMPETITION_NOT_LIVE" });
      if (!attempt.isAdminPreview && !isRewardParticipationOpen({
        challengeType: quizSnapshot.data()?.challengeType,
        challengeStatus: quizSnapshot.data()?.rewardChallenge?.status,
        fundingStatus: quizSnapshot.data()?.rewardChallenge?.fundingStatus,
        endsAtMs: quizSnapshot.data()?.rewardChallenge?.endsAtMs,
        nowMs: Date.now(),
      })) throw Object.assign(new Error("This Reward Challenge has closed and no longer accepts answers."), { status: 409, code: "REWARD_CHALLENGE_CLOSED" });
      if (!questionSnapshot.exists) throw Object.assign(new Error("The active question is unavailable."), { status: 409, code: "QUESTION_UNAVAILABLE" });
      if (existingAnswer.exists) throw Object.assign(new Error("An answer has already been recorded for this question."), { status: 409, code: "ANSWER_ALREADY_RECORDED" });

      const question = questionSnapshot.data()!;
      const options = Array.isArray(question.options) ? question.options : [];
      if (selectedOptionIndex >= options.length) throw Object.assign(new Error("Choose a valid answer option."), { status: 400, code: "INVALID_ANSWER" });
      const timerMs = resolveQuestionTimerSeconds(question.timerSeconds, quizSnapshot.data()?.questionTimerSeconds) * 1000;
      const startedAtMs = Number(attempt.questionStartedAtMs ?? 0);
      if (!startedAtMs) throw Object.assign(new Error("The active question timer has not started."), { status: 409, code: "QUESTION_TIMER_NOT_STARTED" });
      const elapsedMs = Math.max(0, Date.now() - startedAtMs);
      if (selectedOptionIndex === -1 && elapsedMs < timerMs - 250) {
        throw Object.assign(new Error("The question timer has not expired yet."), { status: 409, code: "QUESTION_TIME_REMAINING" });
      }
      if (selectedOptionIndex >= 0 && elapsedMs > timerMs + 300) {
        throw Object.assign(new Error("The answer arrived after the question deadline."), { status: 409, code: "ANSWER_TOO_LATE" });
      }

      const responseMs = selectedOptionIndex === -1 ? timerMs : Math.min(timerMs, elapsedMs);
      const submittedAtMs = Date.now();
      const rewardChallenge = quizSnapshot.data()?.rewardChallenge;
      const rewardAcceptedOrdinal = allocateRewardAcceptanceOrdinal({
        challengeType: quizSnapshot.data()?.challengeType,
        challengeStatus: rewardChallenge?.status,
        fundingStatus: rewardChallenge?.fundingStatus,
        endsAtMs: rewardChallenge?.endsAtMs,
        acceptedSubmissionCount: rewardChallenge?.acceptedSubmissionCount,
        isAdminPreview: attempt.isAdminPreview === true,
        isFinalSubmission: index + 1 >= order.length,
        acceptedAtMs: submittedAtMs,
      });
      tx.create(answerRef, {
        id: answerRef.id,
        attemptId: attemptRef.id,
        quizId: attempt.quizId,
        userId: uid,
        questionId,
        selectedOptionIndex,
        responseMs,
        timedOut: selectedOptionIndex === -1,
        submittedAtMs,
        submittedAt: FieldValue.serverTimestamp(),
      });
      const nextIndex = index + 1;
      tx.update(attemptRef, {
        currentQuestionIndex: nextIndex,
        questionStartedAtMs: null,
        updatedAt: FieldValue.serverTimestamp(),
        ...(nextIndex >= order.length ? {
          status: "SUBMITTED",
          completedAtMs: submittedAtMs,
          ...(rewardAcceptedOrdinal !== null ? {
            rewardAcceptedOrdinal,
            rewardAcceptedAtMs: submittedAtMs,
          } : {}),
        } : {}),
      });
      if (rewardAcceptedOrdinal !== null) {
        tx.update(quizRef, {
          "rewardChallenge.acceptedSubmissionCount": rewardAcceptedOrdinal,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      return {
        accepted: true,
        nextQuestionIndex: nextIndex,
        complete: nextIndex >= order.length,
        responseMs,
        ...(rewardAcceptedOrdinal !== null ? { rewardAcceptedOrdinal } : {}),
      };
    });

    if ("expired" in result && result.expired) {
      return fail(res, 409, "QUIZ_TIME_EXPIRED", "The scheduled competition time limit has ended. This attempt is closed.");
    }
    if (!result.complete) return res.json({ ...result, message: "Answer recorded." });

    await finalizeAttemptResult(attemptRef, uid, req.firebaseUser?.name ?? "QUIZARE member");
    return res.json({ ...result, message: "Your answers have been submitted for result verification." });
  } catch (error) {
    next(error);
  }
});

attemptsRouter.post("/:attemptId/finalize", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const attemptId = String(req.params.attemptId ?? "");
    if (isAdminPreviewAttemptId(attemptId)) {
      return fail(res, 404, "ATTEMPT_NOT_FOUND", "Admin preview sessions do not have official results.");
    }
    const attemptRef = adminDb.collection("quiz_attempts").doc(attemptId);
    const snapshot = await attemptRef.get();
    if (!snapshot.exists || snapshot.data()?.userId !== uid) {
      return fail(res, 404, "ATTEMPT_NOT_FOUND", "Competition attempt not found.");
    }
    if (snapshot.data()?.status !== "SUBMITTED") {
      return fail(res, 409, "ATTEMPT_NOT_SUBMITTED", "Only a submitted competition attempt can be finalized.");
    }
    await finalizeAttemptResult(attemptRef, uid, req.firebaseUser?.name ?? "QUIZARE member");
    return res.json({ complete: true, message: "Your submitted attempt is saved for result verification." });
  } catch (error) {
    next(error);
  }
});

attemptsRouter.post("/:attemptId/focus-loss", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const attemptRef = attemptRefFor(String(req.params.attemptId ?? ""));
    await adminDb.runTransaction(async (tx) => {
      const snapshot = await tx.get(attemptRef);
      if (!snapshot.exists || snapshot.data()?.userId !== uid) {
        throw Object.assign(new Error("Competition attempt not found."), { status: 404, code: "ATTEMPT_NOT_FOUND" });
      }
      if (snapshot.data()?.status !== "IN_PROGRESS" || snapshot.data()?.isAdminPreview === true) return;
      tx.update(attemptRef, { focusLossCount: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
    });
    return res.status(204).end();
  } catch (error) {
    next(error);
  }
});

attemptsRouter.get("/:attemptId/result", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const attemptId = String(req.params.attemptId ?? "");
    if (isAdminPreviewAttemptId(attemptId)) return fail(res, 404, "ATTEMPT_NOT_FOUND", "Admin preview sessions do not have official results.");
    const attemptSnapshot = await adminDb.collection("quiz_attempts").doc(attemptId).get();
    if (!attemptSnapshot.exists || attemptSnapshot.data()?.userId !== uid) return fail(res, 404, "ATTEMPT_NOT_FOUND", "Competition attempt not found.");
    const attempt = attemptSnapshot.data()!;
    const quizSnapshot = await adminDb.collection("quizzes").doc(String(attempt.quizId)).get();
    const resultSnapshot = await adminDb.collection("quiz_results").doc(attemptSnapshot.id).get();
    if (!resultSnapshot.exists || !canParticipantViewResult(quizSnapshot.data()?.status, resultSnapshot.data()?.finalized)) {
      return fail(res, 409, "RESULTS_NOT_PUBLISHED", "Competition results have not been officially published.");
    }
    return res.json({ result: { ...resultSnapshot.data(), attemptId: resultSnapshot.id } });
  } catch (error) {
    next(error);
  }
});
