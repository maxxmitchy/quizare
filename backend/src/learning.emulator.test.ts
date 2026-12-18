import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import request from "supertest";
import { adminAuth, adminDb } from "./firebase.js";
import { createApp } from "./app.js";
import { UPSHIFT_LESSONS } from "./domain/learning.js";

const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!authHost || !process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error("Auth and Firestore emulators are required. Run through npm run test:authz.");
}

const app = createApp();
const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
const createdUids: string[] = [];
const progressCollection = "upshift_learning_progress";
const feedbackCollection = "upshift_learning_feedback";
const dynamicProgressCollection = "learn_content_progress";
const createdCourseIds: string[] = [];
const createdLessonIds: string[] = [];

type Actor = { uid: string; email: string; password: string; token: string };

async function signIn(email: string, password: string): Promise<string> {
  const response = await fetch(
    `http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );
  const body = await response.json() as { idToken?: string; error?: { message?: string } };
  if (!response.ok || !body.idToken) {
    throw new Error(`Auth emulator sign-in failed: ${body.error?.message ?? response.status}`);
  }
  return body.idToken;
}

async function createActor(label: string): Promise<Actor> {
  const email = `${label}-${suffix}@example.test`;
  const password = `${randomUUID()}aA9!`;
  const user = await adminAuth.createUser({ email, password, emailVerified: true, displayName: label });
  createdUids.push(user.uid);
  await adminAuth.setCustomUserClaims(user.uid, { roles: [], admin: false });
  return { uid: user.uid, email, password, token: await signIn(email, password) };
}

const auth = (actor: Actor) => ({ Authorization: `Bearer ${actor.token}` });

async function cleanup(): Promise<void> {
  for (const uid of createdUids) {
    const records = await adminDb.collection(progressCollection).where("uid", "==", uid).get();
    const feedback = await adminDb.collection(feedbackCollection).where("uid", "==", uid).get();
    const dynamicProgress = await adminDb.collection(dynamicProgressCollection).where("uid", "==", uid).get();
    for (const record of [...records.docs, ...feedback.docs, ...dynamicProgress.docs]) await record.ref.delete();
    await adminAuth.deleteUser(uid).catch(() => {});
  }
  for (const id of createdCourseIds) await adminDb.collection("learn_courses").doc(id).delete().catch(() => {});
  for (const id of createdLessonIds) await adminDb.collection("learn_lessons").doc(id).delete().catch(() => {});
}

after(async () => { await cleanup(); });

test("UPSHIFT Learn persists private lesson progress and enforces valid transitions", async () => {
  const owner = await createActor("learn_owner");
  const other = await createActor("learn_other");

  assert.equal((await request(app).get("/v1/learn/path")).status, 401);

  const initial = await request(app).get("/v1/learn/path").set(auth(owner));
  assert.equal(initial.status, 200);
  assert.equal(initial.body.pathVersion, 1);
  assert.equal(initial.body.summary.total, UPSHIFT_LESSONS.length);
  assert.equal(initial.body.summary.completed, 0);
  assert.equal(initial.body.lessons[0].progress, "not_started");
  assert.equal(initial.body.lessons[0].currentSlideIndex, 0);
  assert.equal(initial.body.lessons[0].locked, false);
  assert.equal(initial.body.lessons[1].locked, true);
  assert.equal(initial.body.lessons[1].sections.length, 0);

  const catalog = await request(app).get("/v1/learn/catalog").set(auth(owner));
  assert.equal(catalog.status, 200);
  assert.ok(catalog.body.courses.some((course: { id: string }) => course.id === "turn-expertise-into-an-offer"));

  const course = await request(app).get("/v1/learn/courses/turn-expertise-into-an-offer").set(auth(owner));
  assert.equal(course.status, 200);
  assert.equal(course.body.modules.length, 2);
  assert.equal(course.body.modules[0].lessons[0].id, "find-a-real-problem");
  assert.equal(course.body.modules[0].lessons[1].locked, true);
  assert.equal(course.body.modules[0].lessons[1].sections.length, 0);

  const nullPayload = await request(app).post("/v1/learn/lessons/find-a-real-problem/start")
    .set(auth(owner)).set("Content-Type", "application/json").send("null");
  assert.equal(nullPayload.status, 400);

  const unknownLesson = await request(app).post("/v1/learn/lessons/not-a-real-lesson/start").set(auth(owner)).send({});
  assert.equal(unknownLesson.status, 404);
  assert.equal(unknownLesson.body.error.code, "LESSON_NOT_FOUND");

  const prematureCompletion = await request(app).post("/v1/learn/lessons/find-a-real-problem/complete")
    .set(auth(owner)).send({});
  assert.equal(prematureCompletion.status, 409);
  assert.equal(prematureCompletion.body.error.code, "LESSON_NOT_STARTED");

  const started = await request(app).post("/v1/learn/lessons/find-a-real-problem/start").set(auth(owner)).send({});
  assert.equal(started.status, 200);
  assert.equal(started.body.lesson.progress, "in_progress");
  assert.equal(typeof started.body.lesson.startedAtMs, "number");
  assert.equal(started.body.lesson.currentSlideIndex, 0);

  // Simulate an older account that already has an in-progress later lesson from before sequential locks.
  const legacyNextId = owner.uid + "_research-buyer-demand";
  await adminDb.collection(progressCollection).doc(legacyNextId).set({
    id: legacyNextId,
    uid: owner.uid,
    lessonId: "research-buyer-demand",
    pathVersion: 1,
    status: "in_progress",
    startedAtMs: 150,
    completedAtMs: null,
    currentSlideIndex: 1,
    updatedAtMs: 150,
  });

  const lockedStart = await request(app).post("/v1/learn/lessons/research-buyer-demand/start").set(auth(owner)).send({});
  assert.equal(lockedStart.status, 409);
  assert.equal(lockedStart.body.error.code, "LESSON_LOCKED");

  const lockedSlide = await request(app).post("/v1/learn/lessons/research-buyer-demand/slide")
    .set(auth(owner)).send({ currentSlideIndex: 0 });
  assert.equal(lockedSlide.status, 409);
  assert.equal(lockedSlide.body.error.code, "LESSON_LOCKED");

  const lockedCompletion = await request(app).post("/v1/learn/lessons/research-buyer-demand/complete")
    .set(auth(owner)).send({});
  assert.equal(lockedCompletion.status, 409);
  assert.equal(lockedCompletion.body.error.code, "LESSON_LOCKED");

  const invalidSlide = await request(app).post("/v1/learn/lessons/find-a-real-problem/slide")
    .set(auth(owner)).send({ currentSlideIndex: 3 });
  assert.equal(invalidSlide.status, 400);
  assert.equal(invalidSlide.body.error.code, "INVALID_LEARNING_SLIDE");

  const savedSlide = await request(app).post("/v1/learn/lessons/find-a-real-problem/slide")
    .set(auth(owner)).send({ currentSlideIndex: 1 });
  assert.equal(savedSlide.status, 200);
  assert.equal(savedSlide.body.lesson.currentSlideIndex, 1);

  const otherPath = await request(app).get("/v1/learn/path").set(auth(other));
  assert.equal(otherPath.status, 200);
  assert.equal(otherPath.body.lessons[0].progress, "not_started");
  assert.equal(otherPath.body.lessons[0].currentSlideIndex, 0);
  assert.equal(otherPath.body.summary.inProgress, 0);

  const completed = await request(app).post("/v1/learn/lessons/find-a-real-problem/complete")
    .set(auth(owner)).send({});
  assert.equal(completed.status, 200);
  assert.equal(completed.body.lesson.progress, "completed");
  assert.equal(typeof completed.body.lesson.completedAtMs, "number");

  const feedback = await request(app).post("/v1/learn/lessons/find-a-real-problem/feedback").set(auth(owner)).send({ rating: "helpful", comment: "Clear and practical." });
  assert.equal(feedback.status, 200);
  assert.equal(feedback.body.feedback.rating, "helpful");
  const storedFeedback = await adminDb.collection(feedbackCollection).doc(owner.uid + "_find-a-real-problem").get();
  assert.equal(storedFeedback.data()?.uid, owner.uid);
  assert.equal(storedFeedback.data()?.comment, "Clear and practical.");
  const invalidFeedback = await request(app).post("/v1/learn/lessons/find-a-real-problem/feedback").set(auth(owner)).send({ rating: "maybe" });
  assert.equal(invalidFeedback.status, 400);

  const unlockedNext = await request(app).post("/v1/learn/lessons/research-buyer-demand/start")
    .set(auth(owner)).send({});
  assert.equal(unlockedNext.status, 200);
  assert.equal(unlockedNext.body.lesson.progress, "in_progress");
  assert.equal(unlockedNext.body.lesson.currentSlideIndex, 1);
  assert.equal(unlockedNext.body.lesson.sections.length, 2);

  const refreshedCourse = await request(app).get("/v1/learn/courses/turn-expertise-into-an-offer").set(auth(owner));
  assert.equal(refreshedCourse.status, 200);
  assert.equal(refreshedCourse.body.modules[0].lessons[1].locked, false);
  assert.equal(refreshedCourse.body.modules[0].lessons[1].sections.length, 2);
  assert.equal(refreshedCourse.body.modules[1].lessons[0].locked, true);

  const repeatedCompletion = await request(app).post("/v1/learn/lessons/find-a-real-problem/complete")
    .set(auth(owner)).send({});
  assert.equal(repeatedCompletion.status, 200);
  assert.equal(repeatedCompletion.body.lesson.progress, "completed");

  const reloaded = await request(app).get("/v1/learn/path").set(auth(owner));
  assert.equal(reloaded.body.summary.completed, 1);
  assert.equal(reloaded.body.lessons[0].progress, "completed");
  assert.equal(reloaded.body.lessons[0].currentSlideIndex, 1);
  assert.equal(reloaded.body.lessons[1].progress, "in_progress");
  assert.equal(reloaded.body.lessons[1].currentSlideIndex, 1);

  const resume = await request(app).get("/v1/learn/dashboard").set(auth(owner));
  assert.equal(resume.status, 200);
  assert.equal(resume.body.lesson.id, "research-buyer-demand");
  assert.equal(resume.body.lesson.currentSlideIndex, 1);

  const stored = await adminDb.collection(progressCollection).doc(`${owner.uid}_find-a-real-problem`).get();
  assert.equal(stored.data()?.uid, owner.uid);
  assert.equal(stored.data()?.lessonId, "find-a-real-problem");
  assert.equal(stored.data()?.status, "completed");
  assert.equal(stored.data()?.currentSlideIndex, 1);

  await adminDb.collection(progressCollection).doc("malformed_progress").set({
    uid: owner.uid,
    lessonId: "research-buyer-demand",
    pathVersion: 1,
    status: "completed",
    startedAtMs: 10,
    completedAtMs: 20,
    updatedAtMs: 20,
  });
  const inconsistentPath = await request(app).get("/v1/learn/path").set(auth(owner));
  assert.equal(inconsistentPath.status, 503);
  assert.equal(inconsistentPath.body.error.code, "LEARNING_PROGRESS_INCONSISTENT");
});


test("learner dashboard returns the latest unfinished lesson without crossing user boundaries", async () => {
  const owner = await createActor("dashboard_resume_owner");
  const other = await createActor("dashboard_resume_other");
  const dynamicLessonId = `dashboard-resume-${suffix}`;
  createdLessonIds.push(dynamicLessonId);
  await adminDb.collection("learn_lessons").doc(dynamicLessonId).set({
    id: dynamicLessonId, title: "Latest dynamic lesson", summary: "Resume fixture.",
    objective: "Verify the latest resume target.", estimatedMinutes: 6, version: 1, status: "PUBLISHED",
    slides: [{ id: "slide-one", heading: "Resume", body: "Continue here.", takeaways: [], images: [], links: [] }],
    exercise: { prompt: "Continue.", deliverable: "A response." },
  });
  await adminDb.collection(progressCollection).doc(`${owner.uid}_find-a-real-problem`).set({
    id: `${owner.uid}_find-a-real-problem`, uid: owner.uid, lessonId: "find-a-real-problem",
    pathVersion: 1, status: "in_progress", startedAtMs: 100, completedAtMs: null,
    currentSlideIndex: 1, updatedAtMs: 100,
  });
  await adminDb.collection(dynamicProgressCollection).doc(`${owner.uid}_${dynamicLessonId}`).set({
    id: `${owner.uid}_${dynamicLessonId}`, uid: owner.uid, lessonId: dynamicLessonId,
    status: "in_progress", startedAtMs: 200, completedAtMs: null, currentSlideIndex: 1,
  });

  const latest = await request(app).get("/v1/learn/dashboard").set(auth(owner));
  assert.equal(latest.status, 200);
  assert.equal(latest.body.lesson.id, dynamicLessonId);
  assert.equal(latest.body.lesson.title, "Latest dynamic lesson");
  assert.equal(latest.body.lesson.currentSlideIndex, 1);

  const isolated = await request(app).get("/v1/learn/dashboard").set(auth(other));
  assert.equal(isolated.status, 200);
  assert.equal(isolated.body.lesson, null);
});

test("UPSHIFT catalog scopes dynamic content to linked IDs and batches private progress safely", async () => {
  const owner = await createActor("catalog_owner");
  const other = await createActor("catalog_other");
  const courseId = `catalog-course-${suffix}`;
  const linkedPublishedId = `catalog-linked-${suffix}`;
  const linkedArchivedId = `catalog-linked-archived-${suffix}`;
  const standaloneId = UPSHIFT_LESSONS[0]!.id;
  const archivedStandaloneId = `catalog-standalone-archived-${suffix}`;
  const draftId = `catalog-draft-${suffix}`;
  const unrelatedId = `catalog-unrelated-${suffix}`;
  createdCourseIds.push(courseId);
  createdLessonIds.push(linkedPublishedId, linkedArchivedId, standaloneId, archivedStandaloneId, draftId, unrelatedId);

  await adminDb.collection("learn_courses").doc(courseId).set({
    id: courseId, title: "Scoped catalogue fixture", summary: "A course used to verify challenge-scoped catalog reads.",
    audience: "Test participants", outcomes: ["Understand scoped learning content"], level: "introductory",
    estimatedMinutes: 20, topicIds: [], skillIds: [], version: 1, status: "PUBLISHED",
    modules: [{ id: "module-one", title: "Module one", purpose: "Verify linked lessons.", lessonIds: [linkedPublishedId, linkedArchivedId, linkedPublishedId] }],
  });
  const publishedLesson = (id: string, status: string) => ({
    id, title: id, summary: "Fixture lesson", objective: "Verify catalog projection.",
    estimatedMinutes: 5, version: 1, status,
    slides: [{ id: "slide-one", heading: "A heading", body: "A short lesson body.", takeaways: [], images: [], links: [] }],
    exercise: { prompt: "Apply the idea.", deliverable: "A short response." },
  });
  await Promise.all([
    adminDb.collection("learn_lessons").doc(linkedPublishedId).set(publishedLesson(linkedPublishedId, "PUBLISHED")),
    adminDb.collection("learn_lessons").doc(linkedArchivedId).set(publishedLesson(linkedArchivedId, "ARCHIVED")),
    adminDb.collection("learn_lessons").doc(standaloneId).set(publishedLesson(standaloneId, "PUBLISHED")),
    adminDb.collection("learn_lessons").doc(archivedStandaloneId).set(publishedLesson(archivedStandaloneId, "ARCHIVED")),
    adminDb.collection("learn_lessons").doc(draftId).set(publishedLesson(draftId, "DRAFT")),
    adminDb.collection("learn_lessons").doc(unrelatedId).set(publishedLesson(unrelatedId, "PUBLISHED")),
  ]);

  await adminDb.collection(dynamicProgressCollection).doc(`${owner.uid}_${linkedPublishedId}`).set({
    id: `${owner.uid}_${linkedPublishedId}`, uid: owner.uid, lessonId: linkedPublishedId,
    status: "completed", startedAtMs: 100, completedAtMs: 200, currentSlideIndex: 1,
  });
  await adminDb.collection(progressCollection).doc(`${owner.uid}_${standaloneId}`).set({
    id: `${owner.uid}_${standaloneId}`, uid: owner.uid, lessonId: standaloneId, pathVersion: 1,
    status: "in_progress", startedAtMs: 300, completedAtMs: null, currentSlideIndex: 1, updatedAtMs: 400,
  });

  const query = new URLSearchParams({
    courseIds: [courseId, "turn-expertise-into-an-offer"].join(","),
    lessonIds: [linkedPublishedId, standaloneId, archivedStandaloneId, draftId].join(","),
  });
  const response = await request(app).get(`/v1/learn/catalog?${query.toString()}`).set(auth(owner));
  assert.equal(response.status, 200);
  const dynamicCourse = response.body.courses.find((course: { id: string }) => course.id === courseId);
  assert.ok(dynamicCourse);
  assert.ok(response.body.courses.some((course: { id: string }) => course.id === "turn-expertise-into-an-offer"));
  assert.equal(dynamicCourse.progress.totalLessons, 1);
  assert.equal(dynamicCourse.progress.completedLessons, 1);
  assert.equal(dynamicCourse.progress.percentComplete, 100);
  assert.deepEqual(dynamicCourse.modules[0].lessonIds, [linkedPublishedId]);
  const dynamicCourseDetail = await request(app).get(`/v1/learn/courses/${courseId}`).set(auth(owner));
  assert.equal(dynamicCourseDetail.status, 200);
  assert.deepEqual(dynamicCourseDetail.body.modules[0].lessons.map((lesson: { id: string }) => lesson.id), [linkedPublishedId]);
  assert.equal(dynamicCourseDetail.body.course.progress.completedLessons, 1);
  assert.deepEqual(response.body.standaloneLessons.map((lesson: { id: string }) => lesson.id), [standaloneId]);
  assert.equal(response.body.standaloneLessons[0].progress, "in_progress");
  assert.equal(response.body.lessons.some((lesson: { id: string }) => lesson.id === linkedPublishedId), false);
  assert.equal(response.body.lessons.some((lesson: { id: string }) => lesson.id === unrelatedId), false);
  assert.equal(response.body.lessons.some((lesson: { id: string }) => lesson.id === draftId), false);
  assert.deepEqual(new Set(response.body.archivedLessonIds), new Set([linkedArchivedId, archivedStandaloneId]));

  // The catalogue also contains the published legacy curriculum. Validate the
  // global summary against the unique lesson identities actually represented
  // by all returned courses and standalone lessons, rather than assuming this
  // filtered request contains only the two dynamic fixture lessons.
  const returnedCourseLessonIds = response.body.courses.flatMap(
    (course: { modules: Array<{ lessonIds: string[] }> }) =>
      course.modules.flatMap((module) => module.lessonIds),
  );
  const returnedStandaloneLessonIds = response.body.standaloneLessons.map(
    (lesson: { id: string }) => lesson.id,
  );
  const returnedUniqueLessonIds = new Set([
    ...returnedCourseLessonIds,
    ...returnedStandaloneLessonIds,
  ]);
  assert.equal(response.body.summary.totalLessons, returnedUniqueLessonIds.size);
  assert.equal(response.body.summary.completedLessons, 1);
  assert.equal(dynamicCourse.progress.totalLessons, 1);
  assert.equal(dynamicCourse.progress.completedLessons, 1);
  assert.deepEqual(returnedStandaloneLessonIds, [standaloneId]);

  // A pathway that requests only the dynamic course must not inherit unrelated
  // published legacy courses or inflate its pathway-level lesson summary.
  const scopedQuery = new URLSearchParams({
    courseIds: courseId,
    lessonIds: [linkedPublishedId, standaloneId].join(","),
  });
  const scopedResponse = await request(app)
    .get("/v1/learn/catalog?" + scopedQuery.toString())
    .set(auth(owner));
  assert.equal(scopedResponse.status, 200);
  assert.deepEqual(scopedResponse.body.courses.map((course: { id: string }) => course.id), [courseId]);
  assert.equal(scopedResponse.body.summary.totalLessons, 2);
  assert.equal(scopedResponse.body.summary.completedLessons, 1);

  const otherResponse = await request(app).get(`/v1/learn/catalog?${query.toString()}`).set(auth(other));
  assert.equal(otherResponse.status, 200);
  const otherCourse = otherResponse.body.courses.find((course: { id: string }) => course.id === courseId);
  assert.equal(otherCourse.progress.completedLessons, 0);
  assert.equal(otherResponse.body.standaloneLessons[0].progress, "not_started");

  const malformed = await request(app).get("/v1/learn/catalog?courseIds=invalid%2Fdocument").set(auth(owner));
  assert.equal(malformed.status, 400);
  assert.equal(malformed.body.error.code, "INVALID_LEARNING_CATALOG_FILTER");
});

test("filtering by a single dynamic lesson does not pull in its parent course, and full dynamic course loading is isolated from legacy progress corruption", async () => {
  const learner = await createActor("dynamic_isolation");
  const courseId = `course-title-${suffix}`;
  const lessonA = `lesson-a-${suffix}`;
  const lessonB = `lesson-b-${suffix}`;
  const draftLesson = `lesson-draft-${suffix}`;
  createdCourseIds.push(courseId);
  createdLessonIds.push(lessonA, lessonB, draftLesson);

  await adminDb.collection("learn_courses").doc(courseId).set({
    id: courseId,
    title: "Multi-module dynamic course",
    summary: "Regression course",
    audience: "Challenge learners",
    outcomes: ["Complete lessons"],
    level: "introductory",
    estimatedMinutes: 30,
    topicIds: null,
    skillIds: [],
    version: 5,
    status: "PUBLISHED",
    modules: [
      null,
      {
        id: "module-1",
        title: "Module 1",
        purpose: "First module",
        lessonIds: [lessonA, lessonA, draftLesson, "nonexistent-lesson"],
      },
      {
        id: "module-2",
        title: "Module 2",
        purpose: "Second module",
        lessonIds: [lessonB],
      },
    ],
  });
  await Promise.all([
    adminDb.collection("learn_lessons").doc(lessonA).set({
      id: lessonA, title: "Lesson A", summary: "First lesson", objective: "Objective A",
      estimatedMinutes: 10, version: 1, status: "PUBLISHED",
      slides: [null, { id: "s1", heading: "Slide 1", body: "Content A", takeaways: ["Point A"], images: [], links: [] }],
      exercise: { prompt: "Prompt A", deliverable: "Deliverable A" },
    }),
    adminDb.collection("learn_lessons").doc(lessonB).set({
      id: lessonB, title: "Lesson B", summary: "Second lesson", objective: "Objective B",
      estimatedMinutes: 10, version: 1, status: "PUBLISHED",
      slides: [{ id: "s2", heading: "Slide 1", body: "Content B", takeaways: [], images: [], links: [] }],
      exercise: null,
    }),
    adminDb.collection("learn_lessons").doc(draftLesson).set({
      id: draftLesson, title: "Draft lesson", summary: "Unpublished", objective: "Draft",
      estimatedMinutes: 5, version: 1, status: "DRAFT", slides: [], exercise: {},
    }),
  ]);

  // Corrupt an unrelated legacy progress document for the learner to prove
  // dynamic course catalog requests do not fail with 503.
  await adminDb.collection(progressCollection).doc(`corrupt_${learner.uid}`).set({
    uid: learner.uid,
    lessonId: "find-a-real-problem",
    status: "invalid_status",
  });

  // 1) Requesting only lessonB must return it as a standalone lesson without
  // pulling in the entire published parent course.
  const singleLessonRes = await request(app)
    .get(`/v1/learn/catalog?lessonIds=${encodeURIComponent(lessonB)}`)
    .set(auth(learner));
  assert.equal(singleLessonRes.status, 200);
  assert.deepEqual(singleLessonRes.body.courses, []);
  assert.deepEqual(singleLessonRes.body.standaloneLessons.map((l: { id: string }) => l.id), [lessonB]);
  assert.equal(singleLessonRes.body.summary.totalLessons, 1);

  // 2) Requesting the full course returns normalized multi-module data consistently
  // across both /catalog and /courses/:courseId even with corrupted legacy progress.
  const fullCourseCatalog = await request(app)
    .get(`/v1/learn/catalog?courseIds=${encodeURIComponent(courseId)}`)
    .set(auth(learner));
  assert.equal(fullCourseCatalog.status, 200);
  assert.equal(fullCourseCatalog.body.courses.length, 1);
  const catalogCourse = fullCourseCatalog.body.courses[0];
  assert.equal(catalogCourse.id, courseId);
  assert.deepEqual(catalogCourse.topicIds, []);
  assert.equal(catalogCourse.moduleCount, 2);
  assert.equal(catalogCourse.lessonCount, 2);
  assert.deepEqual(catalogCourse.modules[0].lessonIds, [lessonA]);
  assert.deepEqual(catalogCourse.modules[1].lessonIds, [lessonB]);

  const fullCourseDetail = await request(app)
    .get(`/v1/learn/courses/${encodeURIComponent(courseId)}`)
    .set(auth(learner));
  assert.equal(fullCourseDetail.status, 200);
  assert.equal(fullCourseDetail.body.course.moduleCount, 2);
  assert.equal(fullCourseDetail.body.course.lessonCount, 2);
  assert.deepEqual(fullCourseDetail.body.modules[0].lessonIds, [lessonA]);
  assert.deepEqual(fullCourseDetail.body.modules[1].lessonIds, [lessonB]);
  assert.equal(fullCourseDetail.body.modules[0].lessons[0].sections.length, 1);
});
