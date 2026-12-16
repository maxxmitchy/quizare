import { createHash } from "node:crypto";

export type RewardDisputeDecision = "UPHELD" | "OVERTURNED" | "DISMISSED";
export type RewardObligationKind = "PAYOUT" | "REFUND";

export function isConfirmedQuizRegistrationStatus(value: unknown): boolean {
  return value === "FREE_CONFIRMED" || value === "VERIFIED_PAID";
}

export type RewardObligationAttention = "RECONCILIATION_REQUIRED" | "OLDER_THAN_24_HOURS" | "FOLLOW_UP";

export function buildRewardDisputeDocumentId(input: {
  quizId: string; submittedBy: string; type: string; attemptId?: string; appealOf?: string;
}): string {
  // A participant may dispute separate attempts independently. Appeals remain
  // uniquely keyed to the parent case so an appeal cannot be duplicated.
  const scope = input.appealOf || input.attemptId || "initial";
  const digest = createHash("sha256")
    .update(`${input.quizId}:${input.submittedBy}:${input.type}:${scope}`)
    .digest("hex")
    .slice(0, 48);
  return `dispute_${digest}`;
}

export function isValidRewardEvidenceReference(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(value);
}

export function isIndependentDisputeReviewer(input: {
  actorId: string; submittedBy: string; creatorId?: string; reviewerId?: string;
  moderatorId?: string; originalDecisionBy?: string;
}): boolean {
  return Boolean(input.actorId)
    && input.actorId !== input.submittedBy
    && (!input.creatorId || input.actorId !== input.creatorId)
    && (!input.reviewerId || input.actorId !== input.reviewerId)
    && (!input.moderatorId || input.actorId !== input.moderatorId)
    && (!input.originalDecisionBy || input.actorId !== input.originalDecisionBy);
}

export function classifyRewardObligation(input: {
  kind: RewardObligationKind; status: string; ageMs: number | null;
}): { attention: RewardObligationAttention; guidance: string } | null {
  const active = input.kind === "PAYOUT"
    ? ["PENDING", "PROCESSING", "RECONCILIATION_REQUIRED", "FAILED", "REVERSED", "AWAITING_BENEFICIARY", "AWAITING_ADMIN_RELEASE"].includes(input.status)
    : ["PENDING", "REFUND_PENDING", "RECONCILIATION_REQUIRED", "FAILED"].includes(input.status);
  if (!active) return null;
  if (input.status === "RECONCILIATION_REQUIRED" || input.status === "REVERSED") {
    return {
      attention: "RECONCILIATION_REQUIRED",
      guidance: input.status === "REVERSED"
        ? "The provider reports a reversed payout. Reconcile the reversal and underlying settlement evidence before taking any further action."
        : "Reconcile the original provider reference and evidence. Do not resubmit the transfer or refund.",
    };
  }
  const olderThan24Hours = input.ageMs !== null && input.ageMs >= 24 * 60 * 60 * 1000;
  if (input.status === "AWAITING_BENEFICIARY") {
    return {
      attention: olderThan24Hours ? "OLDER_THAN_24_HOURS" : "FOLLOW_UP",
      guidance: olderThan24Hours
        ? "The confirmed winner has not completed beneficiary verification for at least 24 hours. Follow up through the existing winner workflow; do not mark the obligation paid."
        : "The winner has not completed beneficiary verification. Follow up through the existing winner workflow; do not mark the obligation paid.",
    };
  }
  if (input.status === "AWAITING_ADMIN_RELEASE") {
    return {
      attention: olderThan24Hours ? "OLDER_THAN_24_HOURS" : "FOLLOW_UP",
      guidance: olderThan24Hours
        ? "A verified beneficiary has awaited administrator release for at least 24 hours. Review the obligation; release remains manual and separately authorized."
        : "A verified beneficiary is ready for administrator review. Release remains manual and separately authorized.",
    };
  }
  if (olderThan24Hours) {
    return {
      attention: "OLDER_THAN_24_HOURS",
      guidance: "This provider obligation has had no recorded update for at least 24 hours. Check provider status and document the outcome.",
    };
  }
  return {
    attention: "FOLLOW_UP",
    guidance: "Monitor the provider status. Acknowledgement is not settlement confirmation.",
  };
}

export function isValidRewardDisputeCursor(value: unknown): value is string {
  return typeof value === "string" && /^dispute_[a-f0-9]{48}$/.test(value);
}

export function isIndependentFairPlayAppealReviewer(input: {
  actorId: string;
  creatorId?: string;
  reviewerId?: string;
  participantId?: string;
  originalDecisionBy?: string;
}): boolean {
  return Boolean(input.actorId)
    && input.actorId !== input.creatorId
    && input.actorId !== input.reviewerId
    && input.actorId !== input.participantId
    && input.actorId !== input.originalDecisionBy;
}
