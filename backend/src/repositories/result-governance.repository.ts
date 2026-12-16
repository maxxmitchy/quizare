export type ResultGovernanceDecision = "CLEARED" | "DISQUALIFIED";

export type ResultReviewCommand = {
  quizId: string;
  attemptId: string;
  actorId: string;
  decision: ResultGovernanceDecision;
  note: string;
  expectedReviewVersion: number;
};

export type TieBreakCommand = {
  quizId: string;
  actorId: string;
  score: number;
  attemptIds: string[];
  note: string;
  expectedReviewVersion: number;
};

export type ResultGovernanceOutcome = {
  reviewVersion: number;
  alreadyApplied: boolean;
};

export interface ResultGovernanceRepository {
  reviewResult(command: ResultReviewCommand): Promise<ResultGovernanceOutcome>;
  recordTieBreak(command: TieBreakCommand): Promise<ResultGovernanceOutcome>;
}
