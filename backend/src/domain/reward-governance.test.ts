import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildRewardDisputeDocumentId,
  classifyRewardObligation,
  isIndependentDisputeReviewer,
  isConfirmedQuizRegistrationStatus,
  isIndependentFairPlayAppealReviewer,
  isValidRewardDisputeCursor,
  isValidRewardEvidenceReference,
} from "./reward-governance.js";

describe("reward governance policies", () => {
  it("creates distinct dispute identities for separate attempts and a stable identity for retries", () => {
    const base = { quizId: "quiz_1", submittedBy: "member_1", type: "RESULT" };
    const first = buildRewardDisputeDocumentId({ ...base, attemptId: "attempt_1" });
    const second = buildRewardDisputeDocumentId({ ...base, attemptId: "attempt_2" });
    assert.notEqual(first, second);
    assert.equal(first, buildRewardDisputeDocumentId({ ...base, attemptId: "attempt_1" }));
    assert.notEqual(first, buildRewardDisputeDocumentId({ ...base, appealOf: first }));
  });

  it("requires a reviewer independent from the submitter, creator and assigned reviewer", () => {
    const base = {
      actorId: "admin_2", submittedBy: "member_1", creatorId: "creator_1",
      reviewerId: "reviewer_1", moderatorId: "moderator_1", originalDecisionBy: "original_admin",
    };
    assert.equal(isIndependentDisputeReviewer(base), true);
    assert.equal(isIndependentDisputeReviewer({ ...base, actorId: "member_1" }), false);
    assert.equal(isIndependentDisputeReviewer({ ...base, actorId: "creator_1" }), false);
    assert.equal(isIndependentDisputeReviewer({ ...base, actorId: "moderator_1" }), false);
    assert.equal(isIndependentDisputeReviewer({ ...base, actorId: "reviewer_1" }), false);
    assert.equal(isIndependentDisputeReviewer({ ...base, actorId: "original_admin" }), false);
  });

  it("rejects URLs and paths as evidence references", () => {
    assert.equal(isValidRewardEvidenceReference("provider-case:12345"), true);
    assert.equal(isValidRewardEvidenceReference("evidence_123.pdf"), true);
    assert.equal(isValidRewardEvidenceReference("https://example.com/file"), false);
    assert.equal(isValidRewardEvidenceReference("../private/file"), false);
  });

  it("escalates uncertain provider outcomes immediately without retry guidance", () => {
    const result = classifyRewardObligation({ kind: "PAYOUT", status: "RECONCILIATION_REQUIRED", ageMs: 1000 });
    assert.equal(result?.attention, "RECONCILIATION_REQUIRED");
    assert.match(result?.guidance ?? "", /Do not resubmit/);
  });

  it("keeps confirmed winners awaiting beneficiary verification in the operational queue", () => {
    const result = classifyRewardObligation({ kind: "PAYOUT", status: "AWAITING_BENEFICIARY", ageMs: 60_000 });
    assert.equal(result?.attention, "FOLLOW_UP");
    assert.match(result?.guidance ?? "", /beneficiary verification/);
    const aged = classifyRewardObligation({ kind: "PAYOUT", status: "AWAITING_BENEFICIARY", ageMs: 86_400_000 });
    assert.equal(aged?.attention, "OLDER_THAN_24_HOURS");
    assert.match(aged?.guidance ?? "", /has not completed beneficiary verification/);
  });

  it("distinguishes a verified beneficiary awaiting manual release", () => {
    const result = classifyRewardObligation({ kind: "PAYOUT", status: "AWAITING_ADMIN_RELEASE", ageMs: 60_000 });
    assert.equal(result?.attention, "FOLLOW_UP");
    assert.match(result?.guidance ?? "", /manual/);
  });

  it("escalates reversed payouts for evidence reconciliation", () => {
    const result = classifyRewardObligation({ kind: "PAYOUT", status: "REVERSED", ageMs: 1000 });
    assert.equal(result?.attention, "RECONCILIATION_REQUIRED");
    assert.match(result?.guidance ?? "", /reversed payout/);
  });

  it("uses a transparent 24-hour age indicator rather than claiming settlement SLA", () => {
    assert.equal(classifyRewardObligation({ kind: "REFUND", status: "REFUND_PENDING", ageMs: 86_399_999 })?.attention, "FOLLOW_UP");
    assert.equal(classifyRewardObligation({ kind: "REFUND", status: "REFUND_PENDING", ageMs: 86_400_000 })?.attention, "OLDER_THAN_24_HOURS");
    assert.equal(classifyRewardObligation({ kind: "PAYOUT", status: "PAID", ageMs: 200_000_000 }), null);
  });
});


describe("quiz registration participation policy", () => {
  it("accepts only the existing confirmed registration states", () => {
    assert.equal(isConfirmedQuizRegistrationStatus("FREE_CONFIRMED"), true);
    assert.equal(isConfirmedQuizRegistrationStatus("VERIFIED_PAID"), true);
    for (const status of ["REFUNDED", "PENDING", "PAYMENT_FAILED", "CANCELLED", "", null, undefined]) {
      assert.equal(isConfirmedQuizRegistrationStatus(status), false);
    }
  });
});

describe("reward dispute pagination cursors", () => {
  it("accepts only canonical dispute document identifiers", () => {
    assert.equal(isValidRewardDisputeCursor(`dispute_${"a".repeat(48)}`), true);
    assert.equal(isValidRewardDisputeCursor(""), false);
    assert.equal(isValidRewardDisputeCursor(`dispute_${"g".repeat(48)}`), false);
    assert.equal(isValidRewardDisputeCursor("dispute_short"), false);
    assert.equal(isValidRewardDisputeCursor(null), false);
  });
});

describe("independent FairPlay appeal review", () => {
  const caseDetails = {
    actorId: "moderator_independent",
    creatorId: "creator",
    reviewerId: "assigned_reviewer",
    participantId: "participant",
    originalDecisionBy: "original_moderator",
  };
  it("allows a different platform moderator to decide an appeal", () => {
    assert.equal(isIndependentFairPlayAppealReviewer(caseDetails), true);
  });
  it("blocks the creator, assigned reviewer and original decision-maker", () => {
    assert.equal(isIndependentFairPlayAppealReviewer({ ...caseDetails, actorId: "creator" }), false);
    assert.equal(isIndependentFairPlayAppealReviewer({ ...caseDetails, actorId: "assigned_reviewer" }), false);
    assert.equal(isIndependentFairPlayAppealReviewer({ ...caseDetails, actorId: "participant" }), false);
    assert.equal(isIndependentFairPlayAppealReviewer({ ...caseDetails, actorId: "original_moderator" }), false);
  });
});
