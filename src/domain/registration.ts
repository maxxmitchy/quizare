import { BRAND_CONFIG } from '../config/brand';
import type { Quiz, QuizRegistration } from '../types/domain';

export const TWENTY_FOUR_HOURS_MS =
  BRAND_CONFIG.platformRules.registrationCutoffHoursBeforeStart * 60 * 60 * 1000;

/**
 * Enforces the platform rule that registration must close at least 24 hours
 * before the scheduled start time.
 */
export function computeEnforcedRegistrationDeadline(
  startTimeMs: number,
  requestedDeadlineMs?: number
): number {
  const mandatoryCutoff = startTimeMs - TWENTY_FOUR_HOURS_MS;
  if (typeof requestedDeadlineMs === 'number' && requestedDeadlineMs < mandatoryCutoff) {
    return requestedDeadlineMs;
  }
  return mandatoryCutoff;
}

export interface RegistrationEligibilityResult {
  allowed: boolean;
  reason?: string;
  enforcedDeadlineMs: number;
  msRemaining: number;
}

export function checkRegistrationEligibility(
  quiz: Pick<
    Quiz,
    'id' | 'status' | 'visibility' | 'inviteCode' | 'startTimeMs' | 'registrationDeadlineMs' | 'creatorId'
  >,
  userId: string | null,
  existingRegistrations: Pick<QuizRegistration, 'quizId' | 'userId' | 'paymentStatus'>[],
  nowMs: number = Date.now(),
  providedInviteCode?: string
): RegistrationEligibilityResult {
  const enforcedDeadlineMs = computeEnforcedRegistrationDeadline(
    quiz.startTimeMs,
    quiz.registrationDeadlineMs
  );
  const msRemaining = Math.max(0, enforcedDeadlineMs - nowMs);

  if (!userId) {
    return {
      allowed: false,
      reason: 'Sign in with a verified account to register.',
      enforcedDeadlineMs,
      msRemaining,
    };
  }

  if (quiz.creatorId === userId) {
    return {
      allowed: false,
      reason: 'Quiz hosts cannot participate as paid/ranked contestants in their own quiz.',
      enforcedDeadlineMs,
      msRemaining,
    };
  }

  if (quiz.status !== 'REGISTRATION_OPEN') {
    return {
      allowed: false,
      reason: `Registration is unavailable while competition status is ${quiz.status.replace(/_/g, ' ').toLowerCase()}.`,
      enforcedDeadlineMs,
      msRemaining,
    };
  }

  if (nowMs >= enforcedDeadlineMs) {
    return {
      allowed: false,
      reason: 'Registration closed automatically at the 24-hour pre-competition deadline.',
      enforcedDeadlineMs,
      msRemaining: 0,
    };
  }

  if (quiz.visibility === 'PRIVATE') {
    const expected = (quiz.inviteCode ?? '').trim().toUpperCase();
    const supplied = (providedInviteCode ?? '').trim().toUpperCase();
    if (!expected || supplied !== expected) {
      return {
        allowed: false,
        reason: 'A valid private invitation code is required to join this competition.',
        enforcedDeadlineMs,
        msRemaining,
      };
    }
  }

  const alreadyRegistered = existingRegistrations.some(
    (r) => r.quizId === quiz.id && r.userId === userId && r.paymentStatus !== 'REFUNDED'
  );
  if (alreadyRegistered) {
    return {
      allowed: false,
      reason: 'You are already registered for this competition.',
      enforcedDeadlineMs,
      msRemaining,
    };
  }

  return {
    allowed: true,
    enforcedDeadlineMs,
    msRemaining,
  };
}
