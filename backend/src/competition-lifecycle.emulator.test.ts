import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { after, test } from "node:test";
import request from "supertest";
import type { Response } from "superagent";
import { adminAuth, adminDb } from "./firebase.js";
import { createApp } from "./app.js";

const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!authHost || !process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error("Auth and Firestore emulators are required. Run through npm run test:authz.");
}

const app = createApp();
const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
const createdUids: string[] = [];
let quizId = "";
let attemptId = "";
let secondAttemptId = "";
let thirdAttemptId = "";
let categoryId = "";
const scaleQuizIds: string[] = [];
const notificationBodies: string[] = [];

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

async function createActor(label: string, roles: string[] = []): Promise<Actor> {
  const email = `${label}-${suffix}@example.test`;
  const password = `Quizare-Lifecycle-${suffix}-2026!`;
  const user = await adminAuth.createUser({ email, password, emailVerified: true, displayName: label });
  createdUids.push(user.uid);
  await adminAuth.setCustomUserClaims(user.uid, { roles, admin: roles.includes("ADMIN") });
  await adminDb.collection("role_assignments").doc(user.uid).set({ uid: user.uid, roles });
  await adminDb.collection("users").doc(user.uid).set({
    uid: user.uid,
    displayName: label,
    handle: `${label.toLowerCase()}_${suffix}`,
    bio: "",
    quizzesPlayed: 0,
    quizzesWon: 0,
    suspended: false,
  });
  return { uid: user.uid, email, password, token: await signIn(email, password) };
}

const auth = (actor: Actor) => ({ Authorization: `Bearer ${actor.token}` });

async function removeQuery(collectionName: string, field: string, value: string): Promise<void> {
  const snapshot = await adminDb.collection(collectionName).where(field, "==", value).get();
  for (let offset = 0; offset < snapshot.docs.length; offset += 400) {
    const batch = adminDb.batch();
    snapshot.docs.slice(offset, offset + 400).forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
  }
}

async function cleanup(): Promise<void> {
  if (quizId) {
    const quizRef = adminDb.collection("quizzes").doc(quizId);
    for (const subcollection of ["questions", "answer_keys"]) {
      const children = await quizRef.collection(subcollection).get();
      for (const child of children.docs) await child.ref.delete();
    }
    await quizRef.delete().catch(() => {});
    for (const collectionName of [
      "quiz_registrations", "quiz_attempts", "quiz_answers", "quiz_results",
      "fairplay_cases", "leaderboards", "quiz_reviews", "quiz_moderation",
      "quiz_invitations", "prize_allocations",
    ]) await removeQuery(collectionName, "quizId", quizId);
    if (attemptId) {
      await adminDb.collection("quiz_results").doc(attemptId).delete().catch(() => {});
      await adminDb.collection("fairplay_cases").doc(`fp_${attemptId}`).delete().catch(() => {});
    }
    const auditTargets = [quizId, attemptId, secondAttemptId, thirdAttemptId].filter(Boolean);
    for (const targetId of auditTargets) {
      const audit = await adminDb.collection("audit_logs").where("targetId", "==", targetId).get();
      await Promise.all(audit.docs.map((doc) => doc.ref.delete()));
    }
  }
  for (const body of notificationBodies) await removeQuery("notifications", "body", body);
  for (const scaledQuizId of scaleQuizIds) {
    const quizRef = adminDb.collection("quizzes").doc(scaledQuizId);
    for (const subcollection of ["questions", "answer_keys"]) {
      const children = await quizRef.collection(subcollection).get();
      for (const child of children.docs) await child.ref.delete();
    }
    for (const parentCollection of ["leaderboards", "result_finalization_jobs"]) {
      const parentRef = adminDb.collection(parentCollection).doc(scaledQuizId);
      const entries = await parentRef.collection("entries").get();
      for (let offset = 0; offset < entries.docs.length; offset += 400) {
        const batch = adminDb.batch();
        entries.docs.slice(offset, offset + 400).forEach((doc) => batch.delete(doc.ref));
        await batch.commit();
      }
      await parentRef.delete().catch(() => {});
    }
    for (const collectionName of ["quiz_attempts", "quiz_results", "quiz_registrations", "prize_allocations"]) {
      await removeQuery(collectionName, "quizId", scaledQuizId);
    }
    const rewardClaimRef = adminDb.collection("reward_challenge_claims").doc(scaledQuizId);
    const rewardCandidates = await rewardClaimRef.collection("candidates").get();
    for (let offset = 0; offset < rewardCandidates.docs.length; offset += 400) {
      const batch = adminDb.batch();
      rewardCandidates.docs.slice(offset, offset + 400).forEach((doc) => batch.delete(doc.ref));
      await batch.commit();
    }
    await rewardClaimRef.delete().catch(() => {});
    const audits = await adminDb.collection("audit_logs").where("targetId", "==", scaledQuizId).get();
    await Promise.all(audits.docs.map((doc) => doc.ref.delete()));
    await adminDb.collection("quizzes").doc(scaledQuizId).delete().catch(() => {});
  }
  if (categoryId) {
    await adminDb.collection("categories").doc(categoryId).delete().catch(() => {});
  }
  await Promise.all(createdUids.map(async (uid) => {
    await adminDb.collection("users").doc(uid).delete().catch(() => {});
    await adminDb.collection("role_assignments").doc(uid).delete().catch(() => {});
    await adminAuth.deleteUser(uid).catch(() => {});
  }));
}

after(async () => { await cleanup(); });

test("question revision notifications page registrations and deduplicate the reviewer", async () => {
  const creator = await createActor("revision_notify_creator");
  const reviewer = await createActor("revision_notify_reviewer", ["REVIEWER"]);
  const quizIdForNotifications = `revision_notify_${suffix}`;
  scaleQuizIds.push(quizIdForNotifications);
  const title = `Revision notification pagination ${suffix}`;
  const quizRef = adminDb.collection("quizzes").doc(quizIdForNotifications);
  const startTimeMs = Date.now() + 72 * 60 * 60 * 1000;
  await quizRef.set({
    id: quizIdForNotifications,
    title,
    creatorId: creator.uid,
    reviewerId: reviewer.uid,
    status: "APPROVED",
    questionSetRevision: 1,
    questionDocumentIds: ["question-one"],
    questionCount: 1,
    questionTimerSeconds: 10,
    startTimeMs,
    durationSeconds: 11,
    endTimeMs: startTimeMs + 11_000,
  });
  await quizRef.collection("questions").doc("question-one").set({
    id: "question-one", orderIndex: 0,
  });

  const registrations = Array.from({ length: 401 }, (_, index) => ({
    id: `reg_${quizIdForNotifications}_${index}`,
    quizId: quizIdForNotifications,
    userId: index === 0 ? reviewer.uid : `notification_member_${suffix}_${index}`,
  }));
  for (let offset = 0; offset < registrations.length; offset += 400) {
    const batch = adminDb.batch();
    for (const registration of registrations.slice(offset, offset + 400)) {
      batch.set(adminDb.collection("quiz_registrations").doc(registration.id), registration);
    }
    await batch.commit();
  }

  const reviewMessage = `A new question-set revision for “${title}” is ready. Fresh independent review is required before registration can reopen.`;
  const participantMessage = `The host updated the question set for “${title}”. Your registration remains active while the revised questions go through independent review.`;
  notificationBodies.push(reviewMessage, participantMessage);

  const response = await request(app).patch(`/v1/quizzes/${quizIdForNotifications}/question-changes`)
    .set(auth(creator)).send({
      expectedRevision: 1,
      questionChanges: [],
      questionTimerSeconds: 12,
    });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.resubmittedForReview, true);

  const [reviewerNotifications, participantNotifications] = await Promise.all([
    adminDb.collection("notifications").where("body", "==", reviewMessage).get(),
    adminDb.collection("notifications").where("body", "==", participantMessage).get(),
  ]);
  assert.equal(reviewerNotifications.size, 1);
  assert.equal(participantNotifications.size, 400);
  assert.equal(new Set(participantNotifications.docs.map((doc) => doc.data().userId)).size, 400);
  assert.equal(participantNotifications.docs.some((doc) => doc.data().userId === reviewer.uid), false);
});

test("complete free competition lifecycle is trusted, role-separated and publishes verified results", async () => {
  const creator = await createActor("lifecycle_creator");
  const reviewer = await createActor("lifecycle_reviewer", ["REVIEWER"]);
  const moderator = await createActor("lifecycle_moderator", ["MODERATOR"]);
  const participant = await createActor("lifecycle_participant");
  const secondParticipant = await createActor("lifecycle_second_participant");
  const thirdParticipant = await createActor("lifecycle_third_participant");
  const appealModerator = await createActor("lifecycle_appeal_moderator", ["MODERATOR"]);
  const deadlineParticipant = await createActor("lifecycle_deadline_participant");

  categoryId = `cat_lifecycle_${suffix}`;
  await adminDb.collection("categories").doc(categoryId).set({
    id: categoryId,
    name: "Lifecycle test category",
    moderationStatus: "APPROVED",
    isOfficial: false,
  });

  const startTimeMs = Date.now() + 48 * 60 * 60 * 1000;
  const created = await request(app).post("/v1/quizzes").set(auth(creator)).send({
    title: "Complete Lifecycle Emulator Challenge",
    description: "A complete creator-to-participant integration acceptance challenge.",
    categoryId,
    categoryName: "Lifecycle test category",
    difficulty: "INTERMEDIATE",
    visibility: "PUBLIC",
    startTimeMs,
    questionTimerSeconds: 10,
    entryFeeMinor: 0,
    currency: "NGN",
    prizeSplit: { firstPercent: 60, secondPercent: 30, thirdPercent: 10 },
    scoringConfig: { pointsPerCorrect: 10, negativeMarking: 0, tieBreakerRule: "MODERATOR_REVIEW" },
    tags: ["lifecycle"],
    reviewerId: reviewer.uid,
    reviewerName: "Lifecycle Reviewer",
    questions: [{
      id: `lifecycle_question_${suffix}`,
      prompt: "Which option represents the correct lifecycle test answer?",
      options: ["Option A", "Option B", "Option C", "Option D"],
      difficulty: "INTERMEDIATE",
      correctOptionIndex: 1,
      explanation: "Option B is the authoritative answer for this test.",
      sourceReference: "QUIZARE lifecycle emulator fixture",
      categoryTag: "Integration",
      includeInPool: true,
    }],
    submitImmediately: false,
  });

  assert.equal(created.status, 201, JSON.stringify(created.body));
  quizId = created.body.quiz.id as string;
  assert.equal(created.body.quiz.status, "DRAFT");
  assert.equal(created.body.quiz.questionSetRevision, 1);

  const invalidReviewerPayload = {
    title: "Reviewer eligibility must be server enforced",
    description: "A valid challenge payload used to verify reviewer assignment authorization.",
    categoryId,
    categoryName: "Lifecycle test category",
    difficulty: "INTERMEDIATE",
    visibility: "PUBLIC",
    startTimeMs: Date.now() + 72 * 60 * 60 * 1000,
    questionTimerSeconds: 10,
    entryFeeMinor: 0,
    currency: "NGN",
    prizeSplit: { firstPercent: 60, secondPercent: 30, thirdPercent: 10 },
    scoringConfig: { pointsPerCorrect: 10, negativeMarking: 0, tieBreakerRule: "FASTEST_TOTAL_TIME" },
    tags: ["reviewer-eligibility"],
    questions: [{
      id: `eligibility_question_${suffix}`,
      prompt: "Which option is valid for this reviewer authorization fixture?",
      options: ["Option A", "Option B", "Option C", "Option D"],
      difficulty: "INTERMEDIATE",
      correctOptionIndex: 1,
      explanation: "Option B is the fixture answer.",
      sourceReference: "QUIZARE reviewer eligibility emulator fixture",
      categoryTag: "Integration",
      includeInPool: true,
    }],
    submitImmediately: false,
  };
  const reviewerRoleRef = adminDb.collection("role_assignments").doc(reviewer.uid);
  await reviewerRoleRef.delete();
  const missingAssignment = await request(app).post("/v1/quizzes").set(auth(creator)).send({
    ...invalidReviewerPayload, reviewerId: reviewer.uid, reviewerName: "Lifecycle Reviewer",
  });
  assert.equal(missingAssignment.status, 422);
  assert.equal(missingAssignment.body.error.code, "REVIEWER_NOT_ELIGIBLE");
  await reviewerRoleRef.set({ uid: reviewer.uid, roles: ["REVIEWER"] });

  const participantRoleRef = adminDb.collection("role_assignments").doc(participant.uid);
  await participantRoleRef.set({ uid: participant.uid, roles: ["REVIEWER"] });
  const missingClaim = await request(app).post("/v1/quizzes").set(auth(creator)).send({
    ...invalidReviewerPayload, reviewerId: participant.uid, reviewerName: "Unprivileged Participant",
  });
  assert.equal(missingClaim.status, 422);
  assert.equal(missingClaim.body.error.code, "REVIEWER_NOT_ELIGIBLE");
  await participantRoleRef.set({ uid: participant.uid, roles: [] });

  const questionRef = adminDb.collection("quizzes").doc(quizId).collection("questions").doc(`lifecycle_question_${suffix}`);
  const answerKeyRef = adminDb.collection("quizzes").doc(quizId).collection("answer_keys").doc(`lifecycle_question_${suffix}`);
  const [savedQuestion, savedAnswerKey] = await Promise.all([questionRef.get(), answerKeyRef.get()]);
  assert.equal(savedQuestion.exists, true);
  assert.equal(savedAnswerKey.exists, true);
  const targetedQuestionUpdate = await request(app).patch(`/v1/quizzes/${quizId}/question-changes`).set(auth(creator)).send({
    expectedRevision: 1,
    questionChanges: [{
      question: { ...savedQuestion.data(), timerSeconds: 25 },
      answerKey: savedAnswerKey.data(),
    }],
  });
  assert.equal(targetedQuestionUpdate.status, 200, JSON.stringify(targetedQuestionUpdate.body));
  assert.equal(targetedQuestionUpdate.body.questionSetRevision, 2);
  assert.equal((await questionRef.get()).data()?.timerSeconds, 25);

  const timerOnlyUpdate = await request(app).patch(`/v1/quizzes/${quizId}/question-changes`).set(auth(creator)).send({
    expectedRevision: 2,
    questionChanges: [],
    questionTimerSeconds: 30,
  });
  assert.equal(timerOnlyUpdate.status, 200, JSON.stringify(timerOnlyUpdate.body));
  assert.equal(timerOnlyUpdate.body.questionSetRevision, 3);
  assert.equal((await adminDb.collection("quizzes").doc(quizId).get()).data()?.questionTimerSeconds, 30);

  const participantCannotSubmit = await request(app).post(`/v1/quizzes/${quizId}/submit`).set(auth(participant)).send({});
  assert.equal(participantCannotSubmit.status, 403);

  const submitted = await request(app).post(`/v1/quizzes/${quizId}/submit`).set(auth(creator)).send({});
  assert.equal(submitted.status, 200);
  assert.equal((await adminDb.collection("quizzes").doc(quizId).get()).data()?.status, "SUBMITTED_FOR_REVIEW");

  const creatorCannotReviewOwnQuiz = await request(app).post(`/v1/quizzes/${quizId}/review`)
    .set(auth(creator)).send({ decision: "APPROVED", note: "Creator must not review this quiz.", expectedRevision: 3 });
  assert.equal(creatorCannotReviewOwnQuiz.status, 403);

  const staleReview = await request(app).post(`/v1/quizzes/${quizId}/review`).set(auth(reviewer)).send({
    decision: "APPROVED",
    note: "This decision was opened against an outdated question set.",
    expectedRevision: 2,
  });
  assert.equal(staleReview.status, 409);
  assert.equal(staleReview.body.error.code, "QUESTION_SET_REVISION_CONFLICT");
  assert.equal((await adminDb.collection("quizzes").doc(quizId).get()).data()?.status, "SUBMITTED_FOR_REVIEW");

  const invalidFlagReview = await request(app).post(`/v1/quizzes/${quizId}/review`).set(auth(reviewer)).send({
    decision: "CHANGES_REQUESTED",
    note: "A flag outside the submitted question set must be rejected.",
    expectedRevision: 3,
    flags: [{ questionId: "not_in_this_revision", reason: "Invalid reference." }],
  });
  assert.equal(invalidFlagReview.status, 400);
  assert.equal(invalidFlagReview.body.error.code, "INVALID_REVIEW_FLAGS");
  assert.equal((await adminDb.collection("quizzes").doc(quizId).get()).data()?.status, "SUBMITTED_FOR_REVIEW");

  const reviewed = await request(app).post(`/v1/quizzes/${quizId}/review`).set(auth(reviewer)).send({
    decision: "APPROVED",
    note: "Question accuracy, answer key and source reference verified.",
    expectedRevision: 3,
  });
  assert.equal(reviewed.status, 200);
  assert.equal(reviewed.body.status, "REGISTRATION_OPEN");
  assert.equal(reviewed.body.questionSetRevision, 3);
  assert.equal((await adminDb.collection("quiz_reviews").doc(quizId).get()).data()?.questionSetRevision, 3);
  const reviewAuditEntries = await adminDb.collection("audit_logs").where("targetId", "==", quizId).get();
  const approvalAudit = reviewAuditEntries.docs.find((entry) => entry.data().action === "REVIEW_APPROVED");
  assert.equal(approvalAudit?.data().questionSetRevision, 3);
  assert.equal((await adminDb.collection("quizzes").doc(quizId).get()).data()?.status, "REGISTRATION_OPEN");

  const legacySecondApproval = await request(app).post(`/v1/quizzes/${quizId}/moderation`)
    .set(auth(moderator)).send({ decision: "APPROVED", note: "A second publishing approval is no longer part of the workflow." });
  assert.equal(legacySecondApproval.status, 400);
  const publishedQuiz = (await adminDb.collection("quizzes").doc(quizId).get()).data()!;
  assert.equal(publishedQuiz.status, "REGISTRATION_OPEN");
  assert.equal("moderatorId" in publishedQuiz, false);

  // Legacy assigned-moderator metadata is not a platform governance credential.
  const legacyAssignedModerator = await createActor("legacy_assigned_moderator");
  await adminDb.collection("quizzes").doc(quizId).update({ moderatorId: legacyAssignedModerator.uid });
  const legacyModeratorReview = await request(app).get(`/v1/results/quizzes/${quizId}/review`).set(auth(legacyAssignedModerator));
  assert.equal(legacyModeratorReview.status, 403);
  assert.equal(legacyModeratorReview.body.error.code, "PLATFORM_MODERATOR_REQUIRED");

  const registration = await request(app).post(`/v1/quizzes/${quizId}/register`).set(auth(participant)).send({});
  assert.equal(registration.status, 201);
  assert.equal(registration.body.registration.paymentStatus, "FREE_CONFIRMED");
  const secondRegistration = await request(app).post(`/v1/quizzes/${quizId}/register`).set(auth(secondParticipant)).send({});
  assert.equal(secondRegistration.status, 201);
  assert.equal(secondRegistration.body.registration.paymentStatus, "FREE_CONFIRMED");
  const thirdRegistration = await request(app).post(`/v1/quizzes/${quizId}/register`).set(auth(thirdParticipant)).send({});
  assert.equal(thirdRegistration.status, 201);
  assert.equal(thirdRegistration.body.registration.paymentStatus, "FREE_CONFIRMED");
  const duplicateRegistration = await request(app).post(`/v1/quizzes/${quizId}/register`).set(auth(participant)).send({});
  assert.equal(duplicateRegistration.status, 200);
  assert.equal(duplicateRegistration.body.alreadyRegistered, true);
  assert.equal((await adminDb.collection("quizzes").doc(quizId).get()).data()?.registeredCount, 3);

  // Move the fixture's scheduled start into the past after registration. The
  // trusted start endpoint must own the transition to LIVE.
  await adminDb.collection("quizzes").doc(quizId).update({
    startTimeMs: Date.now() - 1_000,
    registrationDeadlineMs: Date.now() - 24 * 60 * 60 * 1000,
  });

  const started = await request(app).post(`/v1/attempts/quizzes/${quizId}/start`).set(auth(participant)).send({});
  assert.equal(started.status, 201, JSON.stringify(started.body));
  attemptId = started.body.attemptId as string;
  assert.equal(started.body.status, "IN_PROGRESS");
  assert.equal((await adminDb.collection("quizzes").doc(quizId).get()).data()?.status, "LIVE");

  const concurrentStarts = await Promise.all([
    request(app).post(`/v1/attempts/quizzes/${quizId}/start`).set(auth(participant)).send({}),
    request(app).post(`/v1/attempts/quizzes/${quizId}/start`).set(auth(participant)).send({}),
  ]);
  assert.ok(concurrentStarts.every((response) => response.status === 200));
  assert.ok(concurrentStarts.every((response) => response.body.attemptId === attemptId));
  assert.equal((await adminDb.collection("quiz_attempts").where("quizId", "==", quizId).where("userId", "==", participant.uid).get()).size, 1);

  // Re-entering the same competition must recover the deterministic attempt,
  // not create a second attempt or reset the participant's active question timer.
  const resumed = await request(app).post(`/v1/attempts/quizzes/${quizId}/start`).set(auth(participant)).send({});
  assert.equal(resumed.status, 200);
  assert.equal(resumed.body.attemptId, attemptId);
  assert.equal(resumed.body.resumed, true);
  const firstQuestion = await request(app).get(`/v1/attempts/${attemptId}/question`).set(auth(participant));
  assert.equal(firstQuestion.status, 200);
  const reconnectedQuestion = await request(app).get(`/v1/attempts/${attemptId}/question`).set(auth(participant));
  assert.equal(reconnectedQuestion.status, 200);
  assert.equal(reconnectedQuestion.body.startedAtMs, firstQuestion.body.startedAtMs);
  assert.equal(reconnectedQuestion.body.expiresAtMs, firstQuestion.body.expiresAtMs);

  const secondStarted = await request(app).post(`/v1/attempts/quizzes/${quizId}/start`).set(auth(secondParticipant)).send({});
  assert.equal(secondStarted.status, 201, JSON.stringify(secondStarted.body));
  secondAttemptId = secondStarted.body.attemptId as string;
  const secondQuestion = await request(app).get(`/v1/attempts/${secondAttemptId}/question`).set(auth(secondParticipant));
  assert.equal(secondQuestion.status, 200);
  const secondAnswer = await request(app).post(`/v1/attempts/${secondAttemptId}/answer`)
    .set(auth(secondParticipant)).send({ selectedOptionIndex: 1, questionId: secondQuestion.body.question.id, questionIndex: secondQuestion.body.question.questionIndex });
  assert.equal(secondAnswer.status, 200, JSON.stringify(secondAnswer.body));
  assert.equal(secondAnswer.body.complete, true);

  const thirdStarted = await request(app).post(`/v1/attempts/quizzes/${quizId}/start`).set(auth(thirdParticipant)).send({});
  assert.equal(thirdStarted.status, 201, JSON.stringify(thirdStarted.body));
  thirdAttemptId = thirdStarted.body.attemptId as string;
  const thirdQuestion = await request(app).get(`/v1/attempts/${thirdAttemptId}/question`).set(auth(thirdParticipant));
  assert.equal(thirdQuestion.status, 200);
  const prematureTimeout = await request(app).post(`/v1/attempts/${thirdAttemptId}/answer`)
    .set(auth(thirdParticipant)).send({ selectedOptionIndex: -1, questionId: thirdQuestion.body.question.id, questionIndex: thirdQuestion.body.question.questionIndex });
  assert.equal(prematureTimeout.status, 409);
  assert.equal(prematureTimeout.body.error.code, "QUESTION_TIME_REMAINING");
  // Advance the persisted server-side timer using the actual expiry returned
  // for this question. The targeted-edit checks above deliberately changed its
  // per-question timer, so the test must not assume the original ten seconds.
  const questionDurationMs = Number(thirdQuestion.body.expiresAtMs) - Number(thirdQuestion.body.startedAtMs);
  assert.ok(Number.isFinite(questionDurationMs) && questionDurationMs >= 5_000);
  await adminDb.collection("quiz_attempts").doc(thirdAttemptId).update({
    questionStartedAtMs: Date.now() - questionDurationMs - 500,
  });
  const timedOutAnswer = await request(app).post(`/v1/attempts/${thirdAttemptId}/answer`)
    .set(auth(thirdParticipant)).send({
      selectedOptionIndex: -1,
      questionId: thirdQuestion.body.question.id,
      questionIndex: thirdQuestion.body.question.questionIndex,
    });
  assert.equal(timedOutAnswer.status, 200, JSON.stringify(timedOutAnswer.body));
  assert.equal(timedOutAnswer.body.complete, true);
  const timedOutResult = (await adminDb.collection("quiz_results").doc(thirdAttemptId).get()).data();
  assert.equal(timedOutResult?.score, 0);
  assert.equal(timedOutResult?.correctCount, 0);

  const questionResponse = await request(app).get(`/v1/attempts/${attemptId}/question`).set(auth(participant));
  assert.equal(questionResponse.status, 200);
  assert.equal(questionResponse.body.complete, false);
  assert.equal(questionResponse.body.question.questionCount, 1);
  assert.equal("correctOptionIndex" in questionResponse.body.question, false);

  const earlyResult = await request(app).get(`/v1/attempts/${attemptId}/result`).set(auth(participant));
  assert.equal(earlyResult.status, 409);
  assert.equal(earlyResult.body.error.code, "RESULTS_NOT_PUBLISHED");

  const answer = await request(app).post(`/v1/attempts/${attemptId}/answer`)
    .set(auth(participant)).send({ selectedOptionIndex: 1, questionId: questionResponse.body.question.id, questionIndex: questionResponse.body.question.questionIndex });
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
  assert.equal(answer.body.complete, true);
  const duplicateAnswer = await request(app).post(`/v1/attempts/${attemptId}/answer`)
    .set(auth(participant)).send({
      selectedOptionIndex: 1,
      questionId: questionResponse.body.question.id,
      questionIndex: questionResponse.body.question.questionIndex,
    });
  assert.equal(duplicateAnswer.status, 200, JSON.stringify(duplicateAnswer.body));
  assert.equal(duplicateAnswer.body.duplicate, true);
  assert.equal(duplicateAnswer.body.complete, true);
  const conflictingDuplicate = await request(app).post(`/v1/attempts/${attemptId}/answer`)
    .set(auth(participant)).send({
      selectedOptionIndex: 0,
      questionId: questionResponse.body.question.id,
      questionIndex: questionResponse.body.question.questionIndex,
    });
  assert.equal(conflictingDuplicate.status, 409);
  assert.equal(conflictingDuplicate.body.error.code, "ANSWER_ALREADY_RECORDED");
  const savedAnswerCount = await adminDb.collection("quiz_answers").where("attemptId", "==", attemptId).get();
  assert.equal(savedAnswerCount.size, 1);
  const savedResult = (await adminDb.collection("quiz_results").doc(attemptId).get()).data();
  assert.equal(savedResult?.score, 10);
  assert.equal(savedResult?.completionStatus, "PENDING_VERIFICATION");

  const participantCannotClose = await request(app).post(`/v1/results/quizzes/${quizId}/close`).set(auth(participant)).send({});
  assert.equal(participantCannotClose.status, 403);

  const closed = await request(app).post(`/v1/results/quizzes/${quizId}/close`).set(auth(moderator)).send({});
  assert.equal(closed.status, 200, JSON.stringify(closed.body));
  assert.equal(closed.body.status, "COMPLETED");

  // Seed a still-active attempt after competition closure to isolate the
  // server-side overall-deadline rejection from the result-close precondition.
  const deadlineAttemptId = `att_deadline_${suffix}`;
  const deadlineQuestionId = `lifecycle_question_${suffix}`;
  await adminDb.collection("quiz_attempts").doc(deadlineAttemptId).set({
    id: deadlineAttemptId,
    quizId,
    userId: deadlineParticipant.uid,
    status: "IN_PROGRESS",
    questionOrder: [deadlineQuestionId],
    currentQuestionIndex: 0,
    questionStartedAtMs: Date.now() - 1_000,
    quizEndsAtMs: Date.now() - 1,
    startedAtMs: Date.now() - 10_000,
    focusLossCount: 0,
  });
  const afterDeadlineAnswer = await request(app).post(`/v1/attempts/${deadlineAttemptId}/answer`)
    .set(auth(deadlineParticipant)).send({
      selectedOptionIndex: 0,
      questionId: deadlineQuestionId,
      questionIndex: 0,
    });
  assert.equal(afterDeadlineAnswer.status, 409);
  assert.equal(afterDeadlineAnswer.body.error.code, "QUIZ_TIME_EXPIRED");
  assert.equal((await adminDb.collection("quiz_attempts").doc(deadlineAttemptId).get()).data()?.status, "EXPIRED");
  assert.equal((await adminDb.collection("quiz_answers").where("attemptId", "==", deadlineAttemptId).get()).size, 0);

  // Exercise a controlled orphan-result repair using only original answers and
  // protected answer keys. Preview must not mutate the attempt; applying the same
  // repair twice must be safe and must not double-count the participant.
  const secondProfileRef = adminDb.collection("users").doc(secondParticipant.uid);
  const playedCountBeforeRepair = Number((await secondProfileRef.get()).data()?.quizzesPlayed ?? 0);
  await adminDb.collection("quiz_results").doc(secondAttemptId).delete();
  await adminDb.collection("quiz_attempts").doc(secondAttemptId).update({ status: "SUBMITTED" });
  const recoveryPreview = await request(app).post(`/v1/results/quizzes/${quizId}/reconcile-missing-results`)
    .set(auth(moderator)).send({ apply: false });
  assert.equal(recoveryPreview.status, 200, JSON.stringify(recoveryPreview.body));
  assert.equal(recoveryPreview.body.mode, "PREVIEW");
  assert.equal(recoveryPreview.body.safeCandidateCount, 1);
  assert.equal((await adminDb.collection("quiz_results").doc(secondAttemptId).get()).exists, false);
  const recoveryApply = await request(app).post(`/v1/results/quizzes/${quizId}/reconcile-missing-results`)
    .set(auth(moderator)).send({ apply: true, note: "Original answer and protected key records verified against the submitted attempt." });
  assert.equal(recoveryApply.status, 200, JSON.stringify(recoveryApply.body));
  assert.equal(recoveryApply.body.repairedCount, 1);
  const recoveredSecondResult = (await adminDb.collection("quiz_results").doc(secondAttemptId).get()).data();
  assert.equal(recoveredSecondResult?.score, 10);
  assert.equal(recoveredSecondResult?.completionStatus, "PENDING_VERIFICATION");
  assert.equal(recoveredSecondResult?.reconciliation?.method, "ORIGINAL_ANSWERS_AND_PROTECTED_KEYS");
  assert.equal(Number((await secondProfileRef.get()).data()?.quizzesPlayed ?? 0), playedCountBeforeRepair);
  const recoveryRetry = await request(app).post(`/v1/results/quizzes/${quizId}/reconcile-missing-results`)
    .set(auth(moderator)).send({ apply: true, note: "Retry after confirming the first repair completed." });
  assert.equal(recoveryRetry.status, 200, JSON.stringify(recoveryRetry.body));
  assert.equal(recoveryRetry.body.repairedCount, 0);

  // A flagged FairPlay advisory must be appealable by its owner, and the
  // moderator's subsequent decision must resolve both the case and result.
  const fairPlayRef = adminDb.collection("fairplay_cases").doc(`fp_${attemptId}`);
  await fairPlayRef.set({
    id: `fp_${attemptId}`,
    quizId,
    attemptId,
    userId: participant.uid,
    status: "FLAGGED_FOR_REVIEW",
    reason: "Unusual response timing requires a human review.",
    createdAt: new Date(),
  });
  const appeal = await request(app).post(`/v1/results/attempts/${attemptId}/appeal`)
    .set(auth(participant)).send({
      reason: "I completed this attempt myself and request a review of the timing evidence.",
    });
  assert.equal(appeal.status, 200, JSON.stringify(appeal.body));
  const appealedCase = (await fairPlayRef.get()).data();
  assert.equal(appealedCase?.status, "APPEAL_SUBMITTED");
  assert.equal(typeof appealedCase?.appealNote, "string");
  assert.equal((await adminDb.collection("quiz_results").doc(attemptId).get()).data()?.appealNote,
    "I completed this attempt myself and request a review of the timing evidence.");
  const otherParticipantAppeal = await request(app).post(`/v1/results/attempts/${attemptId}/appeal`)
    .set(auth(secondParticipant)).send({
      reason: "I am not the owner of this attempt and should not be able to appeal it.",
    });
  assert.equal(otherParticipantAppeal.status, 404);
  assert.equal(otherParticipantAppeal.body.error.code, "APPEAL_NOT_FOUND");

  const resultReview = await request(app).post(`/v1/results/quizzes/${quizId}/attempts/${attemptId}/review`)
    .set(auth(moderator)).send({
      decision: "CLEARED",
      note: "Appeal and participant timing evidence independently reviewed.",
    });
  assert.equal(resultReview.status, 200);
  assert.equal(resultReview.body.completionStatus, "VERIFIED");
  assert.equal((await fairPlayRef.get()).data()?.status, "CLEARED_BY_MODERATOR");
  assert.equal((await fairPlayRef.get()).data()?.resolvedBy, moderator.uid);
  const closedAppeal = await request(app).post(`/v1/results/attempts/${attemptId}/appeal`)
    .set(auth(participant)).send({
      reason: "I am trying to submit another appeal after the moderator has resolved the case.",
    });
  assert.equal(closedAppeal.status, 409);
  assert.equal(closedAppeal.body.error.code, "APPEAL_CLOSED");

  const secondResultReview = await request(app).post(`/v1/results/quizzes/${quizId}/attempts/${secondAttemptId}/review`)
    .set(auth(moderator)).send({
      decision: "CLEARED",
      note: "Second participant attempt and timing evidence reviewed.",
    });
  assert.equal(secondResultReview.status, 200);
  assert.equal(secondResultReview.body.completionStatus, "VERIFIED");
  const thirdFairPlayRef = adminDb.collection("fairplay_cases").doc(`fp_${thirdAttemptId}`);
  await thirdFairPlayRef.set({
    id: `fp_${thirdAttemptId}`,
    quizId,
    attemptId: thirdAttemptId,
    userId: thirdParticipant.uid,
    status: "FLAGGED_FOR_REVIEW",
    reason: "Confirmed integrity concern requires moderator decision.",
    createdAt: new Date(),
  });
  const thirdResultReview = await request(app).post(`/v1/results/quizzes/${quizId}/attempts/${thirdAttemptId}/review`)
    .set(auth(moderator)).send({
      decision: "DISQUALIFIED",
      note: "Integrity evidence confirms this attempt is not eligible.",
    });
  assert.equal(thirdResultReview.status, 200, JSON.stringify(thirdResultReview.body));
  assert.equal(thirdResultReview.body.completionStatus, "DISQUALIFIED");
  assert.equal((await adminDb.collection("quiz_attempts").doc(thirdAttemptId).get()).data()?.status, "DISQUALIFIED");
  assert.equal((await thirdFairPlayRef.get()).data()?.status, "DISQUALIFIED_BY_MODERATOR");
  assert.equal((await thirdFairPlayRef.get()).data()?.resolvedBy, moderator.uid);

  const thirdAppeal = await request(app).post(`/v1/results/attempts/${thirdAttemptId}/appeal`)
    .set(auth(thirdParticipant)).send({
      reason: "I am appealing the disqualification and request an independent review of the evidence.",
    });
  assert.equal(thirdAppeal.status, 200, JSON.stringify(thirdAppeal.body));
  const originalDecisionMakerAttempt = await request(app)
    .post(`/v1/results/quizzes/${quizId}/attempts/${thirdAttemptId}/review`)
    .set(auth(moderator)).send({
      decision: "DISQUALIFIED",
      note: "The original decision-maker must not decide the appeal.",
    });
  assert.equal(originalDecisionMakerAttempt.status, 403);
  assert.equal(originalDecisionMakerAttempt.body.error.code, "FAIRPLAY_APPEAL_REVIEW_CONFLICT");

  const independentAppealDecision = await request(app)
    .post(`/v1/results/quizzes/${quizId}/attempts/${thirdAttemptId}/review`)
    .set(auth(appealModerator)).send({
      decision: "DISQUALIFIED",
      note: "An independent moderator reviewed and upheld the disqualification appeal.",
    });
  assert.equal(independentAppealDecision.status, 200, JSON.stringify(independentAppealDecision.body));
  const decidedThirdFairPlay = (await thirdFairPlayRef.get()).data();
  assert.equal(decidedThirdFairPlay?.appealDecision, "DISQUALIFIED");
  assert.equal(decidedThirdFairPlay?.appealDecisionBy, appealModerator.uid);
  assert.ok(decidedThirdFairPlay?.appealDecisionAt);

  const repeatedThirdAppeal = await request(app).post(`/v1/results/attempts/${thirdAttemptId}/appeal`)
    .set(auth(thirdParticipant)).send({
      reason: "I am attempting to submit a second appeal after the independent decision.",
    });
  assert.equal(repeatedThirdAppeal.status, 409);
  assert.equal(repeatedThirdAppeal.body.error.code, "APPEAL_CLOSED");

  const repeatedAppealReview = await request(app)
    .post(`/v1/results/quizzes/${quizId}/attempts/${thirdAttemptId}/review`)
    .set(auth(moderator)).send({
      decision: "CLEARED",
      note: "The resolved appeal must not be reopened by another review.",
    });
  assert.equal(repeatedAppealReview.status, 409);
  assert.equal(repeatedAppealReview.body.error.code, "FAIRPLAY_APPEAL_ALREADY_DECIDED");

  const blockedFinalize = await request(app).post(`/v1/results/quizzes/${quizId}/finalize`).set(auth(moderator)).send({});
  assert.equal(blockedFinalize.status, 409);
  assert.equal(blockedFinalize.body.error.code, "TIES_AWAITING_REVIEW");

  const incompleteTieBreak = await request(app).post(`/v1/results/quizzes/${quizId}/tie-break`)
    .set(auth(moderator)).send({
      score: 10,
      attemptIds: [attemptId],
      note: "Attempted incomplete tie ordering.",
    });
  assert.equal(incompleteTieBreak.status, 400);
  assert.equal(incompleteTieBreak.body.error.code, "INVALID_TIE_BREAK");

  const tieBreak = await request(app).post(`/v1/results/quizzes/${quizId}/tie-break`)
    .set(auth(moderator)).send({
      score: 10,
      attemptIds: [secondAttemptId, attemptId],
      note: "Second and first participants submitted the same score; moderator-reviewed order.",
    });
  assert.equal(tieBreak.status, 200, JSON.stringify(tieBreak.body));

  const finalized = await request(app).post(`/v1/results/quizzes/${quizId}/finalize`).set(auth(moderator)).send({});
  assert.equal(finalized.status, 200, JSON.stringify(finalized.body));
  assert.equal(finalized.body.complete, true);
  assert.equal(finalized.body.processedCount, 3);
  const finalizedBoard = (await adminDb.collection("leaderboards").doc(quizId).get()).data();
  assert.equal(finalizedBoard?.participantCount, 2);
  assert.equal(finalizedBoard?.disqualifiedCount, 1);
  const publishedEntries = await adminDb.collection("leaderboards").doc(quizId).collection("entries").get();
  assert.equal(publishedEntries.size, 2);
  const finalizedStandings = publishedEntries.docs.map((item) => item.data()).sort((a, b) => Number(a.rank) - Number(b.rank));
  assert.equal(finalizedStandings[0]?.userId, secondParticipant.uid);
  assert.equal(finalizedStandings[0]?.rank, 1);
  assert.equal(finalizedStandings[1]?.userId, participant.uid);
  assert.equal(finalizedStandings[1]?.rank, 2);
  assert.equal(finalizedStandings.every((entry) => entry.score === 10), true);
  assert.equal((await adminDb.collection("quizzes").doc(quizId).get()).data()?.status, "RESULTS_FINALIZED");

  const publishedResult = await request(app).get(`/v1/attempts/${attemptId}/result`).set(auth(participant));
  assert.equal(publishedResult.status, 200);
  assert.equal(publishedResult.body.result.finalized, true);
  assert.equal(publishedResult.body.result.completionStatus, "VERIFIED");

  const publicBoard = await request(app).get(`/v1/results/quizzes/${quizId}/leaderboard`).set(auth(participant));
  assert.equal(publicBoard.status, 200);
  assert.equal(publicBoard.body.participantCount, 2);
  const publicStandings: Array<{ userId: string; rank: number }> = [];
  let publicCursor: string | null = null;
  do {
    const leaderboardPageResponse: Response = await request(app).get(`/v1/results/quizzes/${quizId}/leaderboard`)
      .query({ limit: 1, ...(publicCursor ? { cursor: publicCursor } : {}) }).set(auth(participant));
    const leaderboardPageBody = leaderboardPageResponse.body as {
      leaderboard: Array<{ userId: string; rank: number }>;
      nextCursor: string | null;
    };
    assert.equal(leaderboardPageResponse.status, 200, JSON.stringify(leaderboardPageBody));
    publicStandings.push(...leaderboardPageBody.leaderboard);
    publicCursor = leaderboardPageBody.nextCursor;
  } while (publicCursor);
  publicStandings.sort((a, b) => a.rank - b.rank);
  assert.equal(publicStandings.length, 2);
  assert.equal(publicStandings[0]?.userId, secondParticipant.uid);
  assert.equal(publicStandings[1]?.userId, participant.uid);

  const repeatedFinalize = await request(app).post(`/v1/results/quizzes/${quizId}/finalize`).set(auth(moderator)).send({});
  assert.equal(repeatedFinalize.status, 200);
  assert.equal(repeatedFinalize.body.alreadyFinalized, true);
  assert.equal(repeatedFinalize.body.participantCount, 2);

  const auditTargets = [quizId, attemptId, secondAttemptId, thirdAttemptId].filter(Boolean);
  const auditSnapshots = await Promise.all(auditTargets.map((targetId) =>
    adminDb.collection("audit_logs").where("targetId", "==", targetId).get(),
  ));
  const actions = new Set(auditSnapshots.flatMap((snapshot) => snapshot.docs.map((doc) => doc.data().action)));
  for (const action of [
    "QUIZ_DRAFT_SAVED", "QUIZ_SUBMITTED_FOR_REVIEW", "REVIEW_APPROVED",
    "REGISTRATION_CONFIRMED", "QUIZ_AUTO_STARTED",
    "COMPETITION_CLOSED", "FAIRPLAY_APPEAL_SUBMITTED", "RESULT_CLEARED",
    "RESULT_DISQUALIFIED", "RESULTS_FINALIZED",
  ]) assert.ok(actions.has(action), `missing audit action: ${action}`);
});


test("Reward winner disqualification promotes the next candidate beyond the former 450-record limit", async () => {
  const moderator = await createActor("reward_candidate_scale_moderator", ["MODERATOR"]);
  const scaledQuizId = `reward_candidate_scale_${suffix}`;
  scaleQuizIds.push(scaledQuizId);
  const now = Date.now();
  const winnerAttemptId = "reward_candidate_450_" + suffix;
  const nextAttemptId = "reward_candidate_451_" + suffix;
  const winnerUserId = "reward_candidate_winner_" + suffix;
  const nextUserId = "reward_candidate_next_" + suffix;
  await adminDb.collection("quizzes").doc(scaledQuizId).set({
    id: scaledQuizId, title: "Reward candidate pagination acceptance",
    challengeType: "REWARD", status: "LIVE", visibility: "PUBLIC",
    creatorId: "reward_candidate_creator_" + suffix,
    reviewerId: "reward_candidate_reviewer_" + suffix,
    startTimeMs: now - 60_000, questionCount: 1,
    rewardChallenge: {
      status: "WINNER_PENDING_VERIFICATION", fundingStatus: "VERIFIED",
      amountMinor: 250_000, currency: "NGN", endsAtMs: now + 60 * 60 * 1000,
      acceptedSubmissionCount: 451, scoredSubmissionCount: 451,
    },
  });
  const claimRef = adminDb.collection("reward_challenge_claims").doc(scaledQuizId);
  await claimRef.set({
    quizId: scaledQuizId, amountMinor: 250_000, currency: "NGN",
    status: "RESERVED", provisionalWinnerUserId: winnerUserId,
    provisionalWinnerAttemptId: winnerAttemptId, provisionalWinnerOrdinal: 450,
    reservedAtMs: now - 1_000,
  });
  for (let start = 1; start <= 451; start += 400) {
    const batch = adminDb.batch();
    const end = Math.min(451, start + 399);
    for (let ordinal = start; ordinal <= end; ordinal += 1) {
      const attemptId = ordinal === 450 ? winnerAttemptId : ordinal === 451 ? nextAttemptId : "reward_candidate_" + ordinal + "_" + suffix;
      batch.set(claimRef.collection("candidates").doc(attemptId), {
        attemptId, quizId: scaledQuizId,
        userId: ordinal === 450 ? winnerUserId : ordinal === 451 ? nextUserId : "reward_candidate_user_" + ordinal + "_" + suffix,
        correctCount: 1, incorrectCount: 0, unansweredCount: 0, totalQuestions: 1,
        acceptedOrdinal: ordinal, acceptedAtMs: now - (452 - ordinal),
        ...(ordinal < 450 ? { reviewStatus: "DISQUALIFIED" } : {}),
      });
    }
    await batch.commit();
  }
  await adminDb.collection("quiz_results").doc(winnerAttemptId).set({
    attemptId: winnerAttemptId, quizId: scaledQuizId, userId: winnerUserId,
    completionStatus: "PENDING_VERIFICATION", score: 10, correctCount: 1, totalQuestions: 1,
  });
  await adminDb.collection("quiz_attempts").doc(winnerAttemptId).set({
    id: winnerAttemptId, quizId: scaledQuizId, userId: winnerUserId, status: "COMPLETED",
  });

  const response = await request(app).post(`/v1/results/quizzes/${scaledQuizId}/reward-claim/review`)
    .set(auth(moderator)).send({
      decision: "DISQUALIFIED",
      note: "The evidence confirms the provisional winner is ineligible.",
    });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.promotedAttemptId, nextAttemptId);
  const claim = (await claimRef.get()).data();
  assert.equal(claim?.status, "RESERVED");
  assert.equal(claim?.provisionalWinnerAttemptId, nextAttemptId);
  assert.equal(claim?.provisionalWinnerUserId, nextUserId);
  assert.equal((await claimRef.collection("candidates").doc(winnerAttemptId).get()).data()?.reviewStatus, "DISQUALIFIED");
});

test("result review, resumable finalization and leaderboard pagination support more than 450 participants", async () => {
  const moderator = await createActor("scale_moderator", ["MODERATOR"]);
  const scaledQuizId = `quiz_scale_${suffix}`;
  scaleQuizIds.push(scaledQuizId);
  const now = Date.now();
  const participantCount = 451;
  await adminDb.collection("quizzes").doc(scaledQuizId).set({
    id: scaledQuizId,
    title: "Large-scale result finalization acceptance",
    challengeType: "STANDARD",
    status: "COMPLETED",
    visibility: "PUBLIC",
    creatorId: moderator.uid,
    reviewerId: "scale_reviewer",
    currency: "NGN",
    prizeSplit: { firstPercent: 60, secondPercent: 25, thirdPercent: 15 },
    scoringConfig: {
      pointsPerCorrect: 10,
      negativeMarking: 0,
      tieBreakerRule: "FASTEST_TOTAL_TIME",
    },
    questionCount: 1,
    registeredCount: participantCount,
    resultReviewVersion: 0,
    createdAtMs: now,
    updatedAtMs: now,
  });

  for (let offset = 0; offset < participantCount; offset += 200) {
    const batch = adminDb.batch();
    const end = Math.min(participantCount, offset + 200);
    for (let index = offset; index < end; index += 1) {
      const attemptRef = adminDb.collection("quiz_attempts").doc(`scale_attempt_${String(index).padStart(4, "0")}`);
      const resultRef = adminDb.collection("quiz_results").doc(attemptRef.id);
      const score = participantCount - index;
      const attempt = {
        id: attemptRef.id,
        quizId: scaledQuizId,
        userId: index === 225 ? moderator.uid : `scale_user_${index}`,
        status: "VERIFIED",
        startedAtMs: now - 10_000,
        completedAtMs: now + index,
        focusLossCount: 0,
      };
      const result = {
        attemptId: attemptRef.id,
        quizId: scaledQuizId,
        userId: index === 225 ? moderator.uid : `scale_user_${index}`,
        userName: `Scale Participant ${index + 1}`,
        handle: `scale_${index + 1}`,
        score,
        correctCount: score,
        incorrectCount: 0,
        unansweredCount: 0,
        totalQuestions: participantCount + 1,
        totalResponseMs: 1000 + index,
        completedAtMs: now + index,
        finalized: false,
        completionStatus: "VERIFIED",
        focusLossCount: 0,
      };
      batch.set(attemptRef, attempt);
      batch.set(resultRef, result);
    }
    await batch.commit();
  }

  const firstReviewPage = await request(app)
    .get(`/v1/results/quizzes/${scaledQuizId}/review`)
    .query({ limit: 200 })
    .set(auth(moderator));
  assert.equal(firstReviewPage.status, 200, JSON.stringify(firstReviewPage.body));
  assert.equal(firstReviewPage.body.results.length, 200);
  assert.equal(firstReviewPage.body.totalResultsCount, participantCount);
  assert.equal(firstReviewPage.body.unresolvedResultsCount, 0);
  assert.ok(firstReviewPage.body.nextResultsCursor);

  // Missing completionStatus is not a resolved state. It must remain visible
  // to moderators and keep finalization gated until the record is reconciled.
  const incompleteResultId = String(firstReviewPage.body.results[0]?.attemptId ?? "");
  assert.ok(incompleteResultId);
  await adminDb.collection("quiz_results").doc(incompleteResultId).update({
    completionStatus: FieldValue.delete(),
  });
  const incompleteReview = await request(app)
    .get(`/v1/results/quizzes/${scaledQuizId}/review`)
    .set(auth(moderator));
  assert.equal(incompleteReview.status, 200, JSON.stringify(incompleteReview.body));
  assert.equal(incompleteReview.body.unresolvedResultsCount, 1);
  await adminDb.collection("quiz_results").doc(incompleteResultId).update({
    completionStatus: "VERIFIED",
  });

  const secondReviewPage = await request(app)
    .get(`/v1/results/quizzes/${scaledQuizId}/review`)
    .query({ limit: 200, cursor: firstReviewPage.body.nextResultsCursor })
    .set(auth(moderator));
  assert.equal(secondReviewPage.status, 200, JSON.stringify(secondReviewPage.body));
  assert.equal(secondReviewPage.body.results.length, 200);
  assert.ok(secondReviewPage.body.nextResultsCursor);

  const thirdReviewPage = await request(app)
    .get(`/v1/results/quizzes/${scaledQuizId}/review`)
    .query({ limit: 200, cursor: secondReviewPage.body.nextResultsCursor })
    .set(auth(moderator));
  assert.equal(thirdReviewPage.status, 200, JSON.stringify(thirdReviewPage.body));
  assert.equal(thirdReviewPage.body.results.length, 51);
  assert.equal(thirdReviewPage.body.nextResultsCursor, null);

  const flaggedAttemptId = String(firstReviewPage.body.results[0]?.attemptId ?? "");
  assert.ok(flaggedAttemptId);
  const flaggedFairPlayRef = adminDb.collection("fairplay_cases").doc(`fp_${flaggedAttemptId}`);
  await flaggedFairPlayRef.set({
    id: flaggedFairPlayRef.id,
    quizId: scaledQuizId,
    attemptId: flaggedAttemptId,
    userId: String(firstReviewPage.body.results[0]?.userId ?? ""),
    status: "FLAGGED_FOR_REVIEW",
    riskScore: 7,
    signals: ["Test-only unresolved signal with an otherwise verified result."],
  });
  const fairPlayGatedReview = await request(app)
    .get(`/v1/results/quizzes/${scaledQuizId}/review`)
    .query({ cursor: secondReviewPage.body.nextResultsCursor })
    .set(auth(moderator));
  assert.equal(fairPlayGatedReview.status, 200, JSON.stringify(fairPlayGatedReview.body));
  assert.equal(fairPlayGatedReview.body.unresolvedFairPlayCasesCount, 1);
  assert.equal(fairPlayGatedReview.body.canFinalize, false);
  const fairPlayGatedFinalize = await request(app)
    .post(`/v1/results/quizzes/${scaledQuizId}/finalize`)
    .set(auth(moderator)).send({});
  assert.equal(fairPlayGatedFinalize.status, 409);
  assert.equal(fairPlayGatedFinalize.body.error.code, "FAIRPLAY_CASES_AWAITING_REVIEW");

  // A READY job may have been prepared before the FairPlay gate was deployed.
  // Resuming it must recheck unresolved cases instead of bypassing the gate.
  const scaledJobRef = adminDb.collection("result_finalization_jobs").doc(scaledQuizId);
  await scaledJobRef.set({ quizId: scaledQuizId, status: "READY", preparedBy: moderator.uid }, { merge: true });
  const preexistingReadyBlocked = await request(app)
    .post(`/v1/results/quizzes/${scaledQuizId}/finalize`)
    .set(auth(moderator)).send({});
  assert.equal(preexistingReadyBlocked.status, 409);
  assert.equal(preexistingReadyBlocked.body.error.code, "FAIRPLAY_CASES_AWAITING_REVIEW");
  assert.equal((await scaledJobRef.get()).data()?.status, "BLOCKED");

  // A missing/unknown status is also unresolved; only explicit moderator
  // decisions count as resolved FairPlay states.
  await flaggedFairPlayRef.update({ status: FieldValue.delete() });
  const unknownFairPlayReview = await request(app)
    .get(`/v1/results/quizzes/${scaledQuizId}/review`)
    .query({ cursor: secondReviewPage.body.nextResultsCursor })
    .set(auth(moderator));
  assert.equal(unknownFairPlayReview.status, 200, JSON.stringify(unknownFairPlayReview.body));
  assert.equal(unknownFairPlayReview.body.unresolvedFairPlayCasesCount, 1);
  const unknownFairPlayFinalize = await request(app)
    .post(`/v1/results/quizzes/${scaledQuizId}/finalize`)
    .set(auth(moderator)).send({});
  assert.equal(unknownFairPlayFinalize.status, 409);
  assert.equal(unknownFairPlayFinalize.body.error.code, "FAIRPLAY_CASES_AWAITING_REVIEW");

  await flaggedFairPlayRef.delete();

  const stalePartialEntryRef = adminDb.collection("leaderboards").doc(scaledQuizId)
    .collection("entries").doc("stale_partial_entry");
  await stalePartialEntryRef.set({
    attemptId: "stale_partial_attempt",
    userId: "stale_partial_user",
    userName: "Stale participant from a previous partial finalization",
    rank: 999,
    score: 0,
    completionStatus: "VERIFIED",
  });

  const firstFinalize = await request(app).post(`/v1/results/quizzes/${scaledQuizId}/finalize`)
    .set(auth(moderator)).send({});
  assert.equal(firstFinalize.status, 200, JSON.stringify(firstFinalize.body));
  assert.equal(firstFinalize.body.complete, false);
  assert.equal(firstFinalize.body.processedCount, 200);

  const secondFinalize = await request(app).post(`/v1/results/quizzes/${scaledQuizId}/finalize`)
    .set(auth(moderator)).send({});
  assert.equal(secondFinalize.status, 200, JSON.stringify(secondFinalize.body));
  assert.equal(secondFinalize.body.complete, false);
  assert.equal(secondFinalize.body.processedCount, 400);

  const thirdFinalize = await request(app).post(`/v1/results/quizzes/${scaledQuizId}/finalize`)
    .set(auth(moderator)).send({});
  assert.equal(thirdFinalize.status, 200, JSON.stringify(thirdFinalize.body));
  assert.equal(thirdFinalize.body.complete, true);
  assert.equal(thirdFinalize.body.processedCount, participantCount);

  const [job, board, quiz] = await Promise.all([
    adminDb.collection("result_finalization_jobs").doc(scaledQuizId).get(),
    adminDb.collection("leaderboards").doc(scaledQuizId).get(),
    adminDb.collection("quizzes").doc(scaledQuizId).get(),
  ]);
  assert.equal(job.data()?.status, "COMPLETE");
  assert.equal(job.data()?.processedCount, participantCount);
  assert.equal(job.data()?.blockedReason, undefined);
  assert.equal(job.data()?.blockedMessage, undefined);
  assert.equal(job.data()?.blockedAt, undefined);
  assert.equal(board.data()?.participantCount, participantCount);
  assert.equal((await stalePartialEntryRef.get()).exists, false);
  assert.equal((await adminDb.collection("leaderboards").doc(scaledQuizId).collection("entries").count().get()).data().count, participantCount);
  assert.equal(quiz.data()?.status, "RESULTS_FINALIZED");

  // A caller may request 200, but the public API deliberately caps each
  // leaderboard response at 100 entries to keep payloads and reads bounded.
  const publicPageOne = await request(app).get(`/v1/results/quizzes/${scaledQuizId}/leaderboard`)
    .query({ limit: 200 }).set(auth(moderator));
  assert.equal(publicPageOne.status, 200, JSON.stringify(publicPageOne.body));
  assert.equal(publicPageOne.body.leaderboard.length, 100);
  assert.equal(publicPageOne.body.myEntry?.rank, 226);
  assert.ok(publicPageOne.body.nextCursor);
  const publicPageTwo = await request(app).get(`/v1/results/quizzes/${scaledQuizId}/leaderboard`)
    .query({ limit: 200, cursor: publicPageOne.body.nextCursor }).set(auth(moderator));
  assert.equal(publicPageTwo.status, 200, JSON.stringify(publicPageTwo.body));
  assert.equal(publicPageTwo.body.leaderboard.length, 100);
  const publicPageThree = await request(app).get(`/v1/results/quizzes/${scaledQuizId}/leaderboard`)
    .query({ limit: 200, cursor: publicPageTwo.body.nextCursor }).set(auth(moderator));
  assert.equal(publicPageThree.status, 200, JSON.stringify(publicPageThree.body));
  assert.equal(publicPageThree.body.leaderboard.length, 100);
  const publicPageFour = await request(app).get(`/v1/results/quizzes/${scaledQuizId}/leaderboard`)
    .query({ limit: 200, cursor: publicPageThree.body.nextCursor }).set(auth(moderator));
  assert.equal(publicPageFour.status, 200, JSON.stringify(publicPageFour.body));
  assert.equal(publicPageFour.body.leaderboard.length, 100);
  const publicPageFive = await request(app).get(`/v1/results/quizzes/${scaledQuizId}/leaderboard`)
    .query({ limit: 200, cursor: publicPageFour.body.nextCursor }).set(auth(moderator));
  assert.equal(publicPageFive.status, 200, JSON.stringify(publicPageFive.body));
  assert.equal(publicPageFive.body.leaderboard.length, 51);
  assert.equal(publicPageFive.body.nextCursor, null);
  const allEntries = [
    ...publicPageOne.body.leaderboard,
    ...publicPageTwo.body.leaderboard,
    ...publicPageThree.body.leaderboard,
    ...publicPageFour.body.leaderboard,
    ...publicPageFive.body.leaderboard,
  ].sort((a: { rank: number }, b: { rank: number }) => a.rank - b.rank);
  assert.equal(allEntries.length, participantCount);
  assert.deepEqual(allEntries.map((item: { rank: number }) => item.rank), Array.from({ length: participantCount }, (_, index) => index + 1));
});


test("legacy embedded leaderboards remain pageable beyond the first 100 standings", async () => {
  const moderator = await createActor("legacy_board_scale_moderator", ["MODERATOR"]);
  const legacyQuizId = `legacy_board_scale_${suffix}`;
  scaleQuizIds.push(legacyQuizId);
  const participantCount = 251;
  const entries = Array.from({ length: participantCount }, (_, index) => ({
    userId: index === 150 ? moderator.uid : `legacy_board_user_${index + 1}_${suffix}`,
    userName: `Legacy Participant ${index + 1}`,
    handle: `legacy_${index + 1}`,
    score: participantCount - index,
    rank: index + 1,
  }));

  await adminDb.collection("quizzes").doc(legacyQuizId).set({
    id: legacyQuizId,
    title: "Legacy embedded leaderboard pagination",
    status: "RESULTS_FINALIZED",
    visibility: "PUBLIC",
    currency: "NGN",
  });
  await adminDb.collection("leaderboards").doc(legacyQuizId).set({
    quizId: legacyQuizId,
    status: "FINALIZED",
    participantCount,
    entries,
  });
  // Simulate a partial migration: some rows have reached the entries
  // subcollection, but the parent still contains the complete legacy snapshot.
  const partiallyMigratedEntries = adminDb.collection("leaderboards").doc(legacyQuizId).collection("entries");
  const partialBatch = adminDb.batch();
  entries.slice(0, 10).forEach((entry, index) => {
    partialBatch.set(partiallyMigratedEntries.doc(`legacy_partial_${index + 1}`), {
      ...entry,
      userName: `Migrated ${entry.userName}`,
    });
  });
  await partialBatch.commit();

  const collected: Array<{ rank: number; userId: string; userName: string }> = [];
  let cursor: string | null = null;
  const expectedPageSizes = [100, 100, 51];
  for (const expectedSize of expectedPageSizes) {
    const response: Response = await request(app)
      .get(`/v1/results/quizzes/${legacyQuizId}/leaderboard`)
      .query({ limit: 100, ...(cursor ? { cursor } : {}) })
      .set(auth(moderator));
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.leaderboard.length, expectedSize);
    collected.push(...response.body.leaderboard);
    cursor = response.body.nextCursor;
  }

  assert.equal(cursor, null);
  assert.equal(collected.length, participantCount);
  assert.deepEqual(
    collected.map((entry) => entry.rank),
    Array.from({ length: participantCount }, (_, index) => index + 1),
  );
  assert.equal(collected[150]?.userId, moderator.uid);
  assert.equal(collected[0]?.userName, "Migrated Legacy Participant 1");
  assert.equal((await request(app)
    .get(`/v1/results/quizzes/${legacyQuizId}/leaderboard`)
    .query({ limit: 100 })
    .set(auth(moderator))).body.myEntry?.rank, 151);
});


test("finalization rejects orphaned and participant-mismatched result records", async () => {
  const moderator = await createActor("result_link_moderator", ["MODERATOR"]);
  const invalidQuizId = `result_link_integrity_${suffix}`;
  scaleQuizIds.push(invalidQuizId);
  await adminDb.collection("quizzes").doc(invalidQuizId).set({
    id: invalidQuizId,
    title: "Result and attempt linkage integrity",
    challengeType: "STANDARD",
    status: "COMPLETED",
    visibility: "PUBLIC",
    creatorId: moderator.uid,
    reviewerId: "result_link_reviewer",
    currency: "NGN",
    prizeSplit: { firstPercent: 60, secondPercent: 25, thirdPercent: 15 },
    scoringConfig: { pointsPerCorrect: 10, negativeMarking: 0, tieBreakerRule: "FASTEST_TOTAL_TIME" },
    questionCount: 1,
    registeredCount: 2,
  });

  const mismatchedAttemptId = `result_link_mismatch_${suffix}`;
  await adminDb.collection("quiz_attempts").doc(mismatchedAttemptId).set({
    id: mismatchedAttemptId, quizId: invalidQuizId, userId: "attempt_owner", status: "VERIFIED",
  });
  await adminDb.collection("quiz_results").doc(mismatchedAttemptId).set({
    attemptId: mismatchedAttemptId, quizId: invalidQuizId, userId: "different_result_owner",
    completionStatus: "VERIFIED", score: 10, correctCount: 1, totalQuestions: 1,
  });
  await adminDb.collection("quiz_results").doc(`result_link_orphan_${suffix}`).set({
    attemptId: `result_link_orphan_${suffix}`, quizId: invalidQuizId, userId: "orphan_owner",
    completionStatus: "VERIFIED", score: 10, correctCount: 1, totalQuestions: 1,
  });

  const response = await request(app).post(`/v1/results/quizzes/${invalidQuizId}/finalize`)
    .set(auth(moderator)).send({});
  assert.equal(response.status, 409, JSON.stringify(response.body));
  assert.equal(response.body.error.code, "RESULT_ATTEMPT_MISMATCH");
  assert.equal((await adminDb.collection("leaderboards").doc(invalidQuizId).get()).exists, false);
  assert.equal((await adminDb.collection("quizzes").doc(invalidQuizId).get()).data()?.status, "COMPLETED");
  assert.equal((await adminDb.collection("result_finalization_jobs").doc(invalidQuizId).get()).data()?.status, "BLOCKED");
});
