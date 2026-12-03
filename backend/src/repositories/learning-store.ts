import type { Firestore, Transaction } from "firebase-admin/firestore";
import { validateLearningFeedback, type LearningFeedbackInput } from "../domain/learning-feedback.js";
import { getCoursePrerequisiteLessonIds, getPreviousLessonId } from "../domain/curriculum.js";
import {
  getLearningLesson,
  LEARNING_PATH_VERSION,
  projectLearningPath,
  type LearningLessonWithProgress,
  type LearningProgressRecord,
} from "../domain/learning.js";

export class LearningStoreError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) {
    super(message);
    this.name = "LearningStoreError";
  }
}

const PROGRESS_COLLECTION = "upshift_learning_progress";

function assertUid(uid: string): void {
  if (typeof uid !== "string" || uid.trim().length < 1 || uid.length > 128) {
    throw new LearningStoreError("A valid authenticated account is required.", "INVALID_ACTOR", 401);
  }
}

function progressId(uid: string, lessonId: string): string {
  return `${uid}_${lessonId}`;
}

export class LearningStore {
  constructor(private readonly db: Firestore, private readonly now: () => number = Date.now) {}

  private async assertLessonUnlocked(
    uid: string,
    lessonId: string,
    tx: Transaction,
  ): Promise<void> {
    const previousLessonId = getPreviousLessonId(lessonId);
    const requiredLessonIds = [
      ...(previousLessonId ? [previousLessonId] : []),
      ...getCoursePrerequisiteLessonIds(lessonId),
    ];
    for (const requiredLessonId of [...new Set(requiredLessonIds)]) {
      const requiredRef = this.db.collection(PROGRESS_COLLECTION).doc(progressId(uid, requiredLessonId));
      const requiredSnapshot = await tx.get(requiredRef);
      if (!requiredSnapshot.exists || requiredSnapshot.data()?.status !== "completed") {
        throw new LearningStoreError(
          previousLessonId === requiredLessonId
            ? "Complete the previous lesson before opening this one."
            : "Complete the prerequisite course before opening this course.",
          "LESSON_LOCKED",
          409,
        );
      }
    }
  }

  async getPath(uid: string): Promise<LearningLessonWithProgress[]> {
    assertUid(uid);
    const snapshot = await this.db.collection(PROGRESS_COLLECTION).where("uid", "==", uid).limit(100).get();
    const records: LearningProgressRecord[] = [];
    for (const doc of snapshot.docs) {
      const data = doc.data() as Partial<LearningProgressRecord>;
      const validStatus = data.status === "in_progress" || data.status === "completed";
      const validCompletionTime = data.status === "in_progress"
        ? data.completedAtMs === null
        : Number.isSafeInteger(data.completedAtMs);
      if (data.id !== doc.id || data.uid !== uid || typeof data.lessonId !== "string" ||
          doc.id !== progressId(uid, data.lessonId) || !getLearningLesson(data.lessonId) ||
          data.pathVersion !== LEARNING_PATH_VERSION || !validStatus ||
          !Number.isSafeInteger(data.startedAtMs) || !validCompletionTime ||
          (data.currentSlideIndex !== undefined && (!Number.isSafeInteger(data.currentSlideIndex) ||
            (data.currentSlideIndex as number) < 0 ||
            (data.currentSlideIndex as number) >= getLearningLesson(data.lessonId)!.sections.length + 1)) ||
          !Number.isSafeInteger(data.updatedAtMs)) {
        throw new LearningStoreError("Learning progress contains an invalid or mismatched record.", "LEARNING_PROGRESS_INCONSISTENT", 503);
      }
      records.push(data as LearningProgressRecord);
    }
    return projectLearningPath(records);
  }

  async startLesson(uid: string, lessonId: string): Promise<LearningLessonWithProgress> {
    assertUid(uid);
    if (!getLearningLesson(lessonId)) {
      throw new LearningStoreError("The requested lesson does not exist.", "LESSON_NOT_FOUND", 404);
    }
    const ref = this.db.collection(PROGRESS_COLLECTION).doc(progressId(uid, lessonId));
    const now = this.now();
    const record = await this.db.runTransaction(async (tx) => {
      await this.assertLessonUnlocked(uid, lessonId, tx);
      const snapshot = await tx.get(ref);
      if (snapshot.exists) {
        const existing = snapshot.data() as Partial<LearningProgressRecord>;
        if (existing.id !== ref.id || existing.uid !== uid || existing.lessonId !== lessonId ||
            existing.pathVersion !== LEARNING_PATH_VERSION) {
          throw new LearningStoreError("Learning progress ownership or version is inconsistent.", "LEARNING_PROGRESS_INCONSISTENT", 503);
        }
        if (existing.status === "completed" && Number.isSafeInteger(existing.startedAtMs) &&
            Number.isSafeInteger(existing.completedAtMs) && Number.isSafeInteger(existing.updatedAtMs)) {
          return existing as LearningProgressRecord;
        }
        if (existing.status !== "in_progress" || existing.completedAtMs !== null ||
            !Number.isSafeInteger(existing.startedAtMs) || !Number.isSafeInteger(existing.updatedAtMs)) {
          throw new LearningStoreError("Learning progress has an invalid state.", "LEARNING_PROGRESS_INCONSISTENT", 503);
        }
        const updated = { ...existing, updatedAtMs: now } as LearningProgressRecord;
        tx.set(ref, updated);
        return updated;
      }
      const created: LearningProgressRecord = {
        id: ref.id,
        uid,
        lessonId,
        pathVersion: LEARNING_PATH_VERSION,
        status: "in_progress",
        startedAtMs: now,
        completedAtMs: null,
        currentSlideIndex: 0,
        updatedAtMs: now,
      };
      tx.create(ref, created);
      return created;
    });
    const lesson = getLearningLesson(lessonId)!;
    return { ...lesson, progress: record.status, startedAtMs: record.startedAtMs, completedAtMs: record.completedAtMs, currentSlideIndex: record.currentSlideIndex ?? 0 };
  }

  async updateSlide(uid: string, lessonId: string, currentSlideIndex: number): Promise<LearningLessonWithProgress> {
    assertUid(uid);
    const lesson = getLearningLesson(lessonId);
    if (!lesson) throw new LearningStoreError("The requested lesson does not exist.", "LESSON_NOT_FOUND", 404);
    const slideCount = lesson.sections.length + 1;
    if (!Number.isSafeInteger(currentSlideIndex) || currentSlideIndex < 0 || currentSlideIndex >= slideCount) {
      throw new LearningStoreError("Choose a valid slide in this lesson.", "INVALID_LEARNING_SLIDE", 400);
    }
    const ref = this.db.collection(PROGRESS_COLLECTION).doc(progressId(uid, lessonId));
    const now = this.now();
    const record = await this.db.runTransaction(async (tx) => {
      await this.assertLessonUnlocked(uid, lessonId, tx);
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) throw new LearningStoreError("Start this lesson before saving slide progress.", "LESSON_NOT_STARTED", 409);
      const existing = snapshot.data() as Partial<LearningProgressRecord>;
      if (existing.id !== ref.id || existing.uid !== uid || existing.lessonId !== lessonId || existing.pathVersion !== LEARNING_PATH_VERSION || (existing.status !== "in_progress" && existing.status !== "completed")) {
        throw new LearningStoreError("Learning progress ownership or version is inconsistent.", "LEARNING_PROGRESS_INCONSISTENT", 503);
      }
      const updated: LearningProgressRecord = {
        id: ref.id, uid, lessonId, pathVersion: LEARNING_PATH_VERSION,
        status: existing.status, startedAtMs: existing.startedAtMs as number,
        completedAtMs: existing.status === "completed" ? existing.completedAtMs as number : null,
        currentSlideIndex, updatedAtMs: now,
      };
      tx.set(ref, updated);
      return updated;
    });
    return { ...lesson, progress: record.status, startedAtMs: record.startedAtMs, completedAtMs: record.completedAtMs, currentSlideIndex: record.currentSlideIndex ?? 0 };
  }
  async getFeedback(uid: string, lessonId: string) {
    assertUid(uid);
    if (!getLearningLesson(lessonId)) {
      throw new LearningStoreError("The requested lesson does not exist.", "LESSON_NOT_FOUND", 404);
    }
    const snapshot = await this.db.collection(PROGRESS_COLLECTION).doc(progressId(uid, lessonId)).get();
    if (!snapshot.exists) return null;
    const data = snapshot.data() as Partial<LearningProgressRecord>;
    if (data.uid !== uid || data.lessonId !== lessonId || data.id !== progressId(uid, lessonId) ||
        data.pathVersion !== LEARNING_PATH_VERSION) {
      throw new LearningStoreError("Learning progress ownership or version is inconsistent.", "LEARNING_PROGRESS_INCONSISTENT", 503);
    }
    return data.feedback ?? null;
  }

  async submitFeedback(uid: string, lessonId: string, input: LearningFeedbackInput) {
    assertUid(uid);
    if (!getLearningLesson(lessonId)) {
      throw new LearningStoreError("The requested lesson does not exist.", "LESSON_NOT_FOUND", 404);
    }
    const ref = this.db.collection(PROGRESS_COLLECTION).doc(progressId(uid, lessonId));
    const now = this.now();
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) {
        throw new LearningStoreError("Complete the lesson before leaving feedback.", "LESSON_NOT_COMPLETED", 409);
      }
      const current = snapshot.data() as Partial<LearningProgressRecord>;
      if (current.uid !== uid || current.lessonId !== lessonId || current.id !== ref.id ||
          current.pathVersion !== LEARNING_PATH_VERSION) {
        throw new LearningStoreError("Learning progress ownership or version is inconsistent.", "LEARNING_PROGRESS_INCONSISTENT", 503);
      }
      if (current.status !== "completed" || !Number.isSafeInteger(current.completedAtMs)) {
        throw new LearningStoreError("Complete the lesson before leaving feedback.", "LESSON_NOT_COMPLETED", 409);
      }
      const validated = validateLearningFeedback(input);
      if (!validated.ok) {
        throw new LearningStoreError(validated.message, "INVALID_LEARNING_FEEDBACK", 400);
      }
      const previous = current.feedback;
      const feedback = {
        ...validated.value,
        createdAtMs: previous?.createdAtMs ?? now,
        updatedAtMs: now,
      };
      tx.update(ref, { feedback, updatedAtMs: now });
      return feedback;
    });
  }

  async completeLesson(uid: string, lessonId: string): Promise<LearningLessonWithProgress> {
    assertUid(uid);
    if (!getLearningLesson(lessonId)) {
      throw new LearningStoreError("The requested lesson does not exist.", "LESSON_NOT_FOUND", 404);
    }
    const ref = this.db.collection(PROGRESS_COLLECTION).doc(progressId(uid, lessonId));
    const now = this.now();
    const record = await this.db.runTransaction(async (tx) => {
      await this.assertLessonUnlocked(uid, lessonId, tx);
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) {
        throw new LearningStoreError("Start this lesson before marking it complete.", "LESSON_NOT_STARTED", 409);
      }
      const existing = snapshot.data() as Partial<LearningProgressRecord>;
      if (existing.id !== ref.id || existing.uid !== uid || existing.lessonId !== lessonId ||
          existing.pathVersion !== LEARNING_PATH_VERSION) {
        throw new LearningStoreError("Learning progress ownership or version is inconsistent.", "LEARNING_PROGRESS_INCONSISTENT", 503);
      }
      if (existing.status === "completed" && Number.isSafeInteger(existing.startedAtMs) &&
          Number.isSafeInteger(existing.completedAtMs) && Number.isSafeInteger(existing.updatedAtMs)) {
        return existing as LearningProgressRecord;
      }
      if (existing.status !== "in_progress" || existing.completedAtMs !== null ||
          !Number.isSafeInteger(existing.startedAtMs) || !Number.isSafeInteger(existing.updatedAtMs)) {
        throw new LearningStoreError("Learning progress has an invalid state.", "LEARNING_PROGRESS_INCONSISTENT", 503);
      }
      const completed: LearningProgressRecord = {
        id: ref.id,
        uid,
        lessonId,
        pathVersion: LEARNING_PATH_VERSION,
        status: "completed",
        startedAtMs: existing.startedAtMs as number,
        completedAtMs: now,
        currentSlideIndex: Number.isSafeInteger(existing.currentSlideIndex) ? existing.currentSlideIndex as number : 0,
        updatedAtMs: now,
      };
      tx.set(ref, completed);
      return completed;
    });
    const lesson = getLearningLesson(lessonId)!;
    return { ...lesson, progress: record.status, startedAtMs: record.startedAtMs, completedAtMs: record.completedAtMs, currentSlideIndex: record.currentSlideIndex ?? 0 };
  }
}
