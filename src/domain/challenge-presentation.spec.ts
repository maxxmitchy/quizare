import { describe, expect, it } from 'vitest';
import type { Quiz } from '../types/domain';
import {
  formatRelativeCountdown,
  formatSittingDuration,
  getChallengeTimingSummary,
  isChallengeLiveNow,
  isChallengeRegistrationOpen,
  sortDiscoveryQuizzes,
} from './challenge-presentation';

const baseQuiz = (overrides: Partial<Quiz> = {}): Quiz => ({
  id: 'quiz-1',
  title: 'Clinical Pharmacology Challenge',
  description: 'A focused challenge.',
  categoryId: 'cat-medical',
  categoryName: 'Medicine',
  difficulty: 'INTERMEDIATE',
  visibility: 'PUBLIC',
  status: 'REGISTRATION_OPEN',
  creatorId: 'creator-1',
  creatorName: 'Dr. Ada',
  reviewerId: 'rev-1',
  reviewerName: 'Prof. Obi',
  startTimeMs: 1_800_000_000_000,
  registrationDeadlineMs: 1_800_000_000_000 - 24 * 60 * 60 * 1000,
  questionTimerSeconds: 20,
  entryFeeMinor: 0,
  currency: 'NGN',
  questionCount: 15,
  registeredCount: 24,
  prizeSplit: { firstPercent: 50, secondPercent: 30, thirdPercent: 20 },
  scoringConfig: { pointsPerCorrect: 10, negativeMarking: 0, tieBreakerRule: 'FASTEST_TOTAL_TIME' },
  tags: ['clinical'],
  reviewerApproved: true,
  questionFlags: [],
  createdAtMs: 1_799_000_000_000,
  updatedAtMs: 1_799_000_000_000,
  ...overrides,
});

describe('challenge-presentation helpers', () => {
  it('keeps Admin Instant Competitions open for registration within 24 hours of start until closing', () => {
    const now = 1_800_000_000_000;
    const instantQuiz = baseQuiz({
      competitionMode: 'ADMIN_INSTANT_COMPETITION',
      status: 'REGISTRATION_OPEN',
      startTimeMs: now + 10 * 60_000,
      registrationDeadlineMs: now + 6 * 60 * 60_000,
      instantCompetition: {
        closingTimeMs: now + 6 * 60 * 60_000,
        zeroModeratorReviewAcknowledged: true,
        publishedAtMs: now - 60_000,
        publishedBy: 'admin-1',
      },
    });
    expect(isChallengeRegistrationOpen(instantQuiz, now)).toBe(true);
    expect(isChallengeLiveNow(instantQuiz, now)).toBe(false);
    expect(getChallengeTimingSummary(instantQuiz, now)).toBe('Starts in 10m');

    const afterStart = now + 15 * 60_000;
    expect(isChallengeLiveNow(instantQuiz, afterStart)).toBe(true);
    expect(getChallengeTimingSummary(instantQuiz, afterStart)).toContain('Live now · closes in');
  });

  it('enforces the 24-hour pre-start cutoff for standard challenges', () => {
    const now = 1_800_000_000_000;
    const standardClosed = baseQuiz({
      startTimeMs: now + 12 * 60 * 60_000,
      registrationDeadlineMs: now + 12 * 60 * 60_000,
    });
    expect(isChallengeRegistrationOpen(standardClosed, now)).toBe(false);
    expect(getChallengeTimingSummary(standardClosed, now)).toBe('Registration closed');

    const standardOpen = baseQuiz({
      startTimeMs: now + 48 * 60 * 60_000,
      registrationDeadlineMs: now + 24 * 60 * 60_000,
    });
    expect(isChallengeRegistrationOpen(standardOpen, now)).toBe(true);
    expect(getChallengeTimingSummary(standardOpen, now)).toBe('Registration closes in 1d');
  });

  it('formats relative countdowns and sitting durations cleanly', () => {
    const now = 1_800_000_000_000;
    expect(formatRelativeCountdown(now + 30_000, now)).toBe('under 1m');
    expect(formatRelativeCountdown(now + 95 * 60_000, now)).toBe('1h 35m');
    expect(formatRelativeCountdown(now + (2 * 24 + 3) * 60 * 60_000, now)).toBe('2d 3h');
    expect(formatSittingDuration(15, 20)).toBe('~5 min');
    expect(formatSittingDuration(2, 20)).toBe('40 sec');
  });

  it('prioritizes registered live challenges first in recommended discovery sort', () => {
    const now = 1_800_000_000_000;
    const finalized = baseQuiz({ id: 'finalized', status: 'RESULTS_FINALIZED', registeredCount: 200 });
    const open = baseQuiz({
      id: 'open',
      status: 'REGISTRATION_OPEN',
      startTimeMs: now + 48 * 60 * 60_000,
      registrationDeadlineMs: now + 24 * 60 * 60_000,
      registeredCount: 10,
    });
    const liveUnregistered = baseQuiz({ id: 'live-unreg', status: 'LIVE', startTimeMs: now - 5_000, registeredCount: 80 });
    const liveRegistered = baseQuiz({ id: 'live-reg', status: 'LIVE', startTimeMs: now - 10_000, registeredCount: 5 });

    const recommended = sortDiscoveryQuizzes(
      [finalized, open, liveUnregistered, liveRegistered],
      'RECOMMENDED',
      now,
      new Set(['live-reg']),
    );
    expect(recommended.map((q) => q.id)).toEqual(['live-reg', 'live-unreg', 'open', 'finalized']);

    const mostJoined = sortDiscoveryQuizzes([finalized, open, liveUnregistered, liveRegistered], 'MOST_JOINED', now);
    expect(mostJoined.map((q) => q.id)).toEqual(['finalized', 'live-unreg', 'open', 'live-reg']);
  });
});
