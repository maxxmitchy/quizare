export type SettlementSubsystem = "PAYOUT" | "REFUND";
export type WebhookSubsystem = "FUNDING" | "PAYOUT" | "REFUND";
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

export type RecordPrivateBeneficiaryCommand = {
  quizId: string;
  beneficiaryUserId: string;
  provider: "TRANSACTPAY";
  providerRecipientRef: string;
  destinationFingerprintSha256: string;
  verifiedByAdminId: string;
  verifiedAtMs: number;
};

export type IngestProviderWebhookCommand = {
  eventId: string;
  provider: "TRANSACTPAY";
  subsystem: WebhookSubsystem;
  quizId: string;
  attemptId: string | null;
  providerReference: string;
  eventType: string;
  amountMinor: number;
  currency: "NGN";
  signatureVerified: boolean;
  payloadSha256: string;
  occurredAtMs: number;
  receivedAtMs: number;
  targetStatus: "VERIFIED" | "PAID" | "REFUNDED" | "FAILED" | "REVERSED" | "RECONCILIATION_REQUIRED";
};

export type IngestProviderWebhookResult = {
  eventId: string;
  duplicate: boolean;
  disposition: "APPLIED" | "RECONCILIATION_REQUIRED" | "IGNORED";
  resultingStatus: string | null;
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
  recordPrivateBeneficiaryDestination(command: RecordPrivateBeneficiaryCommand): Promise<{
    quizId: string;
    beneficiaryUserId: string;
    destinationFingerprintSha256: string;
  }>;
  ingestVerifiedProviderWebhook(command: IngestProviderWebhookCommand): Promise<IngestProviderWebhookResult>;
  getSettlementHealth(nowMs: number, sinceMs: number): Promise<SettlementHealth>;
}
