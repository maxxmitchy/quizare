import assert from "node:assert/strict";
import { adminDb } from "../src/firebase.js";

const projectId = process.env.FIREBASE_PROJECT_ID;
const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
const drillId = process.env.RECOVERY_DRILL_ID;
const mode = process.argv[2];

if (projectId !== "demo-quizare" || !emulatorHost || !drillId || !/^recovery-drill-[a-zA-Z0-9-]+$/.test(drillId)) {
  throw new Error("Recovery drill must run against demo-quizare Firestore emulator with a generated RECOVERY_DRILL_ID.");
}
if (!["seed", "verify"].includes(mode ?? "")) throw new Error("Usage: recovery-drill.ts seed|verify");

const ids = {
  user: `recovery_${drillId}`,
  quiz: `recovery_${drillId}`,
  attempt: `recovery_${drillId}`,
  answer: `recovery_${drillId}`,
  fairplay: `fp_recovery_${drillId}`,
  audit: `recovery_${drillId}`,
  finalizationJob: `recovery_${drillId}`,
};

if (mode === "seed") {
  const batch = adminDb.batch();
  batch.set(adminDb.collection("users").doc(ids.user), {
    uid: ids.user, displayName: "Synthetic recovery participant", handle: "recovery_drill",
    email: "recovery-drill@example.test", emailVerified: true, suspended: false,
  });
  batch.set(adminDb.collection("quizzes").doc(ids.quiz), {
    id: ids.quiz, title: "Synthetic recovery competition", status: "RESULTS_FINALIZED",
    questionCount: 1, creatorId: ids.user, moderatorId: ids.user,
  });
  batch.set(adminDb.collection("quiz_attempts").doc(ids.attempt), {
    id: ids.attempt, quizId: ids.quiz, userId: ids.user, status: "SUBMITTED",
  });
  batch.set(adminDb.collection("quiz_answers").doc(ids.answer), {
    id: ids.answer, attemptId: ids.attempt, quizId: ids.quiz, userId: ids.user,
    questionId: "synthetic-question", selectedOptionIndex: 1,
  });
  batch.set(adminDb.collection("quiz_results").doc(ids.attempt), {
    attemptId: ids.attempt, quizId: ids.quiz, userId: ids.user,
    completionStatus: "VERIFIED", finalized: true, score: 10, correctCount: 1, totalQuestions: 1,
  });
  batch.set(adminDb.collection("fairplay_cases").doc(ids.fairplay), {
    id: ids.fairplay, attemptId: ids.attempt, quizId: ids.quiz, userId: ids.user,
    status: "CLEARED_BY_MODERATOR", resolvedBy: ids.user,
  });
  batch.set(adminDb.collection("leaderboards").doc(ids.quiz), {
    id: ids.quiz, quizId: ids.quiz, status: "FINALIZED", participantCount: 1,
    disqualifiedCount: 0, prizePoolMinor: 0, currency: "NGN",
  });
  batch.set(adminDb.collection("leaderboards").doc(ids.quiz).collection("entries").doc(ids.attempt), {
    attemptId: ids.attempt, userId: ids.user, userName: "Synthetic recovery participant",
    handle: "recovery_drill", rank: 1, score: 10, correctCount: 1,
    totalQuestions: 1, totalResponseMs: 1000, completedAtMs: 1,
    completionStatus: "VERIFIED", prizeAllocationMinor: 0,
  });
  batch.set(adminDb.collection("result_finalization_jobs").doc(ids.finalizationJob), {
    quizId: ids.quiz, status: "COMPLETE", entryCount: 1, participantCount: 1,
    disqualifiedCount: 0, processedCount: 1, lastAttemptId: ids.attempt,
    prizePoolMinor: 0, currency: "NGN", winnerUserId: ids.user,
  });
  batch.set(adminDb.collection("result_finalization_jobs").doc(ids.finalizationJob).collection("entries").doc(ids.attempt), {
    attemptId: ids.attempt, completionStatus: "VERIFIED",
    leaderboardEntry: {
      attemptId: ids.attempt, userId: ids.user, userName: "Synthetic recovery participant",
      handle: "recovery_drill", rank: 1, score: 10, correctCount: 1,
      totalQuestions: 1, totalResponseMs: 1000, completedAtMs: 1,
      completionStatus: "VERIFIED", prizeAllocationMinor: 0,
    },
  });
  batch.set(adminDb.collection("audit_logs").doc(ids.audit), {
    actorId: ids.user, action: "RESULTS_FINALIZED", targetId: ids.quiz,
    summary: "Synthetic recovery drill record.",
  });
  await batch.commit();
  console.log(`SEEDED ${drillId}`);
} else {
  const [user, quiz, attempt, answer, result, fairplay, leaderboard, leaderboardEntry, finalizationJob, finalizationEntry, audit] = await Promise.all([
    adminDb.collection("users").doc(ids.user).get(),
    adminDb.collection("quizzes").doc(ids.quiz).get(),
    adminDb.collection("quiz_attempts").doc(ids.attempt).get(),
    adminDb.collection("quiz_answers").doc(ids.answer).get(),
    adminDb.collection("quiz_results").doc(ids.attempt).get(),
    adminDb.collection("fairplay_cases").doc(ids.fairplay).get(),
    adminDb.collection("leaderboards").doc(ids.quiz).get(),
    adminDb.collection("leaderboards").doc(ids.quiz).collection("entries").doc(ids.attempt).get(),
    adminDb.collection("result_finalization_jobs").doc(ids.finalizationJob).get(),
    adminDb.collection("result_finalization_jobs").doc(ids.finalizationJob).collection("entries").doc(ids.attempt).get(),
    adminDb.collection("audit_logs").doc(ids.audit).get(),
  ]);
  for (const [label, snapshot] of [
    ["user", user], ["quiz", quiz], ["attempt", attempt], ["answer", answer],
    ["result", result], ["FairPlay case", fairplay], ["leaderboard", leaderboard],
    ["leaderboard entry", leaderboardEntry], ["finalization job", finalizationJob],
    ["finalization staging entry", finalizationEntry], ["audit", audit],
  ] as const) assert.equal(snapshot.exists, true, `Missing restored ${label} record.`);
  assert.equal(attempt.data()?.quizId, quiz.id);
  assert.equal(attempt.data()?.userId, user.id);
  assert.equal(answer.data()?.attemptId, attempt.id);
  assert.equal(result.data()?.attemptId, attempt.id);
  assert.equal(result.data()?.quizId, quiz.id);
  assert.equal(result.data()?.userId, user.id);
  assert.equal(result.data()?.finalized, true);
  assert.equal(fairplay.data()?.attemptId, attempt.id);
  assert.equal(leaderboard.data()?.participantCount, 1);
  assert.equal(leaderboardEntry.data()?.attemptId, attempt.id);
  assert.equal(leaderboardEntry.data()?.userId, user.id);
  assert.equal(leaderboardEntry.data()?.rank, 1);
  assert.equal(finalizationJob.data()?.status, "COMPLETE");
  assert.equal(finalizationJob.data()?.processedCount, 1);
  assert.equal(finalizationEntry.data()?.attemptId, attempt.id);
  assert.equal(finalizationEntry.data()?.leaderboardEntry?.userId, user.id);
  assert.equal(audit.data()?.targetId, quiz.id);
  console.log(`VERIFIED ${drillId}: 11 documents restored; chunked leaderboard and finalization job relationships intact.`);
}

await adminDb.terminate();
