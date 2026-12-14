import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { calculateMilestoneProgress, calculateProgressionLevel, eligibleProgressionEntries, progressionAwardId, validateProgressionRuleset } from "./progression.js";
const valid = { name: "Beta progression", version: "v1", pointsByEvent: { QUIZ_COMPLETED: 0, QUIZ_WON: 0 }, caps: { perQuizPoints: 100, dailyPoints: 300 }, levels: [{ level: 1, title: "Starter", pointsRequired: 0 }, { level: 2, title: "Contributor", pointsRequired: 100 }, { level: 3, title: "Expert", pointsRequired: 300 }], milestones: [{ id: "first_quiz", title: "First quiz", description: "Complete your first eligible quiz.", event: "QUIZZES_COMPLETED", threshold: 1 }] };
describe("progression domain", () => {
  it("accepts an explicit zero-value draft ruleset", () => { const result = validateProgressionRuleset(valid); assert.equal(result.ok, true); });
  it("rejects unsupported event names and invalid values", () => { assert.equal(validateProgressionRuleset({ ...valid, pointsByEvent: { UNKNOWN: 10 } }).ok, false); assert.equal(validateProgressionRuleset({ ...valid, pointsByEvent: { QUIZ_COMPLETED: -1 } }).ok, false); });
  it("requires non-negative anti-farming caps", () => { assert.equal(validateProgressionRuleset({ ...valid, caps: { perQuizPoints: -1, dailyPoints: 100 } }).ok, false); });
  it("requires sequential levels starting at zero with increasing thresholds", () => { assert.equal(validateProgressionRuleset({ ...valid, levels: [{ level: 2, title: "Starter", pointsRequired: 0 }] }).ok, false); assert.equal(validateProgressionRuleset({ ...valid, levels: [{ level: 1, title: "Starter", pointsRequired: 10 }] }).ok, false); });
  it("rejects duplicate milestone IDs", () => { assert.equal(validateProgressionRuleset({ ...valid, milestones: [valid.milestones[0], valid.milestones[0]] }).ok, false); });
  it("calculates level and progress deterministically", () => { assert.deepEqual(calculateProgressionLevel(150, valid.levels), { level: 2, title: "Contributor", pointsRequired: 100, nextLevel: 3, nextLevelPointsRequired: 300, pointsIntoLevel: 50, pointsToNextLevel: 150, progressPercent: 25 }); });
  it("caps progress at the final configured level", () => { const result = calculateProgressionLevel(999, valid.levels); assert.equal(result?.level, 3); assert.equal(result?.nextLevel, null); assert.equal(result?.progressPercent, 100); });
  it("calculates locked and earned milestone progress from authoritative counters", () => {
    const definitions = [
      { id: "first_quiz", title: "First quiz", description: "Complete your first eligible quiz.", event: "QUIZZES_COMPLETED" as const, threshold: 4 },
      { id: "first_win", title: "First win", description: "Win your first eligible quiz.", event: "QUIZZES_WON" as const, threshold: 2 },
    ];
    assert.deepEqual(calculateMilestoneProgress(definitions, { quizzesCompleted: 2, quizzesWon: 1 }, []), [
      { ...definitions[0], currentValue: 2, progressPercent: 50, earned: false },
      { ...definitions[1], currentValue: 1, progressPercent: 50, earned: false },
    ]);
    const earned = calculateMilestoneProgress(definitions, { quizzesCompleted: 4, quizzesWon: 2 }, ["first_quiz"]);
    assert.equal(earned[0]?.earned, true);
    assert.equal(earned[0]?.progressPercent, 100);
    assert.equal(earned[1]?.earned, false);
  });
  it("caps locked milestone progress at one hundred percent", () => {
    const result = calculateMilestoneProgress([{ id: "first_quiz", title: "First quiz", description: "Complete your first eligible quiz.", event: "QUIZZES_COMPLETED", threshold: 1 }], { quizzesCompleted: 9, quizzesWon: 0 }, []);
    assert.equal(result[0]?.progressPercent, 100);
    assert.equal(result[0]?.earned, false);
  });
  it("builds stable event-specific award IDs", () => { assert.equal(progressionAwardId("quiz_1", "user_1", "v1", "QUIZ_COMPLETED"), "award_quiz_1_user_1_v1_QUIZ_COMPLETED"); assert.notEqual(progressionAwardId("quiz_1", "user_1", "v1", "QUIZ_COMPLETED"), progressionAwardId("quiz_1", "user_1", "v1", "QUIZ_WON")); });
});

describe("eligible progression entries", () => {
  it("awards only verified, ranked leaderboard entries", () => {
    const entries = eligibleProgressionEntries([
      { userId: "verified-user", rank: 1, completionStatus: "VERIFIED" },
      { userId: "disqualified-user", rank: 2, completionStatus: "DISQUALIFIED" },
      { userId: "pending-user", rank: 3, completionStatus: "PENDING_VERIFICATION" },
      { userId: "missing-status-user", rank: 4 },
      { userId: "", rank: 5, completionStatus: "VERIFIED" },
      { userId: "invalid-rank-user", rank: 0, completionStatus: "VERIFIED" },
    ]);
    assert.deepEqual(entries.map((entry) => entry.userId), ["verified-user"]);
  });
});
