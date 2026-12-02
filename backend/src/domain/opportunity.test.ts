import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  validateArtifactReview,
  validateMarketFeedback,
  validateMarketTest,
  validateOfferVersion,
  validateOpportunityBrief,
  validateOpportunityStatus,
  validateResearchEvidence,
  validateSampleArtifact,
} from "./opportunity.js";

const offer = () => ({
  buyer: "Independent community pharmacy owner",
  problem: "Stock and expiry exposure is difficult to see early.",
  outcome: "A clear baseline and prioritised action plan.",
  scope: "Review consented SKU-level inventory and sales data.",
  exclusions: ["No patient-level data", "No live inventory changes"],
  deliverables: ["Baseline report", "30-day action plan"],
  method: "Data review, exception analysis and a findings session.",
  timeframe: "Two weeks",
  capacity: "One pharmacy at a time",
  pricingHypothesis: { basis: "To be tested with buyers", assumptions: ["Scope and data quality affect effort"] },
  proofReferences: ["work-sample-1"],
});

describe("UPSHIFT opportunity domain", () => {
  it("validates an opportunity brief and rejects owner/system fields", () => {
    const valid = validateOpportunityBrief({
      title: "Pharmacy stock reliability sprint",
      audience: "Independent community pharmacy owners",
      problem: "Expiry and replenishment risks are hard to prioritise.",
      desiredOutcome: "A reliable baseline and action plan.",
      linkedGoalId: "goal_123",
    });
    assert.equal(valid.ok, true);
    assert.equal(validateOpportunityBrief({ ...valid.ok ? valid.value : {}, uid: "attacker" }).ok, false);
    assert.equal(validateOpportunityBrief({ title: "x", audience: "x", problem: "short", desiredOutcome: "short" }).ok, false);
  });

  it("accepts only known opportunity states", () => {
    assert.equal(validateOpportunityStatus("researching").ok, true);
    assert.equal(validateOpportunityStatus("won").ok, false);
  });

  it("requires source provenance, capture time, findings and limitations for research", () => {
    const valid = validateResearchEvidence({
      sourceType: "customer_interview", title: "Owner interview 01", capturedAtMs: 1000,
      summary: "The owner described recurring expiry review challenges.",
      findings: ["Expiry checks are manual"], limitations: ["One interview only"],
    });
    assert.equal(valid.ok, true);
    assert.equal(validateResearchEvidence({
      sourceType: "public_url", title: "Web source", capturedAtMs: 1000,
      sourceUrl: "javascript:alert(1)", summary: "A summary of the source.",
      findings: ["A finding"], limitations: [],
    }).ok, false);
    assert.equal(validateResearchEvidence({
      sourceType: "public_url", title: "Web source", capturedAtMs: 1000,
      summary: "A summary of the source.", findings: ["A finding"], limitations: [],
    }).ok, false);
  });

  it("validates a complete offer and explicit pricing assumptions", () => {
    assert.equal(validateOfferVersion(offer()).ok, true);
    assert.equal(validateOfferVersion({ ...offer(), pricingHypothesis: { basis: "Market guess", assumptions: [], amountMinor: 1000 } }).ok, false);
    assert.equal(validateOfferVersion({ ...offer(), unsupportedPromise: "Guaranteed savings" }).ok, false);
    assert.equal(validateOfferVersion({ ...offer(), deliverables: [] }).ok, false);
  });

  it("accepts only private storage references for sample artifacts", () => {
    const valid = validateSampleArtifact({
      offerVersionId: "offer_1", title: "Sample stock analysis", kind: "sample",
      summary: "A synthetic example report using invented data.",
      storageRef: "users/user_1/upshift/sample-report.pdf", evidenceReferences: ["research_1"],
    });
    assert.equal(valid.ok, true);
    assert.equal(validateSampleArtifact({
      offerVersionId: "offer_1", title: "Sample stock analysis", kind: "sample",
      summary: "A synthetic example report using invented data.",
      storageRef: "https://public.example/report.pdf", evidenceReferences: [],
    }).ok, false);
  });

  it("requires review criteria and records unsupported claims", () => {
    const valid = validateArtifactReview({
      artifactId: "artifact_1", offerVersionId: "offer_1", reviewerMode: "self",
      decision: "changes_requested", summary: "The outcome claim needs stronger evidence.",
      criteria: [{ name: "Evidence", result: "needs_work", notes: "Only one interview is recorded." }],
      unsupportedClaims: ["Guaranteed 30% expiry reduction"],
    });
    assert.equal(valid.ok, true);
    assert.equal(validateArtifactReview({ ...valid.ok ? valid.value : {}, decision: "approved" }).ok, false);
  });

  it("requires a bounded market-test hypothesis and a valid schedule", () => {
    assert.equal(validateMarketTest({
      offerVersionId: "offer_1", hypothesis: "Owners will agree to review a sample report.",
      audience: "Independent pharmacy owners", channel: "direct_conversation",
      plannedStartAtMs: 1000, plannedEndAtMs: 2000, successSignal: "At least three review conversations",
    }).ok, true);
    assert.equal(validateMarketTest({
      offerVersionId: "offer_1", hypothesis: "Test", audience: "Owners", channel: "direct_conversation",
      plannedStartAtMs: 2000, plannedEndAtMs: 1000, successSignal: "A response",
    }).ok, false);
  });

  it("records market feedback as user-entered evidence, not inferred revenue", () => {
    assert.equal(validateMarketFeedback({
      feedbackType: "paid_commitment", summary: "Buyer agreed to a paid pilot, pending written confirmation.",
      collectedAtMs: 1000, evidenceReferences: ["meeting-note-1"],
    }).ok, true);
    assert.equal(validateMarketFeedback({
      feedbackType: "paid_commitment", summary: "Buyer agreed.", collectedAtMs: -1, evidenceReferences: [],
    }).ok, false);
  });
});
