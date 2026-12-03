import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  transitionPeerReview, validatePeerReviewAssignment, validatePeerReviewSubmission,
  type PeerReviewAssignment,
} from "./artifact-review.js";

const now = 1_800_000_000_000;
const assignment = (): PeerReviewAssignment => ({
  id: "assignment_1", artifactId: "artifact_1", ownerUid: "owner_1", reviewerUid: "reviewer_1",
  expiresAtMs: now + 7 * 24 * 60 * 60 * 1000, consentToLimitedArtifactAccess: true,
  status: "invited", createdAtMs: now, updatedAtMs: now,
});
const submission = () => ({
  decision: "accepted", summary: "The sample is clear and appropriately scoped.",
  criteria: [{ name: "Evidence quality", result: "pass", notes: "Claims are supported." }],
  unsupportedClaims: [],
});

describe("UPSHIFT independent artifact review domain", () => {
  it("requires explicit limited-access consent and a different reviewer", () => {
    const valid = validatePeerReviewAssignment({
      artifactId: "artifact_1", reviewerUid: "reviewer_1",
      expiresAtMs: now + 1000, consentToLimitedArtifactAccess: true,
    }, "owner_1", now);
    assert.equal(valid.ok, true);
    assert.equal(validatePeerReviewAssignment({
      artifactId: "artifact_1", reviewerUid: "owner_1",
      expiresAtMs: now + 1000, consentToLimitedArtifactAccess: true,
    }, "owner_1", now).ok, false);
    assert.equal(validatePeerReviewAssignment({
      artifactId: "artifact_1", reviewerUid: "reviewer_1",
      expiresAtMs: now + 1000, consentToLimitedArtifactAccess: false,
    }, "owner_1", now).ok, false);
  });

  it("bounds invitation expiry to 30 days", () => {
    assert.equal(validatePeerReviewAssignment({
      artifactId: "artifact_1", reviewerUid: "reviewer_1",
      expiresAtMs: now + 31 * 24 * 60 * 60 * 1000, consentToLimitedArtifactAccess: true,
    }, "owner_1", now).ok, false);
  });

  it("rejects owner/system fields from reviewer submissions", () => {
    assert.equal(validatePeerReviewSubmission(submission()).ok, true);
    assert.equal(validatePeerReviewSubmission({ ...submission(), ownerUid: "attacker" }).ok, false);
    assert.equal(validatePeerReviewSubmission({ ...submission(), criteria: [] }).ok, false);
  });

  it("requires the assigned reviewer to accept and submit", () => {
    const current = assignment();
    assert.equal(transitionPeerReview(current, "owner_1", "accept", now).ok, false);
    assert.deepEqual(transitionPeerReview(current, "reviewer_1", "accept", now), { ok: true, value: "accepted" });
    assert.deepEqual(transitionPeerReview({ ...current, status: "accepted" }, "reviewer_1", "submit", now), { ok: true, value: "submitted" });
  });

  it("allows the owner to revoke an outstanding assignment", () => {
    assert.deepEqual(transitionPeerReview(assignment(), "owner_1", "revoke", now), { ok: true, value: "revoked" });
    assert.equal(transitionPeerReview({ ...assignment(), status: "submitted" }, "owner_1", "revoke", now).ok, false);
  });

  it("expires overdue invitations and prevents late submissions", () => {
    const expired = { ...assignment(), expiresAtMs: now - 1 };
    assert.deepEqual(transitionPeerReview(expired, "reviewer_1", "accept", now), { ok: true, value: "expired" });
    const accepted = { ...assignment(), status: "accepted" as const, expiresAtMs: now - 1 };
    assert.equal(transitionPeerReview(accepted, "reviewer_1", "submit", now).ok, false);
  });

  it("does not permit a reviewer to act on another reviewer's assignment", () => {
    assert.equal(transitionPeerReview(assignment(), "reviewer_2", "accept", now).ok, false);
  });
});
