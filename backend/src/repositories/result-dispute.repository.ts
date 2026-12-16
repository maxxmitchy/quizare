export const RESULT_DISPUTE_TYPES = ["RESULT", "FAIRPLAY", "REWARD_WINNER", "PAYOUT", "REFUND", "CAMPAIGN"] as const;
export type ResultDisputeType = typeof RESULT_DISPUTE_TYPES[number];
export type ResultDisputeOutcome = "UPHELD" | "OVERTURNED" | "DISMISSED";

export type ResultDisputeRecord = {
  id: string;
  quizId: string;
  quizTitle?: string;
  attemptId: string | null;
  submittedBy: string;
  type: ResultDisputeType;
  status: "OPEN" | "DECIDED";
  reason: string;
  evidenceReferences: string[];
  appealOf: string | null;
  appealSubmittedAtMs: number | null;
  createdAtMs: number;
  decision: null | {
    outcome: ResultDisputeOutcome;
    note: string;
    reviewedBy: string;
    reviewedByName: string;
    decidedAtMs: number;
  };
};

export type SubmitResultDisputeCommand = {
  quizId: string;
  submittedBy: string;
  type: ResultDisputeType;
  reason: string;
  attemptId?: string;
  appealOf?: string;
  evidenceReferences: string[];
  submittedByName?: string;
};

export type DecideResultDisputeCommand = {
  disputeId: string;
  actorId: string;
  actorName: string;
  outcome: ResultDisputeOutcome;
  note: string;
};

export type DisputeWriteOutcome = { dispute: ResultDisputeRecord; alreadyApplied: boolean };
export type DisputeDecisionOutcome = { disputeId: string; status: "DECIDED"; outcome: ResultDisputeOutcome; alreadyApplied: boolean };

export interface ResultDisputeRepository {
  submit(command: SubmitResultDisputeCommand): Promise<DisputeWriteOutcome>;
  decide(command: DecideResultDisputeCommand): Promise<DisputeDecisionOutcome>;
  listMine(quizId: string, submittedBy: string, limit: number): Promise<ResultDisputeRecord[]>;
  listForReview(limit: number, cursor?: string): Promise<{ disputes: ResultDisputeRecord[]; nextCursor: string | null }>;
}
