import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyRewardFundingLookup,
  canResolveRewardFundingStatus,
  createRewardPaymentAttempt,
  markRewardCheckoutCreated,
  markRewardCheckoutOutcomeUnknown,
} from "./reward-payment-attempts.js";

const create = () => {
  const result = createRewardPaymentAttempt({
    id: "attempt_123", quizId: "quiz_123", creatorId: "creator_123",
    merchantReference: "qrf_quiz_123_abcdef", idempotencyKey: "idem_key_123456",
    amountMinor: 250_000, currency: "NGN", challengeStatus: "AWAITING_FUNDING",
    fundingStatus: "PENDING", nowMs: 1_000,
  });
  if (result.ok === false) throw new Error(result.message);
  return result.value;
};

const checkout = () => {
  const result = markRewardCheckoutCreated(create(), {
    checkoutUrl: "https://checkout.transactpay.ai/session/abc", nowMs: 1_100,
  });
  if (result.ok === false) throw new Error(result.message);
  return result.value;
};

const lookup = (overrides: Record<string, unknown> = {}) => ({
  merchantReference: "qrf_quiz_123_abcdef", providerReference: "tp_ref_12345678",
  status: "PAID" as const, amountMinor: 250_000, currency: "NGN", ...overrides,
});

describe("Reward payment attempt lifecycle", () => {
  it("keeps both pending and ambiguous funding states eligible for a fresh provider lookup", () => {
    assert.equal(canResolveRewardFundingStatus("PENDING"), true);
    assert.equal(canResolveRewardFundingStatus("RECONCILIATION_REQUIRED"), true);
    assert.equal(canResolveRewardFundingStatus("VERIFIED"), false);
    assert.equal(canResolveRewardFundingStatus("FAILED"), false);
  });

  it("creates an immutable per-attempt reference only for a reviewed unfunded challenge", () => {
    const attempt = create();
    assert.equal(attempt.status, "CREATED");
    assert.equal(attempt.provider, "TRANSACTPAY");
    assert.equal(attempt.amountMinor, 250_000);
    assert.equal(createRewardPaymentAttempt({
      id: "attempt_123", quizId: "quiz_123", creatorId: "creator_123",
      merchantReference: "qrf_quiz_123_abcdef", idempotencyKey: "idem_key_123456",
      amountMinor: 250_000, currency: "NGN", challengeStatus: "LIVE",
      fundingStatus: "PENDING", nowMs: 1_000,
    }).ok, false);
  });

  it("accepts only HTTPS checkout URLs and only once", () => {
    assert.equal(markRewardCheckoutCreated(create(), { checkoutUrl: "http://evil.example", nowMs: 1_100 }).ok, false);
    const attempt = checkout();
    assert.equal(attempt.status, "AWAITING_PAYMENT");
    assert.equal(markRewardCheckoutCreated(attempt, { checkoutUrl: "https://checkout.example", nowMs: 1_200 }).ok, false);
  });

  it("verifies funding only when merchant reference, provider reference, exact amount and currency match", () => {
    const attempt = checkout();
    const verified = applyRewardFundingLookup(attempt, lookup(), 1_500);
    assert.equal(verified.ok, true);
    if (verified.ok) {
      assert.equal(verified.value.status, "VERIFIED");
      assert.equal(verified.value.verifiedAtMs, 1_500);
    }
    for (const mismatch of [
      lookup({ merchantReference: "another_reference_123" }),
      lookup({ providerReference: null }),
      lookup({ amountMinor: 249_999 }),
      lookup({ currency: "USD" }),
    ]) {
      const result = applyRewardFundingLookup(attempt, mismatch, 1_500);
      assert.equal(result.ok, true);
      if (result.ok) assert.equal(result.value.status, "RECONCILIATION_REQUIRED");
    }
  });

  it("keeps pending provider states pending and routes unknown outcomes to reconciliation", () => {
    const attempt = checkout();
    const pending = applyRewardFundingLookup(attempt, lookup({ status: "INITIATED" }), 1_500);
    assert.equal(pending.ok, true);
    if (pending.ok) assert.equal(pending.value.status, "AWAITING_PAYMENT");
    const unknown = applyRewardFundingLookup(attempt, lookup({ status: "UNKNOWN" }), 1_500);
    assert.equal(unknown.ok, true);
    if (unknown.ok) assert.equal(unknown.value.status, "RECONCILIATION_REQUIRED");
    assert.equal(markRewardCheckoutOutcomeUnknown(attempt, 1_500).status, "RECONCILIATION_REQUIRED");
  });

  it("allows a definitive provider lookup to resolve a previously ambiguous attempt", () => {
    const uncertain = markRewardCheckoutOutcomeUnknown(checkout(), 1_300);
    const stillPending = applyRewardFundingLookup(uncertain, lookup({ status: "INITIATED" }), 1_400);
    assert.equal(stillPending.ok, true);
    if (stillPending.ok) assert.equal(stillPending.value.status, "RECONCILIATION_REQUIRED");
    const resolved = applyRewardFundingLookup(uncertain, lookup(), 1_500);
    assert.equal(resolved.ok, true);
    if (resolved.ok) assert.equal(resolved.value.status, "VERIFIED");
    const failed = applyRewardFundingLookup(uncertain, lookup({ status: "FAILED" }), 1_600);
    assert.equal(failed.ok, true);
    if (failed.ok) assert.equal(failed.value.status, "FAILED");
    if (failed.ok) {
      const staleSuccess = applyRewardFundingLookup(failed.value, lookup({ status: "PAID" }), 1_700);
      assert.equal(staleSuccess.ok, true);
      if (staleSuccess.ok) {
        assert.equal(staleSuccess.value.status, "FAILED");
        assert.equal(staleSuccess.duplicate, true);
      }
    }
  });

  it("treats repeated verification of an already verified attempt as idempotent", () => {
    const attempt = checkout();
    const first = applyRewardFundingLookup(attempt, lookup(), 1_500);
    assert.equal(first.ok, true);
    if (!first.ok) return;
    const second = applyRewardFundingLookup(first.value, lookup(), 1_600);
    assert.equal(second.ok, true);
    if (second.ok) {
      assert.equal(second.duplicate, true);
      assert.equal(second.value.verifiedAtMs, 1_500);
    }
  });

  it("does not turn an unknown checkout-creation outcome into a fresh retry", () => {
    const uncertain = markRewardCheckoutOutcomeUnknown(create(), 1_500);
    assert.equal(uncertain.status, "RECONCILIATION_REQUIRED");
    assert.equal(markRewardCheckoutCreated(uncertain, {
      checkoutUrl: "https://checkout.example", nowMs: 1_600,
    }).ok, false);
  });
});
