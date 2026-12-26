import assert from "node:assert/strict";
import test from "node:test";
import {
  FAIRPLAY_DISQUALIFICATION_APPEAL_WINDOW_MS,
  buildFairPlayAppealId,
  validateFairPlayAppealDecision,
  validateFairPlayAppealSubmission,
} from "./fairplay-appeals.js";

test("accepts an eligible finalized disqualification appeal within the 7-day window with opaque evidence refs", () => {
  const now = Date.UTC(2026, 11, 20, 12, 0, 0);
  const result = validateFairPlayAppealSubmission({
    attemptId: "att-101",
    participantId: "user-1",
    actorId: "user-1",
    completionStatus: "DISQUALIFIED",
    fairPlayStatus: "DISQUALIFIED_BY_MODERATOR",
    resultFinalized: true,
    originalDecisionBy: "mod-1",
    disqualifiedAtMs: now - 2 * 24 * 60 * 60 * 1000,
    reason: "My mobile browser briefly suspended due to a cellular handoff during question 4; timing logs confirm steady response latency.",
    evidenceReferences: ["EV-2026-101", "EV-2026-101", "TICKET_8842"],
    alreadyAppealed: false,
    nowMs: now,
  });

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.deepEqual(result.evidenceReferences, ["EV-2026-101", "TICKET_8842"]);
    assert.equal(result.deadlineAtMs, result.disqualifiedAtMs + FAIRPLAY_DISQUALIFICATION_APPEAL_WINDOW_MS);
  }
  assert.equal(buildFairPlayAppealId("att-101"), "fpa_att-101");
});

test("rejects expired, duplicate, non-disqualified, unauthorized, and URL-bearing evidence appeals", () => {
  const now = Date.UTC(2026, 11, 20, 12, 0, 0);
  const base = {
    attemptId: "att-102",
    participantId: "user-1",
    actorId: "user-1",
    completionStatus: "DISQUALIFIED",
    fairPlayStatus: "DISQUALIFIED_BY_MODERATOR",
    resultFinalized: true,
    originalDecisionBy: "mod-1",
    disqualifiedAtMs: now - 1000,
    reason: "Requesting an independent review of the disqualification decision based on recorded timing telemetry.",
    evidenceReferences: ["REF-01"],
    alreadyAppealed: false,
    nowMs: now,
  };

  // Expired window
  const expired = validateFairPlayAppealSubmission({
    ...base,
    disqualifiedAtMs: now - FAIRPLAY_DISQUALIFICATION_APPEAL_WINDOW_MS - 1,
  });
  assert.equal(expired.ok, false);
  if (!expired.ok) assert.equal(expired.code, "FAIRPLAY_APPEAL_EXPIRED");

  // Duplicate appeal
  const duplicate = validateFairPlayAppealSubmission({ ...base, alreadyAppealed: true });
  assert.equal(duplicate.ok, false);
  if (!duplicate.ok) assert.equal(duplicate.code, "FAIRPLAY_APPEAL_ALREADY_EXISTS");

  // Wrong participant
  const wrongActor = validateFairPlayAppealSubmission({ ...base, actorId: "user-2" });
  assert.equal(wrongActor.ok, false);
  if (!wrongActor.ok) assert.equal(wrongActor.status, 404);

  // Not disqualified
  const verified = validateFairPlayAppealSubmission({
    ...base,
    completionStatus: "VERIFIED",
    fairPlayStatus: "CLEARED_BY_MODERATOR",
  });
  assert.equal(verified.ok, false);
  if (!verified.ok) assert.equal(verified.code, "FAIRPLAY_APPEAL_NOT_ELIGIBLE");

  // Unsafe URL in evidence references
  const urlEvidence = validateFairPlayAppealSubmission({
    ...base,
    evidenceReferences: ["https://evil.example/payload.png"],
  });
  assert.equal(urlEvidence.ok, false);
  if (!urlEvidence.ok) assert.equal(urlEvidence.code, "INVALID_EVIDENCE_REFERENCE");

  // Too many evidence references
  const tooMany = validateFairPlayAppealSubmission({
    ...base,
    evidenceReferences: ["REF-1", "REF-2", "REF-3", "REF-4", "REF-5", "REF-6"],
  });
  assert.equal(tooMany.ok, false);
  if (!tooMany.ok) assert.equal(tooMany.code, "INVALID_EVIDENCE_REFERENCE");
});

test("enforces independent reviewer conflict-of-interest, immutability, and explicit non-mutating correction procedure", () => {
  const base = {
    attemptId: "att-200",
    currentStatus: "SUBMITTED",
    alreadyDecided: false,
    actorId: "mod-independent",
    actorIsPlatformModerator: true,
    participantId: "user-1",
    creatorId: "creator-1",
    reviewerId: "reviewer-1",
    originalDecisionBy: "mod-original",
    outcome: "OVERTURNED_CORRECTION_REQUIRED",
    reason: "Independent review confirmed network jitter accounted for the timing gap; manual addendum required.",
  };

  // Independent moderator succeeds and produces non-mutating correction procedure
  const valid = validateFairPlayAppealDecision(base);
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.outcome, "OVERTURNED_CORRECTION_REQUIRED");
    assert.equal(valid.correctionProcedure.required, true);
    assert.equal(valid.correctionProcedure.status, "MANUAL_CORRECTION_REQUIRED");
    assert.equal(valid.correctionProcedure.mutatedFinalizedResult, false);
    assert.equal(valid.correctionProcedure.mutatedFinancialLedger, false);
  }

  // Conflict of interest: original moderator cannot review own disqualification
  const sameModerator = validateFairPlayAppealDecision({ ...base, actorId: "mod-original" });
  assert.equal(sameModerator.ok, false);
  if (!sameModerator.ok) {
    assert.equal(sameModerator.status, 403);
    assert.equal(sameModerator.code, "FAIRPLAY_APPEAL_REVIEW_CONFLICT");
  }

  // Conflict of interest: creator, assigned reviewer, or participant blocked
  for (const conflicted of ["creator-1", "reviewer-1", "user-1"]) {
    const res = validateFairPlayAppealDecision({ ...base, actorId: conflicted });
    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.code, "FAIRPLAY_APPEAL_REVIEW_CONFLICT");
  }

  // Non-moderator blocked
  const nonMod = validateFairPlayAppealDecision({ ...base, actorIsPlatformModerator: false });
  assert.equal(nonMod.ok, false);
  if (!nonMod.ok) assert.equal(nonMod.status, 403);

  // Duplicate / immutable decision rejected
  const repeat = validateFairPlayAppealDecision({ ...base, currentStatus: "UPHELD", alreadyDecided: true });
  assert.equal(repeat.ok, false);
  if (!repeat.ok) {
    assert.equal(repeat.status, 409);
    assert.equal(repeat.code, "FAIRPLAY_APPEAL_ALREADY_DECIDED");
  }
});
