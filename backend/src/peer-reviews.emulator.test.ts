import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import request from "supertest";
import { adminAuth, adminDb } from "./firebase.js";
import { createApp } from "./app.js";
import { OpportunityStore } from "./repositories/opportunity-store.js";

const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!authHost || !process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error("Auth and Firestore emulators are required. Run through npm run test:authz.");
}
const app = createApp();
const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
const createdUids: string[] = [];
const assignmentIds: string[] = [];
const submissionIds: string[] = [];

type Actor = { uid: string; email: string; password: string; token: string; handle: string };
async function signIn(email: string, password: string): Promise<string> {
  const response = await fetch(
    `http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key`,
    { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true }) },
  );
  const body = await response.json() as { idToken?: string; error?: { message?: string } };
  if (!response.ok || !body.idToken) throw new Error(`Auth emulator sign-in failed: ${body.error?.message ?? response.status}`);
  return body.idToken;
}
async function createActor(label: string): Promise<Actor> {
  const email = `peer-review-${label}-${suffix}@example.test`;
  const password = `Peer-Review-${suffix}-2026!`;
  const user = await adminAuth.createUser({ email, password, emailVerified: true, displayName: label });
  createdUids.push(user.uid);
  await adminAuth.setCustomUserClaims(user.uid, { roles: [], admin: false });
  const handle = `${label}_${suffix}`;
  await adminDb.collection("users").doc(user.uid).set({
    uid: user.uid, displayName: label, handle,
    quizzesPlayed: 0, quizzesWon: 0, suspended: false,
  });
  return { uid: user.uid, email, password, token: await signIn(email, password), handle };
}
const auth = (actor: Actor) => ({ Authorization: `Bearer ${actor.token}` });
async function cleanup() {
  for (const id of assignmentIds) await adminDb.collection("upshift_peer_review_assignments").doc(id).delete().catch(() => {});
  for (const id of submissionIds) await adminDb.collection("upshift_peer_review_submissions").doc(id).delete().catch(() => {});
  for (const uid of createdUids) {
    for (const collection of ["upshift_opportunities", "upshift_offer_versions", "upshift_sample_artifacts"]) {
      const rows = await adminDb.collection(collection).where("uid", "==", uid).get();
      await Promise.all(rows.docs.map((doc) => doc.ref.delete()));
    }
    await adminDb.collection("users").doc(uid).delete().catch(() => {});
    await adminAuth.deleteUser(uid).catch(() => {});
  }
}
after(cleanup);

test("independent artifact review enforces consent, limited access, reviewer identity and immutable submission provenance", async () => {
  const owner = await createActor("owner");
  const reviewer = await createActor("reviewer");
  const stranger = await createActor("stranger");
  const now = Date.now();
  const reviewerLookup = await request(app).get(`/v1/peer-reviews/reviewers?handle=${reviewer.handle}`).set(auth(owner));
  assert.equal(reviewerLookup.status, 200);
  assert.equal(reviewerLookup.body.reviewer.uid, reviewer.uid);
  const selfLookup = await request(app).get(`/v1/peer-reviews/reviewers?handle=${owner.handle}`).set(auth(owner));
  assert.equal(selfLookup.status, 404);
  const opportunities = new OpportunityStore(adminDb);
  const opportunity = await opportunities.create(owner.uid, {
    title: "Peer review security test", audience: "Test reviewers",
    problem: "Verify access boundaries.", desiredOutcome: "Persist an independent review safely.",
  });
  const offer = await opportunities.createOfferVersion(owner.uid, opportunity.id, {
    buyer: "Test buyer", problem: "A test problem", outcome: "A bounded test outcome",
    scope: "Review one synthetic sample", exclusions: ["No private research data"],
    deliverables: ["One review"], method: "Independent assessment", timeframe: "One week",
    capacity: "One review", pricingHypothesis: { basis: "Test only", assumptions: [] }, proofReferences: [],
  });
  const artifact = await opportunities.createArtifact(owner.uid, opportunity.id, {
    offerVersionId: offer.id, title: "Synthetic stock report", kind: "sample",
    summary: "A synthetic artifact for a security test.",
    content: "Only this exact artifact snapshot may be exposed to the reviewer.",
    evidenceReferences: [],
  });

  const unauthenticated = await request(app).post("/v1/peer-reviews/assignments").send({});
  assert.equal(unauthenticated.status, 401);

  const noConsent = await request(app).post("/v1/peer-reviews/assignments").set(auth(owner)).send({
    opportunityId: opportunity.id, artifactId: artifact.id, reviewerUid: reviewer.uid,
    expiresAtMs: now + 86_400_000, consentToLimitedArtifactAccess: false,
  });
  assert.equal(noConsent.status, 400);

  const selfReview = await request(app).post("/v1/peer-reviews/assignments").set(auth(owner)).send({
    opportunityId: opportunity.id, artifactId: artifact.id, reviewerUid: owner.uid,
    expiresAtMs: now + 86_400_000, consentToLimitedArtifactAccess: true,
  });
  assert.equal(selfReview.status, 400);

  const created = await request(app).post("/v1/peer-reviews/assignments").set(auth(owner)).send({
    opportunityId: opportunity.id, artifactId: artifact.id, reviewerUid: reviewer.uid,
    expiresAtMs: now + 86_400_000, consentToLimitedArtifactAccess: true,
  });
  assert.equal(created.status, 201);
  const assignmentId = created.body.assignment.id as string;
  assignmentIds.push(assignmentId);
  assert.equal(created.body.assignment.status, "invited");
  assert.equal("artifactSnapshot" in created.body.assignment, false);
  const duplicateInvitation = await request(app).post("/v1/peer-reviews/assignments").set(auth(owner)).send({
    opportunityId: opportunity.id, artifactId: artifact.id, reviewerUid: reviewer.uid,
    expiresAtMs: now + 86_400_000, consentToLimitedArtifactAccess: true,
  });
  assert.equal(duplicateInvitation.status, 409);
  assert.equal(duplicateInvitation.body.error.code, "PEER_REVIEW_INVITATION_EXISTS");

  const reviewerInvitations = await request(app).get("/v1/peer-reviews/invitations").set(auth(reviewer));
  assert.equal(reviewerInvitations.status, 200);
  assert.equal(reviewerInvitations.body.invitations.length, 1);
  assert.equal(reviewerInvitations.body.invitations[0].id, assignmentId);

  const prematureAccess = await request(app).get(`/v1/peer-reviews/${assignmentId}/artifact`).set(auth(reviewer));
  assert.equal(prematureAccess.status, 403);
  const strangerAccess = await request(app).get(`/v1/peer-reviews/${assignmentId}/artifact`).set(auth(stranger));
  assert.equal(strangerAccess.status, 404);

  const strangerAccept = await request(app).post(`/v1/peer-reviews/${assignmentId}/accept`).set(auth(stranger)).send({});
  assert.equal(strangerAccept.status, 404);
  const accepted = await request(app).post(`/v1/peer-reviews/${assignmentId}/accept`).set(auth(reviewer)).send({});
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.assignment.status, "accepted");

  const access = await request(app).get(`/v1/peer-reviews/${assignmentId}/artifact`).set(auth(reviewer));
  assert.equal(access.status, 200);
  assert.equal(access.body.artifact.title, artifact.title);
  assert.equal(access.body.artifact.content, artifact.content);
  assert.equal("research" in access.body, false);
  assert.equal("evidenceReferences" in access.body.artifact, false);
  assert.equal("uid" in access.body.artifact, false);

  const invalidSubmission = await request(app).post(`/v1/peer-reviews/${assignmentId}/submission`)
    .set(auth(reviewer)).send({ decision: "accepted", summary: "Forged", criteria: [], ownerUid: stranger.uid });
  assert.equal(invalidSubmission.status, 400);

  const submission = await request(app).post(`/v1/peer-reviews/${assignmentId}/submission`).set(auth(reviewer)).send({
    decision: "changes_requested",
    summary: "The report is clear but needs stronger evidence for the proposed impact.",
    criteria: [{ name: "Evidence quality", result: "needs_work", notes: "Add a source for the impact estimate." }],
    unsupportedClaims: ["Guaranteed reduction in losses"],
  });
  assert.equal(submission.status, 201);
  const saved = submission.body.submission;
  submissionIds.push(saved.id);
  assert.equal(saved.ownerUid, owner.uid);
  assert.equal(saved.reviewerUid, reviewer.uid);
  assert.equal(saved.provenance, "independent_reviewer");
  assert.equal(saved.decision, "changes_requested");

  const ownerAssignments = await request(app).get(`/v1/peer-reviews/opportunities/${opportunity.id}/assignments`).set(auth(owner));
  assert.equal(ownerAssignments.status, 200);
  assert.equal(ownerAssignments.body.assignments[0].status, "submitted");
  const ownerSubmissions = await request(app).get(`/v1/peer-reviews/opportunities/${opportunity.id}/submissions`).set(auth(owner));
  assert.equal(ownerSubmissions.status, 200);
  assert.equal(ownerSubmissions.body.submissions.length, 1);
  assert.equal(ownerSubmissions.body.submissions[0].provenance, "independent_reviewer");
  const portfolio = await request(app).get("/v1/advancement/portfolio").set(auth(owner));
  assert.equal(portfolio.status, 200);
  assert.equal(portfolio.body.summary.independentReviews, 1);
  assert.equal(portfolio.body.peerReviews[0].provenance, "independent_reviewer");
  const portfolioEvidence = portfolio.body.evidence.find((item: { resourceType: string }) =>
    item.resourceType === "independent_artifact_review");
  assert.equal(portfolioEvidence.verification, "independently_reviewed");
  assert.equal(portfolioEvidence.opportunityId, opportunity.id);

  const foreignOwnerList = await request(app).get(`/v1/peer-reviews/opportunities/${opportunity.id}/assignments`).set(auth(stranger));
  assert.equal(foreignOwnerList.status, 404);
  const ownerCannotSubmit = await request(app).post(`/v1/peer-reviews/${assignmentId}/submission`).set(auth(owner)).send({
    decision: "accepted", summary: "Owner must not submit as reviewer.",
    criteria: [{ name: "Quality", result: "pass", notes: "" }], unsupportedClaims: [],
  });
  assert.equal(ownerCannotSubmit.status, 404);
});
