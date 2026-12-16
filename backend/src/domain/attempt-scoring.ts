export interface AttemptAnswer {
  questionId: string;
  selectedOptionIndex: number;
  responseMs: number;
  timedOut: boolean;
}

export interface AttemptAnswerKey {
  questionId: string;
  correctOptionIndex: number;
}

export interface AttemptScoringConfig {
  pointsPerCorrect: number;
  negativeMarking: number;
}

export interface AttemptScore {
  score: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  totalResponseMs: number;
}

export function calculateAttemptScore(
  questionIds: string[],
  answers: AttemptAnswer[],
  answerKeys: AttemptAnswerKey[],
  config: AttemptScoringConfig,
): AttemptScore {
  const answerMap = new Map<string, AttemptAnswer>();
  for (const answer of answers) {
    if (!answerMap.has(answer.questionId)) answerMap.set(answer.questionId, answer);
  }
  const keyMap = new Map(answerKeys.map((key) => [key.questionId, key]));
  let score = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let unansweredCount = 0;
  let totalResponseMs = 0;

  for (const questionId of questionIds) {
    const answer = answerMap.get(questionId);
    const key = keyMap.get(questionId);
    if (!answer || !key || answer.timedOut || answer.selectedOptionIndex < 0) {
      unansweredCount += 1;
      continue;
    }
    totalResponseMs += Math.max(0, Math.trunc(answer.responseMs));
    if (answer.selectedOptionIndex === key.correctOptionIndex) {
      correctCount += 1;
      score += config.pointsPerCorrect;
    } else {
      incorrectCount += 1;
      score -= config.negativeMarking;
    }
  }

  return {
    score: Math.max(0, score),
    correctCount,
    incorrectCount,
    unansweredCount,
    totalResponseMs,
  };
}
