import type { RewardMoneyProvider, VerifiedRewardProviderEvent } from "./reward-finance.js";

/**
 * Provider port for server-side Reward Challenge money movement.
 *
 * Implementations must:
 * - keep secret keys server-side;
 * - use the supplied idempotency key as the provider's stable reference;
 * - verify webhook signatures against the exact raw request bytes;
 * - never treat a browser redirect or client callback as proof of payment;
 * - return UNKNOWN when a provider timeout leaves the transfer outcome uncertain.
 */
export interface RewardPaymentProvider {
  readonly provider: RewardMoneyProvider;

  createFundingCheckout(input: {
    reference: string;
    idempotencyKey: string;
    amountMinor: number;
    currency: string;
    creatorId: string;
    returnUrl: string;
  }): Promise<{
    providerReference: string;
    checkoutUrl: string;
    expiresAtMs: number;
  }>;

  initiatePayout(input: {
    reference: string;
    idempotencyKey: string;
    amountMinor: number;
    currency: string;
    recipientReference: string;
  }): Promise<{
    providerReference: string | null;
    outcome: "ACCEPTED" | "REJECTED" | "UNKNOWN";
  }>;

  refundFunding(input: {
    originalProviderReference: string;
    idempotencyKey: string;
    amountMinor: number;
    currency: string;
  }): Promise<{
    providerReference: string | null;
    outcome: "ACCEPTED" | "REJECTED" | "UNKNOWN";
  }>;

  verifyWebhook(input: {
    rawBody: Uint8Array;
    signatureHeader: string;
  }): Promise<VerifiedRewardProviderEvent | null>;

  /** Used by controlled operations reconciliation, never by a browser client. */
  verifyFundingReference(providerReference: string): Promise<VerifiedRewardProviderEvent | null>;
  verifyPayoutReference(providerReference: string): Promise<VerifiedRewardProviderEvent | null>;
}

export type RewardPaymentProviderRegistry = Partial<
  Record<RewardMoneyProvider, RewardPaymentProvider>
>;
