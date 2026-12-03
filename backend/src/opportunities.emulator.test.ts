import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { adminAuth, adminDb } from "./firebase.js";
import { OpportunityStore, OpportunityStoreError } from "./repositories/opportunity-store.js";

if (!process.env.FIREBASE_AUTH_EMULATOR_HOST || !process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error("Auth and Firestore emulators are required. Run through npm run test:authz.");
}
const suffix = randomUUID().replace(/-/g, "").slice(0, 14);
const uids: string[] = [];
const collections = ["upshift_opportunities", "upshift_research_evidence", "upshift_offer_versions", "upshift_sample_artifacts", "upshift_artifact_reviews", "upshift_market_tests", "upshift_market_feedback"];
after(async () => {
  for (const collection of collections) for (const uid of uids) {
    const rows = await adminDb.collection(collection).where("uid", "==", uid).get();
    await Promise.all(rows.docs.map((doc) => doc.ref.delete()));
  }
  await Promise.all(uids.map((uid) => adminAuth.deleteUser(uid).catch(() => {})));
});
async function createUser(label: string) {
  const user = await adminAuth.createUser({ email: "opportunity-" + label + "-" + suffix + "@example.test", password: "Opportunity-Test-" + suffix + "!" });
  uids.push(user.uid);
  return user.uid;
}
test("opportunity-to-evidence journey persists owner-scoped research, immutable offers, reviewed artifacts and market feedback", async () => {
  const owner = await createUser("owner"), other = await createUser("other");
  const store = new OpportunityStore(adminDb, () => 1_800_000_000_000);
  const opportunity = await store.create(owner, {
    title: "Pharmacy stock reliability sprint", audience: "Independent community pharmacy owners",
    problem: "Expiry and replenishment risks are difficult to prioritise.",
    desiredOutcome: "A reliable baseline and practical action plan.",
  });
  assert.equal(opportunity.status, "draft");
  await assert.rejects(() => store.transition(owner, opportunity.id, "qualified"),
    (error: unknown) => error instanceof OpportunityStoreError && error.code === "RESEARCH_EVIDENCE_REQUIRED");
  await assert.rejects(() => store.workspace(other, opportunity.id),
    (error: unknown) => error instanceof OpportunityStoreError && error.code === "OPPORTUNITY_NOT_FOUND");
  const research = await store.addResearch(owner, opportunity.id, {
    sourceType: "customer_interview", title: "Owner interview 01", capturedAtMs: 1_799_999_000_000,
    summary: "The owner described recurring expiry review challenges.",
    findings: ["Expiry checks are manual"], limitations: ["One interview only"],
  });
  const foreignOpportunity = await store.create(other, {
    title: "Foreign opportunity", audience: "Other pharmacy owners",
    problem: "A separate owner problem.", desiredOutcome: "A separate outcome.",
  });
  const foreignResearch = await store.addResearch(other, foreignOpportunity.id, {
    sourceType: "customer_interview", title: "Foreign interview", capturedAtMs: 1_799_999_000_000,
    summary: "Research owned by another account.", findings: ["A foreign finding"], limitations: ["Not this user's evidence"],
  });
  const offerInput = {
    buyer: "Independent community pharmacy owner", problem: "Expiry exposure is hard to see early.",
    outcome: "A baseline and prioritised improvement plan.", scope: "Review consented SKU-level inventory and sales data.",
    exclusions: ["No patient-level data", "No live inventory changes"], deliverables: ["Baseline report", "30-day action plan"],
    method: "Data review, exception analysis and findings session.", timeframe: "Two weeks", capacity: "One pharmacy at a time",
    pricingHypothesis: { basis: "To be tested with buyers", assumptions: ["Data quality affects effort"] },
    proofReferences: [research.id],
  };
  await assert.rejects(() => store.createOfferVersion(owner, opportunity.id, { ...offerInput, proofReferences: [foreignResearch.id] }),
    (error: unknown) => error instanceof OpportunityStoreError && error.code === "EVIDENCE_REFERENCE_NOT_FOUND");
  const offerV1 = await store.createOfferVersion(owner, opportunity.id, offerInput);
  const offerV2 = await store.createOfferVersion(owner, opportunity.id, { ...offerInput, outcome: "An updated baseline and action plan." });
  assert.equal(offerV1.version, 1); assert.equal(offerV2.version, 2);
  assert.equal((await adminDb.collection("upshift_offer_versions").doc(offerV1.id).get()).data()?.outcome, offerInput.outcome);
  await assert.rejects(() => store.createArtifact(owner, opportunity.id, {
    offerVersionId: offerV2.id, title: "Foreign-reference sample", kind: "sample",
    summary: "An illustrative report generated from invented data.",
    content: "Synthetic example with a foreign research reference that must be rejected.", evidenceReferences: [foreignResearch.id],
  }), (error: unknown) => error instanceof OpportunityStoreError && error.code === "EVIDENCE_REFERENCE_NOT_FOUND");
  const artifact = await store.createArtifact(owner, opportunity.id, {
    offerVersionId: offerV2.id, title: "Synthetic sample stock report", kind: "sample",
    summary: "An illustrative report generated from invented data.",
    content: "Synthetic example: five sample SKUs with expiry dates and proposed actions.", evidenceReferences: [research.id],
  });
  await store.reviewArtifact(owner, opportunity.id, {
    artifactId: artifact.id, offerVersionId: offerV2.id, reviewerMode: "self",
    decision: "changes_requested", summary: "The impact claim needs better evidence.",
    criteria: [{ name: "Evidence quality", result: "needs_work", notes: "Only one interview is recorded." }],
    unsupportedClaims: ["Guaranteed reduction in expiry losses"],
  });
  const marketTest = await store.createMarketTest(owner, opportunity.id, {
    offerVersionId: offerV2.id, hypothesis: "Owners will agree to review a sample report.",
    audience: "Independent pharmacy owners", channel: "direct_conversation",
    plannedStartAtMs: 1_800_000_000_000, plannedEndAtMs: 1_800_086_400_000,
    successSignal: "Three review conversations",
  });
  await store.transitionMarketTest(owner, opportunity.id, marketTest.id, "in_progress");
  await store.addFeedback(owner, opportunity.id, marketTest.id, {
    feedbackType: "positive", summary: "One owner agreed to review the sample.",
    collectedAtMs: 1_800_000_100_000, evidenceReferences: ["meeting-note-01"],
  });
  const workspace = await store.workspace(owner, opportunity.id);
  assert.equal(workspace.research.length, 1); assert.equal(workspace.offerVersions.length, 2);
  const qualified = await store.transition(owner, opportunity.id, "researching");
  assert.equal(qualified.status, "researching");
  const reviewedOpportunity = await store.transition(owner, opportunity.id, "qualified");
  assert.equal(reviewedOpportunity.status, "qualified");
  assert.equal(workspace.artifacts[0]?.reviewStatus, "changes_requested");
  assert.equal(workspace.reviews.length, 1); assert.equal(workspace.marketTests[0]?.status, "in_progress");
  assert.equal(workspace.feedback.length, 1);
  assert.ok(workspace.evidence.some((item) => item.resourceId === research.id));
  assert.equal(workspace.evidence.find((item) => item.resourceType === "market_feedback")?.provenance, "user_reported");
  assert.equal(workspace.evidence.every((item) => item.verification === "not_independently_verified"), true);
  await assert.rejects(() => store.transition(owner, opportunity.id, "draft" as never),
    (error: unknown) => error instanceof OpportunityStoreError && error.code === "INVALID_OPPORTUNITY_TRANSITION");
  await assert.rejects(() => store.addFeedback(other, opportunity.id, marketTest.id, {
    feedbackType: "positive", summary: "Foreign feedback.", collectedAtMs: 1_800_000_100_000, evidenceReferences: [],
  }), (error: unknown) => error instanceof OpportunityStoreError && error.code === "OPPORTUNITY_NOT_FOUND");
});
