import assert from "node:assert/strict";
import test from "node:test";
import { ResultPublicationService, ResultPublicationError } from "./result-publication.service.js";
import type { ResultPublicationBatch, ResultPublicationOutcome, ResultPublicationRepository } from "../repositories/result-publication.repository.js";
import type { FinalStanding } from "../domain/results.js";

const standing = (attemptId: string, rank: number, extra: Partial<FinalStanding> = {}): FinalStanding => ({
  attemptId, userId: `user-${attemptId}`, userName: attemptId, handle: "",
  score: 100 - rank, correctCount: 10, totalQuestions: 10, totalResponseMs: 500,
  completedAtMs: 1_800_000_000_000, completionStatus: "VERIFIED", rank,
  prizeAllocationMinor: rank === 1 ? 1000 : 0, ...extra,
});

class RecordingRepository implements ResultPublicationRepository {
  batches: ResultPublicationBatch[] = [];
  async publishBatch(batch: ResultPublicationBatch): Promise<ResultPublicationOutcome> {
    this.batches.push(batch);
    return {
      complete: batch.complete,
      alreadyComplete: false,
      processedCount: batch.processedCount + batch.entries.length,
      participantCount: batch.participantCount,
      prizePoolMinor: batch.prizePoolMinor,
    };
  }
}

const input = (overrides: Partial<ResultPublicationBatch> = {}): ResultPublicationBatch => ({
  quizId: "quiz-1", finalizedBy: "moderator-1", entries: [standing("attempt-1", 1)],
  complete: true, expectedEntryCount: 1, processedCount: 0, participantCount: 1, disqualifiedCount: 0,
  prizePoolMinor: 1000, currency: "NGN", tieBreakerRule: "FASTEST_TOTAL_TIME",
  ...overrides,
});

test("result publication service accepts a valid terminal batch", async () => {
  const repository = new RecordingRepository();
  const outcome = await new ResultPublicationService(repository).publishBatch(input());
  assert.deepEqual(outcome, {
    complete: true, alreadyComplete: false, processedCount: 1, participantCount: 1, prizePoolMinor: 1000,
  });
  assert.equal(repository.batches.length, 1);
});

test("result publication service rejects duplicate attempt IDs and ranks", async () => {
  const repository = new RecordingRepository();
  const service = new ResultPublicationService(repository);
  await assert.rejects(() => service.publishBatch(input({
    entries: [standing("same", 1), standing("same", 2)],
    complete: false, expectedEntryCount: 2, participantCount: 2,
  })), (error: unknown) => error instanceof ResultPublicationError && error.code === "INVALID_FINALIZATION_ENTRY");
  await assert.rejects(() => service.publishBatch(input({
    entries: [standing("one", 1), standing("two", 1)],
    complete: false, expectedEntryCount: 2, participantCount: 2,
  })), (error: unknown) => error instanceof ResultPublicationError && error.code === "INVALID_FINALIZATION_ENTRY");
  assert.equal(repository.batches.length, 0);
});

test("result publication service refuses premature completion and oversized batches", async () => {
  const service = new ResultPublicationService(new RecordingRepository());
  await assert.rejects(() => service.publishBatch(input({
    expectedEntryCount: 3, participantCount: 3,
  })), (error: unknown) => error instanceof ResultPublicationError && error.code === "FINALIZATION_COUNT_MISMATCH");
  await assert.rejects(() => service.publishBatch(input({
    entries: Array.from({ length: 201 }, (_, i) => standing(`attempt-${i}`, i + 1)),
    complete: false, expectedEntryCount: 201, participantCount: 201,
  })), (error: unknown) => error instanceof ResultPublicationError && error.code === "FINALIZATION_BATCH_TOO_LARGE");
});

test("result publication service validates publication totals, currency and immutable result fields", async () => {
  const service = new ResultPublicationService(new RecordingRepository());
  await assert.rejects(() => service.publishBatch(input({ currency: "Naira" })),
    (error: unknown) => error instanceof ResultPublicationError && error.code === "INVALID_FINALIZATION_CURRENCY");
  await assert.rejects(() => service.publishBatch(input({ prizePoolMinor: -1 })),
    (error: unknown) => error instanceof ResultPublicationError && error.code === "INVALID_FINALIZATION_TOTALS");
  await assert.rejects(() => service.publishBatch(input({ participantCount: 2 })),
    (error: unknown) => error instanceof ResultPublicationError && error.code === "INVALID_FINALIZATION_TOTALS");
  await assert.rejects(() => service.publishBatch(input({
    entries: [standing("attempt-1", 1, { completionStatus: "PENDING_VERIFICATION" })],
  })), (error: unknown) => error instanceof ResultPublicationError && error.code === "INVALID_FINALIZATION_ENTRY");
  await assert.rejects(() => service.publishBatch(input({
    entries: [standing("attempt-1", 2)],
  })), (error: unknown) => error instanceof ResultPublicationError && error.code === "INVALID_FINALIZATION_ENTRY");
  await assert.rejects(() => service.publishBatch(input({
    entries: [standing("attempt-z", 1), standing("attempt-a", 2)],
    complete: false, expectedEntryCount: 2, participantCount: 2,
  })), (error: unknown) => error instanceof ResultPublicationError && error.code === "FINALIZATION_BATCH_ORDER_INVALID");
  await assert.rejects(() => service.publishBatch(input({
    entries: [standing("attempt-1", 2)],
    complete: false, expectedEntryCount: 2, participantCount: 2,
  })), (error: unknown) => error instanceof ResultPublicationError && error.code === "FINALIZATION_RANK_SEQUENCE_INVALID");
});
