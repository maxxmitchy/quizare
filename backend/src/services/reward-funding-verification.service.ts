import type { RewardPaymentAttempt } from "../domain/reward-payment-attempts.js";
import type { RewardFundingRepository } from "../repositories/reward-funding.repository.js";

export interface RewardFundingVerificationProvider {
  verifyFundingOrder(reference: string): Promise<{
    reference: string;
    processorReference: string | null;
    status: "INITIATED" | "PAID" | "FAILED" | "UNKNOWN";
    amountMinor: number | null;
    currency: string | null;
  }>;
}

export interface VerifyRewardFundingInput {
  attempt: RewardPaymentAttempt;
  nowMs: number;
}

/**
 * Orchestrates provider I/O outside the persistence transaction, then hands the
 * provider's untrusted response to the repository's atomic verification boundary.
 *
 * This service is deliberately not wired into the live Firestore route.
 */
export class RewardFundingVerificationService {
  constructor(
    private readonly repository: RewardFundingRepository,
    private readonly provider: RewardFundingVerificationProvider,
  ) {}

  async verify(input: VerifyRewardFundingInput): Promise<RewardPaymentAttempt> {
    const { attempt, nowMs } = input;
    if (!Number.isSafeInteger(nowMs) || nowMs < attempt.createdAtMs) {
      throw Object.assign(new Error("A trusted verification timestamp is required."), {
        code: "INVALID_VERIFICATION_TIMESTAMP",
        status: 400,
      });
    }
    if (attempt.provider !== "TRANSACTPAY"
      || !["AWAITING_PAYMENT", "RECONCILIATION_REQUIRED"].includes(attempt.status)) {
      throw Object.assign(new Error("This reward checkout attempt is not ready for provider verification."), {
        code: "PAYMENT_ATTEMPT_NOT_VERIFIABLE",
        status: 409,
      });
    }

    // Network I/O must complete before the repository opens its SQL transaction.
    const result = await this.provider.verifyFundingOrder(attempt.merchantReference);
    return this.repository.verifyFunding({
      quizId: attempt.quizId,
      creatorId: attempt.creatorId,
      attemptId: attempt.id,
      nowMs,
      lookup: {
        // Never substitute the requested reference if the provider omits its own.
        merchantReference: result.reference,
        providerReference: result.processorReference,
        status: result.status,
        amountMinor: result.amountMinor,
        currency: result.currency,
      },
    });
  }
}
