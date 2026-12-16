import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { calculateAttemptScore } from "./attempt-scoring.js";

describe("trusted attempt scoring", () => {
  const keys = [
    { questionId: "q1", correctOptionIndex: 2 },
    { questionId: "q2", correctOptionIndex: 0 },
    { questionId: "q3", correctOptionIndex: 1 },
    { questionId: "q4", correctOptionIndex: 3 },
  ];
  it("scores correct, incorrect, missed and unanswered items deterministically", () => {
    const result = calculateAttemptScore(["q1", "q2", "q3", "q4"], [
      { questionId: "q1", selectedOptionIndex: 2, responseMs: 1800, timedOut: false },
      { questionId: "q2", selectedOptionIndex: 2, responseMs: 2400, timedOut: false },
      { questionId: "q3", selectedOptionIndex: -1, responseMs: 5000, timedOut: true },
    ], keys, { pointsPerCorrect: 10, negativeMarking: 2 });
    assert.deepEqual(result, {
      score: 8, correctCount: 1, incorrectCount: 1, unansweredCount: 2, totalResponseMs: 4200,
    });
  });
  it("ignores duplicate answers after the first accepted answer", () => {
    const result = calculateAttemptScore(["q1"], [
      { questionId: "q1", selectedOptionIndex: 0, responseMs: 1000, timedOut: false },
      { questionId: "q1", selectedOptionIndex: 2, responseMs: 2000, timedOut: false },
    ], keys, { pointsPerCorrect: 5, negativeMarking: 1 });
    assert.equal(result.correctCount, 0);
    assert.equal(result.incorrectCount, 1);
  });
  it("never returns a negative final score", () => {
    const result = calculateAttemptScore(["q1", "q2"], [
      { questionId: "q1", selectedOptionIndex: 0, responseMs: 1000, timedOut: false },
      { questionId: "q2", selectedOptionIndex: 1, responseMs: 1000, timedOut: false },
    ], keys, { pointsPerCorrect: 1, negativeMarking: 5 });
    assert.equal(result.score, 0);
  });
});
