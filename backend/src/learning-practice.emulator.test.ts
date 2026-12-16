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
const suffix = randomUUID().replaceAll("-", "").slice(0, 10);
const uidList: string[] = [];
const topicId = "practice-topic-" + suffix;
const questionIds = Array.from({ length: 5 }, (_, index) => "practice-question-" + suffix + "-" + index);
type Actor = { uid: string; email: string; password: string; token: string };

async function signIn(email: string, password: string): Promise<string> {
  const response = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const body = await response.json() as { idToken?: string; error?: { message?: string } };
  if (!response.ok || !body.idToken) throw new Error(`Auth emulator sign-in failed: ${body.error?.message ?? response.status}`);
  return body.idToken;
}
async function actor(label: string): Promise<Actor> {
  const email = `${label}-${suffix}@example.test`;
  const password = `${randomUUID()}aA9!`;
  const user = await adminAuth.createUser({ email, password, emailVerified: true });
  uidList.push(user.uid);
  await adminAuth.setCustomUserClaims(user.uid, { roles: [], admin: false });
  return { uid: user.uid, email, password, token: await signIn(email, password) };
}
const auth = (user: Actor) => ({ Authorization: `Bearer ${user.token}` });
after(async () => {
  for (const id of questionIds) {
    const ref = adminDb.collection("master_questions").doc(id);
    await ref.collection("versions").doc("1").delete().catch(() => {});
    await ref.collection("answer_keys").doc("1").delete().catch(() => {});
    await ref.delete().catch(() => {});
  }
  await adminDb.collection("question_taxonomy").doc(topicId).delete().catch(() => {});
  for (const uid of uidList) {
    const sessions = await adminDb.collection("learn_practice_sessions").where("uid", "==", uid).get();
    const mistakes = await adminDb.collection("learn_practice_mistakes").where("uid", "==", uid).get();
    for (const doc of [...sessions.docs, ...mistakes.docs]) await doc.ref.delete();
    await adminAuth.deleteUser(uid).catch(() => {});
  }
});

test("practice sessions reveal answers only after submission and never cross user boundaries", async () => {
  const learner = await actor("practice_learner");
  const other = await actor("practice_other");
  await adminDb.collection("question_taxonomy").doc(topicId).set({
    id: topicId, name: "Practice Topic", slug: topicId, level: "TOPIC",
    parentId: "practice-subject", active: true, sortOrder: 1,
    createdAtMs: Date.now(), updatedAtMs: Date.now(),
  });
  for (const [index, id] of questionIds.entries()) {
    const content = {
      questionType: "SINGLE_CHOICE", stem: `Which option is correct for practice item number ${index + 1}?`,
      options: [{ id: "opt-a", text: "Correct option" }, { id: "opt-b", text: "Incorrect option" }],
      explanation: "The first option is correct because this is the published test explanation.",
      difficulty: "FOUNDATIONAL",
      taxonomy: { subjectId: "practice-subject", topicId },
      tags: ["practice"],
    };
    await adminDb.collection("master_questions").doc(id).set({
      id, version: 1, publishedVersion: 1, publicationState: "PUBLISHED",
      reviewState: "APPROVED", taxonomy: content.taxonomy,
    });
    await adminDb.collection("master_questions").doc(id).collection("versions").doc("1").set({
      questionId: id, version: 1, content,
    });
    await adminDb.collection("master_questions").doc(id).collection("answer_keys").doc("1").set({
      questionId: id, version: 1, correctOptionIds: ["opt-a"],
    });
  }

  assert.equal((await request(app).post("/v1/learn/practice/sessions").send({ topicId, mode: "PRACTICE" })).status, 401);
  const started = await request(app).post("/v1/learn/practice/sessions").set(auth(learner)).send({ topicId, mode: "PRACTICE", questionCount: 5 });
  assert.equal(started.status, 201);
  const session = started.body.session;
  assert.equal(session.questions.length, 5);
  assert.equal(JSON.stringify(session).includes("correctOptionIds"), false);
  assert.equal(JSON.stringify(session).includes("explanation"), false);

  const crossUser = await request(app).post(`/v1/learn/practice/sessions/${session.id}/answers`)
    .set(auth(other)).send({ questionIndex: 0, selectedOptionIds: ["opt-b"] });
  assert.equal(crossUser.status, 404);

  const answered = await request(app).post(`/v1/learn/practice/sessions/${session.id}/answers`)
    .set(auth(learner)).send({ questionIndex: 0, selectedOptionIds: ["opt-b"] });
  assert.equal(answered.status, 200);
  assert.equal(answered.body.result.correct, false);
  assert.equal(answered.body.result.explanation.length > 0, true);
  assert.deepEqual(answered.body.result.correctOptionIds, ["opt-a"]);

  const mistakes = await request(app).get("/v1/learn/practice/mistakes").set(auth(learner));
  assert.equal(mistakes.status, 200);
  assert.equal(mistakes.body.mistakes.length, 1);
  assert.equal(mistakes.body.mistakes[0].question.id.length > 0, true);

  const duplicateAnswer = await request(app).post(`/v1/learn/practice/sessions/${session.id}/answers`)
    .set(auth(learner)).send({ questionIndex: 0, selectedOptionIds: ["opt-a"] });
  assert.equal(duplicateAnswer.status, 409);

  const retryStarted = await request(app).post("/v1/learn/practice/mistakes/retry").set(auth(learner)).send({});
  assert.equal(retryStarted.status, 201);
  assert.equal(retryStarted.body.session.questions.length, 1);
  assert.equal(JSON.stringify(retryStarted.body.session).includes("correctOptionIds"), false);
  const retriedCorrectly = await request(app).post(`/v1/learn/practice/sessions/${retryStarted.body.session.id}/answers`)
    .set(auth(learner)).send({ questionIndex: 0, selectedOptionIds: ["opt-a"] });
  assert.equal(retriedCorrectly.status, 200);
  assert.equal(retriedCorrectly.body.result.correct, true);
  const clearedMistakes = await request(app).get("/v1/learn/practice/mistakes").set(auth(learner));
  assert.equal(clearedMistakes.status, 200);
  assert.equal(clearedMistakes.body.mistakes.length, 0);

  const mockStarted = await request(app).post("/v1/learn/practice/sessions").set(auth(learner))
    .send({ topicId, mode: "MOCK", questionCount: 5 });
  assert.equal(mockStarted.status, 201);
  assert.equal(typeof mockStarted.body.session.expiresAtMs, "number");
  await adminDb.collection("learn_practice_sessions").doc(mockStarted.body.session.id)
    .update({ expiresAtMs: Date.now() - 1 });
  const lateAnswer = await request(app).post(`/v1/learn/practice/sessions/${mockStarted.body.session.id}/answers`)
    .set(auth(learner)).send({ questionIndex: 0, selectedOptionIds: ["opt-a"] });
  assert.equal(lateAnswer.status, 409);
  assert.equal(lateAnswer.body.error.code, "MOCK_SESSION_EXPIRED");
  const summary = await request(app).get("/v1/learn/practice/sessions").set(auth(learner));
  assert.equal(summary.status, 200);
  assert.equal(summary.body.sessions.find((item: { id: string }) => item.id === mockStarted.body.session.id)?.status, "EXPIRED");

  const sessionBatch = adminDb.batch();
  const historicalSessionIds = Array.from({ length: 55 }, (_, index) => `history_session_${suffix}_${String(index).padStart(2, "0")}`);
  historicalSessionIds.forEach((id, index) => sessionBatch.set(adminDb.collection("learn_practice_sessions").doc(id), {
    id, uid: learner.uid, topicId, topicName: "Practice Topic", mode: "PRACTICE",
    status: "COMPLETED", questionCount: 5, answeredCount: 5, correctCount: index % 5,
    createdAtMs: 10_000 + index, completedAtMs: 10_000 + index,
  }));
  await sessionBatch.commit();
  const sessionPageOne = await request(app).get("/v1/learn/practice/sessions").query({ limit: 25 }).set(auth(learner));
  assert.equal(sessionPageOne.status, 200, JSON.stringify(sessionPageOne.body));
  assert.equal(sessionPageOne.body.sessions.length, 25);
  assert.ok(sessionPageOne.body.nextCursor);
  const sessionPageTwo = await request(app).get("/v1/learn/practice/sessions")
    .query({ limit: 25, cursor: sessionPageOne.body.nextCursor }).set(auth(learner));
  assert.equal(sessionPageTwo.status, 200, JSON.stringify(sessionPageTwo.body));
  assert.equal(sessionPageTwo.body.sessions.length, 25);
  assert.ok(sessionPageTwo.body.nextCursor);
  const sessionPageThree = await request(app).get("/v1/learn/practice/sessions")
    .query({ limit: 25, cursor: sessionPageTwo.body.nextCursor }).set(auth(learner));
  assert.equal(sessionPageThree.status, 200, JSON.stringify(sessionPageThree.body));
  assert.equal(sessionPageThree.body.sessions.length, 8);
  assert.equal(sessionPageThree.body.nextCursor, null);
  const returnedSessionIds = [...sessionPageOne.body.sessions, ...sessionPageTwo.body.sessions, ...sessionPageThree.body.sessions]
    .map((item: { id: string }) => item.id);
  assert.equal(returnedSessionIds.length, 58);
  assert.equal(new Set(returnedSessionIds).size, 58);
  assert.deepEqual(new Set(returnedSessionIds), new Set([...historicalSessionIds, session.id, retryStarted.body.session.id, mockStarted.body.session.id]));

  const mistakeBatch = adminDb.batch();
  const historicalMistakeIds = Array.from({ length: 55 }, (_, index) => `history_mistake_${suffix}_${String(index).padStart(2, "0")}`);
  historicalMistakeIds.forEach((id, index) => mistakeBatch.set(adminDb.collection("learn_practice_mistakes").doc(id), {
    id, uid: learner.uid, sessionId: session.id, questionIndex: index,
    topicId, topicName: "Practice Topic", question: { id: questionIds[index % questionIds.length], stem: "Historical practice question", options: [] },
    selectedOptionIds: ["opt-b"], correctOptionIds: ["opt-a"], explanation: "Review the correct option.",
    status: "OPEN", createdAtMs: 20_000 + index, updatedAtMs: 20_000 + index,
  }));
  await mistakeBatch.commit();
  const mistakePageOne = await request(app).get("/v1/learn/practice/mistakes").query({ limit: 25 }).set(auth(learner));
  assert.equal(mistakePageOne.status, 200, JSON.stringify(mistakePageOne.body));
  assert.equal(mistakePageOne.body.mistakes.length, 25);
  assert.ok(mistakePageOne.body.nextCursor);
  const mistakePageTwo = await request(app).get("/v1/learn/practice/mistakes")
    .query({ limit: 25, cursor: mistakePageOne.body.nextCursor }).set(auth(learner));
  assert.equal(mistakePageTwo.status, 200, JSON.stringify(mistakePageTwo.body));
  assert.equal(mistakePageTwo.body.mistakes.length, 25);
  assert.ok(mistakePageTwo.body.nextCursor);
  const mistakePageThree = await request(app).get("/v1/learn/practice/mistakes")
    .query({ limit: 25, cursor: mistakePageTwo.body.nextCursor }).set(auth(learner));
  assert.equal(mistakePageThree.status, 200, JSON.stringify(mistakePageThree.body));
  assert.equal(mistakePageThree.body.mistakes.length, 5);
  assert.equal(mistakePageThree.body.nextCursor, null);
  const returnedMistakeIds = [...mistakePageOne.body.mistakes, ...mistakePageTwo.body.mistakes, ...mistakePageThree.body.mistakes]
    .map((item: { id: string }) => item.id);
  assert.equal(returnedMistakeIds.length, 55);
  assert.equal(new Set(returnedMistakeIds).size, 55);
  assert.deepEqual(new Set(returnedMistakeIds), new Set(historicalMistakeIds));
  assert.equal((await request(app).get("/v1/learn/practice/mistakes")
    .query({ cursor: mistakePageOne.body.nextCursor }).set(auth(other))).status, 400);
});
