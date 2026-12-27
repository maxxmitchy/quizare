import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { isRewardParticipationOpen } from "../domain/reward-challenges.js";
import type { AttemptStartInput, AttemptStartRepository } from "./attempt-start.repository.js";

export class FirestoreAttemptStartRepository implements AttemptStartRepository {
  constructor(private readonly db: Firestore) {}

  createIfAbsent(input: AttemptStartInput): Promise<boolean> {
    const attemptCollection = input.isAdminPreview ? "quiz_preview_attempts" : "quiz_attempts";
    const attemptRef = this.db.collection(attemptCollection).doc(input.attemptId);
    const quizRef = this.db.collection("quizzes").doc(input.quizId);

    return this.db.runTransaction(async (transaction) => {
      const [currentAttempt, currentQuiz] = await Promise.all([
        transaction.get(attemptRef),
        transaction.get(quizRef),
      ]);

      if (!currentQuiz.exists || currentQuiz.data()?.deletedAtMs || (!input.isAdminPreview && currentQuiz.data()?.status !== "LIVE")) {
        throw Object.assign(
          new Error("This competition has closed and is no longer accepting new attempts."),
          { status: 409, code: "COMPETITION_NOT_LIVE" },
        );
      }

      const quiz = currentQuiz.data()!;
      if (!input.isAdminPreview && !isRewardParticipationOpen({
        challengeType: quiz.challengeType,
        challengeStatus: quiz.rewardChallenge?.status,
        fundingStatus: quiz.rewardChallenge?.fundingStatus,
        endsAtMs: quiz.rewardChallenge?.endsAtMs,
        nowMs: Date.now(),
      })) {
        throw Object.assign(
          new Error("This Reward Challenge is not accepting new attempts."),
          { status: 409, code: "REWARD_CHALLENGE_CLOSED" },
        );
      }

      if (!input.isAdminPreview && Date.now() >= input.quizEndsAtMs) {
        throw Object.assign(
          new Error("The scheduled competition time limit has ended."),
          { status: 409, code: "QUIZ_TIME_EXPIRED" },
        );
      }

      if (currentAttempt.exists) return false;

      transaction.create(attemptRef, {
        id: input.attemptId,
        quizId: input.quizId,
        userId: input.userId,
        status: "IN_PROGRESS",
        questionOrder: input.questionOrder,
        currentQuestionIndex: 0,
        questionStartedAtMs: null,
        focusLossCount: 0,
        ...(input.isAdminPreview ? { isAdminPreview: true } : {}),
        startedAtMs: input.startedAtMs,
        quizDurationSeconds: input.quizDurationSeconds,
        quizEndsAtMs: input.quizEndsAtMs,
        updatedAt: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp(),
      });

      if (!input.isAdminPreview) {
        transaction.create(this.db.collection("audit_logs").doc(), {
          actorId: input.userId,
          actorName: input.actorName,
          action: "ATTEMPT_STARTED",
          targetId: input.quizId,
          summary: "Participant entered the live competition arena.",
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      return true;
    });
  }
}
