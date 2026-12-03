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
import { OpportunityStore } from "../repositories/opportunity-store.js";
import { PeerReviewStore } from "../repositories/peer-review-store.js";
import { LearningStore } from "../repositories/learning-store.js";
import { DEFAULT_PROFESSIONAL_PROFILE_SHARING, validateProfessionalProfileSharing } from "../domain/professional-profile-sharing.js";

export const advancementRouter = Router();
advancementRouter.use(requireAuth);

const store = new AdvancementStore(adminDb);
const opportunityStore = new OpportunityStore(adminDb);
const peerReviewStore = new PeerReviewStore(adminDb);
const learningStore = new LearningStore(adminDb);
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

advancementRouter.get("/profile/sharing", async (req, res, next) => {
  try {
    const profile = await store.getProfile(actorUid(req.firebaseUser!));
    return res.status(200).json({ sharing: profile?.sharing ?? DEFAULT_PROFESSIONAL_PROFILE_SHARING });
  } catch (error) {
    return next(error);
  }
});

advancementRouter.put("/profile/sharing", async (req, res, next) => {
  try {
    const validation = validateProfessionalProfileSharing(req.body);
    if (!validation.ok) return fail(res, 400, "INVALID_PROFILE_SHARING", validation.message);
    const sharing = await store.putProfileSharing(actorUid(req.firebaseUser!), validation.value);
    return res.status(200).json({ sharing });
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

advancementRouter.get("/portfolio", async (req, res, next) => {
  try {
    const uid = actorUid(req.firebaseUser!);
    const [profile, goals, actions, opportunities, lessons, resultsSnapshot] = await Promise.all([
      store.getProfile(uid),
      store.listGoals(uid),
      store.listActions(uid),
      opportunityStore.list(uid),
      learningStore.getPath(uid),
      adminDb.collection("quiz_results")
        .where("userId", "==", uid)
        .where("completionStatus", "==", "VERIFIED")
        .where("finalized", "==", true)
        .limit(100)
        .get(),
    ]);
    const [workspaces, peerReviewGroups] = await Promise.all([
      Promise.all(opportunities.map((item) => opportunityStore.workspace(uid, item.id))),
      Promise.all(opportunities.map((item) => peerReviewStore.listSubmissionsForOwner(uid, item.id))),
    ]);
    const projectEvidence = workspaces.flatMap((workspace) => workspace.evidence.map((item) => ({
      id: item.resourceId, sourceSystem: item.sourceSystem, resourceType: item.resourceType,
      label: item.label, provenance: item.provenance, verification: item.verification, completedAtMs: null,
      opportunityId: workspace.opportunity.id, opportunityTitle: workspace.opportunity.title,
    })));
    const peerReviews = peerReviewGroups.flatMap((items, index) => items.map((item) => ({
      id: item.id,
      opportunityId: opportunities[index]?.id ?? null,
      decision: item.decision,
      summary: item.summary,
      unsupportedClaims: item.unsupportedClaims,
      submittedAtMs: item.submittedAtMs,
      provenance: "independent_reviewer" as const,
    })));
    const peerReviewEvidence = peerReviewGroups.flatMap((items, index) => items.map((item) => ({
      id: item.id,
      sourceSystem: "upshift",
      resourceType: "independent_artifact_review",
      label: "Independent artifact review: " + item.decision.replace("_", " "),
      provenance: "independent_reviewer",
      verification: "independently_reviewed",
      completedAtMs: item.submittedAtMs,
      opportunityId: opportunities[index]?.id,
      opportunityTitle: opportunities[index]?.title,
    })));
    const completedLessons = lessons.filter((lesson) => lesson.progress === "completed").map((lesson) => ({
      id: lesson.id, sourceSystem: "upshift", resourceType: "completed_lesson", label: lesson.title,
      provenance: "system_recorded", verification: "not_independently_verified",
      completedAtMs: lesson.completedAtMs,
    }));
    const competitionResults = resultsSnapshot.docs.map((doc) => {
      const value = doc.data();
      return {
        id: doc.id, sourceSystem: "quizare", resourceType: "finalized_competition_result",
        label: typeof value.quizTitle === "string" ? value.quizTitle : "Finalized QUIZARE competition",
        provenance: "system_recorded", verification: "moderator_finalized",
        score: Number.isFinite(value.score) ? value.score : null,
        rank: Number.isSafeInteger(value.rank) ? value.rank : null,
        completedAtMs: Number.isSafeInteger(value.completedAtMs) ? value.completedAtMs : null,
      };
    });
    const completedActions = actions.filter((item) => item.status === "completed");
    const evidence = [...projectEvidence, ...peerReviewEvidence, ...completedLessons, ...competitionResults]
      .sort((a, b) => (b.completedAtMs ?? 0) - (a.completedAtMs ?? 0));
    return res.status(200).json({
      schemaVersion: 1,
      visibility: "private",
      profile,
      goals: goals.map((goal) => ({
        id: goal.id, title: goal.title, category: goal.category, desiredOutcome: goal.desiredOutcome,
        status: goal.status, isPrimary: goal.isPrimary, updatedAtMs: goal.updatedAtMs,
      })),
      summary: {
        completedActions: completedActions.length, completedLessons: completedLessons.length,
        verifiedCompetitionResults: competitionResults.length, opportunities: opportunities.length,
        projectEvidence: projectEvidence.length, independentReviews: peerReviews.length, totalEvidence: evidence.length,
      },
      learning: {
        completedLessons,
        inProgressLessons: lessons.filter((lesson) => lesson.progress === "in_progress").map((lesson) => ({
          id: lesson.id, title: lesson.title, currentSlideIndex: lesson.currentSlideIndex,
        })),
      },
      opportunities: opportunities.map((item) => ({
        id: item.id, title: item.title, audience: item.audience, desiredOutcome: item.desiredOutcome,
        status: item.status, updatedAtMs: item.updatedAtMs,
      })),
      completedActions: completedActions.map((item) => ({
        id: item.id, title: item.title, actionType: item.actionType, completedAtMs: item.completedAtMs,
        evidence: item.completionEvidenceRefs,
      })),
      competitionResults, peerReviews, evidence,
      visibility: profile?.sharing?.visibility ?? "private",
      sharing: {
        enabled: (profile?.sharing?.visibility ?? "private") === "public",
        visibility: profile?.sharing?.visibility ?? "private",
        fields: profile?.sharing?.fields ?? DEFAULT_PROFESSIONAL_PROFILE_SHARING.fields,
        reason: (profile?.sharing?.visibility ?? "private") === "public"
          ? "Your professional profile is public. Only the sections you selected are exposed."
          : "Your professional profile is private. Choose the sections you want to share, then make it public when you are ready.",
      },
    });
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
