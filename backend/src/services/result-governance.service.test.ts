import assert from "node:assert/strict";
import test from "node:test";
import { ResultGovernanceError, ResultGovernanceService } from "./result-governance.service.js";
import type { ResultGovernanceRepository, ResultReviewCommand, TieBreakCommand } from "../repositories/result-governance.repository.js";

class RecordingRepository implements ResultGovernanceRepository {
  reviews: ResultReviewCommand[] = [];
  tieBreaks: TieBreakCommand[] = [];
  async reviewResult(command: ResultReviewCommand) {
    this.reviews.push(command);
    return { reviewVersion: command.expectedReviewVersion + 1, alreadyApplied: false };
  }
  async recordTieBreak(command: TieBreakCommand) {
    this.tieBreaks.push(command);
    return { reviewVersion: command.expectedReviewVersion + 1, alreadyApplied: false };
  }
}

test("result governance accepts and normalizes a moderator decision", async () => {
  const repository = new RecordingRepository();
  const result = await new ResultGovernanceService(repository).reviewResult({
    quizId: "quiz-1", attemptId: "attempt-1", actorId: "moderator-1",
    decision: "CLEARED", note: " Evidence reviewed ", expectedReviewVersion: 4,
  });
  assert.deepEqual(result, { reviewVersion: 5, alreadyApplied: false });
  assert.equal(repository.reviews[0]?.note, "Evidence reviewed");
});

test("result governance rejects malformed moderator decisions before persistence", async () => {
  const repository = new RecordingRepository();
  const service = new ResultGovernanceService(repository);
  const base: ResultReviewCommand = {
    quizId: "quiz-1", attemptId: "attempt-1", actorId: "moderator-1",
    decision: "CLEARED", note: "Evidence reviewed", expectedReviewVersion: 0,
  };
  for (const invalid of [
    { ...base, decision: "APPROVE" as "CLEARED" },
    { ...base, note: "short" },
    { ...base, expectedReviewVersion: -1 },
    { ...base, actorId: " " },
  ]) {
    await assert.rejects(() => service.reviewResult(invalid),
      (error: unknown) => error instanceof ResultGovernanceError && error.code === "INVALID_RESULT_REVIEW");
  }
  assert.equal(repository.reviews.length, 0);
});

test("result governance records an explicitly ordered tie group", async () => {
  const repository = new RecordingRepository();
  const result = await new ResultGovernanceService(repository).recordTieBreak({
    quizId: "quiz-1", actorId: "moderator-1", score: 90,
    attemptIds: ["attempt-b", "attempt-a"], note: "Reviewed tie evidence", expectedReviewVersion: 7,
  });
  assert.deepEqual(result, { reviewVersion: 8, alreadyApplied: false });
  assert.deepEqual(repository.tieBreaks[0]?.attemptIds, ["attempt-b", "attempt-a"]);
});

test("result governance rejects duplicate or oversized tie groups", async () => {
  const repository = new RecordingRepository();
  const service = new ResultGovernanceService(repository);
  const base: TieBreakCommand = {
    quizId: "quiz-1", actorId: "moderator-1", score: 90,
    attemptIds: ["attempt-a", "attempt-b"], note: "Reviewed tie evidence", expectedReviewVersion: 0,
  };
  await assert.rejects(() => service.recordTieBreak({ ...base, attemptIds: ["attempt-a", "attempt-a"] }),
    (error: unknown) => error instanceof ResultGovernanceError && error.code === "INVALID_TIE_BREAK");
  await assert.rejects(() => service.recordTieBreak({ ...base, attemptIds: Array.from({ length: 201 }, (_, i) => `attempt-${i}`) }),
    (error: unknown) => error instanceof ResultGovernanceError && error.code === "INVALID_TIE_BREAK");
  await assert.rejects(() => service.recordTieBreak({ ...base, score: -1 }),
    (error: unknown) => error instanceof ResultGovernanceError && error.code === "INVALID_TIE_BREAK");
  assert.equal(repository.tieBreaks.length, 0);
});
