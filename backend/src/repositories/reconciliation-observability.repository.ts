export type ReconciliationSubsystem = "FUNDING" | "PAYOUT" | "REFUND" | "ALL";
export type ReconciliationRunOutcome = {
  scannedCount: number;
  verifiedCount: number;
  failedCount: number;
  deferredCount: number;
  expiredLeaseCount: number;
};

export type ReconciliationOperationalSnapshot = {
  sampledAtMs: number;
  attemptsPendingFinalization: number;
  fundingPending: number;
  fundingReconciliationRequired: number;
  fundingExpiredLeases: number;
  payoutPending: number;
  payoutReconciliationRequired: number;
  payoutUnknownAttempts: number;
  refundPending: number;
  refundReconciliationRequired: number;
  refundUnknownAttempts: number;
  deferredEventsSinceWindow: number;
  latestRuns: Array<{
    id: string; subsystem: ReconciliationSubsystem; status: "RUNNING" | "COMPLETED" | "FAILED";
    startedAtMs: number; completedAtMs: number | null; outcome: ReconciliationRunOutcome;
  }>;
};

export interface ReconciliationObservabilityRepository {
  startRun(input: { id: string; subsystem: ReconciliationSubsystem; startedAtMs: number }): Promise<void>;
  completeRun(input: { id: string; completedAtMs: number; outcome: ReconciliationRunOutcome }): Promise<void>;
  failRun(input: { id: string; completedAtMs: number; outcome: ReconciliationRunOutcome }): Promise<void>;
  snapshot(input: { nowMs: number; sinceMs: number; runLimit?: number }): Promise<ReconciliationOperationalSnapshot>;
}
