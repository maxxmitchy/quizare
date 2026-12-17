import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import request from "supertest";
import type { Response as SupertestResponse } from "superagent";
import { adminAuth, adminDb } from "./firebase.js";
import { createApp } from "./app.js";
import type { CanonicalQuestionDraft } from "./domain/master-question.js";

const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!authHost || !process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error("Auth and Firestore emulators are required. Run through npm run test:authz.");
}

const app = createApp();
const suffix = randomUUID().replace(/-/g, "").slice(0, 10);
const createdUids: string[] = [];
const createdCollections = [
  "users", "role_assignments", "audit_logs", "transactions", "category_proposals", "categories", "question_bank", "question_taxonomy", "master_questions", "master_question_fingerprints", "master_question_imports", "progression_rulesets", "progression_config", "progression_accounts", "progression_ledger", "progression_milestones", "progression_processed_events", "progression_daily_totals", "progression_jobs", "assessment_periods", "account_security_states", "account_security_operations",
  "quizzes", "leaderboards", "result_finalization_jobs", "quiz_reviews", "quiz_moderation", "quiz_results", "quiz_registrations", "quiz_attempts", "fairplay_cases", "reward_challenge_claims", "reward_funding", "reward_funding_idempotency", "reward_payout_private", "reward_payouts", "reward_refunds", "reward_disputes",
];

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

async function createActor(label: string, roles: string[] = [], extraClaims: Record<string, unknown> = {}, emailVerified = true): Promise<Actor> {
  const email = `${label}-${suffix}@example.test`;
  const password = `Quizare-Test-${suffix}-2026!`;
  const user = await adminAuth.createUser({
    email, password, emailVerified, displayName: label,
  });
  createdUids.push(user.uid);
  await adminAuth.setCustomUserClaims(user.uid, {
    ...extraClaims,
    roles,
    admin: roles.includes("ADMIN"),
  });
  await adminDb.collection("role_assignments").doc(user.uid).set({ uid: user.uid, roles });
  await adminDb.collection("users").doc(user.uid).set({
    uid: user.uid, displayName: label, handle: `${label.toLowerCase()}_${suffix}`,
    bio: "", quizzesPlayed: 0, quizzesWon: 0, suspended: false,
  });
  return { uid: user.uid, email, password, token: await signIn(email, password) };
}

const auth = (actor: Actor) => ({ Authorization: `Bearer ${actor.token}` });

async function seedQuiz(id: string, reviewerId: string, moderatorId: string, status: string, reviewerApproved = false, visibility: "PUBLIC" | "PRIVATE" = "PUBLIC") {
  const quizRef = adminDb.collection("quizzes").doc(id);
  await quizRef.set({
    id, title: `Authorization fixture ${id}`, description: "A fixture used for role-boundary integration tests.",
    categoryId: `cat_authz_${suffix}`, categoryName: "Test", difficulty: "INTERMEDIATE",
    visibility, status, creatorId: `creator_${suffix}`, reviewerId, moderatorId,
    reviewerApproved, moderatorApproved: false,
    startTimeMs: Date.now() + 72 * 60 * 60 * 1000,
    registrationDeadlineMs: Date.now() + 48 * 60 * 60 * 1000,
    questionTimerSeconds: 8, entryFeeMinor: 0, currency: "NGN",
    questionCount: 1, registeredCount: 0, createdAtMs: Date.now(), updatedAtMs: Date.now(),
  });
  await quizRef.collection("questions").doc("question_one").set({
    id: "question_one", quizId: id, prompt: "Which option is correct?", options: ["A", "B", "C", "D"],
    difficulty: "INTERMEDIATE", timerSeconds: 8, orderIndex: 0,
  });
  await quizRef.collection("answer_keys").doc("question_one").set({
    questionId: "question_one", quizId: id, correctOptionIndex: 1,
    explanation: "Fixture explanation.", sourceReference: "Fixture source",
  });
}

async function cleanup() {
  await Promise.all(createdUids.map(async (uid) => {
    try { await adminAuth.deleteUser(uid); } catch { /* already removed */ }
  }));
  await adminDb.collection("progression_config").doc("global").delete().catch(() => {});
  for (const collectionName of createdCollections) {
    const snapshot = await adminDb.collection(collectionName).get();
    const owned = snapshot.docs.filter((doc) =>
      createdUids.includes(doc.id) ||
      createdUids.includes(String(doc.data().actorId ?? "")) ||
      createdUids.includes(String(doc.data().uid ?? "")) ||
      createdUids.includes(String(doc.data().proposedBy ?? "")) ||
      createdUids.includes(String(doc.data().reporterId ?? "")) ||
      createdUids.includes(String(doc.data().submittedBy ?? "")) ||
      String(doc.data().quizId ?? "").includes(suffix) ||
      createdUids.includes(String(doc.data().creatorId ?? "")) ||
      createdUids.includes(String(doc.data().createdBy ?? "")) ||
      createdUids.includes(String(doc.data().updatedBy ?? "")) ||
      createdUids.includes(String(doc.data().questionId ?? "")) ||
      createdUids.includes(String(doc.data().reviewerId ?? "")) ||
      createdUids.includes(String(doc.data().moderatorId ?? "")) ||
      doc.id.endsWith(suffix) || doc.id.includes(suffix)
    );
    if (collectionName === "master_question_imports") {
      for (const batchDoc of owned) {
        for (const subcollection of ["rows", "protected_answer_keys"]) {
          const children = await batchDoc.ref.collection(subcollection).get();
          for (let offset = 0; offset < children.docs.length; offset += 400) {
            const childBatch = adminDb.batch();
            children.docs.slice(offset, offset + 400).forEach((doc) => childBatch.delete(doc.ref));
            await childBatch.commit();
          }
        }
      }
    }
    if (collectionName === "master_questions") {
      for (const question of owned) {
        const fingerprintDocs = await adminDb.collection("master_question_fingerprints")
          .where("questionId", "==", question.id).get();
        for (let offset = 0; offset < fingerprintDocs.docs.length; offset += 400) {
          const fingerprintBatch = adminDb.batch();
          fingerprintDocs.docs.slice(offset, offset + 400).forEach((doc) => fingerprintBatch.delete(doc.ref));
          await fingerprintBatch.commit();
        }
        for (const subcollection of ["versions", "answer_keys", "reviews"]) {
          const children = await question.ref.collection(subcollection).get();
          for (let offset = 0; offset < children.docs.length; offset += 400) {
            const childBatch = adminDb.batch();
            children.docs.slice(offset, offset + 400).forEach((doc) => childBatch.delete(doc.ref));
            await childBatch.commit();
          }
        }
      }
    }
    if (collectionName === "result_finalization_jobs" || collectionName === "leaderboards") {
      for (const parent of owned) {
        const entries = await parent.ref.collection("entries").get();
        for (let offset = 0; offset < entries.docs.length; offset += 400) {
          const batch = adminDb.batch();
          entries.docs.slice(offset, offset + 400).forEach((doc) => batch.delete(doc.ref));
          await batch.commit();
        }
      }
    }
    if (collectionName === "reward_disputes") {
      for (const dispute of owned) {
        const decisions = await dispute.ref.collection("decisions").get();
        for (let offset = 0; offset < decisions.docs.length; offset += 400) {
          const batch = adminDb.batch();
          decisions.docs.slice(offset, offset + 400).forEach((doc) => batch.delete(doc.ref));
          await batch.commit();
        }
      }
    }
    if (collectionName === "reward_challenge_claims") {
      for (const claim of owned) {
        const candidates = await claim.ref.collection("candidates").get();
        for (let offset = 0; offset < candidates.docs.length; offset += 400) {
          const batch = adminDb.batch();
          candidates.docs.slice(offset, offset + 400).forEach((doc) => batch.delete(doc.ref));
          await batch.commit();
        }
      }
    }
    if (collectionName === "reward_funding") {
      for (const funding of owned) {
        const attempts = await funding.ref.collection("attempts").get();
        for (let offset = 0; offset < attempts.docs.length; offset += 400) {
          const batch = adminDb.batch();
          attempts.docs.slice(offset, offset + 400).forEach((doc) => batch.delete(doc.ref));
          await batch.commit();
        }
      }
    }
    if (collectionName === "quizzes") {
      for (const quiz of owned) {
        for (const subcollection of ["questions", "answer_keys"]) {
          const children = await quiz.ref.collection(subcollection).get();
          for (let offset = 0; offset < children.docs.length; offset += 400) {
            const childBatch = adminDb.batch();
            children.docs.slice(offset, offset + 400).forEach((doc) => childBatch.delete(doc.ref));
            await childBatch.commit();
          }
        }
      }
    }
    for (let offset = 0; offset < owned.length; offset += 400) {
      const batch = adminDb.batch();
      owned.slice(offset, offset + 400).forEach((doc) => batch.delete(doc.ref));
      await batch.commit();
    }
  }
}

after(async () => { await cleanup(); });

test("Firebase Auth emulator enforces the QUIZARE role matrix, claims lifecycle and suspension", async () => {
  const participant = await createActor("participant");
  const otherParticipant = await createActor("otherparticipant");
  await Promise.all([
    adminDb.collection("quiz_results").doc("verified_" + suffix).set({
      userId: participant.uid, quizId: "history_quiz", score: 80, correctCount: 8,
      totalQuestions: 10, completedAtMs: 2000, completionStatus: "VERIFIED", finalized: true,
    }),
    adminDb.collection("quiz_results").doc("verified_second_" + suffix).set({
      userId: participant.uid, quizId: "history_quiz", score: 70, correctCount: 7,
      totalQuestions: 10, completedAtMs: 2000, completionStatus: "VERIFIED", finalized: true,
    }),
    adminDb.collection("quiz_results").doc("history_newest_" + suffix).set({
      userId: participant.uid, quizId: "history_quiz", score: 95, correctCount: 9,
      totalQuestions: 10, completedAtMs: 3000, completionStatus: "UNDER_REVIEW", finalized: false,
    }),
    adminDb.collection("quiz_results").doc("pending_" + suffix).set({
      userId: participant.uid, quizId: "pending_quiz", score: 90, correctCount: 9,
      totalQuestions: 10, completedAtMs: 3000, completionStatus: "UNDER_REVIEW", finalized: false,
    }),
    adminDb.collection("quiz_results").doc("other_" + suffix).set({
      userId: otherParticipant.uid, quizId: "other_quiz", score: 100, correctCount: 10,
      totalQuestions: 10, completedAtMs: 4000, completionStatus: "VERIFIED", finalized: true,
    }),
  ]);
  const verifiedHistoryPageOne = await request(app).get("/v1/results/mine/verified")
    .query({ limit: 1 }).set(auth(participant));
  assert.equal(verifiedHistoryPageOne.status, 200, JSON.stringify(verifiedHistoryPageOne.body));
  assert.equal(verifiedHistoryPageOne.body.results.length, 1);
  assert.equal(verifiedHistoryPageOne.body.totalCount, 2);
  assert.ok(verifiedHistoryPageOne.body.nextCursor);
  const verifiedHistoryPageTwo = await request(app).get("/v1/results/mine/verified")
    .query({ limit: 1, cursor: verifiedHistoryPageOne.body.nextCursor }).set(auth(participant));
  assert.equal(verifiedHistoryPageTwo.status, 200, JSON.stringify(verifiedHistoryPageTwo.body));
  assert.equal(verifiedHistoryPageTwo.body.results.length, 1);
  assert.equal(verifiedHistoryPageTwo.body.nextCursor, null);
  assert.deepEqual(
    [...verifiedHistoryPageOne.body.results, ...verifiedHistoryPageTwo.body.results]
      .map((item: { attemptId: string }) => item.attemptId).sort(),
    ["verified_" + suffix, "verified_second_" + suffix].sort(),
  );
  const invalidVerifiedCursor = await request(app).get("/v1/results/mine/verified")
    .query({ cursor: "not-a-valid-cursor" }).set(auth(participant));
  assert.equal(invalidVerifiedCursor.status, 400);

  const myResultsPageOne = await request(app).get("/v1/results/mine")
    .query({ limit: 1, quizId: "history_quiz" }).set(auth(participant));
  assert.equal(myResultsPageOne.status, 200, JSON.stringify(myResultsPageOne.body));
  assert.equal(myResultsPageOne.body.results.length, 1);
  assert.equal(myResultsPageOne.body.totalCount, 3);
  assert.equal(myResultsPageOne.body.results[0].attemptId, "history_newest_" + suffix, "the newest attempt must be returned first");
  assert.ok(myResultsPageOne.body.nextCursor);
  const myResultsPageTwo = await request(app).get("/v1/results/mine")
    .query({ limit: 1, quizId: "history_quiz", cursor: myResultsPageOne.body.nextCursor }).set(auth(participant));
  assert.equal(myResultsPageTwo.status, 200, JSON.stringify(myResultsPageTwo.body));
  assert.equal(myResultsPageTwo.body.results.length, 1);
  assert.equal(myResultsPageTwo.body.results[0].attemptId, "verified_second_" + suffix, "equal timestamps must use descending attempt ID as a stable tie-breaker");
  assert.ok(myResultsPageTwo.body.nextCursor);
  const myResultsPageThree = await request(app).get("/v1/results/mine")
    .query({ limit: 1, quizId: "history_quiz", cursor: myResultsPageTwo.body.nextCursor }).set(auth(participant));
  assert.equal(myResultsPageThree.status, 200, JSON.stringify(myResultsPageThree.body));
  assert.equal(myResultsPageThree.body.results.length, 1);
  assert.equal(myResultsPageThree.body.results[0].attemptId, "verified_" + suffix);
  assert.equal(myResultsPageThree.body.nextCursor, null);
  assert.deepEqual(
    [...myResultsPageOne.body.results, ...myResultsPageTwo.body.results, ...myResultsPageThree.body.results]
      .map((item: { attemptId: string }) => item.attemptId),
    ["history_newest_" + suffix, "verified_second_" + suffix, "verified_" + suffix],
  );
  const invalidMyResultsCursor = await request(app).get("/v1/results/mine")
    .query({ cursor: "not-a-valid-cursor" }).set(auth(participant));
  assert.equal(invalidMyResultsCursor.status, 400);
  for (const invalidLimit of ["abc", "0", "-1", "10xyz", "1.5", "101"]) {
    const invalidLimitResponse = await request(app).get("/v1/results/mine")
      .query({ limit: invalidLimit, quizId: "history_quiz" }).set(auth(participant));
    assert.equal(invalidLimitResponse.status, 400, "invalid limit must be rejected: " + invalidLimit);
    assert.equal(invalidLimitResponse.body.error.code, "INVALID_RESULT_HISTORY_LIMIT");
  }

  const activityIds = [`activity_one_${suffix}`, `activity_two_${suffix}`, `activity_three_${suffix}`];
  const activityBase = Date.now() - 10_000;
  await Promise.all(activityIds.map((id, index) => adminDb.collection("audit_logs").doc(id).set({
    actorId: participant.uid,
    actorName: "Activity Test Participant",
    action: `ACTIVITY_${index + 1}`,
    targetId: participant.uid,
    summary: `Activity page record ${index + 1}`,
    createdAt: new Date(activityBase + index * 1000),
  })));
  await adminDb.collection("audit_logs").doc(`activity_other_${suffix}`).set({
    actorId: otherParticipant.uid, actorName: "Other Participant",
    action: "OTHER_ACTIVITY", targetId: otherParticipant.uid, summary: "Must not leak.",
    createdAt: new Date(activityBase + 5000),
  });
  const activityPageOne = await request(app).get("/v1/me/activity").query({ limit: 2 }).set(auth(participant));
  assert.equal(activityPageOne.status, 200, JSON.stringify(activityPageOne.body));
  assert.equal(activityPageOne.body.entries.length, 2);
  assert.ok(activityPageOne.body.nextCursor);
  const activityPageTwo = await request(app).get("/v1/me/activity")
    .query({ limit: 2, cursor: activityPageOne.body.nextCursor }).set(auth(participant));
  assert.equal(activityPageTwo.status, 200, JSON.stringify(activityPageTwo.body));
  assert.equal(activityPageTwo.body.entries.length, 1);
  assert.equal(activityPageTwo.body.nextCursor, null);
  const activityIdsReturned = [...activityPageOne.body.entries, ...activityPageTwo.body.entries].map((item: { id: string }) => item.id);
  assert.deepEqual(activityIdsReturned, [...activityIds].reverse());
  assert.equal(activityIdsReturned.includes(`activity_other_${suffix}`), false);
  const invalidActivityCursor = await request(app).get("/v1/me/activity").query({ cursor: "not-a-valid-cursor" }).set(auth(participant));
  assert.equal(invalidActivityCursor.status, 400);
  assert.equal(invalidActivityCursor.body.error.code, "INVALID_ACTIVITY_CURSOR");

  const ownProfileRef = adminDb.collection("users").doc(participant.uid);
  await ownProfileRef.set({
    payoutAccountNumber: "0123456789", bankAccount: { accountNumber: "0123456789" },
    beneficiary: { name: "Private Beneficiary" }, privateNotes: "Never serialize this field.",
    roles: ["ADMIN"], email: "spoofed@example.test", uid: "spoofed_uid",
  }, { merge: true });
  const ownProfileRead = await request(app).get("/v1/me/profile").set(auth(participant));
  assert.equal(ownProfileRead.status, 200);
  assert.equal(ownProfileRead.body.uid, participant.uid);
  assert.equal(ownProfileRead.body.email, participant.email);
  assert.equal(ownProfileRead.body.admin, false);
  for (const key of ["payoutAccountNumber", "bankAccount", "beneficiary", "privateNotes"]) {
    assert.equal(Object.hasOwn(ownProfileRead.body, key), false, "GET /me/profile must not expose " + key);
  }
  const updatedHandle = "profile_" + suffix;
  const ownProfileUpdate = await request(app).patch("/v1/me/profile").set(auth(participant)).send({
    displayName: "Updated Test Participant", handle: updatedHandle, bio: "Profile integration test.",
    phoneNumber: "08012345678", roles: ["ADMIN"], totalEarningsMinor: 999999,
    payoutAccountNumber: "9999999999", beneficiary: { name: "Injected" },
  });
  assert.equal(ownProfileUpdate.status, 200, JSON.stringify(ownProfileUpdate.body));
  assert.equal(ownProfileUpdate.body.uid, participant.uid);
  assert.equal(ownProfileUpdate.body.email, participant.email);
  assert.equal(ownProfileUpdate.body.displayName, "Updated Test Participant");
  assert.equal(ownProfileUpdate.body.handle, updatedHandle);
  assert.equal(ownProfileUpdate.body.phoneNumber, "+2348012345678");
  assert.equal(ownProfileUpdate.body.admin, false);
  assert.equal(ownProfileUpdate.body.totalEarningsMinor, undefined);
  for (const key of ["payoutAccountNumber", "bankAccount", "beneficiary", "privateNotes"]) {
    assert.equal(Object.hasOwn(ownProfileUpdate.body, key), false, "PATCH /me/profile must not expose " + key);
  }
  const persistedOwnProfile = (await ownProfileRef.get()).data()!;
  assert.equal(persistedOwnProfile.totalEarningsMinor, undefined, "client profile updates cannot set server-managed earnings");
  assert.equal(persistedOwnProfile.payoutAccountNumber, "0123456789", "private payout data remains stored but is not serialized");

  const unverified = await createActor("unverified", [], {}, false);
  const reviewer = await createActor("reviewer", ["REVIEWER"]);
  const moderator = await createActor("moderator", ["MODERATOR"]);
  const admin = await createActor("administrator", ["ADMIN"]);
  const secondAdmin = await createActor("secondadministrator", ["ADMIN"]);
  const assignedReviewer = await createActor("assignedreviewer", ["REVIEWER"]);
  const assignedModerator = await createActor("assignedmoderator");
  const eligibleReviewerDirectory = await request(app).get("/v1/users/eligible").set(auth(participant));
  assert.equal(eligibleReviewerDirectory.status, 200);
  assert.ok(eligibleReviewerDirectory.body.users.some((member: { uid: string }) => member.uid === reviewer.uid));
  assert.ok(eligibleReviewerDirectory.body.users.some((member: { uid: string }) => member.uid === assignedReviewer.uid));
  assert.equal(eligibleReviewerDirectory.body.users.some((member: { uid: string }) => member.uid === participant.uid), false);
  const target = await createActor("targetmember", ["LEGACY"], { betaTester: true });

  // A profile can outlive its Auth account after interrupted cleanup or account repair.
  // It must remain visible as a disabled orphan, without breaking the entire admin directory.
  const orphanUid = `orphan_profile_${suffix}`;
  await adminDb.collection("users").doc(orphanUid).set({
    uid: orphanUid, displayName: "000 orphaned test profile", handle: `orphan_${suffix}`, suspended: false,
  });

  const orphanDirectoryCheck = await request(app).get("/v1/admin/users").set(auth(admin));
  assert.equal(orphanDirectoryCheck.status, 200);
  const orphanEntry = orphanDirectoryCheck.body.users.find((user: { uid: string }) => user.uid === orphanUid);
  assert.ok(orphanEntry, "orphaned Firestore profiles remain visible for administrator reconciliation");
  assert.equal(orphanEntry.email, null);
  assert.equal(orphanEntry.emailVerified, false);
  assert.equal(orphanEntry.disabled, true);

  await adminDb.collection("category_proposals").doc(`proposal_${suffix}`).set({
    id: `proposal_${suffix}`, name: "Authorization test category",
    description: "A proposal fixture for role authorization checks.", status: "PENDING",
    proposedBy: participant.uid, createdAt: new Date(),
  });

  const ownProposalBatch = adminDb.batch();
  const ownProposalIds = Array.from({ length: 104 }, (_, index) => `own_proposal_${suffix}_${String(index).padStart(3, "0")}`);
  ownProposalIds.forEach((id, index) => ownProposalBatch.set(adminDb.collection("category_proposals").doc(id), {
    id, name: `Own proposal ${index}`, description: "A paginated member category proposal fixture.",
    status: "PENDING", proposedBy: participant.uid, createdAt: new Date(Date.now() + index),
  }));
  await ownProposalBatch.commit();
  const myProposalIds = [`proposal_${suffix}`, ...ownProposalIds];
  const myProposalPageOne = await request(app).get("/v1/admin/categories/proposals/mine")
    .query({ limit: 50 }).set(auth(participant));
  assert.equal(myProposalPageOne.status, 200, JSON.stringify(myProposalPageOne.body));
  assert.equal(myProposalPageOne.body.proposals.length, 50);
  assert.ok(myProposalPageOne.body.nextCursor);
  const myProposalPageTwo = await request(app).get("/v1/admin/categories/proposals/mine")
    .query({ limit: 50, cursor: myProposalPageOne.body.nextCursor }).set(auth(participant));
  assert.equal(myProposalPageTwo.status, 200, JSON.stringify(myProposalPageTwo.body));
  assert.equal(myProposalPageTwo.body.proposals.length, 50);
  assert.ok(myProposalPageTwo.body.nextCursor);
  const myProposalPageThree = await request(app).get("/v1/admin/categories/proposals/mine")
    .query({ limit: 50, cursor: myProposalPageTwo.body.nextCursor }).set(auth(participant));
  assert.equal(myProposalPageThree.status, 200, JSON.stringify(myProposalPageThree.body));
  assert.equal(myProposalPageThree.body.proposals.length, 5);
  assert.equal(myProposalPageThree.body.nextCursor, null);
  const returnedProposalIds = [...myProposalPageOne.body.proposals, ...myProposalPageTwo.body.proposals, ...myProposalPageThree.body.proposals]
    .map((proposal: { id: string }) => proposal.id);
  assert.equal(returnedProposalIds.length, 105);
  assert.equal(new Set(returnedProposalIds).size, 105);
  assert.deepEqual(new Set(returnedProposalIds), new Set(myProposalIds));
  assert.equal((await request(app).get("/v1/admin/categories/proposals/mine")
    .query({ cursor: "missing_proposal_cursor" }).set(auth(participant))).status, 400);
  assert.equal((await request(app).get("/v1/admin/categories/proposals/mine")
    .query({ cursor: myProposalPageOne.body.nextCursor }).set(auth(otherParticipant))).status, 400);
  await adminDb.collection("categories").doc(`cat_authz_${suffix}`).set({
    id: `cat_authz_${suffix}`, name: "Authorization test", moderationStatus: "APPROVED",
  });

  const questionBankIds = ["question_bank_page_a_" + suffix, "question_bank_page_b_" + suffix, "question_bank_page_c_" + suffix];
  await Promise.all(questionBankIds.map((id, index) => adminDb.collection("question_bank").doc(id).set({
    id, prompt: "Authorization fixture question " + index + " with a sufficiently clear prompt?",
    options: ["Option A", "Option B", "Option C", "Option D"], difficulty: "INTERMEDIATE",
    categoryId: "cat_authz_" + suffix, categoryName: "Authorization test", topicTag: "Testing",
    sourceReference: "Authorization fixture source", status: "PENDING_REVIEW",
    createdBy: participant.uid, createdByName: "Participant", updatedAt: new Date(Date.now() + index),
  })));
  const participantBulkReview = await request(app).post("/v1/question-bank/bulk-review")
    .set(auth(participant)).send({ questionIds: questionBankIds, decision: "APPROVED", note: "Bulk review authorization fixture." });
  assert.equal(participantBulkReview.status, 403);
  const invalidBulk = await request(app).post("/v1/question-bank/bulk-review")
    .set(auth(moderator)).send({ questionIds: [...questionBankIds, "missing_question"], decision: "APPROVED", note: "Atomic bulk review fixture." });
  assert.equal(invalidBulk.status, 409);
  const unchangedAfterConflict = await adminDb.collection("question_bank").doc(questionBankIds[0]!).get();
  assert.equal(unchangedAfterConflict.data()?.status, "PENDING_REVIEW");
  const moderatorBulkReview = await request(app).post("/v1/question-bank/bulk-review")
    .set(auth(moderator)).send({ questionIds: questionBankIds, decision: "APPROVED", note: "Reviewed against the approved source." });
  assert.equal(moderatorBulkReview.status, 200);
  assert.equal(moderatorBulkReview.body.reviewedCount, 3);
  const reviewedQuestionDocs = await Promise.all(questionBankIds.map((id) => adminDb.collection("question_bank").doc(id).get()));
  assert.deepEqual(reviewedQuestionDocs.map((doc) => doc.data()?.status), ["APPROVED", "APPROVED", "APPROVED"]);
  const bulkAudit = await adminDb.collection("audit_logs").where("actorId", "==", moderator.uid).get();
  assert.equal(bulkAudit.docs.filter((entry) => questionBankIds.includes(String(entry.data().targetId))).length, 3);

  const pageQuestionIds = Array.from({ length: 30 }, (_, index) => "question_bank_cursor_" + suffix + "_" + index);
  await Promise.all(pageQuestionIds.map((id, index) => adminDb.collection("question_bank").doc(id).set({
    id, prompt: "Cursor pagination fixture question " + index + " with a clear prompt?",
    options: ["Option A", "Option B", "Option C", "Option D"], difficulty: "INTERMEDIATE",
    categoryId: "cat_authz_" + suffix, categoryName: "Authorization test", topicTag: "Pagination",
    sourceReference: "Pagination fixture source", status: "APPROVED", createdBy: participant.uid,
    createdByName: "Participant", updatedAt: new Date(Date.now() + index),
  })));
  const firstQuestionPage = await request(app).get("/v1/question-bank").query({ status: "APPROVED", categoryId: "cat_authz_" + suffix }).set(auth(moderator));
  assert.equal(firstQuestionPage.status, 200);
  assert.equal(firstQuestionPage.body.questions.length, 25);
  assert.ok(firstQuestionPage.body.nextCursor);
  const secondQuestionPage = await request(app).get("/v1/question-bank").query({ status: "APPROVED", categoryId: "cat_authz_" + suffix, cursor: firstQuestionPage.body.nextCursor }).set(auth(moderator));
  assert.equal(secondQuestionPage.status, 200);
  assert.equal(secondQuestionPage.body.questions.length, 8);
  const firstPageIds = new Set(firstQuestionPage.body.questions.map((item: { id: string }) => item.id));
  assert.equal(secondQuestionPage.body.questions.some((item: { id: string }) => firstPageIds.has(item.id)), false);
  assert.equal(secondQuestionPage.body.nextCursor, null);
  const invalidQuestionCursor = await request(app).get("/v1/question-bank").query({ cursor: "not-a-valid-cursor" }).set(auth(moderator));
  assert.equal(invalidQuestionCursor.status, 400);

  const adminOnly = await Promise.all([
    request(app).get("/v1/admin/users").set(auth(participant)),
    request(app).get("/v1/admin/users").set(auth(reviewer)),
    request(app).get("/v1/admin/users").set(auth(moderator)),
    request(app).get("/v1/admin/users").set(auth(admin)),
  ]);
  assert.deepEqual(adminOnly.map((response) => response.status), [403, 403, 403, 200]);
  const progressionAdminMatrix = await Promise.all([
    request(app).get("/v1/progression/admin/rulesets").set(auth(participant)),
    request(app).get("/v1/progression/admin/rulesets").set(auth(moderator)),
    request(app).get("/v1/progression/admin/rulesets").set(auth(admin)),
  ]);
  assert.deepEqual(progressionAdminMatrix.map((response) => response.status), [403, 403, 200]);
  const draftRuleset = await request(app).post("/v1/progression/admin/rulesets").set(auth(admin)).send({
    name: "Emulator progression rules",
    version: `authz_${suffix}`,
    pointsByEvent: { QUIZ_COMPLETED: 5, QUIZ_WON: 10 },
    caps: { perQuizPoints: 10, dailyPoints: 10 },
    levels: [{ level: 1, title: "Starter", pointsRequired: 0 }, { level: 2, title: "Contributor", pointsRequired: 100 }],
    milestones: [
      { id: `first_quiz_${suffix}`, title: "First quiz", description: "Complete one eligible quiz.", event: "QUIZZES_COMPLETED", threshold: 1 },
      { id: `first_win_${suffix}`, title: "First win", description: "Win one eligible quiz.", event: "QUIZZES_WON", threshold: 1 },
    ],
  });
  assert.equal(draftRuleset.status, 201);
  const activate = await request(app).post(`/v1/progression/admin/rulesets/${draftRuleset.body.id}/activate`).set(auth(admin)).send({ confirm: true, reason: "Approved after reviewing the complete progression rules." });
  assert.equal(activate.status, 200);
  const activationAuditBeforeRetry = await adminDb.collection("audit_logs").where("targetId", "==", draftRuleset.body.id).get();
  const activationRetry = await request(app).post(`/v1/progression/admin/rulesets/${draftRuleset.body.id}/activate`).set(auth(admin)).send({ confirm: true, reason: "Retry the unchanged active progression ruleset." });
  assert.equal(activationRetry.status, 200);
  assert.equal(activationRetry.body.alreadyApplied, true);
  const activationAuditAfterRetry = await adminDb.collection("audit_logs").where("targetId", "==", draftRuleset.body.id).get();
  assert.equal(activationAuditAfterRetry.size, activationAuditBeforeRetry.size);
  const progressionQuizId = `quiz_progression_${suffix}`;
  await adminDb.collection("quizzes").doc(progressionQuizId).set({ id: progressionQuizId, status: "RESULTS_FINALIZED", moderatorId: moderator.uid });
  await adminDb.collection("leaderboards").doc(progressionQuizId).set({ id: progressionQuizId, quizId: progressionQuizId, status: "FINALIZED" });
  await adminDb.collection("leaderboards").doc(progressionQuizId).collection("entries").doc("attempt_participant").set({
    userId: participant.uid, userName: "Participant", rank: 1, score: 100, completionStatus: "VERIFIED",
  });
  const processDenied = await request(app).post(`/v1/progression/admin/process-quiz/${progressionQuizId}`).set(auth(participant)).send({});
  assert.equal(processDenied.status, 403);
  const processProgression = await request(app).post(`/v1/progression/admin/process-quiz/${progressionQuizId}`).set(auth(moderator)).send({});
  assert.equal(processProgression.status, 200);
  assert.equal(processProgression.body.processed, 1);
  const progressionAccount = await adminDb.collection("progression_accounts").doc(participant.uid).get();
  assert.equal(progressionAccount.data()?.totalPoints, 10);
  const dailyAwardTotal = await adminDb.collection("progression_daily_totals").where("uid", "==", participant.uid).get();
  assert.equal(dailyAwardTotal.docs[0]?.data().pointsAwarded, 10);
  assert.equal(progressionAccount.data()?.quizzesCompleted, 1);
  assert.equal(progressionAccount.data()?.quizzesWon, 1);
  const earnedMilestones = await adminDb.collection("progression_milestones").where("uid", "==", participant.uid).get();
  assert.equal(earnedMilestones.size, 2);
  const participantProgression = await request(app).get("/v1/progression/me").set(auth(participant));
  assert.equal(participantProgression.status, 200);
  assert.equal(participantProgression.body.enabled, true);
  assert.equal(participantProgression.body.totalPoints, 10);
  assert.equal(participantProgression.body.level.level, 1);
  assert.equal(participantProgression.body.milestones.length, 2);


  const accountInspectionDenied = await request(app).get(`/v1/progression/admin/accounts/${participant.uid}`).set(auth(participant));
  assert.equal(accountInspectionDenied.status, 403);
  const accountInspection = await request(app).get(`/v1/progression/admin/accounts/${participant.uid}`).set(auth(admin));
  assert.equal(accountInspection.status, 200);
  const adjustmentPath = `/v1/progression/admin/accounts/${participant.uid}/adjustments`;
  const adjustment = await request(app).post(adjustmentPath).set(auth(admin)).set("Idempotency-Key", `adjust_${suffix}`).send({ pointsDelta: 3, reason: "Verified administrative correction." });
  assert.equal(adjustment.status, 200);
  assert.equal(adjustment.body.alreadyApplied, false);
  const adjustmentRetry = await request(app).post(adjustmentPath).set(auth(admin)).set("Idempotency-Key", `adjust_${suffix}`).send({ pointsDelta: 3, reason: "Verified administrative correction." });
  assert.equal(adjustmentRetry.status, 200);
  assert.equal(adjustmentRetry.body.alreadyApplied, true);
  const adjustmentConflict = await request(app).post(adjustmentPath).set(auth(admin)).set("Idempotency-Key", `adjust_${suffix}`).send({ pointsDelta: 4, reason: "Different correction requested." });
  assert.equal(adjustmentConflict.status, 409);
  const adjustedAccount = await adminDb.collection("progression_accounts").doc(participant.uid).get();
  assert.equal(adjustedAccount.data()?.totalPoints, 13);
  const disableProgression = await request(app).post("/v1/progression/admin/disable").set(auth(admin)).send({ confirm: true, reason: "Pause progression while reviewing award configuration." });
  assert.equal(disableProgression.status, 200);
  const disableRetry = await request(app).post("/v1/progression/admin/disable").set(auth(admin)).send({ confirm: true, reason: "Retry the already completed progression pause." });
  assert.equal(disableRetry.status, 200);
  assert.equal(disableRetry.body.alreadyApplied, true);
  const disabledProgression = await request(app).get("/v1/progression/me").set(auth(participant));
  assert.equal(disabledProgression.body.enabled, false);
  const reenableDenied = await request(app).post("/v1/progression/admin/enable").set(auth(participant)).send({ confirm: true });
  assert.equal(reenableDenied.status, 403);
  const reenableProgression = await request(app).post("/v1/progression/admin/enable").set(auth(admin)).send({ confirm: true, reason: "Resume progression after the award configuration review." });
  assert.equal(reenableProgression.status, 200);
  const reenableRetry = await request(app).post("/v1/progression/admin/enable").set(auth(admin)).send({ confirm: true, reason: "Retry the already enabled progression state." });
  assert.equal(reenableRetry.status, 200);
  assert.equal(reenableRetry.body.alreadyApplied, true);
  const enabledProgression = await request(app).get("/v1/progression/me").set(auth(participant));
  assert.equal(enabledProgression.body.enabled, true);

  const repeatProgression = await request(app).post(`/v1/progression/admin/process-quiz/${progressionQuizId}`).set(auth(moderator)).send({});
  assert.equal(repeatProgression.status, 200);
  assert.equal(repeatProgression.body.processed, 0);
  assert.equal(repeatProgression.body.alreadyProcessed, 1);
  const stableProgressionAccount = await adminDb.collection("progression_accounts").doc(participant.uid).get();
  assert.equal(stableProgressionAccount.data()?.totalPoints, 13);

  const participantLedger = await adminDb.collection("progression_ledger").where("uid", "==", participant.uid).get();
  const completionAward = participantLedger.docs.find((entry) => entry.data().event === "QUIZ_COMPLETED");
  assert.ok(completionAward, "the finalized quiz should create a completion award");
  const reversalPath = `/v1/progression/admin/ledger/${completionAward.id}/reversal`;
  const reversalDenied = await request(app).post(reversalPath).set(auth(participant)).set("Idempotency-Key", `reverse_${suffix}`).send({ reason: "Correct a verified quiz result." });
  assert.equal(reversalDenied.status, 403);
  const reversal = await request(app).post(reversalPath).set(auth(admin)).set("Idempotency-Key", `reverse_${suffix}`).send({ reason: "Correct a verified quiz result." });
  assert.equal(reversal.status, 200);
  assert.equal(reversal.body.alreadyApplied, false);
  const reversalRetry = await request(app).post(reversalPath).set(auth(admin)).set("Idempotency-Key", `reverse_${suffix}`).send({ reason: "Correct a verified quiz result." });
  assert.equal(reversalRetry.status, 200);
  assert.equal(reversalRetry.body.alreadyApplied, true);
  const reversalConflict = await request(app).post(reversalPath).set(auth(admin)).set("Idempotency-Key", `other_reverse_${suffix}`).send({ reason: "A different correction reason." });
  assert.equal(reversalConflict.status, 409);
  const reversalEntry = await adminDb.collection("progression_ledger").doc(`reversal_${completionAward.id}`).get();
  assert.equal(reversalEntry.data()?.pointsDelta, -5);
  assert.equal(reversalEntry.data()?.reversalOf, completionAward.id);
  const reversedAccount = await adminDb.collection("progression_accounts").doc(participant.uid).get();
  assert.equal(reversedAccount.data()?.totalPoints, 8);
  assert.equal(reversedAccount.data()?.quizzesCompleted, 0);
  assert.equal(reversedAccount.data()?.quizzesWon, 1);
  const revokedMilestone = await adminDb.collection("progression_milestones").doc(`${participant.uid}_first_quiz_${suffix}`).get();
  assert.equal(revokedMilestone.data()?.status, "REVOKED");
  const progressionAfterReversal = await request(app).get("/v1/progression/me").set(auth(participant));
  assert.equal(progressionAfterReversal.status, 200);
  assert.equal(progressionAfterReversal.body.quizzesCompleted, 0);
  assert.equal(progressionAfterReversal.body.milestones.some((item: { id: string }) => item.id === `first_quiz_${suffix}`), false);


  const adminRecordsMatrix = await Promise.all([
    request(app).get("/v1/admin/transactions").set(auth(participant)),
    request(app).get("/v1/admin/transactions").set(auth(moderator)),
    request(app).get("/v1/admin/transactions").set(auth(admin)),
    request(app).get("/v1/admin/audit-history").set(auth(participant)),
    request(app).get("/v1/admin/audit-history").set(auth(moderator)),
    request(app).get("/v1/admin/audit-history").set(auth(admin)),
  ]);
  assert.deepEqual(adminRecordsMatrix.map((response) => response.status), [403, 403, 200, 403, 403, 200]);
  const unverifiedAdminResponse = await request(app).get("/v1/admin/users").set(auth(unverified));
  assert.equal(unverifiedAdminResponse.status, 403);
  assert.equal(unverifiedAdminResponse.body.error.code, "EMAIL_VERIFICATION_REQUIRED");

  const moderatorOrAdmin = await Promise.all([
    request(app).get("/v1/admin/categories/proposals").set(auth(participant)),
    request(app).get("/v1/admin/categories/proposals").set(auth(reviewer)),
    request(app).get("/v1/admin/categories/proposals").set(auth(moderator)),
    request(app).get("/v1/admin/categories/proposals").set(auth(admin)),
  ]);
  assert.deepEqual(moderatorOrAdmin.map((response) => response.status), [403, 403, 200, 200]);

  const proposalSubmission = await request(app)
    .post("/v1/admin/categories/proposals")
    .set(auth(participant))
    .send({ name: `Member proposal ${suffix}`, description: "A valid category proposal submitted by an ordinary member." });
  assert.equal(proposalSubmission.status, 201);
  const categoryDecisionDenied = await request(app).patch(`/v1/admin/categories/proposals/${proposalSubmission.body.proposal.id}`)
    .set(auth(reviewer)).send({ decision: "APPROVED", note: "Reviewer is not a global moderator." });
  assert.equal(categoryDecisionDenied.status, 403);
  const categoryDecisionMissingNote = await request(app).patch(`/v1/admin/categories/proposals/${proposalSubmission.body.proposal.id}`)
    .set(auth(moderator)).send({ decision: "REJECTED", note: " " });
  assert.equal(categoryDecisionMissingNote.status, 400);
  assert.equal(categoryDecisionMissingNote.body.error.code, "MODERATION_NOTE_REQUIRED");
  const categoryDecisionAllowed = await request(app).patch(`/v1/admin/categories/proposals/proposal_${suffix}`)
    .set(auth(moderator)).send({ decision: "APPROVED", note: "Moderator decision fixture." });
  assert.equal(categoryDecisionAllowed.status, 200);

  await seedQuiz(`quiz_private_${suffix}`, assignedReviewer.uid, assignedModerator.uid, "APPROVED", true, "PRIVATE");
  const privateReadMatrix = await Promise.all([
    request(app).get(`/v1/quizzes/quiz_private_${suffix}`).set(auth(participant)),
    request(app).get(`/v1/quizzes/quiz_private_${suffix}`).set(auth(reviewer)),
    request(app).get(`/v1/quizzes/quiz_private_${suffix}`).set(auth(moderator)),
    request(app).get(`/v1/quizzes/quiz_private_${suffix}`).set(auth(assignedReviewer)),
    request(app).get(`/v1/quizzes/quiz_private_${suffix}`).set(auth(assignedModerator)),
    request(app).get(`/v1/quizzes/quiz_private_${suffix}`).set(auth(admin)),
  ]);
  assert.deepEqual(privateReadMatrix.map((response) => response.status), [404, 404, 200, 200, 200, 200]);
  assert.equal(privateReadMatrix[2].body.questions.length, 0);
  assert.equal(privateReadMatrix[2].body.answerKeys.length, 0);
  assert.equal(privateReadMatrix[3].body.questions.length, 1);
  assert.equal(privateReadMatrix[3].body.answerKeys.length, 1);
  assert.equal(privateReadMatrix[4].body.questions.length, 0);
  assert.equal(privateReadMatrix[4].body.answerKeys.length, 0);
  assert.equal(privateReadMatrix[5].body.answerKeys.length, 1);
  const moderatorWorkspace = await request(app).get("/v1/quizzes/mine").set(auth(moderator));
  assert.equal(moderatorWorkspace.status, 200);
  assert.ok(moderatorWorkspace.body.quizzes.some((quiz: { id: string }) => quiz.id === `quiz_private_${suffix}`));
  assert.equal(moderatorWorkspace.body.answerKeysByQuiz[`quiz_private_${suffix}`], undefined);

  const workspaceOwner = await createActor("workspaceowner");
  const workspaceBatch = adminDb.batch();
  const workspaceQuizIds = Array.from({ length: 55 }, (_, index) => `workspace_${suffix}_${String(index).padStart(2, "0")}`);
  workspaceQuizIds.forEach((id, index) => workspaceBatch.set(adminDb.collection("quizzes").doc(id), {
    id, title: `Workspace pagination ${index}`, creatorId: workspaceOwner.uid,
    status: "COMPLETED", visibility: "PUBLIC", createdAtMs: 1_000 + index, updatedAtMs: 1_000 + index,
  }));
  await workspaceBatch.commit();

  const workspacePageOne = await request(app).get("/v1/quizzes/mine").query({ limit: 25 }).set(auth(workspaceOwner));
  assert.equal(workspacePageOne.status, 200, JSON.stringify(workspacePageOne.body));
  assert.equal(workspacePageOne.body.quizzes.length, 25);
  assert.ok(workspacePageOne.body.nextCursor);
  const workspacePageTwo = await request(app).get("/v1/quizzes/mine")
    .query({ limit: 25, cursor: workspacePageOne.body.nextCursor }).set(auth(workspaceOwner));
  assert.equal(workspacePageTwo.status, 200, JSON.stringify(workspacePageTwo.body));
  assert.equal(workspacePageTwo.body.quizzes.length, 25);
  assert.ok(workspacePageTwo.body.nextCursor);
  const workspacePageThree = await request(app).get("/v1/quizzes/mine")
    .query({ limit: 25, cursor: workspacePageTwo.body.nextCursor }).set(auth(workspaceOwner));
  assert.equal(workspacePageThree.status, 200, JSON.stringify(workspacePageThree.body));
  assert.equal(workspacePageThree.body.quizzes.length, 5);
  assert.equal(workspacePageThree.body.nextCursor, null);
  const pagedWorkspaceIds = [...workspacePageOne.body.quizzes, ...workspacePageTwo.body.quizzes, ...workspacePageThree.body.quizzes]
    .map((quiz: { id: string }) => quiz.id);
  assert.equal(pagedWorkspaceIds.length, 55);
  assert.equal(new Set(pagedWorkspaceIds).size, 55);
  assert.deepEqual(new Set(pagedWorkspaceIds), new Set(workspaceQuizIds));
  assert.equal((await request(app).get("/v1/quizzes/mine").query({ limit: 0 }).set(auth(workspaceOwner))).status, 400);
  assert.equal((await request(app).get("/v1/quizzes/mine").query({ limit: 101 }).set(auth(workspaceOwner))).status, 400);
  assert.equal((await request(app).get("/v1/quizzes/mine").query({ cursor: "not-a-valid-cursor" }).set(auth(workspaceOwner))).status, 400);
  assert.equal((await request(app).get("/v1/quizzes/mine").query({ cursor: workspacePageOne.body.nextCursor }).set(auth(participant))).status, 400);

  const registeredQuizId = `registered_quiz_${suffix}_0`;
  await adminDb.collection("quizzes").doc(registeredQuizId).set({
    id: registeredQuizId,
    title: "Registered challenge outside discovery",
    description: "A safe dashboard summary fixture.",
    categoryId: "category_fixture",
    categoryName: "Test category",
    difficulty: "INTERMEDIATE",
    visibility: "PRIVATE",
    status: "REGISTRATION_OPEN",
    inviteCode: "must-never-leak",
    creatorId: workspaceOwner.uid,
    creatorName: "Workspace owner",
    reviewerId: "reviewer_fixture",
    reviewerName: "Reviewer",
    startTimeMs: 10_000,
    registrationDeadlineMs: 9_000,
    questionTimerSeconds: 8,
    entryFeeMinor: 0,
    currency: "NGN",
    questionCount: 4,
    registeredCount: 1,
    learningCourseIds: ["course_fixture"],
    learningLessonIds: ["lesson_fixture"],
    learningTopicIds: ["topic_fixture"],
    createdAtMs: 1_000,
    updatedAtMs: 2_000,
    internalModerationNote: "must-never-leak",
  });
  const registrationBatch = adminDb.batch();
  const registrationIds = Array.from({ length: 55 }, (_, index) => `workspace_registration_${suffix}_${String(index).padStart(2, "0")}`);
  registrationIds.forEach((id, index) => registrationBatch.set(adminDb.collection("quiz_registrations").doc(id), {
    id, userId: workspaceOwner.uid, quizId: index === 0 ? registeredQuizId : `registered_quiz_${index}`,
    paymentStatus: "FREE", createdAt: new Date(1_000 + index),
  }));
  await registrationBatch.commit();
  const registrationPageOne = await request(app).get("/v1/registrations/mine").query({ limit: 25 }).set(auth(workspaceOwner));
  assert.equal(registrationPageOne.status, 200, JSON.stringify(registrationPageOne.body));
  assert.equal(registrationPageOne.body.registrations.length, 25);
  assert.ok(registrationPageOne.body.nextCursor);
  const registeredFixture = registrationPageOne.body.registrations.find(
    (registration: { quizId: string }) => registration.quizId === registeredQuizId,
  );
  assert.equal(registeredFixture?.quiz?.title, "Registered challenge outside discovery");
  assert.deepEqual(registeredFixture?.quiz?.learningCourseIds, ["course_fixture"]);
  assert.equal("inviteCode" in (registeredFixture?.quiz ?? {}), false);
  assert.equal("internalModerationNote" in (registeredFixture?.quiz ?? {}), false);
  const registrationPageTwo = await request(app).get("/v1/registrations/mine")
    .query({ limit: 25, cursor: registrationPageOne.body.nextCursor }).set(auth(workspaceOwner));
  assert.equal(registrationPageTwo.status, 200, JSON.stringify(registrationPageTwo.body));
  assert.equal(registrationPageTwo.body.registrations.length, 25);
  assert.ok(registrationPageTwo.body.nextCursor);
  const registrationPageThree = await request(app).get("/v1/registrations/mine")
    .query({ limit: 25, cursor: registrationPageTwo.body.nextCursor }).set(auth(workspaceOwner));
  assert.equal(registrationPageThree.status, 200, JSON.stringify(registrationPageThree.body));
  assert.equal(registrationPageThree.body.registrations.length, 5);
  assert.equal(registrationPageThree.body.nextCursor, null);
  const returnedRegistrationIds = [...registrationPageOne.body.registrations, ...registrationPageTwo.body.registrations, ...registrationPageThree.body.registrations]
    .map((registration: { id: string }) => registration.id);
  assert.equal(returnedRegistrationIds.length, 55);
  assert.equal(new Set(returnedRegistrationIds).size, 55);
  assert.deepEqual(new Set(returnedRegistrationIds), new Set(registrationIds));
  assert.equal((await request(app).get("/v1/registrations/mine")
    .query({ cursor: registrationPageOne.body.nextCursor }).set(auth(participant))).status, 400);

  await seedQuiz(`quiz_review_${suffix}`, assignedReviewer.uid, assignedModerator.uid, "SUBMITTED_FOR_REVIEW");
  const reviewMatrix = await Promise.all([
    request(app).post(`/v1/quizzes/quiz_review_${suffix}/review`).set(auth(participant)).send({ decision: "APPROVED", note: "Reviewed for role matrix.", expectedRevision: 1 }),
    request(app).post(`/v1/quizzes/quiz_review_${suffix}/review`).set(auth(reviewer)).send({ decision: "APPROVED", note: "Reviewed for role matrix.", expectedRevision: 1 }),
    request(app).post(`/v1/quizzes/quiz_review_${suffix}/review`).set(auth(moderator)).send({ decision: "APPROVED", note: "Reviewed for role matrix.", expectedRevision: 1 }),
    request(app).post(`/v1/quizzes/quiz_review_${suffix}/review`).set(auth(admin)).send({ decision: "APPROVED", note: "Admin cannot replace independent review." }),
    request(app).post(`/v1/quizzes/quiz_review_${suffix}/review`).set(auth(assignedReviewer)).send({ decision: "APPROVED", note: "Reviewed for role matrix.", expectedRevision: 1 }),
  ]);
  assert.deepEqual(reviewMatrix.map((response) => response.status), [403, 403, 403, 403, 200]);

  await seedQuiz(`quiz_assigned_mod_${suffix}`, assignedReviewer.uid, assignedModerator.uid, "APPROVED", true);
  await seedQuiz(`quiz_global_mod_${suffix}`, assignedReviewer.uid, assignedModerator.uid, "APPROVED", true);
  await seedQuiz(`quiz_admin_mod_${suffix}`, assignedReviewer.uid, assignedModerator.uid, "APPROVED", true);
  const secondPublishingApprovalMatrix = await Promise.all([
    request(app).post(`/v1/quizzes/quiz_assigned_mod_${suffix}/moderation`).set(auth(participant)).send({ decision: "APPROVED", note: "No second approval stage." }),
    request(app).post(`/v1/quizzes/quiz_assigned_mod_${suffix}/moderation`).set(auth(reviewer)).send({ decision: "APPROVED", note: "No second approval stage." }),
    request(app).post(`/v1/quizzes/quiz_assigned_mod_${suffix}/moderation`).set(auth(assignedModerator)).send({ decision: "APPROVED", note: "No second approval stage." }),
    request(app).post(`/v1/quizzes/quiz_global_mod_${suffix}/moderation`).set(auth(moderator)).send({ decision: "APPROVED", note: "No second approval stage." }),
    request(app).post(`/v1/quizzes/quiz_admin_mod_${suffix}/moderation`).set(auth(admin)).send({ decision: "APPROVED", note: "No second approval stage." }),
  ]);
  assert.deepEqual(secondPublishingApprovalMatrix.map((response) => response.status), [400, 400, 400, 400, 400]);

  const platformSuspensionMatrix = await Promise.all([
    request(app).post(`/v1/quizzes/quiz_assigned_mod_${suffix}/moderation`).set(auth(participant)).send({ decision: "SUSPENDED", note: "Participant cannot suspend." }),
    request(app).post(`/v1/quizzes/quiz_assigned_mod_${suffix}/moderation`).set(auth(reviewer)).send({ decision: "SUSPENDED", note: "Reviewer cannot suspend." }),
    request(app).post(`/v1/quizzes/quiz_assigned_mod_${suffix}/moderation`).set(auth(assignedModerator)).send({ decision: "SUSPENDED", note: "Legacy assignment is not a platform role." }),
    request(app).post(`/v1/quizzes/quiz_assigned_mod_${suffix}/moderation`).set(auth(moderator)).send({ decision: "SUSPENDED", note: "Platform safety suspension." }),
    request(app).post(`/v1/quizzes/quiz_admin_mod_${suffix}/moderation`).set(auth(admin)).send({ decision: "SUSPENDED", note: "Administrator safety suspension." }),
  ]);
  assert.deepEqual(platformSuspensionMatrix.map((response) => response.status), [403, 403, 403, 200, 200]);

  const resultReviewMatrix = await Promise.all([
    request(app).get(`/v1/results/quizzes/quiz_assigned_mod_${suffix}/review`).set(auth(participant)),
    request(app).get(`/v1/results/quizzes/quiz_assigned_mod_${suffix}/review`).set(auth(reviewer)),
    request(app).get(`/v1/results/quizzes/quiz_assigned_mod_${suffix}/review`).set(auth(assignedReviewer)),
    request(app).get(`/v1/results/quizzes/quiz_assigned_mod_${suffix}/review`).set(auth(moderator)),
    request(app).get(`/v1/results/quizzes/quiz_assigned_mod_${suffix}/review`).set(auth(admin)),
    request(app).get(`/v1/results/quizzes/quiz_assigned_mod_${suffix}/review`).set(auth(assignedModerator)),
  ]);
  assert.deepEqual(resultReviewMatrix.map((response) => response.status), [403, 403, 403, 200, 200, 403]);

  const adminSuspensionBlocked = await request(app).patch(`/v1/admin/users/${secondAdmin.uid}/suspension`)
    .set(auth(admin)).send({ suspended: true, reason: "Admin suspension attempt." });
  assert.equal(adminSuspensionBlocked.status, 409);

  const demoteSecondAdmin = await request(app).patch(`/v1/admin/users/${secondAdmin.uid}/roles`)
    .set(auth(admin)).send({ roles: ["MODERATOR"], reason: "Align access with current governance duties." });
  assert.equal(demoteSecondAdmin.status, 200);
  const demotedAdminRecord = await adminAuth.getUser(secondAdmin.uid);
  assert.deepEqual(demotedAdminRecord.customClaims?.roles, ["MODERATOR"]);
  assert.equal(demotedAdminRecord.customClaims?.admin, false);
  const demotedAdminToken = await signIn(secondAdmin.email, secondAdmin.password);
  const demotedAdminIdentity = await request(app).get("/v1/me").set({ Authorization: `Bearer ${demotedAdminToken}` });
  assert.equal(demotedAdminIdentity.status, 200);
  assert.equal(demotedAdminIdentity.body.admin, false);
  assert.deepEqual(demotedAdminIdentity.body.roles, ["MODERATOR"]);
  const demotedAdminAccess = await request(app).get("/v1/admin/users").set({ Authorization: `Bearer ${demotedAdminToken}` });
  assert.equal(demotedAdminAccess.status, 403);

  const unverifiedPromotion = await request(app).patch(`/v1/admin/users/${unverified.uid}/roles`)
    .set(auth(admin)).send({ roles: ["REVIEWER"], reason: "Assign independent question review duties." });
  assert.equal(unverifiedPromotion.status, 422);

  const forbiddenRoleChange = await request(app).patch(`/v1/admin/users/${target.uid}/roles`)
    .set(auth(moderator)).send({ roles: ["REVIEWER"], reason: "Assign independent question review duties." });
  assert.equal(forbiddenRoleChange.status, 403);

  const promote = await request(app).patch(`/v1/admin/users/${target.uid}/roles`)
    .set(auth(admin)).send({ roles: ["REVIEWER", "MODERATOR", "ADMIN"], reason: "Grant platform governance responsibilities." });
  assert.equal(promote.status, 200);
  const persistentAssignment = await adminDb.collection("role_assignments").doc(target.uid).get();
  assert.deepEqual(persistentAssignment.data()?.roles, ["REVIEWER", "MODERATOR", "ADMIN"]);
  const roleAudit = await adminDb.collection("audit_logs").where("targetId", "==", target.uid).get();
  assert.ok(roleAudit.docs.some((entry) => entry.data().action === "USER_ROLES_UPDATED"));
  const roleAuditCount = roleAudit.size;
  const repeatedPromotion = await request(app).patch(`/v1/admin/users/${target.uid}/roles`)
    .set(auth(admin)).send({ roles: ["REVIEWER", "MODERATOR", "ADMIN"], reason: "Repeat the already active role assignment." });
  assert.equal(repeatedPromotion.status, 200);
  assert.equal(repeatedPromotion.body.alreadyApplied, true);
  const roleAuditAfterRetry = await adminDb.collection("audit_logs").where("targetId", "==", target.uid).get();
  assert.equal(roleAuditAfterRetry.size, roleAuditCount, "repeating an unchanged role assignment must not create duplicate audit actions");
  let targetRecord = await adminAuth.getUser(target.uid);
  assert.deepEqual(targetRecord.customClaims?.roles, ["LEGACY", "REVIEWER", "MODERATOR", "ADMIN"]);
  assert.equal(targetRecord.customClaims?.admin, true);
  assert.equal(targetRecord.customClaims?.betaTester, true);

  const staleTokenResponse = await request(app).get("/v1/me").set(auth(target));
  assert.equal(staleTokenResponse.status, 401);

  const promotedToken = await signIn(target.email, target.password);
  const promotedIdentity = await request(app).get("/v1/me").set({ Authorization: `Bearer ${promotedToken}` });
  assert.equal(promotedIdentity.status, 200);
  assert.deepEqual(promotedIdentity.body.roles, ["LEGACY", "REVIEWER", "MODERATOR", "ADMIN"]);
  assert.equal(promotedIdentity.body.admin, true);
  const promotedAdminAccess = await request(app).get("/v1/admin/users").set({ Authorization: `Bearer ${promotedToken}` });
  assert.equal(promotedAdminAccess.status, 200);

  const demoteTarget = await request(app).patch(`/v1/admin/users/${target.uid}/roles`)
    .set(auth(admin)).send({ roles: ["REVIEWER", "MODERATOR"], reason: "Remove administrator access after handover." });
  assert.equal(demoteTarget.status, 200);
  targetRecord = await adminAuth.getUser(target.uid);
  assert.deepEqual(targetRecord.customClaims?.roles, ["LEGACY", "REVIEWER", "MODERATOR"]);
  assert.equal(targetRecord.customClaims?.admin, false);
  const demotedTargetToken = await signIn(target.email, target.password);
  const demotedTargetAccess = await request(app).get("/v1/admin/users").set({ Authorization: `Bearer ${demotedTargetToken}` });
  assert.equal(demotedTargetAccess.status, 403);

  const revoke = await request(app).patch(`/v1/admin/users/${target.uid}/roles`)
    .set(auth(admin)).send({ roles: [], reason: "Revoke privileged access following role review." });
  assert.equal(revoke.status, 200);
  targetRecord = await adminAuth.getUser(target.uid);
  assert.deepEqual(targetRecord.customClaims?.roles, ["LEGACY"]);
  assert.equal(targetRecord.customClaims?.admin, false);
  const revokedToken = await signIn(target.email, target.password);
  const revokedIdentity = await request(app).get("/v1/me").set({ Authorization: `Bearer ${revokedToken}` });
  assert.equal(revokedIdentity.status, 200);
  assert.deepEqual(revokedIdentity.body.roles, ["LEGACY"]);

  const selfRevocation = await request(app).patch(`/v1/admin/users/${admin.uid}/roles`)
    .set(auth(admin)).send({ roles: [], reason: "Revoke privileged access following role review." });
  assert.equal(selfRevocation.status, 400);

  const suspend = await request(app).patch(`/v1/admin/users/${target.uid}/suspension`)
    .set(auth(admin)).send({ suspended: true, reason: "Emulator suspension test." });
  assert.equal(suspend.status, 200);
  const suspendedAccess = await request(app).get("/v1/me").set({ Authorization: `Bearer ${revokedToken}` });
  assert.ok([401, 403].includes(suspendedAccess.status));
  const suspendedProfile = await adminDb.collection("users").doc(target.uid).get();
  assert.equal(suspendedProfile.data()?.suspended, true);

  const suspendedRoleRevocation = await request(app).patch(`/v1/admin/users/${target.uid}/roles`)
    .set(auth(admin)).send({ roles: [], reason: "Revoke privileged access following role review." });
  assert.equal(suspendedRoleRevocation.status, 200, "privileges must remain revocable after suspension");

  const reinstate = await request(app).patch(`/v1/admin/users/${target.uid}/suspension`)
    .set(auth(admin)).send({ suspended: false });
  assert.equal(reinstate.status, 200);
  const reinstatedProfile = await adminDb.collection("users").doc(target.uid).get();
  assert.equal(reinstatedProfile.data()?.suspended, false);
  const reinstatedToken = await signIn(target.email, target.password);
  const reinstatedIdentity = await request(app).get("/v1/me").set({ Authorization: `Bearer ${reinstatedToken}` });
  assert.equal(reinstatedIdentity.status, 200);
  assert.deepEqual(reinstatedIdentity.body.roles, ["LEGACY"]);

  const missingRoleReason = await request(app).patch(`/v1/admin/users/${target.uid}/roles`)
    .set(auth(admin)).send({ roles: ["MODERATOR"] });
  assert.equal(missingRoleReason.status, 400);
  assert.equal(missingRoleReason.body.error.code, "ROLE_CHANGE_REASON_REQUIRED");

  const invalidRole = await request(app).patch(`/v1/admin/users/${target.uid}/roles`)
    .set(auth(admin)).send({ roles: ["SUPERADMIN"] });
  assert.equal(invalidRole.status, 400);
});

test("question taxonomy API is administrator-only, validates hierarchy and audits changes", async () => {
  const participant = await createActor("taxonomy_participant");
  const reviewer = await createActor("taxonomy_reviewer", ["REVIEWER"]);
  const moderator = await createActor("taxonomy_moderator", ["MODERATOR"]);
  const admin = await createActor("taxonomy_admin", ["ADMIN"]);

  const unauthenticated = await request(app).get("/v1/question-taxonomy");
  assert.equal(unauthenticated.status, 401);

  const forbidden = await Promise.all([
    request(app).get("/v1/question-taxonomy").set(auth(participant)),
    request(app).get("/v1/question-taxonomy").set(auth(reviewer)),
    request(app).post("/v1/question-taxonomy").set(auth(moderator)).send({
      id: "taxonomy_forbidden", name: "Forbidden", slug: "forbidden",
      level: "SUBJECT", parentId: null,
    }),
  ]);
  assert.deepEqual(forbidden.map((response) => response.status), [403, 403, 403]);

  const subject = await request(app).post("/v1/question-taxonomy").set(auth(admin)).send({
    id: `subject_${suffix}`, name: "Clinical Pharmacy", slug: "clinical-pharmacy",
    level: "SUBJECT", parentId: null, active: true, sortOrder: 1,
    reason: "Create the approved clinical pharmacy taxonomy subject.",
  });
  assert.equal(subject.status, 201);
  assert.equal(subject.body.node.createdBy, undefined);
  assert.equal(typeof subject.body.node.createdAtMs, "number");

  const topic = await request(app).post("/v1/question-taxonomy").set(auth(admin)).send({
    id: `topic_${suffix}`, name: "Pharmacokinetics", slug: "pharmacokinetics",
    level: "TOPIC", parentId: subject.body.node.id,
    reason: "Add the pharmacokinetics topic under the approved subject.",
  });
  assert.equal(topic.status, 201);

  const invalidParent = await request(app).post("/v1/question-taxonomy").set(auth(admin)).send({
    id: `bad_topic_${suffix}`, name: "Invalid Topic", slug: "invalid-topic",
    level: "TOPIC", parentId: "missing_subject",
    reason: "Validate that a topic cannot use a missing parent subject.",
  });
  assert.equal(invalidParent.status, 422);
  assert.equal(invalidParent.body.error.code, "TAXONOMY_PARENT_NOT_FOUND");

  const forbiddenIdentityMutation = await request(app).patch(`/v1/question-taxonomy/${topic.body.node.id}`)
    .set(auth(admin)).send({ slug: "renamed-topic", reason: "Attempt to change immutable taxonomy identity." });
  assert.equal(forbiddenIdentityMutation.status, 400);

  const updated = await request(app).patch(`/v1/question-taxonomy/${topic.body.node.id}`)
    .set(auth(admin)).send({ description: "Drug absorption, distribution, metabolism and elimination.", sortOrder: 2, reason: "Clarify the pharmacokinetics topic description." });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.node.slug, "pharmacokinetics");
  assert.equal(updated.body.node.sortOrder, 2);

  const inactive = await request(app).patch(`/v1/question-taxonomy/${topic.body.node.id}`)
    .set(auth(admin)).send({ active: false, reason: "Retire this taxonomy topic from active selection." });
  assert.equal(inactive.status, 200);
  const activeList = await request(app).get("/v1/question-taxonomy").set(auth(admin));
  assert.equal(activeList.status, 200);
  assert.equal(activeList.body.nodes.some((node: { id: string }) => node.id === topic.body.node.id), false);
  const fullList = await request(app).get("/v1/question-taxonomy?includeInactive=true").set(auth(admin));
  assert.equal(fullList.body.nodes.some((node: { id: string }) => node.id === topic.body.node.id), true);

  const audit = await adminDb.collection("audit_logs").where("actorId", "==", admin.uid).get();
  assert.equal(audit.docs.filter((entry) => entry.data().action === "QUESTION_TAXONOMY_CREATED").length, 2);
  assert.equal(audit.docs.filter((entry) => entry.data().action === "QUESTION_TAXONOMY_UPDATED").length, 2);
});


test("canonical master-question authoring API is administrator-only and preserves protected version history", async () => {
  const participant = await createActor("master_author_participant");
  const reviewer = await createActor("master_author_reviewer", ["REVIEWER"]);
  const moderator = await createActor("master_author_moderator", ["MODERATOR"]);
  const admin = await createActor("master_author_admin", ["ADMIN"]);

  const subjectId = "mq_subject_" + suffix;
  const topicId = "mq_topic_" + suffix;
  await adminDb.collection("question_taxonomy").doc(subjectId).set({
    id: subjectId, name: "Pharmacy", slug: "pharmacy-" + suffix,
    level: "SUBJECT", parentId: null, active: true, sortOrder: 1, createdAtMs: Date.now(), updatedAtMs: Date.now(),
  });
  await adminDb.collection("question_taxonomy").doc(topicId).set({
    id: topicId, name: "Pharmacology", slug: "pharmacology-" + suffix,
    level: "TOPIC", parentId: subjectId, active: true, sortOrder: 1, createdAtMs: Date.now(), updatedAtMs: Date.now(),
  });

  const draft: CanonicalQuestionDraft = {
    questionType: "SINGLE_CHOICE",
    stem: "During medication reconciliation, which record best identifies a patient's current prescribed medicines?",
    options: [
      { id: "option_a", text: "Current medication list" }, { id: "option_b", text: "Sales invoice" },
      { id: "option_c", text: "Appointment card" }, { id: "option_d", text: "Delivery note" },
    ],
    explanation: "Paracetamol is an analgesic commonly used for mild to moderate pain.",
    difficulty: "FOUNDATIONAL",
    taxonomy: { subjectId, topicId },
    tags: ["analgesics"],
    provenance: { sourceTitle: "Editorial reference", sourceReference: "Chapter 1", rightsState: "ORIGINAL" },
  };
  const payload = { draft, correctOptionIds: ["option_a"], changeSummary: "Initial editorial submission" };

  const denied = await Promise.all([
    request(app).post("/v1/master-questions").set(auth(participant)).send(payload),
    request(app).post("/v1/master-questions").set(auth(reviewer)).send(payload),
    request(app).post("/v1/master-questions").set(auth(moderator)).send(payload),
  ]);
  assert.deepEqual(denied.map((response) => response.status), [403, 403, 403]);

  const invalidExtraField = await request(app).post("/v1/master-questions").set(auth(admin)).send({
    ...payload, reviewState: "APPROVED",
  });
  assert.equal(invalidExtraField.status, 400);

  const created = await request(app).post("/v1/master-questions").set(auth(admin)).send(payload);
  assert.equal(created.status, 201);
  const questionId = created.body.question.id as string;
  assert.equal(created.body.question.version, 1);
  assert.equal(created.body.question.reviewState, "DRAFT");
  assert.equal(created.body.question.publicationState, "UNPUBLISHED");
  assert.equal("correctOptionIds" in created.body.question, false);

  const read = await request(app).get("/v1/master-questions/" + questionId).set(auth(admin));
  assert.equal(read.status, 200);
  assert.equal("correctOptionIds" in read.body.question, false);
  const initialVersions = await request(app).get("/v1/master-questions/" + questionId + "/versions").set(auth(admin));
  assert.equal(initialVersions.status, 200);
  assert.equal(initialVersions.body.versions.length, 1);
  assert.equal("correctOptionIds" in initialVersions.body.versions[0], false);

  const revision = await request(app).post("/v1/master-questions/" + questionId + "/revisions")
    .set(auth(admin)).send({
      expectedVersion: 1,
      draft: { ...draft, explanation: "Paracetamol is an analgesic used for mild to moderate pain." },
      correctOptionIds: ["option_b"],
      changeSummary: "Clarified the explanation for learners",
    });
  assert.equal(revision.status, 201);
  assert.equal(revision.body.question.version, 2);
  assert.equal(revision.body.question.reviewState, "DRAFT");

  const staleRevision = await request(app).post("/v1/master-questions/" + questionId + "/revisions")
    .set(auth(admin)).send({ ...payload, expectedVersion: 1 });
  assert.equal(staleRevision.status, 409);
  assert.equal(staleRevision.body.error.code, "QUESTION_VERSION_CONFLICT");

  const versions = await request(app).get("/v1/master-questions/" + questionId + "/versions").set(auth(admin));
  assert.equal(versions.body.versions.length, 2);
  const originalKey = await adminDb.collection("master_questions").doc(questionId).collection("answer_keys").doc("1").get();
  const revisedKey = await adminDb.collection("master_questions").doc(questionId).collection("answer_keys").doc("2").get();
  assert.deepEqual(originalKey.data()?.correctOptionIds, ["option_a"]);
  assert.deepEqual(revisedKey.data()?.correctOptionIds, ["option_b"]);

  const audit = await adminDb.collection("audit_logs").where("targetId", "==", questionId).get();
  assert.equal(audit.docs.filter((entry) => entry.data().action === "MASTER_QUESTION_CREATED").length, 1);
  assert.equal(audit.docs.filter((entry) => entry.data().action === "MASTER_QUESTION_REVISED").length, 1);
});


test("master-question review is independent, version-bound and publication is administrator-controlled", async () => {
  const participant = await createActor("master_workflow_participant");
  const reviewer = await createActor("master_workflow_reviewer", ["REVIEWER"]);
  const moderatorReviewer = await createActor("master_workflow_moderator_reviewer", ["MODERATOR", "REVIEWER"]);
  const moderator = await createActor("master_workflow_moderator", ["MODERATOR"]);
  const admin = await createActor("master_workflow_admin", ["ADMIN"]);
  const adminReviewer = await createActor("master_workflow_admin_reviewer", ["ADMIN", "REVIEWER"]);

  const subjectId = "mw_subject_" + suffix;
  const topicId = "mw_topic_" + suffix;
  await adminDb.collection("question_taxonomy").doc(subjectId).set({
    id: subjectId, name: "Medicine", slug: "medicine-" + suffix,
    level: "SUBJECT", parentId: null, active: true, sortOrder: 1, createdAtMs: Date.now(), updatedAtMs: Date.now(),
  });
  await adminDb.collection("question_taxonomy").doc(topicId).set({
    id: topicId, name: "Therapeutics", slug: "therapeutics-" + suffix,
    level: "TOPIC", parentId: subjectId, active: true, sortOrder: 1, createdAtMs: Date.now(), updatedAtMs: Date.now(),
  });

  const draft: CanonicalQuestionDraft = {
    questionType: "SINGLE_CHOICE",
    stem: "Which dosage form is designed to release its active ingredient gradually over an extended period?",
    options: [
      { id: "option_a", text: "Modified-release tablet" }, { id: "option_b", text: "Oral solution" },
      { id: "option_c", text: "Topical cream" }, { id: "option_d", text: "Eye drops" },
    ],
    explanation: "Paracetamol is an analgesic commonly used for mild to moderate pain.",
    difficulty: "FOUNDATIONAL",
    taxonomy: { subjectId, topicId },
    tags: ["analgesics"],
    provenance: { sourceTitle: "Editorial reference", sourceReference: "Chapter 1", rightsState: "ORIGINAL" },
  };
  const create = async (author: Actor, rights = draft.provenance, sourceDraft: CanonicalQuestionDraft = draft) => {
    const response = await request(app).post("/v1/master-questions").set(auth(author)).send({
      draft: { ...sourceDraft, provenance: rights }, correctOptionIds: ["option_a"], changeSummary: "Initial editorial submission",
    });
    assert.equal(response.status, 201);
    return response.body.question.id as string;
  };
  const submit = async (questionId: string, version = 1) =>
    request(app).post(`/v1/master-questions/${questionId}/submit-for-review`).set(auth(admin)).send({ expectedVersion: version });

  const questionId = await create(adminReviewer);
  const selfAuthoredDraft: CanonicalQuestionDraft = {
    ...draft,
    stem: "Which route of administration delivers a medicine directly into a vein?",
    options: [
      { id: "option_a", text: "Intravenous" }, { id: "option_b", text: "Oral" },
      { id: "option_c", text: "Topical" }, { id: "option_d", text: "Inhaled" },
    ],
  };
  const selfAuthoredId = await create(admin, draft.provenance, selfAuthoredDraft);
  await adminDb.collection("master_questions").doc(selfAuthoredId).update({ createdBy: reviewer.uid });
  await adminDb.collection("master_questions").doc(selfAuthoredId).collection("versions").doc("1").update({ createdBy: reviewer.uid });
  assert.equal((await submit(selfAuthoredId)).status, 200);
  const reviewerSelfReview = await request(app).post(`/v1/master-questions/${selfAuthoredId}/review`)
    .set(auth(reviewer)).send({ questionVersion: 1, decision: "APPROVED", note: "Author cannot review own work.", selectedOptionIds: ["option_a"] });
  assert.equal(reviewerSelfReview.status, 403);
  assert.equal(reviewerSelfReview.body.error.code, "INDEPENDENT_REVIEW_REQUIRED");
  const authorSelfReview = await request(app).post(`/v1/master-questions/${questionId}/review`)
    .set(auth(adminReviewer)).send({ questionVersion: 1, decision: "APPROVED", note: "Attempted self review.", selectedOptionIds: ["option_a"] });
  assert.equal(authorSelfReview.status, 403);

  const submitted = await submit(questionId);
  assert.equal(submitted.status, 200);
  assert.equal(submitted.body.question.reviewState, "PENDING_REVIEW");
  const editorialPageFixtures = Array.from({ length: 55 }, (_, index) => ({
    id: `mq_editorial_page_${suffix}_${index}`,
    version: 1,
    stem: `Pagination fixture canonical question ${index}?`,
    questionType: "SINGLE_CHOICE",
    difficulty: "INTERMEDIATE",
    taxonomy: { subjectId, topicId },
    tags: ["pagination"],
    provenance: { sourceTitle: "Editorial pagination fixture", rightsState: "ORIGINAL" },
    reviewState: "DRAFT",
    publicationState: "UNPUBLISHED",
    createdBy: admin.uid,
    updatedAtMs: Date.now() + index,
  }));
  await Promise.all(editorialPageFixtures.map((fixture) =>
    adminDb.collection("master_questions").doc(fixture.id).set(fixture)));
  const editorialPageOne = await request(app).get("/v1/master-questions/admin/list").set(auth(admin));
  assert.equal(editorialPageOne.status, 200);
  assert.equal(editorialPageOne.body.questions.length, 50);
  assert.ok(editorialPageOne.body.nextCursor);
  const editorialPageTwo = await request(app).get("/v1/master-questions/admin/list")
    .query({ cursor: editorialPageOne.body.nextCursor }).set(auth(admin));
  assert.equal(editorialPageTwo.status, 200);
  const pageOneIds = new Set(editorialPageOne.body.questions.map((item: { id: string }) => item.id));
  assert.equal(editorialPageTwo.body.questions.some((item: { id: string }) => pageOneIds.has(item.id)), false);
  const participantEditorialList = await request(app).get("/v1/master-questions/admin/list").set(auth(participant));
  assert.equal(participantEditorialList.status, 403);
  const reviewerQueue = await request(app).get("/v1/master-questions/admin/list").set(auth(reviewer));
  assert.equal(reviewerQueue.status, 200);
  assert.ok(reviewerQueue.body.questions.some((item: { id: string }) => item.id === questionId));
  const adminSearch = await request(app).get("/v1/master-questions/admin/list").query({ q: "Paracetamol" }).set(auth(admin));
  assert.equal(adminSearch.status, 200);
  assert.ok(adminSearch.body.questions.some((item: { id: string }) => item.id === questionId));

  assert.equal(reviewerQueue.body.questions.some((item: { id: string }) => item.id === selfAuthoredId), false);
  const reviewerDetail = await request(app).get(`/v1/master-questions/${questionId}/admin-detail`).set(auth(reviewer));
  assert.equal(reviewerDetail.status, 200);
  assert.equal("correctOptionIds" in reviewerDetail.body, false);
  const reviewerOwnDetail = await request(app).get(`/v1/master-questions/${selfAuthoredId}/admin-detail`).set(auth(reviewer));
  assert.equal(reviewerOwnDetail.status, 404);
  const adminEditorialDetail = await request(app).get(`/v1/master-questions/${questionId}/admin-detail`).set(auth(admin));
  assert.equal(adminEditorialDetail.status, 200);
  assert.deepEqual(adminEditorialDetail.body.correctOptionIds, ["option_a"]);

  const wrongVersion = await request(app).post(`/v1/master-questions/${questionId}/review`)
    .set(auth(reviewer)).send({ questionVersion: 2, decision: "APPROVED", note: "Reviewing wrong version.", selectedOptionIds: ["option_a"] });
  assert.equal(wrongVersion.status, 409);
  const missingNote = await request(app).post(`/v1/master-questions/${questionId}/review`)
    .set(auth(reviewer)).send({ questionVersion: 1, decision: "APPROVED", note: "short", selectedOptionIds: ["option_a"] });
  assert.equal(missingNote.status, 400);

  const denied = await Promise.all([
    request(app).post(`/v1/master-questions/${questionId}/review`).set(auth(participant))
      .send({ questionVersion: 1, decision: "APPROVED", note: "Not an assigned reviewer." }),
    request(app).post(`/v1/master-questions/${questionId}/review`).set(auth(moderator))
      .send({ questionVersion: 1, decision: "APPROVED", note: "Moderator cannot review." }),
    request(app).post(`/v1/master-questions/${questionId}/review`).set(auth(admin))
      .send({ questionVersion: 1, decision: "APPROVED", note: "Admin cannot replace independent review." }),
    request(app).post(`/v1/master-questions/${questionId}/review`).set(auth(moderatorReviewer))
      .send({ questionVersion: 1, decision: "APPROVED", note: "A moderator cannot act as the independent reviewer." }),
  ]);
  assert.deepEqual(denied.map((response) => response.status), [403, 403, 403, 403]);

  const approved = await request(app).post(`/v1/master-questions/${questionId}/review`)
    .set(auth(reviewer)).send({ questionVersion: 1, decision: "APPROVED", note: "Verified clinical accuracy and provenance.", selectedOptionIds: ["option_a"] });
  assert.equal(approved.status, 200);
  assert.equal(approved.body.decision.questionVersion, 1);
  const duplicate = await request(app).post(`/v1/master-questions/${questionId}/review`)
    .set(auth(reviewer)).send({ questionVersion: 1, decision: "APPROVED", note: "Second decision should be rejected.", selectedOptionIds: ["option_a"] });
  assert.equal(duplicate.status, 409);
  const reviewRecord = await adminDb.collection("master_questions").doc(questionId).collection("reviews").doc("v1_" + reviewer.uid).get();
  assert.equal(reviewRecord.data()?.decision, "APPROVED");
  assert.equal("correctOptionIds" in approved.body.decision, false);

  const reviewerCannotPublish = await request(app).post(`/v1/master-questions/${questionId}/publish`)
    .set(auth(reviewer)).send({ expectedVersion: 1 });
  assert.equal(reviewerCannotPublish.status, 403);
  const moderatorCannotPublish = await request(app).post(`/v1/master-questions/${questionId}/publish`)
    .set(auth(moderator)).send({ expectedVersion: 1 });
  assert.equal(moderatorCannotPublish.status, 403);
  const published = await request(app).post(`/v1/master-questions/${questionId}/publish`)
    .set(auth(admin)).send({ expectedVersion: 1, reason: "Publish the independently reviewed canonical question." });
  assert.equal(published.status, 200);
  assert.equal(published.body.question.publicationState, "PUBLISHED");
  assert.equal(published.body.question.publishedVersion, 1);
  const publishedQueue = await request(app).get("/v1/master-questions/admin/list").query({ status: "PUBLISHED" }).set(auth(admin));
  assert.ok(publishedQueue.body.questions.some((item: { id: string }) => item.id === questionId));
  const publishedRevision = await request(app).post(`/v1/master-questions/${questionId}/revisions`)
    .set(auth(admin)).send({
      expectedVersion: 1,
      draft: {
        ...draft,
        stem: "Which medicine is commonly used to relieve mild pain and fever?",
        options: [
          { id: "option_a", text: "Acetaminophen" }, { id: "option_b", text: "Amoxicillin" },
          { id: "option_c", text: "Omeprazole" }, { id: "option_d", text: "Metformin" },
        ],
        explanation: "Acetaminophen is an analgesic commonly used to relieve mild pain and fever.",
      },
      correctOptionIds: ["option_a"],
      changeSummary: "Updated wording and terminology against current reference",
    });
  assert.equal(publishedRevision.status, 201);
  assert.equal(publishedRevision.body.question.version, 2);
  assert.equal(publishedRevision.body.question.publicationState, "PUBLISHED");
  assert.equal(publishedRevision.body.question.publishedVersion, 1);
  assert.equal(publishedRevision.body.question.reviewState, "DRAFT");
  const oldPublishedSearch = await request(app).get("/v1/master-questions/search").query({ q: "Paracetamol" }).set(auth(participant));
  assert.ok(oldPublishedSearch.body.questions.some((item: { id: string; version: number }) => item.id === questionId && item.version === 1));
  const unpublishedRevisionSearch = await request(app).get("/v1/master-questions/search").query({ q: "Acetaminophen" }).set(auth(participant));
  assert.equal(unpublishedRevisionSearch.body.questions.some((item: { id: string }) => item.id === questionId), false);
  assert.equal((await request(app).post(`/v1/master-questions/${questionId}/submit-for-review`)
    .set(auth(admin)).send({ expectedVersion: 2 })).status, 200);
  const publishedRevisionQueue = await request(app).get("/v1/master-questions/admin/list")
    .query({ status: "PENDING_REVIEW" }).set(auth(reviewer));
  assert.ok(publishedRevisionQueue.body.questions.some((item: { id: string }) => item.id === questionId));
  const publishedRevisionDetail = await request(app).get(`/v1/master-questions/${questionId}/admin-detail`).set(auth(reviewer));
  assert.equal(publishedRevisionDetail.status, 200);
  assert.equal("correctOptionIds" in publishedRevisionDetail.body, false);
  const approvedReplacement = await request(app).post(`/v1/master-questions/${questionId}/review`)
    .set(auth(reviewer)).send({ questionVersion: 2, decision: "APPROVED", note: "Replacement wording and answer are accurate.", selectedOptionIds: ["option_a"] });
  assert.equal(approvedReplacement.status, 200);
  const republished = await request(app).post(`/v1/master-questions/${questionId}/publish`)
    .set(auth(admin)).send({ expectedVersion: 2, reason: "Republish the approved revised canonical question." });
  assert.equal(republished.status, 200);
  assert.equal(republished.body.question.publishedVersion, 2);
  const newPublishedSearch = await request(app).get("/v1/master-questions/search").query({ q: "Acetaminophen" }).set(auth(participant));
  assert.ok(newPublishedSearch.body.questions.some((item: { id: string; version: number }) => item.id === questionId && item.version === 2));
  const retiredSearchTerm = await request(app).get("/v1/master-questions/search").query({ q: "Paracetamol" }).set(auth(participant));
  assert.equal(retiredSearchTerm.body.questions.some((item: { id: string }) => item.id === questionId), false);
  const immutableVersionOne = await adminDb.collection("master_questions").doc(questionId).collection("versions").doc("1").get();
  assert.equal((immutableVersionOne.data()?.content as { options: Array<{ text: string }> }).options[0]?.text, "Modified-release tablet");


  assert.equal("correctOptionIds" in published.body.question, false);

  const nonCommercialId = await create(admin, {
    ...draft.provenance, rightsState: "CC_BY_NC", attributionText: "Attribution supplied.",
  });
  assert.equal((await submit(nonCommercialId)).status, 200);
  const nonCommercialReview = await request(app).post(`/v1/master-questions/${nonCommercialId}/review`)
    .set(auth(reviewer)).send({ questionVersion: 1, decision: "APPROVED", note: "Content is accurate and sourced.", selectedOptionIds: ["option_a"] });
  assert.equal(nonCommercialReview.status, 200);
  const blockedRightsPublication = await request(app).post(`/v1/master-questions/${nonCommercialId}/publish`)
    .set(auth(admin)).send({ expectedVersion: 1, reason: "Attempt publication despite the non-commercial source restriction." });
  assert.equal(blockedRightsPublication.status, 422);
  assert.equal(blockedRightsPublication.body.error.code, "QUESTION_NOT_PUBLISHABLE");

  const returnedDraft: CanonicalQuestionDraft = {
    ...draft,
    stem: "Which medicine is used to reduce stomach acid production by blocking proton pumps?",
  };
  const returnedId = await create(admin, draft.provenance, returnedDraft);
  assert.equal((await submit(returnedId)).status, 200);
  const returned = await request(app).post(`/v1/master-questions/${returnedId}/review`)
    .set(auth(reviewer)).send({ questionVersion: 1, decision: "CHANGES_REQUESTED", note: "Clarify the clinical rationale.", selectedOptionIds: ["option_a"] });
  assert.equal(returned.status, 200);
  assert.equal(returned.body.decision.decision, "CHANGES_REQUESTED");
  const resubmitSameVersion = await submit(returnedId);
  assert.equal(resubmitSameVersion.status, 409);
  const revise = await request(app).post(`/v1/master-questions/${returnedId}/revisions`).set(auth(admin)).send({
    expectedVersion: 1,
    draft: { ...returnedDraft, explanation: "This medicine reduces gastric acid secretion by inhibiting the proton pump." },
    correctOptionIds: ["option_a"], changeSummary: "Clarified clinical rationale after review",
  });
  assert.equal(revise.status, 201);
  assert.equal(revise.body.question.version, 2);
  assert.equal(revise.body.question.reviewState, "DRAFT");
  assert.equal((await submit(returnedId, 2)).status, 200);
  const secondVersionReview = await request(app).post(`/v1/master-questions/${returnedId}/review`)
    .set(auth(reviewer)).send({ questionVersion: 2, decision: "APPROVED", note: "Version two now meets the review standard.", selectedOptionIds: ["option_a"] });
  assert.equal(secondVersionReview.status, 200);
  const publishVersionTwo = await request(app).post(`/v1/master-questions/${returnedId}/publish`)
    .set(auth(admin)).send({ expectedVersion: 2, reason: "Publish the newly reviewed canonical question version." });
  assert.equal(publishVersionTwo.status, 200);
  assert.equal(publishVersionTwo.body.question.publishedVersion, 2);
  const versionOneReview = await adminDb.collection("master_questions").doc(returnedId).collection("reviews").doc("v1_" + reviewer.uid).get();
  const versionTwoReview = await adminDb.collection("master_questions").doc(returnedId).collection("reviews").doc("v2_" + reviewer.uid).get();
  assert.equal(versionOneReview.data()?.decision, "CHANGES_REQUESTED");
  assert.equal(versionTwoReview.data()?.decision, "APPROVED");

  const workflowAudit = await adminDb.collection("audit_logs").where("targetId", "==", questionId).get();
  assert.ok(workflowAudit.docs.some((entry) => entry.data().action === "MASTER_QUESTION_SUBMITTED_FOR_REVIEW"));
  assert.ok(workflowAudit.docs.some((entry) => entry.data().action === "MASTER_QUESTION_REVIEW_DECIDED"));
  assert.ok(workflowAudit.docs.some((entry) => entry.data().action === "MASTER_QUESTION_PUBLISHED"));
});

test("master-question CSV import preview is administrator-only and never creates published questions", async () => {
  const admin = await createActor("importadministrator", ["ADMIN"]);
  const participant = await createActor("importparticipant");
  const moderator = await createActor("importmoderator", ["MODERATOR"]);
  const csv = [
    "questionType,stem,optionA,optionB,optionC,optionD,optionE,optionF,optionG,optionH,correctOptions,explanation,difficulty,subjectId,topicId,subtopicId,tags,sourceTitle,sourceUrl,sourceReference,authorOrPublisher,rightsState,licenceName,licenceUrl,attributionText,permissionEvidenceRef",
    `SINGLE_CHOICE,Which document records the batch number and expiry date of a received medicine shipment?,Goods received note,Sales invoice,Appointment card,Delivery receipt,,,,,A,A goods received note records the details of stock received including batch and expiry information.,FOUNDATIONAL,pharmacology_${suffix},analgesics_${suffix},,inventory|receiving,WHO Model Formulary,,,WHO,PUBLIC_DOMAIN,,,,`,
    `SINGLE_CHOICE,Which metric estimates the proportion of prescribed doses taken by a patient during a treatment period?,Medication adherence,Incidence,Prevalence,Drug clearance,,,,,A,Medication adherence describes how closely a patient follows the agreed medication regimen.,FOUNDATIONAL,pharmacology_${suffix},antidiabetic_${suffix},,adherence|patient-care,WHO Model Formulary,,,WHO,PUBLIC_DOMAIN,,,,`,
  ].join("\n");
  const denied = await request(app).post("/v1/master-questions/imports/preview")
    .set(auth(participant)).set("Content-Type", "text/csv").send(csv);
  assert.equal(denied.status, 403);

  const preview = await request(app).post("/v1/master-questions/imports/preview")
    .set(auth(admin)).set("Content-Type", "text/csv").query({ sourceName: "pharmacology.csv" }).send(csv);
  assert.equal(preview.status, 201);
  assert.deepEqual(preview.body.counts, { total: 2, ready: 2, invalid: 0, duplicate: 0, possibleDuplicate: 0 });
  assert.equal(preview.body.publicationState, "NOT_CREATED");
  assert.equal("correctOptionIds" in preview.body.rows[0], false);
  const batch = await adminDb.collection("master_question_imports").doc(preview.body.batchId).get();
  assert.equal(batch.data()?.status, "PREVIEWED");
  const row = await batch.ref.collection("rows").doc("0002").get();
  assert.equal(row.data()?.status, "READY");
  assert.equal("correctOptionIds" in (row.data() ?? {}), false);
  const protectedKey = await batch.ref.collection("protected_answer_keys").doc("0002").get();
  assert.deepEqual(protectedKey.data()?.correctOptionIds, ["option_a"]);
  const secondProtectedKey = await batch.ref.collection("protected_answer_keys").doc("0003").get();
  assert.deepEqual(secondProtectedKey.data()?.correctOptionIds, ["option_a"]);
  const questions = await adminDb.collection("master_questions").where("createdBy", "==", admin.uid).get();
  assert.equal(questions.size, 0);

  const participantRead = await request(app).get(`/v1/master-questions/imports/${preview.body.batchId}`).set(auth(participant));
  const moderatorRead = await request(app).get(`/v1/master-questions/imports/${preview.body.batchId}`).set(auth(moderator));
  assert.deepEqual([participantRead.status, moderatorRead.status], [403, 403]);
  const participantBatchList = await request(app).get("/v1/master-questions/imports/admin/list").set(auth(participant));
  const moderatorBatchList = await request(app).get("/v1/master-questions/imports/admin/list").set(auth(moderator));
  assert.deepEqual([participantBatchList.status, moderatorBatchList.status], [403, 403]);
  const adminBatchList = await request(app).get("/v1/master-questions/imports/admin/list").set(auth(admin));
  assert.equal(adminBatchList.status, 200);
  assert.ok(adminBatchList.body.batches.some((item: { id: string }) => item.id === preview.body.batchId));
  assert.equal("rows" in adminBatchList.body.batches[0], false);
  const adminRead = await request(app).get(`/v1/master-questions/imports/${preview.body.batchId}`).set(auth(admin));
  assert.equal(adminRead.status, 200);
  assert.equal("correctOptionIds" in adminRead.body.rows[0], false);
  assert.equal(adminRead.body.rows[0].status, "READY");

  const now = Date.now();
  const subjectId = `pharmacology_${suffix}`;
  const analgesicsId = `analgesics_${suffix}`;
  const antidiabeticId = `antidiabetic_${suffix}`;
  await adminDb.collection("question_taxonomy").doc(subjectId).set({
    id: subjectId, name: "Pharmacology", slug: `pharmacology-${suffix}`, level: "SUBJECT",
    parentId: null, active: true, sortOrder: 1, createdAtMs: now, updatedAtMs: now,
  });
  await adminDb.collection("question_taxonomy").doc(analgesicsId).set({
    id: analgesicsId, name: "Analgesics", slug: `analgesics-${suffix}`, level: "TOPIC",
    parentId: subjectId, active: true, sortOrder: 1, createdAtMs: now, updatedAtMs: now,
  });

  const stageDenied = await request(app).post(`/v1/master-questions/imports/${preview.body.batchId}/stage`).set(auth(participant)).send({});
  const moderatorStageDenied = await request(app).post(`/v1/master-questions/imports/${preview.body.batchId}/stage`).set(auth(moderator)).send({});
  assert.deepEqual([stageDenied.status, moderatorStageDenied.status], [403, 403]);
  const firstStage = await request(app).post(`/v1/master-questions/imports/${preview.body.batchId}/stage`).set(auth(admin)).send({});
  assert.equal(firstStage.status, 200);
  assert.equal(firstStage.body.status, "PARTIALLY_STAGED");
  assert.deepEqual(firstStage.body.stagingSummary, { staged: 1, failed: 1, remaining: 0, stagedThisRun: 1, failedThisRun: 1 });
  const stagedQuestionId = firstStage.body.rows[0].questionId as string;
  const stagedQuestion = await adminDb.collection("master_questions").doc(stagedQuestionId).get();
  assert.equal(stagedQuestion.data()?.reviewState, "DRAFT");
  assert.equal(stagedQuestion.data()?.publicationState, "UNPUBLISHED");
  assert.deepEqual(stagedQuestion.data()?.importSource, { batchId: preview.body.batchId, rowNumber: 2 });
  const stagedAnswerKey = await stagedQuestion.ref.collection("answer_keys").doc("1").get();
  assert.deepEqual(stagedAnswerKey.data()?.correctOptionIds, ["option_a"]);
  const stagedVersion = await stagedQuestion.ref.collection("versions").doc("1").get();
  assert.equal(stagedVersion.data()?.createdBy, admin.uid);
  const stagedImportRow = await batch.ref.collection("rows").doc("0002").get();
  assert.equal(stagedImportRow.data()?.stagedBy, admin.uid);
  assert.ok(stagedImportRow.data()?.stagedAt);
  assert.equal(firstStage.body.rows[1].status, "STAGING_FAILED");
  const recoveredPartialBatch = await request(app).get(`/v1/master-questions/imports/${preview.body.batchId}`).set(auth(admin));
  assert.equal(recoveredPartialBatch.status, 200);
  assert.equal(recoveredPartialBatch.body.stagingSummary.staged, 1);
  assert.equal(recoveredPartialBatch.body.rows[0].status, "STAGED");
  assert.equal(recoveredPartialBatch.body.rows[1].stagingError.code, "TAXONOMY_NOT_FOUND");


  // Simulate a process interruption after canonical creation but before the
  // import row status update. A retry must reuse the deterministic question.
  await batch.ref.collection("rows").doc("0002").update({ status: "READY" });
  await adminDb.collection("question_taxonomy").doc(antidiabeticId).set({
    id: antidiabeticId, name: "Antidiabetic medicines", slug: `antidiabetic-${suffix}`, level: "TOPIC",
    parentId: subjectId, active: true, sortOrder: 2, createdAtMs: now, updatedAtMs: now,
  });
  const retry = await request(app).post(`/v1/master-questions/imports/${preview.body.batchId}/stage`).set(auth(admin)).send({});
  assert.equal(retry.status, 200);
  assert.equal(retry.body.status, "STAGED");
  assert.deepEqual(retry.body.stagingSummary, { staged: 2, failed: 0, remaining: 0, stagedThisRun: 2, failedThisRun: 0 });
  assert.equal(retry.body.rows[0].questionId, stagedQuestionId);
  const secondQuestion = await adminDb.collection("master_questions").doc(retry.body.rows[1].questionId as string).get();
  assert.equal(secondQuestion.data()?.reviewState, "DRAFT");
  assert.equal(secondQuestion.data()?.publicationState, "UNPUBLISHED");

  const finalRetry = await request(app).post(`/v1/master-questions/imports/${preview.body.batchId}/stage`).set(auth(admin)).send({});
  assert.equal(finalRetry.status, 200);
  assert.equal(finalRetry.body.stagingSummary.staged, 2);
  assert.equal(finalRetry.body.stagingSummary.stagedThisRun, 0);
  const importedQuestions = await adminDb.collection("master_questions")
    .where("importSource.batchId", "==", preview.body.batchId).get();
  assert.equal(importedQuestions.size, 2);
  const safeReadAfterStage = await request(app).get(`/v1/master-questions/imports/${preview.body.batchId}`).set(auth(admin));
  assert.equal(safeReadAfterStage.body.rows.every((row: { status: string }) => row.status === "STAGED"), true);
  assert.equal(safeReadAfterStage.body.rows.some((row: Record<string, unknown>) => "correctOptionIds" in row), false);
});


test("master-question search uses the Firestore prefix index and paginates without duplicates", async () => {
  const participant = await createActor("master_index_probe_participant");
  const marker = "indexprobe" + suffix;
  const ids = Array.from({ length: 23 }, (_, index) => "mq_idx_" + suffix + "_" + String(index).padStart(2, "0"));
  const batch = adminDb.batch();
  for (let index = 0; index < ids.length; index += 1) {
    const id = ids[index]!;
    const questionRef = adminDb.collection("master_questions").doc(id);
    const versionRef = questionRef.collection("versions").doc("1");
    const content = {
      questionType: "SINGLE_CHOICE",
      stem: marker + " question " + index,
      options: [{ id: "a", text: "Correct" }, { id: "b", text: "Incorrect" }],
      explanation: "Index pagination verification.",
      difficulty: "FOUNDATIONAL",
      taxonomy: { subjectId: "index_subject", topicId: "index_topic" },
      tags: ["index"],
    };
    const provenance = { sourceTitle: "Index probe", rightsState: "ORIGINAL" };
    batch.create(questionRef, {
      version: 1, publicationState: "PUBLISHED", reviewState: "APPROVED",
      publishedVersion: 1, searchTokens: [marker], createdBy: "index_author",
    });
    batch.create(versionRef, { questionId: id, version: 1, content, provenance, createdBy: "index_author" });
  }
  await batch.commit();

  try {
    const first = await request(app).get("/v1/master-questions/search").query({ q: marker }).set(auth(participant));
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.equal(first.body.questions.length, 20);
    assert.ok(first.body.nextCursor);
    const second = await request(app).get("/v1/master-questions/search")
      .query({ q: marker, cursor: first.body.nextCursor }).set(auth(participant));
    assert.equal(second.status, 200, JSON.stringify(second.body));
    assert.equal(second.body.questions.length, 3);
    assert.equal(second.body.nextCursor, null);
    const allIds = [...first.body.questions, ...second.body.questions].map((question: { id: string }) => question.id);
    assert.equal(new Set(allIds).size, 23);
    assert.deepEqual([...allIds].sort(), [...ids].sort());
  } finally {
    for (const id of ids) {
      await adminDb.collection("master_questions").doc(id).collection("versions").doc("1").delete().catch(() => {});
      await adminDb.collection("master_questions").doc(id).delete().catch(() => {});
    }
  }
});

test("master-question indexed search exposes only published immutable versions without answer keys", async () => {
  const participant = await createActor("master_search_participant");
  const reviewer = await createActor("master_search_reviewer", ["REVIEWER"]);
  const admin = await createActor("master_search_admin", ["ADMIN"]);
  const subjectId = "ms_subject_" + suffix;
  const topicId = "ms_topic_" + suffix;
  await adminDb.collection("question_taxonomy").doc(subjectId).set({
    id: subjectId, name: "Pharmacy", slug: "pharmacy-" + suffix,
    level: "SUBJECT", parentId: null, active: true, sortOrder: 1, createdAtMs: Date.now(), updatedAtMs: Date.now(),
  });
  await adminDb.collection("question_taxonomy").doc(topicId).set({
    id: topicId, name: "Pharmacology", slug: "pharmacology-" + suffix,
    level: "TOPIC", parentId: subjectId, active: true, sortOrder: 1, createdAtMs: Date.now(), updatedAtMs: Date.now(),
  });
  const draft: CanonicalQuestionDraft = {
    questionType: "SINGLE_CHOICE",
    stem: "Which counselling point is most important when a patient starts an oral antibiotic course?",
    options: [
      { id: "option_a", text: "Complete the prescribed course as directed" }, { id: "option_b", text: "Stop when symptoms first improve" },
      { id: "option_c", text: "Share remaining doses" }, { id: "option_d", text: "Double the next dose if one is missed" },
    ],
    explanation: "Paracetamol is an analgesic commonly used for mild to moderate pain.",
    difficulty: "FOUNDATIONAL",
    taxonomy: { subjectId, topicId },
    tags: ["analgesics"],
    provenance: { sourceTitle: "WHO Model Formulary", sourceReference: "Chapter 1", rightsState: "PUBLIC_DOMAIN" },
  };
  const created = await request(app).post("/v1/master-questions").set(auth(admin)).send({
    draft, correctOptionIds: ["option_a"], changeSummary: "Initial editorial submission",
  });
  assert.equal(created.status, 201);
  const questionId = created.body.question.id as string;

  const taxonomyBrowse = await request(app).get("/v1/master-questions/taxonomy").set(auth(participant));
  assert.equal(taxonomyBrowse.status, 200);
  assert.ok(taxonomyBrowse.body.nodes.some((node: { id: string }) => node.id === subjectId));

  const beforePublication = await request(app).get("/v1/master-questions/search?q=paracetamol").set(auth(participant));
  assert.equal(beforePublication.status, 200);
  assert.equal(beforePublication.body.questions.some((question: { id: string }) => question.id === questionId), false);

  assert.equal((await request(app).post(`/v1/master-questions/${questionId}/submit-for-review`)
    .set(auth(admin)).send({ expectedVersion: 1 })).status, 200);
  assert.equal((await request(app).post(`/v1/master-questions/${questionId}/review`)
    .set(auth(reviewer)).send({ questionVersion: 1, decision: "APPROVED", note: "Verified accuracy and provenance.", selectedOptionIds: ["option_a"] })).status, 200);
  assert.equal((await request(app).post(`/v1/master-questions/${questionId}/publish`)
    .set(auth(admin)).send({ expectedVersion: 1, reason: "Publish the independently reviewed canonical question for creator search." })).status, 200);

  const search = await request(app).get("/v1/master-questions/search")
    .query({ q: "para analgesic", subjectId, difficulty: "FOUNDATIONAL" }).set(auth(participant));
  assert.equal(search.status, 200);
  assert.equal(search.body.questions.length, 1);
  const result = search.body.questions[0];
  assert.equal(result.id, questionId);
  assert.equal(result.version, 1);
  assert.equal(result.stem, draft.stem);
  assert.equal(result.provenance.sourceTitle, "WHO Model Formulary");
  assert.equal(result.publicationState, "PUBLISHED");
  assert.equal(result.reviewState, "APPROVED");
  assert.equal("correctOptionIds" in result, false);
  assert.equal("answerKey" in result, false);

  // A pending revision must not hide the previously approved published version.
  await adminDb.collection("master_questions").doc(questionId).update({ version: 2, reviewState: "PENDING_REVIEW" });
  const priorPublishedVersion = await request(app).get("/v1/master-questions/search")
    .query({ q: "para analgesic", subjectId, difficulty: "FOUNDATIONAL" }).set(auth(participant));
  assert.equal(priorPublishedVersion.status, 200);
  assert.equal(priorPublishedVersion.body.questions[0]?.version, 1);

  // Search must fail closed if the published version itself is no longer approved.
  await adminDb.collection("master_questions").doc(questionId).update({ version: 1, reviewState: "CHANGES_REQUESTED" });
  const unapproved = await request(app).get("/v1/master-questions/search")
    .query({ q: "para analgesic", subjectId, difficulty: "FOUNDATIONAL" }).set(auth(participant));
  assert.equal(unapproved.status, 200);
  assert.equal(unapproved.body.questions.some((question: { id: string }) => question.id === questionId), false);
  await adminDb.collection("master_questions").doc(questionId).update({ reviewState: "APPROVED" });

  const invalidCursor = await request(app).get("/v1/master-questions/search")
    .query({ q: "paracetamol", cursor: "not-a-valid-cursor" }).set(auth(participant));
  assert.equal(invalidCursor.status, 400);
});


async function seedDraftEditingQuiz(
  id: string,
  creatorId: string,
  reviewerId: string,
  moderatorId: string,
  questionIds: string[],
): Promise<void> {
  const now = Date.now();
  const startTimeMs = now + 72 * 60 * 60 * 1000;
  const quizRef = adminDb.collection("quizzes").doc(id);

  await quizRef.set({
    id,
    title: "Draft editing integration fixture",
    description: "A complete fixture for trusted draft question-set integration tests.",
    categoryId: "cat_draft_edit_" + suffix,
    categoryName: "Integration tests",
    difficulty: "INTERMEDIATE",
    visibility: "PUBLIC",
    status: "DRAFT",
    creatorId,
    creatorName: "Draft editing creator",
    reviewerId,
    reviewerName: "Independent reviewer",
    moderatorId,
    moderatorName: "Competition moderator",
    startTimeMs,
    registrationDeadlineMs: startTimeMs - 24 * 60 * 60 * 1000,
    questionTimerSeconds: 8,
    entryFeeMinor: 0,
    currency: "NGN",
    questionCount: questionIds.length,
    registeredCount: 0,
    prizeSplit: { firstPercent: 60, secondPercent: 30, thirdPercent: 10 },
    scoringConfig: {
      pointsPerCorrect: 10,
      negativeMarking: 0,
      tieBreakerRule: "FASTEST_TOTAL_TIME",
    },
    tags: ["integration"],
    reviewerApproved: false,
    moderatorApproved: false,
    questionFlags: [],
    questionSetRevision: 1,
    createdAtMs: now,
    updatedAtMs: now,
  });

  for (let index = 0; index < questionIds.length; index += 1) {
    const questionId = questionIds[index]!;
    await quizRef.collection("questions").doc(questionId).set({
      id: questionId,
      quizId: id,
      prompt: "Original question prompt for " + questionId + "?",
      options: ["Option A", "Option B", "Option C", "Option D"],
      difficulty: "INTERMEDIATE",
      orderIndex: index,
      categoryTag: "Integration",
      includeInPool: true,
    });
    await quizRef.collection("answer_keys").doc(questionId).set({
      questionId,
      quizId: id,
      correctOptionIndex: 1,
      explanation: "Original protected explanation for " + questionId + ".",
      sourceReference: "Original integration fixture source",
    });
  }
}

const editableQuestion = (
  id: string,
  prompt: string,
  correctOptionIndex = 1,
  extra: Record<string, unknown> = {},
) => ({
  id,
  prompt,
  options: ["Option A", "Option B", "Option C", "Option D"],
  difficulty: "INTERMEDIATE" as const,
  categoryTag: "Integration",
  includeInPool: true,
  correctOptionIndex,
  explanation: "Explanation for " + id + ".",
  sourceReference: "Source for " + id + ".",
  ...extra,
});

test("trusted draft editing preserves identities, reconciles answer keys and rejects unsafe writes", async () => {
  const creator = await createActor("draft_edit_creator");
  const participant = await createActor("draft_edit_participant");
  const reviewer = await createActor("draft_edit_reviewer", ["REVIEWER"]);
  const moderator = await createActor("draft_edit_moderator", ["MODERATOR"]);
  const administrator = await createActor("draft_edit_admin", ["ADMIN"]);
  const unverified = await createActor("draft_edit_unverified", [], {}, false);

  const quizId = "quiz_draft_edit_" + suffix;
  const quizRef = adminDb.collection("quizzes").doc(quizId);
  const q1 = "question_edit_one";
  const q2 = "question_edit_two";
  const qRemoved = "question_edit_removed";
  const q3 = "question_edit_new";
  await seedDraftEditingQuiz(quizId, creator.uid, reviewer.uid, moderator.uid, [q1, q2, qRemoved]);

  const patch = (tokenActor: Actor, expectedRevision: number, questions: Record<string, unknown>[]) =>
    request(app).patch("/v1/quizzes/" + quizId + "/questions")
      .set(auth(tokenActor))
      .send({ expectedRevision, questions });

  const unverifiedResponse = await patch(unverified, 1, [editableQuestion(q1, "Attempt from an unverified member?")]);
  assert.equal(unverifiedResponse.status, 403);
  assert.equal(unverifiedResponse.body.error.code, "EMAIL_VERIFICATION_REQUIRED");

  for (const nonOwner of [participant, reviewer, moderator, administrator]) {
    const denied = await patch(nonOwner, 1, [editableQuestion(q1, "Attempt from a non-owner member?")]);
    assert.equal(denied.status, 403);
    assert.equal(denied.body.error.code, "QUESTION_SET_EDIT_FORBIDDEN");
  }

  const staleBeforeEdit = await patch(creator, 99, [editableQuestion(q1, "Attempt with a stale revision?")]);
  assert.equal(staleBeforeEdit.status, 409);
  assert.equal(staleBeforeEdit.body.error.code, "QUESTION_SET_REVISION_CONFLICT");

  // One operation deliberately covers reorder + add + remove. The new ID must
  // not inherit the identity of the removed question.
  const firstUpdate = await patch(creator, 1, [
    editableQuestion(q2, "Reordered second question with updated content?", 2),
    editableQuestion(q1, "Reordered first question with retained identity?", 0),
    editableQuestion(q3, "New question receives its own stable identity?", 3),
  ]);
  assert.equal(firstUpdate.status, 200);
  assert.equal(firstUpdate.body.questionCount, 3);
  assert.equal(firstUpdate.body.questionSetRevision, 2);

  let ordered = await quizRef.collection("questions").orderBy("orderIndex").get();
  assert.deepEqual(ordered.docs.map((doc) => doc.id), [q2, q1, q3]);
  assert.deepEqual(ordered.docs.map((doc) => doc.data().orderIndex), [0, 1, 2]);
  assert.equal((await quizRef.collection("questions").doc(qRemoved).get()).exists, false);
  assert.equal((await quizRef.collection("questions").doc(q3).get()).exists, true);
  assert.equal((await quizRef.collection("answer_keys").doc(qRemoved).get()).exists, false);
  assert.equal((await quizRef.collection("answer_keys").doc(q3).get()).exists, true);
  assert.equal((await quizRef.collection("answer_keys").doc(q2).get()).data()?.correctOptionIndex, 2);
  assert.equal((await quizRef.collection("answer_keys").doc(q1).get()).data()?.correctOptionIndex, 0);

  // Remove a previously retained question and confirm its matching protected
  // key disappears atomically while the remaining IDs continue to be stable.
  const secondUpdate = await patch(creator, 2, [
    editableQuestion(q3, "The newly added question remains identifiable?", 3),
    editableQuestion(q2, "The second question remains identifiable?", 2),
  ]);
  assert.equal(secondUpdate.status, 200);
  assert.equal(secondUpdate.body.questionSetRevision, 3);
  ordered = await quizRef.collection("questions").orderBy("orderIndex").get();
  assert.deepEqual(ordered.docs.map((doc) => doc.id), [q3, q2]);
  assert.equal((await quizRef.collection("questions").doc(q1).get()).exists, false);
  assert.equal((await quizRef.collection("answer_keys").doc(q1).get()).exists, false);

  const staleAfterEdit = await patch(creator, 1, [
    editableQuestion(q3, "A stale edit must not replace saved content?", 3),
    editableQuestion(q2, "A stale edit must not replace saved content two?", 2),
  ]);
  assert.equal(staleAfterEdit.status, 409);
  assert.equal(staleAfterEdit.body.error.code, "QUESTION_SET_REVISION_CONFLICT");

  // Two writers race from the same saved revision. Exactly one may commit.
  const [raceA, raceB] = await Promise.all([
    patch(creator, 3, [
      editableQuestion(q3, "Concurrent proposal A for the new question?", 3),
      editableQuestion(q2, "Concurrent proposal A for the second question?", 2),
    ]),
    patch(creator, 3, [
      editableQuestion(q3, "Concurrent proposal B for the new question?", 0),
      editableQuestion(q2, "Concurrent proposal B for the second question?", 1),
    ]),
  ]);
  assert.deepEqual([raceA.status, raceB.status].sort((a, b) => a - b), [200, 409]);
  const raceConflict = raceA.status === 409 ? raceA : raceB;
  assert.equal(raceConflict.body.error.code, "QUESTION_SET_REVISION_CONFLICT");

  const afterRace = await quizRef.get();
  assert.equal(afterRace.data()?.questionSetRevision, 4);
  assert.equal(afterRace.data()?.questionCount, 2);
  ordered = await quizRef.collection("questions").orderBy("orderIndex").get();
  assert.deepEqual(ordered.docs.map((doc) => doc.id), [q3, q2]);
  const savedQ3Prompt = ordered.docs[0]?.data().prompt;
  assert.ok(
    savedQ3Prompt === "Concurrent proposal A for the new question?" ||
    savedQ3Prompt === "Concurrent proposal B for the new question?",
  );

  // Owners may revise an already-open competition while it is still more than
  // 24 hours from its start. The edit must invalidate prior approvals and send
  // the revised set back through independent review.
  await quizRef.update({
    status: "REGISTRATION_OPEN",
    reviewerApproved: true,
    moderatorApproved: true,
    reviewNote: "Previous independent approval.",
    moderationNote: "Previous moderation approval.",
  });
  const postApprovalEdit = await patch(creator, 4, [
    editableQuestion(q3, "Owner can revise an approved competition before cutoff?", 3),
    editableQuestion(q2, "The second approved question can also be revised?", 2),
  ]);
  assert.equal(postApprovalEdit.status, 200, JSON.stringify(postApprovalEdit.body));
  assert.equal(postApprovalEdit.body.questionSetRevision, 5);
  assert.equal(postApprovalEdit.body.resubmittedForReview, true);
  const revisedQuiz = (await quizRef.get()).data();
  assert.equal(revisedQuiz?.status, "SUBMITTED_FOR_REVIEW");
  assert.equal(revisedQuiz?.reviewerApproved, false);
  assert.equal(revisedQuiz?.moderatorApproved, undefined);
  assert.equal(revisedQuiz?.reviewNote, "");
  assert.equal(revisedQuiz?.moderationNote, undefined);
  assert.equal(revisedQuiz?.questionSetRevision, 5);
  const revisedReview = await adminDb.collection("quiz_reviews").doc(quizId).get();
  assert.equal(revisedReview.data()?.decision, "IN_PROGRESS");
  assert.equal(revisedReview.data()?.questionSetRevision, 5);
  const revisedModeration = await adminDb.collection("quiz_moderation").doc(quizId).get();
  assert.equal(revisedModeration.exists, false);

  // The same owner becomes read-only once the 24-hour cutoff has been reached.
  await quizRef.update({ startTimeMs: Date.now() + 24 * 60 * 60 * 1000 - 1000 });
  const locked = await patch(creator, 5, [
    editableQuestion(q3, "A question set inside the 24-hour cutoff is locked?", 3),
    editableQuestion(q2, "The second question is also locked inside the cutoff?", 2),
  ]);
  assert.equal(locked.status, 409);
  assert.equal(locked.body.error.code, "QUESTION_SET_LOCKED");
  assert.equal((await quizRef.get()).data()?.questionSetRevision, 5);

  const editAudit = await adminDb.collection("audit_logs").where("targetId", "==", quizId).get();
  const editEvents = editAudit.docs.filter((doc) => doc.data().action === "QUIZ_QUESTION_SET_UPDATED");
  assert.equal(editEvents.length, 3);
  assert.ok(editEvents.every((doc) => doc.data().actorId === creator.uid));
  const resubmissionEvents = editAudit.docs.filter((doc) => doc.data().action === "QUIZ_QUESTION_SET_UPDATED_AND_RESUBMITTED");
  assert.equal(resubmissionEvents.length, 1);
  assert.equal(resubmissionEvents[0]?.data().actorId, creator.uid);
});

test("draft editing resolves a fully reviewed and published master question as an immutable quiz snapshot", async () => {
  const creator = await createActor("master_snapshot_creator");
  const reviewer = await createActor("master_snapshot_reviewer", ["REVIEWER"]);
  const moderator = await createActor("master_snapshot_moderator", ["MODERATOR"]);
  const administrator = await createActor("master_snapshot_admin", ["ADMIN"]);
  const quizId = "quiz_master_snapshot_" + suffix;
  const quizRef = adminDb.collection("quizzes").doc(quizId);

  await seedDraftEditingQuiz(quizId, creator.uid, reviewer.uid, moderator.uid, ["question_before_master"]);
  const subjectId = "snapshot_subject_" + suffix;
  const topicId = "snapshot_topic_" + suffix;
  const now = Date.now();
  await adminDb.collection("question_taxonomy").doc(subjectId).set({
    id: subjectId, name: "Pharmacy", slug: "pharmacy-" + suffix, level: "SUBJECT",
    parentId: null, active: true, sortOrder: 1, createdAtMs: now, updatedAtMs: now,
  });
  await adminDb.collection("question_taxonomy").doc(topicId).set({
    id: topicId, name: "Pharmacology", slug: "pharmacology-" + suffix, level: "TOPIC",
    parentId: subjectId, active: true, sortOrder: 1, createdAtMs: now, updatedAtMs: now,
  });
  const canonicalContent = {
    questionType: "SINGLE_CHOICE" as const,
    stem: "Which storage condition is generally recommended for medicines labelled 'store below 25 degrees Celsius'?",
    options: [
      { id: "option_a", text: "A cool, dry place away from direct sunlight" },
      { id: "option_b", text: "A sunny windowsill" },
      { id: "option_c", text: "A damp bathroom cabinet" },
      { id: "option_d", text: "Beside a heat source" },
    ],
    explanation: "Paracetamol is commonly used as an analgesic for mild to moderate pain.",
    difficulty: "FOUNDATIONAL" as const,
    taxonomy: { subjectId, topicId },
    tags: ["analgesics"],
  };
  const canonicalProvenance = {
    sourceTitle: "Canonical editorial reference",
    sourceReference: "Chapter 1, analgesics",
    rightsState: "ORIGINAL" as const,
  };
  const created = await request(app).post("/v1/master-questions").set(auth(administrator)).send({
    draft: { ...canonicalContent, provenance: canonicalProvenance },
    correctOptionIds: ["option_b"],
    changeSummary: "Create canonical snapshot integration fixture",
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const masterQuestionId = created.body.question.id as string;
  const masterRef = adminDb.collection("master_questions").doc(masterQuestionId);

  const submitted = await request(app).post(`/v1/master-questions/${masterQuestionId}/submit-for-review`)
    .set(auth(administrator)).send({ expectedVersion: 1 });
  assert.equal(submitted.status, 200);
  const reviewed = await request(app).post(`/v1/master-questions/${masterQuestionId}/review`)
    .set(auth(reviewer)).send({
      questionVersion: 1, decision: "APPROVED",
      note: "Verified the answer, explanation and original editorial provenance.",
      selectedOptionIds: ["option_b"],
    });
  assert.equal(reviewed.status, 200);
  const published = await request(app).post(`/v1/master-questions/${masterQuestionId}/publish`)
    .set(auth(administrator)).send({ expectedVersion: 1, reason: "Publish the independently reviewed question for immutable quiz snapshots." });
  assert.equal(published.status, 200);
  assert.equal(published.body.question.publicationState, "PUBLISHED");
  assert.equal(published.body.question.publishedVersion, 1);

  const before = {
    question: (await masterRef.get()).data(),
    version: (await masterRef.collection("versions").doc("1").get()).data(),
    answerKey: (await masterRef.collection("answer_keys").doc("1").get()).data(),
  };

  const response = await request(app).patch("/v1/quizzes/" + quizId + "/questions")
    .set(auth(creator))
    .send({
      expectedRevision: 1,
      questions: [
        editableQuestion("question_master_snapshot", "Forged prompt supplied by the browser?", 0, {
          options: ["Forged A", "Forged B", "Forged C", "Forged D"],
          explanation: "Forged explanation",
          sourceReference: "Forged reference",
          sourceMasterQuestionId: masterQuestionId,
          sourceMasterQuestionVersion: 1,
        }),
      ],
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.questionSetRevision, 2);
  const savedQuestion = (await quizRef.collection("questions").doc("question_master_snapshot").get()).data();
  assert.equal(savedQuestion?.prompt, canonicalContent.stem);
  assert.deepEqual(savedQuestion?.options, canonicalContent.options.map((option) => option.text));
  assert.equal(savedQuestion?.sourceMasterQuestionId, masterQuestionId);
  assert.equal(savedQuestion?.sourceMasterQuestionVersion, 1);
  assert.equal(savedQuestion?.categoryTag, "analgesics");

  const savedKey = (await quizRef.collection("answer_keys").doc("question_master_snapshot").get()).data();
  assert.equal(savedKey?.correctOptionIndex, 1);
  assert.equal(savedKey?.explanation, canonicalContent.explanation);
  assert.equal(savedKey?.sourceReference, canonicalProvenance.sourceReference);

  const after = {
    question: (await masterRef.get()).data(),
    version: (await masterRef.collection("versions").doc("1").get()).data(),
    answerKey: (await masterRef.collection("answer_keys").doc("1").get()).data(),
  };
  assert.deepEqual(after, before);
});


test("account suspension recovery is fail-closed, preserves provenance and completes idempotently", async () => {
  const requester = await createActor("suspension_recovery_requester", ["ADMIN"]);
  const recoveryAdmin = await createActor("suspension_recovery_recovery_admin", ["ADMIN"]);
  const target = await createActor("suspension_recovery_target");
  const operationId = `suspension_partial_${suffix}`;
  const priorReason = "Previous suspension awaiting reinstatement.";
  const stateRef = adminDb.collection("account_security_states").doc(target.uid);
  const operationRef = adminDb.collection("account_security_operations").doc(operationId);
  const profileRef = adminDb.collection("users").doc(target.uid);

  // Simulate interruption after a reinstatement request was durably recorded.
  // Auth remains disabled and the profile must remain blocked until recovery
  // has completed both systems.
  await adminAuth.updateUser(target.uid, { disabled: true });
  await stateRef.set({
    uid: target.uid, operationId, targetSuspended: false, reason: "",
    status: "PENDING", requestedBy: requester.uid,
  });
  await operationRef.set({
    id: operationId, uid: target.uid, targetSuspended: false, reason: null,
    requestedBy: requester.uid, status: "PENDING",
  });
  await profileRef.set({
    // Deliberately model an older/inconsistent pending reinstatement whose
    // profile flag was not blocked. Recovery must repair it before Auth changes.
    suspended: false, suspensionReason: priorReason,
    suspensionSyncStatus: "PENDING", suspensionOperationId: operationId,
    suspensionRequestedBy: requester.uid,
  }, { merge: true });
  await adminDb.collection("audit_logs").doc(`security_${operationId}_requested`).set({
    actorId: requester.uid, action: "USER_REINSTATEMENT_REQUESTED",
    targetId: target.uid, summary: "Reinstatement requested.",
  });

  // A conflicting suspension request must not hijack the pending reinstatement.
  const conflict = await request(app).patch(`/v1/admin/users/${target.uid}/suspension`)
    .set(auth(recoveryAdmin)).send({ suspended: true, reason: "Conflicting suspension request." });
  assert.equal(conflict.status, 409);
  assert.equal(conflict.body.error.code, "SUSPENSION_OPERATION_PENDING");
  assert.equal((await stateRef.get()).data()?.operationId, operationId);
  assert.equal((await profileRef.get()).data()?.suspended, true);

  // A different administrator resumes the original reinstatement.
  const resumed = await request(app).patch(`/v1/admin/users/${target.uid}/suspension`)
    .set(auth(recoveryAdmin)).send({ suspended: false });
  assert.equal(resumed.status, 200, JSON.stringify(resumed.body));
  assert.equal(resumed.body.operationId, operationId);
  assert.equal(resumed.body.resumedPendingOperation, true);
  assert.equal((await adminAuth.getUser(target.uid)).disabled, false);

  const [completedState, completedOperation, completedProfile] = await Promise.all([
    stateRef.get(), operationRef.get(), profileRef.get(),
  ]);
  assert.equal(completedState.data()?.status, "COMPLETED");
  assert.equal(completedOperation.data()?.status, "COMPLETED");
  assert.equal(completedState.data()?.requestedBy, requester.uid);
  assert.equal(completedOperation.data()?.requestedBy, requester.uid);
  assert.equal(completedState.data()?.completedBy, recoveryAdmin.uid);
  assert.equal(completedOperation.data()?.completedBy, recoveryAdmin.uid);
  assert.equal(completedProfile.data()?.suspended, false);
  assert.equal(completedProfile.data()?.suspensionSyncStatus, "SYNCED");
  assert.equal(completedProfile.data()?.suspensionReason, null);

  const repeated = await request(app).patch(`/v1/admin/users/${target.uid}/suspension`)
    .set(auth(recoveryAdmin)).send({ suspended: false });
  assert.equal(repeated.status, 200, JSON.stringify(repeated.body));
  assert.equal(repeated.body.alreadyApplied, true);
  assert.equal(repeated.body.operationId, operationId);

  const auditEntries = await adminDb.collection("audit_logs").where("targetId", "==", target.uid).get();
  assert.equal(auditEntries.docs.filter((doc) => doc.data().action === "USER_REINSTATEMENT_REQUESTED").length, 1);
  const completionEvents = auditEntries.docs.filter((doc) => doc.data().action === "USER_REINSTATED");
  assert.equal(completionEvents.length, 1);
  assert.equal(completionEvents[0]?.data().actorId, recoveryAdmin.uid);
  assert.ok(auditEntries.docs.some((doc) =>
    doc.data().action === "USER_REINSTATEMENT_REQUESTED" && doc.data().actorId === requester.uid
  ));
});

test("new account reinstatement requests keep an inconsistent profile blocked until synchronization completes", async () => {
  const admin = await createActor("reinstatement_fail_closed_admin", ["ADMIN"]);
  const target = await createActor("reinstatement_fail_closed_target");
  await adminAuth.updateUser(target.uid, { disabled: true });
  // Deliberately inconsistent precondition: Auth disabled, Firestore profile
  // currently says not suspended. Starting reinstatement must repair the block
  // before attempting the cross-system change.
  await adminDb.collection("users").doc(target.uid).set({
    suspended: false, suspensionSyncStatus: "SYNCED",
  }, { merge: true });

  const response = await request(app).patch(`/v1/admin/users/${target.uid}/suspension`)
    .set(auth(admin)).send({ suspended: false });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  const profile = await adminDb.collection("users").doc(target.uid).get();
  assert.equal(profile.data()?.suspended, false);
  assert.equal(profile.data()?.suspensionSyncStatus, "SYNCED");
  assert.equal((await adminAuth.getUser(target.uid)).disabled, false);
});

test("Reward Challenge payout records are winner-private and administrator-masked", async () => {
  const winner = await createActor("reward_payout_winner");
  const other = await createActor("reward_payout_other");
  const administrator = await createActor("reward_payout_admin", ["ADMIN"]);
  const quizId = `reward_payout_authz_${suffix}`;
  await adminDb.collection("quizzes").doc(quizId).set({
    id: quizId, title: "Reward payout privacy fixture", challengeType: "REWARD",
    creatorId: other.uid, status: "COMPLETED",
    rewardChallenge: { status: "AWARDED", fundingStatus: "VERIFIED", amountMinor: 250_000, currency: "NGN" },
  });
  await adminDb.collection("reward_challenge_claims").doc(quizId).set({
    quizId, amountMinor: 250_000, currency: "NGN", status: "CONFIRMED",
    provisionalWinnerUserId: null, provisionalWinnerAttemptId: null,
    confirmedWinnerUserId: winner.uid, confirmedWinnerAttemptId: "attempt_reward_authz",
  });
  await adminDb.collection("reward_funding").doc(quizId).set({
    quizId, amountMinor: 250_000, currency: "NGN", status: "VERIFIED", provider: "TRANSACTPAY",
  });
  await adminDb.collection("reward_payout_private").doc(quizId).set({
    quizId, userId: winner.uid, provider: "TRANSACTPAY",
    accountNumber: "0123456789", accountNumberLast4: "6789",
    bankCode: "000033", accountName: "Reward Winner", verified: true,
  });
  await adminDb.collection("reward_payouts").doc(`reward_payout_${quizId}`).set({
    id: `reward_payout_${quizId}`, quizId, winnerUserId: winner.uid,
    amountMinor: 250_000, currency: "NGN", status: "PROCESSING",
    clientReference: `reward_payout_${quizId}`,
  });

  const strangerStatus = await request(app).get(`/v1/quizzes/${quizId}/reward-payout`).set(auth(other));
  assert.equal(strangerStatus.status, 403);
  const winnerStatus = await request(app).get(`/v1/quizzes/${quizId}/reward-payout`).set(auth(winner));
  assert.equal(winnerStatus.status, 200, JSON.stringify(winnerStatus.body));
  assert.equal(winnerStatus.body.beneficiary.accountNumberLast4, "6789");
  assert.equal("accountNumber" in winnerStatus.body.beneficiary, false);
  assert.equal(JSON.stringify(winnerStatus.body).includes("0123456789"), false);

  const nonAdminQueue = await request(app).get("/v1/admin/reward-payouts").set(auth(winner));
  assert.equal(nonAdminQueue.status, 403);
  const adminQueue = await request(app).get("/v1/admin/reward-payouts").set(auth(administrator));
  assert.equal(adminQueue.status, 200, JSON.stringify(adminQueue.body));
  const row = adminQueue.body.payouts.find((item: { quizId: string }) => item.quizId === quizId);
  assert.ok(row);
  assert.equal(row.beneficiary.accountNumberLast4, "6789");
  assert.equal("accountNumber" in row.beneficiary, false);
  assert.equal(JSON.stringify(row).includes("0123456789"), false);
  assert.equal(row.payout.status, "PROCESSING");
});


test("Reward refund ledger is inaccessible to all browser identities", async () => {
  const participant = await createActor("reward_refund_private_participant");
  const administrator = await createActor("reward_refund_private_admin", ["ADMIN"]);
  const refundId = `reward_refund_rules_${suffix}`;
  const refundRef = adminDb.collection("reward_refunds").doc(refundId);
  await adminDb.collection("quizzes").doc(refundId).set({
    id: refundId, title: "Private refund evidence fixture", challengeType: "REWARD",
    creatorId: participant.uid, status: "APPROVED",
    rewardChallenge: { status: "REFUND_PENDING", fundingStatus: "REFUND_PENDING", amountMinor: 250_000, currency: "NGN", endsAtMs: Date.now() - 10 },
  });
  await adminDb.collection("reward_funding").doc(refundId).set({
    id: refundId, quizId: refundId, creatorId: participant.uid, provider: "TRANSACTPAY",
    providerReference: "provider_reference_private", amountMinor: 250_000, currency: "NGN", status: "REFUND_PENDING",
  });
  await refundRef.set({
    id: refundId, quizId: refundId, creatorId: participant.uid,
    originalProviderReference: "provider_reference_private",
    amountMinor: 250_000, currency: "NGN", status: "REFUND_PENDING",
    requestedBy: administrator.uid,
  });
  for (const actor of [participant, administrator]) {
    const read = await request(app).get(`/v1/admin/reward-refunds`).set(auth(actor));
    if (actor === participant) assert.equal(read.status, 403);
    else assert.equal(read.status, 200);
    if (actor === administrator) {
      assert.equal(JSON.stringify(read.body).includes("provider_reference_private"), false);
    }
  }
});


test("Reward Challenge expiry sweep expires only fully scored, unclaimed funded challenges", async () => {
  const administrator = await createActor("reward_expiry_admin", ["ADMIN"]);
  const participant = await createActor("reward_expiry_participant");
  const forbiddenSweep = await request(app).post("/v1/admin/reward-challenges/expire-sweep").set(auth(participant)).send({});
  const forbiddenRefund = await request(app).post("/v1/admin/quizzes/not_a_real_quiz/reward-refund/release").set(auth(participant)).send({});
  const forbiddenConfirm = await request(app).post("/v1/admin/quizzes/not_a_real_quiz/reward-refund/confirm").set(auth(participant)).send({ evidenceReference: "provider_evidence_123", note: "Provider evidence reviewed independently." });
  assert.equal(forbiddenSweep.status, 403);
  assert.equal(forbiddenRefund.status, 403);
  assert.equal(forbiddenConfirm.status, 403);
  const eligibleId = `reward_expiry_eligible_${suffix}`;
  const scoringId = `reward_expiry_scoring_${suffix}`;
  const protectedId = `reward_expiry_protected_${suffix}`;
  const orphanId = `reward_expiry_orphan_${suffix}`;
  const unresolvedId = `reward_expiry_unresolved_${suffix}`;
  const suspendedId = `reward_expiry_suspended_${suffix}`;
  const now = Date.now();
  const seed = async (quizId: string, accepted: number, scored: number, status: string, claimStatus?: string, quizStatus = "LIVE") => {
    await adminDb.collection("quizzes").doc(quizId).set({
      id: quizId, title: quizId, challengeType: "REWARD", creatorId: administrator.uid,
      status: quizStatus,
      rewardChallenge: {
        status, fundingStatus: "VERIFIED", amountMinor: 250_000, currency: "NGN",
        startsAtMs: now - 60_000, endsAtMs: now - 1_000,
        acceptedSubmissionCount: accepted, scoredSubmissionCount: scored,
      },
    });
    await adminDb.collection("reward_funding").doc(quizId).set({
      id: quizId, quizId, creatorId: administrator.uid, provider: "TRANSACTPAY",
      providerReference: "provider_funding_" + quizId.slice(-10),
      amountMinor: 250_000, currency: "NGN", status: "VERIFIED",
    });
    if (claimStatus) await adminDb.collection("reward_challenge_claims").doc(quizId).set({
      quizId, amountMinor: 250_000, currency: "NGN", status: claimStatus,
      provisionalWinnerUserId: claimStatus === "RESERVED" ? "candidate_user" : null,
      provisionalWinnerAttemptId: claimStatus === "RESERVED" ? "candidate_attempt" : null,
      confirmedWinnerUserId: null, confirmedWinnerAttemptId: null,
      reservedAtMs: claimStatus === "RESERVED" ? now - 2_000 : null, confirmedAtMs: null,
    });
  };
  await seed(eligibleId, 0, 0, "LIVE");
  await seed(scoringId, 2, 1, "LIVE");
  await seed(protectedId, 1, 1, "WINNER_PENDING_VERIFICATION", "RESERVED");
  await seed(orphanId, 1, 1, "WINNER_PENDING_VERIFICATION");
  await adminDb.collection("reward_challenge_claims").doc(orphanId).collection("candidates").doc("orphan_candidate").set({ attemptId: "orphan_candidate", acceptedOrdinal: 1, reviewStatus: "PENDING" });
  await seed(unresolvedId, 1, 1, "LIVE", "OPEN");
  await adminDb.collection("reward_challenge_claims").doc(unresolvedId).collection("candidates").doc("unresolved_candidate").set({ attemptId: "unresolved_candidate", acceptedOrdinal: 1 });
  await seed(suspendedId, 0, 0, "LIVE", undefined, "SUSPENDED");

  const response = await request(app).post("/v1/admin/reward-challenges/expire-sweep").set(auth(administrator)).send({});
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.expired, 1);
  assert.equal(response.body.waitingForScoring, 1);
  assert.equal(response.body.protectedClaims, 3);
  assert.equal((await adminDb.collection("quizzes").doc(eligibleId).get()).data()?.rewardChallenge?.status, "EXPIRED");
  assert.equal((await adminDb.collection("quizzes").doc(eligibleId).get()).data()?.status, "COMPLETED");
  assert.equal((await adminDb.collection("reward_challenge_claims").doc(eligibleId).get()).data()?.status, "OPEN");
  assert.equal((await adminDb.collection("quizzes").doc(scoringId).get()).data()?.rewardChallenge?.status, "LIVE");
  assert.equal((await adminDb.collection("quizzes").doc(protectedId).get()).data()?.status, "COMPLETED");
  assert.equal((await adminDb.collection("quizzes").doc(protectedId).get()).data()?.rewardChallenge?.status, "WINNER_PENDING_VERIFICATION");
  assert.equal((await adminDb.collection("quizzes").doc(orphanId).get()).data()?.status, "COMPLETED");
  assert.equal((await adminDb.collection("quizzes").doc(orphanId).get()).data()?.rewardChallenge?.status, "WINNER_PENDING_VERIFICATION");
  assert.equal((await adminDb.collection("quizzes").doc(unresolvedId).get()).data()?.status, "COMPLETED");
  assert.equal((await adminDb.collection("quizzes").doc(unresolvedId).get()).data()?.rewardChallenge?.status, "LIVE");
  assert.equal((await adminDb.collection("quizzes").doc(suspendedId).get()).data()?.status, "SUSPENDED");
  assert.equal((await adminDb.collection("quizzes").doc(suspendedId).get()).data()?.rewardChallenge?.status, "LIVE");

  const queue = await request(app).get("/v1/admin/reward-refunds").set(auth(administrator));
  assert.equal(queue.status, 200, JSON.stringify(queue.body));
  assert.ok(queue.body.refunds.some((item: { quizId: string; eligible: boolean }) => item.quizId === eligibleId && item.eligible));
  await adminDb.collection("reward_challenge_claims").doc(orphanId).collection("candidates").doc("orphan_candidate").delete();
  await adminDb.collection("reward_challenge_claims").doc(unresolvedId).collection("candidates").doc("unresolved_candidate").delete();
});

test("Reward Challenge start endpoint rejects expired and past-deadline participation", async () => {
  const participant = await createActor("reward_closed_attempt_participant");
  const now = Date.now();
  for (const [suffixLabel, rewardStatus, endsAtMs] of [
    ["expired_state", "EXPIRED", now + 60_000],
    ["past_deadline", "LIVE", now - 1_000],
  ] as const) {
    const quizId = `reward_closed_${suffixLabel}_${suffix}`;
    await adminDb.collection("quizzes").doc(quizId).set({
      id: quizId, title: quizId, challengeType: "REWARD", creatorId: "another_creator",
      status: "LIVE", startTimeMs: now - 60_000, questionCount: 1,
      rewardChallenge: {
        status: rewardStatus, fundingStatus: "VERIFIED", amountMinor: 250_000,
        currency: "NGN", endsAtMs, acceptedSubmissionCount: 0, scoredSubmissionCount: 0,
      },
    });
    await adminDb.collection("quiz_registrations").doc(`reg_${quizId}_${participant.uid}`).set({
      id: `reg_${quizId}_${participant.uid}`, quizId, userId: participant.uid, paymentStatus: "FREE_CONFIRMED",
    });
    const response = await request(app).post(`/v1/attempts/quizzes/${quizId}/start`).set(auth(participant)).send({});
    assert.equal(response.status, 409, JSON.stringify(response.body));
    assert.equal(response.body.error.code, "REWARD_CHALLENGE_CLOSED");
    assert.equal((await adminDb.collection("quiz_attempts").where("quizId", "==", quizId).get()).empty, true);
  }
});


test("Reward Challenge disputes enforce participant access, independent decisions, one appeal and admin-only monitoring", async () => {
  const participant = await createActor("reward_dispute_participant");
  const otherParticipant = await createActor("reward_dispute_other");
  const creatorAdministrator = await createActor("reward_dispute_creator_admin", ["ADMIN"]);
  const independentAdministrator = await createActor("reward_dispute_independent_admin", ["ADMIN"]);
  const reviewer = await createActor("reward_dispute_reviewer");
  const moderator = await createActor("reward_dispute_moderator_admin", ["ADMIN", "MODERATOR"]);
  const appealAdministrator = await createActor("reward_dispute_appeal_admin", ["ADMIN"]);
  const quizId = `reward_dispute_case_${suffix}`;
  await adminDb.collection("quizzes").doc(quizId).set({
    id: quizId, title: "Reward dispute authorization fixture", challengeType: "REWARD",
    creatorId: creatorAdministrator.uid, reviewerId: reviewer.uid, moderatorId: moderator.uid,
    status: "COMPLETED", visibility: "PUBLIC",
    rewardChallenge: { status: "AWARDED", fundingStatus: "VERIFIED", amountMinor: 250_000, currency: "NGN" },
  });
  await adminDb.collection("quiz_registrations").doc(`reg_${quizId}_${participant.uid}`).set({
    id: `reg_${quizId}_${participant.uid}`, quizId, userId: participant.uid, paymentStatus: "FREE_CONFIRMED",
  });
  const disputeAttemptId = `reward_dispute_attempt_${suffix}`;
  await adminDb.collection("quiz_attempts").doc(disputeAttemptId).set({
    id: disputeAttemptId, quizId, userId: participant.uid, status: "SUBMITTED",
  });

  const missingAttempt = await request(app).post(`/v1/quizzes/${quizId}/disputes`)
    .set(auth(participant)).send({
      type: "RESULT", reason: "The result shown does not match my submitted answers.",
    });
  assert.equal(missingAttempt.status, 400);
  assert.equal(missingAttempt.body.error.code, "ATTEMPT_REQUIRED_FOR_DISPUTE");
  const foreignAttemptId = `reward_dispute_foreign_attempt_${suffix}`;
  await adminDb.collection("quiz_attempts").doc(foreignAttemptId).set({
    id: foreignAttemptId, quizId, userId: otherParticipant.uid, status: "SUBMITTED",
  });
  const foreignAttemptDispute = await request(app).post(`/v1/quizzes/${quizId}/disputes`)
    .set(auth(participant)).send({
      type: "RESULT", attemptId: foreignAttemptId,
      reason: "The supplied attempt belongs to another participant.",
    });
  assert.equal(foreignAttemptDispute.status, 404);
  assert.equal(foreignAttemptDispute.body.error.code, "ATTEMPT_NOT_FOUND");

  const invalidEvidence = await request(app).post(`/v1/quizzes/${quizId}/disputes`)
    .set(auth(participant)).send({
      type: "PAYOUT", reason: "The reward payout amount shown is inconsistent with the published reward.",
      evidenceReferences: ["https://example.test/private-evidence"],
    });
  assert.equal(invalidEvidence.status, 400);
  assert.equal(invalidEvidence.body.error.code, "INVALID_EVIDENCE_REFERENCE");

  const submitted = await request(app).post(`/v1/quizzes/${quizId}/disputes`)
    .set(auth(participant)).send({
      type: "PAYOUT", reason: "The reward payout amount shown is inconsistent with the published reward.",
      attemptId: disputeAttemptId,
      evidenceReferences: ["provider_case_12345"],
    });
  assert.equal(submitted.status, 201, JSON.stringify(submitted.body));
  const disputeId = submitted.body.dispute.id as string;
  const originalDispute = (await adminDb.collection("reward_disputes").doc(disputeId).get()).data();
  assert.equal(originalDispute?.attemptId, disputeAttemptId);

  const participantQueue = await request(app).get("/v1/admin/disputes").set(auth(participant));
  assert.equal(participantQueue.status, 403);
  const creatorConflict = await request(app).patch(`/v1/admin/disputes/${disputeId}/decision`)
    .set(auth(creatorAdministrator)).send({
      outcome: "UPHELD", note: "This administrator created the disputed challenge.",
    });
  assert.equal(creatorConflict.status, 403);
  assert.equal(creatorConflict.body.error.code, "DISPUTE_REVIEW_CONFLICT");

  const moderatorConflict = await request(app).patch(`/v1/admin/disputes/${disputeId}/decision`)
    .set(auth(moderator)).send({
      outcome: "UPHELD", note: "The assigned challenge moderator must not decide this dispute.",
    });
  assert.equal(moderatorConflict.status, 403);
  assert.equal(moderatorConflict.body.error.code, "DISPUTE_REVIEW_CONFLICT");

  const decided = await request(app).patch(`/v1/admin/disputes/${disputeId}/decision`)
    .set(auth(independentAdministrator)).send({
      outcome: "UPHELD", note: "The provider evidence confirms the published reward amount.",
    });
  assert.equal(decided.status, 200, JSON.stringify(decided.body));
  const decisionHistory = await adminDb.collection("reward_disputes").doc(disputeId).collection("decisions").get();
  assert.equal(decisionHistory.size, 1);
  assert.equal(decisionHistory.docs[0]?.data().reviewedBy, independentAdministrator.uid);

  const participantCases = await request(app).get(`/v1/quizzes/${quizId}/disputes/mine`).set(auth(participant));
  assert.equal(participantCases.status, 200);
  assert.equal(participantCases.body.disputes[0]?.decision?.outcome, "UPHELD");
  const otherCases = await request(app).get(`/v1/quizzes/${quizId}/disputes/mine`).set(auth(otherParticipant));
  assert.equal(otherCases.status, 200);
  assert.equal(otherCases.body.disputes.length, 0);

  const appealed = await request(app).post(`/v1/quizzes/${quizId}/disputes`)
    .set(auth(participant)).send({
      type: "PAYOUT", appealOf: disputeId,
      reason: "I am appealing because the provider evidence was not fully considered.",
      evidenceReferences: ["provider_case_12345"],
    });
  assert.equal(appealed.status, 201, JSON.stringify(appealed.body));
  const appealCaseId = appealed.body.dispute.id as string;
  const appealCase = (await adminDb.collection("reward_disputes").doc(appealCaseId).get()).data();
  assert.equal(appealCase?.appealOf, disputeId);
  assert.equal(appealCase?.attemptId, disputeAttemptId);
  const originalDecisionMakerConflict = await request(app).patch(`/v1/admin/disputes/${appealCaseId}/decision`)
    .set(auth(independentAdministrator)).send({
      outcome: "UPHELD", note: "The original decision-maker must not decide the appeal.",
    });
  assert.equal(originalDecisionMakerConflict.status, 403);
  assert.equal(originalDecisionMakerConflict.body.error.code, "DISPUTE_REVIEW_CONFLICT");
  const appealDecision = await request(app).patch(`/v1/admin/disputes/${appealCaseId}/decision`)
    .set(auth(appealAdministrator)).send({
      outcome: "OVERTURNED", note: "An independent administrator reviewed the appeal evidence.",
    });
  assert.equal(appealDecision.status, 200, JSON.stringify(appealDecision.body));
  const appealDecisionHistory = await adminDb.collection("reward_disputes").doc(appealCaseId).collection("decisions").get();
  assert.equal(appealDecisionHistory.size, 1);
  assert.equal(appealDecisionHistory.docs[0]?.data().reviewedBy, appealAdministrator.uid);
  const resultDispute = await request(app).post(`/v1/quizzes/${quizId}/disputes`)
    .set(auth(participant)).send({
      type: "RESULT", attemptId: disputeAttemptId,
      reason: "The published score does not reflect the answer evidence for this attempt.",
    });
  assert.equal(resultDispute.status, 201, JSON.stringify(resultDispute.body));
  const resultDisputeId = resultDispute.body.dispute.id as string;
  const resultDisputeDecision = await request(app).patch(`/v1/admin/disputes/${resultDisputeId}/decision`)
    .set(auth(independentAdministrator)).send({
      outcome: "UPHELD", note: "The published result matches the verified attempt evidence.",
    });
  assert.equal(resultDisputeDecision.status, 200, JSON.stringify(resultDisputeDecision.body));

  // The appeal inherits the original attempt link; the participant must not
  // need to resubmit an attempt ID or still hold a current registration.
  await adminDb.collection("quiz_registrations").doc(`reg_${quizId}_${participant.uid}`).delete();
  const resultAppeal = await request(app).post(`/v1/quizzes/${quizId}/disputes`)
    .set(auth(participant)).send({
      type: "RESULT", appealOf: resultDisputeId,
      reason: "I am appealing the result decision because the answer evidence was not fully considered.",
    });
  assert.equal(resultAppeal.status, 201, JSON.stringify(resultAppeal.body));
  const resultAppealId = resultAppeal.body.dispute.id as string;
  const resultAppealRecord = (await adminDb.collection("reward_disputes").doc(resultAppealId).get()).data();
  assert.equal(resultAppealRecord?.attemptId, disputeAttemptId);
  assert.equal(resultAppealRecord?.appealOf, resultDisputeId);

  const repeatedAppeal = await request(app).post(`/v1/quizzes/${quizId}/disputes`)
    .set(auth(participant)).send({
      type: "PAYOUT", appealOf: disputeId,
      reason: "I am submitting another appeal against the same decision.",
    });
  assert.equal(repeatedAppeal.status, 409);
  assert.equal(repeatedAppeal.body.error.code, "APPEAL_NOT_AVAILABLE");

  // Legacy appeal records without a verifiable original decision-maker must
  // fail closed rather than permit an administrator to self-certify independence.
  const legacyParentId = `dispute_${"c".repeat(48)}`;
  const legacyAppealId = `dispute_${"d".repeat(48)}`;
  await adminDb.collection("reward_disputes").doc(legacyParentId).set({
    id: legacyParentId, quizId, type: "PAYOUT", status: "DECIDED",
    submittedBy: participant.uid, appealCaseId: legacyAppealId,
    createdAt: new Date(),
    decision: { outcome: "UPHELD", note: "Legacy decision without reviewer identity.", decidedAt: new Date() },
  });
  await adminDb.collection("reward_disputes").doc(legacyAppealId).set({
    id: legacyAppealId, quizId, type: "PAYOUT", status: "OPEN",
    submittedBy: participant.uid, appealOf: legacyParentId, createdAt: new Date(),
  });
  const unverifiableAppealDecision = await request(app)
    .patch(`/v1/admin/disputes/${legacyAppealId}/decision`)
    .set(auth(appealAdministrator)).send({
      outcome: "UPHELD", note: "This legacy appeal has no original reviewer identity.",
    });
  assert.equal(unverifiableAppealDecision.status, 409);
  assert.equal(unverifiableAppealDecision.body.error.code, "DISPUTE_APPEAL_ORIGINAL_DECISION_MISSING");

  // Seed enough dispute records to verify exact keyset page boundaries and
  // ensure the final page does not advertise a phantom continuation.
  const seededDisputes = adminDb.batch();
  for (let index = 1; index <= 96; index += 1) {
    const seededId = `dispute_${String(index).padStart(48, "0")}`;
    seededDisputes.set(adminDb.collection("reward_disputes").doc(seededId), {
      id: seededId, quizId, type: "PAYOUT", status: "OPEN",
      reason: `Pagination fixture dispute ${index}`,
      submittedBy: participant.uid,
      createdAt: new Date(Date.now() + index),
    });
  }
  await seededDisputes.commit();

  const collectedDisputes: Array<{ id: string }> = [];
  let disputeCursor: string | null = null;
  for (const expectedSize of [50, 50, 2]) {
    const adminQueue: SupertestResponse = await request(app).get("/v1/admin/disputes")
      .query({ limit: 50, ...(disputeCursor ? { cursor: disputeCursor } : {}) })
      .set(auth(independentAdministrator));
    assert.equal(adminQueue.status, 200, JSON.stringify(adminQueue.body));
    assert.equal(adminQueue.body.disputes.length, expectedSize);
    assert.equal(adminQueue.body.scanned, expectedSize);
    collectedDisputes.push(...adminQueue.body.disputes);
    disputeCursor = adminQueue.body.nextCursor;
  }
  assert.equal(disputeCursor, null);
  assert.equal(collectedDisputes.length, 102);
  assert.equal(new Set(collectedDisputes.map((item) => item.id)).size, 102);
  assert.ok(collectedDisputes.some((item) => item.id === disputeId));

  // An exact multiple of the page size must terminate without an empty page.
  const exactBoundaryFirst: SupertestResponse = await request(app).get("/v1/admin/disputes")
    .query({ limit: 51 })
    .set(auth(independentAdministrator));
  assert.equal(exactBoundaryFirst.status, 200);
  assert.equal(exactBoundaryFirst.body.disputes.length, 51);
  assert.ok(exactBoundaryFirst.body.nextCursor);
  const exactBoundarySecond: SupertestResponse = await request(app).get("/v1/admin/disputes")
    .query({ limit: 51, cursor: exactBoundaryFirst.body.nextCursor })
    .set(auth(independentAdministrator));
  assert.equal(exactBoundarySecond.status, 200);
  assert.equal(exactBoundarySecond.body.disputes.length, 51);
  assert.equal(exactBoundarySecond.body.nextCursor, null);

  const staleCursor: SupertestResponse = await request(app).get("/v1/admin/disputes")
    .query({ cursor: `dispute_${"f".repeat(48)}` })
    .set(auth(independentAdministrator));
  assert.equal(staleCursor.status, 400);
  assert.equal(staleCursor.body.error.code, "INVALID_DISPUTE_CURSOR");

  for (const path of [
    "/v1/admin/reward-obligations",
    "/v1/admin/audit-history",
    "/v1/admin/campaign-oversight",
    "/v1/admin/reward-reconciliation",
  ]) {
    const forbidden = await request(app).get(path).set(auth(participant));
    assert.equal(forbidden.status, 403, path);
    const allowed = await request(app).get(path).set(auth(independentAdministrator));
    assert.equal(allowed.status, 200, path + ": " + JSON.stringify(allowed.body));
  }
});


test("FairPlay appeals allow one post-disqualification appeal before finalization and preserve advisory appeals", async () => {
  const participant = await createActor("fairplay_appeal_participant");
  const otherParticipant = await createActor("fairplay_appeal_other");
  const quizId = `fairplay_appeal_quiz_${suffix}`;
  await adminDb.collection("quizzes").doc(quizId).set({
    id: quizId, title: "FairPlay appeal lifecycle fixture", status: "COMPLETED",
  });

  const seedCase = async (attemptId: string, userId: string, status: string, completionStatus: string, finalized = false) => {
    await Promise.all([
      adminDb.collection("quiz_results").doc(attemptId).set({
        attemptId, quizId, userId, completionStatus,
        moderatorDecision: completionStatus === "DISQUALIFIED" ? "DISQUALIFIED" : null,
        finalized, score: 50, completedAtMs: Date.now(),
      }),
      adminDb.collection("fairplay_cases").doc(`fp_${attemptId}`).set({
        id: `fp_${attemptId}`, attemptId, quizId, userId, status,
      }),
    ]);
  };

  const disqualifiedAttempt = `fairplay_disqualified_${suffix}`;
  await seedCase(disqualifiedAttempt, participant.uid, "DISQUALIFIED_BY_MODERATOR", "DISQUALIFIED");
  const disqualificationAppeal = await request(app)
    .post(`/v1/results/attempts/${disqualifiedAttempt}/appeal`)
    .set(auth(participant))
    .send({ reason: "I dispute the evidence used for my disqualification." });
  assert.equal(disqualificationAppeal.status, 200, JSON.stringify(disqualificationAppeal.body));
  const appealedCase = (await adminDb.collection("fairplay_cases").doc(`fp_${disqualifiedAttempt}`).get()).data();
  assert.equal(appealedCase?.status, "APPEAL_SUBMITTED");
  assert.equal(appealedCase?.appealSubmittedFromStatus, "DISQUALIFIED_BY_MODERATOR");
  assert.equal(appealedCase?.userId, participant.uid);

  const repeatedAppeal = await request(app)
    .post(`/v1/results/attempts/${disqualifiedAttempt}/appeal`)
    .set(auth(participant))
    .send({ reason: "I am trying to submit a second appeal." });
  assert.equal(repeatedAppeal.status, 409);
  assert.equal(repeatedAppeal.body.error.code, "APPEAL_CLOSED");

  const advisoryAttempt = `fairplay_advisory_${suffix}`;
  await seedCase(advisoryAttempt, participant.uid, "FLAGGED_FOR_REVIEW", "UNDER_REVIEW");
  const advisoryAppeal = await request(app)
    .post(`/v1/results/attempts/${advisoryAttempt}/appeal`)
    .set(auth(participant))
    .send({ reason: "Please review the advisory flag on my attempt." });
  assert.equal(advisoryAppeal.status, 200, JSON.stringify(advisoryAppeal.body));
  const advisoryCase = (await adminDb.collection("fairplay_cases").doc(`fp_${advisoryAttempt}`).get()).data();
  assert.equal(advisoryCase?.appealSubmittedFromStatus, "FLAGGED_FOR_REVIEW");

  const finalizedAttempt = `fairplay_finalized_${suffix}`;
  await seedCase(finalizedAttempt, participant.uid, "DISQUALIFIED_BY_MODERATOR", "DISQUALIFIED", true);
  const finalizedAppeal = await request(app)
    .post(`/v1/results/attempts/${finalizedAttempt}/appeal`)
    .set(auth(participant))
    .send({ reason: "I dispute this finalized disqualification." });
  assert.equal(finalizedAppeal.status, 409);
  assert.equal(finalizedAppeal.body.error.code, "APPEAL_CLOSED");

  const foreignAttempt = `fairplay_foreign_${suffix}`;
  await seedCase(foreignAttempt, participant.uid, "DISQUALIFIED_BY_MODERATOR", "DISQUALIFIED");
  const foreignAppeal = await request(app)
    .post(`/v1/results/attempts/${foreignAttempt}/appeal`)
    .set(auth(otherParticipant))
    .send({ reason: "I am attempting to appeal another participant's case." });
  assert.equal(foreignAppeal.status, 404);
  assert.equal(foreignAppeal.body.error.code, "APPEAL_NOT_FOUND");

  const ineligibleAttempt = `fairplay_cleared_${suffix}`;
  await seedCase(ineligibleAttempt, participant.uid, "CLEARED_BY_MODERATOR", "VERIFIED");
  const ineligibleAppeal = await request(app)
    .post(`/v1/results/attempts/${ineligibleAttempt}/appeal`)
    .set(auth(participant))
    .send({ reason: "I would like to appeal a cleared case." });
  assert.equal(ineligibleAppeal.status, 409);
  assert.equal(ineligibleAppeal.body.error.code, "APPEAL_CLOSED");
});


test("eligible reviewer directory uses bounded cursor pages without duplicate members", async () => {
  const participant = await createActor("reviewer_pages_participant");
  const firstReviewer = await createActor("reviewer_pages_first", ["REVIEWER"]);
  const secondReviewer = await createActor("reviewer_pages_second", ["REVIEWER"]);
  const thirdReviewer = await createActor("reviewer_pages_third", ["REVIEWER"]);

  const firstPage = await request(app).get("/v1/users/eligible").query({ limit: 1 }).set(auth(participant));
  assert.equal(firstPage.status, 200, JSON.stringify(firstPage.body));
  assert.equal(firstPage.body.users.length, 1);
  assert.equal(typeof firstPage.body.nextCursor, "string");

  const secondPage = await request(app).get("/v1/users/eligible")
    .query({ limit: 1, cursor: firstPage.body.nextCursor }).set(auth(participant));
  assert.equal(secondPage.status, 200, JSON.stringify(secondPage.body));
  assert.equal(secondPage.body.users.length, 1);
  assert.notEqual(secondPage.body.users[0].uid, firstPage.body.users[0].uid);

  const seen = new Set([firstPage.body.users[0].uid, secondPage.body.users[0].uid]);
  let cursor = secondPage.body.nextCursor as string | null;
  for (let pageNumber = 0; cursor && pageNumber < 20; pageNumber += 1) {
    const page = await request(app).get("/v1/users/eligible")
      .query({ limit: 1, cursor }).set(auth(participant));
    assert.equal(page.status, 200, JSON.stringify(page.body));
    assert.equal(page.body.users.length, 1);
    assert.equal(seen.has(page.body.users[0].uid), false, "cursor pagination must not repeat a reviewer");
    seen.add(page.body.users[0].uid);
    cursor = page.body.nextCursor;
  }
  assert.ok(seen.has(firstReviewer.uid));
  assert.ok(seen.has(secondReviewer.uid));
  assert.ok(seen.has(thirdReviewer.uid));

  const invalidCursor = await request(app).get("/v1/users/eligible")
    .query({ cursor: "not/a/cursor" }).set(auth(participant));
  assert.equal(invalidCursor.status, 400);
  assert.equal(invalidCursor.body.error.code, "INVALID_REVIEWER_CURSOR");
});

test("administrator member, transaction and audit directories are searchable and cursor-paginated", async () => {
  const administrator = await createActor("admin_directory_admin", ["ADMIN"]);
  const participant = await createActor("directory_member_a");
  const secondParticipant = await createActor("directory_member_b");
  const forbiddenUsers = await request(app).get("/v1/admin/users").set(auth(participant));
  const forbiddenTransactions = await request(app).get("/v1/admin/transactions").set(auth(participant));
  const forbiddenAudit = await request(app).get("/v1/admin/audit-history").set(auth(participant));
  assert.deepEqual([forbiddenUsers.status, forbiddenTransactions.status, forbiddenAudit.status], [403, 403, 403]);

  const twoActorCampaignId = `0000_phase9_two_actor_campaign_${suffix}`;
  await adminDb.collection("quizzes").doc(twoActorCampaignId).set({
    id: twoActorCampaignId, title: "Two actor governance fixture", challengeType: "STANDARD",
    visibility: "PUBLIC", status: "REGISTRATION_OPEN", creatorId: participant.uid,
    reviewerId: secondParticipant.uid, reviewerApproved: true, moderatorApproved: false,
  });
  const campaignOversight = await request(app).get("/v1/admin/campaign-oversight")
    .query({ limit: 100 }).set(auth(administrator));
  assert.equal(campaignOversight.status, 200, JSON.stringify(campaignOversight.body));
  const twoActorRow = campaignOversight.body.rows.find((row: { quizId: string }) => row.quizId === twoActorCampaignId);
  assert.ok(twoActorRow, "campaign oversight should include the two-actor fixture");
  assert.equal(twoActorRow.signalCount, 0, "legacy per-challenge moderator assignment/approval must not be required");

  const payoutWithoutReason = await request(app).post("/v1/quizzes/nonexistent_reward/reward-payout/release")
    .set(auth(administrator)).send({});
  const payoutRequeryWithoutReason = await request(app).post("/v1/quizzes/nonexistent_reward/reward-payout/requery")
    .set(auth(administrator)).send({});
  const refundWithoutReason = await request(app).post("/v1/admin/quizzes/nonexistent_reward/reward-refund/release")
    .set(auth(administrator)).send({});
  assert.equal(payoutWithoutReason.status, 400);
  assert.equal(payoutWithoutReason.body.error.code, "PAYOUT_RELEASE_REASON_REQUIRED");
  assert.equal(payoutRequeryWithoutReason.status, 400);
  assert.equal(payoutRequeryWithoutReason.body.error.code, "PAYOUT_REQUERY_REASON_REQUIRED");
  assert.equal(refundWithoutReason.status, 400);
  assert.equal(refundWithoutReason.body.error.code, "REFUND_RELEASE_REASON_REQUIRED");

  const featuredWithoutReason = await request(app).patch("/v1/admin/homepage/featured-quiz")
    .set(auth(administrator)).send({ quizId: null });
  assert.equal(featuredWithoutReason.status, 400);
  assert.equal(featuredWithoutReason.body.error.code, "FEATURED_QUIZ_REASON_REQUIRED");

  const canonicalPublishWithoutReason = await request(app).post("/v1/master-questions/nonexistent_question/publish")
    .set(auth(administrator)).send({ expectedVersion: 1 });
  assert.equal(canonicalPublishWithoutReason.status, 400);
  assert.equal(canonicalPublishWithoutReason.body.error.code, "INVALID_PUBLICATION");

  const taxonomyCreateWithoutReason = await request(app).post("/v1/question-taxonomy")
    .set(auth(administrator)).send({
      id: `phase9_taxonomy_${suffix}`, name: "Phase 9 Taxonomy", slug: "phase-9-taxonomy",
      level: "SUBJECT", parentId: null,
    });
  const taxonomyUpdateWithoutReason = await request(app).patch("/v1/question-taxonomy/nonexistent")
    .set(auth(administrator)).send({ name: "Renamed taxonomy" });
  assert.equal(taxonomyCreateWithoutReason.status, 400);
  assert.equal(taxonomyCreateWithoutReason.body.error.code, "TAXONOMY_REASON_REQUIRED");
  assert.equal(taxonomyUpdateWithoutReason.status, 400);
  assert.equal(taxonomyUpdateWithoutReason.body.error.code, "TAXONOMY_REASON_REQUIRED");

  const previouslyFeatured = await adminDb.collection("quizzes").where("featuredOnHome", "==", true).get();
  const featureQuizId = `phase9_featured_two_actor_${suffix}`;
  await adminDb.collection("quizzes").doc(featureQuizId).set({
    id: featureQuizId, title: "Eligible two actor featured challenge",
    visibility: "PUBLIC", status: "REGISTRATION_OPEN",
    reviewerApproved: true, moderatorApproved: false,
  });
  const featureSet = await request(app).patch("/v1/admin/homepage/featured-quiz")
    .set(auth(administrator)).send({ quizId: featureQuizId, reason: "Feature this independently reviewed public challenge." });
  assert.equal(featureSet.status, 200, JSON.stringify(featureSet.body));
  assert.equal((await adminDb.collection("quizzes").doc(featureQuizId).get()).data()?.featuredOnHome, true);
  const featureAuditBeforeRetry = await adminDb.collection("audit_logs").where("targetId", "==", featureQuizId).get();
  const featureRetry = await request(app).patch("/v1/admin/homepage/featured-quiz")
    .set(auth(administrator)).send({ quizId: featureQuizId, reason: "Retry the already active homepage feature." });
  assert.equal(featureRetry.status, 200);
  assert.equal(featureRetry.body.alreadyApplied, true);
  const featureAuditAfterRetry = await adminDb.collection("audit_logs").where("targetId", "==", featureQuizId).get();
  assert.equal(featureAuditAfterRetry.size, featureAuditBeforeRetry.size);
  const restoreFeatured = adminDb.batch();
  previouslyFeatured.docs.forEach((doc) => restoreFeatured.set(doc.ref, { featuredOnHome: true }, { merge: true }));
  restoreFeatured.set(adminDb.collection("quizzes").doc(featureQuizId), { featuredOnHome: false }, { merge: true });
  await restoreFeatured.commit();
  const progressionActivateWithoutReason = await request(app).post("/v1/progression/admin/rulesets/nonexistent/activate")
    .set(auth(administrator)).send({ confirm: true });
  const progressionEnableWithoutReason = await request(app).post("/v1/progression/admin/enable")
    .set(auth(administrator)).send({ confirm: true });
  const progressionDisableWithoutReason = await request(app).post("/v1/progression/admin/disable")
    .set(auth(administrator)).send({ confirm: true });
  for (const response of [progressionActivateWithoutReason, progressionEnableWithoutReason, progressionDisableWithoutReason]) {
    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, "PROGRESSION_REASON_REQUIRED");
  }

  const memberFirst: SupertestResponse = await request(app).get("/v1/admin/users")
    .query({ q: "directory_member_", limit: 1 }).set(auth(administrator));
  assert.equal(memberFirst.status, 200, JSON.stringify(memberFirst.body));
  assert.equal(memberFirst.body.users.length, 1);
  assert.ok(memberFirst.body.nextCursor);
  const memberSecond: SupertestResponse = await request(app).get("/v1/admin/users")
    .query({ q: "directory_member_", limit: 1, cursor: memberFirst.body.nextCursor })
    .set(auth(administrator));
  assert.equal(memberSecond.status, 200, JSON.stringify(memberSecond.body));
  assert.equal(memberSecond.body.users.length, 1);
  assert.equal(memberSecond.body.nextCursor, null);
  assert.deepEqual(
    new Set([memberFirst.body.users[0].uid, memberSecond.body.users[0].uid]),
    new Set([participant.uid, secondParticipant.uid]),
  );
  const invalidMemberCursor = await request(app).get("/v1/admin/users")
    .query({ cursor: "invalid/cursor" }).set(auth(administrator));
  assert.equal(invalidMemberCursor.status, 400);
  assert.equal(invalidMemberCursor.body.error.code, "INVALID_ADMIN_CURSOR");

  const quizId = `directory_tx_${suffix}`;
  const txCollection = adminDb.collection("transactions");
  await Promise.all([
    txCollection.doc(`directory_tx_a_${suffix}`).set({
      quizId, userId: participant.uid, provider: "SANDBOX", status: "PENDING",
      reference: `directory_tx_reference_a_${suffix}`, amountMinor: 1200, currency: "NGN",
      createdAt: new Date(Date.now() + 1),
    }),
    txCollection.doc(`directory_tx_b_${suffix}`).set({
      quizId, userId: secondParticipant.uid, provider: "SANDBOX", status: "VERIFIED",
      reference: `directory_tx_reference_b_${suffix}`, amountMinor: 2400, currency: "NGN",
      createdAt: new Date(Date.now() + 2),
    }),
  ]);
  const transactionFirst: SupertestResponse = await request(app).get("/v1/admin/transactions")
    .query({ q: `directory_tx_${suffix}`, limit: 1 }).set(auth(administrator));
  assert.equal(transactionFirst.status, 200, JSON.stringify(transactionFirst.body));
  assert.equal(transactionFirst.body.transactions.length, 1);
  assert.ok(transactionFirst.body.nextCursor);
  const transactionSecond: SupertestResponse = await request(app).get("/v1/admin/transactions")
    .query({ q: `directory_tx_${suffix}`, limit: 1, cursor: transactionFirst.body.nextCursor })
    .set(auth(administrator));
  assert.equal(transactionSecond.status, 200, JSON.stringify(transactionSecond.body));
  assert.equal(transactionSecond.body.transactions.length, 1);
  assert.equal(transactionSecond.body.nextCursor, null);
  assert.notEqual(transactionFirst.body.transactions[0].id, transactionSecond.body.transactions[0].id);
  const invalidTransactionCursor = await request(app).get("/v1/admin/transactions")
    .query({ cursor: "missing_transaction_cursor" }).set(auth(administrator));
  assert.equal(invalidTransactionCursor.status, 400);
  assert.equal(invalidTransactionCursor.body.error.code, "INVALID_ADMIN_CURSOR");
  const filteredTransactions = await request(app).get("/v1/admin/transactions")
    .query({ q: `directory_tx_${suffix}`, status: "VERIFIED" }).set(auth(administrator));
  assert.equal(filteredTransactions.status, 200);
  assert.equal(filteredTransactions.body.transactions.length, 1);
  assert.equal(filteredTransactions.body.transactions[0].status, "VERIFIED");

  const proposalCollection = adminDb.collection("category_proposals");
  await Promise.all([
    proposalCollection.doc(`directory_category_a_${suffix}`).set({
      name: `phase9_directory_category_${suffix}_A`, description: "Searchable category proposal fixture A.",
      tags: ["directory"], status: "PENDING", proposedBy: participant.uid, proposedByName: "Directory member A",
      createdAt: new Date(Date.now() + 5),
    }),
    proposalCollection.doc(`directory_category_b_${suffix}`).set({
      name: `phase9_directory_category_${suffix}_B`, description: "Searchable category proposal fixture B.",
      tags: ["directory"], status: "PENDING", proposedBy: secondParticipant.uid, proposedByName: "Directory member B",
      createdAt: new Date(Date.now() + 6),
    }),
  ]);
  const categoryFirst: SupertestResponse = await request(app).get("/v1/admin/categories/proposals")
    .query({ q: `phase9_directory_category_${suffix}`, status: "PENDING", limit: 1 }).set(auth(administrator));
  assert.equal(categoryFirst.status, 200, JSON.stringify(categoryFirst.body));
  assert.equal(categoryFirst.body.proposals.length, 1);
  assert.ok(categoryFirst.body.nextCursor);
  const categorySecond: SupertestResponse = await request(app).get("/v1/admin/categories/proposals")
    .query({ q: `phase9_directory_category_${suffix}`, status: "PENDING", limit: 1, cursor: categoryFirst.body.nextCursor })
    .set(auth(administrator));
  assert.equal(categorySecond.status, 200, JSON.stringify(categorySecond.body));
  assert.equal(categorySecond.body.proposals.length, 1);
  assert.equal(categorySecond.body.nextCursor, null);
  assert.notEqual(categoryFirst.body.proposals[0].id, categorySecond.body.proposals[0].id);

  const auditCollection = adminDb.collection("audit_logs");
  await Promise.all([
    auditCollection.doc(`directory_audit_a_${suffix}`).set({
      actorId: administrator.uid, actorName: "Directory administrator",
      action: "DIRECTORY_AUDIT_ACTION", targetId: quizId,
      summary: `Directory audit search fixture ${suffix} A`, createdAt: new Date(Date.now() + 3),
    }),
    auditCollection.doc(`directory_audit_b_${suffix}`).set({
      actorId: administrator.uid, actorName: "Directory administrator",
      action: "DIRECTORY_AUDIT_ACTION", targetId: quizId,
      summary: `Directory audit search fixture ${suffix} B`, createdAt: new Date(Date.now() + 4),
    }),
  ]);
  const auditFirst: SupertestResponse = await request(app).get("/v1/admin/audit-history")
    .query({ q: `directory audit search fixture ${suffix}`, action: "directory_audit", limit: 1 })
    .set(auth(administrator));
  assert.equal(auditFirst.status, 200, JSON.stringify(auditFirst.body));
  assert.equal(auditFirst.body.entries.length, 1);
  assert.ok(auditFirst.body.nextCursor);
  const auditSecond: SupertestResponse = await request(app).get("/v1/admin/audit-history")
    .query({ q: `directory audit search fixture ${suffix}`, action: "directory_audit", limit: 1, cursor: auditFirst.body.nextCursor })
    .set(auth(administrator));
  assert.equal(auditSecond.status, 200, JSON.stringify(auditSecond.body));
  assert.equal(auditSecond.body.entries.length, 1);
  assert.equal(auditSecond.body.nextCursor, null);
  assert.notEqual(auditFirst.body.entries[0].id, auditSecond.body.entries[0].id);
  const invalidAuditCursor = await request(app).get("/v1/admin/audit-history")
    .query({ cursor: "missing_audit_cursor" }).set(auth(administrator));
  assert.equal(invalidAuditCursor.status, 400);
  assert.equal(invalidAuditCursor.body.error.code, "INVALID_ADMIN_CURSOR");
  const filteredAudit = await request(app).get("/v1/admin/audit-history")
    .query({ actorId: administrator.uid, targetId: quizId, limit: 10 }).set(auth(administrator));
  assert.equal(filteredAudit.status, 200);
  assert.ok(filteredAudit.body.entries.some((entry: { id: string }) => entry.id === `directory_audit_a_${suffix}`));
});
