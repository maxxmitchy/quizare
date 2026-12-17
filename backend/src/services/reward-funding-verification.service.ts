import { randomUUID } from "node:crypto";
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

export interface ReconcileRewardFundingInput {
  nowMs: number;
  limit?: number;
}

export interface ReconcileRewardFundingResult {
  scanned: number;
  verified: number;
  failed: number;
  awaitingPayment: number;
  reconciliationRequired: number;
  deferred: number;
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
    this.assertVerifiable(input.attempt, input.nowMs);
    const result = await this.provider.verifyFundingOrder(input.attempt.merchantReference);
    return this.applyLookup(input.attempt, result, input.nowMs);
  }

  /**
   * Re-checks a bounded batch of current unresolved attempts. Provider failures
   * are deferred without persistence mutation; database failures propagate.
   * Every result still passes through verifyFunding's transactional identity,
   * amount, currency, current-attempt and terminal-state checks.
   */
  async reconcilePending(input: ReconcileRewardFundingInput): Promise<ReconcileRewardFundingResult> {
    const limit = input.limit ?? 25;
    if (!Number.isSafeInteger(input.nowMs) || input.nowMs < 1) {
      throw Object.assign(new Error("A trusted reconciliation timestamp is required."), {
        code: "INVALID_VERIFICATION_TIMESTAMP", status: 400,
      });
    }
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      throw Object.assign(new Error("The reconciliation batch size must be between 1 and 100."), {
        code: "INVALID_RECONCILIATION_LIMIT", status: 400,
      });
    }

    const claimToken = randomUUID();
    const candidates = await this.repository.claimReconciliationCandidates({
      limit, claimToken, nowMs: input.nowMs, leaseDurationMs: 5 * 60_000,
    });
    const summary: ReconcileRewardFundingResult = {
      scanned: candidates.length,
      verified: 0,
      failed: 0,
      awaitingPayment: 0,
      reconciliationRequired: 0,
      deferred: 0,
    };

    for (const attempt of candidates) {
      this.assertVerifiable(attempt, input.nowMs);
      let lookup: Awaited<ReturnType<RewardFundingVerificationProvider["verifyFundingOrder"]>>;
      try {
        lookup = await this.provider.verifyFundingOrder(attempt.merchantReference);
      } catch {
        // Leave the attempt untouched so a later reconciliation pass can retry.
        summary.deferred += 1;
        await this.repository.releaseReconciliationClaim(attempt.id, claimToken).catch(() => undefined);
        continue;
      }

      try {
        const resolved = await this.applyLookup(attempt, lookup, input.nowMs);
        if (resolved.status === "VERIFIED") summary.verified += 1;
        else if (resolved.status === "FAILED") summary.failed += 1;
        else if (resolved.status === "AWAITING_PAYMENT") summary.awaitingPayment += 1;
        else if (resolved.status === "RECONCILIATION_REQUIRED") summary.reconciliationRequired += 1;
      } finally {
        // A failed release is safe: the bounded lease expires automatically.
        await this.repository.releaseReconciliationClaim(attempt.id, claimToken).catch(() => undefined);
      }
    }

    return summary;
  }

  private assertVerifiable(attempt: RewardPaymentAttempt, nowMs: number): void {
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
  }

  private applyLookup(
    attempt: RewardPaymentAttempt,
    result: Awaited<ReturnType<RewardFundingVerificationProvider["verifyFundingOrder"]>>,
    nowMs: number,
  ): Promise<RewardPaymentAttempt> {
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
