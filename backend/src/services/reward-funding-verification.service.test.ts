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
});
