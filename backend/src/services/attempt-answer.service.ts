import { allocateRewardAcceptanceOrdinal, isRewardParticipationOpen } from "../domain/reward-challenges.js";
import { resolveQuestionTimerSeconds } from "../domain/quiz-lifecycle.js";
import { attemptAnswerDocumentId } from "../repositories/attempt-answer.repository.js";
import type { AttemptAnswerRepository, AttemptAnswerRecord } from "../repositories/attempt-answer.repository.js";

export class AttemptAnswerError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) {
    super(message);
    this.name = "AttemptAnswerError";
  }
}

export type SubmitAttemptAnswerInput = {
  attemptId: string;
  uid: string;
  selectedOptionIndex: number;
  expectedQuestionId: string;
  expectedQuestionIndex: number;
};

export type SubmitAttemptAnswerResult = {
  accepted: boolean;
  duplicate?: boolean;
  nextQuestionIndex: number;
  complete: boolean;
  responseMs?: number;
  rewardAcceptedOrdinal?: number;
  expired?: true;
};

export class AttemptAnswerService {
  constructor(
    private readonly repository: AttemptAnswerRepository,
    private readonly now: () => number = Date.now,
  ) {}

  async submit(input: SubmitAttemptAnswerInput): Promise<SubmitAttemptAnswerResult> {
    if (!Number.isInteger(input.selectedOptionIndex) || input.selectedOptionIndex < -1 || input.selectedOptionIndex > 5) {
      throw new AttemptAnswerError("Select one of the available options or submit a timed-out answer.", "INVALID_ANSWER", 400);
    }
    if (!input.expectedQuestionId || !Number.isInteger(input.expectedQuestionIndex) || input.expectedQuestionIndex < 0) {
      throw new AttemptAnswerError("Reload the active question before submitting your answer.", "QUESTION_CONTEXT_REQUIRED", 400);
    }

    return this.repository.runInTransaction(async (transaction) => {
      const attempt = await transaction.getAttempt(input.attemptId);
      if (!attempt || attempt.userId !== input.uid) {
        throw new AttemptAnswerError("Competition attempt not found.", "ATTEMPT_NOT_FOUND", 404);
      }
      const order = attempt.questionOrder;
      if (order[input.expectedQuestionIndex] !== input.expectedQuestionId) {
        throw new AttemptAnswerError("This question does not belong to the active attempt sequence.", "STALE_QUESTION", 409);
      }
      const index = attempt.currentQuestionIndex;
      const existingAnswer = await transaction.getAnswer(attempt.id, input.expectedQuestionId, attempt.isAdminPreview);
      if (input.expectedQuestionIndex < index && existingAnswer) {
        if (attempt.status !== "IN_PROGRESS" && attempt.status !== "SUBMITTED") {
          throw new AttemptAnswerError("This competition attempt is already closed.", "ATTEMPT_CLOSED", 409);
        }
        if (existingAnswer.selectedOptionIndex !== input.selectedOptionIndex) {
          throw new AttemptAnswerError("A different answer has already been recorded for this question.", "ANSWER_ALREADY_RECORDED", 409);
        }
        return {
          accepted: true,
          duplicate: true,
          nextQuestionIndex: index,
          complete: attempt.status === "SUBMITTED",
          responseMs: existingAnswer.responseMs,
        };
      }
      if (attempt.status !== "IN_PROGRESS") {
        throw new AttemptAnswerError("This competition attempt is already closed.", "ATTEMPT_CLOSED", 409);
      }
      if (input.expectedQuestionIndex !== index) {
        throw new AttemptAnswerError("The active question has changed. Reload before answering.", "STALE_QUESTION", 409);
      }
      const questionId = order[index];
      if (!questionId) throw new AttemptAnswerError("There are no unanswered questions remaining.", "NO_ACTIVE_QUESTION", 409);

      const [quiz, question] = await Promise.all([
        transaction.getQuiz(attempt.quizId),
        transaction.getQuestion(attempt.quizId, questionId),
      ]);
      const nowMs = this.now();
      const isInstantCompetition = quiz?.competitionMode === "ADMIN_INSTANT_COMPETITION";
      if (!attempt.isAdminPreview && isInstantCompetition) {
        if (quiz?.status === "CANCELLED") {
          throw new AttemptAnswerError("This competition has been cancelled.", "COMPETITION_CANCELLED", 409);
        }
        if (quiz?.instantCompetition?.hasWinner || quiz?.status === "RESULTS_FINALIZED") {
          throw new AttemptAnswerError("This competition has closed because a verified first-perfect-score winner has already been confirmed.", "COMPETITION_ALREADY_WON", 409);
        }
      }
      if (attempt.quizEndsAtMs !== null && Number.isFinite(attempt.quizEndsAtMs) && nowMs >= attempt.quizEndsAtMs) {
        await transaction.updateAttempt(attempt.id, { status: "EXPIRED", expiredAtMs: nowMs }, attempt.isAdminPreview);
        const instantClosingTimeMs = quiz?.instantCompetition?.closingTimeMs;
        const shouldCloseQuiz = !attempt.isAdminPreview && quiz?.status === "LIVE" && (
          !isInstantCompetition || (instantClosingTimeMs !== undefined && nowMs >= instantClosingTimeMs)
        );
        if (shouldCloseQuiz) {
          await transaction.updateQuiz(attempt.quizId, { status: "COMPLETED", completedAtMs: nowMs });
        }
        return { expired: true, accepted: false, complete: true, nextQuestionIndex: index };
      }
      if (!quiz || (!attempt.isAdminPreview && quiz.status !== "LIVE")) {
        throw new AttemptAnswerError("This competition is no longer live.", "COMPETITION_NOT_LIVE", 409);
      }
      if (!attempt.isAdminPreview && !isRewardParticipationOpen({
        challengeType: quiz.challengeType,
        challengeStatus: quiz.rewardChallenge?.status,
        fundingStatus: quiz.rewardChallenge?.fundingStatus,
        endsAtMs: quiz.rewardChallenge?.endsAtMs,
        nowMs: this.now(),
      })) {
        throw new AttemptAnswerError("This Reward Challenge has closed and no longer accepts answers.", "REWARD_CHALLENGE_CLOSED", 409);
      }
      if (!question) throw new AttemptAnswerError("The active question is unavailable.", "QUESTION_UNAVAILABLE", 409);
      if (existingAnswer) throw new AttemptAnswerError("An answer has already been recorded for this question.", "ANSWER_ALREADY_RECORDED", 409);
      if (input.selectedOptionIndex >= question.options.length) {
        throw new AttemptAnswerError("Choose a valid answer option.", "INVALID_ANSWER", 400);
      }

      const timerMs = resolveQuestionTimerSeconds(question.timerSeconds, quiz.questionTimerSeconds) * 1000;
      const startedAtMs = attempt.questionStartedAtMs ?? 0;
      if (!startedAtMs) throw new AttemptAnswerError("The active question timer has not started.", "QUESTION_TIMER_NOT_STARTED", 409);
      const elapsedMs = Math.max(0, nowMs - startedAtMs);
      if (input.selectedOptionIndex === -1 && elapsedMs < timerMs - 250) {
        throw new AttemptAnswerError("The question timer has not expired yet.", "QUESTION_TIME_REMAINING", 409);
      }
      if (input.selectedOptionIndex >= 0 && elapsedMs > timerMs + 300) {
        throw new AttemptAnswerError("The answer arrived after the question deadline.", "ANSWER_TOO_LATE", 409);
      }

      const responseMs = input.selectedOptionIndex === -1 ? timerMs : Math.min(timerMs, elapsedMs);
      const submittedAtMs = this.now();
      const rewardAcceptedOrdinal = allocateRewardAcceptanceOrdinal({
        challengeType: quiz.challengeType,
        challengeStatus: quiz.rewardChallenge?.status,
        fundingStatus: quiz.rewardChallenge?.fundingStatus,
        endsAtMs: quiz.rewardChallenge?.endsAtMs,
        acceptedSubmissionCount: quiz.rewardChallenge?.acceptedSubmissionCount,
        isAdminPreview: attempt.isAdminPreview,
        isFinalSubmission: index + 1 >= order.length,
        acceptedAtMs: submittedAtMs,
      });
      const answer: AttemptAnswerRecord = {
        id: attemptAnswerDocumentId(attempt.id, questionId),
        attemptId: attempt.id,
        quizId: attempt.quizId,
        userId: input.uid,
        questionId,
        selectedOptionIndex: input.selectedOptionIndex,
        responseMs,
        timedOut: input.selectedOptionIndex === -1,
        submittedAtMs,
      };
      await transaction.createAnswer(answer, attempt.isAdminPreview);
      const nextIndex = index + 1;
      await transaction.updateAttempt(attempt.id, {
        currentQuestionIndex: nextIndex,
        questionStartedAtMs: null,
        ...(nextIndex >= order.length ? {
          status: "SUBMITTED" as const,
          completedAtMs: submittedAtMs,
          ...(rewardAcceptedOrdinal !== null ? {
            rewardAcceptedOrdinal,
            rewardAcceptedAtMs: submittedAtMs,
          } : {}),
        } : {}),
      }, attempt.isAdminPreview);
      if (rewardAcceptedOrdinal !== null) {
        await transaction.updateQuiz(attempt.quizId, { acceptedSubmissionCount: rewardAcceptedOrdinal });
      }
      return {
        accepted: true,
        nextQuestionIndex: nextIndex,
        complete: nextIndex >= order.length,
        responseMs,
        ...(rewardAcceptedOrdinal !== null ? { rewardAcceptedOrdinal } : {}),
      };
    });
  }
}
