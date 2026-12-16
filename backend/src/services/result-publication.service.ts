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

const compareAttemptIds = (left: string, right: string) => left < right ? -1 : left > right ? 1 : 0;

export class ResultPublicationService {
  constructor(private readonly repository: ResultPublicationRepository) {}

  async publishBatch(input: ResultPublicationBatch): Promise<ResultPublicationOutcome> {
    if (!input.quizId.trim() || !input.finalizedBy.trim()) {
      throw new ResultPublicationError("A competition and authorized finalizer are required.", "FINALIZATION_CONTEXT_REQUIRED", 400);
    }
    if (!Number.isSafeInteger(input.expectedEntryCount) || input.expectedEntryCount <= 0 ||
        !Number.isSafeInteger(input.participantCount) || input.participantCount < 0 ||
        !Number.isSafeInteger(input.disqualifiedCount) || input.disqualifiedCount < 0 ||
        !Number.isSafeInteger(input.processedCount) || input.processedCount < 0 ||
        !Number.isSafeInteger(input.prizePoolMinor) || input.prizePoolMinor < 0 ||
        input.participantCount + input.disqualifiedCount !== input.expectedEntryCount) {
      throw new ResultPublicationError("Finalization counts and monetary totals must be valid non-negative safe integers.", "INVALID_FINALIZATION_TOTALS", 400);
    }
    if (!/^[A-Z]{3}$/.test(input.currency)) {
      throw new ResultPublicationError("A three-letter ISO currency code is required.", "INVALID_FINALIZATION_CURRENCY", 400);
    }
    if (input.processedCount > input.expectedEntryCount ||
        input.processedCount + input.processedAttemptIds.length > input.expectedEntryCount) {
      throw new ResultPublicationError("The batch exceeds the staged result count.", "FINALIZATION_COUNT_MISMATCH", 409);
    }
    if (input.processedAttemptIds.length > 200) {
      throw new ResultPublicationError("A finalization transaction may process at most 200 staged results.", "FINALIZATION_BATCH_TOO_LARGE", 400);
    }
    if (!input.complete && input.processedAttemptIds.length === 0) {
      throw new ResultPublicationError("A non-terminal batch must process at least one staged result.", "EMPTY_FINALIZATION_BATCH", 400);
    }
    if (input.complete && input.processedCount + input.processedAttemptIds.length !== input.expectedEntryCount) {
      throw new ResultPublicationError("A finalization cannot complete before every staged result is processed.", "FINALIZATION_COUNT_MISMATCH", 409);
    }

    const processedIds = new Set<string>();
    for (const attemptId of input.processedAttemptIds) {
      if (!attemptId.trim() || processedIds.has(attemptId)) {
        throw new ResultPublicationError("The staged result page contains an empty or duplicate attempt ID.", "INVALID_FINALIZATION_ATTEMPT_IDS", 400);
      }
      processedIds.add(attemptId);
    }
    if (input.processedAttemptIds.some((id, index) =>
      index > 0 && compareAttemptIds(id, input.processedAttemptIds[index - 1]!) <= 0)) {
      throw new ResultPublicationError("Staged result IDs must be strictly ordered by attempt ID.", "FINALIZATION_BATCH_ORDER_INVALID", 400);
    }

    const entryIds = new Set<string>();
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
          !processedIds.has(entry.attemptId) ||
          entryIds.has(entry.attemptId) || ranks.has(entry.rank)) {
        throw new ResultPublicationError("The finalization page contains invalid, unverified or duplicate leaderboard rows.", "INVALID_FINALIZATION_ENTRY", 400);
      }
      if (entry.rank > input.participantCount) {
        throw new ResultPublicationError("A leaderboard rank cannot exceed the verified participant count.", "INVALID_FINALIZATION_ENTRY", 400);
      }
      entryIds.add(entry.attemptId);
      ranks.add(entry.rank);
    }
    return this.repository.publishBatch(input);
  }
}
