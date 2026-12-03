import { Router } from "express";
import { requireAuth } from "../middleware/require-auth.js";
import {
  validateAdvancementActionInput,
  validateAdvancementGoalInput,
  validateAdvancementGoalPatch,
  validateAdvancementPlanInput,
  validateAdvancementProfileInput,
  validateEvidenceReferences,
} from "../domain/advancement.js";
import { adminDb } from "../firebase.js";
import { AdvancementStore } from "../repositories/advancement-store.js";

export const advancementRouter = Router();
advancementRouter.use(requireAuth);

const store = new AdvancementStore(adminDb);
type Actor = NonNullable<Express.Request["firebaseUser"]>;

const fail = (res: import("express").Response, status: number, code: string, message: string) =>
  res.status(status).json({ error: { code, message } });

const actorUid = (user: Actor) => user.uid;

advancementRouter.get("/profile", async (req, res, next) => {
  try {
    const profile = await store.getProfile(actorUid(req.firebaseUser!));
    return res.status(200).json({ profile });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.put("/profile", async (req, res, next) => {
  try {
    const validation = validateAdvancementProfileInput(req.body);
    if (!validation.ok) return fail(res, 400, "INVALID_ADVANCEMENT_PROFILE", validation.message);
    const profile = await store.putProfile(actorUid(req.firebaseUser!), validation.value);
    return res.status(200).json({ profile });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.get("/goals", async (req, res, next) => {
  try {
    const goals = await store.listGoals(actorUid(req.firebaseUser!));
    return res.status(200).json({ goals });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.post("/goals", async (req, res, next) => {
  try {
    const validation = validateAdvancementGoalInput(req.body);
    if (!validation.ok) return fail(res, 400, "INVALID_ADVANCEMENT_GOAL", validation.message);
    const goal = await store.createGoal(actorUid(req.firebaseUser!), validation.value);
    return res.status(201).json({ goal });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.get("/goals/:goalId/plans", async (req, res, next) => {
  try {
    const plans = await store.listPlansForGoal(actorUid(req.firebaseUser!), req.params.goalId);
    return res.status(200).json({ plans });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.post("/goals/:goalId/plans", async (req, res, next) => {
  try {
    const validation = validateAdvancementPlanInput(req.body);
    if (!validation.ok) return fail(res, 400, "INVALID_ADVANCEMENT_PLAN", validation.message);
    const plan = await store.createPlan(actorUid(req.firebaseUser!), req.params.goalId, validation.value);
    return res.status(201).json({ plan });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.post("/goals/:goalId/activate", async (req, res, next) => {
  try {
    const goal = await store.activateGoal(actorUid(req.firebaseUser!), req.params.goalId);
    return res.status(200).json({ goal });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.post("/goals/:goalId/pause", async (req, res, next) => {
  try {
    const goal = await store.transitionGoal(actorUid(req.firebaseUser!), req.params.goalId, "paused");
    return res.status(200).json({ goal });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.post("/goals/:goalId/complete", async (req, res, next) => {
  try {
    const goal = await store.transitionGoal(actorUid(req.firebaseUser!), req.params.goalId, "achieved");
    return res.status(200).json({ goal });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.post("/goals/:goalId/abandon", async (req, res, next) => {
  try {
    const goal = await store.transitionGoal(actorUid(req.firebaseUser!), req.params.goalId, "abandoned");
    return res.status(200).json({ goal });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.get("/goals/:goalId/milestones", async (req, res, next) => {
  try {
    const milestones = await store.listMilestones(actorUid(req.firebaseUser!), req.params.goalId);
    return res.status(200).json({ milestones });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.post("/milestones/:milestoneId/start", async (req, res, next) => {
  try {
    const milestone = await store.transitionMilestone(actorUid(req.firebaseUser!), req.params.milestoneId, "in_progress");
    return res.status(200).json({ milestone });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.post("/milestones/:milestoneId/complete", async (req, res, next) => {
  try {
    const validation = validateEvidenceReferences(req.body?.evidenceRefs);
    if (!validation.ok) return fail(res, 400, "INVALID_MILESTONE_EVIDENCE", validation.message);
    if (validation.value.length === 0) {
      return fail(res, 400, "MILESTONE_EVIDENCE_REQUIRED", "Provide at least one evidence reference before completing a milestone.");
    }
    const milestone = await store.transitionMilestone(
      actorUid(req.firebaseUser!),
      req.params.milestoneId,
      "achieved",
      validation.value,
    );
    return res.status(200).json({ milestone });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.get("/goals/:goalId", async (req, res, next) => {
  try {
    const goal = await store.getGoal(actorUid(req.firebaseUser!), req.params.goalId);
    return res.status(200).json({ goal });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.patch("/goals/:goalId", async (req, res, next) => {
  try {
    const validation = validateAdvancementGoalPatch(req.body);
    if (!validation.ok) return fail(res, 400, "INVALID_ADVANCEMENT_GOAL_PATCH", validation.message);
    const goal = await store.patchGoal(actorUid(req.firebaseUser!), req.params.goalId, validation.value);
    return res.status(200).json({ goal });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.get("/plans/:planId", async (req, res, next) => {
  try {
    const plan = await store.getPlan(actorUid(req.firebaseUser!), req.params.planId);
    return res.status(200).json({ plan });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.post("/plans/:planId/approve", async (req, res, next) => {
  try {
    if (req.body !== undefined && (typeof req.body !== "object" || Array.isArray(req.body) ||
        Object.keys(req.body).some((key) => key !== "confirm") ||
        (Object.prototype.hasOwnProperty.call(req.body, "confirm") && req.body.confirm !== true))) {
      return fail(res, 400, "INVALID_PLAN_APPROVAL", "Plan approval accepts only an optional explicit confirm=true field.");
    }
    const plan = await store.approvePlan(actorUid(req.firebaseUser!), req.params.planId);
    return res.status(200).json({ plan });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.get("/actions", async (req, res, next) => {
  try {
    const actions = await store.listActions(actorUid(req.firebaseUser!));
    return res.status(200).json({ actions });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.post("/actions", async (req, res, next) => {
  try {
    const validation = validateAdvancementActionInput(req.body);
    if (!validation.ok) return fail(res, 400, "INVALID_ADVANCEMENT_ACTION", validation.message);
    const action = await store.createAction(actorUid(req.firebaseUser!), validation.value);
    return res.status(201).json({ action });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.post("/actions/:actionId/accept", async (req, res, next) => {
  try {
    const action = await store.transitionAction(actorUid(req.firebaseUser!), req.params.actionId, "accepted");
    return res.status(200).json({ action });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.post("/actions/:actionId/start", async (req, res, next) => {
  try {
    const action = await store.transitionAction(actorUid(req.firebaseUser!), req.params.actionId, "in_progress");
    return res.status(200).json({ action });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.post("/actions/:actionId/complete", async (req, res, next) => {
  try {
    const validation = validateEvidenceReferences(req.body?.evidenceRefs);
    if (!validation.ok) return fail(res, 400, "INVALID_COMPLETION_EVIDENCE", validation.message);
    if (validation.value.length === 0) {
      return fail(res, 400, "ACTION_EVIDENCE_REQUIRED", "Provide at least one evidence reference before completing an action.");
    }
    const action = await store.transitionAction(actorUid(req.firebaseUser!), req.params.actionId, "completed", validation.value);
    return res.status(200).json({ action });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.post("/actions/:actionId/complete-learning/:lessonId", async (req, res, next) => {
  try {
    const action = await store.linkCompletedLearningLesson(
      actorUid(req.firebaseUser!),
      req.params.actionId,
      req.params.lessonId,
    );
    return res.status(200).json({ action });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.post("/actions/:actionId/complete-competition/:quizId", async (req, res, next) => {
  try {
    const action = await store.linkFinalizedCompetitionResult(
      actorUid(req.firebaseUser!),
      req.params.actionId,
      req.params.quizId,
    );
    return res.status(200).json({ action });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.post("/actions/:actionId/skip", async (req, res, next) => {
  try {
    const action = await store.transitionAction(actorUid(req.firebaseUser!), req.params.actionId, "skipped");
    return res.status(200).json({ action });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.get("/today", async (req, res, next) => {
  try {
    const today = await store.getToday(actorUid(req.firebaseUser!));
    return res.status(200).json({ today });
  } catch (error) {
    return next(error);
  }
});
