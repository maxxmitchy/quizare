export type RewardPaymentAttemptStatus =
  | "CREATED"
  | "CHECKOUT_CREATED"
  | "AWAITING_PAYMENT"
  | "VERIFIED"
  | "FAILED"
  | "RECONCILIATION_REQUIRED";

export interface RewardPaymentAttempt {
  id: string;
  quizId: string;
  creatorId: string;
  provider: "TRANSACTPAY";
  merchantReference: string;
  providerReference: string | null;
  idempotencyKey: string;
  amountMinor: number;
  currency: "NGN";
  status: RewardPaymentAttemptStatus;
  checkoutUrl: string | null;
  createdAtMs: number;
  updatedAtMs: number;
  verifiedAtMs: number | null;
}

export interface VerifiedFundingLookup {
  merchantReference: string;
  providerReference: string | null;
  status: "PAID" | "FAILED" | "INITIATED" | "UNKNOWN";
  amountMinor: number | null;
  currency: string | null;
}

/** Funding reconciliation must remain retryable after an ambiguous provider lookup. */
export function canResolveRewardFundingStatus(status: string): boolean {
  return status === "PENDING" || status === "RECONCILIATION_REQUIRED";
}

export type PaymentAttemptResult =
  | { ok: true; value: RewardPaymentAttempt; duplicate?: boolean }
  | { ok: false; code: string; message: string };

const validId = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const validAmount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 1_000_000_000_000;
const failure = (code: string, message: string): PaymentAttemptResult => ({ ok: false, code, message });

export function createRewardPaymentAttempt(input: {
  id: string;
  quizId: string;
  creatorId: string;
  merchantReference: string;
  idempotencyKey: string;
  amountMinor: number;
  currency: string;
  challengeStatus: string;
  fundingStatus: string;
  nowMs: number;
}): PaymentAttemptResult {
  if (![input.id, input.quizId, input.creatorId].every(validId)
    || !/^[A-Za-z0-9_-]{8,100}$/.test(input.merchantReference)
    || input.idempotencyKey.trim().length < 8
    || input.idempotencyKey.length > 128) {
    return failure("INVALID_PAYMENT_ATTEMPT", "A valid challenge, creator, attempt and idempotency reference are required.");
  }
  if (!validAmount(input.amountMinor) || input.currency.toUpperCase() !== "NGN") {
    return failure("INVALID_PAYMENT_AMOUNT", "Reward funding must be a positive NGN amount stored in kobo.");
  }
  if (input.challengeStatus !== "AWAITING_FUNDING" || input.fundingStatus !== "PENDING") {
    return failure("REWARD_NOT_AWAITING_FUNDING", "Only a reviewed Reward Challenge awaiting funding can start checkout.");
  }
  if (!Number.isSafeInteger(input.nowMs) || input.nowMs < 1) {
    return failure("INVALID_ATTEMPT_TIMESTAMP", "A trusted server timestamp is required.");
  }
  return {
    ok: true,
    value: {
      id: input.id,
      quizId: input.quizId,
      creatorId: input.creatorId,
      provider: "TRANSACTPAY",
      merchantReference: input.merchantReference,
      providerReference: null,
      idempotencyKey: input.idempotencyKey.trim(),
      amountMinor: input.amountMinor,
      currency: "NGN",
      status: "CREATED",
      checkoutUrl: null,
      createdAtMs: input.nowMs,
      updatedAtMs: input.nowMs,
      verifiedAtMs: null,
    },
  };
}

export function markRewardCheckoutCreated(
  attempt: RewardPaymentAttempt,
  input: { checkoutUrl: string; providerReference?: string | null; nowMs: number },
): PaymentAttemptResult {
  let checkout: URL;
  try { checkout = new URL(input.checkoutUrl); } catch {
    return failure("INVALID_CHECKOUT_URL", "The provider did not return a valid hosted checkout URL.");
  }
  if (checkout.protocol !== "https:" || !Number.isSafeInteger(input.nowMs) || input.nowMs < attempt.createdAtMs) {
    return failure("INVALID_CHECKOUT_RESPONSE", "A secure hosted checkout URL and trusted timestamp are required.");
  }
  if (attempt.status !== "CREATED") return failure("PAYMENT_ATTEMPT_NOT_CREATABLE", "Only a newly created payment attempt can receive a checkout URL.");
  return {
    ok: true,
    value: {
      ...attempt,
      checkoutUrl: checkout.toString(),
      providerReference: input.providerReference?.trim() || null,
      status: "AWAITING_PAYMENT",
      updatedAtMs: input.nowMs,
    },
  };
}

export function markRewardCheckoutOutcomeUnknown(
  attempt: RewardPaymentAttempt,
  nowMs: number,
): RewardPaymentAttempt {
  if (["VERIFIED", "FAILED"].includes(attempt.status)) return attempt;
  return { ...attempt, status: "RECONCILIATION_REQUIRED", updatedAtMs: nowMs };
}

/** A backend status lookup must match the stored merchant reference, exact amount and currency. */
export function applyRewardFundingLookup(
  attempt: RewardPaymentAttempt,
  lookup: VerifiedFundingLookup,
  nowMs: number,
): PaymentAttemptResult {
  if (!Number.isSafeInteger(nowMs) || nowMs < attempt.createdAtMs) {
    return failure("INVALID_VERIFICATION_TIMESTAMP", "A trusted verification timestamp is required.");
  }
  if (lookup.merchantReference !== attempt.merchantReference
    || lookup.amountMinor !== attempt.amountMinor
    || lookup.currency?.toUpperCase() !== attempt.currency
    || !lookup.providerReference) {
    return {
      ok: true,
      value: { ...attempt, status: "RECONCILIATION_REQUIRED", updatedAtMs: nowMs },
    };
  }
  if (attempt.status === "VERIFIED") return { ok: true, value: attempt, duplicate: true };
  if (attempt.status === "FAILED") return { ok: true, value: attempt, duplicate: true };
  if (attempt.status === "RECONCILIATION_REQUIRED" && lookup.status !== "PAID" && lookup.status !== "FAILED") {
    return { ok: true, value: attempt, duplicate: true };
  }
  if (lookup.status === "PAID") {
    return {
      ok: true,
      value: { ...attempt, providerReference: lookup.providerReference, status: "VERIFIED", verifiedAtMs: nowMs, updatedAtMs: nowMs },
    };
  }
  if (lookup.status === "FAILED") {
    return {
      ok: true,
      value: { ...attempt, providerReference: lookup.providerReference, status: "FAILED", updatedAtMs: nowMs },
    };
  }
  if (lookup.status === "INITIATED") {
    return {
      ok: true,
      value: { ...attempt, providerReference: lookup.providerReference, status: "AWAITING_PAYMENT", updatedAtMs: nowMs },
    };
  }
  return {
    ok: true,
    value: { ...attempt, status: "RECONCILIATION_REQUIRED", updatedAtMs: nowMs },
  };
}
