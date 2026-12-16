export const BRAND_CONFIG = {
  appName: 'QUIZARE',
  tagline: 'LEARN. PARTICIPATE. CONNECT. GROW.',
  description: 'A professional knowledge and engagement platform bringing people together through continuous learning, knowledge challenges, participation, and recognition.',
  defaultCurrency: 'NGN' as const,
  currencySymbol: '₦',
  minorUnitFactor: 100, // 100 kobo = 1 NGN
  platformRules: {
    minQuestionTimerSeconds: 5,
    maxQuestionTimerSeconds: 60,
    defaultQuestionTimerSeconds: 15,
    registrationCutoffHoursBeforeStart: 24,
    minEntryFeeMinor: 0,
    maxEntryFeeMinor: 10_000_000, // ₦100,000 max entry fee in minor units
    defaultPlatformFeeBps: 500, // 5.00% explicit platform fee
    defaultPaymentProcessingFeeBps: 150, // 1.50% estimated processor fee
    defaultPrizeSplit: {
      firstPercent: 50,
      secondPercent: 30,
      thirdPercent: 20,
    },
  },
  supportedPaymentProviders: ['sandbox', 'paystack', 'flutterwave'] as const,
  activePaymentProvider: 'sandbox' as const,
} as const;

export function formatMinorCurrency(
  amountMinor: number,
  currency: string = BRAND_CONFIG.defaultCurrency
): string {
  const major = amountMinor / BRAND_CONFIG.minorUnitFactor;
  if (currency === 'NGN') {
    return `₦${major.toLocaleString('en-NG', {
      minimumFractionDigits: amountMinor % 100 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: amountMinor % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(major);
}
