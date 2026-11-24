import assert from "node:assert/strict";
import { describe, it } from "node:test";
import express from "express";
import type { DecodedIdToken } from "firebase-admin/auth";
import request from "supertest";
import { createApp } from "./app.js";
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

  it("protects community discussions, replies, follows and reports with verified authentication", async () => {
    const reads = await request(app).get("/v1/community/discussions");
    const create = await request(app).post("/v1/community/discussions").send({ title: "A useful discussion", body: "A sufficiently detailed discussion prompt.", categoryId: "cat-test" });
    const reply = await request(app).post("/v1/community/discussions/thread_test/comments").send({ body: "A reply." });
    const follow = await request(app).post("/v1/community/discussions/thread_test/follow").send({});
    const report = await request(app).post("/v1/community/reports").send({ targetType: "DISCUSSION", targetId: "thread_test", reason: "This needs review." });
    const queue = await request(app).get("/v1/community/reports");
    const adminUsers = await request(app).get("/v1/admin/users");
    const transactions = await request(app).get("/v1/admin/transactions");
    const audit = await request(app).get("/v1/admin/audit");
    const proposals = await request(app).post("/v1/admin/categories/proposals").send({ name: "Test category", description: "A category proposal for authorization coverage." });
    const progression = await request(app).get("/v1/progression/me");
    const rulesets = await request(app).get("/v1/progression/admin/rulesets");
    const createRuleset = await request(app).post("/v1/progression/admin/rulesets").send({});
    for (const response of [reads, create, reply, follow, report, queue, adminUsers, transactions, audit, proposals, progression, rulesets, createRuleset]) assert.equal(response.status, 401);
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
    assert.equal(create.status, 401);
  });

  it("does not return internal details for unknown routes", async () => {
    const response = await request(app).get("/v1/not-a-route");
    assert.equal(response.status, 404);
    assert.equal(response.body.error.code, "NOT_FOUND");
  });
});
