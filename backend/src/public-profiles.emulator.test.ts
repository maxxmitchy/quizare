import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import request from "supertest";
import { adminAuth, adminDb } from "./firebase.js";
import { createApp } from "./app.js";

if (!process.env.FIREBASE_AUTH_EMULATOR_HOST || !process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error("Auth and Firestore emulators are required. Run through npm run test:authz.");
}

const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
const uid = "public-profile-" + suffix;
const handle = "profile_" + suffix;
const created = new Set<string>();
after(async () => {
  for (const collection of ["users", "user_handles", "advancement_profiles", "advancement_actions", "upshift_peer_review_submissions"]) {
    for (const id of created) await adminDb.collection(collection).doc(id).delete().catch(() => {});
  }
  await adminAuth.deleteUser(uid).catch(() => {});
});

test("public professional profile returns only owner-selected fields and revokes immediately", async () => {
  await adminAuth.createUser({ uid, email: uid + "@example.test", password: "Public-Profile-" + suffix + "!" });
  await adminDb.collection("users").doc(uid).set({
    uid, displayName: "Amina Okafor", handle, email: "private@example.test",
    phoneNumber: "+2348000000000", suspended: false,
  });
  await adminDb.collection("user_handles").doc(handle).set({ uid });
  created.add(handle);
  await adminDb.collection("advancement_profiles").doc(uid).set({
    uid,
    professionalIdentity: { profession: "Pharmacist", role: "Operations lead", industry: "Healthcare", experienceLevel: "Experienced" },
    selfReportedSkills: ["Research", "Process improvement"],
    interests: ["Quality systems"],
    ambitions: ["Build a better service"],
    availableTime: "Private schedule",
    resourceConstraints: ["Private constraint"],
    communicationPreferences: ["Private preference"],
    verifiedCapabilities: [
      { sourceSystem: "quizare", resourceType: "competition_result", resourceId: "private-result-id", label: "Verified competition result", provenance: "system_recorded" },
      { sourceSystem: "user", resourceType: "claim", resourceId: "private-claim-id", label: "Unverified claim", provenance: "user_reported" },
    ],
    sharing: {
      visibility: "public",
      fields: {
        professionalIdentity: true, selfReportedSkills: true, interests: false,
        ambitions: false, completedWork: true, verifiedCapabilities: true, independentReviews: true,
      },
    },
  });
  created.add(uid);

  const actionId = "public-action-" + suffix;
  await adminDb.collection("advancement_actions").doc(actionId).set({
    id: actionId, uid, title: "Complete a service blueprint", description: "Prepared a documented service blueprint.",
    actionType: "build", status: "completed", completedAtMs: 1_800_000_000_000,
    completionEvidenceRefs: [{ sourceSystem: "quizare", resourceType: "challenge", resourceId: "secret-action-resource", label: "Finalized challenge", provenance: "system_recorded" }],
  });
  created.add(actionId);
  const privateActionId = "private-action-" + suffix;
  await adminDb.collection("advancement_actions").doc(privateActionId).set({
    id: privateActionId, uid, title: "Private draft", description: "Must not appear.", actionType: "build", status: "in_progress",
  });
  created.add(privateActionId);

  const reviewId = "public-review-" + suffix;
  await adminDb.collection("upshift_peer_review_submissions").doc(reviewId).set({
    id: reviewId, ownerUid: uid, reviewerUid: "private-reviewer-id",
    decision: "accepted", summary: "The deliverable is clear and well-scoped.",
    criteria: [{ name: "Evidence quality", result: "pass", notes: "Private reviewer notes" }],
    submittedAtMs: 1_800_000_000_000, provenance: "independent_reviewer",
  });
  created.add(reviewId);

  const app = createApp({ firestoreReadinessProbe: async () => {} });
  const response = await request(app).get("/v1/public/profiles/" + handle);
  assert.equal(response.status, 200);
  const profile = response.body.profile;
  assert.equal(profile.displayName, "Amina Okafor");
  assert.equal(profile.handle, handle);
  assert.deepEqual(profile.professionalIdentity, {
    profession: "Pharmacist", role: "Operations lead", industry: "Healthcare", experienceLevel: "Experienced",
  });
  assert.deepEqual(profile.selfReportedSkills, ["Research", "Process improvement"]);
  assert.equal("interests" in profile, false);
  assert.equal("ambitions" in profile, false);
  assert.equal("availableTime" in profile, false);
  assert.equal("resourceConstraints" in profile, false);
  assert.equal("communicationPreferences" in profile, false);
  assert.deepEqual(profile.verifiedCapabilities, [{
    label: "Verified competition result", provenance: "system_recorded", sourceSystem: "quizare",
  }]);
  assert.equal(profile.completedWork.length, 1);
  assert.equal(profile.completedWork[0].title, "Complete a service blueprint");
  assert.equal(profile.completedWork[0].evidence[0].label, "Finalized challenge");
  assert.equal("resourceId" in profile.completedWork[0].evidence[0], false);
  assert.equal(profile.independentReviews.length, 1);
  assert.equal(profile.independentReviews[0].provenance, "independent_reviewer");
  assert.equal("reviewerUid" in profile.independentReviews[0], false);
  assert.equal("email" in profile, false);
  assert.equal("phoneNumber" in profile, false);
  assert.equal("uid" in profile, false);

  await adminDb.collection("advancement_profiles").doc(uid).update({ "sharing.visibility": "private" });
  const revoked = await request(app).get("/v1/public/profiles/" + handle);
  assert.equal(revoked.status, 404);
  assert.equal(revoked.body.error.code, "PUBLIC_PROFILE_NOT_FOUND");
});
