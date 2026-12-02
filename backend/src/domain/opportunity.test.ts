import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  validateArtifactReview, validateMarketFeedback, validateMarketTest, validateOfferVersion,
  validateOpportunityBrief, validateOpportunityStatus, validateResearchEvidence, validateSampleArtifact,
} from "./opportunity.js";
const offer = () => ({
  buyer: "Independent community pharmacy owner", problem: "Stock and expiry exposure is difficult to see early.",
  outcome: "A clear baseline and prioritised action plan.", scope: "Review consented SKU-level inventory and sales data.",
  exclusions: ["No patient-level data", "No live inventory changes"], deliverables: ["Baseline report", "30-day action plan"],
  method: "Data review, exception analysis and a findings session.", timeframe: "Two weeks", capacity: "One pharmacy at a time",
  pricingHypothesis: { basis: "To be tested with buyers", assumptions: ["Scope and data quality affect effort"] },
  proofReferences: ["work-sample-1"],
});
describe("UPSHIFT opportunity domain", () => {
  it("validates opportunity briefs and rejects system fields", () => {
    const valid = validateOpportunityBrief({ title: "Pharmacy stock reliability sprint", audience: "Independent community pharmacy owners", problem: "Expiry and replenishment risks are hard to prioritise.", desiredOutcome: "A reliable baseline and action plan.", linkedGoalId: "goal_123" });
    assert.equal(valid.ok, true);
    assert.equal(validateOpportunityBrief({ title: "x", audience: "x", problem: "short", desiredOutcome: "short", uid: "attacker" }).ok, false);
  });
  it("accepts only known opportunity states", () => {
    assert.equal(validateOpportunityStatus("researching").ok, true); assert.equal(validateOpportunityStatus("won").ok, false);
  });
  it("requires provenance, capture time, findings and limitations for research", () => {
    assert.equal(validateResearchEvidence({ sourceType: "customer_interview", title: "Owner interview 01", capturedAtMs: 1000, summary: "The owner described recurring expiry review challenges.", findings: ["Expiry checks are manual"], limitations: ["One interview only"] }).ok, true);
    assert.equal(validateResearchEvidence({ sourceType: "public_url", title: "Web source", capturedAtMs: 1000, sourceUrl: "javascript:alert(1)", summary: "A summary of the source.", findings: ["A finding"], limitations: [] }).ok, false);
  });
  it("requires a complete offer and explicit pricing assumptions", () => {
    assert.equal(validateOfferVersion(offer()).ok, true);
    assert.equal(validateOfferVersion({ ...offer(), pricingHypothesis: { basis: "Market guess", assumptions: [], amountMinor: 1000 } }).ok, false);
    assert.equal(validateOfferVersion({ ...offer(), unsupportedPromise: "Guaranteed savings" }).ok, false);
  });
  it("accepts bounded private sample content and rejects invalid payloads", () => {
    assert.equal(validateSampleArtifact({ offerVersionId: "offer_1", title: "Sample stock analysis", kind: "sample", summary: "A synthetic example report using invented data.", content: "A sample report with synthetic inventory rows and a short analysis.", evidenceReferences: ["research_1"] }).ok, true);
    assert.equal(validateSampleArtifact({ offerVersionId: "offer_1", title: "Sample stock analysis", kind: "sample", summary: "A synthetic example report using invented data.", content: "A sample report with synthetic inventory rows and a short analysis.", evidenceReferences: [] }).ok, false);
  });
  it("requires review criteria and records unsupported claims", () => {
    assert.equal(validateArtifactReview({ artifactId: "artifact_1", offerVersionId: "offer_1", reviewerMode: "self", decision: "changes_requested", summary: "The outcome claim needs stronger evidence.", criteria: [{ name: "Evidence", result: "needs_work", notes: "Only one interview is recorded." }], unsupportedClaims: ["Guaranteed 30% expiry reduction"] }).ok, true);
    assert.equal(validateArtifactReview({ artifactId: "artifact_1", offerVersionId: "offer_1", reviewerMode: "peer", decision: "accepted", summary: "Reviewed.", criteria: [{ name: "Evidence", result: "pass", notes: "" }], unsupportedClaims: [] }).ok, false);
  });
  it("requires a bounded market-test hypothesis and a valid schedule", () => {
    assert.equal(validateMarketTest({ offerVersionId: "offer_1", hypothesis: "Owners will agree to review a sample report.", audience: "Independent pharmacy owners", channel: "direct_conversation", plannedStartAtMs: 1000, plannedEndAtMs: 2000, successSignal: "At least three review conversations" }).ok, true);
    assert.equal(validateMarketTest({ offerVersionId: "offer_1", hypothesis: "Test", audience: "Owners", channel: "direct_conversation", plannedStartAtMs: 2000, plannedEndAtMs: 1000, successSignal: "A response" }).ok, false);
  });
  it("records market feedback as user-entered evidence rather than inferred revenue", () => {
    assert.equal(validateMarketFeedback({ feedbackType: "paid_commitment", summary: "Buyer agreed to a paid pilot, pending written confirmation.", collectedAtMs: 1000, evidenceReferences: ["meeting-note-1"] }).ok, true);
    assert.equal(validateMarketFeedback({ feedbackType: "paid_commitment", summary: "Buyer agreed.", collectedAtMs: -1, evidenceReferences: [] }).ok, false);
  });
});
