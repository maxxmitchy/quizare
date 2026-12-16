import { BRAND_CONFIG } from '../config/brand';
import type { PaymentProvider, PaymentTransaction, TransactionStatus } from '../types/domain';

export interface FeeBreakdown {
  entryFeeMinor: number;
  platformFeeMinor: number;
  processingFeeMinor: number;
  totalParticipantPaysMinor: number;
  netPrizeContributionMinor: number;
  currency: string;
}

/**
 * Calculates explicit fee breakdown in integer minor currency units.
 * Entry fee goes into gross prize pool; transparent platform and processor fees
 * are explicitly itemized prior to checkout—never silently deducted.
 */
export function calculateFeeBreakdown(
  entryFeeMinor: number,
  currency: string = BRAND_CONFIG.defaultCurrency,
  platformFeeBps: number = BRAND_CONFIG.platformRules.defaultPlatformFeeBps,
  processingFeeBps: number = BRAND_CONFIG.platformRules.defaultPaymentProcessingFeeBps
): FeeBreakdown {
  const safeEntry = Math.max(0, Math.trunc(entryFeeMinor));
  if (safeEntry === 0) {
    return {
      entryFeeMinor: 0,
      platformFeeMinor: 0,
      processingFeeMinor: 0,
      totalParticipantPaysMinor: 0,
      netPrizeContributionMinor: 0,
      currency,
    };
  }

  const platformFeeMinor = Math.round((safeEntry * platformFeeBps) / 10_000);
  const processingFeeMinor = Math.round((safeEntry * processingFeeBps) / 10_000);
  const netPrizeContributionMinor = Math.max(0, safeEntry - platformFeeMinor);

  return {
    entryFeeMinor: safeEntry,
    platformFeeMinor,
    processingFeeMinor,
    totalParticipantPaysMinor: safeEntry + processingFeeMinor,
    netPrizeContributionMinor,
    currency,
  };
}

export function buildIdempotencyKey(quizId: string, userId: string): string {
  return `reg_${quizId}_${userId}`;
}

export function canTransitionTransaction(
  from: TransactionStatus,
  to: TransactionStatus,
  environment: 'sandbox' | 'production'
): boolean {
  if (environment === 'production' && to === 'SANDBOX_VERIFIED') {
    return false;
  }

  const allowed: Record<TransactionStatus, TransactionStatus[]> = {
    INITIATED: ['PENDING_VERIFICATION', 'SANDBOX_VERIFIED', 'FAILED'],
    PENDING_VERIFICATION: ['VERIFIED', 'SANDBOX_VERIFIED', 'FAILED'],
    SANDBOX_VERIFIED: ['REFUNDED'],
    VERIFIED: ['REFUNDED'],
    FAILED: ['INITIATED'],
    REFUNDED: [],
  };

  return allowed[from].includes(to);
}

export interface PaymentProviderAdapter {
  readonly provider: PaymentProvider;
  readonly isSandbox: boolean;
  createCheckoutSession(params: {
    quizId: string;
    userId: string;
    entryFeeMinor: number;
    currency: string;
    idempotencyKey: string;
    nowMs?: number;
  }): PaymentTransaction;
}

/**
 * Clearly labeled Sandbox/Mock adapter for local development and UI prototyping.
 * Never used for real-money settlement in production.
 */
export class SandboxPaymentAdapter implements PaymentProviderAdapter {
  readonly provider: PaymentProvider = 'SANDBOX';
  readonly isSandbox = true;

  createCheckoutSession(params: {
    quizId: string;
    userId: string;
    entryFeeMinor: number;
    currency: string;
    idempotencyKey: string;
    nowMs?: number;
  }): PaymentTransaction {
    const now = params.nowMs ?? Date.now();
    const fees = calculateFeeBreakdown(params.entryFeeMinor, params.currency);
    const refSuffix = `${now.toString(36)}_${params.userId.slice(0, 6)}`.toUpperCase();

    return {
      id: `tx_${params.idempotencyKey}`,
      quizId: params.quizId,
      userId: params.userId,
      provider: 'SANDBOX',
      idempotencyKey: params.idempotencyKey,
      entryFeeMinor: fees.entryFeeMinor,
      processingFeeMinor: fees.processingFeeMinor,
      platformFeeMinor: fees.platformFeeMinor,
      totalChargedMinor: fees.totalParticipantPaysMinor,
      netPrizeContributionMinor: fees.netPrizeContributionMinor,
      currency: params.currency,
      status: 'SANDBOX_VERIFIED',
      reference: `QZ-SANDBOX-${refSuffix}`,
      createdAtMs: now,
      updatedAtMs: now,
    };
  }
}

/**
 * Architectural boundary stub for Nigerian gateways (Paystack / Flutterwave).
 * Server-side webhook signature verification is mandatory before setting status='VERIFIED'.
 */
export class GatewayServerStubAdapter implements PaymentProviderAdapter {
  readonly provider: Exclude<PaymentProvider, 'SANDBOX'>;
  readonly isSandbox = false;

  constructor(provider: Exclude<PaymentProvider, 'SANDBOX'>) {
    this.provider = provider;
  }

  createCheckoutSession(params: {
    quizId: string;
    userId: string;
    entryFeeMinor: number;
    currency: string;
    idempotencyKey: string;
    nowMs?: number;
  }): PaymentTransaction {
    const now = params.nowMs ?? Date.now();
    const fees = calculateFeeBreakdown(params.entryFeeMinor, params.currency);

    return {
      id: `tx_${params.idempotencyKey}`,
      quizId: params.quizId,
      userId: params.userId,
      provider: this.provider,
      idempotencyKey: params.idempotencyKey,
      entryFeeMinor: fees.entryFeeMinor,
      processingFeeMinor: fees.processingFeeMinor,
      platformFeeMinor: fees.platformFeeMinor,
      totalChargedMinor: fees.totalParticipantPaysMinor,
      netPrizeContributionMinor: fees.netPrizeContributionMinor,
      currency: params.currency,
      status: 'PENDING_VERIFICATION',
      reference: `QZ-${this.provider}-PENDING`,
      createdAtMs: now,
      updatedAtMs: now,
    };
  }
}
