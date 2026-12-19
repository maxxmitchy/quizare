export type SettlementSubsystem = "PAYOUT" | "REFUND";
export type SettlementStatus =
  | "PENDING" | "PROCESSING" | "PAID" | "FAILED" | "REVERSED"
  | "REFUNDED" | "RECONCILIATION_REQUIRED";

export type ReserveSettlementCommand = {
  quizId: string;
  attemptId: string;
  idempotencyKeyHash: string;
  providerReference: string | null;
  amountMinor: number;
  currency: "NGN";
  nowMs: number;
  winnerUserId?: string;
  beneficiaryUserId?: string;
  originalFundingAttemptId?: string;
  originalProviderReference?: string;
};

export type SettlementTransitionCommand = {
  quizId: string;
  attemptId: string;
  expectedStatus: SettlementStatus;
  nextStatus: SettlementStatus;
  providerReference: string | null;
  outcomeCode: string | null;
  nowMs: number;
  eventKeyHash: string;
};

export type SettlementHealth = {
  sampledAtMs: number;
  payoutPending: number;
  payoutReconciliationRequired: number;
  refundPending: number;
  refundReconciliationRequired: number;
  recentDeferredEvents: number;
};

export interface RewardSettlementRepository {
  reservePayout(command: ReserveSettlementCommand): Promise<{ reused: boolean; status: SettlementStatus }>;
  transitionPayout(command: SettlementTransitionCommand): Promise<SettlementStatus>;
  reserveRefund(command: ReserveSettlementCommand): Promise<{ reused: boolean; status: SettlementStatus }>;
  transitionRefund(command: SettlementTransitionCommand): Promise<SettlementStatus>;
  getSettlementHealth(nowMs: number, sinceMs: number): Promise<SettlementHealth>;
}
