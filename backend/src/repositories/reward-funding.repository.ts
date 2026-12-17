import type { RewardPaymentAttempt } from "../domain/reward-payment-attempts.js";

export type RewardCheckoutReservation = {
  attempt: RewardPaymentAttempt;
  reused: boolean;
};

export type ReserveRewardCheckoutCommand = {
  attempt: RewardPaymentAttempt;
  idempotencyKeyHash: string;
};

export type CompleteRewardCheckoutCommand = {
  quizId: string;
  creatorId: string;
  attemptId: string;
  checkoutUrl: string;
  providerReference: string | null;
  nowMs: number;
};


export type VerifyRewardFundingCommand = {
  quizId: string;
  creatorId: string;
  attemptId: string;
  lookup: import("../domain/reward-payment-attempts.js").VerifiedFundingLookup;
  nowMs: number;
};

export type MarkRewardCheckoutUnknownCommand = {
  quizId: string;
  creatorId: string;
  attemptId: string;
  nowMs: number;
};

/**
 * Transactional persistence boundary for sandbox reward-funding checkout attempts.
 * Provider network calls must happen outside repository transactions.
 */
export type RewardFundingReconciliationHealth = {
  sampledAtMs: number;
  pendingCount: number;
  claimableCount: number;
  activeLeaseCount: number;
  expiredLeaseCount: number;
  oldestPendingUpdatedAtMs: number | null;
};

export interface RewardFundingRepository {
  getReconciliationHealth(nowMs: number): Promise<RewardFundingReconciliationHealth>;
  listReconciliationCandidates(limit: number): Promise<RewardPaymentAttempt[]>;
  claimReconciliationCandidates(command: {
    limit: number; claimToken: string; nowMs: number; leaseDurationMs: number;
  }): Promise<RewardPaymentAttempt[]>;
  releaseReconciliationClaim(attemptId: string, claimToken: string): Promise<void>;
  reserveCheckout(command: ReserveRewardCheckoutCommand): Promise<RewardCheckoutReservation>;
  completeCheckout(command: CompleteRewardCheckoutCommand): Promise<RewardPaymentAttempt>;
  markCheckoutOutcomeUnknown(command: MarkRewardCheckoutUnknownCommand): Promise<RewardPaymentAttempt>;
  verifyFunding(command: VerifyRewardFundingCommand): Promise<RewardPaymentAttempt>;
}
