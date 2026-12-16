import { describe, expect, it } from 'vitest';
import { validateQuizDraft, validatePrizeSplit } from './validation';
import { checkRegistrationEligibility, TWENTY_FOUR_HOURS_MS } from './registration';
import { calculateFeeBreakdown } from './payments';
import { allocateTopThreePrizesMinor } from './scoring';
import { canTransitionQuizStatus } from './workflow';

const NOW = 1_800_000_000_000;

describe('QUIZARE Core Domain Rules (Vitest)', () => {
  it('enforces 5-10s timer limits and 100% prize split', () => {
    expect(validatePrizeSplit({ firstPercent: 50, secondPercent: 30, thirdPercent: 20 }).valid).toBe(true);
    expect(validatePrizeSplit({ firstPercent: 50, secondPercent: 30, thirdPercent: 10 }).valid).toBe(false);

    const invalidTimer = validateQuizDraft({
      title: 'Constitutional Law Challenge',
      description: 'Timed assessment on federalism and judicial review.',
      categoryId: 'cat-law',
      creatorId: 'c1',
      reviewerId: 'r1',
      startTimeMs: NOW + TWENTY_FOUR_HOURS_MS * 3,
      registrationDeadlineMs: NOW + TWENTY_FOUR_HOURS_MS * 2,
      questionTimerSeconds: 3,
      entryFeeMinor: 50_000,
      questionCount: 10,
      prizeSplit: { firstPercent: 50, secondPercent: 30, thirdPercent: 20 },
      nowMs: NOW,
    });
    expect(invalidTimer.valid).toBe(false);
  });

  it('closes registration automatically 24 hours before start', () => {
    const startTimeMs = NOW + TWENTY_FOUR_HOURS_MS * 2;
    const deadline = startTimeMs - TWENTY_FOUR_HOURS_MS;

    expect(
      checkRegistrationEligibility(
        {
          id: 'qz1',
          status: 'REGISTRATION_OPEN',
          visibility: 'PUBLIC',
          startTimeMs,
          registrationDeadlineMs: deadline,
          creatorId: 'host',
        },
        'user-1',
        [],
        deadline + 1
      ).allowed
    ).toBe(false);
  });

  it('maintains exact minor currency unit invariants in fees and payouts', () => {
    const breakdown = calculateFeeBreakdown(250_000, 'NGN', 500, 150);
    expect(breakdown.totalParticipantPaysMinor).toBe(breakdown.entryFeeMinor + breakdown.processingFeeMinor);

    const [first, second, third] = allocateTopThreePrizesMinor(
      333_333,
      { firstPercent: 50, secondPercent: 30, thirdPercent: 20 },
      3
    );
    expect(first + second + third).toBe(333_333);
  });

  it('lets the independent reviewer open registration directly and prevents platform moderators from publishing', () => {
    const quiz = {
      status: 'REVIEW_IN_PROGRESS' as const,
      creatorId: 'c1',
      reviewerId: 'r1',
      reviewerApproved: false,
    };
    expect(canTransitionQuizStatus(quiz, 'r1', 'REVIEWER', 'REGISTRATION_OPEN').allowed).toBe(true);
    expect(canTransitionQuizStatus(quiz, 'm1', 'MODERATOR', 'REGISTRATION_OPEN').allowed).toBe(false);
    expect(canTransitionQuizStatus(quiz, 'm1', 'MODERATOR', 'SUSPENDED').allowed).toBe(false);
    expect(canTransitionQuizStatus({ ...quiz, status: 'REGISTRATION_OPEN' }, 'm1', 'MODERATOR', 'SUSPENDED').allowed).toBe(true);
  });
});
