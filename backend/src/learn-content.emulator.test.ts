import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import request from "supertest";
import { adminAuth, adminDb } from "./firebase.js";
import { UPSHIFT_COURSES } from "./domain/curriculum.js";
import { UPSHIFT_LESSONS } from "./domain/learning.js";
import { createApp } from "./app.js";

const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!authHost || !process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Auth and Firestore emulators are required. Run through npm run test:authz.");
const app = createApp();
const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
const uidList: string[] = [];
const lessonIds: string[] = [];
const courseIds: string[] = [];
type Actor = { uid: string; token: string };
async function tokenFor(email: string, password: string) {
  const response = await fetch("http://" + authHost + "/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const data = await response.json() as { idToken?: string; error?: { message?: string } };
  if (!response.ok || !data.idToken) throw new Error(data.error?.message ?? "Auth emulator sign-in failed.");
  return data.idToken;
}
async function actor(admin: boolean): Promise<Actor> {
  const email = (admin ? "learn_admin_" : "learn_member_") + suffix + "_" + randomUUID().replace(/-/g, "").slice(0, 12) + "@example.test";
  const password = randomUUID() + "Aa9!";
  const user = await adminAuth.createUser({ email, password, emailVerified: true });
  uidList.push(user.uid);
  await adminAuth.setCustomUserClaims(user.uid, { admin, roles: admin ? ["ADMIN"] : [] });
  return { uid: user.uid, token: await tokenFor(email, password) };
}
const headers = (value: Actor) => ({ Authorization: "Bearer " + value.token });
async function removeVersions(collection: string, id: string) {
  const versions = await adminDb.collection(collection).doc(id).collection("versions").get();
  for (const version of versions.docs) await version.ref.delete();
  await adminDb.collection(collection).doc(id).delete().catch(() => {});
}
async function cleanup() {
  for (const id of lessonIds) await removeVersions("learn_lessons", id);
  for (const id of courseIds) await removeVersions("learn_courses", id);
  for (const uid of uidList) {
    for (const lessonId of lessonIds) await adminDb.collection("learn_content_progress").doc(uid + "_" + lessonId).delete().catch(() => {});
    const progress = await adminDb.collection("learn_content_progress").where("uid", "==", uid).get();
    for (const doc of progress.docs) await doc.ref.delete();
    const feedback = await adminDb.collection("upshift_learning_feedback").where("uid", "==", uid).get();
    for (const doc of feedback.docs) await doc.ref.delete();
    await adminAuth.deleteUser(uid).catch(() => {});
  }
  const audit = await adminDb.collection("audit_logs").where("targetId", "in", [...lessonIds, ...courseIds]).get().catch(() => null);
  if (audit) for (const doc of audit.docs) await doc.ref.delete();
}
after(cleanup);

test("Learn Studio saves Firestore courses, standalone lessons, slide links and private learner progress", async () => {
  const owner = await actor(true);
  const learner = await actor(false);
  const forbidden = await request(app).get("/v1/admin/learn/content").set(headers(learner));
  assert.equal(forbidden.status, 403);
  if (!process.env.R2_ACCOUNT_ID && !process.env.R2_BUCKET && !process.env.R2_ACCESS_KEY_ID && !process.env.R2_SECRET_ACCESS_KEY && !process.env.R2_PUBLIC_BASE_URL) {
    const unavailableUpload = await request(app).post("/v1/admin/learn/assets/upload-url").set(headers(owner))
      .send({ contentType: "image/png", sizeBytes: 128, fileName: "slide.png" });
    assert.equal(unavailableUpload.status, 503);
    assert.equal(unavailableUpload.body.error.code, "R2_STORAGE_NOT_CONFIGURED");
  }

  const lessonResponse = await request(app).post("/v1/admin/learn/lessons").set(headers(owner)).send({
    title: "Teleport destination " + suffix, summary: "A published standalone lesson.", objective: "Understand the destination.",
    estimatedMinutes: 5, slides: [{ heading: "Destination slide", body: "This is the destination content.", takeaways: ["A clear takeaway."], images: [], links: [] }],
    exercise: { prompt: "Explain the idea.", deliverable: "A short explanation." },
  });
  assert.equal(lessonResponse.status, 201);
  const destinationId = lessonResponse.body.lesson.id as string;
  lessonIds.push(destinationId);
  assert.equal(lessonResponse.body.lesson.status, "DRAFT");
  const publishedDestination = await request(app).post("/v1/admin/learn/lessons/" + destinationId + "/publish").set(headers(owner)).send({ expectedVersion: 1 });
  assert.equal(publishedDestination.status, 200);

  const sourceResponse = await request(app).post("/v1/admin/learn/lessons").set(headers(owner)).send({
    title: "Linked source " + suffix, summary: "This lesson is linked from a published course.", objective: "Use a cross-content link.",
    estimatedMinutes: 6, slides: [
      { heading: "Source slide", body: "Open another learning resource from here.", takeaways: [], images: [], links: [{ label: "Jump to destination", targetType: "slide", lessonId: destinationId, slideId: publishedDestination.body.lesson.slides[0].id }] },
      { heading: "Second source slide", body: "A second slide used to verify revision-safe progress.", takeaways: [], images: [], links: [] },
    ],
    exercise: { prompt: "Reflect on the link.", deliverable: "A reflection." },
  });
  assert.equal(sourceResponse.status, 201);
  const sourceId = sourceResponse.body.lesson.id as string;
  lessonIds.push(sourceId);
  const publishedSource = await request(app).post("/v1/admin/learn/lessons/" + sourceId + "/publish").set(headers(owner)).send({ expectedVersion: 1 });
  assert.equal(publishedSource.status, 200);

  const courseResponse = await request(app).post("/v1/admin/learn/courses").set(headers(owner)).send({
    title: "A course " + suffix, summary: "A course containing reusable lessons.", audience: "All learners.", level: "introductory",
    estimatedMinutes: 12, outcomes: ["Understand the structure."], topicIds: [], skillIds: [],
    modules: [{ title: "First module", purpose: "A module with ordered published lessons.", lessonIds: [sourceId, destinationId] }],
  });
  assert.equal(courseResponse.status, 201);
  const courseId = courseResponse.body.course.id as string;
  courseIds.push(courseId);
  const publishedCourse = await request(app).post("/v1/admin/learn/courses/" + courseId + "/publish").set(headers(owner)).send({ expectedVersion: 1 });
  assert.equal(publishedCourse.status, 200);

  // The quiz creator loads the unfiltered catalogue. Newly published Learn
  // Studio courses and their published lessons must be discoverable there.
  const unfilteredCatalog = await request(app).get("/v1/learn/catalog");
  assert.equal(unfilteredCatalog.status, 200);
  const listedCourse = unfilteredCatalog.body.courses.find((item: { id: string }) => item.id === courseId);
  assert.ok(listedCourse, "unfiltered catalogue must include published dynamic courses");
  assert.equal(listedCourse.lessonCount, 2);
  assert.deepEqual(listedCourse.modules[0].lessonIds, [sourceId, destinationId]);
  assert.deepEqual(listedCourse.modules[0].lessons.map((lesson: { id: string }) => lesson.id), [sourceId, destinationId],
    "unfiltered course catalogue must include published lesson projections inside each module");

  const standaloneResponse = await request(app).post("/v1/admin/learn/lessons").set(headers(owner)).send({
    title: "True standalone lesson " + suffix, summary: "This lesson is not assigned to a course.", objective: "Verify standalone catalog inclusion.",
    estimatedMinutes: 4, slides: [{ heading: "Standalone slide", body: "Independent learning content.", takeaways: [], images: [], links: [] }],
    exercise: { prompt: "Summarize the lesson.", deliverable: "A short summary." },
  });
  assert.equal(standaloneResponse.status, 201);
  const standaloneId = standaloneResponse.body.lesson.id as string;
  lessonIds.push(standaloneId);
  const publishedStandalone = await request(app).post("/v1/admin/learn/lessons/" + standaloneId + "/publish").set(headers(owner)).send({ expectedVersion: 1 });
  assert.equal(publishedStandalone.status, 200);

  const firstLessonPage = await request(app).get("/v1/admin/learn/content?kind=lessons&limit=1").set(headers(owner));
  assert.equal(firstLessonPage.status, 200);
  assert.equal(firstLessonPage.body.items.length, 1);
  assert.equal(firstLessonPage.body.hasMore, true);
  assert.equal(typeof firstLessonPage.body.nextCursor, "string");
  const secondLessonPage = await request(app).get("/v1/admin/learn/content?kind=lessons&limit=1&cursor=" + encodeURIComponent(firstLessonPage.body.nextCursor)).set(headers(owner));
  assert.equal(secondLessonPage.status, 200);
  assert.equal(secondLessonPage.body.items.length, 1);
  assert.notEqual(secondLessonPage.body.items[0].id, firstLessonPage.body.items[0].id);
  const invalidContentCursor = await request(app).get("/v1/admin/learn/content?kind=lessons&cursor=not-a-valid-cursor").set(headers(owner));
  assert.equal(invalidContentCursor.status, 400);

  // Published learning content is public and read-only. Anonymous visitors
  // can prepare for a challenge, but cannot create or change learner progress.
  const legacyLesson = UPSHIFT_LESSONS[0]!;
  const legacyCourse = UPSHIFT_COURSES.find((item) => item.status === "published" && item.modules.some((module) => module.lessonIds.includes(legacyLesson.id)));
  assert.ok(legacyCourse, "a published legacy course should contain the first legacy lesson");
  const publicCatalog = await request(app).get("/v1/learn/catalog?courseIds=" + encodeURIComponent([courseId, legacyCourse.id].join(",")));
  assert.equal(publicCatalog.status, 200);
  assert.ok(publicCatalog.body.courses.some((item: { id: string }) => item.id === courseId));
  assert.ok(publicCatalog.body.courses.some((item: { id: string }) => item.id === legacyCourse.id));
  assert.ok(publicCatalog.body.lessons.some((item: { id: string }) => item.id === legacyLesson.id));
  const publicLegacyCourse = await request(app).get("/v1/learn/courses/" + legacyCourse.id);
  assert.equal(publicLegacyCourse.status, 200);
  const publicLegacyLesson = publicLegacyCourse.body.modules.flatMap((module: { lessons: Array<{ id: string; progress: string; locked: boolean; sections: unknown[] }> }) => module.lessons).find((item: { id: string }) => item.id === legacyLesson.id);
  assert.ok(publicLegacyLesson);
  assert.equal(publicLegacyLesson.progress, "not_started");
  assert.equal(publicLegacyLesson.locked, false);
  assert.ok(publicLegacyLesson.sections.length > 0);
  const publicLegacyLessonDetail = await request(app).get("/v1/learn/lessons/" + legacyLesson.id);
  assert.equal(publicLegacyLessonDetail.status, 200);
  assert.equal(publicLegacyLessonDetail.body.lesson.progress, "not_started");
  assert.ok(publicLegacyLessonDetail.body.lesson.sections.length > 0);

  const publicCourse = await request(app).get("/v1/learn/courses/" + courseId);
  assert.equal(publicCourse.status, 200);
  assert.deepEqual(publicCourse.body.modules[0].lessons.map((item: { id: string }) => item.id), [sourceId, destinationId]);
  assert.equal(publicCourse.body.modules[0].lessons[0].progress, "not_started");
  const publicLesson = await request(app).get("/v1/learn/lessons/" + destinationId);
  assert.equal(publicLesson.status, 200);
  assert.equal(publicLesson.body.lesson.progress, "not_started");
  const anonymousProgressWrite = await request(app).post("/v1/learn/lessons/" + destinationId + "/start").send({});
  assert.equal(anonymousProgressWrite.status, 401);

  // A malformed per-user progress document must not break the entire linked
  // course catalogue or prevent the quiz detail page from rendering.
  await adminDb.collection("learn_content_progress").doc(learner.uid + "_" + destinationId).set({
    id: learner.uid + "_" + destinationId, uid: "mismatched-owner", lessonId: destinationId,
    status: "completed", startedAtMs: 1, completedAtMs: 2, currentSlideIndex: 1,
  });
  const catalog = await request(app).get("/v1/learn/catalog?courseIds=" + encodeURIComponent(courseId) + "&lessonIds=" + encodeURIComponent([sourceId, standaloneId].join(","))).set(headers(learner));
  assert.equal(catalog.status, 200);
  const safeCourse = catalog.body.courses.find((item: { id: string }) => item.id === courseId);
  assert.equal(safeCourse.progress.completedLessons, 0);
  assert.ok(catalog.body.courses.some((item: { id: string }) => item.id === courseId));
  assert.ok(
    safeCourse.modules.some((module: { lessonIds: string[] }) => module.lessonIds.includes(sourceId)),
    "course-linked published lessons must remain attached to their course module",
  );
  assert.equal(catalog.body.lessons.some((item: { id: string }) => item.id === sourceId), false, "course-linked lessons must not leak into the standalone top-level lesson collection");
  assert.ok(catalog.body.lessons.some((item: { id: string }) => item.id === standaloneId), "published standalone lessons must appear in the top-level catalog lesson collection");
  assert.ok(catalog.body.standaloneLessons.some((item: { id: string }) => item.id === standaloneId), "genuinely unlinked published lessons must appear in standaloneLessons");
  assert.equal(catalog.body.standaloneLessons.some((item: { id: string }) => item.id === sourceId), false, "a course-linked lesson must not be classified as standalone");

  const sourceLesson = await request(app).get("/v1/learn/lessons/" + sourceId).set(headers(learner));
  assert.equal(sourceLesson.status, 200);
  assert.equal(sourceLesson.body.lesson.sections[0].links[0].lessonId, destinationId);
  const started = await request(app).post("/v1/learn/lessons/" + sourceId + "/start").set(headers(learner)).send({});
  assert.equal(started.status, 200);
  const savedLastSlide = await request(app).post("/v1/learn/lessons/" + sourceId + "/slide").set(headers(learner)).send({ currentSlideIndex: 2 });
  assert.equal(savedLastSlide.status, 200);
  // Simulate a published content revision that removes a slide. Existing
  // progress must remain readable and be clamped to the new valid range.
  await adminDb.collection("learn_lessons").doc(sourceId).update({
    slides: [publishedSource.body.lesson.slides[0]],
    version: publishedSource.body.lesson.version + 1,
  });
  const revisedLesson = await request(app).get("/v1/learn/lessons/" + sourceId).set(headers(learner));
  assert.equal(revisedLesson.status, 200);
  assert.equal(revisedLesson.body.lesson.currentSlideIndex, 1);
  const completed = await request(app).post("/v1/learn/lessons/" + sourceId + "/complete").set(headers(learner)).send({});
  assert.equal(completed.status, 200);
  assert.equal(completed.body.lesson.progress, "completed");
  const other = await actor(false);
  const privateProgress = await request(app).get("/v1/learn/lessons/" + sourceId).set(headers(other));
  assert.equal(privateProgress.status, 200);
  assert.equal(privateProgress.body.lesson.progress, "not_started");

  const blockedLessonArchive = await request(app).post("/v1/admin/learn/lessons/" + destinationId + "/archive")
    .set(headers(owner)).send({ expectedVersion: 2 });
  assert.equal(blockedLessonArchive.status, 409);
  assert.equal(blockedLessonArchive.body.error.code, "LEARN_LESSON_IN_PUBLISHED_COURSE");

  const staleCourseArchive = await request(app).post("/v1/admin/learn/courses/" + courseId + "/archive")
    .set(headers(owner)).send({ expectedVersion: 1 });
  assert.equal(staleCourseArchive.status, 409);
  assert.equal(staleCourseArchive.body.error.code, "LEARN_CONTENT_VERSION_CONFLICT");
  const archivedCourse = await request(app).post("/v1/admin/learn/courses/" + courseId + "/archive")
    .set(headers(owner)).send({ expectedVersion: 2 });
  assert.equal(archivedCourse.status, 200);
  assert.equal(archivedCourse.body.content.status, "ARCHIVED");

  const archivedSource = await request(app).post("/v1/admin/learn/lessons/" + sourceId + "/archive")
    .set(headers(owner)).send({ expectedVersion: 3 });
  assert.equal(archivedSource.status, 200);
  const archivedDestination = await request(app).post("/v1/admin/learn/lessons/" + destinationId + "/archive")
    .set(headers(owner)).send({ expectedVersion: 2 });
  assert.equal(archivedDestination.status, 200);
});

test("Learn Studio R2 asset upload, verification, cancellation and slide binding", async () => {
  const owner = await actor(true);
  const envKeys = ["R2_CONFIG_JSON", "R2_ACCOUNT_ID", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_PUBLIC_BASE_URL"] as const;
  const previousEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
  const originalFetch = globalThis.fetch;
  const createdAssetIds: string[] = [];

  delete process.env.R2_CONFIG_JSON;
  process.env.R2_ACCOUNT_ID = "0123456789abcdef0123456789abcdef";
  process.env.R2_BUCKET = "quizare-learn-assets";
  process.env.R2_ACCESS_KEY_ID = "test-access-key";
  process.env.R2_SECRET_ACCESS_KEY = "test-secret-key";
  process.env.R2_PUBLIC_BASE_URL = "https://assets.quizare.example";

  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const targetUrl = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (targetUrl.includes(".r2.cloudflarestorage.com/")) {
      const method = (init?.method ?? "GET").toUpperCase();
      if (method === "HEAD") {
        return new Response(null, { status: 200, headers: { "content-length": String(pngBytes.byteLength), "content-type": "image/png" } });
      }
      if (method === "GET") {
        return new Response(pngBytes, { status: 206 });
      }
      if (method === "DELETE") {
        return new Response(null, { status: 204 });
      }
    }
    return originalFetch(input, init);
  }) as typeof fetch;

  try {
    const ticketRes = await request(app).post("/v1/admin/learn/assets/upload-url").set(headers(owner))
      .send({ contentType: "image/png", sizeBytes: pngBytes.byteLength, fileName: "diagram.png" });
    assert.equal(ticketRes.status, 201);
    const assetId = ticketRes.body.upload.assetId as string;
    const storagePath = ticketRes.body.upload.storagePath as string;
    createdAssetIds.push(assetId);
    assert.equal(ticketRes.body.upload.headers["If-None-Match"], "*");

    const completeRes = await request(app).post("/v1/admin/learn/assets/" + assetId + "/complete").set(headers(owner)).send({});
    assert.equal(completeRes.status, 201);
    assert.equal(completeRes.body.asset.provider, "R2");
    assert.equal(completeRes.body.asset.storagePath, storagePath);

    const cancelCompleted = await request(app).delete("/v1/admin/learn/assets/" + assetId + "/upload").set(headers(owner));
    assert.equal(cancelCompleted.status, 409);

    const unregisteredId = randomUUID();
    const unregisteredPath = "learn-assets/" + owner.uid + "/" + unregisteredId;
    const rejectedLesson = await request(app).post("/v1/admin/learn/lessons").set(headers(owner)).send({
      title: "Unregistered image " + suffix, summary: "Summary.", objective: "Objective.", estimatedMinutes: 5,
      slides: [{
        heading: "Slide 1", body: "Content", takeaways: [], links: [],
        images: [{ assetId: unregisteredId, storagePath: unregisteredPath, provider: "R2", url: "https://assets.quizare.example/" + unregisteredPath, alt: "Diagram" }],
      }],
      exercise: { prompt: "Prompt", deliverable: "Deliverable" },
    });
    assert.equal(rejectedLesson.status, 422);
    assert.equal(rejectedLesson.body.error.code, "INVALID_LEARN_ASSET");

    const acceptedLesson = await request(app).post("/v1/admin/learn/lessons").set(headers(owner)).send({
      title: "Registered image " + suffix, summary: "Summary.", objective: "Objective.", estimatedMinutes: 5,
      slides: [{
        heading: "Slide 1", body: "Content", takeaways: [], links: [],
        images: [{ assetId, storagePath, provider: "R2", url: completeRes.body.asset.downloadUrl, alt: "Verified diagram" }],
      }],
      exercise: { prompt: "Prompt", deliverable: "Deliverable" },
    });
    assert.equal(acceptedLesson.status, 201);
    lessonIds.push(acceptedLesson.body.lesson.id as string);

    const pendingRes = await request(app).post("/v1/admin/learn/assets/upload-url").set(headers(owner))
      .send({ contentType: "image/png", sizeBytes: pngBytes.byteLength, fileName: "cancel-me.png" });
    assert.equal(pendingRes.status, 201);
    const pendingId = pendingRes.body.upload.assetId as string;
    createdAssetIds.push(pendingId);
    const cancelPending = await request(app).delete("/v1/admin/learn/assets/" + pendingId + "/upload").set(headers(owner));
    assert.equal(cancelPending.status, 204);
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of envKeys) {
      if (previousEnv[key] === undefined) delete process.env[key];
      else process.env[key] = previousEnv[key];
    }
    for (const id of createdAssetIds) {
      await adminDb.collection("learn_assets").doc(id).delete().catch(() => {});
      await adminDb.collection("learn_asset_uploads").doc(id).delete().catch(() => {});
    }
  }
});
