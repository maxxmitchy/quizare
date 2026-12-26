import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  answerCollectionName,
  attemptCollectionName,
  hasAdminPreviewAccess,
  isAdminPreviewAttemptId,
} from "./admin-preview.js";
import { AttemptAnswerService } from "../services/attempt-answer.service.js";
import type { AttemptAnswerRecord, AttemptAnswerRepository } from "../repositories/attempt-answer.repository.js";

describe("administrator quiz preview isolation", () => {
  it("grants preview access only from administrator custom claims", () => {
    assert.equal(hasAdminPreviewAccess({ admin: true }), true);
    assert.equal(hasAdminPreviewAccess({ roles: ["ADMIN"] }), true);
    assert.equal(hasAdminPreviewAccess({ admin: true, roles: ["PARTICIPANT"] }), true);
    assert.equal(hasAdminPreviewAccess({ roles: ["MODERATOR"] }), false);
    assert.equal(hasAdminPreviewAccess({ roles: ["REVIEWER"] }), false);
    assert.equal(hasAdminPreviewAccess({ roles: ["PARTICIPANT", "CREATOR"] }), false);
    assert.equal(hasAdminPreviewAccess(undefined), false);
  });

  it("stores preview attempts and preview answers separately from official contestant records", () => {
    assert.equal(isAdminPreviewAttemptId("preview_att_123"), true);
    assert.equal(attemptCollectionName("preview_att_123"), "quiz_preview_attempts");
    assert.equal(answerCollectionName(true), "quiz_preview_answers");
    assert.equal(isAdminPreviewAttemptId("att_123"), false);
    assert.equal(attemptCollectionName("att_123"), "quiz_attempts");
    assert.equal(answerCollectionName(false), "quiz_answers");
  });

  it("completes a draft quiz preview without mutating official quiz state or allocating reward ordinals", async () => {
    const createdAnswers: Array<{ answer: AttemptAnswerRecord; isAdminPreview: boolean }> = [];
    const attemptUpdates: Array<{ patch: Record<string, unknown>; isAdminPreview: boolean }> = [];
    const quizUpdates: Array<Record<string, unknown>> = [];

    const repository: AttemptAnswerRepository = {
      async runInTransaction<T>(work: (tx: Parameters<Parameters<AttemptAnswerRepository["runInTransaction"]>[0]>[0]) => Promise<T>): Promise<T> {
        return work({
          async getAttempt(attemptId) {
            return {
              id: attemptId,
              quizId: "quiz-draft-1",
              userId: "admin-1",
              isAdminPreview: true,
              status: "IN_PROGRESS",
              questionOrder: ["q1"],
              currentQuestionIndex: 0,
              questionStartedAtMs: 10_000,
              quizEndsAtMs: 90_000,
            };
          },
          async getAnswer() {
            return null;
          },
          async getQuiz() {
            return {
              id: "quiz-draft-1",
              status: "DRAFT",
              questionTimerSeconds: 20,
              challengeType: "REWARD",
              rewardChallenge: {
                status: "DRAFT",
                fundingStatus: "UNFUNDED",
                endsAtMs: 1_000,
                acceptedSubmissionCount: 0,
              },
            };
          },
          async getQuestion() {
            return {
              id: "q1",
              options: ["Alpha", "Beta"],
              timerSeconds: 20,
            };
          },
          async createAnswer(answer, isAdminPreview) {
            createdAnswers.push({ answer, isAdminPreview });
          },
          async updateAttempt(_attemptId, patch, isAdminPreview) {
            attemptUpdates.push({ patch, isAdminPreview });
          },
          async updateQuiz(_quizId, patch) {
            quizUpdates.push(patch);
          },
        });
      },
    };

    const service = new AttemptAnswerService(repository, () => 12_500);
    const result = await service.submit({
      attemptId: "preview_att_draft_1",
      uid: "admin-1",
      selectedOptionIndex: 1,
      expectedQuestionId: "q1",
      expectedQuestionIndex: 0,
    });

    assert.equal(result.accepted, true);
    assert.equal(result.complete, true);
    assert.equal(result.rewardAcceptedOrdinal, undefined);
    assert.equal(createdAnswers.length, 1);
    assert.equal(createdAnswers[0]!.isAdminPreview, true);
    assert.equal(attemptUpdates.length, 1);
    assert.equal(attemptUpdates[0]!.isAdminPreview, true);
    assert.equal(attemptUpdates[0]!.patch.status, "SUBMITTED");
    assert.equal(quizUpdates.length, 0);
  });
});
