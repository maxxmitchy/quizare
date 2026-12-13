import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import request from "supertest";
import { adminDb } from "./firebase.js";
import { createApp } from "./app.js";

if (!process.env.FIREBASE_AUTH_EMULATOR_HOST || !process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error("Auth and Firestore emulators are required. Run through npm run test:authz.");
}

const app = createApp();
const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
const seededIds: string[] = [];

after(async () => {
  const batch = adminDb.batch();
  seededIds.forEach((id) => batch.delete(adminDb.collection("quizzes").doc(id)));
  if (seededIds.length) await batch.commit();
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
      categoryId: "cat_discovery_test",
      categoryName: "Discovery",
      difficulty: "INTERMEDIATE",
      visibility: "PUBLIC",
      status: index === 0 ? "COMPLETED" : "REGISTRATION_OPEN",
      creatorName: "Test Creator",
      creatorId: "creator",
      reviewerId: "reviewer",
      reviewerApproved: true,
      featuredOnHome: index === 27,
      createdAtMs: now - index * 1000,
      updatedAtMs: now,
      tags: ["discovery"],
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

  const first = await request(app).get("/v1/discovery/challenges");
  assert.equal(first.status, 200);
  assert.equal(first.body.items.length, 24);
  assert.ok(first.body.nextCursor);
  assert.equal(first.body.featured.id, `discovery_public_${suffix}_27`);
  assert.equal(first.body.items.some((item: { visibility: string }) => item.visibility !== "PUBLIC"), false);
  assert.equal(first.body.items.some((item: { status: string }) => item.status === "DRAFT"), false);

  const search = await request(app).get(`/v1/discovery/challenges?q=public%20challenge%2027&categoryId=cat_discovery_test&difficulty=INTERMEDIATE&status=REGISTRATION_OPEN`);
  assert.equal(search.status, 200);
  assert.deepEqual(search.body.items.map((item: { id: string }) => item.id), [`discovery_public_${suffix}_27`]);

  const completed = await request(app).get("/v1/discovery/challenges?status=RESULTS_FINALIZED");
  assert.equal(completed.status, 200);
  assert.ok(completed.body.items.some((item: { status: string }) => item.status === "COMPLETED"));

  const directPublic = await request(app).get(`/v1/discovery/challenges/discovery_public_${suffix}_27`);
  const directPrivate = await request(app).get(`/v1/discovery/challenges/${privateId}`);
  assert.equal(directPublic.status, 200);
  assert.equal(directPublic.body.quiz.id, `discovery_public_${suffix}_27`);
  assert.equal(directPrivate.status, 404);

  const second = await request(app).get(`/v1/discovery/challenges?cursor=${encodeURIComponent(first.body.nextCursor)}`);
  assert.equal(second.status, 200);
  assert.equal(second.body.items.length, 4);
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
