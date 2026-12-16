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
  entries: FinalStanding[];
  complete: boolean;
  expectedEntryCount: number;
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
