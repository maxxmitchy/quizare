export type RewardOperationalSubsystem = "FUNDING" | "PAYOUT" | "REFUND";

export interface RewardReconciliationEventInput {
  subsystem: RewardOperationalSubsystem;
  quizId: string;
  reasonCode: string;
  operationId?: string;
}

/**
 * Emits a structured, PII-free Cloud Logging event for an uncertain financial
 * operation. It is observational only: it never changes financial state.
 */
export function emitRewardReconciliationEvent(input: RewardReconciliationEventInput): void {
  const event = {
    severity: "WARNING",
    event: "QUIZARE_REWARD_OPERATION_RECONCILIATION_REQUIRED",
    subsystem: input.subsystem,
    quizId: input.quizId.slice(0, 80),
    reasonCode: input.reasonCode.slice(0, 80),
    ...(input.operationId ? { operationId: input.operationId.slice(0, 100) } : {}),
    occurredAt: new Date().toISOString(),
  };

  console.warn(JSON.stringify(event));
}
