export type RewardDisputeDecision = "UPHELD" | "OVERTURNED" | "DISMISSED";
export type RewardObligationKind = "PAYOUT" | "REFUND";
export type RewardObligationAttention = "RECONCILIATION_REQUIRED" | "OLDER_THAN_24_HOURS" | "FOLLOW_UP";

export function isValidRewardEvidenceReference(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(value);
}

export function isIndependentDisputeReviewer(input: {
  actorId: string; submittedBy: string; creatorId?: string; moderatorId?: string; reviewerId?: string;
}): boolean {
  return Boolean(input.actorId)
    && input.actorId !== input.submittedBy
    && (!input.creatorId || input.actorId !== input.creatorId)
    && (!input.moderatorId || input.actorId !== input.moderatorId)
    && (!input.reviewerId || input.actorId !== input.reviewerId);
}

export function classifyRewardObligation(input: {
  kind: RewardObligationKind; status: string; ageMs: number | null;
}): { attention: RewardObligationAttention; guidance: string } | null {
  const active = input.kind === "PAYOUT"
    ? ["PENDING", "PROCESSING", "RECONCILIATION_REQUIRED", "FAILED", "AWAITING_BENEFICIARY", "AWAITING_ADMIN_RELEASE"].includes(input.status)
    : ["PENDING", "REFUND_PENDING", "RECONCILIATION_REQUIRED", "FAILED"].includes(input.status);
  if (!active) return null;
  if (input.status === "RECONCILIATION_REQUIRED") {
    return {
      attention: "RECONCILIATION_REQUIRED",
      guidance: "Reconcile the original provider reference and evidence. Do not resubmit the transfer or refund.",
    };
  }
  if (input.ageMs !== null && input.ageMs >= 24 * 60 * 60 * 1000) {
    return {
      attention: "OLDER_THAN_24_HOURS",
      guidance: "This obligation has had no recorded update for at least 24 hours. Check provider status and document the outcome.",
    };
  }
  if (input.status === "AWAITING_BENEFICIARY") {
    return {
      attention: "FOLLOW_UP",
      guidance: "The winner has not completed beneficiary verification. Follow up through the existing winner workflow; do not mark the obligation paid.",
    };
  }
  if (input.status === "AWAITING_ADMIN_RELEASE") {
    return {
      attention: "FOLLOW_UP",
      guidance: "A verified beneficiary is ready for administrator review. Release remains manual and separately authorized.",
    };
  }
  return {
    attention: "FOLLOW_UP",
    guidance: "Monitor the provider status. Acknowledgement is not settlement confirmation.",
  };
}
