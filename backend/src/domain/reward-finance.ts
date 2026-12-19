import type { RewardClaim } from "./reward-challenges.js";

export type RewardMoneyProvider = "TRANSACTPAY" | "PAYSTACK" | "FLUTTERWAVE" | "SANDBOX";
export type RewardFundingLedgerStatus =
  | "PENDING"
  | "VERIFIED"
  | "FAILED"
  | "REFUND_PENDING"
  | "REFUNDED"
  | "RECONCILIATION_REQUIRED";
export type RewardPayoutLedgerStatus =
  | "PENDING"
  | "PROCESSING"
  | "PAID"
  | "FAILED"
  | "REVERSED"
  | "RECONCILIATION_REQUIRED";

export interface RewardFundingLedgerRecord {
  id: string;
  quizId: string;
  creatorId: string;
  provider: RewardMoneyProvider;
  providerReference: string;
  idempotencyKey: string;
  amountMinor: number;
  currency: string;
  status: RewardFundingLedgerStatus;
  verifiedAtMs: number | null;
  processedEventIds: string[];
}

export type RewardRefundLedgerStatus = "PENDING" | "REFUND_PENDING" | "RECONCILIATION_REQUIRED" | "REFUNDED";

export interface RewardRefundLedgerRecord {
  id: string;
  quizId: string;
  creatorId: string;
  provider: RewardMoneyProvider;
  originalProviderReference: string;
  refundReference: string | null;
  amountMinor: number;
  currency: "NGN";
  status: RewardRefundLedgerStatus;
  requestedBy: string;
  requestedAtMs: number;
  acknowledgedAtMs: number | null;
  reconciliationRequestedBy: string | null;
  reconciliationNote: string | null;
  reconciliationEvidenceReference: string | null;
  confirmedBy: string | null;
  confirmedAtMs: number | null;
}

export interface RewardPayoutLedgerRecord {
  id: string;
  quizId: string;
  claimId: string;
  winnerUserId: string;
  provider: RewardMoneyProvider;
  providerRecipientReference: string;
  providerReference: string | null;
  idempotencyKey: string;
  amountMinor: number;
  currency: string;
  status: RewardPayoutLedgerStatus;
  paidAtMs: number | null;
  processedEventIds: string[];
}

export type RewardProviderEventType =
  | "FUNDING_SUCCEEDED"
  | "FUNDING_FAILED"
  | "REFUND_SUCCEEDED"
  | "REFUND_FAILED"
  | "PAYOUT_PROCESSING"
  | "PAYOUT_SUCCEEDED"
  | "PAYOUT_FAILED"
  | "PAYOUT_REVERSED";

export interface VerifiedRewardProviderEvent {
  /** Set only by a provider adapter after cryptographic signature verification. */
  signatureVerified: boolean;
  eventId: string;
  provider: RewardMoneyProvider;
  providerReference: string;
  type: RewardProviderEventType;
  amountMinor: number;
  currency: string;
  occurredAtMs: number;
}

export type RewardFinanceResult<T> =
  | { ok: true; value: T; duplicate?: boolean }
  | { ok: false; code: string; message: string };

const validId = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const validAmount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 1_000_000_000_000;
const validCurrency = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Z]{3}$/.test(value);
const failure = <T>(code: string, message: string): RewardFinanceResult<T> => ({ ok: false, code, message });

export function createRewardFundingLedgerRecord(input: {
  quizId: string;
  creatorId: string;
  provider: RewardMoneyProvider;
  providerReference: string;
  amountMinor: number;
  currency: string;
  challengeStatus: string;
  fundingStatus: string;
}): RewardFinanceResult<RewardFundingLedgerRecord> {
  if (!validId(input.quizId) || !validId(input.creatorId)) return failure("INVALID_REWARD_REFERENCE", "A valid challenge and creator reference are required.");
  if (!validAmount(input.amountMinor) || !validCurrency(input.currency)) return failure("INVALID_REWARD_AMOUNT", "Funding amount and uppercase ISO currency must be valid.");
  if (!["TRANSACTPAY", "PAYSTACK", "FLUTTERWAVE", "SANDBOX"].includes(input.provider)) return failure("UNSUPPORTED_REWARD_PROVIDER", "The selected reward payment provider is not supported.");
  if (input.challengeStatus !== "AWAITING_FUNDING" || input.fundingStatus !== "PENDING") {
    return failure("REWARD_NOT_AWAITING_FUNDING", "Only a reviewed Reward Challenge awaiting funding can create a funding record.");
  }
  const providerReference = input.providerReference.trim();
  if (providerReference.length < 8 || providerReference.length > 128) return failure("INVALID_PROVIDER_REFERENCE", "A valid provider reference is required.");
  const id = `reward_funding_${input.quizId}`;
  return {
    ok: true,
    value: {
      id,
      quizId: input.quizId,
      creatorId: input.creatorId,
      provider: input.provider,
      providerReference,
      idempotencyKey: `reward-fund-${input.quizId}`,
      amountMinor: input.amountMinor,
      currency: input.currency,
      status: "PENDING",
      verifiedAtMs: null,
      processedEventIds: [],
    },
  };
}

/** Only a cryptographically verified, exact-match provider event can verify funding. */
export function applyRewardFundingProviderEvent(
  record: RewardFundingLedgerRecord,
  event: VerifiedRewardProviderEvent,
): RewardFinanceResult<RewardFundingLedgerRecord> {
  if (!event.signatureVerified) return failure("PROVIDER_SIGNATURE_INVALID", "The provider event signature has not been verified.");
  if (!validId(event.eventId) || !Number.isSafeInteger(event.occurredAtMs) || event.occurredAtMs < 1) {
    return failure("INVALID_PROVIDER_EVENT", "The provider event identity or timestamp is invalid.");
  }
  if (record.processedEventIds.includes(event.eventId)) return { ok: true, value: record, duplicate: true };
  if (event.provider !== record.provider || event.providerReference !== record.providerReference) {
    return { ok: true, value: { ...record, status: "RECONCILIATION_REQUIRED" } };
  }
  if (event.amountMinor !== record.amountMinor || event.currency !== record.currency) {
    return { ok: true, value: { ...record, status: "RECONCILIATION_REQUIRED", processedEventIds: [...record.processedEventIds, event.eventId] } };
  }
  if (record.status === "VERIFIED" || record.status === "REFUNDED" || record.status === "FAILED") {
    return { ok: true, value: record, duplicate: true };
  }
  if (event.type === "FUNDING_SUCCEEDED") {
    return { ok: true, value: { ...record, status: "VERIFIED", verifiedAtMs: event.occurredAtMs, processedEventIds: [...record.processedEventIds, event.eventId] } };
  }
  if (event.type === "FUNDING_FAILED") {
    return { ok: true, value: { ...record, status: "FAILED", processedEventIds: [...record.processedEventIds, event.eventId] } };
  }
  if (event.type === "REFUND_SUCCEEDED" && record.status === "REFUND_PENDING") {
    return { ok: true, value: { ...record, status: "REFUNDED", processedEventIds: [...record.processedEventIds, event.eventId] } };
  }
  if (event.type === "REFUND_FAILED" && record.status === "REFUND_PENDING") {
    return { ok: true, value: { ...record, status: "RECONCILIATION_REQUIRED", processedEventIds: [...record.processedEventIds, event.eventId] } };
  }
  return failure("UNEXPECTED_FUNDING_EVENT", "This provider event cannot change the funding record.");
}

export function prepareRewardRefund(input: {
  record: RewardFundingLedgerRecord;
  challengeStatus: string;
  claimStatus: string;
  acceptedSubmissionCount: number;
  scoredSubmissionCount: number;
  nowMs: number;
  endsAtMs: number;
}): RewardFinanceResult<RewardFundingLedgerRecord> {
  if (input.record.status !== "VERIFIED") return failure("REWARD_NOT_FUNDED", "Only verified reward funding can be refunded.");
  if (input.challengeStatus !== "EXPIRED" || input.claimStatus !== "OPEN"
    || !Number.isSafeInteger(input.acceptedSubmissionCount)
    || !Number.isSafeInteger(input.scoredSubmissionCount)
    || input.acceptedSubmissionCount < 0 || input.scoredSubmissionCount < 0
    || input.acceptedSubmissionCount !== input.scoredSubmissionCount
    || !Number.isSafeInteger(input.nowMs) || input.nowMs < 1
    || !Number.isSafeInteger(input.endsAtMs) || input.endsAtMs < 1
    || input.nowMs <= input.endsAtMs) {
    return failure("REWARD_REFUND_NOT_ELIGIBLE", "Refund requires an expired, unclaimed challenge after all accepted submissions have finished scoring.");
  }
  return { ok: true, value: { ...input.record, status: "REFUND_PENDING" } };
}

export function createRewardRefundIntent(input: {
  quizId: string;
  creatorId: string;
  provider: RewardMoneyProvider;
  originalProviderReference: string;
  amountMinor: number;
  currency: string;
  requestedBy: string;
  nowMs: number;
  eligibility: Parameters<typeof canReleaseRewardRefund>[0];
}): RewardFinanceResult<RewardRefundLedgerRecord> {
  if (!validId(input.quizId) || !validId(input.creatorId) || !validId(input.requestedBy)) {
    return failure("INVALID_REFUND_IDENTITY", "A valid challenge, creator and administrator identity are required.");
  }
  if (!validAmount(input.amountMinor) || input.currency !== "NGN"
    || input.originalProviderReference.trim().length < 8
    || input.originalProviderReference.trim().length > 128
    || !Number.isSafeInteger(input.nowMs) || input.nowMs < 1) {
    return failure("INVALID_REFUND_DETAILS", "A valid original provider reference, NGN amount and trusted timestamp are required.");
  }
  if (!canReleaseRewardRefund(input.eligibility)) {
    return failure("REWARD_REFUND_NOT_ELIGIBLE", "Refund requires an expired, unclaimed challenge after all accepted submissions have finished scoring.");
  }
  return {
    ok: true,
    value: {
      id: `reward_refund_${input.quizId}`,
      quizId: input.quizId,
      creatorId: input.creatorId,
      provider: input.provider,
      originalProviderReference: input.originalProviderReference.trim(),
      refundReference: null,
      amountMinor: input.amountMinor,
      currency: "NGN",
      status: "PENDING",
      requestedBy: input.requestedBy,
      requestedAtMs: input.nowMs,
      acknowledgedAtMs: null,
      reconciliationRequestedBy: null,
      reconciliationNote: null,
      reconciliationEvidenceReference: null,
      confirmedBy: null,
      confirmedAtMs: null,
    },
  };
}

/** A provider acknowledgement only proves receipt/queueing, never a completed refund. */
export function acknowledgeRewardRefund(
  record: RewardRefundLedgerRecord,
  input: { originalProviderReference: string; refundReference: string | null; nowMs: number },
): RewardFinanceResult<RewardRefundLedgerRecord> {
  if (record.status !== "PENDING" || input.originalProviderReference !== record.originalProviderReference
    || !Number.isSafeInteger(input.nowMs) || input.nowMs < record.requestedAtMs) {
    return failure("REFUND_ACKNOWLEDGEMENT_MISMATCH", "The refund acknowledgement does not match the persisted refund intent.");
  }
  return {
    ok: true,
    value: {
      ...record,
      refundReference: input.refundReference?.trim() || null,
      status: "REFUND_PENDING",
      acknowledgedAtMs: input.nowMs,
    },
  };
}

export function markRewardRefundOutcomeUnknown(
  record: RewardRefundLedgerRecord,
): RewardRefundLedgerRecord {
  if (record.status === "REFUNDED" || record.status === "RECONCILIATION_REQUIRED") return record;
  return { ...record, status: "RECONCILIATION_REQUIRED" };
}

/** Public TransactPay refund lookup docs conflict on host/auth/ID mapping; require two-person evidence review until confirmed. */
export function confirmRewardRefundWithEvidence(
  record: RewardRefundLedgerRecord,
  input: { administratorId: string; evidenceReference: string; note: string; nowMs: number },
): RewardFinanceResult<RewardRefundLedgerRecord> {
  if (!["PENDING", "REFUND_PENDING", "RECONCILIATION_REQUIRED"].includes(record.status)) {
    return failure("REFUND_NOT_RECONCILABLE", "Only a persisted, pending or uncertain refund intent can be reconciled.");
  }
  const evidenceReference = input.evidenceReference.trim();
  const note = input.note.trim();
  if (!validId(input.administratorId) || input.administratorId === record.requestedBy
    || !/^[A-Za-z0-9._:/-]{8,128}$/.test(evidenceReference) || note.length < 12
    || !Number.isSafeInteger(input.nowMs) || input.nowMs < record.requestedAtMs) {
    return failure("REFUND_DUAL_CONTROL_REQUIRED", "A different administrator, a provider evidence reference and a substantive reconciliation note are required.");
  }
  return {
    ok: true,
    value: {
      ...record,
      status: "REFUNDED",
      reconciliationRequestedBy: record.reconciliationRequestedBy ?? input.administratorId,
      reconciliationNote: note,
      reconciliationEvidenceReference: evidenceReference,
      confirmedBy: input.administratorId,
      confirmedAtMs: input.nowMs,
    },
  };
}

export function prepareRewardPayout(input: {
  quizId: string;
  claimId: string;
  claim: RewardClaim;
  fundingStatus: string;
  provider: RewardMoneyProvider;
  providerRecipientReference: string;
  beneficiaryVerified: boolean;
  beneficiaryUserId: string;
}): RewardFinanceResult<RewardPayoutLedgerRecord> {
  if (!validId(input.quizId) || !validId(input.claimId)) return failure("INVALID_PAYOUT_REFERENCE", "A valid challenge and claim reference are required.");
  if (input.claim.quizId !== input.quizId || input.claim.status !== "CONFIRMED"
    || !input.claim.confirmedWinnerUserId || !input.claim.confirmedWinnerAttemptId) {
    return failure("REWARD_WINNER_NOT_CONFIRMED", "A moderator-confirmed winner is required before a payout can be prepared.");
  }
  if (input.fundingStatus !== "VERIFIED") return failure("REWARD_NOT_FUNDED", "Verified full reward funding is required before payout.");
  if (!input.beneficiaryVerified) return failure("BENEFICIARY_NOT_VERIFIED", "The winner's payout beneficiary must be verified before payout.");
  if (!validId(input.beneficiaryUserId) || input.beneficiaryUserId !== input.claim.confirmedWinnerUserId) {
    return failure("PAYOUT_BENEFICIARY_WINNER_MISMATCH", "The verified payout beneficiary must belong to the confirmed winner.");
  }
  const recipientReference = input.providerRecipientReference.trim();
  if (recipientReference.length < 8 || recipientReference.length > 128) return failure("INVALID_PAYOUT_BENEFICIARY", "Use a verified provider recipient reference, not raw bank details.");
  if (!validAmount(input.claim.amountMinor) || !validCurrency(input.claim.currency)) return failure("INVALID_PAYOUT_AMOUNT", "The reward amount and currency are invalid.");
  const id = `reward_payout_${input.quizId}`;
  return {
    ok: true,
    value: {
      id,
      quizId: input.quizId,
      claimId: input.claimId,
      winnerUserId: input.claim.confirmedWinnerUserId,
      provider: input.provider,
      providerRecipientReference: recipientReference,
      providerReference: null,
      idempotencyKey: `reward-payout-${input.quizId}-${input.claimId}`,
      amountMinor: input.claim.amountMinor,
      currency: input.claim.currency,
      status: "PENDING",
      paidAtMs: null,
      processedEventIds: [],
    },
  };
}

export function markRewardPayoutSubmitted(
  record: RewardPayoutLedgerRecord,
  providerReference: string,
): RewardFinanceResult<RewardPayoutLedgerRecord> {
  const reference = providerReference.trim();
  if (record.status !== "PENDING") return failure("PAYOUT_NOT_SUBMITTABLE", "Only a pending payout can be submitted to the provider.");
  if (reference.length < 8 || reference.length > 128) return failure("INVALID_PROVIDER_REFERENCE", "A valid provider transfer reference is required.");
  return { ok: true, value: { ...record, providerReference: reference, status: "PROCESSING" } };
}

export interface RewardPayoutStatusLookup {
  clientReference: string | null;
  providerReference: string | null;
  amountMinor: number | null;
  currency: string | null;
  status: "PROCESSING" | "PAID" | "FAILED" | "UNKNOWN";
}

/** Reconcile a server-to-server status lookup only when every settlement identity matches. */
export function applyRewardPayoutStatusLookup(
  record: RewardPayoutLedgerRecord,
  lookup: RewardPayoutStatusLookup,
  nowMs: number,
): RewardFinanceResult<RewardPayoutLedgerRecord> {
  if (!Number.isSafeInteger(nowMs) || nowMs < 1) {
    return failure("INVALID_PAYOUT_RECONCILIATION_TIME", "A trusted server timestamp is required.");
  }
  if (!["PENDING", "PROCESSING", "RECONCILIATION_REQUIRED"].includes(record.status)) {
    return failure("PAYOUT_NOT_RECONCILABLE", "Only an unsettled payout can be reconciled.");
  }
  const exactMatch = lookup.clientReference === record.id
    && !!lookup.providerReference
    && (!record.providerReference || lookup.providerReference === record.providerReference)
    && lookup.amountMinor === record.amountMinor
    && lookup.currency === record.currency;
  if (!exactMatch || lookup.status === "UNKNOWN") {
    return { ok: true, value: { ...record, status: "RECONCILIATION_REQUIRED" } };
  }
  if (lookup.status === "PAID") {
    return { ok: true, value: { ...record, status: "PAID", providerReference: lookup.providerReference, paidAtMs: nowMs } };
  }
  if (lookup.status === "FAILED") {
    return { ok: true, value: { ...record, status: "FAILED", providerReference: lookup.providerReference } };
  }
  return { ok: true, value: { ...record, status: "PROCESSING", providerReference: lookup.providerReference } };
}

export function applyRewardPayoutProviderEvent(
  record: RewardPayoutLedgerRecord,
  event: VerifiedRewardProviderEvent,
): RewardFinanceResult<RewardPayoutLedgerRecord> {
  if (!event.signatureVerified) return failure("PROVIDER_SIGNATURE_INVALID", "The provider event signature has not been verified.");
  if (!validId(event.eventId) || !Number.isSafeInteger(event.occurredAtMs) || event.occurredAtMs < 1) {
    return failure("INVALID_PROVIDER_EVENT", "The provider event identity or timestamp is invalid.");
  }
  if (record.processedEventIds.includes(event.eventId)) return { ok: true, value: record, duplicate: true };
  if (event.provider !== record.provider || !record.providerReference || event.providerReference !== record.providerReference
    || event.amountMinor !== record.amountMinor || event.currency !== record.currency) {
    return { ok: true, value: { ...record, status: "RECONCILIATION_REQUIRED" } };
  }
  if (record.status !== "PROCESSING") return failure("PAYOUT_NOT_PROCESSING", "The payout is not in a state that accepts provider settlement events.");
  const processedEventIds = [...record.processedEventIds, event.eventId];
  if (event.type === "PAYOUT_PROCESSING") return { ok: true, value: { ...record, processedEventIds } };
  if (event.type === "PAYOUT_SUCCEEDED") return { ok: true, value: { ...record, status: "PAID", paidAtMs: event.occurredAtMs, processedEventIds } };
  if (event.type === "PAYOUT_FAILED") return { ok: true, value: { ...record, status: "FAILED", processedEventIds } };
  return failure("UNEXPECTED_PAYOUT_EVENT", "This provider event cannot change the payout record.");
}

/** A provider may reverse a previously settled transfer; preserve that as a separate terminal state. */
export function applyRewardPayoutReversal(
  record: RewardPayoutLedgerRecord,
  event: VerifiedRewardProviderEvent,
): RewardFinanceResult<RewardPayoutLedgerRecord> {
  if (!event.signatureVerified) return failure("PROVIDER_SIGNATURE_INVALID", "The provider event signature has not been verified.");
  if (!validId(event.eventId) || !Number.isSafeInteger(event.occurredAtMs) || event.occurredAtMs < 1) {
    return failure("INVALID_PROVIDER_EVENT", "The provider event identity or timestamp is invalid.");
  }
  if (record.processedEventIds.includes(event.eventId)) return { ok: true, value: record, duplicate: true };
  if (record.status !== "PAID" || event.type !== "PAYOUT_REVERSED"
    || event.provider !== record.provider || !record.providerReference
    || event.providerReference !== record.providerReference
    || event.amountMinor !== record.amountMinor || event.currency !== record.currency) {
    return { ok: true, value: { ...record, status: "RECONCILIATION_REQUIRED" } };
  }
  return { ok: true, value: { ...record, status: "REVERSED", processedEventIds: [...record.processedEventIds, event.eventId] } };
}

/** A timeout or unknown provider outcome must be reconciled, never blindly retried. */
export function markRewardPayoutOutcomeUnknown(
  record: RewardPayoutLedgerRecord,
): RewardPayoutLedgerRecord {
  if (["PAID", "FAILED", "REVERSED", "RECONCILIATION_REQUIRED"].includes(record.status)) return record;
  return { ...record, status: "RECONCILIATION_REQUIRED" };
}

export function canReleaseRewardRefund(input: {
  challengeStatus: string;
  fundingStatus: string;
  claimStatus: string;
  acceptedSubmissionCount: number;
  scoredSubmissionCount: number;
  nowMs: number;
  endsAtMs: number;
}): boolean {
  return input.challengeStatus === "EXPIRED"
    && input.fundingStatus === "VERIFIED"
    && input.claimStatus === "OPEN"
    && Number.isSafeInteger(input.acceptedSubmissionCount)
    && Number.isSafeInteger(input.scoredSubmissionCount)
    && input.acceptedSubmissionCount >= 0 && input.scoredSubmissionCount >= 0
    && input.acceptedSubmissionCount === input.scoredSubmissionCount
    && Number.isSafeInteger(input.nowMs) && input.nowMs >= 1
    && Number.isSafeInteger(input.endsAtMs) && input.endsAtMs >= 1
    && input.nowMs > input.endsAtMs;
}
