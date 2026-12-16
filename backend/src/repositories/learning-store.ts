import type { Firestore } from "firebase-admin/firestore";
import { getPreviousLessonId } from "../domain/curriculum.js";
import {
  getLearningLesson,
  LEARNING_PATH_VERSION,
  projectLearningPath,
  type LearningLessonWithProgress,
  type LearningProgressRecord,
} from "../domain/learning.js";
import { FirestoreLearningProgressRepository } from "./firestore-learning-progress.repository.js";
import {
  isLearningProgressRepository,
  type LearningProgressRepository,
  type LearningProgressTransaction,
} from "./learning-progress.repository.js";

export class LearningStoreError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) {
    super(message);
    this.name = "LearningStoreError";
  }
}

function assertUid(uid: string): void {
  if (typeof uid !== "string" || uid.trim().length < 1 || uid.length > 128) {
    throw new LearningStoreError("A valid authenticated account is required.", "INVALID_ACTOR", 401);
  }
}

function progressId(uid: string, lessonId: string): string {
  return `${uid}_${lessonId}`;
}

function assertRecordIdentity(
  record: Partial<LearningProgressRecord>,
  uid: string,
  lessonId: string,
): asserts record is LearningProgressRecord {
  if (record.id !== progressId(uid, lessonId) || record.uid !== uid || record.lessonId !== lessonId ||
      record.pathVersion !== LEARNING_PATH_VERSION) {
    throw new LearningStoreError(
      "Learning progress ownership or version is inconsistent.",
      "LEARNING_PROGRESS_INCONSISTENT",
      503,
    );
  }
}

function isValidProgressState(record: Partial<LearningProgressRecord>): record is LearningProgressRecord {
  return (record.status === "in_progress" || record.status === "completed") &&
    Number.isSafeInteger(record.startedAtMs) &&
    Number.isSafeInteger(record.updatedAtMs) &&
    (record.status === "in_progress"
      ? record.completedAtMs === null
      : Number.isSafeInteger(record.completedAtMs));
}

async function assertLessonUnlocked(
  uid: string,
  lessonId: string,
  transaction: LearningProgressTransaction,
): Promise<void> {
  const previousLessonId = getPreviousLessonId(lessonId);
  if (!previousLessonId) return;
  const previous = await transaction.get(uid, previousLessonId);
  if (!previous || previous.status !== "completed") {
    throw new LearningStoreError(
      "Complete the previous lesson before opening this one.",
      "LESSON_LOCKED",
      409,
    );
  }
}

function toLessonProgress(record: LearningProgressRecord): LearningLessonWithProgress {
  const lesson = getLearningLesson(record.lessonId)!;
  return {
    ...lesson,
    progress: record.status,
    startedAtMs: record.startedAtMs,
    completedAtMs: record.completedAtMs,
    currentSlideIndex: record.currentSlideIndex ?? 0,
  };
}

/**
 * Learning progress application service. Business invariants live here;
 * Firestore and PostgreSQL are interchangeable persistence adapters.
 *
 * The Firestore constructor form is retained for existing route callers.
 * New code and tests should inject a LearningProgressRepository directly.
 */
export class LearningStore {
  private readonly repository: LearningProgressRepository;

  constructor(
    source: Firestore | LearningProgressRepository,
    private readonly now: () => number = Date.now,
  ) {
    if (isLearningProgressRepository(source)) {
      this.repository = source;
    } else {
      this.repository = new FirestoreLearningProgressRepository(source);
    }
  }

  async getPath(uid: string): Promise<LearningLessonWithProgress[]> {
    assertUid(uid);
    const rawRecords = await this.repository.listByUid(uid);
    const records: LearningProgressRecord[] = [];
    for (const raw of rawRecords) {
      const data = raw as Partial<LearningProgressRecord>;
      const lesson = typeof data.lessonId === "string" ? getLearningLesson(data.lessonId) : null;
      const validSlide = data.currentSlideIndex === undefined ||
        (Number.isSafeInteger(data.currentSlideIndex) && (data.currentSlideIndex as number) >= 0 &&
          !!lesson && (data.currentSlideIndex as number) < lesson.sections.length + 1);
      if (!lesson || data.uid !== uid || data.id !== progressId(uid, data.lessonId!) ||
          data.pathVersion !== LEARNING_PATH_VERSION || !isValidProgressState(data) || !validSlide) {
        throw new LearningStoreError(
          "Learning progress contains an invalid or mismatched record.",
          "LEARNING_PROGRESS_INCONSISTENT",
          503,
        );
      }
      records.push(data);
    }
    return projectLearningPath(records);
  }

  async startLesson(uid: string, lessonId: string): Promise<LearningLessonWithProgress> {
    assertUid(uid);
    if (!getLearningLesson(lessonId)) {
      throw new LearningStoreError("The requested lesson does not exist.", "LESSON_NOT_FOUND", 404);
    }
    const now = this.now();
    const record = await this.repository.runInTransaction(async (transaction) => {
      await assertLessonUnlocked(uid, lessonId, transaction);
      const existing = await transaction.get(uid, lessonId);
      if (existing) {
        assertRecordIdentity(existing, uid, lessonId);
        if (existing.status === "completed" && isValidProgressState(existing)) return existing;
        if (!isValidProgressState(existing) || existing.status !== "in_progress") {
          throw new LearningStoreError("Learning progress has an invalid state.", "LEARNING_PROGRESS_INCONSISTENT", 503);
        }
        const updated = { ...existing, updatedAtMs: now };
        await transaction.update(updated);
        return updated;
      }
      const created: LearningProgressRecord = {
        id: progressId(uid, lessonId),
        uid,
        lessonId,
        pathVersion: LEARNING_PATH_VERSION,
        status: "in_progress",
        startedAtMs: now,
        completedAtMs: null,
        currentSlideIndex: 0,
        updatedAtMs: now,
      };
      await transaction.create(created);
      return created;
    });
    return toLessonProgress(record);
  }

  async updateSlide(uid: string, lessonId: string, currentSlideIndex: number): Promise<LearningLessonWithProgress> {
    assertUid(uid);
    const lesson = getLearningLesson(lessonId);
    if (!lesson) throw new LearningStoreError("The requested lesson does not exist.", "LESSON_NOT_FOUND", 404);
    const slideCount = lesson.sections.length + 1;
    if (!Number.isSafeInteger(currentSlideIndex) || currentSlideIndex < 0 || currentSlideIndex >= slideCount) {
      throw new LearningStoreError("Choose a valid slide in this lesson.", "INVALID_LEARNING_SLIDE", 400);
    }
    const now = this.now();
    const record = await this.repository.runInTransaction(async (transaction) => {
      await assertLessonUnlocked(uid, lessonId, transaction);
      const existing = await transaction.get(uid, lessonId);
      if (!existing) {
        throw new LearningStoreError("Start this lesson before saving slide progress.", "LESSON_NOT_STARTED", 409);
      }
      assertRecordIdentity(existing, uid, lessonId);
      if (!isValidProgressState(existing)) {
        throw new LearningStoreError("Learning progress has an invalid state.", "LEARNING_PROGRESS_INCONSISTENT", 503);
      }
      const updated: LearningProgressRecord = {
        ...existing,
        currentSlideIndex,
        updatedAtMs: now,
      };
      await transaction.update(updated);
      return updated;
    });
    return toLessonProgress(record);
  }

  async completeLesson(uid: string, lessonId: string): Promise<LearningLessonWithProgress> {
    assertUid(uid);
    if (!getLearningLesson(lessonId)) {
      throw new LearningStoreError("The requested lesson does not exist.", "LESSON_NOT_FOUND", 404);
    }
    const now = this.now();
    const record = await this.repository.runInTransaction(async (transaction) => {
      await assertLessonUnlocked(uid, lessonId, transaction);
      const existing = await transaction.get(uid, lessonId);
      if (!existing) {
        throw new LearningStoreError("Start this lesson before marking it complete.", "LESSON_NOT_STARTED", 409);
      }
      assertRecordIdentity(existing, uid, lessonId);
      if (existing.status === "completed" && isValidProgressState(existing)) return existing;
      if (!isValidProgressState(existing) || existing.status !== "in_progress") {
        throw new LearningStoreError("Learning progress has an invalid state.", "LEARNING_PROGRESS_INCONSISTENT", 503);
      }
      const completed: LearningProgressRecord = {
        ...existing,
        status: "completed",
        completedAtMs: now,
        currentSlideIndex: Number.isSafeInteger(existing.currentSlideIndex) ? existing.currentSlideIndex : 0,
        updatedAtMs: now,
      };
      await transaction.update(completed);
      return completed;
    });
    return toLessonProgress(record);
  }
}
