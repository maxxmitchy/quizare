import type { Firestore, Transaction } from "firebase-admin/firestore";
import { validateLearningFeedback, type LearningFeedbackInput } from "../domain/learning-feedback.js";
import { hashEditorialContent } from "../domain/editorial-workflow.js";
import {
  UPSHIFT_COURSES,
  type LearningCourse,
  type LearningModule,
} from "../domain/curriculum.js";
import {
  UPSHIFT_LESSONS,
  LEARNING_PATH_VERSION,
  type LearningLesson,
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
const PUBLISHED_COLLECTION = "upshift_published_courses";
const VERSION_COLLECTION = "upshift_editorial_versions";

type LessonContext = {
  lesson: LearningLesson;
  course: LearningCourse;
  previousLessonId: string | null;
  prerequisiteLessonIds: string[];
  editorial: boolean;
  contentHash: string | null;
};

const assertUid = (uid: string) => {
  if (typeof uid !== "string" || !uid.trim() || uid.length > 128) {
    throw new LearningStoreError("A valid authenticated account is required.", "INVALID_ACTOR", 401);
  }
};

const progressId = (uid: string, lessonId: string) => uid + "_" + lessonId;
const versionId = (courseId: string, version: number) => courseId + "_v" + version;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function editorialCourseToLearningCourse(content: Record<string, unknown>, version: number): LearningCourse {
  if (typeof content.id !== "string" || !Array.isArray(content.modules) || !Array.isArray(content.lessons)) {
    throw new LearningStoreError("A published editorial course has an invalid content structure.", "LEARNING_CONTENT_INVALID", 503);
  }
  return {
    id: content.id,
    title: String(content.title ?? ""),
    summary: String(content.summary ?? ""),
    audience: String(content.audience ?? ""),
    outcomes: Array.isArray(content.outcomes) ? content.outcomes.filter((value): value is string => typeof value === "string") : [],
    level: content.level === "intermediate" || content.level === "advanced" ? content.level : "introductory",
    estimatedMinutes: Number.isSafeInteger(content.estimatedMinutes) ? content.estimatedMinutes as number : 1,
    topicIds: Array.isArray(content.topicIds) ? content.topicIds.filter((value): value is string => typeof value === "string") : [],
    skillIds: Array.isArray(content.skillIds) ? content.skillIds.filter((value): value is string => typeof value === "string") : [],
    modules: content.modules as LearningModule[],
    prerequisiteCourseIds: Array.isArray(content.prerequisiteCourseIds) ? content.prerequisiteCourseIds.filter((value): value is string => typeof value === "string") : [],
    relatedCourseIds: Array.isArray(content.relatedCourseIds) ? content.relatedCourseIds.filter((value): value is string => typeof value === "string") : [],
    status: "published",
    version,
  };
}

function editorialLessonToLearningLesson(value: unknown): LearningLesson | null {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.title !== "string" ||
      typeof value.summary !== "string" || typeof value.objective !== "string" ||
      !Array.isArray(value.sections) || !isRecord(value.exercise)) return null;
  return {
    id: value.id,
    title: value.title,
    summary: value.summary,
    estimatedMinutes: Number.isSafeInteger(value.estimatedMinutes) ? value.estimatedMinutes as number : 1,
    objective: value.objective,
    sections: value.sections as LearningLesson["sections"],
    exercise: value.exercise as LearningLesson["exercise"],
    ...(Array.isArray(value.sources) ? { sources: value.sources } : {}),
  };
}

function progressProjection(
  lessons: readonly LearningLesson[],
  records: readonly LearningProgressRecord[],
): LearningLessonWithProgress[] {
  const byLesson = new Map(records.map((record) => [record.lessonId, record]));
  return lessons.map((lesson) => {
    const record = byLesson.get(lesson.id);
    return {
      ...lesson,
      progress: record?.status ?? "not_started",
      startedAtMs: record?.startedAtMs ?? null,
      completedAtMs: record?.completedAtMs ?? null,
      currentSlideIndex: record?.currentSlideIndex ?? 0,
    };
  });
}

export class LearningStore {
  constructor(private readonly db: Firestore, private readonly now: () => number = Date.now) {}

  async getPublishedCourses(): Promise<LearningCourse[]> {
    const snapshot = await this.db.collection(PUBLISHED_COLLECTION).limit(101).get();
    if (snapshot.size > 100) throw new LearningStoreError("The published learning catalogue exceeds its safe live-read limit.", "LEARNING_CATALOG_LIMIT", 503);
    const dynamic = snapshot.docs.map((doc) => {
      const data = doc.data();
      if (data.courseId !== doc.id || !Number.isSafeInteger(data.version) || typeof data.contentHash !== "string" ||
          !isRecord(data.content) || data.content.id !== doc.id || hashEditorialContent(data.content as never) !== data.contentHash) {
        throw new LearningStoreError("A published course record is inconsistent.", "LEARNING_CONTENT_INVALID", 503);
      }
      return editorialCourseToLearningCourse(data.content, data.version as number);
    });
    const staticIds = new Set(UPSHIFT_COURSES.map((course) => course.id));
    if (dynamic.some((course) => staticIds.has(course.id))) {
      throw new LearningStoreError("Published editorial content conflicts with the built-in curriculum.", "LEARNING_CONTENT_ID_COLLISION", 503);
    }
    const lessonIds = new Set(UPSHIFT_LESSONS.map((lesson) => lesson.id));
    for (const course of dynamic) {
      for (const lessonId of course.modules.flatMap((module) => module.lessonIds)) {
        if (lessonIds.has(lessonId)) throw new LearningStoreError("Published editorial lesson IDs are not unique.", "LEARNING_CONTENT_ID_COLLISION", 503);
        lessonIds.add(lessonId);
      }
    }
    return [...UPSHIFT_COURSES, ...dynamic];
  }

  async getPublishedCourse(courseId: string): Promise<LearningCourse | null> {
    const staticCourse = UPSHIFT_COURSES.find((course) => course.id === courseId);
    if (staticCourse) return staticCourse;
    const snapshot = await this.db.collection(PUBLISHED_COLLECTION).doc(courseId).get();
    if (!snapshot.exists) return null;
    const data = snapshot.data()!;
    if (data.courseId !== courseId || !Number.isSafeInteger(data.version) || !isRecord(data.content) ||
        data.content.id !== courseId || typeof data.contentHash !== "string" || hashEditorialContent(data.content as never) !== data.contentHash) {
      throw new LearningStoreError("The published course record is inconsistent.", "LEARNING_CONTENT_INVALID", 503);
    }
    return editorialCourseToLearningCourse(data.content, data.version as number);
  }

  private async loadVersionContent(courseId: string, version: number, expectedHash?: string): Promise<{
    course: LearningCourse;
    lessonsById: Map<string, LearningLesson>;
    contentHash: string;
  }> {
    const snapshot = await this.db.collection(VERSION_COLLECTION).doc(versionId(courseId, version)).get();
    if (!snapshot.exists) throw new LearningStoreError("The lesson's original content version is unavailable.", "LEARNING_CONTENT_VERSION_MISSING", 503);
    const data = snapshot.data()!;
    if (data.courseId !== courseId || data.version !== version || typeof data.contentHash !== "string" ||
        (expectedHash && data.contentHash !== expectedHash) || !isRecord(data.content) ||
        hashEditorialContent(data.content as never) !== data.contentHash || !Array.isArray(data.content.lessons)) {
      throw new LearningStoreError("The lesson's original content version failed its integrity check.", "LEARNING_CONTENT_VERSION_INVALID", 503);
    }
    const course = editorialCourseToLearningCourse(data.content, version);
    const lessonsById = new Map<string, LearningLesson>();
    for (const raw of data.content.lessons) {
      const lesson = editorialLessonToLearningLesson(raw);
      if (!lesson || lessonsById.has(lesson.id)) throw new LearningStoreError("The immutable course version contains invalid or duplicate lessons.", "LEARNING_CONTENT_VERSION_INVALID", 503);
      lessonsById.set(lesson.id, lesson);
    }
    return { course, lessonsById, contentHash: data.contentHash };
  }

  private async loadPublishedContent(course: LearningCourse): Promise<{
    lessonsById: Map<string, LearningLesson>;
    contentHash: string;
  }> {
    const snapshot = await this.db.collection(PUBLISHED_COLLECTION).doc(course.id).get();
    const data = snapshot.data();
    if (!snapshot.exists || !data || data.courseId !== course.id || data.version !== course.version ||
        typeof data.contentHash !== "string" || !isRecord(data.content) ||
        hashEditorialContent(data.content as never) !== data.contentHash || !Array.isArray(data.content.lessons)) {
      throw new LearningStoreError("The published course changed while its lessons were being resolved. Retry the request.", "LEARNING_CONTENT_CHANGED", 409);
    }
    const lessonsById = new Map<string, LearningLesson>();
    for (const raw of data.content.lessons) {
      const lesson = editorialLessonToLearningLesson(raw);
      if (!lesson || lessonsById.has(lesson.id)) throw new LearningStoreError("The published course contains invalid or duplicate lessons.", "LEARNING_CONTENT_INVALID", 503);
      lessonsById.set(lesson.id, lesson);
    }
    return { lessonsById, contentHash: data.contentHash };
  }

  private async getLessonContext(lessonId: string, uid?: string): Promise<LessonContext | null> {
    if (uid) {
      const progress = await this.db.collection(PROGRESS_COLLECTION).doc(progressId(uid, lessonId)).get();
      if (progress.exists) {
        const data = progress.data()!;
        if (data.courseId !== undefined || data.contentVersion !== undefined || data.contentHash !== undefined) {
          if (typeof data.courseId !== "string" || typeof data.contentVersion !== "number" ||
              !Number.isSafeInteger(data.contentVersion) || typeof data.contentHash !== "string") {
            throw new LearningStoreError("Learning progress has incomplete editorial version provenance.", "LEARNING_PROGRESS_INCONSISTENT", 503);
          }
          const pinned = await this.loadVersionContent(data.courseId, data.contentVersion, data.contentHash);
          const lesson = pinned.lessonsById.get(lessonId);
          if (!lesson || !pinned.course.modules.some((module) => module.lessonIds.includes(lessonId))) {
            throw new LearningStoreError("The lesson is missing from its pinned content version.", "LEARNING_CONTENT_VERSION_INVALID", 503);
          }
          const context = this.contextFor(pinned.course, lesson, true, data.contentHash);
          const courses = await this.getPublishedCourses();
          return { ...context, prerequisiteLessonIds: await this.getPrerequisiteLessonIds(pinned.course, courses) };
        }
      }
    }
    const courses = await this.getPublishedCourses();
    const course = courses.find((item) => item.modules.some((module) => module.lessonIds.includes(lessonId)));
    if (!course) return null;
    const editorial = !UPSHIFT_COURSES.some((item) => item.id === course.id);
    let lesson: LearningLesson | null = null;
    let contentHash: string | null = null;
    if (editorial) {
      const published = await this.loadPublishedContent(course);
      lesson = published.lessonsById.get(lessonId) ?? null;
      contentHash = published.contentHash;
    } else {
      lesson = UPSHIFT_LESSONS.find((item) => item.id === lessonId) ?? null;
    }
    if (!lesson) return null;
    const context = this.contextFor(course, lesson, editorial, contentHash);
    return { ...context, prerequisiteLessonIds: await this.getPrerequisiteLessonIds(course, courses) };
  }

  private contextFor(course: LearningCourse, lesson: LearningLesson, editorial: boolean, contentHash: string | null): LessonContext {
    const ordered = course.modules.flatMap((module) => module.lessonIds);
    const index = ordered.indexOf(lesson.id);
    const previousLessonId = index > 0 ? ordered[index - 1] ?? null : null;
    return {
      course, lesson, editorial, contentHash, previousLessonId,
      prerequisiteLessonIds: [],
    };
  }

  private async getPrerequisiteLessonIds(course: LearningCourse, courses: readonly LearningCourse[]): Promise<string[]> {
    return course.prerequisiteCourseIds.flatMap((courseId) => {
      const prerequisite = courses.find((item) => item.id === courseId);
      return prerequisite?.modules.flatMap((module) => module.lessonIds) ?? [];
    });
  }

  private async assertLessonUnlocked(uid: string, context: LessonContext, tx: Transaction): Promise<void> {
    const required = [
      ...(context.previousLessonId ? [context.previousLessonId] : []),
      ...context.prerequisiteLessonIds,
    ];
    for (const requiredLessonId of [...new Set(required)]) {
      const ref = this.db.collection(PROGRESS_COLLECTION).doc(progressId(uid, requiredLessonId));
      const snapshot = await tx.get(ref);
      if (!snapshot.exists || snapshot.data()?.status !== "completed") {
        throw new LearningStoreError(
          context.previousLessonId === requiredLessonId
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
    const [snapshot, courses] = await Promise.all([
      this.db.collection(PROGRESS_COLLECTION).where("uid", "==", uid).limit(501).get(),
      this.getPublishedCourses(),
    ]);
    if (snapshot.size > 500) throw new LearningStoreError("Your learning history exceeds its safe live-read limit.", "LEARNING_PROGRESS_LIMIT", 503);
    const records: LearningProgressRecord[] = [];
    const lessonsById = new Map<string, LearningLesson>();
    for (const course of courses) {
      if (UPSHIFT_COURSES.some((item) => item.id === course.id)) {
        for (const lessonId of course.modules.flatMap((module) => module.lessonIds)) {
          const lesson = UPSHIFT_LESSONS.find((item) => item.id === lessonId);
          if (!lesson) throw new LearningStoreError("A built-in course references missing lesson content.", "LEARNING_CONTENT_INVALID", 503);
          lessonsById.set(lessonId, lesson);
        }
      } else {
        const published = await this.loadPublishedContent(course);
        for (const lessonId of course.modules.flatMap((module) => module.lessonIds)) {
          const lesson = published.lessonsById.get(lessonId);
          if (!lesson) throw new LearningStoreError("A published course references missing lesson content.", "LEARNING_CONTENT_INVALID", 503);
          lessonsById.set(lessonId, lesson);
        }
      }
    }
    const pinnedVersions = new Map<string, { lessonsById: Map<string, LearningLesson>; contentHash: string }>();
    for (const doc of snapshot.docs) {
      const data = doc.data() as Partial<LearningProgressRecord>;
      const validStatus = data.status === "in_progress" || data.status === "completed";
      const validCompletionTime = data.status === "in_progress" ? data.completedAtMs === null : Number.isSafeInteger(data.completedAtMs);
      if (data.id !== doc.id || data.uid !== uid || typeof data.lessonId !== "string" ||
          doc.id !== progressId(uid, data.lessonId) || data.pathVersion !== LEARNING_PATH_VERSION ||
          !validStatus || !Number.isSafeInteger(data.startedAtMs) || !validCompletionTime ||
          !Number.isSafeInteger(data.updatedAtMs)) {
        throw new LearningStoreError("Learning progress contains an invalid or mismatched record.", "LEARNING_PROGRESS_INCONSISTENT", 503);
      }
      if (data.courseId !== undefined || data.contentVersion !== undefined || data.contentHash !== undefined) {
        if (typeof data.courseId !== "string" || typeof data.contentVersion !== "number" ||
            !Number.isSafeInteger(data.contentVersion) || typeof data.contentHash !== "string") {
          throw new LearningStoreError("Learning progress has incomplete editorial version provenance.", "LEARNING_PROGRESS_INCONSISTENT", 503);
        }
        const key = versionId(data.courseId, data.contentVersion);
        let pinned = pinnedVersions.get(key);
        if (!pinned) {
          pinned = await this.loadVersionContent(data.courseId, data.contentVersion, data.contentHash);
          pinnedVersions.set(key, pinned);
        }
        if (pinned.contentHash !== data.contentHash) throw new LearningStoreError("Learner progress points to a conflicting content hash.", "LEARNING_PROGRESS_INCONSISTENT", 503);
        const pinnedLesson = pinned.lessonsById.get(data.lessonId);
        if (!pinnedLesson) throw new LearningStoreError("A learner's pinned lesson is missing from its original version.", "LEARNING_CONTENT_VERSION_INVALID", 503);
        lessonsById.set(data.lessonId, pinnedLesson);
      }
      const lesson = lessonsById.get(data.lessonId);
      if (!lesson || (data.currentSlideIndex !== undefined && (!Number.isSafeInteger(data.currentSlideIndex) ||
          (data.currentSlideIndex as number) < 0 || (data.currentSlideIndex as number) >= lesson.sections.length + 1))) {
        throw new LearningStoreError("Learning progress references unavailable lesson content.", "LEARNING_PROGRESS_INCONSISTENT", 503);
      }
      records.push(data as LearningProgressRecord);
    }
    return progressProjection([...lessonsById.values()], records);
  }

  async startLesson(uid: string, lessonId: string): Promise<LearningLessonWithProgress> {
    assertUid(uid);
    const context = await this.getLessonContext(lessonId, uid);
    if (!context) throw new LearningStoreError("The requested lesson does not exist.", "LESSON_NOT_FOUND", 404);
    const ref = this.db.collection(PROGRESS_COLLECTION).doc(progressId(uid, lessonId));
    const now = this.now();
    const record = await this.db.runTransaction(async (tx) => {
      await this.assertLessonUnlocked(uid, context, tx);
      const snapshot = await tx.get(ref);
      if (snapshot.exists) {
        const existing = snapshot.data() as Partial<LearningProgressRecord>;
        if (existing.id !== ref.id || existing.uid !== uid || existing.lessonId !== lessonId ||
            existing.pathVersion !== LEARNING_PATH_VERSION) {
          throw new LearningStoreError("Learning progress ownership or version is inconsistent.", "LEARNING_PROGRESS_INCONSISTENT", 503);
        }
        if (existing.status === "completed" && Number.isSafeInteger(existing.startedAtMs) &&
            Number.isSafeInteger(existing.completedAtMs) && Number.isSafeInteger(existing.updatedAtMs)) return existing as LearningProgressRecord;
        if (existing.status !== "in_progress" || existing.completedAtMs !== null ||
            !Number.isSafeInteger(existing.startedAtMs) || !Number.isSafeInteger(existing.updatedAtMs)) {
          throw new LearningStoreError("Learning progress has an invalid state.", "LEARNING_PROGRESS_INCONSISTENT", 503);
        }
        const updated = { ...existing, updatedAtMs: now } as LearningProgressRecord;
        tx.set(ref, updated);
        return updated;
      }
      const created: LearningProgressRecord = {
        id: ref.id, uid, lessonId, pathVersion: LEARNING_PATH_VERSION,
        status: "in_progress", startedAtMs: now, completedAtMs: null,
        currentSlideIndex: 0, updatedAtMs: now,
        ...(context.editorial && context.contentHash ? { courseId: context.course.id, contentVersion: context.course.version, contentHash: context.contentHash } : {}),
      };
      tx.create(ref, created);
      return created;
    });
    let lesson = context.lesson;
    if (record.courseId && typeof record.contentVersion === "number" && Number.isSafeInteger(record.contentVersion) && typeof record.contentHash === "string") {
      const pinned = await this.loadVersionContent(record.courseId, record.contentVersion, record.contentHash);
      lesson = pinned.lessonsById.get(lessonId) ?? context.lesson;
    }
    return { ...lesson, progress: record.status, startedAtMs: record.startedAtMs, completedAtMs: record.completedAtMs, currentSlideIndex: record.currentSlideIndex ?? 0 };
  }

  async updateSlide(uid: string, lessonId: string, currentSlideIndex: number): Promise<LearningLessonWithProgress> {
    assertUid(uid);
    const context = await this.getLessonContext(lessonId, uid);
    if (!context) throw new LearningStoreError("The requested lesson does not exist.", "LESSON_NOT_FOUND", 404);
    const slideCount = context.lesson.sections.length + 1;
    if (!Number.isSafeInteger(currentSlideIndex) || currentSlideIndex < 0 || currentSlideIndex >= slideCount) {
      throw new LearningStoreError("Choose a valid slide in this lesson.", "INVALID_LEARNING_SLIDE", 400);
    }
    const ref = this.db.collection(PROGRESS_COLLECTION).doc(progressId(uid, lessonId));
    const now = this.now();
    const record = await this.db.runTransaction(async (tx) => {
      await this.assertLessonUnlocked(uid, context, tx);
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) throw new LearningStoreError("Start this lesson before saving slide progress.", "LESSON_NOT_STARTED", 409);
      const existing = snapshot.data() as Partial<LearningProgressRecord>;
      if (existing.id !== ref.id || existing.uid !== uid || existing.lessonId !== lessonId ||
          existing.pathVersion !== LEARNING_PATH_VERSION || (existing.status !== "in_progress" && existing.status !== "completed")) {
        throw new LearningStoreError("Learning progress ownership or version is inconsistent.", "LEARNING_PROGRESS_INCONSISTENT", 503);
      }
      const updated: LearningProgressRecord = {
        id: ref.id, uid, lessonId, pathVersion: LEARNING_PATH_VERSION,
        status: existing.status, startedAtMs: existing.startedAtMs as number,
        completedAtMs: existing.status === "completed" ? existing.completedAtMs as number : null,
        currentSlideIndex, updatedAtMs: now,
        ...(typeof existing.courseId === "string" ? { courseId: existing.courseId } : {}),
        ...(Number.isSafeInteger(existing.contentVersion) ? { contentVersion: existing.contentVersion as number } : {}),
        ...(typeof existing.contentHash === "string" ? { contentHash: existing.contentHash } : {}),
      };
      tx.set(ref, updated);
      return updated;
    });
    return { ...context.lesson, progress: record.status, startedAtMs: record.startedAtMs, completedAtMs: record.completedAtMs, currentSlideIndex: record.currentSlideIndex ?? 0 };
  }

  async getFeedback(uid: string, lessonId: string) {
    assertUid(uid);
    const context = await this.getLessonContext(lessonId, uid);
    if (!context) throw new LearningStoreError("The requested lesson does not exist.", "LESSON_NOT_FOUND", 404);
    const snapshot = await this.db.collection(PROGRESS_COLLECTION).doc(progressId(uid, lessonId)).get();
    if (!snapshot.exists) return null;
    const data = snapshot.data() as Partial<LearningProgressRecord>;
    if (data.uid !== uid || data.lessonId !== lessonId || data.id !== progressId(uid, lessonId) ||
        data.pathVersion !== LEARNING_PATH_VERSION) throw new LearningStoreError("Learning progress ownership or version is inconsistent.", "LEARNING_PROGRESS_INCONSISTENT", 503);
    return data.feedback ?? null;
  }

  async submitFeedback(uid: string, lessonId: string, input: LearningFeedbackInput) {
    assertUid(uid);
    const context = await this.getLessonContext(lessonId, uid);
    if (!context) throw new LearningStoreError("The requested lesson does not exist.", "LESSON_NOT_FOUND", 404);
    const ref = this.db.collection(PROGRESS_COLLECTION).doc(progressId(uid, lessonId));
    const now = this.now();
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) throw new LearningStoreError("Complete the lesson before leaving feedback.", "LESSON_NOT_COMPLETED", 409);
      const current = snapshot.data() as Partial<LearningProgressRecord>;
      if (current.uid !== uid || current.lessonId !== lessonId || current.id !== ref.id ||
          current.pathVersion !== LEARNING_PATH_VERSION) throw new LearningStoreError("Learning progress ownership or version is inconsistent.", "LEARNING_PROGRESS_INCONSISTENT", 503);
      if (current.status !== "completed" || !Number.isSafeInteger(current.completedAtMs)) throw new LearningStoreError("Complete the lesson before leaving feedback.", "LESSON_NOT_COMPLETED", 409);
      const validated = validateLearningFeedback(input);
      if (!validated.ok) throw new LearningStoreError(validated.message, "INVALID_LEARNING_FEEDBACK", 400);
      const previous = current.feedback;
      const feedback = { ...validated.value, createdAtMs: previous?.createdAtMs ?? now, updatedAtMs: now };
      tx.update(ref, { feedback, updatedAtMs: now });
      return feedback;
    });
  }

  async completeLesson(uid: string, lessonId: string): Promise<LearningLessonWithProgress> {
    assertUid(uid);
    const context = await this.getLessonContext(lessonId, uid);
    if (!context) throw new LearningStoreError("The requested lesson does not exist.", "LESSON_NOT_FOUND", 404);
    const ref = this.db.collection(PROGRESS_COLLECTION).doc(progressId(uid, lessonId));
    const now = this.now();
    const record = await this.db.runTransaction(async (tx) => {
      await this.assertLessonUnlocked(uid, context, tx);
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) throw new LearningStoreError("Start this lesson before marking it complete.", "LESSON_NOT_STARTED", 409);
      const existing = snapshot.data() as Partial<LearningProgressRecord>;
      if (existing.id !== ref.id || existing.uid !== uid || existing.lessonId !== lessonId ||
          existing.pathVersion !== LEARNING_PATH_VERSION) throw new LearningStoreError("Learning progress ownership or version is inconsistent.", "LEARNING_PROGRESS_INCONSISTENT", 503);
      if (existing.status === "completed" && Number.isSafeInteger(existing.startedAtMs) &&
          Number.isSafeInteger(existing.completedAtMs) && Number.isSafeInteger(existing.updatedAtMs)) return existing as LearningProgressRecord;
      if (existing.status !== "in_progress" || existing.completedAtMs !== null ||
          !Number.isSafeInteger(existing.startedAtMs) || !Number.isSafeInteger(existing.updatedAtMs)) {
        throw new LearningStoreError("Learning progress has an invalid state.", "LEARNING_PROGRESS_INCONSISTENT", 503);
      }
      const completed: LearningProgressRecord = {
        id: ref.id, uid, lessonId, pathVersion: LEARNING_PATH_VERSION,
        status: "completed", startedAtMs: existing.startedAtMs as number,
        completedAtMs: now, currentSlideIndex: Number.isSafeInteger(existing.currentSlideIndex) ? existing.currentSlideIndex as number : 0,
        updatedAtMs: now,
        ...(typeof existing.courseId === "string" ? { courseId: existing.courseId } : {}),
        ...(Number.isSafeInteger(existing.contentVersion) ? { contentVersion: existing.contentVersion as number } : {}),
        ...(typeof existing.contentHash === "string" ? { contentHash: existing.contentHash } : {}),
      };
      tx.set(ref, completed);
      return completed;
    });
    return { ...context.lesson, progress: record.status, startedAtMs: record.startedAtMs, completedAtMs: record.completedAtMs, currentSlideIndex: record.currentSlideIndex ?? 0 };
  }
}
