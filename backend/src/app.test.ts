import assert from "node:assert/strict";
import { describe, it } from "node:test";
import express from "express";
import type { DecodedIdToken } from "firebase-admin/auth";
import request from "supertest";
import { createApp, mountQuizareApi } from "./app.js";
import { createRequireAuth } from "./middleware/require-auth.js";

const app = createApp({ firestoreReadinessProbe: async () => {} });

describe("QUIZARE API foundation", () => {
  it("exposes a liveness endpoint without authentication", async () => {
    const response = await request(app).get("/health/live");
    assert.equal(response.status, 200);
    assert.equal(response.body.status, "ok");
  });

  it("reports ready when the Firestore dependency probe succeeds", async () => {
    const response = await request(app).get("/health/ready");
    assert.equal(response.status, 200);
    assert.equal(response.body.status, "ready");
  });

  it("reports unavailable when the Firestore dependency probe fails without leaking details", async () => {
    const unavailableApp = createApp({
      firestoreReadinessProbe: async () => {
        throw new Error("private Firestore IAM or credential detail");
      },
    });
    const response = await request(unavailableApp).get("/health/ready");
    assert.equal(response.status, 503);
    assert.deepEqual(response.body, {
      status: "not_ready",
      service: "quizare-api",
      error: { code: "DEPENDENCY_UNAVAILABLE", message: "A required service is unavailable." },
    });
    assert.equal(JSON.stringify(response.body).includes("private Firestore"), false);
  });

  it("allows the PUT method used by advancement profile writes in CORS preflight", async () => {
    const corsApp = express();
    mountQuizareApi(corsApp, { firestoreReadinessProbe: async () => {} }, { allowSameOrigin: true });
    const response = await request(corsApp)
      .options("/v1/advancement/profile")
      .set("Origin", "http://quizare.test")
      .set("Host", "quizare.test")
      .set("Access-Control-Request-Method", "PUT")
      .set("Access-Control-Request-Headers", "authorization,content-type,x-file-name");

    assert.equal(response.status, 204);
    assert.match(response.headers["access-control-allow-methods"] ?? "", /\bPUT\b/);
    assert.equal(response.headers["access-control-allow-origin"], "http://quizare.test");
    assert.match(response.headers["access-control-allow-headers"] ?? "", /\bx-file-name\b/i);
  });

  it("keeps public professional profile lookup anonymous while returning no private-by-default profile", async () => {
    const response = await request(app).get("/v1/public/profiles/x");
    assert.equal(response.status, 404);
    assert.equal(response.body.error.code, "PUBLIC_PROFILE_NOT_FOUND");
  });

  it("rejects an unauthenticated identity request", async () => {
    const response = await request(app).get("/v1/me");
    assert.equal(response.status, 401);
    assert.equal(response.body.error.code, "UNAUTHENTICATED");
  });

  it("rejects a malformed bearer token", async () => {
    const response = await request(app).get("/v1/me").set("Authorization", "Bearer invalid");
    assert.equal(response.status, 401);
  });

  it("protects persistent profile reads and updates with Firebase authentication", async () => {
    const activity = await request(app).get("/v1/me/activity");
    const read = await request(app).get("/v1/me/profile");
    const update = await request(app).patch("/v1/me/profile").send({
      displayName: "Ada Okafor", handle: "ada_okafor", bio: "Learner",
    });
    assert.equal(activity.status, 401);
    assert.equal(read.status, 401);
    assert.equal(update.status, 401);
  });

  it("protects all advancement profile, goal, plan, action and Today routes with Firebase authentication", async () => {
    const responses = await Promise.all([
      request(app).get("/v1/advancement/profile"),
      request(app).put("/v1/advancement/profile").send({}),
      request(app).get("/v1/advancement/profile/sharing"),
      request(app).put("/v1/advancement/profile/sharing").send({ visibility: "public", fields: {} }),
      request(app).get("/v1/advancement/goals"),
      request(app).post("/v1/advancement/goals").send({}),
      request(app).get("/v1/advancement/goals/goal_test"),
      request(app).patch("/v1/advancement/goals/goal_test").send({}),
      request(app).post("/v1/advancement/goals/goal_test/activate").send({}),
      request(app).post("/v1/advancement/goals/goal_test/pause").send({}),
      request(app).post("/v1/advancement/goals/goal_test/complete").send({}),
      request(app).post("/v1/advancement/goals/goal_test/abandon").send({}),
      request(app).get("/v1/advancement/goals/goal_test/plans"),
      request(app).post("/v1/advancement/goals/goal_test/plans").send({}),
      request(app).get("/v1/advancement/plans/plan_test"),
      request(app).post("/v1/advancement/plans/plan_test/approve").send({}),
      request(app).get("/v1/advancement/actions"),
      request(app).post("/v1/advancement/actions").send({}),
      request(app).post("/v1/advancement/actions/action_test/accept").send({}),
      request(app).post("/v1/advancement/actions/action_test/start").send({}),
      request(app).post("/v1/advancement/actions/action_test/complete").send({}),
      request(app).post("/v1/advancement/actions/action_test/skip").send({}),
      request(app).get("/v1/advancement/goals/goal_test/milestones"),
      request(app).post("/v1/advancement/milestones/milestone_test/start").send({}),
      request(app).post("/v1/advancement/milestones/milestone_test/complete").send({ evidenceRefs: [] }),
      request(app).get("/v1/advancement/today"),
    ]);
    assert.ok(responses.every((response) => response.status === 401));
  });

  it("protects every opportunity, research, offer, artifact, review and market-test route with Firebase authentication", async () => {
    const responses = await Promise.all([
      request(app).get("/v1/opportunities"),
      request(app).post("/v1/opportunities").send({}),
      request(app).get("/v1/opportunities/opportunity_test"),
      request(app).put("/v1/opportunities/opportunity_test").send({}),
      request(app).patch("/v1/opportunities/opportunity_test/status").send({ status: "researching" }),
      request(app).post("/v1/opportunities/opportunity_test/research").send({}),
      request(app).post("/v1/opportunities/opportunity_test/offers").send({}),
      request(app).post("/v1/opportunities/opportunity_test/artifacts").send({}),
      request(app).post("/v1/opportunities/opportunity_test/reviews").send({}),
      request(app).post("/v1/opportunities/opportunity_test/market-tests").send({}),
      request(app).patch("/v1/opportunities/opportunity_test/market-tests/test_id/status").send({ status: "in_progress" }),
      request(app).post("/v1/opportunities/opportunity_test/market-tests/test_id/feedback").send({}),
    ]);
    assert.ok(responses.every((response) => response.status === 401));
  });

  it("protects UPSHIFT artifact file listing, upload, download and deletion with Firebase authentication", async () => {
    const responses = await Promise.all([
      request(app).get("/v1/upshift/files/opportunities/opportunity_test/artifacts/artifact_test/files"),
      request(app).post("/v1/upshift/files/opportunities/opportunity_test/artifacts/artifact_test/files")
        .set("Content-Type", "application/pdf").set("X-File-Name", "evidence.pdf").send(Buffer.from("private")),
      request(app).get("/v1/upshift/files/opportunities/opportunity_test/artifacts/artifact_test/files/file_test"),
      request(app).delete("/v1/upshift/files/opportunities/opportunity_test/artifacts/artifact_test/files/file_test"),
    ]);
    assert.ok(responses.every((response) => response.status === 401));
  });

  it("protects the persisted Learn path and lesson transitions with Firebase authentication", async () => {
    const responses = await Promise.all([
      request(app).get("/v1/learn/path"),
      request(app).get("/v1/learn/recommendations"),
      request(app).post("/v1/learn/lessons/find-a-real-problem/start").send({}),
      request(app).post("/v1/learn/lessons/find-a-real-problem/complete").send({}),
      request(app).get("/v1/learn/lessons/find-a-real-problem/feedback"),
      request(app).post("/v1/learn/lessons/find-a-real-problem/feedback").send({ rating: 5 }),
    ]);
    assert.ok(responses.every((response) => response.status === 401));
  });

  it("protects question repository reads, contributions, imports and review decisions with verified authentication", async () => {
    const list = await request(app).get("/v1/question-bank");
    const submit = await request(app).post("/v1/question-bank").send({});
    const importQuestion = await request(app).get("/v1/question-bank/question_test/quiz-payload");
    const review = await request(app).post("/v1/question-bank/question_test/review").send({ decision: "APPROVED", note: "Reviewed carefully." });
    const revise = await request(app).patch("/v1/question-bank/question_test").send({});
    const masterCreate = await request(app).post("/v1/master-questions").send({});
    const masterRead = await request(app).get("/v1/master-questions/master_question_test");
    const masterSearch = await request(app).get("/v1/master-questions/search?q=paracetamol");
    const masterAdminList = await request(app).get("/v1/master-questions/admin/list");
    const masterAdminDetail = await request(app).get("/v1/master-questions/mq_test/admin-detail");
    const masterImportList = await request(app).get("/v1/master-questions/imports/admin/list");
    const masterImportPreview = await request(app).post("/v1/master-questions/imports/preview?sourceName=test.csv").set("Content-Type", "text/csv").send("header");
    const masterImportStage = await request(app).post("/v1/master-questions/imports/mqi_0123456789abcdef0123456789abcdef/stage").send({});
    const masterTaxonomy = await request(app).get("/v1/master-questions/taxonomy");
    const masterRevision = await request(app).post("/v1/master-questions/master_question_test/revisions").send({});
    const masterSubmit = await request(app).post("/v1/master-questions/master_question_test/submit-for-review").send({ expectedVersion: 1 });
    const masterReview = await request(app).post("/v1/master-questions/master_question_test/review").send({ questionVersion: 1, decision: "APPROVED", note: "Reviewed." });
    const masterPublish = await request(app).post("/v1/master-questions/master_question_test/publish").send({ expectedVersion: 1 });
    for (const response of [list, submit, importQuestion, review, revise, masterCreate, masterRead, masterSearch, masterTaxonomy, masterRevision, masterSubmit, masterReview, masterPublish, masterAdminList, masterAdminDetail, masterImportList, masterImportPreview, masterImportStage]) assert.equal(response.status, 401);
  });

  it("returns only verified identity claims for a valid token", async () => {
    const protectedApp = express();
    protectedApp.get("/me", createRequireAuth(async (token) => {
      assert.equal(token, "valid-test-token");
      return { uid: "user-123", email: "person@example.com", email_verified: true, roles: ["REVIEWER"] } as unknown as DecodedIdToken;
    }, false), (req, res) => res.json({ uid: req.firebaseUser?.uid, roles: req.firebaseUser?.roles }));
    const response = await request(protectedApp).get("/me").set("Authorization", "Bearer valid-test-token");
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { uid: "user-123", roles: ["REVIEWER"] });
  });

  it("protects quiz workspace and member-directory routes with Firebase authentication", async () => {
    const mine = await request(app).get("/v1/quizzes/mine");
    const directory = await request(app).get("/v1/users/eligible");
    const registrations = await request(app).get("/v1/registrations/mine");
    const register = await request(app).post("/v1/quizzes/quiz_test/register").send({});
    const startAttempt = await request(app).post("/v1/attempts/quizzes/quiz_test/start").send({});
    const question = await request(app).get("/v1/attempts/attempt_test/question");
    const answer = await request(app).post("/v1/attempts/attempt_test/answer").send({ selectedOptionIndex: 0 });
    const resultReview = await request(app).get("/v1/results/quizzes/quiz_test/review");
    const close = await request(app).post("/v1/results/quizzes/quiz_test/close").send({});
    const review = await request(app).post("/v1/results/quizzes/quiz_test/attempts/attempt_test/review").send({ decision: "CLEARED", note: "Reviewed and verified." });
    const finalize = await request(app).post("/v1/results/quizzes/quiz_test/finalize").send({});
    const leaderboard = await request(app).get("/v1/results/quizzes/quiz_test/leaderboard");
    const appeal = await request(app).post("/v1/results/attempts/attempt_test/appeal").send({ reason: "I would like this reviewed." });
    const myResults = await request(app).get("/v1/results/mine");
    const updateQuestionSet = await request(app).patch("/v1/quizzes/quiz_test/questions").send({ questions: [] });
    const rewardCheckout = await request(app).post("/v1/quizzes/quiz_test/reward-funding/checkout").set("Idempotency-Key", "attempt_key_123456").send({});
    const rewardVerify = await request(app).post("/v1/quizzes/quiz_test/reward-funding/attempts/attempt_123/verify").send({});
    const rewardPayoutStatus = await request(app).get("/v1/quizzes/quiz_test/reward-payout");
    const rewardBeneficiary = await request(app).post("/v1/quizzes/quiz_test/reward-payout/beneficiary").send({});
    const rewardPayoutRelease = await request(app).post("/v1/quizzes/quiz_test/reward-payout/release").send({});
    const rewardPayoutRequery = await request(app).post("/v1/quizzes/quiz_test/reward-payout/requery").send({});
    const adminRewardPayouts = await request(app).get("/v1/admin/reward-payouts");
    const adminRewardRefunds = await request(app).get("/v1/admin/reward-refunds");
    const rewardExpirySweep = await request(app).post("/v1/admin/reward-challenges/expire-sweep").send({});
    const rewardRefundRelease = await request(app).post("/v1/admin/quizzes/quiz_test/reward-refund/release").send({});
    const rewardRefundConfirm = await request(app).post("/v1/admin/quizzes/quiz_test/reward-refund/confirm").send({ evidenceReference: "provider_evidence_123", note: "Provider evidence reviewed independently." });
    const create = await request(app).post("/v1/quizzes").send({});
    assert.equal(mine.status, 401);
    assert.equal(directory.status, 401);
    assert.equal(registrations.status, 401);
    assert.equal(register.status, 401);
    assert.equal(startAttempt.status, 401);
    assert.equal(question.status, 401);
    assert.equal(answer.status, 401);
    assert.equal(resultReview.status, 401);
    assert.equal(close.status, 401);
    assert.equal(review.status, 401);
    assert.equal(finalize.status, 401);
    assert.equal(leaderboard.status, 401);
    assert.equal(appeal.status, 401);
    assert.equal(myResults.status, 401);
    assert.equal(updateQuestionSet.status, 401);
    assert.equal(rewardCheckout.status, 401);
    assert.equal(rewardVerify.status, 401);
    assert.equal(rewardPayoutStatus.status, 401);
    assert.equal(rewardBeneficiary.status, 401);
    assert.equal(rewardPayoutRelease.status, 401);
    assert.equal(rewardPayoutRequery.status, 401);
    assert.equal(adminRewardPayouts.status, 401);
    assert.equal(adminRewardRefunds.status, 401);
    assert.equal(rewardExpirySweep.status, 401);
    assert.equal(rewardRefundRelease.status, 401);
    assert.equal(rewardRefundConfirm.status, 401);
    assert.equal(create.status, 401);
  });

  it("does not return internal details for unknown routes", async () => {
    const response = await request(app).get("/v1/not-a-route");
    assert.equal(response.status, 404);
    assert.equal(response.body.error.code, "NOT_FOUND");
  });
});
