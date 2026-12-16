import type {
  FairPlayAttemptTelemetry,
  FairPlayReviewCase,
  QuizQuestionPublic,
} from '../types/domain';

/**
 * Deterministic seeded PRNG (Mulberry32) for reproducible per-session
 * question and option randomization without external dependencies.
 */
function createSeededRng(seedString: string): () => number {
  let h = 1779033703 ^ seedString.length;
  for (let i = 0; i < seedString.length; i++) {
    h = Math.imul(h ^ seedString.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

export function deterministicShuffle<T>(items: readonly T[], seed: string): T[] {
  const copy = [...items];
  const rand = createSeededRng(seed);
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export interface ShuffledQuestionOptionMapping {
  question: QuizQuestionPublic;
  /** Maps displayed option index -> original option index stored in QuizAnswerKey */
  displayToOriginalIndex: number[];
}

export function buildFairPlaySessionQuestions(
  questions: QuizQuestionPublic[],
  attemptId: string,
  userId: string
): ShuffledQuestionOptionMapping[] {
  const orderedQuestions = deterministicShuffle(questions, `${attemptId}:${userId}:questions`);

  return orderedQuestions.map((q) => {
    const indexOrder = deterministicShuffle(
      q.options.map((_, idx) => idx),
      `${attemptId}:${userId}:${q.id}:options`
    );

    return {
      question: {
        ...q,
        options: indexOrder.map((origIdx) => q.options[origIdx]),
      },
      displayToOriginalIndex: indexOrder,
    };
  });
}

/**
 * Evaluates proportionate FairPlay integrity signals for human moderator review.
 * Never auto-disqualifies solely for focus loss and never claims 100% AI detection.
 */
export function evaluateFairPlayRisk(telemetry: FairPlayAttemptTelemetry): FairPlayReviewCase {
  const signals: string[] = [];
  let riskScore = 0;

  if (telemetry.duplicateSessionDetected) {
    riskScore += 40;
    signals.push('Concurrent active session detected for the same participant account.');
  }

  const focusCount = telemetry.focusLossEvents.length;
  if (focusCount >= 3) {
    riskScore += Math.min(30, focusCount * 7);
    signals.push(`Repeated browser focus-loss events recorded (${focusCount} times during timed window).`);
  } else if (focusCount > 0) {
    riskScore += focusCount * 4;
    signals.push(`${focusCount} minor focus-loss event(s) logged (within normal tolerance).`);
  }

  const answered = telemetry.answers.filter((a) => !a.timedOut && a.selectedOptionIndex >= 0);
  if (answered.length >= 3) {
    const ultraFastCount = answered.filter((a) => a.responseMs > 0 && a.responseMs < 650).length;
    if (ultraFastCount >= Math.ceil(answered.length * 0.6)) {
      riskScore += 28;
      signals.push(`Unusually rapid response cluster (${ultraFastCount}/${answered.length} answers under 650ms).`);
    }

    const avgMs = answered.reduce((acc, a) => acc + a.responseMs, 0) / answered.length;
    const variance =
      answered.reduce((acc, a) => acc + Math.pow(a.responseMs - avgMs, 2), 0) / answered.length;
    if (Math.sqrt(variance) < 90 && answered.length >= 4) {
      riskScore += 18;
      signals.push('Highly uniform inter-response timing cadence observed across questions.');
    }
  }

  const clampedScore = Math.min(100, riskScore);
  const flagged = clampedScore >= 35 || telemetry.duplicateSessionDetected;

  return {
    attemptId: telemetry.attemptId,
    quizId: telemetry.quizId,
    userId: telemetry.userId,
    userName: telemetry.userName,
    riskScore: clampedScore,
    signals: signals.length > 0 ? signals : ['No anomalous session signals recorded.'],
    status: flagged ? 'FLAGGED_FOR_REVIEW' : 'CLEAR',
  };
}
