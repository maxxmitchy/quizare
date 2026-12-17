import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RewardPaymentAttempt } from "../domain/reward-payment-attempts.js";
import type { RewardFundingRepository, VerifyRewardFundingCommand } from "../repositories/reward-funding.repository.js";
import {
  RewardFundingVerificationService,
  type RewardFundingVerificationProvider,
} from "./reward-funding-verification.service.js";

const attempt: RewardPaymentAttempt = {
  id: "attempt_12345678", quizId: "quiz_12345678", creatorId: "creator_12345678",
  provider: "TRANSACTPAY", merchantReference: "reward_fund_quiz_123",
  providerReference: "provider-order-123", idempotencyKey: "idempotency-123",
  amountMinor: 250_000, currency: "NGN", status: "AWAITING_PAYMENT",
  checkoutUrl: "https://checkout.example.test/session/123",
  createdAtMs: 1_800_000_000_000, updatedAtMs: 1_800_000_000_001, verifiedAtMs: null,
};

function harness(providerResult = {
  reference: attempt.merchantReference,
  processorReference: "TRNPAY-123456789",
  status: "PAID" as const,
  amountMinor: 250_000,
  currency: "NGN",
}) {
  const calls: string[] = [];
  let received: VerifyRewardFundingCommand | undefined;
  const provider: RewardFundingVerificationProvider = {
    async verifyFundingOrder(reference) {
      calls.push("provider");
      assert.equal(reference, attempt.merchantReference);
      return providerResult;
    },
  };
  const repository = {
    async reserveCheckout() { throw new Error("not used"); },
    async completeCheckout() { throw new Error("not used"); },
    async markCheckoutOutcomeUnknown() { throw new Error("not used"); },
    async verifyFunding(command: VerifyRewardFundingCommand) {
      calls.push("repository");
      received = command;
      return { ...attempt, status: command.lookup.status === "PAID" ? "VERIFIED" as const : attempt.status };
    },
  } as unknown as RewardFundingRepository;
  return { service: new RewardFundingVerificationService(repository, provider), calls, get received() { return received; } };
}

describe("RewardFundingVerificationService", () => {
  it("calls the provider before delegating exact returned fields to the repository", async () => {
    const h = harness();
    const result = await h.service.verify({ attempt, nowMs: attempt.createdAtMs + 10 });
    assert.deepEqual(h.calls, ["provider", "repository"]);
    assert.equal(result.status, "VERIFIED");
    assert.deepEqual(h.received?.lookup, {
      merchantReference: attempt.merchantReference,
      providerReference: "TRNPAY-123456789",
      status: "PAID",
      amountMinor: 250_000,
      currency: "NGN",
    });
    assert.equal(h.received?.attemptId, attempt.id);
  });

  it("preserves an omitted provider merchant reference instead of inventing a match", async () => {
    const h = harness({ reference: "", processorReference: "TRNPAY-123456789", status: "PAID", amountMinor: 250_000, currency: "NGN" });
    await h.service.verify({ attempt, nowMs: attempt.createdAtMs + 10 });
    assert.equal(h.received?.lookup.merchantReference, "");
  });

  it("does not call the provider or repository for a non-verifiable attempt", async () => {
    const h = harness();
    await assert.rejects(
      () => h.service.verify({ attempt: { ...attempt, status: "CREATED" }, nowMs: attempt.createdAtMs + 10 }),
      (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && error.code === "PAYMENT_ATTEMPT_NOT_VERIFIABLE"),
    );
    assert.deepEqual(h.calls, []);
  });

  it("does not call the provider when the verification timestamp is invalid", async () => {
    const h = harness();
    await assert.rejects(
      () => h.service.verify({ attempt, nowMs: attempt.createdAtMs - 1 }),
      (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && error.code === "INVALID_VERIFICATION_TIMESTAMP"),
    );
    assert.deepEqual(h.calls, []);
  });

  it("leaves persistence untouched when the provider request fails", async () => {
    const calls: string[] = [];
    const provider: RewardFundingVerificationProvider = {
      async verifyFundingOrder() { calls.push("provider"); throw new Error("provider unavailable"); },
    };
    const repository = {
      async reserveCheckout() { throw new Error("not used"); },
      async completeCheckout() { throw new Error("not used"); },
      async markCheckoutOutcomeUnknown() { throw new Error("not used"); },
      async verifyFunding() { calls.push("repository"); throw new Error("must not be called"); },
    } as unknown as RewardFundingRepository;
    const service = new RewardFundingVerificationService(repository, provider);
    await assert.rejects(() => service.verify({ attempt, nowMs: attempt.createdAtMs + 10 }), /provider unavailable/);
    assert.deepEqual(calls, ["provider"]);
  });
  it("reconciles a bounded candidate batch and defers provider failures without mutation", async () => {
    const second: RewardPaymentAttempt = {
      ...attempt, id: "attempt_87654321", merchantReference: "reward_fund_quiz_456",
      status: "RECONCILIATION_REQUIRED",
    };
    const calls: string[] = [];
    const provider: RewardFundingVerificationProvider = {
      async verifyFundingOrder(reference) {
        calls.push(reference);
        if (reference === second.merchantReference) throw new Error("temporary provider outage");
        return {
          reference, processorReference: "TRNPAY-RECONCILED", status: "PAID",
          amountMinor: attempt.amountMinor, currency: "NGN",
        };
      },
    };
    const repository = {
      async claimReconciliationCandidates(command: { limit: number; claimToken: string; nowMs: number; leaseDurationMs: number }) {
        assert.equal(command.limit, 10);
        assert.equal(command.nowMs, attempt.createdAtMs + 20);
        assert.equal(command.leaseDurationMs, 5 * 60_000);
        calls.push("claim");
        return [attempt, second];
      },
      async releaseReconciliationClaim(id: string) { calls.push("release:" + id); },
      async verifyFunding(command: VerifyRewardFundingCommand) {
        calls.push("persist:" + command.attemptId);
        return {
          ...(command.attemptId === attempt.id ? attempt : second),
          status: "VERIFIED" as const,
        };
      },
    } as unknown as RewardFundingRepository;
    const service = new RewardFundingVerificationService(repository, provider);
    const summary = await service.reconcilePending({ nowMs: attempt.createdAtMs + 20, limit: 10 });

    assert.deepEqual(calls, [
      "claim", attempt.merchantReference, "persist:" + attempt.id, "release:" + attempt.id,
      second.merchantReference, "release:" + second.id,
    ]);
    assert.deepEqual(summary, {
      scanned: 2, verified: 1, failed: 0, awaitingPayment: 0,
      reconciliationRequired: 0, deferred: 1,
    });
  });

  it("rejects invalid reconciliation batch limits before querying candidates", async () => {
    let queried = false;
    const repository = {
      async claimReconciliationCandidates() { queried = true; return []; },
      async releaseReconciliationClaim() {},
      async verifyFunding() { throw new Error("not used"); },
    } as unknown as RewardFundingRepository;
    const service = new RewardFundingVerificationService(repository, {
      async verifyFundingOrder() { throw new Error("not used"); },
    });
    await assert.rejects(
      () => service.reconcilePending({ nowMs: attempt.createdAtMs + 1, limit: 101 }),
      (error: unknown) => Boolean(error && typeof error === "object" && "code" in error
        && error.code === "INVALID_RECONCILIATION_LIMIT"),
    );
    assert.equal(queried, false);
  });

});
