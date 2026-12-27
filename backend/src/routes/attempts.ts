import { Router } from "express";
import { createHash, randomInt } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import { adminDb } from "../firebase.js";
import { isRewardParticipationOpen } from "../domain/reward-challenges.js";
import { canParticipantViewResult } from "../domain/result-visibility.js";
import { calculateQuizDurationSeconds, resolveQuestionTimerSeconds } from "../domain/quiz-lifecycle.js";
import { attemptCollectionName, hasAdminPreviewAccess, isAdminPreviewAttemptId } from "../domain/admin-preview.js";
import {
  isAdminInstantCompetition,
  resolveInstantCompetitionClosingTimeMs,
  toPublicInstantWinner,
} from "../domain/admin-instant-competition.js";
import { FirestoreAttemptAnswerRepository } from "../repositories/firestore-attempt-answer.repository.js";
import { AttemptAnswerService } from "../services/attempt-answer.service.js";
import { FirestoreAttemptStartRepository } from "../repositories/firestore-attempt-start.repository.js";
import { finalizeAttemptResult } from "../services/attempt-result-finalization.service.js";

const attemptAnswerService = new AttemptAnswerService(new FirestoreAttemptAnswerRepository(adminDb));
const attemptStartRepository = new FirestoreAttemptStartRepository(adminDb);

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
    const isInstantCompetition = isAdminInstantCompetition(quiz);
    const instantClosingTimeMs = isInstantCompetition ? resolveInstantCompetitionClosingTimeMs(quiz) : 0;
    if (!isAdminPreview && (quiz.challengeType === "REWARD" || isInstantCompetition) && quiz.creatorId === uid) {
      return fail(res, 403, "CREATOR_INELIGIBLE", "Competition hosts cannot participate as official contestants in their own competition.");
    }
    if (!isAdminPreview && isInstantCompetition) {
      const nowMs = Date.now();
      if (quiz.status === "CANCELLED" || quiz.instantCompetition?.cancelledAtMs) {
        return fail(res, 409, "COMPETITION_CANCELLED", "This competition was cancelled by an administrator.");
      }
      if (toPublicInstantWinner(quiz.instantCompetition?.winner)) {
        return fail(res, 409, "COMPETITION_ALREADY_WON", "A verified winner has already completed this competition with a perfect score.");
      }
      if (Number(quiz.startTimeMs) > nowMs) {
        return fail(res, 409, "COMPETITION_NOT_LIVE", "This competition has not reached its scheduled start time yet.");
      }
      if (instantClosingTimeMs > 0 && nowMs >= instantClosingTimeMs) {
        await adminDb.runTransaction(async (tx) => {
          const current = await tx.get(quizRef);
          if (!current.exists) return;
          const currentQuiz = current.data()!;
          if (currentQuiz.status === "CANCELLED" || currentQuiz.instantCompetition?.winner) return;
          if (currentQuiz.status !== "RESULTS_FINALIZED") {
            tx.update(quizRef, {
              status: "RESULTS_FINALIZED",
              completedAtMs: nowMs,
              "instantCompetition.endedWithoutWinnerAtMs": nowMs,
              updatedAt: FieldValue.serverTimestamp(),
              updatedAtMs: nowMs,
            });
            tx.create(adminDb.collection("audit_logs").doc(), {
              actorId: uid,
              actorName: String(profileSnapshot.data()?.displayName ?? "QUIZARE member"),
              action: "ADMIN_INSTANT_COMPETITION_ENDED_NO_WINNER",
              targetId: quizId,
              summary: "Admin instant competition window closed without a confirmed perfect-score winner.",
              createdAt: FieldValue.serverTimestamp(),
            });
          }
        });
        return fail(res, 409, "COMPETITION_ENDED", "This competition window has closed with no verified perfect-score winner.");
      }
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
        if (isAdminInstantCompetition(currentQuiz) && (currentQuiz.status === "CANCELLED" || currentQuiz.instantCompetition?.winner)) return;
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
    const alreadyExpiredQuiz = !isInstantCompetition
      && quiz.status === "COMPLETED"
      && Number.isFinite(Number(quiz.endTimeMs))
      && Date.now() >= Number(quiz.endTimeMs);
    if (!isAdminPreview && ((quiz.status !== "LIVE" && !alreadyExpiredQuiz) || Number(quiz.startTimeMs) > Date.now())) {
      return fail(res, 409, "COMPETITION_NOT_LIVE", "This competition is not live yet.");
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

      const hasValidTiming = Number.isFinite(data.quizEndsAtMs) && Number.isFinite(data.quizDurationSeconds);
      let quizDurationSeconds = Number(data.quizDurationSeconds);
      let quizEndsAtMs = Number(data.quizEndsAtMs);

      if (!hasValidTiming) {
        const questionSnapshot = await quizRef.collection("questions").orderBy("orderIndex").get();
        const activeQuestionIds = Array.isArray(quiz.questionDocumentIds)
          ? new Set(quiz.questionDocumentIds.filter((id: unknown): id is string => typeof id === "string"))
          : null;
        const activeQuestionDocs = questionSnapshot.docs.filter((item) => (!activeQuestionIds || activeQuestionIds.has(item.id)) && !item.data().deletedAtMs);
        if (activeQuestionDocs.length !== Number(quiz.questionCount)) {
          return fail(res, 409, "QUESTION_SET_UNAVAILABLE", "The approved question set is incomplete. Contact the competition host.");
        }
        quizDurationSeconds = calculateQuizDurationSeconds(activeQuestionDocs.map((item) => item.data().timerSeconds), quiz.questionTimerSeconds);
        const scheduledQuizEndsAtMs = isInstantCompetition
          ? resolveInstantCompetitionClosingTimeMs(quiz)
          : Number(quiz.startTimeMs) + quizDurationSeconds * 1000;
        if (!isAdminPreview && !isInstantCompetition && (Number(quiz.durationSeconds) !== quizDurationSeconds || Number(quiz.endTimeMs) !== scheduledQuizEndsAtMs)) {
          await quizRef.update({
            durationSeconds: quizDurationSeconds,
            endTimeMs: scheduledQuizEndsAtMs,
            updatedAt: FieldValue.serverTimestamp(),
            updatedAtMs: Date.now(),
          });
        }
        quizEndsAtMs = Number(data.quizEndsAtMs ?? (
          isAdminPreview
            ? Number(data.startedAtMs ?? Date.now()) + quizDurationSeconds * 1000
            : isInstantCompetition
              ? Math.min(Number(data.startedAtMs ?? Date.now()) + quizDurationSeconds * 1000, scheduledQuizEndsAtMs)
              : scheduledQuizEndsAtMs
        ));
        if (!Number.isFinite(data.quizEndsAtMs) || !Number.isFinite(data.quizDurationSeconds)) {
          await attemptRef.update({ quizDurationSeconds, quizEndsAtMs, updatedAt: FieldValue.serverTimestamp() });
        }
      }

      if (Date.now() >= quizEndsAtMs) {
        await adminDb.runTransaction(async (tx) => {
          const [current, currentQuiz] = await Promise.all([tx.get(attemptRef), tx.get(quizRef)]);
          const expiredAtMs = Date.now();
          if (current.exists && current.data()?.status === "IN_PROGRESS") {
            tx.update(attemptRef, { status: "EXPIRED", expiredAtMs, updatedAt: FieldValue.serverTimestamp() });
          }
          const currentQuizData = currentQuiz.data();
          const shouldCloseQuiz = !isAdminPreview && currentQuiz.exists && currentQuizData?.status === "LIVE" && (
            !isAdminInstantCompetition(currentQuizData) || expiredAtMs >= resolveInstantCompetitionClosingTimeMs(currentQuizData)
          );
          if (shouldCloseQuiz) {
            tx.update(quizRef, isAdminInstantCompetition(currentQuizData)
              ? { status: "RESULTS_FINALIZED", completedAtMs: expiredAtMs, "instantCompetition.endedWithoutWinnerAtMs": expiredAtMs, updatedAt: FieldValue.serverTimestamp(), updatedAtMs: expiredAtMs }
              : { status: "COMPLETED", completedAtMs: expiredAtMs, updatedAt: FieldValue.serverTimestamp(), updatedAtMs: expiredAtMs });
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

    const questionSnapshot = await quizRef.collection("questions").orderBy("orderIndex").get();
    const activeQuestionIds = Array.isArray(quiz.questionDocumentIds)
      ? new Set(quiz.questionDocumentIds.filter((id: unknown): id is string => typeof id === "string"))
      : null;
    const activeQuestionDocs = questionSnapshot.docs.filter((item) => (!activeQuestionIds || activeQuestionIds.has(item.id)) && !item.data().deletedAtMs);
    const questions = activeQuestionDocs.map((item) => item.id);
    if (questions.length !== Number(quiz.questionCount)) {
      return fail(res, 409, "QUESTION_SET_UNAVAILABLE", "The approved question set is incomplete. Contact the competition host.");
    }
    const quizDurationSeconds = calculateQuizDurationSeconds(activeQuestionDocs.map((item) => item.data().timerSeconds), quiz.questionTimerSeconds);
    const scheduledQuizEndsAtMs = isInstantCompetition
      ? resolveInstantCompetitionClosingTimeMs(quiz)
      : Number(quiz.startTimeMs) + quizDurationSeconds * 1000;
    if (!isAdminPreview && !isInstantCompetition && (Number(quiz.durationSeconds) !== quizDurationSeconds || Number(quiz.endTimeMs) !== scheduledQuizEndsAtMs)) {
      await quizRef.update({
        durationSeconds: quizDurationSeconds,
        endTimeMs: scheduledQuizEndsAtMs,
        updatedAt: FieldValue.serverTimestamp(),
        updatedAtMs: Date.now(),
      });
    }

    const now = Date.now();
    const quizEndsAtMs = isAdminPreview
      ? now + quizDurationSeconds * 1000
      : isInstantCompetition
        ? Math.min(now + quizDurationSeconds * 1000, scheduledQuizEndsAtMs)
        : scheduledQuizEndsAtMs;
    if (!isAdminPreview && now >= quizEndsAtMs) {
      await quizRef.update(isInstantCompetition
        ? { status: "RESULTS_FINALIZED", completedAtMs: now, "instantCompetition.endedWithoutWinnerAtMs": now, updatedAt: FieldValue.serverTimestamp(), updatedAtMs: now }
        : { status: "COMPLETED", completedAtMs: now, updatedAt: FieldValue.serverTimestamp(), updatedAtMs: now });
      return res.json({ attemptId, status: "EXPIRED", currentQuestionIndex: 0, questionCount: questions.length, isAdminPreview: false, quizDurationSeconds, quizEndsAtMs, serverNowMs: now });
    }
    const questionOrder = shuffled(questions);
    const created = await attemptStartRepository.createIfAbsent({
      attemptId,
      quizId,
      userId: uid,
      isAdminPreview,
      questionOrder,
      startedAtMs: now,
      quizDurationSeconds,
      quizEndsAtMs,
      actorName: String(profileSnapshot.data()?.displayName ?? "QUIZARE member"),
    });
    const latest = await attemptRef.get();
    const data = latest.data()!;
    return res.status(created ? 201 : 200).json({
      attemptId,
      status: data.status,
      currentQuestionIndex: data.currentQuestionIndex,
      questionCount: Array.isArray(data.questionOrder) ? data.questionOrder.length : questionOrder.length,
      resumed: !created,
      isAdminPreview,
      quizDurationSeconds: Number(data.quizDurationSeconds ?? quizDurationSeconds),
      quizEndsAtMs: Number(data.quizEndsAtMs ?? quizEndsAtMs),
      serverNowMs: Date.now(),
    });
  } catch (error) {
    next(error);
  }
});

attemptsRouter.get("/:attemptId/question", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const attemptId = String(req.params.attemptId ?? "");
    if (isAdminPreviewAttemptId(attemptId) && !hasAdminPreviewAccess(req.firebaseUser)) {
      return fail(res, 403, "ADMIN_REQUIRED", "Administrator privileges are required for preview sessions.");
    }
    const attemptRef = attemptRefFor(attemptId);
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
        const currentQuizData = currentQuiz.data();
        const shouldCloseQuiz = attempt.isAdminPreview !== true && currentQuiz.exists && currentQuizData?.status === "LIVE" && (
          !isAdminInstantCompetition(currentQuizData) || now >= resolveInstantCompetitionClosingTimeMs(currentQuizData)
        );
        if (shouldCloseQuiz) {
          tx.update(quizRef, isAdminInstantCompetition(currentQuizData)
            ? { status: "RESULTS_FINALIZED", completedAtMs: now, "instantCompetition.endedWithoutWinnerAtMs": now, updatedAt: FieldValue.serverTimestamp(), updatedAtMs: now }
            : { status: "COMPLETED", completedAtMs: now, updatedAt: FieldValue.serverTimestamp(), updatedAtMs: now });
        }
      });
      return res.json({ complete: true, status: "EXPIRED", quizEndsAtMs, serverNowMs: now });
    }
    const order = Array.isArray(attempt.questionOrder) ? attempt.questionOrder as string[] : [];
    const index = Number(attempt.currentQuestionIndex ?? 0);
    const questionId = order[index];
    if (!questionId) return fail(res, 409, "QUESTION_SEQUENCE_INVALID", "The competition question sequence is unavailable.");

    const quizSnapshot = await quizRef.get();
    const liveQuizData = quizSnapshot.data();
    if (!attempt.isAdminPreview && liveQuizData && isAdminInstantCompetition(liveQuizData)) {
      if (liveQuizData.status === "CANCELLED" || liveQuizData.instantCompetition?.cancelledAtMs) {
        return fail(res, 409, "COMPETITION_CANCELLED", "This competition was cancelled by an administrator.");
      }
      if (toPublicInstantWinner(liveQuizData.instantCompetition?.winner) || liveQuizData.status === "RESULTS_FINALIZED") {
        return fail(res, 409, "COMPETITION_ALREADY_WON", "A verified first-perfect-score winner has already claimed this competition.");
      }
    }
    if (!quizSnapshot.exists || (!attempt.isAdminPreview && liveQuizData?.status !== "LIVE")) return fail(res, 409, "COMPETITION_NOT_LIVE", "This competition is no longer live.");
    if (!attempt.isAdminPreview && !isRewardParticipationOpen({
      challengeType: liveQuizData?.challengeType,
      challengeStatus: liveQuizData?.rewardChallenge?.status,
      fundingStatus: liveQuizData?.rewardChallenge?.fundingStatus,
      endsAtMs: liveQuizData?.rewardChallenge?.endsAtMs,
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
      const shouldCloseQuiz = attempt.isAdminPreview !== true && liveQuizData?.status === "LIVE" && (
        !isAdminInstantCompetition(liveQuizData) || expiredAtMs >= resolveInstantCompetitionClosingTimeMs(liveQuizData)
      );
      if (shouldCloseQuiz) {
        await quizRef.update(isAdminInstantCompetition(liveQuizData)
          ? { status: "RESULTS_FINALIZED", completedAtMs: expiredAtMs, "instantCompetition.endedWithoutWinnerAtMs": expiredAtMs, updatedAt: FieldValue.serverTimestamp(), updatedAtMs: expiredAtMs }
          : { status: "COMPLETED", completedAtMs: expiredAtMs, updatedAt: FieldValue.serverTimestamp(), updatedAtMs: expiredAtMs });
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
    const attemptId = String(req.params.attemptId ?? "");
    const isPreviewAttempt = isAdminPreviewAttemptId(attemptId);
    if (isPreviewAttempt && !hasAdminPreviewAccess(req.firebaseUser)) {
      return fail(res, 403, "ADMIN_REQUIRED", "Administrator privileges are required for preview sessions.");
    }
    const attemptRef = attemptRefFor(attemptId);
    const selectedOptionIndex = req.body?.selectedOptionIndex;
    const expectedQuestionId = typeof req.body?.questionId === "string" ? req.body.questionId : "";
    const expectedQuestionIndex = req.body?.questionIndex;
    if (!Number.isInteger(selectedOptionIndex) || selectedOptionIndex < -1 || selectedOptionIndex > 5) {
      return fail(res, 400, "INVALID_ANSWER", "Select one of the available options or submit a timed-out answer.");
    }
    if (!expectedQuestionId || !Number.isInteger(expectedQuestionIndex) || expectedQuestionIndex < 0) {
      return fail(res, 400, "QUESTION_CONTEXT_REQUIRED", "Reload the active question before submitting your answer.");
    }

    const result = await attemptAnswerService.submit({
      attemptId: attemptRef.id,
      uid,
      selectedOptionIndex,
      expectedQuestionId,
      expectedQuestionIndex,
    });

    if ("expired" in result && result.expired) {
      return fail(res, 409, "QUIZ_TIME_EXPIRED", "The scheduled competition time limit has ended. This attempt is closed.");
    }
    if (!result.complete) return res.json({ ...result, ...(isPreviewAttempt ? { isAdminPreview: true } : {}), message: "Answer recorded." });

    if (isPreviewAttempt) {
      return res.json({
        ...result,
        isAdminPreview: true,
        message: "Administrator preview complete. No official attempt, score, result, or audit record was written.",
      });
    }

    const outcome = await finalizeAttemptResult(adminDb, attemptRef, uid, req.firebaseUser?.name ?? "QUIZARE member");
    return res.json({
      ...result,
      ...(outcome?.isInstantCompetitionWinner ? { isInstantCompetitionWinner: true } : {}),
      message: outcome?.isInstantCompetitionWinner
        ? "Congratulations! Your 100% perfect submission is confirmed as the first-perfect-score winner."
        : "Your answers have been submitted for result verification.",
    });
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
    await finalizeAttemptResult(adminDb, attemptRef, uid, req.firebaseUser?.name ?? "QUIZARE member");
    return res.json({ complete: true, message: "Your submitted attempt is saved for result verification." });
  } catch (error) {
    next(error);
  }
});

attemptsRouter.post("/:attemptId/focus-loss", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const attemptId = String(req.params.attemptId ?? "");
    if (isAdminPreviewAttemptId(attemptId)) {
      if (!hasAdminPreviewAccess(req.firebaseUser)) {
        return fail(res, 403, "ADMIN_REQUIRED", "Administrator privileges are required for preview sessions.");
      }
      return res.status(204).end();
    }
    const attemptRef = attemptRefFor(attemptId);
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
