import test from 'node:test';
import assert from 'node:assert/strict';

import {
  validatePrizeSplit,
  validateQuestionWithKey,
  validateQuizDraft,
} from './validation';
import {
  checkRegistrationEligibility,
  computeEnforcedRegistrationDeadline,
  TWENTY_FOUR_HOURS_MS,
} from './registration';
import {
  buildIdempotencyKey,
  calculateFeeBreakdown,
  canTransitionTransaction,
  SandboxPaymentAdapter,
} from './payments';
import {
  allocateTopThreePrizesMinor,
  buildLeaderboard,
  calculateParticipantScore,
} from './scoring';
import {
  buildFairPlaySessionQuestions,
  evaluateFairPlayRisk,
} from './fairplay';
import { canTransitionQuizStatus } from './workflow';

const NOW = 1_800_000_000_000;

test('validation: rejects question timer outside 5-10 seconds and self-appointed reviewer/moderator', () => {
  const result = validateQuizDraft({
    title: 'Clinical Pharmacology Grand Prix',
    description: 'Comprehensive timed challenge covering autonomic and cardiovascular pharmacology.',
    categoryId: 'cat-medical',
    creatorId: 'user-creator',
    reviewerId: 'user-creator',
    moderatorId: 'user-mod',
    startTimeMs: NOW + TWENTY_FOUR_HOURS_MS * 2,
    registrationDeadlineMs: NOW + TWENTY_FOUR_HOURS_MS,
    questionTimerSeconds: 12,
    entryFeeMinor: 100_000,
    questionCount: 20,
    prizeSplit: { firstPercent: 50, secondPercent: 30, thirdPercent: 20 },
    nowMs: NOW,
  });

  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes('independent reviewer')));
  assert.ok(result.errors.some((e) => e.includes('between 5 and 10')));
});

test('validation: accepts valid quiz draft and valid question with source citation', () => {
  const quizResult = validateQuizDraft({
    title: 'Macroeconomic Policy & Central Banking',
    description: 'Timed competition on monetary transmission, inflation targeting, and sovereign debt.',
    categoryId: 'cat-economics',
    creatorId: 'user-creator',
    reviewerId: 'user-reviewer',
    moderatorId: 'user-mod',
    startTimeMs: NOW + TWENTY_FOUR_HOURS_MS * 3,
    registrationDeadlineMs: NOW + TWENTY_FOUR_HOURS_MS * 2,
    questionTimerSeconds: 8,
    entryFeeMinor: 100_000,
    questionCount: 15,
    prizeSplit: { firstPercent: 50, secondPercent: 30, thirdPercent: 20 },
    nowMs: NOW,
  });
  assert.equal(quizResult.valid, true);

  const splitCheck = validatePrizeSplit({ firstPercent: 60, secondPercent: 25, thirdPercent: 15 });
  assert.equal(splitCheck.valid, true);

  const qCheck = validateQuestionWithKey(
    {
      id: 'q1',
      quizId: 'quiz1',
      prompt: 'Which instrument directly sets the interbank overnight corridor floor?',
      options: ['Standing deposit facility', 'Reserve ratio', 'Treasury bill auction', 'Open market sale'],
      difficulty: 'ADVANCED',
      timerSeconds: 8,
      orderIndex: 0,
      categoryTag: 'Monetary Policy',
      includeInPool: true,
    },
    {
      questionId: 'q1',
      quizId: 'quiz1',
      correctOptionIndex: 0,
      explanation: 'Central bank standing deposit facilities establish the interest rate corridor floor.',
      sourceReference: 'IMF Monetary Operations Manual, Ch. 4',
    }
  );
  assert.equal(qCheck.valid, true);
});

test('registration: enforces automatic 24-hour cutoff and rejects duplicates & invalid private invite codes', () => {
  const startTimeMs = NOW + TWENTY_FOUR_HOURS_MS + 60_000;
  const deadline = computeEnforcedRegistrationDeadline(startTimeMs);
  assert.equal(deadline, startTimeMs - TWENTY_FOUR_HOURS_MS);

  // 1 minute before deadline -> allowed
  const beforeCutoff = checkRegistrationEligibility(
    {
      id: 'q-open',
      status: 'REGISTRATION_OPEN',
      visibility: 'PUBLIC',
      startTimeMs,
      registrationDeadlineMs: deadline,
      creatorId: 'host-1',
    },
    'player-1',
    [],
    deadline - 1000
  );
  assert.equal(beforeCutoff.allowed, true);

  // At or past 24h deadline -> rejected
  const afterCutoff = checkRegistrationEligibility(
    {
      id: 'q-open',
      status: 'REGISTRATION_OPEN',
      visibility: 'PUBLIC',
      startTimeMs,
      registrationDeadlineMs: deadline,
      creatorId: 'host-1',
    },
    'player-1',
    [],
    deadline
  );
  assert.equal(afterCutoff.allowed, false);

  // Duplicate registration -> rejected
  const duplicateCheck = checkRegistrationEligibility(
    {
      id: 'q-open',
      status: 'REGISTRATION_OPEN',
      visibility: 'PUBLIC',
      startTimeMs,
      registrationDeadlineMs: deadline,
      creatorId: 'host-1',
    },
    'player-1',
    [{ quizId: 'q-open', userId: 'player-1', paymentStatus: 'SANDBOX_PAID' }],
    deadline - 5000
  );
  assert.equal(duplicateCheck.allowed, false);

  // Private quiz requires invite code
  const privateWrongCode = checkRegistrationEligibility(
    {
      id: 'q-priv',
      status: 'REGISTRATION_OPEN',
      visibility: 'PRIVATE',
      inviteCode: 'MED2026',
      startTimeMs,
      registrationDeadlineMs: deadline,
      creatorId: 'host-1',
    },
    'player-1',
    [],
    deadline - 5000,
    'WRONG'
  );
  assert.equal(privateWrongCode.allowed, false);
});

test('payments: computes exact minor-unit fees and blocks sandbox status in production', () => {
  const fees = calculateFeeBreakdown(100_000, 'NGN', 500, 150); // ₦1,000 entry
  assert.equal(fees.entryFeeMinor, 100_000);
  assert.equal(fees.platformFeeMinor, 5_000); // ₦50 explicit
  assert.equal(fees.processingFeeMinor, 1_500); // ₦15 explicit
  assert.equal(fees.totalParticipantPaysMinor, 101_500);
  assert.equal(fees.netPrizeContributionMinor, 95_000);

  assert.equal(canTransitionTransaction('INITIATED', 'SANDBOX_VERIFIED', 'production'), false);
  assert.equal(canTransitionTransaction('INITIATED', 'SANDBOX_VERIFIED', 'sandbox'), true);

  const adapter = new SandboxPaymentAdapter();
  const tx = adapter.createCheckoutSession({
    quizId: 'quiz-1',
    userId: 'user-1',
    entryFeeMinor: 100_000,
    currency: 'NGN',
    idempotencyKey: buildIdempotencyKey('quiz-1', 'user-1'),
    nowMs: NOW,
  });
  assert.equal(tx.status, 'SANDBOX_VERIFIED');
  assert.equal(tx.totalChargedMinor, 101_500);
});

test('scoring & prize allocation: rejects duplicate answers, resolves ties, and distributes remainder-safe minor units', () => {
  const keys = [
    { questionId: 'q1', quizId: 'qz', correctOptionIndex: 1, explanation: 'e1', sourceReference: 's1' },
    { questionId: 'q2', quizId: 'qz', correctOptionIndex: 2, explanation: 'e2', sourceReference: 's2' },
    { questionId: 'q3', quizId: 'qz', correctOptionIndex: 0, explanation: 'e3', sourceReference: 's3' },
  ];
  const scoringConfig = { pointsPerCorrect: 10, negativeMarking: 0, tieBreakerRule: 'FASTEST_TOTAL_TIME' as const };

  // Duplicate q1 submission should be ignored
  const calc = calculateParticipantScore(
    [
      { questionId: 'q1', selectedOptionIndex: 1, responseMs: 1800, submittedAtMs: NOW, timedOut: false },
      { questionId: 'q1', selectedOptionIndex: 0, responseMs: 1200, submittedAtMs: NOW + 100, timedOut: false },
      { questionId: 'q2', selectedOptionIndex: -1, responseMs: 8000, submittedAtMs: NOW + 8000, timedOut: true },
    ],
    keys,
    scoringConfig
  );
  assert.equal(calc.score, 10);
  assert.equal(calc.correctCount, 1);
  assert.equal(calc.unansweredCount, 2);

  // Odd minor pool (1001 kobo) must sum strictly to 1001
  const [p1, p2, p3] = allocateTopThreePrizesMinor(1001, { firstPercent: 50, secondPercent: 30, thirdPercent: 20 }, 5);
  assert.equal(p1 + p2 + p3, 1001);

  const board = buildLeaderboard(
    [
      {
        userId: 'u-slower',
        userName: 'Ada',
        handle: 'ada',
        completedAtMs: NOW + 20_000,
        answers: [
          { questionId: 'q1', selectedOptionIndex: 1, responseMs: 3000, submittedAtMs: NOW, timedOut: false },
          { questionId: 'q2', selectedOptionIndex: 2, responseMs: 3000, submittedAtMs: NOW, timedOut: false },
        ],
      },
      {
        userId: 'u-faster',
        userName: 'Chinedu',
        handle: 'chinedu',
        completedAtMs: NOW + 15_000,
        answers: [
          { questionId: 'q1', selectedOptionIndex: 1, responseMs: 1500, submittedAtMs: NOW, timedOut: false },
          { questionId: 'q2', selectedOptionIndex: 2, responseMs: 1700, submittedAtMs: NOW, timedOut: false },
        ],
      },
    ],
    keys,
    scoringConfig,
    10_000,
    { firstPercent: 50, secondPercent: 30, thirdPercent: 20 }
  );

  assert.equal(board[0].userId, 'u-faster');
  assert.equal(board[0].rank, 1);
  assert.equal(board[0].prizeAllocationMinor + board[1].prizeAllocationMinor, 10_000);
});

test('fairplay & workflow: seeded shuffle preserves answer mapping, flags risk proportionately, and blocks self-approval', () => {
  const mapped = buildFairPlaySessionQuestions(
    [
      {
        id: 'q1',
        quizId: 'qz',
        prompt: 'What is 2 + 2?',
        options: ['3', '4', '5', '6'],
        difficulty: 'FOUNDATIONAL',
        timerSeconds: 5,
        orderIndex: 0,
        categoryTag: 'Arithmetic',
        includeInPool: true,
      },
    ],
    'attempt-1',
    'user-1'
  );
  const displayedFourIdx = mapped[0].question.options.indexOf('4');
  assert.equal(mapped[0].displayToOriginalIndex[displayedFourIdx], 1);

  // Single focus loss should NOT trigger high risk/auto-disqualification
  const normalCase = evaluateFairPlayRisk({
    attemptId: 'a1',
    quizId: 'qz',
    userId: 'u1',
    userName: 'Test User',
    focusLossEvents: [{ timestampMs: NOW }],
    duplicateSessionDetected: false,
    answers: [{ questionId: 'q1', selectedOptionIndex: 1, responseMs: 2400, submittedAtMs: NOW, timedOut: false }],
    startedAtMs: NOW,
  });
  assert.equal(normalCase.status, 'CLEAR');

  // Repeated focus loss + duplicate session triggers moderator review (not auto-ban)
  const flaggedCase = evaluateFairPlayRisk({
    attemptId: 'a2',
    quizId: 'qz',
    userId: 'u2',
    userName: 'Flagged User',
    focusLossEvents: [{ timestampMs: NOW }, { timestampMs: NOW + 1000 }, { timestampMs: NOW + 2000 }],
    duplicateSessionDetected: true,
    answers: [],
    startedAtMs: NOW,
  });
  assert.equal(flaggedCase.status, 'FLAGGED_FOR_REVIEW');

  // Creator cannot self-approve
  const bypass = canTransitionQuizStatus(
    {
      status: 'SUBMITTED_FOR_REVIEW',
      creatorId: 'c1',
      reviewerId: 'r1',
      moderatorId: 'm1',
      reviewerApproved: false,
      moderatorApproved: false,
    },
    'c1',
    'CREATOR',
    'APPROVED'
  );
  assert.equal(bypass.allowed, false);
});
