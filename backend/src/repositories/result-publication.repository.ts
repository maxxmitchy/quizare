import type { FinalStanding } from "../domain/results.js";

export type ResultPublicationJobStatus = "READY" | "PROCESSING" | "COMPLETE";

export type ResultPublicationJob = {
  quizId: string;
  status: ResultPublicationJobStatus;
  entryCount: number;
  participantCount: number;
  disqualifiedCount: number;
  prizePoolMinor: number;
  currency: string;
  tieBreakerRule: "FASTEST_TOTAL_TIME" | "EARLIEST_SUBMISSION" | "MODERATOR_REVIEW";
  finalizedBy: string;
  processedCount: number;
  lastAttemptId: string | null;
};

export type ResultPublicationBatch = {
  quizId: string;
  finalizedBy: string;
  /** Every staged result ID in this page, including disqualified results. */
  processedAttemptIds: string[];
  /** Verified participants from this page only; disqualified results have no standing. */
  entries: FinalStanding[];
  complete: boolean;
  expectedEntryCount: number;
  /** Number of all staged result rows committed before this page. */
  processedCount: number;
  participantCount: number;
  disqualifiedCount: number;
  prizePoolMinor: number;
  currency: string;
  tieBreakerRule: "FASTEST_TOTAL_TIME" | "EARLIEST_SUBMISSION" | "MODERATOR_REVIEW";
};

export type ResultPublicationOutcome = {
  complete: boolean;
  alreadyComplete: boolean;
  processedCount: number;
  participantCount: number;
  prizePoolMinor: number;
};

export interface ResultPublicationRepository {
  publishBatch(batch: ResultPublicationBatch): Promise<ResultPublicationOutcome>;
}

export function isResultPublicationRepository(value: unknown): value is ResultPublicationRepository {
  return typeof value === "object" && value !== null &&
    "publishBatch" in value && typeof value.publishBatch === "function";
}
