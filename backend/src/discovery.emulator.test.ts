import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import request from "supertest";
import { adminAuth, adminDb } from "./firebase.js";
import { createApp } from "./app.js";

if (!process.env.FIREBASE_AUTH_EMULATOR_HOST || !process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error("Auth and Firestore emulators are required. Run through npm run test:authz.");
}

const app = createApp();
const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
const seededIds: string[] = [];
const createdUsers: string[] = [];
const categoryId = `cat_discovery_${suffix}`;
let privateInviteQuizId = "";
let privateInviteActorUid = "";

async function createActor(label: string, emailVerified = true): Promise<{ uid: string; token: string }> {
  const email = `discovery-${label}-${suffix}@example.test`;
  const password = `Quizare-Discovery-${label}-${suffix}-2026!`;
  const user = await adminAuth.createUser({ email, password, emailVerified });
  createdUsers.push(user.uid);
  await adminDb.collection("users").doc(user.uid).set({
    uid: user.uid, displayName: `Discovery ${label}`, handle: `discovery_${label}_${suffix}`,
    bio: "", quizzesPlayed: 0, quizzesWon: 0, suspended: false,
  });
  const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const body = await response.json() as { idToken?: string; error?: { message?: string } };
  if (!response.ok || !body.idToken) throw new Error(`Discovery test sign-in failed: ${body.error?.message ?? response.status}`);
  return { uid: user.uid, token: body.idToken };
}

after(async () => {
  const batch = adminDb.batch();
  seededIds.forEach((id) => batch.delete(adminDb.collection("quizzes").doc(id)));
  if (seededIds.length) await batch.commit();
  if (privateInviteQuizId) {
    await adminDb.collection("quiz_invitations").doc(privateInviteQuizId).delete().catch(() => {});
    if (privateInviteActorUid) {
      await adminDb.collection("quiz_registrations").doc(`reg_${privateInviteQuizId}_${privateInviteActorUid}`).delete().catch(() => {});
    }
    const audits = await adminDb.collection("audit_logs").where("targetId", "==", privateInviteQuizId).get();
    await Promise.all(audits.docs.map((doc) => doc.ref.delete()));
  }
  await Promise.all(createdUsers.map(async (uid) => {
    await adminDb.collection("users").doc(uid).delete().catch(() => {});
    await adminAuth.deleteUser(uid).catch(() => {});
  }));
});

test("public discovery is anonymous, paginated and excludes private or unpublished challenges", async () => {
  const now = Date.now();
  const batch = adminDb.batch();
  for (let index = 0; index < 28; index += 1) {
    const id = `discovery_public_${suffix}_${String(index).padStart(2, "0")}`;
    seededIds.push(id);
    batch.create(adminDb.collection("quizzes").doc(id), {
      id,
      title: `Public challenge ${index}`,
      description: "Discovery pagination fixture",
      categoryId,
      categoryName: "Discovery",
      difficulty: "INTERMEDIATE",
      visibility: "PUBLIC",
      status: index === 0 ? "COMPLETED" : "REGISTRATION_OPEN",
      creatorName: "Test Creator",
      creatorId: "creator",
      reviewerId: "reviewer",
      reviewerApproved: true,
      featuredOnHome: index >= 26,
      createdAtMs: now - index * 1000,
      updatedAtMs: now,
      ...(index === 27 ? { deletedAtMs: now + 1, deletedBy: "admin_fixture", deleteReason: "Deleted discovery fixture" } : {}),
      tags: ["discovery"],
      ...(index === 26 ? { sponsors: [{
        id: "sponsor_fixture_1", name: "Discovery Sponsor", websiteUrl: "https://sponsor.example",
        logoUrl: "https://cdn.example/sponsor.png", logoAssetId: "fixture-asset",
        logoStoragePath: "sponsors/fixture/sponsor.png", logoProvider: "R2",
      }] } : {}),
    });
  }
  const privateId = `discovery_private_${suffix}`;
  const draftId = `discovery_draft_${suffix}`;
  seededIds.push(privateId, draftId);
  batch.create(adminDb.collection("quizzes").doc(privateId), {
    id: privateId, title: "Private challenge", visibility: "PRIVATE",
    status: "REGISTRATION_OPEN", createdAtMs: now + 1,
  });
  batch.create(adminDb.collection("quizzes").doc(draftId), {
    id: draftId, title: "Draft challenge", visibility: "PUBLIC",
    status: "DRAFT", createdAtMs: now + 2,
  });
  await batch.commit();

  const first = await request(app).get(`/v1/discovery/challenges?categoryId=${categoryId}`);
  assert.equal(first.status, 200);
  assert.equal(first.body.items.length, 24);
  assert.ok(first.body.nextCursor);
  assert.equal(first.body.items.some((item: { visibility: string }) => item.visibility !== "PUBLIC"), false);
  assert.equal(first.body.items.some((item: { status: string }) => item.status === "DRAFT"), false);

  const search = await request(app).get(`/v1/discovery/challenges?q=public%20challenge%2026&categoryId=${categoryId}&difficulty=INTERMEDIATE&status=REGISTRATION_OPEN`);
  assert.equal(search.status, 200);
  assert.deepEqual(search.body.items.map((item: { id: string }) => item.id), [`discovery_public_${suffix}_26`]);

  const completed = await request(app).get(`/v1/discovery/challenges?categoryId=${categoryId}&status=RESULTS_FINALIZED`);
  assert.equal(completed.status, 200);
  assert.ok(completed.body.items.some((item: { status: string }) => item.status === "COMPLETED"));

  const directPublic = await request(app).get(`/v1/discovery/challenges/discovery_public_${suffix}_26`);
  const directDeleted = await request(app).get(`/v1/discovery/challenges/discovery_public_${suffix}_27`);
  const directPrivate = await request(app).get(`/v1/discovery/challenges/${privateId}`);
  assert.equal(directPublic.status, 200);
  assert.equal(directPublic.body.quiz.id, `discovery_public_${suffix}_26`);
  assert.equal(directDeleted.status, 404);
  assert.equal(search.body.items.some((item: { id: string }) => item.id === `discovery_public_${suffix}_27`), false);
  assert.equal(first.body.featured.id, `discovery_public_${suffix}_26`);
  assert.deepEqual(directPublic.body.quiz.sponsors, [{
    id: "sponsor_fixture_1", name: "Discovery Sponsor", websiteUrl: "https://sponsor.example",
    logoUrl: "https://cdn.example/sponsor.png", logoAssetId: "fixture-asset",
    logoStoragePath: "sponsors/fixture/sponsor.png", logoProvider: "R2",
  }]);
  assert.deepEqual(search.body.items[0].sponsors, directPublic.body.quiz.sponsors);
  assert.equal(directPrivate.status, 404);

  const second = await request(app).get(`/v1/discovery/challenges?categoryId=${categoryId}&cursor=${encodeURIComponent(first.body.nextCursor)}`);
  assert.equal(second.status, 200);
  assert.equal(second.body.items.length, 3);
  const firstIds = new Set(first.body.items.map((item: { id: string }) => item.id));
  assert.equal(second.body.items.some((item: { id: string }) => firstIds.has(item.id)), false);
  assert.equal(second.body.nextCursor, null);
});

test("public discovery validates filter values and cursors", async () => {
  const invalidCursor = await request(app).get("/v1/discovery/challenges?cursor=not-a-valid-cursor");
  const invalidStatus = await request(app).get("/v1/discovery/challenges?status=DRAFT");
  const invalidLimit = await request(app).get("/v1/discovery/challenges?limit=500");
  assert.equal(invalidCursor.status, 400);
  assert.equal(invalidStatus.status, 400);
  assert.equal(invalidLimit.status, 400);
});


test("private challenge preview and registration require a verified member and valid invitation", async () => {
  const participant = await createActor("participant");
  const host = await createActor("host");
  const unverified = await createActor("unverified", false);
  privateInviteActorUid = participant.uid;
  const quizId = `discovery_private_invite_${suffix}`;
  privateInviteQuizId = quizId;
  seededIds.push(quizId);
  const inviteCode = "JOINQUIZ2026";
  const now = Date.now();
  await adminDb.collection("quizzes").doc(quizId).set({
    id: quizId, title: "Invited private challenge", description: "Invitation-only fixture",
    categoryId, categoryName: "Discovery", difficulty: "INTERMEDIATE",
    visibility: "PRIVATE", status: "REGISTRATION_OPEN", creatorId: host.uid,
    creatorName: "Private Creator", reviewerId: "private_reviewer", reviewerName: "Private Reviewer",
    startTimeMs: now + 48 * 60 * 60 * 1000, registrationDeadlineMs: now + 30 * 60 * 1000,
    questionTimerSeconds: 20, entryFeeMinor: 0, currency: "NGN", questionCount: 0,
    registeredCount: 0, prizeSplit: { firstPercent: 60, secondPercent: 30, thirdPercent: 10 },
    scoringConfig: { pointsPerCorrect: 10, negativeMarking: 0, tieBreakerRule: "FASTEST_TOTAL_TIME" },
    tags: [], reviewerApproved: true, questionFlags: [], createdAtMs: now, updatedAtMs: now,
  });
  await adminDb.collection("quiz_invitations").doc(quizId).set({ quizId, inviteCode });

  const anonymous = await request(app).get(`/v1/quizzes/${quizId}?inviteCode=${inviteCode}`);
  const invalid = await request(app).get(`/v1/quizzes/${quizId}?inviteCode=WRONGCODE`).set({ Authorization: `Bearer ${participant.token}` });
  assert.equal(anonymous.status, 401);
  assert.equal(invalid.status, 404);

  const preview = await request(app).get(`/v1/quizzes/${quizId}?inviteCode=${inviteCode}`).set({ Authorization: `Bearer ${participant.token}` });
  assert.equal(preview.status, 200);
  assert.equal(preview.body.quiz.visibility, "PRIVATE");
  assert.deepEqual(preview.body.questions, []);
  assert.deepEqual(preview.body.answerKeys, []);
  assert.equal("inviteCode" in preview.body.quiz, false);

  const hostPreview = await request(app).get(`/v1/quizzes/${quizId}`).set({ Authorization: `Bearer ${host.token}` });
  assert.equal(hostPreview.status, 200);
  const hostRegistration = await request(app).post(`/v1/quizzes/${quizId}/register`)
    .set({ Authorization: `Bearer ${host.token}` }).send({ inviteCode });
  assert.equal(hostRegistration.status, 403);
  assert.equal(hostRegistration.body.error.code, "HOST_CANNOT_REGISTER");

  await adminDb.collection("users").doc(participant.uid).update({ suspended: true });
  const suspendedRegistration = await request(app).post(`/v1/quizzes/${quizId}/register`)
    .set({ Authorization: `Bearer ${participant.token}` }).send({ inviteCode });
  assert.equal(suspendedRegistration.status, 403);
  assert.equal(suspendedRegistration.body.error.code, "ACCOUNT_SUSPENDED");
  await adminDb.collection("users").doc(participant.uid).update({ suspended: false });

  const invalidInviteRegistration = await request(app).post(`/v1/quizzes/${quizId}/register`)
    .set({ Authorization: `Bearer ${participant.token}` }).send({ inviteCode: "WRONGCODE" });
  assert.equal(invalidInviteRegistration.status, 403);
  assert.equal(invalidInviteRegistration.body.error.code, "INVITATION_INVALID");

  await adminDb.collection("quizzes").doc(quizId).update({ entryFeeMinor: 100 });
  const paidRegistration = await request(app).post(`/v1/quizzes/${quizId}/register`)
    .set({ Authorization: `Bearer ${participant.token}` }).send({ inviteCode });
  assert.equal(paidRegistration.status, 409);
  assert.equal(paidRegistration.body.error.code, "PAID_REGISTRATION_UNAVAILABLE");

  await adminDb.collection("quizzes").doc(quizId).update({ entryFeeMinor: 0, registrationDeadlineMs: Date.now() - 1_000 });
  const expiredRegistration = await request(app).post(`/v1/quizzes/${quizId}/register`)
    .set({ Authorization: `Bearer ${participant.token}` }).send({ inviteCode });
  assert.equal(expiredRegistration.status, 409);
  assert.equal(expiredRegistration.body.error.code, "REGISTRATION_CLOSED");

  await adminDb.collection("quizzes").doc(quizId).update({ registrationDeadlineMs: Date.now() + 30 * 60 * 1000 });
  const unverifiedRegistration = await request(app).post(`/v1/quizzes/${quizId}/register`)
    .set({ Authorization: `Bearer ${unverified.token}` }).send({ inviteCode });
  assert.equal(unverifiedRegistration.status, 403);
  assert.equal(unverifiedRegistration.body.error.code, "EMAIL_VERIFICATION_REQUIRED");

  const registration = await request(app).post(`/v1/quizzes/${quizId}/register`)
    .set({ Authorization: `Bearer ${participant.token}` }).send({ inviteCode });
  assert.equal(registration.status, 201);
  assert.equal(registration.body.registration.paymentStatus, "FREE_CONFIRMED");
  const duplicate = await request(app).post(`/v1/quizzes/${quizId}/register`)
    .set({ Authorization: `Bearer ${participant.token}` }).send({ inviteCode });
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.body.alreadyRegistered, true);
  assert.equal((await adminDb.collection("quizzes").doc(quizId).get()).data()?.registeredCount, 1);
});
