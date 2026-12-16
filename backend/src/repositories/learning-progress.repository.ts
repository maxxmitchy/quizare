import type { LearningProgressRecord } from "../domain/learning.js";

/**
 * Persistence contract for the bounded learning-progress aggregate.
 * Implementations must make the callback atomic and serialize concurrent
 * updates for a single learner so lesson prerequisites cannot be bypassed.
 */
export interface LearningProgressTransaction {
  get(uid: string, lessonId: string): Promise<LearningProgressRecord | null>;
  create(record: LearningProgressRecord): Promise<void>;
  update(record: LearningProgressRecord): Promise<void>;
}

export interface LearningProgressRepository {
  listByUid(uid: string): Promise<unknown[]>;
  runInTransaction<T>(work: (transaction: LearningProgressTransaction) => Promise<T>): Promise<T>;
}

export function isLearningProgressRepository(value: unknown): value is LearningProgressRepository {
  return typeof value === "object" && value !== null &&
    "runInTransaction" in value && typeof value.runInTransaction === "function" &&
    "listByUid" in value && typeof value.listByUid === "function";
}
