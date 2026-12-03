import { Router } from "express";
import { requireAuth } from "../middleware/require-auth.js";
import { adminDb } from "../firebase.js";
import { LEARNING_PATH_VERSION } from "../domain/learning.js";
import { LearningStore } from "../repositories/learning-store.js";

export const learningRouter = Router();
learningRouter.use(requireAuth);

const store = new LearningStore(adminDb);

learningRouter.get("/path", async (req, res, next) => {
  try {
    const lessons = await store.getPath(req.firebaseUser!.uid);
    return res.status(200).json({
      pathVersion: LEARNING_PATH_VERSION,
      lessons,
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
