import type {
  LeaderboardEntry,
  ParticipantAnswerRecord,
  PrizeSplit,
  QuizAnswerKey,
  ScoringConfig,
} from '../types/domain';

export interface ParticipantSubmissionInput {
  userId: string;
  userName: string;
  handle: string;
  answers: ParticipantAnswerRecord[];
  completedAtMs: number;
  flaggedForReview?: boolean;
}

export interface ScoreCalculationResult {
  score: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  totalResponseMs: number;
}

export function calculateParticipantScore(
  answers: ParticipantAnswerRecord[],
  answerKeys: QuizAnswerKey[],
  scoringConfig: ScoringConfig
): ScoreCalculationResult {
  const keyMap = new Map(answerKeys.map((k) => [k.questionId, k]));
  const seenQuestions = new Set<string>();

  let score = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let unansweredCount = 0;
  let totalResponseMs = 0;

  for (const answer of answers) {
    // Reject duplicate answers for the same question deterministically
    if (seenQuestions.has(answer.questionId)) {
      continue;
    }
    seenQuestions.add(answer.questionId);

    const key = keyMap.get(answer.questionId);
    if (!key) {
      continue;
    }

    if (answer.timedOut || answer.selectedOptionIndex < 0) {
      unansweredCount += 1;
      continue;
    }

    totalResponseMs += Math.max(0, Math.trunc(answer.responseMs));

    if (answer.selectedOptionIndex === key.correctOptionIndex) {
      correctCount += 1;
      score += scoringConfig.pointsPerCorrect;
    } else {
      incorrectCount += 1;
      score -= scoringConfig.negativeMarking;
    }
  }

  // Account for any unanswered questions not present in answers array
  const missingCount = Math.max(0, answerKeys.length - seenQuestions.size);
  unansweredCount += missingCount;

  return {
    score: Math.max(0, score),
    correctCount,
    incorrectCount,
    unansweredCount,
    totalResponseMs,
  };
}

/**
 * Remainder-safe integer distribution of net prize pool across top 3 positions.
 * Guarantees 1st + 2nd + 3rd === netPrizePoolMinor with zero floating-point error.
 */
export function allocateTopThreePrizesMinor(
  netPrizePoolMinor: number,
  split: PrizeSplit,
  eligibleCount: number
): [number, number, number] {
  const safePool = Math.max(0, Math.trunc(netPrizePoolMinor));
  if (safePool === 0 || eligibleCount <= 0) {
    return [0, 0, 0];
  }

  if (eligibleCount === 1) {
    return [safePool, 0, 0];
  }

  if (eligibleCount === 2) {
    const combinedPct = split.firstPercent + split.secondPercent || 100;
    const first = Math.floor((safePool * split.firstPercent) / combinedPct);
    const second = safePool - first;
    return [first, second, 0];
  }

  const second = Math.floor((safePool * split.secondPercent) / 100);
  const third = Math.floor((safePool * split.thirdPercent) / 100);
  // First place absorbs any indivisible minor-unit remainder so total matches 100%
  const first = safePool - second - third;
  return [first, second, third];
}

export function buildLeaderboard(
  submissions: ParticipantSubmissionInput[],
  answerKeys: QuizAnswerKey[],
  scoringConfig: ScoringConfig,
  netPrizePoolMinor: number,
  prizeSplit: PrizeSplit
): LeaderboardEntry[] {
  const scored = submissions.map((sub) => {
    const calc = calculateParticipantScore(sub.answers, answerKeys, scoringConfig);
    return {
      ...sub,
      ...calc,
    };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (scoringConfig.tieBreakerRule === 'FASTEST_TOTAL_TIME' && a.totalResponseMs !== b.totalResponseMs) {
      return a.totalResponseMs - b.totalResponseMs;
    }
    if (scoringConfig.tieBreakerRule === 'EARLIEST_SUBMISSION' && a.completedAtMs !== b.completedAtMs) {
      return a.completedAtMs - b.completedAtMs;
    }
    if (a.totalResponseMs !== b.totalResponseMs) return a.totalResponseMs - b.totalResponseMs;
    return a.completedAtMs - b.completedAtMs;
  });

  const [firstPrize, secondPrize, thirdPrize] = allocateTopThreePrizesMinor(
    netPrizePoolMinor,
    prizeSplit,
    scored.length
  );

  return scored.map((entry, idx) => {
    const rank = idx + 1;
    const prev = idx > 0 ? scored[idx - 1] : null;
    const next = idx < scored.length - 1 ? scored[idx + 1] : null;

    const unresolvedTieWithNeighbor =
      scoringConfig.tieBreakerRule === 'MODERATOR_REVIEW' &&
      ((prev && prev.score === entry.score) || (next && next.score === entry.score));

    const exactStatTie =
      (prev &&
        prev.score === entry.score &&
        prev.totalResponseMs === entry.totalResponseMs &&
        prev.completedAtMs === entry.completedAtMs) ||
      (next &&
        next.score === entry.score &&
        next.totalResponseMs === entry.totalResponseMs &&
        next.completedAtMs === entry.completedAtMs);

    const completionStatus: LeaderboardEntry['completionStatus'] = entry.flaggedForReview
      ? 'UNDER_REVIEW'
      : unresolvedTieWithNeighbor || exactStatTie
        ? 'NEEDS_TIE_BREAK'
        : 'VERIFIED';

    const prizeAllocationMinor =
      rank === 1 ? firstPrize : rank === 2 ? secondPrize : rank === 3 ? thirdPrize : 0;

    return {
      rank,
      userId: entry.userId,
      userName: entry.userName,
      handle: entry.handle,
      score: entry.score,
      correctCount: entry.correctCount,
      totalQuestions: answerKeys.length,
      totalResponseMs: entry.totalResponseMs,
      completedAtMs: entry.completedAtMs,
      completionStatus,
      prizeAllocationMinor,
    };
  });
}
