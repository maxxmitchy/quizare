import type {
  ResultPublicationBatch,
  ResultPublicationOutcome,
  ResultPublicationRepository,
} from "../repositories/result-publication.repository.js";

export class ResultPublicationError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) {
    super(message);
    this.name = "ResultPublicationError";
  }
}

export class ResultPublicationService {
  constructor(private readonly repository: ResultPublicationRepository) {}

  async publishBatch(input: ResultPublicationBatch): Promise<ResultPublicationOutcome> {
    if (!input.quizId.trim() || !input.finalizedBy.trim()) {
      throw new ResultPublicationError("A competition and authorized finalizer are required.", "FINALIZATION_CONTEXT_REQUIRED", 400);
    }
    if (!Number.isSafeInteger(input.expectedEntryCount) || input.expectedEntryCount < 0 ||
        !Number.isSafeInteger(input.participantCount) || input.participantCount < 0 ||
        !Number.isSafeInteger(input.disqualifiedCount) || input.disqualifiedCount < 0 ||
        !Number.isSafeInteger(input.processedCount) || input.processedCount < 0 ||
        !Number.isSafeInteger(input.prizePoolMinor) || input.prizePoolMinor < 0 ||
        input.participantCount + input.disqualifiedCount !== input.expectedEntryCount) {
      throw new ResultPublicationError("Finalization counts and monetary totals must be non-negative safe integers.", "INVALID_FINALIZATION_TOTALS", 400);
    }
    if (!/^[A-Z]{3}$/.test(input.currency)) {
      throw new ResultPublicationError("A three-letter ISO currency code is required.", "INVALID_FINALIZATION_CURRENCY", 400);
    }
    if (input.participantCount + input.disqualifiedCount !== input.expectedEntryCount) {
      throw new ResultPublicationError("Participant and disqualified totals must account for every staged result.", "INVALID_FINALIZATION_TOTALS", 400);
    }
    if (input.entries.length > 200) {
      throw new ResultPublicationError("A finalization transaction may contain at most 200 entries.", "FINALIZATION_BATCH_TOO_LARGE", 400);
    }
    if (input.processedCount + input.entries.length > input.expectedEntryCount) {
      throw new ResultPublicationError("The batch exceeds the staged result count.", "FINALIZATION_COUNT_MISMATCH", 409);
    }
    if (input.processedCount > input.expectedEntryCount) {
      throw new ResultPublicationError("The persisted processing cursor cannot exceed the staged result count.", "FINALIZATION_COUNT_MISMATCH", 409);
    }
    const ids = new Set<string>();
    const ranks = new Set<number>();
    for (const entry of input.entries) {
      if (!entry.attemptId || !entry.userId ||
          !Number.isSafeInteger(entry.rank) || entry.rank < 1 ||
          !Number.isSafeInteger(entry.score) || entry.score < 0 ||
          !Number.isSafeInteger(entry.prizeAllocationMinor) || entry.prizeAllocationMinor < 0 ||
          !Number.isSafeInteger(entry.correctCount) || entry.correctCount < 0 ||
          !Number.isSafeInteger(entry.totalQuestions) || entry.totalQuestions < 0 ||
          !Number.isSafeInteger(entry.totalResponseMs) || entry.totalResponseMs < 0 ||
          !Number.isSafeInteger(entry.completedAtMs) || entry.completedAtMs < 0 ||
          entry.completionStatus !== "VERIFIED" ||
          ids.has(entry.attemptId) || ranks.has(entry.rank)) {
        throw new ResultPublicationError("The finalization batch contains invalid or duplicate result rows.", "INVALID_FINALIZATION_ENTRY", 400);
      }
      if (entry.rank > input.participantCount) {
        throw new ResultPublicationError("A leaderboard rank cannot exceed the verified participant count.", "INVALID_FINALIZATION_ENTRY", 400);
      }
      ids.add(entry.attemptId);
      ranks.add(entry.rank);
    }
    if (input.entries.some((entry, index) => index > 0 && entry.attemptId.localeCompare(input.entries[index - 1]!.attemptId) <= 0)) {
      throw new ResultPublicationError("Finalization entries must be strictly ordered by attempt ID.", "FINALIZATION_BATCH_ORDER_INVALID", 400);
    }
    if (input.entries.some((entry, index) => entry.rank !== input.processedCount + index + 1)) {
      throw new ResultPublicationError("Result ranks must be contiguous across staged publication batches.", "FINALIZATION_RANK_SEQUENCE_INVALID", 409);
    }
    if (input.complete && input.processedCount + input.entries.length !== input.expectedEntryCount) {
      throw new ResultPublicationError("A finalization cannot complete before every staged row is processed.", "FINALIZATION_COUNT_MISMATCH", 409);
    }
    return this.repository.publishBatch(input);
  }
}
