import assert from "node:assert/strict";
import test from "node:test";
import { aggregateEditorialFeedback, MINIMUM_EDITORIAL_FEEDBACK_COHORT } from "./editorial-feedback-report.js";

const entry = (lessonId: string, rating = 5) => ({
  uid: "private-user-id",
  lessonId,
  feedback: {
    rating,
    usefulness: "very_useful",
    confidenceChange: "more_confident",
    nextNeed: "more_examples",
    comment: "Never expose this text.",
  },
});

test("small feedback cohorts are suppressed without exposing exact counts or comments", () => {
  const report = aggregateEditorialFeedback([entry("lesson-small"), entry("lesson-small", 4)]);
  assert.deepEqual(report, [{
    lessonId: "lesson-small",
    suppressed: true,
    responsesLabel: "Fewer than 10",
  }]);
  assert.equal(JSON.stringify(report).includes("private-user-id"), false);
  assert.equal(JSON.stringify(report).includes("Never expose"), false);
});

test("eligible cohorts expose only lesson-level aggregates, never individual responses", () => {
  const report = aggregateEditorialFeedback(Array.from({ length: 10 }, (_, index) => entry("lesson-large", index === 0 ? 1 : 5)));
  assert.deepEqual(report, [{
    lessonId: "lesson-large",
    suppressed: false,
    responses: 10,
    averageRating: 4.6,
    usefulnessRate: 100,
    confidenceImprovedRate: 100,
  }]);
  assert.equal(JSON.stringify(report).includes("uid"), false);
  assert.equal(JSON.stringify(report).includes("comment"), false);
});

test("invalid feedback rows are ignored and the cohort threshold cannot be lowered below ten", () => {
  assert.deepEqual(aggregateEditorialFeedback([{ lessonId: "bad", feedback: { rating: 99 } }]), []);
  assert.equal(MINIMUM_EDITORIAL_FEEDBACK_COHORT, 10);
  assert.throws(() => aggregateEditorialFeedback([], 2), /between 10 and 1,000/i);
});
