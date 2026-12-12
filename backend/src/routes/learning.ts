import { Router } from "express";
import { requireAuth } from "../middleware/require-auth.js";
import { adminDb } from "../firebase.js";
import { LEARNING_PATH_VERSION, getLearningLesson, type LearningLessonWithProgress } from "../domain/learning.js";
import { CURRICULUM_SCHEMA_VERSION, getPreviousLessonId, getPublishedCourse, projectLearningCatalog, projectLearningCourse } from "../domain/curriculum.js";
import { LearningStore } from "../repositories/learning-store.js";

export const learningRouter = Router();
learningRouter.use(requireAuth);

const store = new LearningStore(adminDb);

function projectLessonAccess(lesson: LearningLessonWithProgress, progress: readonly LearningLessonWithProgress[]) {
  const previousLessonId = getPreviousLessonId(lesson.id);
  const locked = Boolean(previousLessonId && progress.find((item) => item.id === previousLessonId)?.progress !== "completed");
  if (!locked) return { ...lesson, locked: false };
  return {
    ...lesson,
    locked: true,
    objective: "",
    sections: [],
    exercise: { prompt: "", deliverable: "" },
  };
}

learningRouter.get("/catalog", async (req, res, next) => {
  try {
    const lessons = await store.getPath(req.firebaseUser!.uid);
    const courses = projectLearningCatalog(lessons);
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

learningRouter.get("/courses/:courseId", async (req, res, next) => {
  try {
    const course = getPublishedCourse(req.params.courseId);
    if (!course) {
      return res.status(404).json({ error: { code: "COURSE_NOT_FOUND", message: "The requested published course does not exist." } });
    }
    const lessons = await store.getPath(req.firebaseUser!.uid);
    return res.status(200).json({
      schemaVersion: CURRICULUM_SCHEMA_VERSION,
      course: projectLearningCourse(course, lessons),
      modules: course.modules.map((module) => ({
        ...module,
        lessons: module.lessonIds
          .map((lessonId) => lessons.find((lesson) => lesson.id === lessonId))
          .filter((lesson): lesson is LearningLessonWithProgress => Boolean(lesson))
          .map((lesson) => projectLessonAccess(lesson, lessons))
      }))
    });
  } catch (error) {
    return next(error);
  }
});

learningRouter.get("/path", async (req, res, next) => {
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

learningRouter.post("/lessons/:lessonId/feedback", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const lessonId = req.params.lessonId;
    if (!getLearningLesson(lessonId)) return res.status(404).json({ error: { code: "LESSON_NOT_FOUND", message: "The requested lesson does not exist." } });
    const body = req.body;
    if (body === null || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some((key) => !["rating", "comment"].includes(key)) || (body.rating !== "helpful" && body.rating !== "not_helpful") || (body.comment !== undefined && (typeof body.comment !== "string" || body.comment.trim().length > 500))) return res.status(400).json({ error: { code: "INVALID_LEARNING_FEEDBACK", message: "Choose helpful or not helpful and optionally add a comment of up to 500 characters." } });
    const progressRef = adminDb.collection("upshift_learning_progress").doc(uid + "_" + lessonId);
    const progress = await progressRef.get();
    if (!progress.exists || progress.data()?.uid !== uid || progress.data()?.status !== "completed") return res.status(409).json({ error: { code: "LESSON_NOT_COMPLETED", message: "Complete the lesson before submitting feedback." } });
    const now = Date.now();
    const feedbackRef = adminDb.collection("upshift_learning_feedback").doc(uid + "_" + lessonId);
    const comment = typeof body.comment === "string" ? body.comment.trim() : "";
    await feedbackRef.set({ id: feedbackRef.id, uid, lessonId, rating: body.rating, comment, createdAtMs: now, updatedAtMs: now }, { merge: true });
    return res.status(200).json({ message: "Thank you for your feedback.", feedback: { rating: body.rating, comment, updatedAtMs: now } });
  } catch (error) { return next(error); }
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
