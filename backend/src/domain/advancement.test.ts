import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  calculateProfileCompleteness,
  isValidActionTransition,
  isValidAdvancementTransition,
  isValidMilestoneTransition,
  validateAdvancementActionInput,
  validateAdvancementGoalInput,
  validateAdvancementGoalPatch,
  validateAdvancementPlanInput,
  validateAdvancementProfileInput,
  validateEvidenceReferences,
} from "./advancement.js";

describe("UPSHIFT advancement profile validation", () => {
  it("accepts a small, user-supplied professional context", () => {
    const result = validateAdvancementProfileInput({
      professionalIdentity: { profession: "Pharmacist", role: "Community pharmacist", industry: "Healthcare" },
      selfReportedSkills: ["Inventory analysis", "Patient counselling"],
      interests: ["Operations"],
      ambitions: ["Package an advisory service"],
      availableTime: "Five hours per week",
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.value.professionalIdentity.profession, "Pharmacist");
    assert.deepEqual(result.value.selfReportedSkills, ["Inventory analysis", "Patient counselling"]);
    assert.equal(calculateProfileCompleteness(result.value), 100);
  });

  it("defaults optional profile lists and excludes server-managed fields", () => {
    const result = validateAdvancementProfileInput({});
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.deepEqual(result.value.selfReportedSkills, []);
    assert.deepEqual(result.value.communicationPreferences, []);
    assert.equal("uid" in result.value, false);
    assert.equal("verifiedCapabilities" in result.value, false);
  });

  it("rejects owner, completeness and verified-capability fields from the client", () => {
    assert.equal(validateAdvancementProfileInput({ uid: "another-user" }).ok, false);
    assert.equal(validateAdvancementProfileInput({ profileCompleteness: 100 }).ok, false);
    assert.equal(validateAdvancementProfileInput({ verifiedCapabilities: [{ sourceSystem: "quizare" }] }).ok, false);
  });

  it("rejects malformed and oversized user-supplied profile values", () => {
    assert.equal(validateAdvancementProfileInput(null).ok, false);
    assert.equal(validateAdvancementProfileInput({ selfReportedSkills: ["x".repeat(101)] }).ok, false);
    assert.equal(validateAdvancementProfileInput({ interests: Array(31).fill("Interest") }).ok, false);
    assert.equal(validateAdvancementProfileInput({ professionalIdentity: { profession: "x".repeat(101) } }).ok, false);
  });
});

describe("UPSHIFT advancement goal validation", () => {
  const validGoal = () => ({
    title: "Package a stock reliability advisory sprint",
    description: "Develop and validate a scoped service for independent pharmacy operators.",
    category: "Professional opportunity",
    desiredOutcome: "Complete one buyer-led market test of a reviewed service offer.",
    baseline: "No packaged offer",
    target: "One market-testable offer",
    measurementMethod: "Record the buyer response and evidence from the test",
    targetDate: "2027-02-28",
    constraints: ["Five hours per week"],
    priority: "high",
  });

  it("accepts a measurable draft goal", () => {
    const result = validateAdvancementGoalInput(validGoal());
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.value.priority, "high");
    assert.equal(result.value.targetDate, "2027-02-28");
  });

  it("does not accept client-owned status, uid, source or activation flags", () => {
    assert.equal(validateAdvancementGoalInput({ ...validGoal(), uid: "other" }).ok, false);
    assert.equal(validateAdvancementGoalInput({ ...validGoal(), status: "active" }).ok, false);
    assert.equal(validateAdvancementGoalInput({ ...validGoal(), source: "coach_proposed" }).ok, false);
    assert.equal(validateAdvancementGoalInput({ ...validGoal(), isPrimary: true }).ok, false);
  });

  it("rejects invalid dates, enums and overlong fields", () => {
    assert.equal(validateAdvancementGoalInput({ ...validGoal(), targetDate: "2027-02-30" }).ok, false);
    assert.equal(validateAdvancementGoalInput({ ...validGoal(), priority: "urgent" }).ok, false);
    assert.equal(validateAdvancementGoalInput({ ...validGoal(), title: "x" }).ok, false);
  });

  it("allows only explicit editable fields in a goal patch", () => {
    const result = validateAdvancementGoalPatch({ title: "A revised goal", targetDate: null, baseline: "" });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.value.title, "A revised goal");
    assert.equal(result.value.targetDate, null);
    assert.equal(result.value.baseline, undefined);
    assert.equal(validateAdvancementGoalPatch({ status: "achieved" }).ok, false);
    assert.equal(validateAdvancementGoalPatch({}).ok, false);
  });
});

describe("UPSHIFT plan and action validation", () => {
  it("accepts plan drafts without approval or version metadata", () => {
    const result = validateAdvancementPlanInput({
      strategySummary: "Interview target buyers, confirm the most costly problem, and test a scoped offer.",
      assumptions: ["The buyer recognises the problem", "A short advisory sprint is deliverable"],
      milestones: [{ title: "Buyer discovery", successCriteria: "Complete five documented buyer interviews", dueDate: "2027-01-15" }],
      weeklyFocus: ["Buyer interviews", "Offer scope"],
      recommendedLearningRefs: ["lesson:buyer-discovery"],
      recommendedProjectRefs: [],
      recommendedChallengeRefs: [],
    });
    assert.equal(result.ok, true);
    assert.equal(validateAdvancementPlanInput({ strategySummary: "A sufficiently detailed strategy.", approvalStatus: "approved" }).ok, false);
  });

  it("accepts an action only when linked to a goal and plan version", () => {
    const result = validateAdvancementActionInput({
      goalId: "goal_123",
      planId: "plan_123",
      title: "Prepare the interview guide",
      description: "Draft five neutral questions for independent community pharmacy operators.",
      actionType: "research",
      linkedResource: { sourceSystem: "quizare", resourceType: "lesson", resourceId: "lesson_123" },
      scheduledDate: "2027-01-05",
    });
    assert.equal(result.ok, true);
    assert.equal(validateAdvancementActionInput({ goalId: "g", planId: "p", title: "x", description: "x", actionType: "send_email" }).ok, false);
    assert.equal(validateAdvancementActionInput({ goalId: "g", planId: "p", title: "Valid title", description: "Valid description", actionType: "research", status: "completed" }).ok, false);
  });

  it("validates evidence as references rather than copied source content", () => {
    const result = validateEvidenceReferences([{ sourceSystem: "quizare", resourceType: "challenge_result", resourceId: "result_123", label: "Verified result" }]);
    assert.equal(result.ok, true);
    if (result.ok) assert.equal(result.value[0]?.provenance, "user_reported");
    assert.equal(validateEvidenceReferences([{ sourceSystem: "quizare", resourceType: "result", resourceId: "r", payload: { score: 100 } }]).ok, false);
    assert.equal(validateEvidenceReferences([{ sourceSystem: "quizare", resourceType: "result", resourceId: "r", provenance: "independently_verified" }]).ok, false);
    assert.deepEqual(validateEvidenceReferences(undefined), { ok: true, value: [] });
  });
});

describe("UPSHIFT lifecycle transition rules", () => {
  it("allows only deliberate advancement goal transitions", () => {
    assert.equal(isValidAdvancementTransition("draft", "active"), true);
    assert.equal(isValidAdvancementTransition("active", "paused"), true);
    assert.equal(isValidAdvancementTransition("paused", "active"), true);
    assert.equal(isValidAdvancementTransition("active", "achieved"), true);
    assert.equal(isValidAdvancementTransition("achieved", "active"), false);
    assert.equal(isValidAdvancementTransition("abandoned", "active"), false);
    assert.equal(isValidAdvancementTransition("draft", "achieved"), false);
  });


  it("allows only current-plan milestone transitions", () => {
    assert.equal(isValidMilestoneTransition("not_started", "in_progress"), true);
    assert.equal(isValidMilestoneTransition("not_started", "achieved"), true);
    assert.equal(isValidMilestoneTransition("in_progress", "achieved"), true);
    assert.equal(isValidMilestoneTransition("achieved", "in_progress"), false);
    assert.equal(isValidMilestoneTransition("superseded", "achieved"), false);
  });

  it("requires actions to be accepted before they can start or finish", () => {
    assert.equal(isValidActionTransition("suggested", "accepted"), true);
    assert.equal(isValidActionTransition("suggested", "completed"), false);
    assert.equal(isValidActionTransition("accepted", "in_progress"), true);
    assert.equal(isValidActionTransition("in_progress", "completed"), true);
    assert.equal(isValidActionTransition("completed", "accepted"), false);
    assert.equal(isValidActionTransition("blocked", "accepted"), true);
  });
});
