import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import request from "supertest";
import { adminAuth, adminDb } from "./firebase.js";
import { createApp } from "./app.js";

const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!authHost || !process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error("Auth and Firestore emulators are required. Run through npm run test:authz.");
}

const app = createApp();
const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
const createdUids: string[] = [];
const progressCollection = "upshift_learning_progress";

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
    for (const record of records.docs) await record.ref.delete();
    await adminAuth.deleteUser(uid).catch(() => {});
  }
}

after(async () => { await cleanup(); });

test("UPSHIFT Learn persists private lesson progress and enforces valid transitions", async () => {
  const owner = await createActor("learn_owner");
  const other = await createActor("learn_other");

  assert.equal((await request(app).get("/v1/learn/path")).status, 401);

  const initial = await request(app).get("/v1/learn/path").set(auth(owner));
  assert.equal(initial.status, 200);
  assert.equal(initial.body.pathVersion, 1);
  assert.equal(initial.body.summary.total, 15);
  assert.equal(initial.body.summary.completed, 0);
  assert.equal(initial.body.lessons[0].progress, "not_started");
  assert.equal(initial.body.lessons[0].currentSlideIndex, 0);
  assert.equal(initial.body.lessons[0].locked, false);
  assert.equal(initial.body.lessons[1].locked, true);
  assert.equal(initial.body.lessons[1].sections.length, 0);

  const catalog = await request(app).get("/v1/learn/catalog").set(auth(owner));
  assert.equal(catalog.status, 200);
  assert.equal(catalog.body.courses.length, 3);
  assert.equal(catalog.body.courses[0].id, "turn-expertise-into-an-offer");

  const recommendations = await request(app).get("/v1/learn/recommendations").set(auth(owner));
  assert.equal(recommendations.status, 200);
  assert.equal(recommendations.body.recommendations[0].courseId, "turn-expertise-into-an-offer");
  assert.ok(Array.isArray(recommendations.body.recommendations[0].signals));

  const course = await request(app).get("/v1/learn/courses/turn-expertise-into-an-offer").set(auth(owner));
  assert.equal(course.status, 200);
  assert.equal(course.body.modules.length, 2);
  assert.equal(course.body.modules[0].lessons[0].id, "find-a-real-problem");
  assert.equal(course.body.modules[0].lessons[1].locked, true);
  assert.equal(course.body.modules[0].lessons[1].sections.length, 0);

  const advancedCourse = await request(app).get("/v1/learn/courses/deliver-a-reliable-advisory-sprint").set(auth(owner));
  assert.equal(advancedCourse.status, 200);
  assert.equal(advancedCourse.body.modules[0].lessons[0].locked, true);
  assert.equal(advancedCourse.body.modules[0].lessons[0].sections.length, 0);
  const prematureAdvancedStart = await request(app)
    .post("/v1/learn/lessons/define-a-bounded-engagement/start").set(auth(owner)).send({});
  assert.equal(prematureAdvancedStart.status, 409);
  assert.equal(prematureAdvancedStart.body.error.code, "LESSON_LOCKED");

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

  const prematureFeedback = await request(app).post("/v1/learn/lessons/find-a-real-problem/feedback")
    .set(auth(owner)).send({ rating: 5, usefulness: "very_useful", confidenceChange: "more_confident", nextNeed: "no_follow_up", comment: "" });
  assert.equal(prematureFeedback.status, 409);
  assert.equal(prematureFeedback.body.error.code, "LESSON_NOT_COMPLETED");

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

  const invalidFeedback = await request(app).post("/v1/learn/lessons/find-a-real-problem/feedback")
    .set(auth(owner)).send({ rating: 6, usefulness: "very_useful", confidenceChange: "more_confident", nextNeed: "no_follow_up", comment: "" });
  assert.equal(invalidFeedback.status, 400);
  const savedFeedback = await request(app).post("/v1/learn/lessons/find-a-real-problem/feedback")
    .set(auth(owner)).send({ rating: 5, usefulness: "very_useful", confidenceChange: "more_confident", nextNeed: "more_examples", comment: "A second worked example would help." });
  assert.equal(savedFeedback.status, 200);
  assert.equal(savedFeedback.body.feedback.rating, 5);
  assert.equal(typeof savedFeedback.body.feedback.createdAtMs, "number");
  const reloadedFeedback = await request(app).get("/v1/learn/lessons/find-a-real-problem/feedback").set(auth(owner));
  assert.equal(reloadedFeedback.status, 200);
  assert.equal(reloadedFeedback.body.feedback.comment, "A second worked example would help.");
  const otherFeedback = await request(app).get("/v1/learn/lessons/find-a-real-problem/feedback").set(auth(other));
  assert.equal(otherFeedback.status, 200);
  assert.equal(otherFeedback.body.feedback, null);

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


test("editorial feedback reporting requires reviewer claims and suppresses small cohorts", async () => {
  const reviewer = await createActor("learn_editorial_reviewer");
  await adminAuth.setCustomUserClaims(reviewer.uid, { roles: ["REVIEWER"], admin: false });
  reviewer.token = await signIn(reviewer.email, reviewer.password);

  const learners: Actor[] = [];
  for (let index = 0; index < 12; index += 1) {
    learners.push(await createActor("learn_feedback_" + index));
  }
  for (let index = 0; index < learners.length; index += 1) {
    const learner = learners[index]!;
    const lessonId = index < 10 ? "find-a-real-problem" : "research-buyer-demand";
    const feedbackId = learner.uid + "_" + lessonId;
    await adminDb.collection(progressCollection).doc(feedbackId).set({
      id: feedbackId,
      uid: learner.uid,
      lessonId,
      pathVersion: 1,
      status: "completed",
      startedAtMs: 100,
      completedAtMs: 200,
      updatedAtMs: 220,
      feedback: {
        rating: index === 0 ? 1 : 5,
        usefulness: "very_useful",
        confidenceChange: "more_confident",
        nextNeed: "more_examples",
        comment: "Private learner comment must never appear in editorial reports.",
        createdAtMs: 210,
        updatedAtMs: 220,
      },
    });
  }

  assert.equal((await request(app).get("/v1/learn/editorial/feedback-report")).status, 401);
  const owner = learners[0]!;
  assert.equal((await request(app).get("/v1/learn/editorial/feedback-report").set(auth(owner))).status, 403);

  const report = await request(app).get("/v1/learn/editorial/feedback-report").set(auth(reviewer));
  assert.equal(report.status, 200);
  assert.equal(report.body.minimumCohort, 10);
  const large = report.body.aggregates.find((item: { lessonId: string }) => item.lessonId === "find-a-real-problem");
  const small = report.body.aggregates.find((item: { lessonId: string }) => item.lessonId === "research-buyer-demand");
  assert.deepEqual(large, {
    lessonId: "find-a-real-problem",
    suppressed: false,
    responses: 10,
    averageRating: 4.6,
    usefulnessRate: 100,
    confidenceImprovedRate: 100,
  });
  assert.deepEqual(small, {
    lessonId: "research-buyer-demand",
    suppressed: true,
    responsesLabel: "Fewer than 10",
  });
  assert.equal(JSON.stringify(report.body).includes("Private learner comment"), false);
  assert.equal(JSON.stringify(report.body).includes(owner.uid), false);
});
