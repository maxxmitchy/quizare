import type { AttemptScore } from "../domain/attempt-scoring.js";
import type { PublicInstantCompetitionWinner } from "../domain/admin-instant-competition.js";

export type FinalizeAttemptCommand = {
  attemptId: string;
  userId: string;
  userName: string;
  handle: string;
  finalizedAtMs: number;
};

export type FinalizedAttemptResult = AttemptScore & {
  attemptId: string;
  quizId: string;
  userId: string;
  userName: string;
  handle: string;
  totalQuestions: number;
  completedAtMs: number;
  completionStatus: "PENDING_VERIFICATION" | "UNDER_REVIEW";
  alreadyFinalized: boolean;
  isInstantCompetitionWinner?: boolean;
  instantCompetitionWinner?: PublicInstantCompetitionWinner | null;
};

export interface AttemptResultFinalizationRepository {
  finalize(command: FinalizeAttemptCommand): Promise<FinalizedAttemptResult>;
}
