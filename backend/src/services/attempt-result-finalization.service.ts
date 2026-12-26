import { createHash } from "node:crypto";
import { FieldValue, type DocumentReference, type Firestore } from "firebase-admin/firestore";
import { calculateAttemptScore } from "../domain/attempt-scoring.js";
import { considerRewardQualifier, type RewardClaim } from "../domain/reward-challenges.js";
import {
  evaluateFirstPerfectWinnerCandidate,
  instantWinnerIdempotencyKey,
  isAdminInstantCompetition,
  resolveInstantCompetitionClosingTimeMs,
  toPublicInstantWinner,
} from "../domain/admin-instant-competition.js";
import { readInBatches } from "../domain/firestore-queries.js";

const answerDocumentId = (attemptId: string, questionId: string) =>
  `answer_${createHash("sha256").update(`${attemptId}:${questionId}`).digest("hex").slice(0, 48)}`;

export interface FinalizeAttemptOutcome {
  isInstantCompetitionWinner?: boolean;
}

export async function finalizeAttemptResult(
  db: Firestore,
  attemptRef: DocumentReference,
  uid: string,
  fallbackName: string,
): Promise<FinalizeAttemptOutcome> {
    if (attemptRef.parent.id === "quiz_preview_attempts") return {};
    const latestAttempt = await attemptRef.get();
    if (!latestAttempt.exists || latestAttempt.data()?.userId !== uid || latestAttempt.data()?.status !== "SUBMITTED") {
      throw Object.assign(new Error("The submitted attempt could not be confirmed."), { status: 409, code: "ATTEMPT_NOT_SUBMITTED" });
    }
    const attempt = latestAttempt.data()!;
    if (attempt.isAdminPreview === true) return {};
    const resultRef = db.collection("quiz_results").doc(attemptRef.id);
    const existingResultSnapshot = await resultRef.get();
    if (existingResultSnapshot.exists) {
      return {
        isInstantCompetitionWinner: existingResultSnapshot.data()?.isInstantCompetitionWinner === true,
      };
    }
    const quizId = String(attempt.quizId);
    const quizRef = db.collection("quizzes").doc(quizId);
    const [quizSnapshot, profileSnapshot] = await Promise.all([
      quizRef.get(),
      db.collection("users").doc(uid).get(),
    ]);
    const quiz = quizSnapshot.data()!;
    // Answers are stored in the top-level protected collection. Fetch the exact
    // answer documents in the question order, without exposing answer keys.
    const questionIds = attempt.questionOrder as string[];
    const allAnswerRefs = questionIds.map((questionId: string) =>
      db.collection("quiz_answers").doc(answerDocumentId(attemptRef.id, questionId))
    );
    const answerKeyRefs = questionIds.map((questionId: string) =>
      quizRef.collection("answer_keys").doc(questionId)
    );
    // Keep the two protected collections separate while reducing N individual
    // reads to bounded getAll batches. Snapshot order remains aligned to questionOrder.
    const [allAnswerSnapshots, keySnapshots] = await Promise.all([
      readInBatches(allAnswerRefs, (batch) => db.getAll(...batch)),
      readInBatches(answerKeyRefs, (batch) => db.getAll(...batch)),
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
    const baseResultRecord = {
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
    const memberRef = db.collection("users").doc(uid);
    const rewardQuizRef = db.collection("quizzes").doc(quizId);
    const rewardClaimRef = db.collection("reward_challenge_claims").doc(quizId);
    const rewardCandidateRef = rewardClaimRef.collection("candidates").doc(attemptRef.id);
    const instantWinnerRef = db.collection("quiz_competition_winners").doc(quizId);
    const leaderboardRef = db.collection("leaderboards").doc(quizId);

    const isInstantCompetitionWinner = await db.runTransaction(async (tx) => {
      const [current, existingResult, member, rewardQuiz, existingClaim, existingCandidate, existingInstantWinner, existingLeaderboard] = await Promise.all([
        tx.get(attemptRef), tx.get(resultRef), tx.get(memberRef), tx.get(rewardQuizRef),
        tx.get(rewardClaimRef), tx.get(rewardCandidateRef), tx.get(instantWinnerRef), tx.get(leaderboardRef),
      ]);
      if (!current.exists || current.data()?.userId !== uid) return false;
      if (existingResult.exists) {
        return existingResult.data()?.isInstantCompetitionWinner === true;
      }

      const currentQuizData = rewardQuiz.data();
      const isInstant = rewardQuiz.exists && isAdminInstantCompetition(currentQuizData);
      const nowMs = Date.now();
      let wonInstantCompetition = false;
      let resultRecord: Record<string, unknown> = { ...baseResultRecord };

      if (isInstant) {
        const instantEvaluation = evaluateFirstPerfectWinnerCandidate({
          competitionMode: currentQuizData?.competitionMode,
          isAdminPreview: current.data()?.isAdminPreview === true,
          userId: uid,
          creatorId: String(currentQuizData?.creatorId ?? ""),
          attemptStatus: String(current.data()?.status ?? ""),
          correctCount: baseResultRecord.correctCount,
          incorrectCount: baseResultRecord.incorrectCount,
          unansweredCount: baseResultRecord.unansweredCount,
          totalQuestions: baseResultRecord.totalQuestions,
          focusLossCount: baseResultRecord.focusLossCount,
          acceptedAtMs: completedAtMs,
          startTimeMs: Number(currentQuizData?.startTimeMs ?? 0),
          closingTimeMs: resolveInstantCompetitionClosingTimeMs(currentQuizData ?? {}),
          quizStatus: String(currentQuizData?.status ?? ""),
        });

        const hasExistingWinner = existingInstantWinner.exists || Boolean(currentQuizData?.instantCompetition?.winner);
        if (instantEvaluation.eligible && !hasExistingWinner) {
          wonInstantCompetition = true;
          const idempotencyKey = instantWinnerIdempotencyKey(quizId, attemptRef.id);
          const winnerDoc = {
            quizId,
            attemptId: attemptRef.id,
            userId: uid,
            userName: baseResultRecord.userName,
            handle: baseResultRecord.handle,
            score: baseResultRecord.score,
            correctCount: baseResultRecord.correctCount,
            totalQuestions: baseResultRecord.totalQuestions,
            totalResponseMs: baseResultRecord.totalResponseMs,
            acceptedAtMs: completedAtMs,
            confirmedAtMs: nowMs,
            qualificationReason: "FIRST_PERFECT_COMPLETION" as const,
            integrityState: "VERIFIED" as const,
            idempotencyKey,
            createdAt: FieldValue.serverTimestamp(),
          };
          // Strict create guarantees atomic single-winner finality under concurrent submissions.
          tx.create(instantWinnerRef, winnerDoc);
          const publicWinner = toPublicInstantWinner(winnerDoc);
          resultRecord = {
            ...baseResultRecord,
            finalized: true,
            completionStatus: "VERIFIED",
            isInstantCompetitionWinner: true,
          };
          tx.update(rewardQuizRef, {
            status: "RESULTS_FINALIZED",
            completedAtMs: nowMs,
            "instantCompetition.winner": publicWinner,
            updatedAt: FieldValue.serverTimestamp(),
            updatedAtMs: nowMs,
          });
          tx.set(leaderboardRef, {
            quizId,
            status: "FINALIZED",
            participantCount: existingLeaderboard.exists ? FieldValue.increment(1) : 1,
            prizePoolMinor: 0,
            currency: String(currentQuizData?.currency ?? "NGN"),
            winnerAttemptId: attemptRef.id,
            finalizedAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          }, { merge: true });
          tx.set(leaderboardRef.collection("entries").doc(attemptRef.id), {
            attemptId: attemptRef.id,
            userId: uid,
            userName: baseResultRecord.userName,
            handle: baseResultRecord.handle,
            rank: 1,
            score: baseResultRecord.score,
            correctCount: baseResultRecord.correctCount,
            totalQuestions: baseResultRecord.totalQuestions,
            totalResponseMs: baseResultRecord.totalResponseMs,
            completedAtMs,
            completionStatus: "VERIFIED",
            prizeAllocationMinor: 0,
          });
          tx.create(db.collection("audit_logs").doc(), {
            actorId: uid,
            actorName: baseResultRecord.userName,
            action: "ADMIN_INSTANT_COMPETITION_WINNER_CONFIRMED",
            targetId: quizId,
            attemptId: attemptRef.id,
            idempotencyKey,
            summary: `${baseResultRecord.userName} achieved the first 100% perfect completion (${baseResultRecord.correctCount}/${baseResultRecord.totalQuestions}) and won the instant competition.`,
            createdAt: FieldValue.serverTimestamp(),
          });
        } else {
          resultRecord = {
            ...baseResultRecord,
            finalized: true,
            completionStatus: baseResultRecord.focusLossCount >= 3 ? "UNDER_REVIEW" : "VERIFIED",
            isInstantCompetitionWinner: false,
          };
        }
      }

      tx.set(resultRef, resultRecord, { merge: true });
      tx.update(attemptRef, {
        result: resultRecord,
        score: baseResultRecord.score,
        correctCount: baseResultRecord.correctCount,
        resultFinalizedAtMs: nowMs,
        updatedAt: FieldValue.serverTimestamp(),
      });

      const resultWasAlreadyFinalized = current.data()?.resultFinalizedAtMs != null;
      const currentReward = currentQuizData?.rewardChallenge;
      const acceptedOrdinal = Number(current.data()?.rewardAcceptedOrdinal ?? 0);
      const acceptedAtMs = Number(current.data()?.rewardAcceptedAtMs ?? 0);
      const isRewardAttempt = !isInstant
        && currentQuizData?.challengeType === "REWARD"
        && acceptedOrdinal > 0
        && acceptedAtMs > 0;
      const isRewardQualifier = isRewardAttempt
        && baseResultRecord.correctCount === baseResultRecord.totalQuestions
        && baseResultRecord.incorrectCount === 0
        && baseResultRecord.unansweredCount === 0;
      let rewardChallengeNeedsReviewStatus = false;
      if (!resultWasAlreadyFinalized && isRewardQualifier && !existingCandidate.exists && rewardQuiz.exists
        && currentReward?.fundingStatus === "VERIFIED") {
        const qualifier = {
          attemptId: attemptRef.id,
          quizId,
          userId: uid,
          correctCount: baseResultRecord.correctCount,
          incorrectCount: baseResultRecord.incorrectCount,
          unansweredCount: baseResultRecord.unansweredCount,
          totalQuestions: baseResultRecord.totalQuestions,
          acceptedOrdinal,
          acceptedAtMs,
        };
        const emptyClaim: RewardClaim = {
          quizId,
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
          userName: baseResultRecord.userName,
          score: baseResultRecord.score,
          completionStatus: baseResultRecord.completionStatus,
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
          ...(wonInstantCompetition ? { quizzesWon: FieldValue.increment(1) } : {}),
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.create(db.collection("audit_logs").doc(), {
          actorId: uid,
          actorName: baseResultRecord.userName,
          action: "ATTEMPT_SUBMITTED",
          targetId: quizId,
          summary: `${baseResultRecord.userName} submitted a competition attempt for result verification.`,
          createdAt: FieldValue.serverTimestamp(),
        });
        if (baseResultRecord.focusLossCount >= 3) {
          tx.create(db.collection("fairplay_cases").doc(`fp_${attemptRef.id}`), {
            id: `fp_${attemptRef.id}`,
            attemptId: attemptRef.id,
            quizId: attempt.quizId,
            userId: uid,
            userName: baseResultRecord.userName,
            riskScore: Math.min(30, baseResultRecord.focusLossCount * 7),
            signals: [`Repeated focus-loss events recorded (${baseResultRecord.focusLossCount}) during the timed competition.`],
            status: "FLAGGED_FOR_REVIEW",
            createdAt: FieldValue.serverTimestamp(),
          });
        }
      }
      return wonInstantCompetition;
    });

    return { isInstantCompetitionWinner };
}
