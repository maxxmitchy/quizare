import { createHash } from "node:crypto";
export const attemptAnswerDocumentId = (attemptId: string, questionId: string) =>
  `answer_${createHash("sha256").update(`${attemptId}:${questionId}`).digest("hex").slice(0, 48)}`;

export type AttemptAnswerRecord = {
  id: string;
  attemptId: string;
  quizId: string;
  userId: string;
  questionId: string;
  selectedOptionIndex: number;
  responseMs: number;
  timedOut: boolean;
  submittedAtMs: number;
};

export type AttemptAnswerAttempt = {
  id: string;
  quizId: string;
  userId: string;
  status: string;
  questionOrder: string[];
  currentQuestionIndex: number;
  questionStartedAtMs: number | null;
  quizEndsAtMs: number | null;
  isAdminPreview: boolean;
};

export type AttemptAnswerQuiz = {
  id: string;
  status: string;
  challengeType?: string;
  competitionMode?: string;
  questionTimerSeconds?: number;
  instantCompetition?: {
    closingTimeMs?: number;
    hasWinner?: boolean;
  };
  rewardChallenge?: {
    status?: string;
    fundingStatus?: string;
    endsAtMs?: number;
    acceptedSubmissionCount?: number;
  };
};

export type AttemptAnswerQuestion = {
  id: string;
  options: unknown[];
  timerSeconds?: number;
};

export type AttemptAnswerPatch = {
  status?: "EXPIRED" | "SUBMITTED";
  expiredAtMs?: number;
  currentQuestionIndex?: number;
  questionStartedAtMs?: number | null;
  completedAtMs?: number;
  rewardAcceptedOrdinal?: number;
  rewardAcceptedAtMs?: number;
};

export type AttemptQuizPatch = {
  status?: "COMPLETED";
  completedAtMs?: number;
  acceptedSubmissionCount?: number;
};

export interface AttemptAnswerTransaction {
  getAttempt(attemptId: string): Promise<AttemptAnswerAttempt | null>;
  getAnswer(attemptId: string, questionId: string, isAdminPreview: boolean): Promise<Pick<AttemptAnswerRecord, "selectedOptionIndex" | "responseMs"> | null>;
  getQuiz(quizId: string): Promise<AttemptAnswerQuiz | null>;
  getQuestion(quizId: string, questionId: string): Promise<AttemptAnswerQuestion | null>;
  createAnswer(record: AttemptAnswerRecord, isAdminPreview: boolean): Promise<void>;
  updateAttempt(attemptId: string, patch: AttemptAnswerPatch, isAdminPreview: boolean): Promise<void>;
  updateQuiz(quizId: string, patch: AttemptQuizPatch): Promise<void>;
}

export interface AttemptAnswerRepository {
  runInTransaction<T>(work: (transaction: AttemptAnswerTransaction) => Promise<T>): Promise<T>;
}
