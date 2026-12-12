import { Router } from "express";
import { requireAuth } from "../middleware/require-auth.js";
import { adminDb } from "../firebase.js";
import { LEARNING_PATH_VERSION, type LearningLessonWithProgress } from "../domain/learning.js";
import { CURRICULUM_SCHEMA_VERSION, projectLearningCourse, type LearningCourse } from "../domain/curriculum.js";
import { LearningStore } from "../repositories/learning-store.js";
import { AdvancementStore } from "../repositories/advancement-store.js";
import { buildLearningRecommendations } from "../domain/learning-recommendations.js";

export const learningRouter = Router();
learningRouter.use(requireAuth);

const store = new LearningStore(adminDb);
const advancementStore = new AdvancementStore(adminDb);

function projectLessonAccess(
  lesson: LearningLessonWithProgress,
  course: LearningCourse,
  courses: readonly LearningCourse[],
  progress: readonly LearningLessonWithProgress[],
) {
  const orderedLessonIds = course.modules.flatMap((module) => module.lessonIds);
  const index = orderedLessonIds.indexOf(lesson.id);
  const previousLessonId = index > 0 ? orderedLessonIds[index - 1] ?? null : null;
  const prerequisiteLessonIds = course.prerequisiteCourseIds.flatMap((courseId) => {
    const prerequisite = courses.find((item) => item.id === courseId);
    return prerequisite?.modules.flatMap((module) => module.lessonIds) ?? [];
  });
  const missingPrevious = Boolean(previousLessonId && progress.find((item) => item.id === previousLessonId)?.progress !== "completed");
  const missingCoursePrerequisite = prerequisiteLessonIds.some((requiredId) =>
    progress.find((item) => item.id === requiredId)?.progress !== "completed"
  );
  const locked = missingPrevious || missingCoursePrerequisite;
  if (!locked) return { ...lesson, locked: false };
  return {
    ...lesson,
    locked: true,
    objective: "",
    sections: [],
    exercise: { prompt: "", deliverable: "" },
    sources: [],
  };
}

function projectCatalogCourse(course: LearningCourse, lessons: readonly LearningLessonWithProgress[]) {
  return {
    ...projectLearningCourse(course, lessons),
    moduleCount: course.modules.length,
    lessonCount: course.modules.reduce((total, module) => total + module.lessonIds.length, 0),
  };
}

learningRouter.get("/catalog", async (req, res, next) => {
  try {
    const [lessons, publishedCourses] = await Promise.all([
      store.getPath(req.firebaseUser!.uid),
      store.getPublishedCourses(),
    ]);
    const courses = publishedCourses.map((course) => projectCatalogCourse(course, lessons));
    return res.status(200).json({
      schemaVersion: CURRICULUM_SCHEMA_VERSION,
      courses,
      summary: {
        publishedCourses: courses.length,
        totalLessons: courses.reduce((total, course) => total + course.progress.totalLessons, 0),
        completedLessons: courses.reduce((total, course) => total + course.progress.completedLessons, 0)
      }
    });
  } catch (error) {
    return next(error);
  }
});

learningRouter.get("/recommendations", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const [lessons, publishedCourses] = await Promise.all([
      store.getPath(uid),
      store.getPublishedCourses(),
    ]);
    const courses = publishedCourses.map((course) => projectLearningCourse(course, lessons));
    const [profile, feedback] = await Promise.all([
      advancementStore.getProfile(uid),
      Promise.all(lessons.filter((lesson) => lesson.progress === "completed")
        .map((lesson) => store.getFeedback(uid, lesson.id))),
    ]);
    const recommendations = buildLearningRecommendations(
      courses,
      profile?.interests ?? [],
      profile?.ambitions ?? [],
      feedback.filter((item): item is NonNullable<typeof item> => item !== null),
    );
    return res.status(200).json({ recommendations });
  } catch (error) {
    return next(error);
  }
});

learningRouter.get("/courses/:courseId", async (req, res, next) => {
  try {
    const [course, lessons, publishedCourses] = await Promise.all([
      store.getPublishedCourse(req.params.courseId),
      store.getPath(req.firebaseUser!.uid),
      store.getPublishedCourses(),
    ]);
    if (!course) {
      return res.status(404).json({ error: { code: "COURSE_NOT_FOUND", message: "The requested published course does not exist." } });
    }
    return res.status(200).json({
      schemaVersion: CURRICULUM_SCHEMA_VERSION,
      course: projectLearningCourse(course, lessons),
      modules: course.modules.map((module) => ({
        ...module,
        lessons: module.lessonIds
          .map((lessonId) => lessons.find((lesson) => lesson.id === lessonId))
          .filter((lesson): lesson is LearningLessonWithProgress => Boolean(lesson))
          .map((lesson) => projectLessonAccess(lesson, course, publishedCourses, lessons))
      }))
    });
  } catch (error) {
    return next(error);
  }
});

learningRouter.get("/path", async (req, res, next) => {
  try {
    const [lessons, publishedCourses] = await Promise.all([
      store.getPath(req.firebaseUser!.uid),
      store.getPublishedCourses(),
    ]);
    return res.status(200).json({
      pathVersion: LEARNING_PATH_VERSION,
      lessons: lessons.map((lesson) => {
        const course = publishedCourses.find((item) => item.modules.some((module) => module.lessonIds.includes(lesson.id)));
        return course ? projectLessonAccess(lesson, course, publishedCourses, lessons) : { ...lesson, locked: false };
      }),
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

learningRouter.get("/lessons/:lessonId/feedback", async (req, res, next) => {
  try {
    const feedback = await store.getFeedback(req.firebaseUser!.uid, req.params.lessonId);
    return res.status(200).json({ feedback });
  } catch (error) {
    return next(error);
  }
});

learningRouter.post("/lessons/:lessonId/feedback", async (req, res, next) => {
  try {
    const feedback = await store.submitFeedback(req.firebaseUser!.uid, req.params.lessonId, req.body);
    return res.status(200).json({ feedback });
  } catch (error) {
    return next(error);
  }
});

learningRouter.post("/lessons/:lessonId/start", async (req, res, next) => {
  try {
    if (req.body !== undefined && (req.body === null || typeof req.body !== "object" || Array.isArray(req.body) || Object.keys(req.body).length > 0)) {
      return res.status(400).json({ error: { code: "INVALID_LESSON_START", message: "Lesson start does not accept request fields." } });
    }
    const lesson = await store.startLesson(req.firebaseUser!.uid, req.params.lessonId);
    return res.status(200).json({ lesson });
  } catch (error) {
    return next(error);
  }
});

learningRouter.post("/lessons/:lessonId/slide", async (req, res, next) => {
  try {
    if (req.body === null || typeof req.body !== "object" || Array.isArray(req.body) ||
        Object.keys(req.body).length !== 1 || !Number.isSafeInteger(req.body.currentSlideIndex)) {
      return res.status(400).json({ error: { code: "INVALID_LEARNING_SLIDE", message: "Provide one valid currentSlideIndex." } });
    }
    const lesson = await store.updateSlide(req.firebaseUser!.uid, req.params.lessonId, req.body.currentSlideIndex as number);
    return res.status(200).json({ lesson });
  } catch (error) {
    return next(error);
  }
});

learningRouter.post("/lessons/:lessonId/complete", async (req, res, next) => {
  try {
    if (req.body !== undefined && (typeof req.body !== "object" || Array.isArray(req.body) || Object.keys(req.body).length > 0)) {
      return res.status(400).json({ error: { code: "INVALID_LESSON_COMPLETION", message: "Lesson completion does not accept request fields." } });
    }
    const lesson = await store.completeLesson(req.firebaseUser!.uid, req.params.lessonId);
    return res.status(200).json({ lesson });
  } catch (error) {
    return next(error);
  }
});
