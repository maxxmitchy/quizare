import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  acknowledgeRewardRefund,
  applyRewardFundingProviderEvent,
  applyRewardPayoutProviderEvent,
  applyRewardPayoutStatusLookup,
  applyRewardPayoutReversal,
  canReleaseRewardRefund,
  confirmRewardRefundWithEvidence,
  createRewardRefundIntent,
  markRewardRefundOutcomeUnknown,
  createRewardFundingLedgerRecord,
  markRewardPayoutOutcomeUnknown,
  markRewardPayoutSubmitted,
  prepareRewardPayout,
  prepareRewardRefund,
  type RewardFundingLedgerRecord,
  type RewardPayoutLedgerRecord,
  type VerifiedRewardProviderEvent,
} from "./reward-finance.js";
import type { RewardClaim } from "./reward-challenges.js";

const funding = (): RewardFundingLedgerRecord => ({
  id: "reward_funding_quiz_123", quizId: "quiz_123", creatorId: "creator_123",
  provider: "PAYSTACK", providerReference: "fund_ref_12345678",
  idempotencyKey: "reward-fund-quiz_123", amountMinor: 5_000_000, currency: "NGN",
  status: "PENDING", verifiedAtMs: null, processedEventIds: [],
});
const claim = (overrides: Partial<RewardClaim> = {}): RewardClaim => ({
  quizId: "quiz_123", amountMinor: 5_000_000, currency: "NGN", status: "CONFIRMED",
  provisionalWinnerUserId: null, provisionalWinnerAttemptId: null,
  confirmedWinnerUserId: "winner_123", confirmedWinnerAttemptId: "attempt_123",
  reservedAtMs: 100, confirmedAtMs: 200, ...overrides,
});
const payout = (): RewardPayoutLedgerRecord => ({
  id: "reward_payout_quiz_123", quizId: "quiz_123", claimId: "quiz_123",
  winnerUserId: "winner_123", provider: "PAYSTACK", providerRecipientReference: "recipient_12345678",
  providerReference: "transfer_ref_12345678", idempotencyKey: "reward-payout-quiz_123-quiz_123",
  amountMinor: 5_000_000, currency: "NGN", status: "PROCESSING",
  paidAtMs: null, processedEventIds: [],
});
const event = (overrides: Partial<VerifiedRewardProviderEvent> = {}): VerifiedRewardProviderEvent => ({
  signatureVerified: true, eventId: "evt_12345678", provider: "PAYSTACK",
  providerReference: "fund_ref_12345678", type: "FUNDING_SUCCEEDED",
  amountMinor: 5_000_000, currency: "NGN", occurredAtMs: 10_000, ...overrides,
});

describe("Reward financial controls", () => {
  it("creates a deterministic funding record only for a reviewed challenge awaiting funding", () => {
    const result = createRewardFundingLedgerRecord({
      quizId: "quiz_123", creatorId: "creator_123", provider: "TRANSACTPAY",
      providerReference: "fund_ref_12345678", amountMinor: 5_000_000,
      currency: "NGN", challengeStatus: "AWAITING_FUNDING", fundingStatus: "PENDING",
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.idempotencyKey, "reward-fund-quiz_123");
      assert.equal(result.value.provider, "TRANSACTPAY");
      assert.equal(result.value.status, "PENDING");
    }
    assert.equal(createRewardFundingLedgerRecord({
      quizId: "quiz_123", creatorId: "creator_123", provider: "PAYSTACK",
      providerReference: "fund_ref_12345678", amountMinor: 5_000_000,
      currency: "NGN", challengeStatus: "LIVE", fundingStatus: "PENDING",
    }).ok, false);
  });

  it("requires a verified provider signature and exact reference, amount and currency to verify funding", () => {
    assert.equal(applyRewardFundingProviderEvent(funding(), event({ signatureVerified: false })).ok, false);
    const mismatch = applyRewardFundingProviderEvent(funding(), event({ amountMinor: 4_999_999 }));
    assert.equal(mismatch.ok, true);
    if (mismatch.ok) assert.equal(mismatch.value.status, "RECONCILIATION_REQUIRED");
    const wrongCurrency = applyRewardFundingProviderEvent(funding(), event({ currency: "USD" }));
    assert.equal(wrongCurrency.ok, true);
    if (wrongCurrency.ok) assert.equal(wrongCurrency.value.status, "RECONCILIATION_REQUIRED");
    const verified = applyRewardFundingProviderEvent(funding(), event());
    assert.equal(verified.ok, true);
    if (verified.ok) {
      assert.equal(verified.value.status, "VERIFIED");
      assert.equal(verified.value.verifiedAtMs, 10_000);
    }
  });

  it("deduplicates provider events and does not downgrade verified funding", () => {
    const first = applyRewardFundingProviderEvent(funding(), event());
    assert.equal(first.ok, true);
    if (!first.ok) return;
    const duplicate = applyRewardFundingProviderEvent(first.value, event());
    assert.equal(duplicate.ok, true);
    if (duplicate.ok) {
      assert.equal(duplicate.duplicate, true);
      assert.equal(duplicate.value.status, "VERIFIED");
    }
    const laterFailure = applyRewardFundingProviderEvent(first.value, event({ eventId: "evt_failure_123", type: "FUNDING_FAILED" }));
    assert.equal(laterFailure.ok, true);
    if (laterFailure.ok) assert.equal(laterFailure.value.status, "VERIFIED");
  });

  it("prepares and verifies refunds only after expiry, no winner and complete scoring", () => {
    const verified = applyRewardFundingProviderEvent(funding(), event());
    assert.equal(verified.ok, true);
    if (!verified.ok) return;
    const input = {
      record: verified.value, challengeStatus: "EXPIRED", claimStatus: "OPEN",
      acceptedSubmissionCount: 3, scoredSubmissionCount: 3, nowMs: 6_000, endsAtMs: 5_000,
    };
    const pending = prepareRewardRefund(input);
    assert.equal(pending.ok, true);
    if (!pending.ok) return;
    assert.equal(pending.value.status, "REFUND_PENDING");
    assert.equal(prepareRewardRefund({ ...input, scoredSubmissionCount: 2 }).ok, false);
    assert.equal(prepareRewardRefund({ ...input, claimStatus: "RESERVED" }).ok, false);
    assert.equal(prepareRewardRefund({ ...input, acceptedSubmissionCount: -1, scoredSubmissionCount: -1 }).ok, false);
    assert.equal(prepareRewardRefund({ ...input, endsAtMs: -1 }).ok, false);
    assert.equal(prepareRewardRefund({ ...input, nowMs: 0 }).ok, false);
    const refunded = applyRewardFundingProviderEvent(pending.value, event({
      eventId: "refund_evt_123", type: "REFUND_SUCCEEDED",
    }));
    assert.equal(refunded.ok, true);
    if (refunded.ok) assert.equal(refunded.value.status, "REFUNDED");
    const failedRefund = applyRewardFundingProviderEvent(pending.value, event({
      eventId: "refund_fail_123", type: "REFUND_FAILED",
    }));
    assert.equal(failedRefund.ok, true);
    if (failedRefund.ok) assert.equal(failedRefund.value.status, "RECONCILIATION_REQUIRED");
  });

  it("creates one full-value refund intent only after expiry and complete scoring", () => {
    const eligibility = {
      challengeStatus: "EXPIRED", fundingStatus: "VERIFIED", claimStatus: "OPEN",
      acceptedSubmissionCount: 3, scoredSubmissionCount: 3, nowMs: 6_000, endsAtMs: 5_000,
    };
    const created = createRewardRefundIntent({
      quizId: "quiz_123", creatorId: "creator_123", provider: "TRANSACTPAY",
      originalProviderReference: "provider_funding_123456",
      amountMinor: 5_000_000, currency: "NGN", requestedBy: "admin_first_123",
      nowMs: 6_000, eligibility,
    });
    assert.equal(created.ok, true);
    if (created.ok) {
      assert.equal(created.value.id, "reward_refund_quiz_123");
      assert.equal(created.value.amountMinor, 5_000_000);
      assert.equal(created.value.status, "PENDING");
    }
    assert.equal(createRewardRefundIntent({
      quizId: "quiz_123", creatorId: "creator_123", provider: "TRANSACTPAY",
      originalProviderReference: "provider_funding_123456",
      amountMinor: 5_000_000, currency: "NGN", requestedBy: "admin_first_123",
      nowMs: 6_000, eligibility: { ...eligibility, scoredSubmissionCount: 2 },
    }).ok, false);
  });

  it("records provider refund acknowledgement as pending and never as refunded", () => {
    const created = createRewardRefundIntent({
      quizId: "quiz_123", creatorId: "creator_123", provider: "TRANSACTPAY",
      originalProviderReference: "provider_funding_123456",
      amountMinor: 5_000_000, currency: "NGN", requestedBy: "admin_first_123",
      nowMs: 6_000, eligibility: {
        challengeStatus: "EXPIRED", fundingStatus: "VERIFIED", claimStatus: "OPEN",
        acceptedSubmissionCount: 0, scoredSubmissionCount: 0, nowMs: 6_000, endsAtMs: 5_000,
      },
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const acknowledged = acknowledgeRewardRefund(created.value, {
      originalProviderReference: "provider_funding_123456",
      refundReference: "refund_provider_123456", nowMs: 7_000,
    });
    assert.equal(acknowledged.ok, true);
    if (acknowledged.ok) {
      assert.equal(acknowledged.value.status, "REFUND_PENDING");
      assert.equal(acknowledged.value.refundReference, "refund_provider_123456");
    }
    assert.equal(acknowledgeRewardRefund(created.value, {
      originalProviderReference: "different_reference_123",
      refundReference: null, nowMs: 7_000,
    }).ok, false);
  });

  it("requires a second administrator and provider evidence to confirm a refund", () => {
    const created = createRewardRefundIntent({
      quizId: "quiz_123", creatorId: "creator_123", provider: "TRANSACTPAY",
      originalProviderReference: "provider_funding_123456",
      amountMinor: 5_000_000, currency: "NGN", requestedBy: "admin_first_123",
      nowMs: 6_000, eligibility: {
        challengeStatus: "EXPIRED", fundingStatus: "VERIFIED", claimStatus: "OPEN",
        acceptedSubmissionCount: 0, scoredSubmissionCount: 0, nowMs: 6_000, endsAtMs: 5_000,
      },
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const pending = acknowledgeRewardRefund(created.value, {
      originalProviderReference: "provider_funding_123456",
      refundReference: "refund_provider_123456", nowMs: 7_000,
    });
    assert.equal(pending.ok, true);
    if (!pending.ok) return;
    assert.equal(confirmRewardRefundWithEvidence(pending.value, {
      administratorId: "admin_first_123", evidenceReference: "TP/REFUND.123456",
      note: "Provider dashboard confirms the refund settled.", nowMs: 8_000,
    }).ok, false);
    const confirmed = confirmRewardRefundWithEvidence(pending.value, {
      administratorId: "admin_second_123", evidenceReference: "refund_evidence_123",
      note: "Provider dashboard confirms the refund settled.", nowMs: 8_000,
    });
    assert.equal(confirmed.ok, true);
    if (confirmed.ok) {
      assert.equal(confirmed.value.status, "REFUNDED");
      assert.equal(confirmed.value.confirmedBy, "admin_second_123");
      assert.equal(confirmed.value.reconciliationEvidenceReference, "refund_evidence_123");
      assert.equal(confirmed.value.requestedBy, "admin_first_123");
    }
  });

  it("allows an interrupted pre-provider refund intent to be reconciled from independent evidence", () => {
    const created = createRewardRefundIntent({
      quizId: "quiz_123", creatorId: "creator_123", provider: "TRANSACTPAY",
      originalProviderReference: "provider_funding_123456",
      amountMinor: 5_000_000, currency: "NGN", requestedBy: "admin_first_123",
      nowMs: 6_000, eligibility: {
        challengeStatus: "EXPIRED", fundingStatus: "VERIFIED", claimStatus: "OPEN",
        acceptedSubmissionCount: 0, scoredSubmissionCount: 0, nowMs: 6_000, endsAtMs: 5_000,
      },
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const confirmed = confirmRewardRefundWithEvidence(created.value, {
      administratorId: "admin_second_123",
      evidenceReference: "TP/REFUND.123456",
      note: "Provider dashboard confirms refund already settled.",
      nowMs: 7_000,
    });
    assert.equal(confirmed.ok, true);
    if (confirmed.ok) assert.equal(confirmed.value.status, "REFUNDED");
  });

  it("locks an uncertain refund against automatic resubmission", () => {
    const created = createRewardRefundIntent({
      quizId: "quiz_123", creatorId: "creator_123", provider: "TRANSACTPAY",
      originalProviderReference: "provider_funding_123456",
      amountMinor: 5_000_000, currency: "NGN", requestedBy: "admin_first_123",
      nowMs: 6_000, eligibility: {
        challengeStatus: "EXPIRED", fundingStatus: "VERIFIED", claimStatus: "OPEN",
        acceptedSubmissionCount: 0, scoredSubmissionCount: 0, nowMs: 6_000, endsAtMs: 5_000,
      },
    });
    assert.equal(created.ok, true);
    if (created.ok) {
      const uncertain = markRewardRefundOutcomeUnknown(created.value);
      assert.equal(uncertain.status, "RECONCILIATION_REQUIRED");
      assert.equal(markRewardRefundOutcomeUnknown(uncertain).status, "RECONCILIATION_REQUIRED");
      assert.equal(acknowledgeRewardRefund(uncertain, {
        originalProviderReference: "provider_funding_123456",
        refundReference: null, nowMs: 7_000,
      }).ok, false);
    }
  });

  it("prepares one deterministic payout only after winner, funding and beneficiary verification", () => {
    const input = {
      quizId: "quiz_123", claimId: "quiz_123", claim: claim(), fundingStatus: "VERIFIED",
      provider: "PAYSTACK" as const, providerRecipientReference: "recipient_12345678", beneficiaryVerified: true, beneficiaryUserId: "winner_123",
    };
    const result = prepareRewardPayout(input);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.status, "PENDING");
      assert.equal(result.value.idempotencyKey, "reward-payout-quiz_123-quiz_123");
      assert.equal(result.value.amountMinor, 5_000_000);
    }
    assert.equal(prepareRewardPayout({ ...input, fundingStatus: "PENDING" }).ok, false);
    assert.equal(prepareRewardPayout({ ...input, beneficiaryVerified: false }).ok, false);
    assert.equal(prepareRewardPayout({ ...input, beneficiaryUserId: "different_user" }).ok, false);
    assert.equal(prepareRewardPayout({ ...input, beneficiaryUserId: "" }).ok, false);
    assert.equal(prepareRewardPayout({ ...input, claim: claim({ status: "RESERVED" }) }).ok, false);
  });

  it("requires a provider transfer reference before payout status can enter processing", () => {
    const result = markRewardPayoutSubmitted({ ...payout(), status: "PENDING", providerReference: null }, "transfer_ref_12345678");
    assert.equal(result.ok, true);
    if (result.ok) assert.equal(result.value.status, "PROCESSING");
    assert.equal(markRewardPayoutSubmitted(payout(), "transfer_ref_12345678").ok, false);
  });

  it("settles payouts only after exact provider status reconciliation", () => {
    const settled = applyRewardPayoutStatusLookup(payout(), {
      clientReference: payout().id, providerReference: payout().providerReference,
      amountMinor: payout().amountMinor, currency: payout().currency, status: "PAID",
    }, 20_000);
    assert.equal(settled.ok, true);
    if (settled.ok) {
      assert.equal(settled.value.status, "PAID");
      assert.equal(settled.value.paidAtMs, 20_000);
    }

    const mismatchedAmount = applyRewardPayoutStatusLookup(payout(), {
      clientReference: payout().id, providerReference: payout().providerReference,
      amountMinor: payout().amountMinor + 1, currency: payout().currency, status: "PAID",
    }, 20_000);
    assert.equal(mismatchedAmount.ok, true);
    if (mismatchedAmount.ok) {
      assert.equal(mismatchedAmount.value.status, "RECONCILIATION_REQUIRED");
      assert.equal(mismatchedAmount.value.providerReference, payout().providerReference);
    }

    const mismatchedReference = applyRewardPayoutStatusLookup(payout(), {
      clientReference: "different_payout_reference", providerReference: "different_provider_ref",
      amountMinor: payout().amountMinor, currency: payout().currency, status: "PAID",
    }, 20_000);
    assert.equal(mismatchedReference.ok, true);
    if (mismatchedReference.ok) assert.equal(mismatchedReference.value.status, "RECONCILIATION_REQUIRED");

    const pending = applyRewardPayoutStatusLookup(payout(), {
      clientReference: payout().id, providerReference: payout().providerReference,
      amountMinor: payout().amountMinor, currency: payout().currency, status: "PROCESSING",
    }, 20_000);
    assert.equal(pending.ok, true);
    if (pending.ok) assert.equal(pending.value.status, "PROCESSING");

    for (const terminalStatus of ["PAID", "FAILED", "REVERSED"] as const) {
      const terminal = { ...payout(), status: terminalStatus };
      const staleLookup = applyRewardPayoutStatusLookup(terminal, {
        clientReference: terminal.id, providerReference: terminal.providerReference,
        amountMinor: terminal.amountMinor, currency: terminal.currency, status: "PROCESSING",
      }, 21_000);
      assert.equal(staleLookup.ok, false, `${terminalStatus} must not be overwritten by a later lookup`);
      if (!staleLookup.ok) assert.equal(staleLookup.code, "PAYOUT_NOT_RECONCILABLE");
    }
  });

  it("accepts payout success only from a signed exact-match provider event", () => {
    const base = payout();
    const invalid = applyRewardPayoutProviderEvent(base, event({
      type: "PAYOUT_SUCCEEDED", providerReference: base.providerReference!, signatureVerified: false,
    }));
    assert.equal(invalid.ok, false);
    const mismatch = applyRewardPayoutProviderEvent(base, event({
      type: "PAYOUT_SUCCEEDED", providerReference: base.providerReference!, amountMinor: 1,
    }));
    assert.equal(mismatch.ok, true);
    if (mismatch.ok) assert.equal(mismatch.value.status, "RECONCILIATION_REQUIRED");
    const paid = applyRewardPayoutProviderEvent(base, event({
      type: "PAYOUT_SUCCEEDED", providerReference: base.providerReference!, eventId: "payout_evt_123",
    }));
    assert.equal(paid.ok, true);
    if (paid.ok) {
      assert.equal(paid.value.status, "PAID");
      assert.equal(paid.value.paidAtMs, 10_000);
    }
  });

  it("records a signed provider reversal after payout settlement", () => {
    const paid = { ...payout(), status: "PAID" as const, paidAtMs: 10_000, processedEventIds: ["paid_evt_123"] };
    const reversed = applyRewardPayoutReversal(paid, event({
      eventId: "reversed_evt_123", type: "PAYOUT_REVERSED",
      providerReference: paid.providerReference!, amountMinor: paid.amountMinor,
    }));
    assert.equal(reversed.ok, true);
    if (reversed.ok) assert.equal(reversed.value.status, "REVERSED");
    const invalid = applyRewardPayoutReversal(paid, event({
      eventId: "reversed_evt_456", type: "PAYOUT_REVERSED",
      providerReference: paid.providerReference!, amountMinor: 1,
    }));
    assert.equal(invalid.ok, true);
    if (invalid.ok) assert.equal(invalid.value.status, "RECONCILIATION_REQUIRED");
  });

  it("deduplicates payout events and sends ambiguous provider outcomes to reconciliation", () => {
    const base = payout();
    const first = applyRewardPayoutProviderEvent(base, event({
      type: "PAYOUT_SUCCEEDED", providerReference: base.providerReference!, eventId: "payout_evt_123",
    }));
    assert.equal(first.ok, true);
    if (first.ok) {
      const duplicate = applyRewardPayoutProviderEvent(first.value, event({
        type: "PAYOUT_SUCCEEDED", providerReference: base.providerReference!, eventId: "payout_evt_123",
      }));
      assert.equal(duplicate.ok, true);
      if (duplicate.ok) assert.equal(duplicate.duplicate, true);
      assert.equal(markRewardPayoutOutcomeUnknown(first.value).status, "PAID");
    }
    assert.equal(markRewardPayoutOutcomeUnknown(base).status, "RECONCILIATION_REQUIRED");
  });

  it("releases an unclaimed reward only after expiry and all accepted submissions have been scored", () => {
    const base = {
      challengeStatus: "EXPIRED", fundingStatus: "VERIFIED", claimStatus: "OPEN",
      acceptedSubmissionCount: 4, scoredSubmissionCount: 4, nowMs: 6_000, endsAtMs: 5_000,
    };
    assert.equal(canReleaseRewardRefund(base), true);
    assert.equal(canReleaseRewardRefund({ ...base, scoredSubmissionCount: 3 }), false);
    assert.equal(canReleaseRewardRefund({ ...base, claimStatus: "RESERVED" }), false);
    assert.equal(canReleaseRewardRefund({ ...base, nowMs: 5_000 }), false);
    assert.equal(canReleaseRewardRefund({ ...base, fundingStatus: "PENDING" }), false);
  });
});
