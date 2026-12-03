import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateLearningFeedback } from "./learning-feedback.js";

describe("learning feedback validation", () => {
  it("accepts bounded structured feedback", () => {
    const result = validateLearningFeedback({
      rating: 5,
      usefulness: "very_useful",
      confidenceChange: "more_confident",
      nextNeed: "more_examples",
      comment: "The worked example made the process clearer.",
    });
    assert.deepEqual(result, {
      ok: true,
      value: {
        rating: 5,
        usefulness: "very_useful",
        confidenceChange: "more_confident",
        nextNeed: "more_examples",
        comment: "The worked example made the process clearer.",
      },
    });
  });

  it("rejects out-of-range ratings, unknown fields and oversized comments", () => {
    assert.equal(validateLearningFeedback({ rating: 0, usefulness: "very_useful", confidenceChange: "unchanged", nextNeed: "no_follow_up", comment: "" }).ok, false);
    assert.equal(validateLearningFeedback({ rating: 4, usefulness: "very_useful", confidenceChange: "unchanged", nextNeed: "no_follow_up", comment: "", uid: "other" }).ok, false);
    assert.equal(validateLearningFeedback({ rating: 4, usefulness: "very_useful", confidenceChange: "unchanged", nextNeed: "no_follow_up", comment: "x".repeat(1201) }).ok, false);
  });
});
