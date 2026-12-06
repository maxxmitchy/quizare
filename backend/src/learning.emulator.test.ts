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

async function createActor(label: string, paid = false): Promise<Actor> {
  const email = `${label}-${suffix}@example.test`;
  const password = `${randomUUID()}aA9!`;
  const user = await adminAuth.createUser({ email, password, emailVerified: true, displayName: label });
  createdUids.push(user.uid);
  await adminAuth.setCustomUserClaims(user.uid, { roles: [], admin: false });
  if (paid) await adminDb.collection("billing_entitlements").doc(user.uid).set({ status: "ACTIVE", verificationStatus: "VERIFIED", provider: "PAYSTACK", planId: "e2e-paid-plan", providerReference: `e2e-${user.uid}`, expiresAtMs: Date.now() + 86_400_000 });
  return { uid: user.uid, email, password, token: await signIn(email, password) };
}

const auth = (actor: Actor) => ({ Authorization: `Bearer ${actor.token}` });

async function cleanup(): Promise<void> {
  for (const uid of createdUids) {
    const records = await adminDb.collection(progressCollection).where("uid", "==", uid).get();
    for (const record of records.docs) await record.ref.delete();
    await adminDb.collection("billing_entitlements").doc(uid).delete().catch(() => {});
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
  const reviewer = await createActor("learn_editorial_reviewer", true);
  await adminAuth.setCustomUserClaims(reviewer.uid, { roles: ["REVIEWER"], admin: false });
  reviewer.token = await signIn(reviewer.email, reviewer.password);

  const learners: Actor[] = [];
  const largeLessonId = "editorial-feedback-large-" + suffix;
  const smallLessonId = "editorial-feedback-small-" + suffix;
  for (let index = 0; index < 12; index += 1) {
    learners.push(await createActor("learn_feedback_" + index));
  }
  for (let index = 0; index < learners.length; index += 1) {
    const learner = learners[index]!;
    const lessonId = index < 10 ? largeLessonId : smallLessonId;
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
  const large = report.body.aggregates.find((item: { lessonId: string }) => item.lessonId === largeLessonId);
  const small = report.body.aggregates.find((item: { lessonId: string }) => item.lessonId === smallLessonId);
  assert.deepEqual(large, {
    lessonId: largeLessonId,
    suppressed: false,
    responses: 10,
    averageRating: 4.6,
    usefulnessRate: 100,
    confidenceImprovedRate: 100,
  });
  assert.deepEqual(small, {
    lessonId: smallLessonId,
    suppressed: true,
    responsesLabel: "Fewer than 10",
  });
  assert.equal(JSON.stringify(report.body).includes("Private learner comment"), false);
  assert.equal(JSON.stringify(report.body).includes(owner.uid), false);
});


test("published editorial versions reach learners while existing progress remains pinned to its original snapshot", async () => {
  const author = await createActor("editorial_author", true);
  const reviewer = await createActor("editorial_reviewer", true);
  const publisher = await createActor("editorial_publisher");
  const learner = await createActor("editorial_learner");
  const newLearner = await createActor("editorial_new_learner");
  const unrelatedEditor = await createActor("editorial_unrelated_editor", true);
  await adminAuth.setCustomUserClaims(reviewer.uid, { roles: ["REVIEWER"], admin: false });
  reviewer.token = await signIn(reviewer.email, reviewer.password);
  await adminAuth.setCustomUserClaims(publisher.uid, { roles: ["ADMIN"], admin: false });
  publisher.token = await signIn(publisher.email, publisher.password);

  const courseId = "emulator-editorial-" + suffix;
  const lessonId = "editorial-lesson-" + suffix;
  const course = {
    id: courseId,
    title: "Editorial version one",
    summary: "A course used to verify immutable published learning content.",
    audience: "Verified emulator learners",
    outcomes: ["Apply a documented method to a bounded task."],
    level: "introductory",
    estimatedMinutes: 12,
    topicIds: ["editorial-testing"],
    skillIds: ["evidence-evaluation"],
    prerequisiteCourseIds: [],
    relatedCourseIds: [],
    modules: [{ id: "module-one", title: "Foundations", purpose: "Build the learning outcome.", lessonIds: [lessonId] }],
    lessons: [{
      id: lessonId,
      title: "Original lesson title",
      summary: "Original lesson summary.",
      estimatedMinutes: 12,
      objective: "Complete the original lesson objective.",
      sections: [{ heading: "Original section", body: "Original teaching content remains available to learners who started this version.", takeaways: ["Keep the original content snapshot."] }],
      exercise: { prompt: "Describe the original exercise.", deliverable: "An original exercise response." },
      sources: [{ title: "Editorial test reference", publisher: "QUIZARE test fixture", url: "https://example.org/editorial-reference", accessedAt: "2026-12-04" }],
    }],
  };

  try {
    assert.equal((await request(app).get("/v1/learn/editorial/workflows?queue=review").set(auth(author))).status, 403);
    const created = await request(app).post("/v1/learn/editorial/courses").set(auth(author)).send(course);
    assert.equal(created.status, 201);
    assert.equal(created.body.workflow.status, "draft");

    const unrelatedList = await request(app).get("/v1/learn/editorial/workflows").set(auth(unrelatedEditor));
    assert.equal(unrelatedList.status, 200);
    assert.equal(unrelatedList.body.workflows.some((item: { courseId: string }) => item.courseId === courseId), false);
    assert.equal((await request(app).get("/v1/learn/editorial/workflows/" + courseId).set(auth(unrelatedEditor))).status, 404);
    assert.equal((await request(app).get("/v1/learn/editorial/workflows/" + courseId).set(auth(reviewer))).status, 404);

    const submitted = await request(app).post("/v1/learn/editorial/workflows/" + courseId + "/submit").set(auth(author)).send({});
    assert.equal(submitted.status, 201);
    assert.equal(submitted.body.version.version, 1);
    assert.equal((await request(app).post("/v1/learn/editorial/workflows/" + courseId + "/review").set(auth(author)).send({ decision: "approve", note: "Self review is not allowed." })).status, 403);

    const reviewAccess = await request(app).get("/v1/learn/editorial/workflows/" + courseId).set(auth(reviewer));
    assert.equal(reviewAccess.status, 200);
    assert.equal(reviewAccess.body.workflow.status, "in_review");
    assert.equal("editorUid" in reviewAccess.body.workflow, false);
    assert.equal("authorUid" in reviewAccess.body.version, false);
    assert.equal(JSON.stringify(reviewAccess.body).includes(author.uid), false);

    const approved = await request(app).post("/v1/learn/editorial/workflows/" + courseId + "/review")
      .set(auth(reviewer)).send({ decision: "approve", note: "Sources, objectives and lesson structure reviewed." });
    assert.equal(approved.status, 200);
    assert.equal(approved.body.workflow.status, "approved");
    assert.equal((await request(app).get("/v1/learn/editorial/workflows/" + courseId).set(auth(reviewer))).status, 404);
    const publisherAccess = await request(app).get("/v1/learn/editorial/workflows/" + courseId).set(auth(publisher));
    assert.equal(publisherAccess.status, 200);
    assert.equal(publisherAccess.body.workflow.status, "approved");
    assert.equal(publisherAccess.body.version.content.title, course.title);
    assert.equal((await request(app).post("/v1/learn/editorial/workflows/" + courseId + "/publish").set(auth(reviewer)).send({})).status, 403);

    const published = await request(app).post("/v1/learn/editorial/workflows/" + courseId + "/publish").set(auth(publisher)).send({});
    assert.equal(published.status, 200);
    assert.equal(published.body.workflow.status, "published");
    assert.equal((await request(app).get("/v1/learn/editorial/workflows/" + courseId).set(auth(reviewer))).status, 404);
    assert.equal((await request(app).get("/v1/learn/editorial/workflows/" + courseId).set(auth(unrelatedEditor))).status, 404);

    const firstCatalog = await request(app).get("/v1/learn/catalog").set(auth(learner));
    assert.equal(firstCatalog.status, 200);
    assert.ok(firstCatalog.body.courses.some((item: { id: string }) => item.id === courseId));
    const started = await request(app).post("/v1/learn/lessons/" + lessonId + "/start").set(auth(learner)).send({});
    assert.equal(started.status, 200);
    assert.equal(started.body.lesson.title, "Original lesson title");

    const revision = await request(app).post("/v1/learn/editorial/workflows/" + courseId + "/revision").set(auth(author)).send({});
    assert.equal(revision.status, 200);
    const revisedCourse = {
      ...course,
      title: "Editorial version two",
      summary: "A revised summary for new learners.",
      lessons: [{
        ...course.lessons[0]!,
        title: "Revised lesson title",
        summary: "Revised lesson summary.",
        objective: "Complete the revised objective.",
        sections: [{ heading: "Revised section", body: "New learners receive the revised immutable content.", takeaways: ["New starts use the new version."] }],
      }],
    };
    const savedRevision = await request(app).put("/v1/learn/editorial/workflows/" + courseId + "/draft").set(auth(author)).send(revisedCourse);
    assert.equal(savedRevision.status, 200);
    const submittedRevision = await request(app).post("/v1/learn/editorial/workflows/" + courseId + "/submit").set(auth(author)).send({});
    assert.equal(submittedRevision.status, 201);
    assert.equal(submittedRevision.body.version.version, 2);
    assert.equal((await request(app).post("/v1/learn/editorial/workflows/" + courseId + "/review").set(auth(reviewer))
      .send({ decision: "approve", note: "The revised content and sources have been reviewed." })).status, 200);
    assert.equal((await request(app).post("/v1/learn/editorial/workflows/" + courseId + "/publish").set(auth(publisher)).send({})).status, 200);

    const existingLearnerCourse = await request(app).get("/v1/learn/courses/" + courseId).set(auth(learner));
    assert.equal(existingLearnerCourse.status, 200);
    assert.equal(existingLearnerCourse.body.course.title, "Editorial version two");
    assert.equal(existingLearnerCourse.body.modules[0].lessons[0].title, "Original lesson title");
    const existingLessonAgain = await request(app).post("/v1/learn/lessons/" + lessonId + "/start").set(auth(learner)).send({});
    assert.equal(existingLessonAgain.body.lesson.title, "Original lesson title");

    const newLearnerCourse = await request(app).get("/v1/learn/courses/" + courseId).set(auth(newLearner));
    assert.equal(newLearnerCourse.status, 200);
    assert.equal(newLearnerCourse.body.modules[0].lessons[0].title, "Revised lesson title");
  } finally {
    await adminDb.collection("upshift_editorial_workflows").doc(courseId).delete().catch(() => {});
    await adminDb.collection("upshift_published_courses").doc(courseId).delete().catch(() => {});
    for (const collection of ["upshift_editorial_versions", "upshift_editorial_events"]) {
      const records = await adminDb.collection(collection).where("courseId", "==", courseId).get();
      for (const record of records.docs) await record.ref.delete();
    }
  }
});


test("editorial changes-requested revisions preserve the rejected snapshot and enforce three-person separation", async () => {
  const author = await createActor("editorial_revision_author", true);
  const reviewer = await createActor("editorial_revision_reviewer", true);
  const publisher = await createActor("editorial_revision_publisher");
  await adminAuth.setCustomUserClaims(reviewer.uid, { roles: ["REVIEWER"], admin: false });
  reviewer.token = await signIn(reviewer.email, reviewer.password);
  await adminAuth.setCustomUserClaims(publisher.uid, { roles: ["ADMIN"], admin: false });
  publisher.token = await signIn(publisher.email, publisher.password);

  const courseId = "emulator-editorial-review-" + suffix;
  const lessonId = "editorial-review-lesson-" + suffix;
  const course = {
    id: courseId,
    title: "Editorial review lifecycle",
    summary: "A course used to verify requested changes and immutable review snapshots.",
    audience: "Verified emulator learners",
    outcomes: ["Apply a documented review process to a bounded task."],
    level: "introductory",
    estimatedMinutes: 10,
    topicIds: ["editorial-testing"],
    skillIds: ["review-practice"],
    prerequisiteCourseIds: [],
    relatedCourseIds: [],
    modules: [{ id: "review-module", title: "Review", purpose: "Practice review and revision.", lessonIds: [lessonId] }],
    lessons: [{
      id: lessonId,
      title: "Initial submitted lesson",
      summary: "The first immutable lesson snapshot.",
      estimatedMinutes: 10,
      objective: "Explain the initial review process.",
      sections: [{ heading: "Initial content", body: "This submitted content must remain unchanged after a revision is requested.", takeaways: ["Submitted snapshots are immutable."] }],
      exercise: { prompt: "Describe the initial review.", deliverable: "A review note." },
      sources: [{ title: "Editorial review fixture", publisher: "QUIZARE test fixture", url: "https://example.org/editorial-review", accessedAt: "2026-12-04" }],
    }],
  };

  try {
    const created = await request(app).post("/v1/learn/editorial/courses").set(auth(author)).send(course);
    assert.equal(created.status, 201);
    const firstSubmission = await request(app).post("/v1/learn/editorial/workflows/" + courseId + "/submit").set(auth(author)).send({});
    assert.equal(firstSubmission.status, 201);
    const firstVersion = firstSubmission.body.version as { id: string; contentHash: string; content: { title: string } };

    const requested = await request(app).post("/v1/learn/editorial/workflows/" + courseId + "/review")
      .set(auth(reviewer)).send({ decision: "request_changes", note: "Clarify the worked example and strengthen the lesson objective." });
    assert.equal(requested.status, 200);
    assert.equal(requested.body.workflow.status, "changes_requested");

    const rejectedSnapshot = await adminDb.collection("upshift_editorial_versions").doc(firstVersion.id).get();
    assert.equal(rejectedSnapshot.data()?.status, "changes_requested");
    assert.equal(rejectedSnapshot.data()?.contentHash, firstVersion.contentHash);
    assert.equal(rejectedSnapshot.data()?.content.title, firstVersion.content.title);

    const prematurePublish = await request(app).post("/v1/learn/editorial/workflows/" + courseId + "/publish")
      .set(auth(publisher)).send({});
    assert.equal(prematurePublish.status, 409);

    const saved = await request(app).put("/v1/learn/editorial/workflows/" + courseId + "/draft")
      .set(auth(author)).send({
        ...course,
        title: "Editorial review lifecycle — revised",
        lessons: [{
          ...course.lessons[0]!,
          title: "Revised submitted lesson",
          objective: "Explain the review process and document a clear worked example.",
          sections: [{ heading: "Revised content", body: "The revised snapshot adds the requested worked example while preserving the original submitted version.", takeaways: ["Revisions create new immutable snapshots."] }],
        }],
      });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.workflow.status, "draft");

    const secondSubmission = await request(app).post("/v1/learn/editorial/workflows/" + courseId + "/submit").set(auth(author)).send({});
    assert.equal(secondSubmission.status, 201);
    assert.equal(secondSubmission.body.version.version, 2);
    assert.notEqual(secondSubmission.body.version.contentHash, firstVersion.contentHash);
    const secondReview = await request(app).post("/v1/learn/editorial/workflows/" + courseId + "/review")
      .set(auth(reviewer)).send({ decision: "approve", note: "The revised objective and worked example now meet the review criteria." });
    assert.equal(secondReview.status, 200);
    assert.equal(secondReview.body.workflow.status, "approved");

    assert.equal((await request(app).post("/v1/learn/editorial/workflows/" + courseId + "/publish").set(auth(author)).send({})).status, 403);
    assert.equal((await request(app).post("/v1/learn/editorial/workflows/" + courseId + "/publish").set(auth(reviewer)).send({})).status, 403);
    const published = await request(app).post("/v1/learn/editorial/workflows/" + courseId + "/publish").set(auth(publisher)).send({});
    assert.equal(published.status, 200);
    assert.equal(published.body.workflow.status, "published");

    const firstVersionAfterPublish = await adminDb.collection("upshift_editorial_versions").doc(firstVersion.id).get();
    assert.equal(firstVersionAfterPublish.data()?.status, "changes_requested");
    assert.equal(firstVersionAfterPublish.data()?.contentHash, firstVersion.contentHash);
    const publishedCourse = await adminDb.collection("upshift_published_courses").doc(courseId).get();
    assert.equal(publishedCourse.data()?.version, 2);
    assert.equal(publishedCourse.data()?.contentHash, secondSubmission.body.version.contentHash);
  } finally {
    await adminDb.collection("upshift_editorial_workflows").doc(courseId).delete().catch(() => {});
    await adminDb.collection("upshift_published_courses").doc(courseId).delete().catch(() => {});
    for (const collection of ["upshift_editorial_versions", "upshift_editorial_events"]) {
      const records = await adminDb.collection(collection).where("courseId", "==", courseId).get();
      for (const record of records.docs) await record.ref.delete();
    }
  }
});

test("published editorial revisions preserve lesson identity and reject unpublished course references", async () => {
  const author = await createActor("editorial_constraints_author", true);
  const reviewer = await createActor("editorial_constraints_reviewer", true);
  const publisher = await createActor("editorial_constraints_publisher");
  await adminAuth.setCustomUserClaims(reviewer.uid, { roles: ["REVIEWER"], admin: false });
  reviewer.token = await signIn(reviewer.email, reviewer.password);
  await adminAuth.setCustomUserClaims(publisher.uid, { roles: ["ADMIN"], admin: false });
  publisher.token = await signIn(publisher.email, publisher.password);

  const sequenceCourseId = "editorial-sequence-constraints-" + suffix;
  const referenceCourseId = "editorial-reference-constraints-" + suffix;
  const makeCourse = (courseId: string) => {
    const firstLessonId = courseId + "-first";
    const secondLessonId = courseId + "-second";
    const lesson = (id: string, title: string) => ({
      id,
      title,
      summary: "A lesson used to verify safe editorial publication constraints.",
      estimatedMinutes: 10,
      objective: "Explain the practice and produce a documented example.",
      sections: [{ heading: "Apply the practice", body: "Use a clear sequence, preserve evidence and record the decision so another person can understand the work.", takeaways: ["Keep the published lesson sequence stable."] }],
      exercise: { prompt: "Describe how the practice applies to a realistic task.", deliverable: "A short documented example." },
      sources: [{ title: "Editorial publication constraint fixture", publisher: "QUIZARE test fixture", url: "https://example.org/editorial-publication-constraints", accessedAt: "2026-12-04" }],
    });
    return {
      id: courseId,
      title: "Editorial publication constraints",
      summary: "A test course for safe revisions of published learning content.",
      audience: "Verified emulator learners",
      outcomes: ["Preserve learner progress when revising published content."],
      level: "introductory",
      estimatedMinutes: 20,
      topicIds: ["editorial-testing"],
      skillIds: ["content-governance"],
      prerequisiteCourseIds: [] as string[],
      relatedCourseIds: [] as string[],
      modules: [{ id: "core-module", title: "Core practice", purpose: "Keep the lesson sequence stable across published revisions.", lessonIds: [firstLessonId, secondLessonId] }],
      lessons: [lesson(firstLessonId, "First lesson"), lesson(secondLessonId, "Second lesson")],
    };
  };

  const createAndPublish = async (course: ReturnType<typeof makeCourse>) => {
    assert.equal((await request(app).post("/v1/learn/editorial/courses").set(auth(author)).send(course)).status, 201);
    const submitted = await request(app).post("/v1/learn/editorial/workflows/" + course.id + "/submit").set(auth(author)).send({});
    assert.equal(submitted.status, 201);
    const reviewed = await request(app).post("/v1/learn/editorial/workflows/" + course.id + "/review")
      .set(auth(reviewer)).send({ decision: "approve", note: "The content structure and learning outcomes have been checked." });
    assert.equal(reviewed.status, 200);
    const published = await request(app).post("/v1/learn/editorial/workflows/" + course.id + "/publish").set(auth(publisher)).send({});
    assert.equal(published.status, 200);
    return published;
  };

  try {
    const sequenceCourse = makeCourse(sequenceCourseId);
    await createAndPublish(sequenceCourse);
    const originalSequenceSnapshot = await adminDb.collection("upshift_published_courses").doc(sequenceCourseId).get();
    const originalSequenceHash = originalSequenceSnapshot.data()?.contentHash;
    assert.equal(originalSequenceSnapshot.data()?.version, 1);

    assert.equal((await request(app).post("/v1/learn/editorial/workflows/" + sequenceCourseId + "/revision")
      .set(auth(author)).send({})).status, 200);
    const reordered = {
      ...sequenceCourse,
      title: "Editorial publication constraints — reordered",
      modules: [{ ...sequenceCourse.modules[0]!, lessonIds: [...sequenceCourse.modules[0]!.lessonIds].reverse() }],
    };
    assert.equal((await request(app).put("/v1/learn/editorial/workflows/" + sequenceCourseId + "/draft")
      .set(auth(author)).send(reordered)).status, 200);
    assert.equal((await request(app).post("/v1/learn/editorial/workflows/" + sequenceCourseId + "/submit")
      .set(auth(author)).send({})).status, 201);
    assert.equal((await request(app).post("/v1/learn/editorial/workflows/" + sequenceCourseId + "/review")
      .set(auth(reviewer)).send({ decision: "approve", note: "The revised lesson content is sound, subject to preserving sequence." })).status, 200);
    const reorderedPublish = await request(app).post("/v1/learn/editorial/workflows/" + sequenceCourseId + "/publish")
      .set(auth(publisher)).send({});
    assert.equal(reorderedPublish.status, 409);
    assert.equal(reorderedPublish.body.error.code, "EDITORIAL_LESSON_SEQUENCE_CHANGE_BLOCKED");
    const unchangedSequenceSnapshot = await adminDb.collection("upshift_published_courses").doc(sequenceCourseId).get();
    assert.equal(unchangedSequenceSnapshot.data()?.version, 1);
    assert.equal(unchangedSequenceSnapshot.data()?.contentHash, originalSequenceHash);

    const referenceCourse = makeCourse(referenceCourseId);
    await createAndPublish(referenceCourse);
    const originalReferenceSnapshot = await adminDb.collection("upshift_published_courses").doc(referenceCourseId).get();
    const originalReferenceHash = originalReferenceSnapshot.data()?.contentHash;

    assert.equal((await request(app).post("/v1/learn/editorial/workflows/" + referenceCourseId + "/revision")
      .set(auth(author)).send({})).status, 200);
    const danglingReference = {
      ...referenceCourse,
      title: "Editorial publication constraints — dangling reference",
      relatedCourseIds: ["unpublished-template-" + suffix],
    };
    assert.equal((await request(app).put("/v1/learn/editorial/workflows/" + referenceCourseId + "/draft")
      .set(auth(author)).send(danglingReference)).status, 200);
    assert.equal((await request(app).post("/v1/learn/editorial/workflows/" + referenceCourseId + "/submit")
      .set(auth(author)).send({})).status, 201);
    assert.equal((await request(app).post("/v1/learn/editorial/workflows/" + referenceCourseId + "/review")
      .set(auth(reviewer)).send({ decision: "approve", note: "The revised lesson content is sound, but its catalogue references must resolve." })).status, 200);
    const danglingPublish = await request(app).post("/v1/learn/editorial/workflows/" + referenceCourseId + "/publish")
      .set(auth(publisher)).send({});
    assert.equal(danglingPublish.status, 409);
    assert.equal(danglingPublish.body.error.code, "EDITORIAL_COURSE_REFERENCE_NOT_PUBLISHED");
    const unchangedReferenceSnapshot = await adminDb.collection("upshift_published_courses").doc(referenceCourseId).get();
    assert.equal(unchangedReferenceSnapshot.data()?.version, 1);
    assert.equal(unchangedReferenceSnapshot.data()?.contentHash, originalReferenceHash);
  } finally {
    for (const courseId of [sequenceCourseId, referenceCourseId]) {
      await adminDb.collection("upshift_editorial_workflows").doc(courseId).delete().catch(() => {});
      await adminDb.collection("upshift_published_courses").doc(courseId).delete().catch(() => {});
      for (const collection of ["upshift_editorial_versions", "upshift_editorial_events"]) {
        const records = await adminDb.collection(collection).where("courseId", "==", courseId).get();
        for (const record of records.docs) await record.ref.delete();
      }
    }
  }
});

test("editorial draft creation cannot shadow built-in or orphaned published course IDs", async () => {
  const author = await createActor("editorial_course_id_guard_author", true);
  const reservedCourseId = "turn-expertise-into-an-offer";
  const orphanedPublishedCourseId = "orphaned-published-course-" + suffix;
  const makeDraft = (id: string) => ({
    id,
    title: "Course identity guard",
    summary: "A valid course used to test course ID ownership boundaries.",
    audience: "Verified emulator learners",
    outcomes: ["Preserve unique ownership of published course identities."],
    level: "introductory",
    estimatedMinutes: 10,
    topicIds: ["editorial-testing"],
    skillIds: ["content-governance"],
    prerequisiteCourseIds: [],
    relatedCourseIds: [],
    modules: [{ id: "identity-module", title: "Identity", purpose: "Protect course identity and publication ownership.", lessonIds: ["identity-lesson"] }],
    lessons: [{
      id: "identity-lesson",
      title: "Protect course identity",
      summary: "A lesson for course ID ownership tests.",
      estimatedMinutes: 10,
      objective: "Explain why published course IDs must have a single owner.",
      sections: [{ heading: "Keep identities stable", body: "A published course ID is a stable reference for learner progress, catalogue links and editorial history. A new draft must not claim an identity that already belongs to a built-in or published course.", takeaways: ["Create new courses with unique IDs.", "Use the existing workflow to revise a published course."] }],
      exercise: { prompt: "Describe how to safely revise a course without changing its identity.", deliverable: "A short revision-control note." },
      sources: [{ title: "Editorial course identity fixture", publisher: "QUIZARE test fixture", url: "https://example.org/editorial-course-identity", accessedAt: "2026-12-04" }],
    }],
  });

  try {
    const reserved = await request(app).post("/v1/learn/editorial/courses").set(auth(author)).send(makeDraft(reservedCourseId));
    assert.equal(reserved.status, 409);
    assert.equal(reserved.body.error.code, "EDITORIAL_COURSE_ID_RESERVED");

    await adminDb.collection("upshift_published_courses").doc(orphanedPublishedCourseId).set({
      courseId: orphanedPublishedCourseId,
      version: 1,
      versionId: orphanedPublishedCourseId + "_v1",
      contentHash: "fixture-hash",
      content: {},
      publishedAtMs: Date.now(),
      publishedBy: "fixture-publisher",
      reviewerUid: "fixture-reviewer",
    });
    const orphaned = await request(app).post("/v1/learn/editorial/courses").set(auth(author)).send(makeDraft(orphanedPublishedCourseId));
    assert.equal(orphaned.status, 409);
    assert.equal(orphaned.body.error.code, "EDITORIAL_COURSE_ALREADY_PUBLISHED");
    assert.equal((await adminDb.collection("upshift_editorial_workflows").doc(orphanedPublishedCourseId).get()).exists, false);
  } finally {
    await adminDb.collection("upshift_published_courses").doc(orphanedPublishedCourseId).delete().catch(() => {});
  }
});

