import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildCoachContext, coachModeInstruction, validateCoachRequest } from "./coach-contract.js";

describe("UPSHIFT Coach request and context boundaries", () => {
  it("accepts a supported mode with explicit context permissions", () => {
    const result = validateCoachRequest({ mode: "plan", message: "Help me choose a realistic next step.", context: { advancement: true, learning: false, build: false } });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.mode, "plan");
      assert.deepEqual(result.value.context, { advancement: true, learning: false, build: false });
    }
  });

  it("rejects unknown modes, extra fields and implicit permissions", () => {
    assert.equal(validateCoachRequest({ mode: "execute", message: "Do it", context: { advancement: false, learning: false, build: false } }).ok, false);
    assert.equal(validateCoachRequest({ mode: "ask", message: "Help", context: { advancement: false, learning: false, build: false }, uid: "forged" }).ok, false);
    assert.equal(validateCoachRequest({ mode: "ask", message: "Help", context: { advancement: false, learning: false } }).ok, false);
  });

  it("rejects empty and oversized messages", () => {
    assert.equal(validateCoachRequest({ mode: "ask", message: " ", context: { advancement: false, learning: false, build: false } }).ok, false);
    assert.equal(validateCoachRequest({ mode: "ask", message: "x".repeat(4001), context: { advancement: false, learning: false, build: false } }).ok, false);
  });

  it("omits every private workspace category when consent is off", () => {
    const context = buildCoachContext({
      consent: { advancement: false, learning: false, build: false },
      advancement: { profile: null, primaryGoal: null, approvedPlan: null, nextAction: null, recommendation: null },
      learning: [{
        id: "private-lesson", title: "Private lesson", summary: "Private summary", estimatedMinutes: 5,
        objective: "Private objective", sections: [], exercise: { prompt: "", deliverable: "" },
        progress: "completed", startedAtMs: null, completedAtMs: null, currentSlideIndex: 0,
      }],
      opportunities: [{
        id: "private-opportunity", uid: "private-uid", title: "Private build", audience: "Private audience",
        problem: "Private problem", desiredOutcome: "Private outcome", status: "draft", createdAtMs: 1, updatedAtMs: 1,
      }],
    });
    assert.deepEqual(context, {});
  });

  it("defines distinct instructions for Ask, Plan, Learn and Review", () => {
    for (const mode of ["ask", "plan", "learn", "review"] as const) {
      assert.ok(coachModeInstruction(mode).toUpperCase().includes(mode.toUpperCase()));
    }
  });
});
