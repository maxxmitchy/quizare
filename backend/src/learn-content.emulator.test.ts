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
  const email = (admin ? "learn_admin_" : "learn_member_") + suffix + "@example.test";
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
    title: "Standalone source " + suffix, summary: "This lesson is not assigned to a course.", objective: "Use a cross-content link.",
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
    modules: [{ title: "First module", purpose: "A module with a published lesson.", lessonIds: [destinationId] }],
  });
  assert.equal(courseResponse.status, 201);
  const courseId = courseResponse.body.course.id as string;
  courseIds.push(courseId);
  const publishedCourse = await request(app).post("/v1/admin/learn/courses/" + courseId + "/publish").set(headers(owner)).send({ expectedVersion: 1 });
  assert.equal(publishedCourse.status, 200);

  // Published learning content is public and read-only. Anonymous visitors
  // can prepare for a challenge, but cannot create or change learner progress.
  const publicCatalog = await request(app).get("/v1/learn/catalog");
  assert.equal(publicCatalog.status, 200);
  assert.ok(publicCatalog.body.courses.some((item: { id: string }) => item.id === courseId));

  const legacyLesson = UPSHIFT_LESSONS[0]!;
  const legacyCourse = UPSHIFT_COURSES.find((item) => item.status === "published" && item.modules.some((module) => module.lessonIds.includes(legacyLesson.id)));
  assert.ok(legacyCourse, "a published legacy course should contain the first legacy lesson");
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
  const catalog = await request(app).get("/v1/learn/catalog").set(headers(learner));
  assert.equal(catalog.status, 200);
  const safeCourse = catalog.body.courses.find((item: { id: string }) => item.id === courseId);
  assert.equal(safeCourse.progress.completedLessons, 0);
  assert.ok(catalog.body.courses.some((item: { id: string }) => item.id === courseId));
  assert.ok(catalog.body.lessons.some((item: { id: string }) => item.id === sourceId));
  assert.ok(catalog.body.standaloneLessons.some((item: { id: string }) => item.id === sourceId));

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
    .set(headers(owner)).send({ expectedVersion: 2 });
  assert.equal(archivedSource.status, 200);
  const archivedDestination = await request(app).post("/v1/admin/learn/lessons/" + destinationId + "/archive")
    .set(headers(owner)).send({ expectedVersion: 2 });
  assert.equal(archivedDestination.status, 200);
});
