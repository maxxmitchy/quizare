import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { describe, it } from "node:test";
import {
  applyRewardFundingLookup,
  createRewardPaymentAttempt,
  markRewardCheckoutCreated,
  markRewardCheckoutOutcomeUnknown,
} from "./reward-payment-attempts.js";
import {
  acknowledgeRewardRefund,
  applyRewardPayoutStatusLookup,
  confirmRewardRefundWithEvidence,
  createRewardRefundIntent,
  markRewardRefundOutcomeUnknown,
  markRewardPayoutOutcomeUnknown,
  markRewardPayoutSubmitted,
  prepareRewardPayout,
} from "./reward-finance.js";
import type { RewardClaim } from "./reward-challenges.js";
import { TransactPaySandboxClient } from "../integrations/transactpay-sandbox-client.js";

const { publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 4096,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});
const env = {
  TRANSACTPAY_MODE: "sandbox",
  TRANSACTPAY_ENABLED: "true",
  TRANSACTPAY_PUBLIC_KEY: "sandbox-public-key",
  TRANSACTPAY_SECRET_KEY: "sandbox-secret-key",
  TRANSACTPAY_ENCRYPTION_PUBLIC_KEY: publicKey,
};
const quizId = "reward_lifecycle_123";
const creatorId = "creator_lifecycle_123";
const winnerId = "winner_lifecycle_123";
const amountMinor = 725_000;
const merchantReference = "qrf_lifecycle_123456789";
const providerCollectionReference = "TRNPAY-COLLECTION-123456";
const providerPayoutReference = "PGW-PAYOUT-123456789";
const clientReference = `reward_payout_${quizId}`;
const claim = (overrides: Partial<RewardClaim> = {}): RewardClaim => ({
  quizId, amountMinor, currency: "NGN", status: "CONFIRMED",
  provisionalWinnerUserId: null, provisionalWinnerAttemptId: null,
  confirmedWinnerUserId: winnerId, confirmedWinnerAttemptId: "attempt_lifecycle_123",
  reservedAtMs: 1_000, confirmedAtMs: 2_000,
  ...overrides,
});

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function lifecycleClient(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  return new TransactPaySandboxClient(env, async (input, init) => handler(String(input), init));
}

describe("Reward Challenge financial lifecycle integration", () => {
  it("completes checkout, exact funding verification, beneficiary verification, payout and settlement in order", async () => {
    const calls: string[] = [];
    const client = lifecycleClient((url) => {
      calls.push(new URL(url).pathname);
      if (url.endsWith("/payment/order/create")) {
        return response({ status: "success", statusCode: "01", data: { paymentUrl: "https://checkout.transactpay.ai/reward-session" } });
      }
      if (url.endsWith("/payment/order/status")) {
        return response({ status: "success", statusCode: "00", data: { order: {
          reference: merchantReference, processorReference: providerCollectionReference,
          amount: 7250, currency: "NGN", status: "Successful",
        } } });
      }
      if (url.endsWith("/payout/name-enquiry")) {
        return response({ status: "success", statusCode: "00", data: {
          accountNumber: "0123456789", bankCode: "000033", accountName: "Ada Okafor",
        } });
      }
      if (url.endsWith("/payout/initiate")) {
        return response({ status: "success", statusCode: "00",
          data: [{ payoutReference: providerPayoutReference }], batchReference: "PGW-BATCH-123456789" });
      }
      if (url.includes("/payout/requery")) {
        return response({ status: true, code: "00", data: {
          clientReference, providerReference: providerPayoutReference,
          amount: 7250, currency: "NGN", status: "Successful",
        } });
      }
      throw new Error(`Unexpected provider request: ${url}`);
    });

    const created = createRewardPaymentAttempt({
      id: "attempt_lifecycle_123", quizId, creatorId, merchantReference,
      idempotencyKey: "lifecycle_checkout_123", amountMinor, currency: "NGN",
      challengeStatus: "AWAITING_FUNDING", fundingStatus: "PENDING", nowMs: 10_000,
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const checkout = await client.createCheckout({
      reference: merchantReference, amountMinor, currency: "NGN",
      description: "QUIZARE Reward Challenge", redirectUrl: "https://quizare.example/creator-studio",
      customer: { firstName: "Ada", lastName: "Okafor", email: "ada@example.com", mobile: "+2348012345678" },
    });
    const checkoutState = markRewardCheckoutCreated(created.value, { checkoutUrl: checkout.checkoutUrl, nowMs: 11_000 });
    assert.equal(checkoutState.ok, true);
    if (!checkoutState.ok) return;

    const fundingLookup = await client.verifyFundingOrder(merchantReference);
    const funded = applyRewardFundingLookup(checkoutState.value, {
      merchantReference: fundingLookup.reference, providerReference: fundingLookup.processorReference,
      status: fundingLookup.status, amountMinor: fundingLookup.amountMinor, currency: fundingLookup.currency,
    }, 12_000);
    assert.equal(funded.ok, true);
    if (!funded.ok) return;
    assert.equal(funded.value.status, "VERIFIED");

    const beneficiary = await client.verifyPayoutBeneficiary({ accountNumber: "0123456789", bankCode: "000033" });
    assert.equal(beneficiary.accountName, "Ada Okafor");
    const prepared = prepareRewardPayout({
      quizId, claimId: quizId, claim: claim(), fundingStatus: "VERIFIED",
      provider: "TRANSACTPAY", providerRecipientReference: `reward_beneficiary_${quizId}`,
      beneficiaryVerified: true, beneficiaryUserId: winnerId,
    });
    assert.equal(prepared.ok, true);
    if (!prepared.ok) return;
    assert.equal(prepared.value.amountMinor, amountMinor);
    assert.equal(prepared.value.winnerUserId, winnerId);
    assert.equal(prepared.value.id, clientReference);

    const submitted = await client.initiatePayout({
      clientReference, accountNumber: beneficiary.accountNumber, bankCode: beneficiary.bankCode,
      accountName: beneficiary.accountName, amountMinor, currency: "NGN",
      description: `QUIZARE Reward Challenge ${quizId}`,
    });
    assert.equal(submitted.status, "PROCESSING");
    assert.equal(submitted.payoutReference, providerPayoutReference);
    const processing = markRewardPayoutSubmitted(prepared.value, submitted.payoutReference ?? "");
    assert.equal(processing.ok, true);
    if (!processing.ok) return;
    assert.equal(processing.value.status, "PROCESSING");

    const settledLookup = await client.requeryPayout(clientReference);
    assert.equal(settledLookup.status, "PAID");
    assert.equal(settledLookup.clientReference, clientReference);
    assert.equal(settledLookup.providerReference, providerPayoutReference);
    assert.equal(settledLookup.amountMinor, amountMinor);
    assert.equal(settledLookup.currency, "NGN");
    const settled = applyRewardPayoutStatusLookup(processing.value, {
      clientReference: settledLookup.clientReference,
      providerReference: settledLookup.providerReference,
      amountMinor: settledLookup.amountMinor,
      currency: settledLookup.currency,
      status: settledLookup.status,
    }, 13_000);
    assert.equal(settled.ok, true);
    if (settled.ok) {
      assert.equal(settled.value.status, "PAID");
      assert.equal(settled.value.paidAtMs, 13_000);
    }
    assert.deepEqual(calls, [
      "/payment/order/create", "/payment/order/status", "/payout/name-enquiry",
      "/payout/initiate", "/payout/requery",
    ]);
  });

  it("keeps funding in reconciliation when provider amount, currency or merchant reference differs", () => {
    const attempt = createRewardPaymentAttempt({
      id: "attempt_lifecycle_123", quizId, creatorId, merchantReference,
      idempotencyKey: "lifecycle_checkout_123", amountMinor, currency: "NGN",
      challengeStatus: "AWAITING_FUNDING", fundingStatus: "PENDING", nowMs: 10_000,
    });
    assert.equal(attempt.ok, true);
    if (!attempt.ok) return;
    const awaiting = markRewardCheckoutCreated(attempt.value, {
      checkoutUrl: "https://checkout.transactpay.ai/session", nowMs: 11_000,
    });
    assert.equal(awaiting.ok, true);
    if (!awaiting.ok) return;
    for (const mismatch of [
      { merchantReference, amountMinor: amountMinor + 1, currency: "NGN" },
      { merchantReference, amountMinor, currency: "USD" },
      { merchantReference: "another_reference_123456", amountMinor, currency: "NGN" },
    ]) {
      const result = applyRewardFundingLookup(awaiting.value, {
        ...mismatch, providerReference: providerCollectionReference, status: "PAID",
      }, 12_000);
      assert.equal(result.ok, true);
      if (result.ok) assert.equal(result.value.status, "RECONCILIATION_REQUIRED");
    }
  });

  it("does not permit payout preparation before winner confirmation, funding or beneficiary verification", () => {
    const base = {
      quizId, claimId: quizId, claim: claim(), fundingStatus: "VERIFIED",
      provider: "TRANSACTPAY" as const, providerRecipientReference: `reward_beneficiary_${quizId}`,
      beneficiaryVerified: true, beneficiaryUserId: winnerId,
    };
    assert.equal(prepareRewardPayout({ ...base, claim: claim({ status: "AWAITING_REVIEW" }) }).ok, false);
    assert.equal(prepareRewardPayout({ ...base, fundingStatus: "PENDING" }).ok, false);
    assert.equal(prepareRewardPayout({ ...base, beneficiaryVerified: false }).ok, false);
  });

  it("never treats payout initiation acknowledgement as payment and preserves unknown outcomes", async () => {
    const client = lifecycleClient((url) => {
      if (url.endsWith("/payout/initiate")) {
        return response({ status: "success", statusCode: "00", data: [{ payoutReference: providerPayoutReference }] });
      }
      throw new Error("Unexpected provider request");
    });
    const prepared = prepareRewardPayout({
      quizId, claimId: quizId, claim: claim(), fundingStatus: "VERIFIED",
      provider: "TRANSACTPAY", providerRecipientReference: `reward_beneficiary_${quizId}`,
      beneficiaryVerified: true, beneficiaryUserId: winnerId,
    });
    assert.equal(prepared.ok, true);
    if (!prepared.ok) return;
    const accepted = await client.initiatePayout({
      clientReference, accountNumber: "0123456789", bankCode: "000033",
      accountName: "Ada Okafor", amountMinor, currency: "NGN", description: "Reward",
    });
    assert.equal(accepted.status, "PROCESSING");
    const uncertain = markRewardPayoutOutcomeUnknown(prepared.value);
    assert.equal(uncertain.status, "RECONCILIATION_REQUIRED");
    assert.equal(markRewardPayoutOutcomeUnknown(uncertain).status, "RECONCILIATION_REQUIRED");
  });

  it("requires exact provider settlement identity and amount before a payout can be treated as paid", async () => {
    const client = lifecycleClient((url) => {
      if (url.includes("/payout/requery")) return response({ status: true, code: "00", data: {
        clientReference, providerReference: providerPayoutReference,
        amount: 7251, currency: "NGN", status: "Successful",
      } });
      throw new Error("Unexpected provider request");
    });
    const prepared = prepareRewardPayout({
      quizId, claimId: quizId, claim: claim(), fundingStatus: "VERIFIED",
      provider: "TRANSACTPAY", providerRecipientReference: `reward_beneficiary_${quizId}`,
      beneficiaryVerified: true, beneficiaryUserId: winnerId,
    });
    assert.equal(prepared.ok, true);
    if (!prepared.ok) return;
    const processing = markRewardPayoutSubmitted(prepared.value, providerPayoutReference);
    assert.equal(processing.ok, true);
    if (!processing.ok) return;

    const result = await client.requeryPayout(clientReference);
    assert.equal(result.status, "PAID");
    assert.equal(result.amountMinor, amountMinor + 100);
    const reconciled = applyRewardPayoutStatusLookup(processing.value, {
      clientReference: result.clientReference,
      providerReference: result.providerReference,
      amountMinor: result.amountMinor,
      currency: result.currency,
      status: result.status,
    }, 13_000);
    assert.equal(reconciled.ok, true);
    if (reconciled.ok) assert.equal(reconciled.value.status, "RECONCILIATION_REQUIRED");
  });

  it("uses a deterministic one-payout-per-challenge identity and cannot prepare a second distinct obligation", () => {
    const first = prepareRewardPayout({
      quizId, claimId: quizId, claim: claim(), fundingStatus: "VERIFIED",
      provider: "TRANSACTPAY", providerRecipientReference: `reward_beneficiary_${quizId}`,
      beneficiaryVerified: true, beneficiaryUserId: winnerId,
    });
    const second = prepareRewardPayout({
      quizId, claimId: quizId, claim: claim(), fundingStatus: "VERIFIED",
      provider: "TRANSACTPAY", providerRecipientReference: `reward_beneficiary_${quizId}`,
      beneficiaryVerified: true, beneficiaryUserId: winnerId,
    });
    assert.equal(first.ok && second.ok, true);
    if (first.ok && second.ok) {
      assert.equal(first.value.id, second.value.id);
      assert.equal(first.value.idempotencyKey, second.value.idempotencyKey);
    }
  });

  it("runs the no-winner refund request but requires independent evidence before settlement", async () => {
    const client = lifecycleClient((url) => {
      if (url.endsWith("/payment/order/refund")) return response({
        status: true, data: { refundReference: "refund_provider_123456", status: "pending" },
      });
      throw new Error("Unexpected provider request");
    });
    const eligibility = {
      challengeStatus: "EXPIRED", fundingStatus: "VERIFIED", claimStatus: "OPEN",
      acceptedSubmissionCount: 0, scoredSubmissionCount: 0, nowMs: 20_000, endsAtMs: 10_000,
    };
    const created = createRewardRefundIntent({
      quizId, creatorId, provider: "TRANSACTPAY",
      originalProviderReference: providerCollectionReference,
      amountMinor, currency: "NGN", requestedBy: "admin_refund_requester",
      nowMs: 20_000, eligibility,
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const providerResult = await client.requestRefund({
      originalProviderReference: providerCollectionReference, amountMinor, currency: "NGN",
      reason: "Reward Challenge expired without an eligible winner",
    });
    assert.equal(providerResult.status, "REFUND_PENDING");
    const acknowledged = acknowledgeRewardRefund(created.value, {
      originalProviderReference: providerResult.originalProviderReference,
      refundReference: providerResult.refundReference, nowMs: 21_000,
    });
    assert.equal(acknowledged.ok, true);
    if (!acknowledged.ok) return;
    assert.equal(acknowledged.value.status, "REFUND_PENDING");
    const uncertain = markRewardRefundOutcomeUnknown(acknowledged.value);
    assert.equal(uncertain.status, "RECONCILIATION_REQUIRED");
    assert.equal(confirmRewardRefundWithEvidence(uncertain, {
      administratorId: "admin_refund_requester",
      evidenceReference: "provider_dashboard_evidence_123",
      note: "Provider refund settlement verified independently.",
      nowMs: 22_000,
    }).ok, false);
    const confirmed = confirmRewardRefundWithEvidence(uncertain, {
      administratorId: "admin_refund_reviewer",
      evidenceReference: "provider_dashboard_evidence_123",
      note: "Provider refund settlement verified independently.",
      nowMs: 22_000,
    });
    assert.equal(confirmed.ok, true);
    if (confirmed.ok) {
      assert.equal(confirmed.value.status, "REFUNDED");
      assert.equal(confirmed.value.confirmedBy, "admin_refund_reviewer");
      assert.equal(confirmed.value.refundReference, "refund_provider_123456");
    }
  });

  it("retains ambiguous checkout attempts for provider reconciliation instead of creating a replacement identity", () => {
    const attempt = createRewardPaymentAttempt({
      id: "attempt_lifecycle_123", quizId, creatorId, merchantReference,
      idempotencyKey: "lifecycle_checkout_123", amountMinor, currency: "NGN",
      challengeStatus: "AWAITING_FUNDING", fundingStatus: "PENDING", nowMs: 10_000,
    });
    assert.equal(attempt.ok, true);
    if (attempt.ok) {
      const unknown = markRewardCheckoutOutcomeUnknown(attempt.value, 11_000);
      assert.equal(unknown.status, "RECONCILIATION_REQUIRED");
      assert.equal(unknown.merchantReference, merchantReference);
      assert.equal(unknown.id, attempt.value.id);
    }
  });
});
