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
const advancementCollections = [
  "advancement_goals",
  "advancement_plans",
  "advancement_actions",
  "advancement_milestones",
  "upshift_learning_progress",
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

async function createActor(label: string): Promise<Actor> {
  const email = `${label}-${suffix}@example.test`;
  const password = `Quizare-Advancement-${suffix}-2026!`;
  const user = await adminAuth.createUser({ email, password, emailVerified: true, displayName: label });
  createdUids.push(user.uid);
  await adminAuth.setCustomUserClaims(user.uid, { roles: [], admin: false });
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

async function deleteOwnedRecords(collectionName: string, uid: string): Promise<void> {
  const snapshot = await adminDb.collection(collectionName).where("uid", "==", uid).get();
  for (let offset = 0; offset < snapshot.docs.length; offset += 400) {
    const batch = adminDb.batch();
    snapshot.docs.slice(offset, offset + 400).forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
  }
}

async function cleanup(): Promise<void> {
  for (const uid of createdUids) {
    for (const collectionName of advancementCollections) {
      await deleteOwnedRecords(collectionName, uid).catch(() => {});
    }
    await adminDb.collection("advancement_profiles").doc(uid).delete().catch(() => {});
    const resultDocs = await adminDb.collection("quiz_results").where("userId", "==", uid).get();
    for (const resultDoc of resultDocs.docs) await resultDoc.ref.delete().catch(() => {});
    await adminDb.collection("users").doc(uid).delete().catch(() => {});
    await adminAuth.deleteUser(uid).catch(() => {});
  }
}

after(async () => { await cleanup(); });

test("UPSHIFT Advancement API enforces ownership, goal concurrency, plan approval and action evidence", async () => {
  const owner = await createActor("advancement_owner");
  const other = await createActor("advancement_other");

  const unauthenticated = await request(app).get("/v1/advancement/today");
  assert.equal(unauthenticated.status, 401);

  const invalidProfile = await request(app).put("/v1/advancement/profile").set(auth(owner)).send({
    uid: other.uid,
    professionalIdentity: { profession: "Pharmacist" },
  });
  assert.equal(invalidProfile.status, 400);

  const savedProfile = await request(app).put("/v1/advancement/profile").set(auth(owner)).send({
    professionalIdentity: {
      profession: "Pharmacist",
      role: "Community pharmacist",
      industry: "Healthcare",
      experienceLevel: "Experienced professional",
    },
    selfReportedSkills: ["Inventory analysis", "Operational review"],
    interests: ["Pharmacy operations"],
    ambitions: ["Create a market-testable advisory service"],
    availableTime: "Five hours per week",
    resourceConstraints: ["No additional full-time staff"],
    preferredWorkingStyle: "Project-based",
    communicationPreferences: ["Written summaries"],
  });
  assert.equal(savedProfile.status, 200);
  assert.equal(savedProfile.body.profile.uid, owner.uid);
  assert.equal(savedProfile.body.profile.schemaVersion, 1);
  assert.equal(savedProfile.body.profile.profileCompleteness, 100);
  assert.equal(savedProfile.body.profile.currentPrimaryGoalId, null);
  assert.equal(typeof savedProfile.body.profile.lastReviewedAtMs, "number");

  const otherProfile = await request(app).get("/v1/advancement/profile").set(auth(other));
  assert.equal(otherProfile.status, 200);
  assert.equal(otherProfile.body.profile, null);

  const firstToday = await request(app).get("/v1/advancement/today").set(auth(owner));
  assert.equal(firstToday.status, 200);
  assert.equal(firstToday.body.today.primaryGoal, null);
  assert.equal(firstToday.body.today.recommendation.title, "Start with your experience");

  const goalInput = {
    title: "Package a stock reliability advisory sprint",
    description: "Develop and validate a scoped service for independent pharmacy operators.",
    category: "Professional opportunity",
    desiredOutcome: "Complete one buyer-led market test of a reviewed service offer.",
    baseline: "No packaged offer",
    target: "One market-testable offer",
    measurementMethod: "Record buyer response and evidence from the test",
    targetDate: "2027-02-28",
    constraints: ["Five hours per week"],
    priority: "high",
  };

  const createdGoals = await Promise.all(["Goal A", "Goal B", "Goal C"].map((title) =>
    request(app).post("/v1/advancement/goals").set(auth(owner)).send({ ...goalInput, title }),
  ));
  assert.deepEqual(createdGoals.map((response) => response.status), [201, 201, 201]);
  const goalIds = createdGoals.map((response) => response.body.goal.id as string);

  const crossUserGoal = await request(app).get(`/v1/advancement/goals/${goalIds[0]}`).set(auth(other));
  assert.equal(crossUserGoal.status, 404);
  const otherGoals = await request(app).get("/v1/advancement/goals").set(auth(other));
  assert.deepEqual(otherGoals.body.goals, []);

  const concurrentActivation = await Promise.all([
    request(app).post(`/v1/advancement/goals/${goalIds[0]}/activate`).set(auth(owner)).send({}),
    request(app).post(`/v1/advancement/goals/${goalIds[1]}/activate`).set(auth(owner)).send({}),
  ]);
  assert.deepEqual(concurrentActivation.map((response) => response.status).sort(), [200, 409]);
  const winner = concurrentActivation.find((response) => response.status === 200)!;
  const activeGoalId = winner.body.goal.id as string;
  const activeGoals = (await request(app).get("/v1/advancement/goals").set(auth(owner))).body.goals
    .filter((goal: { status: string }) => goal.status === "active");
  assert.equal(activeGoals.length, 1);
  assert.equal(activeGoals[0].id, activeGoalId);

  const blockedActivation = await request(app).post(`/v1/advancement/goals/${goalIds[2]}/activate`).set(auth(owner)).send({});
  assert.equal(blockedActivation.status, 409);
  assert.equal(blockedActivation.body.error.code, "ACTIVE_PRIMARY_GOAL_EXISTS");

  const invalidSystemPatch = await request(app).patch(`/v1/advancement/goals/${activeGoalId}`)
    .set(auth(owner)).send({ status: "achieved", uid: other.uid });
  assert.equal(invalidSystemPatch.status, 400);

  const planInput = {
    strategySummary: "Interview target buyers, validate the operational problem, and shape a scoped advisory sprint.",
    assumptions: ["The target buyer recognises the problem", "A short diagnostic is deliverable"],
    milestones: [{
      title: "Buyer discovery",
      successCriteria: "Complete five documented interviews with independent pharmacy operators",
      dueDate: "2027-01-15",
    }],
    weeklyFocus: ["Buyer interviews", "Evidence review"],
    recommendedLearningRefs: ["lesson:buyer-discovery"],
    recommendedProjectRefs: [],
    recommendedChallengeRefs: [],
  };

  const firstPlanResponse = await request(app).post(`/v1/advancement/goals/${activeGoalId}/plans`).set(auth(owner)).send(planInput);
  assert.equal(firstPlanResponse.status, 201);
  const firstPlanId = firstPlanResponse.body.plan.id as string;
  assert.equal(firstPlanResponse.body.plan.version, 1);
  assert.equal(firstPlanResponse.body.plan.approvalStatus, "draft");

  const firstApproval = await request(app).post(`/v1/advancement/plans/${firstPlanId}/approve`).set(auth(owner)).send({});
  assert.equal(firstApproval.status, 200);
  assert.equal(firstApproval.body.plan.approvalStatus, "approved");
  const firstMilestones = await request(app).get(`/v1/advancement/goals/${activeGoalId}/milestones`).set(auth(owner));
  assert.equal(firstMilestones.status, 200);
  assert.equal(firstMilestones.body.milestones.length, 1);
  assert.equal(firstMilestones.body.milestones[0].status, "not_started");
  const firstMilestoneId = firstMilestones.body.milestones[0].id as string;

  const secondPlanResponse = await request(app).post(`/v1/advancement/goals/${activeGoalId}/plans`).set(auth(owner)).send({
    ...planInput,
    strategySummary: "Refine the buyer discovery approach and narrow the service scope using new evidence.",
  });
  assert.equal(secondPlanResponse.status, 201);
  const secondPlanId = secondPlanResponse.body.plan.id as string;
  assert.equal(secondPlanResponse.body.plan.version, 2);
  const secondApproval = await request(app).post(`/v1/advancement/plans/${secondPlanId}/approve`).set(auth(owner)).send({});
  assert.equal(secondApproval.status, 200);
  assert.equal(secondApproval.body.plan.supersedesPlanId, firstPlanId);

  const staleMilestoneCompletion = await request(app).post(`/v1/advancement/milestones/${firstMilestoneId}/complete`)
    .set(auth(owner)).send({ evidenceRefs: [{ sourceSystem: "user_reported", resourceType: "document", resourceId: "old_evidence" }] });
  assert.equal(staleMilestoneCompletion.status, 409);
  assert.equal(staleMilestoneCompletion.body.error.code, "MILESTONE_PLAN_SUPERSEDED");

  const currentMilestones = await request(app).get(`/v1/advancement/goals/${activeGoalId}/milestones`).set(auth(owner));
  const currentMilestone = currentMilestones.body.milestones.find((item: { planId: string }) => item.planId === secondPlanId);
  assert.ok(currentMilestone);
  assert.equal(currentMilestone.status, "not_started");

  const crossUserMilestone = await request(app).post(`/v1/advancement/milestones/${currentMilestone.id}/start`).set(auth(other)).send({});
  assert.equal(crossUserMilestone.status, 404);

  const startedMilestone = await request(app).post(`/v1/advancement/milestones/${currentMilestone.id}/start`).set(auth(owner)).send({});
  assert.equal(startedMilestone.status, 200);
  assert.equal(startedMilestone.body.milestone.status, "in_progress");

  const missingMilestoneEvidence = await request(app).post(`/v1/advancement/milestones/${currentMilestone.id}/complete`)
    .set(auth(owner)).send({});
  assert.equal(missingMilestoneEvidence.status, 400);
  assert.equal(missingMilestoneEvidence.body.error.code, "MILESTONE_EVIDENCE_REQUIRED");

  const completedMilestone = await request(app).post(`/v1/advancement/milestones/${currentMilestone.id}/complete`)
    .set(auth(owner)).send({
      evidenceRefs: [{ sourceSystem: "external", resourceType: "interview_log", resourceId: "interviews_001", label: "Buyer interview record" }],
    });
  assert.equal(completedMilestone.status, 200);
  assert.equal(completedMilestone.body.milestone.status, "achieved");
  assert.equal(typeof completedMilestone.body.milestone.achievedAtMs, "number");
  assert.equal(completedMilestone.body.milestone.evidenceRefs[0].provenance, "user_reported");

  const previousPlan = await request(app).get(`/v1/advancement/plans/${firstPlanId}`).set(auth(owner));
  assert.equal(previousPlan.status, 200);
  assert.equal(previousPlan.body.plan.approvalStatus, "superseded");
  const supersededMilestones = await request(app).get(`/v1/advancement/goals/${activeGoalId}/milestones`).set(auth(owner));
  assert.equal(supersededMilestones.body.milestones.filter((milestone: { status: string }) => milestone.status === "superseded").length, 1);

  const stalePlanAction = await request(app).post("/v1/advancement/actions").set(auth(owner)).send({
    goalId: activeGoalId,
    planId: firstPlanId,
    title: "Use a superseded plan",
    description: "This action must not become active work.",
    actionType: "review",
  });
  assert.equal(stalePlanAction.status, 409);
  assert.equal(stalePlanAction.body.error.code, "PLAN_NOT_CURRENT");

  const actionResponse = await request(app).post("/v1/advancement/actions").set(auth(owner)).send({
    goalId: activeGoalId,
    planId: secondPlanId,
    title: "Prepare the buyer interview guide",
    description: "Draft five neutral questions for independent community pharmacy operators.",
    actionType: "research",
    scheduledDate: "2027-01-05",
  });
  assert.equal(actionResponse.status, 201);
  const actionId = actionResponse.body.action.id as string;
  assert.equal(actionResponse.body.action.status, "suggested");

  const suggestedToday = await request(app).get("/v1/advancement/today").set(auth(owner));
  assert.equal(suggestedToday.status, 200);
  assert.equal(suggestedToday.body.today.primaryGoal.id, activeGoalId);
  assert.equal(suggestedToday.body.today.approvedPlan.id, secondPlanId);
  assert.equal(suggestedToday.body.today.nextAction.id, actionId);
  assert.match(suggestedToday.body.today.nextAction.reason, /approved plan/i);

  const crossUserAction = await request(app).post(`/v1/advancement/actions/${actionId}/accept`).set(auth(other)).send({});
  assert.equal(crossUserAction.status, 404);

  const accepted = await request(app).post(`/v1/advancement/actions/${actionId}/accept`).set(auth(owner)).send({});
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.action.status, "accepted");
  const started = await request(app).post(`/v1/advancement/actions/${actionId}/start`).set(auth(owner)).send({});
  assert.equal(started.status, 200);
  assert.equal(started.body.action.status, "in_progress");

  const missingActionEvidence = await request(app)
    .post(`/v1/advancement/actions/${actionId}/complete`)
    .set(auth(owner))
    .send({});
  assert.equal(missingActionEvidence.status, 400);
  assert.equal(missingActionEvidence.body.error.code, "ACTION_EVIDENCE_REQUIRED");

  const completed = await request(app).post(`/v1/advancement/actions/${actionId}/complete`).set(auth(owner)).send({
    evidenceRefs: [{
      sourceSystem: "quizare",
      resourceType: "document",
      resourceId: "evidence_123",
      label: "Interview guide draft",
    }],
  });
  assert.equal(completed.status, 200);
  assert.equal(completed.body.action.status, "completed");
  assert.deepEqual(completed.body.action.completionEvidenceRefs[0], {
    sourceSystem: "quizare",
    resourceType: "document",
    resourceId: "evidence_123",
    label: "Interview guide draft",
    provenance: "user_reported",
  });

  const learningActionResponse = await request(app).post("/v1/advancement/actions").set(auth(owner)).send({
    goalId: activeGoalId,
    planId: secondPlanId,
    title: "Complete the buyer discovery lesson",
    description: "Study the relevant UPSHIFT learning material and link its completion record.",
    actionType: "learn",
  });
  assert.equal(learningActionResponse.status, 201);
  const learningActionId = learningActionResponse.body.action.id as string;
  await request(app).post(`/v1/advancement/actions/${learningActionId}/accept`).set(auth(owner)).send({});
  await request(app).post(`/v1/advancement/actions/${learningActionId}/start`).set(auth(owner)).send({});

  const incompleteLink = await request(app)
    .post(`/v1/advancement/actions/${learningActionId}/complete-learning/find-a-real-problem`)
    .set(auth(owner)).send({});
  assert.equal(incompleteLink.status, 409);
  assert.equal(incompleteLink.body.error.code, "LEARNING_COMPLETION_REQUIRED");

  const lessonProgressId = `${owner.uid}_find-a-real-problem`;
  await adminDb.collection("upshift_learning_progress").doc(lessonProgressId).set({
    id: lessonProgressId,
    uid: owner.uid,
    lessonId: "find-a-real-problem",
    pathVersion: 1,
    status: "completed",
    startedAtMs: Date.now() - 60_000,
    completedAtMs: Date.now(),
    currentSlideIndex: 2,
    updatedAtMs: Date.now(),
  });

  const crossUserLessonLink = await request(app)
    .post(`/v1/advancement/actions/${learningActionId}/complete-learning/find-a-real-problem`)
    .set(auth(other)).send({});
  assert.equal(crossUserLessonLink.status, 404);

  const linkedLesson = await request(app)
    .post(`/v1/advancement/actions/${learningActionId}/complete-learning/find-a-real-problem`)
    .set(auth(owner)).send({});
  assert.equal(linkedLesson.status, 200);
  assert.equal(linkedLesson.body.action.status, "completed");
  assert.deepEqual(linkedLesson.body.action.completionEvidenceRefs[0], {
    sourceSystem: "upshift",
    resourceType: "completed_lesson",
    resourceId: "find-a-real-problem",
    label: "Find a problem worth solving",
    provenance: "system_recorded",
  });

  const repeatedLessonLink = await request(app)
    .post(`/v1/advancement/actions/${learningActionId}/complete-learning/find-a-real-problem`)
    .set(auth(owner)).send({});
  assert.equal(repeatedLessonLink.status, 200);
  assert.equal(repeatedLessonLink.body.action.completionEvidenceRefs.length, 1);

  const completedToday = await request(app).get("/v1/advancement/today").set(auth(owner));
  assert.equal(completedToday.body.today.nextAction, null);
  assert.equal(completedToday.body.today.recommendation.title, "Choose the first action");

  const paused = await request(app).post(`/v1/advancement/goals/${activeGoalId}/pause`).set(auth(owner)).send({});
  assert.equal(paused.status, 200);
  assert.equal(paused.body.goal.status, "paused");
  const pausedProfile = await request(app).get("/v1/advancement/profile").set(auth(owner));
  assert.equal(pausedProfile.body.profile.currentPrimaryGoalId, null);

  const resumed = await request(app).post(`/v1/advancement/goals/${activeGoalId}/activate`).set(auth(owner)).send({});
  assert.equal(resumed.status, 200);
  assert.equal(resumed.body.goal.status, "active");
  const achieved = await request(app).post(`/v1/advancement/goals/${activeGoalId}/complete`).set(auth(owner)).send({});
  assert.equal(achieved.status, 200);
  assert.equal(achieved.body.goal.status, "achieved");
  const finalProfile = await request(app).get("/v1/advancement/profile").set(auth(owner));
  assert.equal(finalProfile.body.profile.currentPrimaryGoalId, null);

  const reactivation = await request(app).post(`/v1/advancement/goals/${activeGoalId}/activate`).set(auth(owner)).send({});
  assert.equal(reactivation.status, 409);

  const nextGoalActivation = await request(app).post(`/v1/advancement/goals/${goalIds[2]}/activate`).set(auth(owner)).send({});
  assert.equal(nextGoalActivation.status, 200);

  const oldDraftPlan = await request(app).post(`/v1/advancement/goals/${goalIds[2]}/plans`).set(auth(owner)).send(planInput);
  const newestDraftPlan = await request(app).post(`/v1/advancement/goals/${goalIds[2]}/plans`).set(auth(owner)).send({
    ...planInput,
    strategySummary: "Use the newest evidence to refine the delivery approach and success criteria.",
  });
  assert.equal(oldDraftPlan.status, 201);
  assert.equal(newestDraftPlan.status, 201);
  assert.equal(oldDraftPlan.body.plan.version, 1);
  assert.equal(newestDraftPlan.body.plan.version, 2);

  const staleDraftApproval = await request(app).post(`/v1/advancement/plans/${oldDraftPlan.body.plan.id}/approve`).set(auth(owner)).send({});
  assert.equal(staleDraftApproval.status, 409);
  assert.equal(staleDraftApproval.body.error.code, "PLAN_VERSION_STALE");
  const latestDraftApproval = await request(app).post(`/v1/advancement/plans/${newestDraftPlan.body.plan.id}/approve`).set(auth(owner)).send({});
  assert.equal(latestDraftApproval.status, 200);
  assert.equal(latestDraftApproval.body.plan.approvalStatus, "approved");

  // Only a moderator-finalized standard result belonging to this account is trusted.
  const challengeActionRef = adminDb.collection("advancement_actions").doc();
  const challengePlanId = newestDraftPlan.body.plan.id as string;
  await challengeActionRef.set({
    id: challengeActionRef.id, uid: owner.uid, goalId: goalIds[2], planId: challengePlanId,
    planVersion: newestDraftPlan.body.plan.version, title: "Complete a governed challenge",
    description: "Participate in a finalized QUIZARE competition.", actionType: "challenge",
    status: "in_progress", completionEvidenceRefs: [], acceptedAtMs: Date.now(),
    startedAtMs: Date.now(), completedAtMs: null, createdAtMs: Date.now(), updatedAtMs: Date.now(),
  });
  const quizId = `verified_competition_${suffix}`;
  await adminDb.collection("quizzes").doc(quizId).set({
    id: quizId, status: "RESULTS_FINALIZED", challengeType: "STANDARD",
  });
  await adminDb.collection("leaderboards").doc(quizId).set({
    id: quizId, quizId, status: "FINALIZED",
    entries: [{ userId: owner.uid, completionStatus: "VERIFIED", rank: 4 }],
  });
  // Portfolio projection reads the canonical finalized participant result record,
  // not the leaderboard aggregate used by the trusted linking transaction.
  await adminDb.collection("quiz_results").doc(`${quizId}_${owner.uid}`).set({
    quizId, userId: owner.uid, completionStatus: "VERIFIED", finalized: true,
    quizTitle: "Verified portfolio competition", score: 86, rank: 4, completedAtMs: Date.now(),
  });
  const linkedCompetition = await request(app)
    .post(`/v1/advancement/actions/${challengeActionRef.id}/complete-competition/${quizId}`)
    .set(auth(owner)).send({});
  assert.equal(linkedCompetition.status, 200);
  assert.equal(linkedCompetition.body.action.status, "completed");
  assert.equal(linkedCompetition.body.action.completionEvidenceRefs[0].sourceSystem, "quizare");
  assert.equal(linkedCompetition.body.action.completionEvidenceRefs[0].resourceType, "finalized_competition_result");
  assert.equal(linkedCompetition.body.action.completionEvidenceRefs[0].provenance, "system_recorded");

  const repeatedCompetitionLink = await request(app)
    .post(`/v1/advancement/actions/${challengeActionRef.id}/complete-competition/${quizId}`)
    .set(auth(owner)).send({});
  assert.equal(repeatedCompetitionLink.status, 200);
  assert.equal(repeatedCompetitionLink.body.action.completionEvidenceRefs.length, 1);

  const crossUserCompetitionLink = await request(app)
    .post(`/v1/advancement/actions/${challengeActionRef.id}/complete-competition/${quizId}`)
    .set(auth(other)).send({});
  assert.equal(crossUserCompetitionLink.status, 404);

  const ownerPortfolio = await request(app)
    .get("/v1/advancement/portfolio")
    .set(auth(owner));
  assert.equal(ownerPortfolio.status, 200);
  assert.equal(ownerPortfolio.body.visibility, "private");
  assert.equal(ownerPortfolio.body.summary.verifiedCompetitionResults, 1);
  assert.equal(ownerPortfolio.body.competitionResults[0].verification, "moderator_finalized");
  assert.equal(ownerPortfolio.body.sharing.enabled, false);

  const otherPortfolio = await request(app)
    .get("/v1/advancement/portfolio")
    .set(auth(other));
  assert.equal(otherPortfolio.status, 200);
  assert.equal(otherPortfolio.body.summary.verifiedCompetitionResults, 0);
  assert.equal(otherPortfolio.body.competitionResults.length, 0);
});
