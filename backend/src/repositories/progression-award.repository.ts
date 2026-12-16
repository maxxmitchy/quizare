import type { LevelThreshold, MilestoneDefinition, ProgressionEvent } from "../domain/progression.js";

export type ProgressionAwardRuleset = {
  version: string;
  pointsByEvent: Partial<Record<ProgressionEvent, number>>;
  caps: { perQuizPoints: number; dailyPoints: number };
  levels: LevelThreshold[];
  milestones: MilestoneDefinition[];
};

export type ProgressionAwardAccount = {
  uid: string;
  totalPoints: number;
  quizzesCompleted: number;
  quizzesWon: number;
};

export type ProgressionAwardDailyTotal = { pointsAwarded: number };

export interface ProgressionAwardTransaction {
  getAccount(uid: string): Promise<ProgressionAwardAccount | null>;
  getDailyTotal(uid: string, dayUtc: string): Promise<ProgressionAwardDailyTotal | null>;
  hasProcessedEvent(eventId: string): Promise<boolean>;
  hasLedgerEntries(entryIds: readonly string[]): Promise<boolean[]>;
  hasMilestones(uid: string, milestoneIds: readonly string[]): Promise<boolean[]>;
  createLedgerEntry(entryId: string, record: Record<string, unknown>): Promise<void>;
  saveAccount(account: ProgressionAwardAccount & { level: { level: number; title: string } | null }): Promise<void>;
  saveDailyTotal(uid: string, dayUtc: string, pointsAwarded: number): Promise<void>;
  createProcessedEvent(eventId: string, record: Record<string, unknown>): Promise<void>;
  createMilestone(uid: string, milestoneId: string, record: Record<string, unknown>): Promise<void>;
}

export interface ProgressionAwardRepository {
  runInTransaction<T>(work: (transaction: ProgressionAwardTransaction) => Promise<T>): Promise<T>;
}

export function isProgressionAwardRepository(value: unknown): value is ProgressionAwardRepository {
  return typeof value === "object" && value !== null &&
    "runInTransaction" in value && typeof value.runInTransaction === "function";
}
