import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import { attemptCollectionName } from "../domain/admin-preview.js";
import type {
  AttemptAnswerAttempt,
  AttemptAnswerQuestion,
  AttemptAnswerRepository,
  AttemptAnswerTransaction,
  AttemptAnswerQuiz,
  AttemptAnswerRecord,
  AttemptAnswerPatch,
  AttemptQuizPatch,
} from "./attempt-answer.repository.js";
import { attemptAnswerDocumentId } from "./attempt-answer.repository.js";

export class FirestoreAttemptAnswerRepository implements AttemptAnswerRepository {
  constructor(private readonly db: Firestore) {}

  runInTransaction<T>(work: (transaction: AttemptAnswerTransaction) => Promise<T>): Promise<T> {
    return this.db.runTransaction(async (firestoreTransaction: Transaction) => {
      const transaction: AttemptAnswerTransaction = {
        getAttempt: async (attemptId): Promise<AttemptAnswerAttempt | null> => {
          const snapshot = await firestoreTransaction.get(
            this.db.collection(attemptCollectionName(attemptId)).doc(attemptId),
          );
          if (!snapshot.exists) return null;
          const data = snapshot.data()!;
          return {
            id: snapshot.id,
            quizId: String(data.quizId ?? ""),
            userId: String(data.userId ?? ""),
            status: String(data.status ?? ""),
            questionOrder: Array.isArray(data.questionOrder) ? data.questionOrder.map(String) : [],
            currentQuestionIndex: Number(data.currentQuestionIndex ?? 0),
            questionStartedAtMs: Number.isSafeInteger(data.questionStartedAtMs) ? Number(data.questionStartedAtMs) : null,
            quizEndsAtMs: data.quizEndsAtMs === null || data.quizEndsAtMs === undefined ? null : Number.isFinite(Number(data.quizEndsAtMs)) ? Number(data.quizEndsAtMs) : null,
            isAdminPreview: data.isAdminPreview === true,
          };
        },
        getAnswer: async (attemptId, questionId, isAdminPreview) => {
          const collection = isAdminPreview ? "quiz_preview_answers" : "quiz_answers";
          const snapshot = await firestoreTransaction.get(
            this.db.collection(collection).doc(attemptAnswerDocumentId(attemptId, questionId)),
          );
          return snapshot.exists ? {
            selectedOptionIndex: Number(snapshot.data()?.selectedOptionIndex),
            responseMs: Number(snapshot.data()?.responseMs ?? 0),
          } : null;
        },
        getQuiz: async (quizId): Promise<AttemptAnswerQuiz | null> => {
          const snapshot = await firestoreTransaction.get(this.db.collection("quizzes").doc(quizId));
          if (!snapshot.exists) return null;
          const data = snapshot.data()!;
          return {
            id: snapshot.id,
            status: String(data.status ?? ""),
            challengeType: typeof data.challengeType === "string" ? data.challengeType : undefined,
            competitionMode: typeof data.competitionMode === "string" ? data.competitionMode : undefined,
            questionTimerSeconds: data.questionTimerSeconds === null || data.questionTimerSeconds === undefined ? undefined : Number.isFinite(Number(data.questionTimerSeconds)) ? Number(data.questionTimerSeconds) : undefined,
            instantCompetition: data.instantCompetition && typeof data.instantCompetition === "object"
              ? {
                  closingTimeMs: Number.isFinite(Number(data.instantCompetition.closingTimeMs))
                    ? Number(data.instantCompetition.closingTimeMs)
                    : undefined,
                  hasWinner: Boolean(data.instantCompetition.winner),
                }
              : undefined,
            rewardChallenge: data.rewardChallenge && typeof data.rewardChallenge === "object"
              ? data.rewardChallenge as AttemptAnswerQuiz["rewardChallenge"]
              : undefined,
          };
        },
        getQuestion: async (quizId, questionId): Promise<AttemptAnswerQuestion | null> => {
          const snapshot = await firestoreTransaction.get(
            this.db.collection("quizzes").doc(quizId).collection("questions").doc(questionId),
          );
          if (!snapshot.exists) return null;
          const data = snapshot.data()!;
          return {
            id: snapshot.id,
            options: Array.isArray(data.options) ? data.options : [],
            timerSeconds: data.timerSeconds === null || data.timerSeconds === undefined ? undefined : Number.isFinite(Number(data.timerSeconds)) ? Number(data.timerSeconds) : undefined,
          };
        },
        createAnswer: async (record: AttemptAnswerRecord, isAdminPreview) => {
          const collection = isAdminPreview ? "quiz_preview_answers" : "quiz_answers";
          firestoreTransaction.create(this.db.collection(collection).doc(record.id), {
            ...record,
            submittedAt: FieldValue.serverTimestamp(),
          });
        },
        updateAttempt: async (attemptId, patch: AttemptAnswerPatch, isAdminPreview) => {
          const collection = attemptCollectionName(attemptId);
          const update: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
          if (patch.status !== undefined) update.status = patch.status;
          if (patch.expiredAtMs !== undefined) update.expiredAtMs = patch.expiredAtMs;
          if (patch.currentQuestionIndex !== undefined) update.currentQuestionIndex = patch.currentQuestionIndex;
          if (patch.questionStartedAtMs !== undefined) update.questionStartedAtMs = patch.questionStartedAtMs;
          if (patch.completedAtMs !== undefined) update.completedAtMs = patch.completedAtMs;
          if (patch.rewardAcceptedOrdinal !== undefined) update.rewardAcceptedOrdinal = patch.rewardAcceptedOrdinal;
          if (patch.rewardAcceptedAtMs !== undefined) update.rewardAcceptedAtMs = patch.rewardAcceptedAtMs;
          firestoreTransaction.update(this.db.collection(collection).doc(attemptId), update);
        },
        updateQuiz: async (quizId, patch: AttemptQuizPatch) => {
          const update: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
          if (patch.status !== undefined) {
            update.status = patch.status;
            update.completedAtMs = patch.completedAtMs;
            update.updatedAtMs = patch.completedAtMs;
          }
          if (patch.acceptedSubmissionCount !== undefined) {
            update["rewardChallenge.acceptedSubmissionCount"] = patch.acceptedSubmissionCount;
          }
          firestoreTransaction.update(this.db.collection("quizzes").doc(quizId), update);
        },
      };
      return work(transaction);
    });
  }
}
