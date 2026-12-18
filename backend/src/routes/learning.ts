import { Router } from "express";
import type { DocumentSnapshot } from "firebase-admin/firestore";
import { optionalAuth, requireAuth } from "../middleware/require-auth.js";
import { adminDb } from "../firebase.js";
import { LEARNING_PATH_VERSION, getLearningLesson, UPSHIFT_LESSONS, type LearningLessonWithProgress } from "../domain/learning.js";
import { CURRICULUM_SCHEMA_VERSION, getPreviousLessonId, getPublishedCourse, projectLearningCatalog, projectLearningCourse } from "../domain/curriculum.js";
import { LearningStore } from "../repositories/learning-store.js";

export const learningRouter = Router();
learningRouter.use(optionalAuth);

const store = new LearningStore(adminDb);
function anonymousLegacyProgress(): LearningLessonWithProgress[] {
  return UPSHIFT_LESSONS.map((lesson) => ({
    ...lesson,
    progress: "not_started",
    startedAtMs: null,
    completedAtMs: null,
    currentSlideIndex: 0,
  }));
}
function parsePublishedDynamicLesson(snapshot: DocumentSnapshot) {
  if (!snapshot.exists || snapshot.data()?.status !== "PUBLISHED") return null;
  const data = snapshot.data()!;
  return {
    id: data.id, title: data.title, summary: data.summary, objective: data.objective,
    estimatedMinutes: data.estimatedMinutes,
    sections: (Array.isArray(data.slides) ? data.slides : []).map((slide: Record<string, unknown>) => ({
      id: slide.id, heading: String(slide.heading ?? ""), body: String(slide.body ?? ""), takeaways: Array.isArray(slide.takeaways) ? slide.takeaways : [],
      images: Array.isArray(slide.images) ? slide.images : [], links: Array.isArray(slide.links) ? slide.links : [],
    })),
    exercise: { prompt: String(data.exercise?.prompt ?? ""), deliverable: String(data.exercise?.deliverable ?? "") }, contentVersion: Number.isSafeInteger(data.version) ? data.version : 1,
  };
}
async function getDynamicLesson(lessonId: string) {
  const snapshot = await adminDb.collection("learn_lessons").doc(lessonId).get();
  return parsePublishedDynamicLesson(snapshot);
}
function clampSlideIndex(value: unknown, slideCount: number): number {
  return Number.isSafeInteger(value) ? Math.min(slideCount, Math.max(0, Number(value))) : 0;
}

async function dynamicProgress(uid: string | undefined, lessonId: string, slideCount: number) {
  if (!uid) return { progress: "not_started" as const, startedAtMs: null, completedAtMs: null, currentSlideIndex: 0 };
  const ref = adminDb.collection("learn_content_progress").doc(uid + "_" + lessonId);
  const snapshot = await ref.get();
  const data = snapshot.data();
  if (!snapshot.exists) {
    const legacy = await adminDb.collection("upshift_learning_progress").doc(uid + "_" + lessonId).get();
    const old = legacy.data();
    if (legacy.exists && old?.uid === uid && old?.lessonId === lessonId && (old.status === "in_progress" || old.status === "completed")) return {
      progress: old.status, startedAtMs: old.startedAtMs ?? null, completedAtMs: old.completedAtMs ?? null,
      currentSlideIndex: clampSlideIndex(old.currentSlideIndex, slideCount),
    };
    return { progress: "not_started" as const, startedAtMs: null, completedAtMs: null, currentSlideIndex: 0 };
  }
  // A malformed private progress record must not take down the entire public
  // learning catalogue (and therefore the challenge detail page). Treat it as
  // unstarted for read projection; write transitions remain strict.
  if (data?.uid !== uid || data?.lessonId !== lessonId || (data.status !== "in_progress" && data.status !== "completed")) {
    return { progress: "not_started" as const, startedAtMs: null, completedAtMs: null, currentSlideIndex: 0 };
  }
  return {
    progress: data.status, startedAtMs: data.startedAtMs ?? null, completedAtMs: data.completedAtMs ?? null,
    currentSlideIndex: clampSlideIndex(data.currentSlideIndex, slideCount),
  };
}
type PublishedDynamicLesson = NonNullable<ReturnType<typeof parsePublishedDynamicLesson>>;
function parseCatalogIds(value: unknown, maximum: number): string[] | null {
  if (value === undefined) return [];
  if (typeof value !== "string" || value.length > maximum * 129) return null;
  const ids = value.split(",").map((id) => id.trim());
  if (ids.length > maximum || ids.some((id) => !/^[A-Za-z0-9_-]{1,128}$/.test(id))) return null;
  return [...new Set(ids)];
}

async function getDocumentsByIds(collectionName: string, ids: readonly string[]): Promise<DocumentSnapshot[]> {
  const snapshots: DocumentSnapshot[] = [];
  for (let index = 0; index < ids.length; index += 100) {
    const batch = ids.slice(index, index + 100);
    if (!batch.length) continue;
    snapshots.push(...await adminDb.getAll(...batch.map((id) => adminDb.collection(collectionName).doc(id))));
  }
  return snapshots;
}

type DynamicProgressProjection = {
  progress: "not_started" | "in_progress" | "completed";
  startedAtMs: number | null;
  completedAtMs: number | null;
  currentSlideIndex: number;
};


function defaultDynamicProgress(): DynamicProgressProjection {
  return { progress: "not_started", startedAtMs: null, completedAtMs: null, currentSlideIndex: 0 };
}

async function getDynamicProgressMap(uid: string | undefined, lessonIds: readonly string[], slideCounts: ReadonlyMap<string, number>) {
  const result = new Map<string, ReturnType<typeof defaultDynamicProgress>>();
  for (const id of lessonIds) result.set(id, defaultDynamicProgress());
  if (!uid || lessonIds.length === 0) return result;

  const currentSnapshots = await getDocumentsByIds("learn_content_progress", lessonIds.map((id) => uid + "_" + id));
  const currentById = new Map(currentSnapshots.map((snapshot) => [snapshot.id, snapshot]));
  const missingIds = lessonIds.filter((id) => !currentById.get(uid + "_" + id)?.exists);
  const legacySnapshots = await getDocumentsByIds("upshift_learning_progress", missingIds.map((id) => uid + "_" + id));
  const legacyById = new Map(legacySnapshots.map((snapshot) => [snapshot.id, snapshot]));

  for (const lessonId of lessonIds) {
    const current = currentById.get(uid + "_" + lessonId);
    const data = current?.data();
    const slideCount = slideCounts.get(lessonId) ?? 0;
    if (current?.exists) {
      if (data?.uid === uid && data?.lessonId === lessonId && (data.status === "in_progress" || data.status === "completed")) {
        result.set(lessonId, {
          progress: data.status,
          startedAtMs: data.startedAtMs ?? null,
          completedAtMs: data.completedAtMs ?? null,
          currentSlideIndex: clampSlideIndex(data.currentSlideIndex, slideCount),
        });
      }
      continue;
    }
    const legacy = legacyById.get(uid + "_" + lessonId);
    const old = legacy?.data();
    if (legacy?.exists && old?.uid === uid && old?.lessonId === lessonId && (old.status === "in_progress" || old.status === "completed")) {
      result.set(lessonId, {
        progress: old.status,
        startedAtMs: old.startedAtMs ?? null,
        completedAtMs: old.completedAtMs ?? null,
        currentSlideIndex: clampSlideIndex(old.currentSlideIndex, slideCount),
      });
    }
  }
  return result;
}

function projectDynamicLessonSnapshot(snapshot: DocumentSnapshot, progress: DynamicProgressProjection) {
  if (!snapshot.exists || snapshot.data()?.status !== "PUBLISHED") return null;
  const data = snapshot.data()!;
  return {
    id: data.id, title: data.title, summary: data.summary, objective: data.objective,
    estimatedMinutes: data.estimatedMinutes,
    sections: (Array.isArray(data.slides) ? data.slides : []).map((slide: Record<string, unknown>) => ({
      id: slide.id, heading: String(slide.heading ?? ""), body: String(slide.body ?? ""), takeaways: Array.isArray(slide.takeaways) ? slide.takeaways : [],
      images: Array.isArray(slide.images) ? slide.images : [], links: Array.isArray(slide.links) ? slide.links : [],
    })),
    exercise: { prompt: String(data.exercise?.prompt ?? ""), deliverable: String(data.exercise?.deliverable ?? "") },
    contentVersion: Number.isSafeInteger(data.version) ? data.version : 1,
    ...progress,
    locked: false,
  };
}


async function startDynamicLesson(uid: string, lessonId: string, lesson: PublishedDynamicLesson) {
  const ref = adminDb.collection("learn_content_progress").doc(uid + "_" + lessonId), now = Date.now();
  const progress: Record<string, any> = await adminDb.runTransaction(async (tx) => {
    const snapshot = await tx.get(ref), current = snapshot.data() as Record<string, any> | undefined;
    if (snapshot.exists) {
      if (current?.uid !== uid || current?.lessonId !== lessonId || !["in_progress", "completed"].includes(String(current?.status))) throw Object.assign(new Error("Learning progress is inconsistent."), { status: 503, code: "LEARN_PROGRESS_INCONSISTENT" });
      const next = {
        ...current,
        currentSlideIndex: clampSlideIndex(current.currentSlideIndex, lesson.sections.length),
        contentVersion: lesson.contentVersion,
        updatedAtMs: now,
      };
      tx.set(ref, next);
      return next;
    }
    const next = { id: ref.id, uid, lessonId, status: "in_progress", startedAtMs: now, completedAtMs: null, currentSlideIndex: 0, contentVersion: lesson.contentVersion, updatedAtMs: now };
    tx.create(ref, next); return next;
  });
  return { ...lesson, progress: progress.status, startedAtMs: progress.startedAtMs, completedAtMs: progress.completedAtMs, currentSlideIndex: progress.currentSlideIndex ?? 0, locked: false };
}

async function updateDynamicSlide(uid: string, lessonId: string, currentSlideIndex: number, lesson: PublishedDynamicLesson) {
  if (currentSlideIndex < 0 || currentSlideIndex > lesson.sections.length) throw Object.assign(new Error("Choose a valid slide."), { status: 400, code: "INVALID_LEARNING_SLIDE" });
  const ref = adminDb.collection("learn_content_progress").doc(uid + "_" + lessonId), now = Date.now();
  const progress: Record<string, any> = await adminDb.runTransaction(async (tx) => {
    const snapshot = await tx.get(ref), current = snapshot.data();
    if (!snapshot.exists || current?.uid !== uid || current?.lessonId !== lessonId || !["in_progress", "completed"].includes(String(current?.status))) throw Object.assign(new Error("Start this lesson before saving slide progress."), { status: 409, code: "LESSON_NOT_STARTED" });
    const next = { ...current, currentSlideIndex, contentVersion: lesson.contentVersion, updatedAtMs: now }; tx.set(ref, next); return next;
  });
  return { ...lesson, progress: progress.status, startedAtMs: progress.startedAtMs, completedAtMs: progress.completedAtMs, currentSlideIndex: progress.currentSlideIndex, locked: false };
}

async function completeDynamicLesson(uid: string, lessonId: string, lesson: PublishedDynamicLesson) {
  const ref = adminDb.collection("learn_content_progress").doc(uid + "_" + lessonId), now = Date.now();
  const progress: Record<string, any> = await adminDb.runTransaction(async (tx) => {
    const snapshot = await tx.get(ref), current = snapshot.data();
    if (!snapshot.exists || current?.uid !== uid || current?.lessonId !== lessonId || !["in_progress", "completed"].includes(String(current?.status))) throw Object.assign(new Error("Start this lesson before completing it."), { status: 409, code: "LESSON_NOT_STARTED" });
    const next = { ...current, status: "completed", completedAtMs: current.completedAtMs ?? now, currentSlideIndex: lesson.sections.length, contentVersion: lesson.contentVersion, updatedAtMs: now }; tx.set(ref, next); return next;
  });
  return { ...lesson, progress: progress.status, startedAtMs: progress.startedAtMs, completedAtMs: progress.completedAtMs, currentSlideIndex: progress.currentSlideIndex, locked: false };
}

function projectLessonAccess(lesson: LearningLessonWithProgress, progress: readonly LearningLessonWithProgress[]) {
  const previousLessonId = getPreviousLessonId(lesson.id);
  const locked = Boolean(previousLessonId && progress.find((item) => item.id === previousLessonId)?.progress !== "completed");
  if (!locked) return { ...lesson, locked: false };
  return { ...lesson, locked: true, objective: "", sections: [], exercise: { prompt: "", deliverable: "" } };
}

learningRouter.get("/taxonomy", async (_req, res, next) => {
  try {
    // Learner-facing taxonomy is read-only and contains no question or answer data.
    const snapshot = await adminDb.collection("question_taxonomy")
      .where("active", "==", true)
      .limit(500)
      .get();
    const nodes = snapshot.docs
      .map((document) => document.data())
      .filter((node) => node.active === true &&
        typeof node.id === "string" &&
        typeof node.name === "string" &&
        ["SUBJECT", "TOPIC", "SUBTOPIC"].includes(String(node.level)))
      .map((node) => ({
        id: node.id,
        name: node.name,
        level: node.level,
        parentId: typeof node.parentId === "string" ? node.parentId : null,
        ...(typeof node.description === "string" && node.description ? { description: node.description } : {}),
        sortOrder: Number.isSafeInteger(node.sortOrder) ? node.sortOrder : 0,
      }))
      .sort((a, b) => a.level.localeCompare(b.level) || a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    return res.status(200).json({ nodes });
  } catch (error) {
    return next(error);
  }
});

learningRouter.get("/dashboard", requireAuth, async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const [dynamicProgress, legacyProgress] = await Promise.all([
      adminDb.collection("learn_content_progress").where("uid", "==", uid)
        .where("status", "==", "in_progress").orderBy("startedAtMs", "desc").limit(1).get(),
      adminDb.collection("upshift_learning_progress").where("uid", "==", uid)
        .where("status", "==", "in_progress").orderBy("startedAtMs", "desc").limit(1).get(),
    ]);
    const candidates = [...dynamicProgress.docs, ...legacyProgress.docs]
      .filter((doc) => doc.data().uid === uid && typeof doc.data().lessonId === "string" &&
        Number.isSafeInteger(doc.data().startedAtMs))
      .sort((a, b) => Number(b.data().startedAtMs) - Number(a.data().startedAtMs));
    const latest = candidates[0];
    if (!latest) return res.status(200).json({ lesson: null });
    const progress = latest.data();
    const lessonId = String(progress.lessonId);
    const dynamicLesson = await getDynamicLesson(lessonId);
    if (dynamicLesson) {
      return res.status(200).json({ lesson: {
        ...dynamicLesson, progress: "in_progress", startedAtMs: Number(progress.startedAtMs),
        completedAtMs: null, currentSlideIndex: clampSlideIndex(progress.currentSlideIndex, dynamicLesson.sections.length),
      } });
    }
    const legacyLesson = getLearningLesson(lessonId);
    if (!legacyLesson) return res.status(200).json({ lesson: null });
    const previousLessonId = getPreviousLessonId(lessonId);
    if (previousLessonId) {
      const prerequisite = await adminDb.collection("upshift_learning_progress").doc(uid + "_" + previousLessonId).get();
      if (!prerequisite.exists || prerequisite.data()?.uid !== uid || prerequisite.data()?.status !== "completed") {
        return res.status(200).json({ lesson: null });
      }
    }
    return res.status(200).json({ lesson: {
      ...legacyLesson, progress: "in_progress", startedAtMs: Number(progress.startedAtMs),
      completedAtMs: null, currentSlideIndex: clampSlideIndex(progress.currentSlideIndex, legacyLesson.sections.length),
    } });
  } catch (error) { return next(error); }
});

learningRouter.get("/catalog", async (req, res, next) => {
  try {
    const courseIds = parseCatalogIds(req.query.courseIds, 50);
    const lessonIds = parseCatalogIds(req.query.lessonIds, 100);
    if (!courseIds || !lessonIds) {
      return res.status(400).json({ error: { code: "INVALID_LEARNING_CATALOG_FILTER", message: "Provide at most 50 course IDs and 100 lesson IDs using valid content IDs." } });
    }

    const uid = req.firebaseUser?.uid;
    const lessons = uid ? await store.getPath(uid) : anonymousLegacyProgress();
    const allLegacyCourses = projectLearningCatalog(lessons);
    // A filtered catalogue is a pathway projection, not a request for every
    // published legacy course. Keep only explicitly requested legacy courses,
    // or (when only lesson IDs are supplied) courses fully represented by the
    // linked lesson set. The unfiltered library still returns the full catalog.
    const requestedLegacyCourseIds = new Set(courseIds);
    const linkedLegacyLessonIds = new Set(lessonIds);
    const legacyCourses = allLegacyCourses.filter((course) => {
      if (requestedLegacyCourseIds.size) return requestedLegacyCourseIds.has(course.id);
      if (!linkedLegacyLessonIds.size) return true;
      const courseLessonIds = course.modules.flatMap((module) => module.lessonIds);
      return courseLessonIds.length > 0 && courseLessonIds.every((id) => linkedLegacyLessonIds.has(id));
    });
    // The quiz creator requests the unfiltered catalogue. Fetch every published
    // dynamic course in that case; getDocumentsByIds([]) intentionally returns
    // no documents and previously hid every Learn Studio course from quizzes.
    const courseDocs = courseIds.length
      ? await getDocumentsByIds("learn_courses", courseIds)
      : (await adminDb.collection("learn_courses").where("status", "==", "PUBLISHED").get()).docs;
    const dynamicCourseIds = new Set(courseDocs.filter((doc) => doc.exists).map((doc) => doc.id));
    const publishedCourseDocs = courseDocs.filter((doc) => doc.exists && doc.data()?.status === "PUBLISHED");
    const courseModulesById = new Map<string, Array<Record<string, unknown> & { lessonIds: string[] }>>();
    const linkedLessonIds = new Set<string>();

    for (const doc of publishedCourseDocs) {
      const course = doc.data()!;
      const modules = (Array.isArray(course.modules) ? course.modules : []).map((module: Record<string, unknown>) => ({
        ...module,
        lessonIds: Array.isArray(module.lessonIds) ? module.lessonIds.filter((id): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(id)) : [],
      }));
      courseModulesById.set(doc.id, modules);
      for (const module of modules) for (const id of module.lessonIds) linkedLessonIds.add(id);
    }

    const standaloneRequestedIds = lessonIds.filter((id) => !linkedLessonIds.has(id));
    const requestedDynamicLessonIds = [...new Set([...linkedLessonIds, ...standaloneRequestedIds])];
    const dynamicLessonDocs = await getDocumentsByIds("learn_lessons", requestedDynamicLessonIds);
    const dynamicLessonIds = new Set(dynamicLessonDocs.filter((doc) => doc.exists).map((doc) => doc.id));
    const publishedLessonDocs = dynamicLessonDocs.filter((doc) => doc.exists && doc.data()?.status === "PUBLISHED");
    const archivedLessonIds = dynamicLessonDocs.filter((doc) => doc.exists && doc.data()?.status === "ARCHIVED").map((doc) => doc.id);
    const slideCounts = new Map<string, number>(publishedLessonDocs.map((doc): [string, number] => [doc.id, Array.isArray(doc.data()?.slides) ? doc.data()!.slides.length : 0]));
    const progressIds = [...new Set([...linkedLessonIds].filter((id) => dynamicLessonIds.has(id)).concat(publishedLessonDocs.filter((doc) => standaloneRequestedIds.includes(doc.id)).map((doc) => doc.id)))];
    const progressByLessonId = await getDynamicProgressMap(uid, progressIds, slideCounts);

    const dynamicCourses = publishedCourseDocs.map((doc) => {
      const course = doc.data()!;
      const publishedIds = new Set(publishedLessonDocs.map((lesson) => lesson.id));
      // Only published lesson links belong in the learner-facing pathway.
      const modules = (courseModulesById.get(doc.id) ?? []).map((module) => {
        const lessonIds = [...new Set(module.lessonIds.filter((id) => publishedIds.has(id)))];
        return {
          ...module,
          lessonIds,
          // Keep course lessons nested under their modules, but include their
          // projections so quiz-link consumers can render the module contents.
          lessons: lessonIds
            .map((id) => {
              const lessonDoc = publishedLessonDocs.find((item) => item.id === id);
              return lessonDoc ? projectDynamicLessonSnapshot(lessonDoc, progressByLessonId.get(id) ?? defaultDynamicProgress()) : null;
            })
            .filter((lesson): lesson is NonNullable<typeof lesson> => Boolean(lesson)),
        };
      });
      // Count each currently published lesson once, even if referenced by
      // multiple modules.
      const moduleIds = [...new Set(modules.flatMap((module) => module.lessonIds))];
      const completed = moduleIds.filter((id) => progressByLessonId.get(id)?.progress === "completed").length;
      const inProgress = moduleIds.filter((id) => publishedIds.has(id) && progressByLessonId.get(id)?.progress === "in_progress").length;
      const nextLessonId = moduleIds.find((id) => publishedIds.has(id) && progressByLessonId.get(id)?.progress !== "completed") ?? null;
      return {
        ...course,
        prerequisiteCourseIds: [],
        relatedCourseIds: [],
        moduleCount: modules.length,
        lessonCount: moduleIds.length,
        progress: {
          totalLessons: moduleIds.length,
          completedLessons: completed,
          inProgressLessons: inProgress,
          percentComplete: moduleIds.length ? Math.round(completed / moduleIds.length * 100) : 0,
          nextLessonId,
        },
        modules,
      };
    });

    const standaloneLessons = publishedLessonDocs
      .filter((doc) => standaloneRequestedIds.includes(doc.id))
      .map((doc) => projectDynamicLessonSnapshot(doc, progressByLessonId.get(doc.id) ?? defaultDynamicProgress()))
      .filter((lesson): lesson is NonNullable<typeof lesson> => Boolean(lesson));
    const courses = [...legacyCourses.filter((course) => !dynamicCourseIds.has(course.id)), ...dynamicCourses];
    const catalogLessons = [
      ...lessons.filter((lesson) => !dynamicLessonIds.has(lesson.id)),
      ...standaloneLessons,
    ];
    return res.status(200).json({
      schemaVersion: CURRICULUM_SCHEMA_VERSION,
      courses,
      lessons: catalogLessons,
      archivedLessonIds,
      standaloneLessons,
      summary: (() => {
        // A lesson may be linked from more than one course/module. Count the
        // learner's published pathway by unique lesson identity, not by each
        // course reference, otherwise shared lessons inflate the totals.
        const courseLessonIds = new Set(courses.flatMap((course) =>
          course.modules.flatMap((module) => module.lessonIds),
        ));
        const standaloneById = new Map(standaloneLessons.map((lesson) => [lesson.id, lesson]));
        const allLessonIds = new Set([...courseLessonIds, ...standaloneById.keys()]);
        const legacyById = new Map(lessons.map((lesson) => [lesson.id, lesson]));
        const completedLessons = [...allLessonIds].filter((lessonId) => {
          const dynamicProgress = progressByLessonId.get(lessonId);
          if (dynamicProgress) return dynamicProgress.progress === "completed";
          return (standaloneById.get(lessonId) ?? legacyById.get(lessonId))?.progress === "completed";
        }).length;
        return {
          publishedCourses: courses.length,
          totalLessons: allLessonIds.size,
          completedLessons,
        };
      })(),
    });
  } catch (error) {
    return next(error);
  }
});

learningRouter.get("/courses/:courseId", async (req, res, next) => {
  try {
    const dynamicCourseSnap = await adminDb.collection("learn_courses").doc(req.params.courseId).get();
    if (dynamicCourseSnap.exists && dynamicCourseSnap.data()?.status !== "PUBLISHED") {
      return res.status(404).json({ error: { code: "COURSE_NOT_FOUND", message: "The requested published course does not exist." } });
    }
    if (dynamicCourseSnap.exists && dynamicCourseSnap.data()?.status === "PUBLISHED") {
      const uid = req.firebaseUser?.uid;
      const course = dynamicCourseSnap.data()!;
      const modules = (Array.isArray(course.modules) ? course.modules : []).map((module: Record<string, unknown>) => ({
        ...module,
        lessonIds: Array.isArray(module.lessonIds) ? [...new Set(module.lessonIds.filter((id): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(id)))] : [],
      }));
      const courseLessonIds = [...new Set(modules.flatMap((module) => module.lessonIds))];
      const lessonDocs = await getDocumentsByIds("learn_lessons", courseLessonIds);
      const lessonDocsById = new Map(lessonDocs.map((doc) => [doc.id, doc]));
      const publishedLessonDocs = lessonDocs.filter((doc) => doc.exists && doc.data()?.status === "PUBLISHED");
      const slideCounts = new Map<string, number>(publishedLessonDocs.map((doc): [string, number] => [doc.id, Array.isArray(doc.data()?.slides) ? doc.data()!.slides.length : 0]));
      const progressByLessonId = await getDynamicProgressMap(uid, publishedLessonDocs.map((doc) => doc.id), slideCounts);
      const projectedModules = modules.map((module) => ({
        ...module,
        lessons: [...new Set(module.lessonIds)]
          .map((id) => {
            const doc = lessonDocsById.get(id);
            return doc ? projectDynamicLessonSnapshot(doc, progressByLessonId.get(id) ?? defaultDynamicProgress()) : null;
          })
          .filter((lesson): lesson is NonNullable<typeof lesson> => Boolean(lesson)),
      }));
      const courseLessons = [...new Map(projectedModules.flatMap((module) => module.lessons).map((lesson) => [lesson.id, lesson])).values()];
      const completedLessons = courseLessons.filter((lesson) => lesson.progress === "completed").length;
      const inProgressLessons = courseLessons.filter((lesson) => lesson.progress === "in_progress").length;
      const progress = {
        totalLessons: courseLessons.length,
        completedLessons,
        inProgressLessons,
        percentComplete: courseLessons.length ? Math.round(completedLessons / courseLessons.length * 100) : 0,
        nextLessonId: courseLessons.find((lesson) => lesson.progress !== "completed")?.id ?? null,
      };
      return res.status(200).json({
        schemaVersion: CURRICULUM_SCHEMA_VERSION,
        course: {
          ...course,
          prerequisiteCourseIds: [],
          relatedCourseIds: [],
          moduleCount: projectedModules.length,
          lessonCount: courseLessons.length,
          progress,
        },
        modules: projectedModules,
      });
    }
    const course = getPublishedCourse(req.params.courseId);
    if (!course) return res.status(404).json({ error: { code: "COURSE_NOT_FOUND", message: "The requested published course does not exist." } });
    const uid = req.firebaseUser?.uid;
    const lessons = uid ? await store.getPath(uid) : anonymousLegacyProgress();
    return res.status(200).json({
      schemaVersion: CURRICULUM_SCHEMA_VERSION,
      course: projectLearningCourse(course, lessons),
      modules: course.modules.map((module) => ({
        ...module,
        lessons: module.lessonIds
          .map((lessonId) => lessons.find((lesson) => lesson.id === lessonId))
          .filter((lesson): lesson is LearningLessonWithProgress => Boolean(lesson))
          .map((lesson) => uid ? projectLessonAccess(lesson, lessons) : { ...lesson, locked: false })
      }))
    });
  } catch (error) {
    return next(error);
  }
});

learningRouter.get("/path", requireAuth, async (req, res, next) => {
  try {
    const lessons = await store.getPath(req.firebaseUser!.uid);
    return res.status(200).json({
      pathVersion: LEARNING_PATH_VERSION,
      lessons: lessons.map((lesson) => projectLessonAccess(lesson, lessons)),
      summary: {
        total: lessons.length,
        completed: lessons.filter((lesson) => lesson.progress === "completed").length,
        inProgress: lessons.filter((lesson) => lesson.progress === "in_progress").length,
      },
    });
  } catch (error) {
    return next(error);
  }
});

learningRouter.get("/lessons/:lessonId", async (req, res, next) => {
  try {
    const uid = req.firebaseUser?.uid;
    const lessonId = String(req.params.lessonId ?? "");
    if (!lessonId) return res.status(404).json({ error: { code: "LESSON_NOT_FOUND", message: "The requested lesson does not exist." } });
    const dynamicDoc = await adminDb.collection("learn_lessons").doc(lessonId).get();
    const publishedDynamic = parsePublishedDynamicLesson(dynamicDoc);
    if (publishedDynamic) {
      const progress = await dynamicProgress(uid, lessonId, publishedDynamic.sections.length);
      return res.status(200).json({ lesson: { ...publishedDynamic, ...progress, locked: false } });
    }
    if (dynamicDoc.exists) return res.status(404).json({ error: { code: "LESSON_NOT_FOUND", message: "The requested published lesson does not exist." } });
    const lesson = (uid ? await store.getPath(uid) : anonymousLegacyProgress()).find((item) => item.id === lessonId);
    if (!lesson) return res.status(404).json({ error: { code: "LESSON_NOT_FOUND", message: "The requested published lesson does not exist." } });
    return res.status(200).json({ lesson });
  } catch (error) { return next(error); }
});

learningRouter.post("/lessons/:lessonId/start", requireAuth, async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const lessonId = String(req.params.lessonId ?? "");
    if (!lessonId) return res.status(404).json({ error: { code: "LESSON_NOT_FOUND", message: "The requested lesson does not exist." } });
    if (req.body !== undefined && (req.body === null || typeof req.body !== "object" || Array.isArray(req.body) || Object.keys(req.body).length > 0)) {
      return res.status(400).json({ error: { code: "INVALID_LESSON_START", message: "Lesson start does not accept request fields." } });
    }
    const dynamicDoc = await adminDb.collection("learn_lessons").doc(lessonId).get();
    const publishedDynamic = parsePublishedDynamicLesson(dynamicDoc);
    if (dynamicDoc.exists && !publishedDynamic) return res.status(404).json({ error: { code: "LESSON_NOT_FOUND", message: "The requested published lesson does not exist." } });
    const lesson = publishedDynamic ? await startDynamicLesson(uid, lessonId, publishedDynamic) : await store.startLesson(uid, lessonId);
    return res.status(200).json({ lesson });
  } catch (error) {
    return next(error);
  }
});

learningRouter.post("/lessons/:lessonId/slide", requireAuth, async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const lessonId = String(req.params.lessonId ?? "");
    if (!lessonId) return res.status(404).json({ error: { code: "LESSON_NOT_FOUND", message: "The requested lesson does not exist." } });
    if (req.body === null || typeof req.body !== "object" || Array.isArray(req.body) ||
        Object.keys(req.body).length !== 1 || !Number.isSafeInteger(req.body.currentSlideIndex)) {
      return res.status(400).json({ error: { code: "INVALID_LEARNING_SLIDE", message: "Provide one valid currentSlideIndex." } });
    }
    const dynamicDoc = await adminDb.collection("learn_lessons").doc(lessonId).get();
    const publishedDynamic = parsePublishedDynamicLesson(dynamicDoc);
    if (dynamicDoc.exists && !publishedDynamic) return res.status(404).json({ error: { code: "LESSON_NOT_FOUND", message: "The requested published lesson does not exist." } });
    const lesson = publishedDynamic
      ? await updateDynamicSlide(uid, lessonId, req.body.currentSlideIndex as number, publishedDynamic)
      : await store.updateSlide(uid, lessonId, req.body.currentSlideIndex as number);
    return res.status(200).json({ lesson });
  } catch (error) {
    return next(error);
  }
});

learningRouter.post("/lessons/:lessonId/feedback", requireAuth, async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const lessonId = String(req.params.lessonId ?? "");
    if (!lessonId) return res.status(404).json({ error: { code: "LESSON_NOT_FOUND", message: "The requested lesson does not exist." } });
    const dynamicDoc = await adminDb.collection("learn_lessons").doc(lessonId).get();
    const dynamicLesson = parsePublishedDynamicLesson(dynamicDoc);
    if ((dynamicDoc.exists && !dynamicLesson) || (!getLearningLesson(lessonId) && !dynamicLesson)) return res.status(404).json({ error: { code: "LESSON_NOT_FOUND", message: "The requested lesson does not exist." } });
    const body = req.body;
    if (body === null || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some((key) => !["rating", "comment"].includes(key)) || (body.rating !== "helpful" && body.rating !== "not_helpful") || (body.comment !== undefined && (typeof body.comment !== "string" || body.comment.trim().length > 500))) return res.status(400).json({ error: { code: "INVALID_LEARNING_FEEDBACK", message: "Choose helpful or not helpful and optionally add a comment of up to 500 characters." } });
    const progressCollection = dynamicLesson ? "learn_content_progress" : "upshift_learning_progress";
    const progressRef = adminDb.collection(progressCollection).doc(uid + "_" + lessonId);
    const progress = await progressRef.get();
    if (!progress.exists || progress.data()?.uid !== uid || progress.data()?.status !== "completed") return res.status(409).json({ error: { code: "LESSON_NOT_COMPLETED", message: "Complete the lesson before submitting feedback." } });
    const now = Date.now();
    const feedbackRef = adminDb.collection("upshift_learning_feedback").doc(uid + "_" + lessonId);
    const comment = typeof body.comment === "string" ? body.comment.trim() : "";
    await feedbackRef.set({ id: feedbackRef.id, uid, lessonId, rating: body.rating, comment, createdAtMs: now, updatedAtMs: now }, { merge: true });
    return res.status(200).json({ message: "Thank you for your feedback.", feedback: { rating: body.rating, comment, updatedAtMs: now } });
  } catch (error) { return next(error); }
});
learningRouter.post("/lessons/:lessonId/complete", requireAuth, async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const lessonId = String(req.params.lessonId ?? "");
    if (!lessonId) return res.status(404).json({ error: { code: "LESSON_NOT_FOUND", message: "The requested lesson does not exist." } });
    if (req.body !== undefined && (typeof req.body !== "object" || Array.isArray(req.body) || Object.keys(req.body).length > 0)) {
      return res.status(400).json({ error: { code: "INVALID_LESSON_COMPLETION", message: "Lesson completion does not accept request fields." } });
    }
    const dynamicDoc = await adminDb.collection("learn_lessons").doc(lessonId).get();
    const publishedDynamic = parsePublishedDynamicLesson(dynamicDoc);
    if (dynamicDoc.exists && !publishedDynamic) return res.status(404).json({ error: { code: "LESSON_NOT_FOUND", message: "The requested published lesson does not exist." } });
    const lesson = publishedDynamic ? await completeDynamicLesson(uid, lessonId, publishedDynamic) : await store.completeLesson(uid, lessonId);
    return res.status(200).json({ lesson });
  } catch (error) {
    return next(error);
  }
});
