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
const quizId = `attempt_benchmark_${suffix}`;
const questionId = `benchmark_question_${suffix}`;
const createdUids: string[] = [];
const participantCount = 12;
const questionTimerSeconds = 120;
const startedAtMs = Date.now() - 1_000;
const quizEndsAtMs = startedAtMs + questionTimerSeconds * 1000;

type Actor = { uid: string; token: string };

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

async function createActor(index: number): Promise<Actor> {
  const email = `attempt-benchmark-${suffix}-${index}@example.test`;
  const password = `Quizare-Benchmark-${suffix}-2026!`;
  const user = await adminAuth.createUser({ email, password, emailVerified: true, displayName: `Benchmark ${index}` });
  createdUids.push(user.uid);
  await adminAuth.setCustomUserClaims(user.uid, { roles: [], admin: false });
  await adminDb.collection("users").doc(user.uid).set({
    uid: user.uid, displayName: `Benchmark ${index}`, handle: `benchmark_${suffix}_${index}`,
    quizzesPlayed: 0, quizzesWon: 0, suspended: false,
  });
  await adminDb.collection("quiz_registrations").doc(`reg_${quizId}_${user.uid}`).set({
    id: `reg_${quizId}_${user.uid}`, quizId, userId: user.uid,
    paymentStatus: "FREE_CONFIRMED", registeredAtMs: Date.now(), createdAt: new Date(),
  });
  return { uid: user.uid, token: await signIn(email, password) };
}

async function createAdminActor(): Promise<Actor> {
  const email = `attempt-benchmark-admin-${suffix}@example.test`;
  const password = `Quizare-Admin-Benchmark-${suffix}-2026!`;
  const user = await adminAuth.createUser({ email, password, emailVerified: true, displayName: "Benchmark Administrator" });
  createdUids.push(user.uid);
  await adminAuth.setCustomUserClaims(user.uid, { roles: ["ADMIN"], admin: true });
  await adminDb.collection("users").doc(user.uid).set({
    uid: user.uid, displayName: "Benchmark Administrator", handle: `benchmark_admin_${suffix}`,
    quizzesPlayed: 0, quizzesWon: 0, suspended: false,
  });
  return { uid: user.uid, token: await signIn(email, password) };
}

async function measureBurst(
  count: number,
  execute: (index: number) => Promise<{ status: number; body?: Record<string, unknown> }>,
): Promise<{ p50Ms: number; p95Ms: number; successfulRequests: number; errorCount: number; averageRows: number }> {
  const latencies: number[] = [];
  const statuses: number[] = [];
  const rowCounts: number[] = [];
  await Promise.all(Array.from({ length: count }, async (_, index) => {
    const started = performance.now();
    const response = await execute(index);
    latencies.push(performance.now() - started);
    statuses.push(response.status);
    const body = response.body ?? {};
    const rows = body.items ?? body.registrations ?? body.results ?? body.users;
    rowCounts.push(Array.isArray(rows) ? rows.length : 0);
  }));
  return {
    p50Ms: percentile(latencies, 0.50),
    p95Ms: percentile(latencies, 0.95),
    successfulRequests: statuses.filter((status) => status >= 200 && status < 400).length,
    errorCount: statuses.filter((status) => status >= 400).length,
    averageRows: Number((rowCounts.reduce((sum, value) => sum + value, 0) / Math.max(1, rowCounts.length)).toFixed(2)),
  };
}

const auth = (actor: Actor) => ({ Authorization: `Bearer ${actor.token}` });

function percentile(values: number[], fraction: number): number {
  const sorted = [...values].sort((left, right) => left - right);
  return Number(sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)]?.toFixed(2) ?? 0);
}

async function removeQuery(collectionName: string, field: string, value: string): Promise<void> {
  const snapshot = await adminDb.collection(collectionName).where(field, "==", value).get();
  for (let offset = 0; offset < snapshot.docs.length; offset += 400) {
    const batch = adminDb.batch();
    snapshot.docs.slice(offset, offset + 400).forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
  }
}

async function cleanup(): Promise<void> {
  const quizRef = adminDb.collection("quizzes").doc(quizId);
  for (const subcollection of ["questions", "answer_keys"]) {
    const children = await quizRef.collection(subcollection).get();
    for (const child of children.docs) await child.ref.delete();
  }
  await quizRef.delete().catch(() => {});
  for (const collectionName of ["quiz_registrations", "quiz_attempts", "quiz_answers", "quiz_results", "audit_logs"]) {
    await removeQuery(collectionName, collectionName === "audit_logs" ? "targetId" : "quizId", quizId);
  }
  await Promise.all(createdUids.map(async (uid) => {
    await adminDb.collection("users").doc(uid).delete().catch(() => {});
    await adminAuth.deleteUser(uid).catch(() => {});
  }));
}

after(async () => { await cleanup(); });

test("live attempt benchmark records concurrent start, question and answer p50/p95", { timeout: 120_000 }, async () => {
  await adminDb.collection("quizzes").doc(quizId).set({
    id: quizId,
    title: "Attempt performance benchmark",
    status: "LIVE",
    visibility: "PUBLIC",
    featuredOnHome: true,
    createdAtMs: startedAtMs,
    challengeType: "STANDARD",
    creatorId: "benchmark-system",
    questionCount: 1,
    questionTimerSeconds,
    durationSeconds: questionTimerSeconds,
    startTimeMs: startedAtMs,
    endTimeMs: quizEndsAtMs,
    questionDocumentIds: [questionId],
    scoringConfig: { pointsPerCorrect: 10, negativeMarking: 0 },
  });
  await adminDb.collection("quizzes").doc(quizId).collection("questions").doc(questionId).set({
    id: questionId,
    orderIndex: 0,
    prompt: "Which option is correct for this benchmark?",
    options: ["Option A", "Option B", "Option C", "Option D"],
    timerSeconds: questionTimerSeconds,
    difficulty: "INTERMEDIATE",
    categoryTag: "Benchmark",
  });
  await adminDb.collection("quizzes").doc(quizId).collection("answer_keys").doc(questionId).set({
    questionId,
    correctOptionIndex: 0,
  });

  const actors = await Promise.all(Array.from({ length: participantCount }, (_, index) => createActor(index)));
  const startLatencies: number[] = [];
  const questionLatencies: number[] = [];
  const answerLatencies: number[] = [];

  // Two simultaneous starts for one member must converge on one persisted
  // attempt. Exactly one request creates it; the other resumes that same row.
  const racingActor = await createActor(participantCount);
  const racingStarts = await Promise.all([0, 1].map(() =>
    request(app).post(`/v1/attempts/quizzes/${quizId}/start`).set(auth(racingActor)).send({})
  ));
  assert.deepEqual(racingStarts.map((response) => response.status).sort(), [200, 201]);
  assert.equal(racingStarts[0]?.body.attemptId, racingStarts[1]?.body.attemptId);
  assert.equal(racingStarts[0]?.body.quizEndsAtMs, racingStarts[1]?.body.quizEndsAtMs);
  assert.equal(racingStarts[0]?.body.questionCount, racingStarts[1]?.body.questionCount);
  assert.equal(racingStarts.filter((response) => response.body.resumed === false).length, 1);
  assert.equal(racingStarts.filter((response) => response.body.resumed === true).length, 1);
  const racingAttemptRows = await adminDb.collection("quiz_attempts")
    .where("quizId", "==", quizId).where("userId", "==", racingActor.uid).get();
  assert.equal(racingAttemptRows.size, 1);

  const started = await Promise.all(actors.map(async (actor) => {
    const start = performance.now();
    const response = await request(app).post(`/v1/attempts/quizzes/${quizId}/start`).set(auth(actor)).send({});
    startLatencies.push(performance.now() - start);
    assert.ok([200, 201].includes(response.status), JSON.stringify(response.body));
    return { actor, attemptId: response.body.attemptId as string };
  }));

  const questions = await Promise.all(started.map(async (item) => {
    const start = performance.now();
    const response = await request(app).get(`/v1/attempts/${item.attemptId}/question`).set(auth(item.actor));
    questionLatencies.push(performance.now() - start);
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.complete, false);
    return { ...item, question: response.body.question as { id: string; questionIndex: number } };
  }));

  const answers = await Promise.all(questions.map(async (item) => {
    const payload = {
      selectedOptionIndex: 0,
      questionId: item.question.id,
      questionIndex: item.question.questionIndex,
    };
    const requests = await Promise.all([0, 1].map(async () => {
      const start = performance.now();
      const response = await request(app).post(`/v1/attempts/${item.attemptId}/answer`)
        .set(auth(item.actor))
        .send(payload);
      answerLatencies.push(performance.now() - start);
      assert.equal(response.status, 200, JSON.stringify(response.body));
      assert.equal(response.body.complete, true);
      return response;
    }));
    assert.ok(requests.every((response) => response.body.accepted));
    assert.equal(requests.filter((response) => response.body.duplicate === true).length, 1);
    return requests;
  }));

  assert.equal(answers.length, participantCount);
  assert.equal(answers.flat().length, participantCount * 2);
  const completedAttempts = await adminDb.collection("quiz_attempts").where("quizId", "==", quizId).get();
  const completedResults = await adminDb.collection("quiz_results").where("quizId", "==", quizId).get();
  // Include the dedicated concurrent-start actor, whose attempt is intentionally left in progress.
  assert.equal(completedAttempts.size, participantCount + 1);
  assert.equal(completedResults.size, participantCount);
  assert.equal((await adminDb.collection("quiz_answers").where("quizId", "==", quizId).get()).size, participantCount);

  // Result finalization is an at-least-once entry point. Replaying it after the
  // answer transaction has finalized the result must not duplicate member or
  // audit side effects.
  const finalizedSample = started[0]!;
  const memberRef = adminDb.collection("users").doc(finalizedSample.actor.uid);
  const memberBeforeReplay = (await memberRef.get()).data();
  const auditBeforeReplay = await adminDb.collection("audit_logs")
    .where("targetId", "==", quizId).where("actorId", "==", finalizedSample.actor.uid).get();
  const replayedFinalizations = await Promise.all([0, 1].map(() =>
    request(app).post(`/v1/attempts/${finalizedSample.attemptId}/finalize`)
      .set(auth(finalizedSample.actor)).send({})
  ));
  assert.ok(replayedFinalizations.every((response) => response.status === 200), JSON.stringify(replayedFinalizations.map((response) => response.body)));
  assert.ok(replayedFinalizations.every((response) => response.body.complete === true));
  const memberAfterReplay = (await memberRef.get()).data();
  const auditAfterReplay = await adminDb.collection("audit_logs")
    .where("targetId", "==", quizId).where("actorId", "==", finalizedSample.actor.uid).get();
  assert.equal(memberAfterReplay?.quizzesPlayed, memberBeforeReplay?.quizzesPlayed);
  assert.equal(auditAfterReplay.size, auditBeforeReplay.size);
  assert.equal((await adminDb.collection("quiz_results").doc(finalizedSample.attemptId).get()).exists, true);

  const admin = await createAdminActor();
  const memoryBeforeBurst = process.memoryUsage();
  const [discoveryBurst, registrationBurst, resultHistoryBurst, adminDirectoryBurst] = await Promise.all([
    measureBurst(participantCount, async () => {
      const response = await request(app).get("/v1/discovery/challenges").query({ limit: 24 });
      assert.equal(response.status, 200, JSON.stringify(response.body));
      return response;
    }),
    measureBurst(participantCount, async (index) => {
      const response = await request(app).get("/v1/registrations/mine").set(auth(actors[index]!));
      assert.equal(response.status, 200, JSON.stringify(response.body));
      return response;
    }),
    measureBurst(participantCount, async (index) => {
      const response = await request(app).get("/v1/results/mine").set(auth(actors[index]!));
      assert.equal(response.status, 200, JSON.stringify(response.body));
      return response;
    }),
    measureBurst(participantCount, async () => {
      const response = await request(app).get("/v1/admin/users").query({ limit: 20 }).set(auth(admin));
      assert.equal(response.status, 200, JSON.stringify(response.body));
      return response;
    }),
  ]);
  const memoryAfterBurst = process.memoryUsage();
  for (const burst of [discoveryBurst, registrationBurst, resultHistoryBurst, adminDirectoryBurst]) {
    assert.equal(burst.errorCount, 0);
    assert.equal(burst.successfulRequests, participantCount);
  }

  const report = {
    concurrentParticipants: participantCount,
    questionCount: 1,
    startMs: { p50: percentile(startLatencies, 0.50), p95: percentile(startLatencies, 0.95) },
    questionMs: { p50: percentile(questionLatencies, 0.50), p95: percentile(questionLatencies, 0.95) },
    answerAndScoringMs: { p50: percentile(answerLatencies, 0.50), p95: percentile(answerLatencies, 0.95) },
    logicalDocumentReadsPerAttempt: {
      start: 8,
      questionDelivery: 4,
      answerAndFinalization: 15,
      duplicateCompletedAnswerReplay: 4,
      total: 27,
      note: "Source-derived minimum for the initial one-question flow. A completed replay after result creation costs two answer-transaction reads plus attempt/result existence reads; concurrent finalization races and transaction retries can cost more.",
    },
    concurrentReadBursts: {
      concurrentUsersPerEndpoint: participantCount,
      simultaneousReadRequests: participantCount * 4,
      discovery: discoveryBurst,
      registrations: registrationBurst,
      resultHistory: resultHistoryBurst,
      adminDirectory: adminDirectoryBurst,
      note: "Emulator measurements, not production capacity claims. GET requests perform no application writes. Firestore read shape is query-result-dependent: discovery page plus first-page featured lookup; registration page plus one profile; result page plus aggregate count; admin user page plus one Firebase Auth getUsers batch.",
    },
    memoryDeltaBytes: {
      heapUsed: memoryAfterBurst.heapUsed - memoryBeforeBurst.heapUsed,
      rss: memoryAfterBurst.rss - memoryBeforeBurst.rss,
      note: "Process-level before/after delta during the burst, not a peak-memory profiler measurement.",
    },
  };
  console.log("[attempt-performance]", JSON.stringify(report));
});
