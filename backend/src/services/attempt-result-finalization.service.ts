import { createHash } from "node:crypto";
import { FieldValue, type DocumentReference, type Firestore } from "firebase-admin/firestore";
import { calculateAttemptScore } from "../domain/attempt-scoring.js";
import { considerRewardQualifier, type RewardClaim } from "../domain/reward-challenges.js";
import { readInBatches } from "../domain/firestore-queries.js";

const answerDocumentId = (attemptId: string, questionId: string) =>
  `answer_${createHash("sha256").update(`${attemptId}:${questionId}`).digest("hex").slice(0, 48)}`;

export async function finalizeAttemptResult(
  db: Firestore,
  attemptRef: DocumentReference,
  uid: string,
  fallbackName: string,
): Promise<void> {
    const latestAttempt = await attemptRef.get();
    if (!latestAttempt.exists || latestAttempt.data()?.userId !== uid || latestAttempt.data()?.status !== "SUBMITTED") {
      throw Object.assign(new Error("The submitted attempt could not be confirmed."), { status: 409, code: "ATTEMPT_NOT_SUBMITTED" });
    }
    const attempt = latestAttempt.data()!;
    const resultRef = db.collection("quiz_results").doc(attemptRef.id);
    const existingResultSnapshot = await resultRef.get();
    if (existingResultSnapshot.exists) return;
    const quizRef = db.collection("quizzes").doc(String(attempt.quizId));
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
    const memberRef = db.collection("users").doc(uid);
    const rewardQuizRef = db.collection("quizzes").doc(String(attempt.quizId));
    const rewardClaimRef = db.collection("reward_challenge_claims").doc(String(attempt.quizId));
    const rewardCandidateRef = rewardClaimRef.collection("candidates").doc(attemptRef.id);
    await db.runTransaction(async (tx) => {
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
        tx.create(db.collection("audit_logs").doc(), {
          actorId: uid,
          actorName: resultRecord.userName,
          action: "ATTEMPT_SUBMITTED",
          targetId: String(attempt.quizId),
          summary: `${resultRecord.userName} submitted a competition attempt for result verification.`,
          createdAt: FieldValue.serverTimestamp(),
        });
        if (resultRecord.focusLossCount >= 3) {
          tx.create(db.collection("fairplay_cases").doc(`fp_${attemptRef.id}`), {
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
