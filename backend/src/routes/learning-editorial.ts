import { Router } from "express";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import { requirePaidEntitlement } from "../middleware/require-paid-entitlement.js";
import { EditorialStore, EditorialStoreError } from "../repositories/editorial-store.js";
import { aggregateEditorialFeedback } from "../domain/editorial-feedback-report.js";
import { adminDb } from "../firebase.js";
import { EditorialWorkflowError, type EditorialDecision, type EditorialWorkflow } from "../domain/editorial-workflow.js";

export const learningEditorialRouter = Router();
learningEditorialRouter.use(requireAuth, requireVerifiedEmail);

const requirePaid = requirePaidEntitlement();

const store = new EditorialStore(adminDb);
type Actor = NonNullable<Express.Request["firebaseUser"]>;
const roles = (actor: Actor): string[] => Array.isArray(actor.roles) ? actor.roles.filter((role): role is string => typeof role === "string") : [];
const isReviewer = (actor: Actor) => actor.admin === true || roles(actor).includes("ADMIN") || roles(actor).includes("REVIEWER");
const isPublisher = (actor: Actor) => actor.admin === true || roles(actor).includes("ADMIN");
const fail = (res: import("express").Response, status: number, code: string, message: string) =>
  res.status(status).json({ error: { code, message } });

function handleError(error: unknown, next: import("express").NextFunction) {
  if (error instanceof EditorialWorkflowError) return { status: error.status, code: error.code, message: error.message };
  if (error instanceof EditorialStoreError) {
    return { status: error.status, code: error.code, message: error.message };
  }
  if (typeof error === "object" && error !== null && "code" in error && typeof error.code === "string" &&
      error.code.startsWith("EDITORIAL_") && "status" in error && typeof error.status === "number") {
    return { status: error.status, code: error.code, message: error instanceof Error ? error.message : "The editorial request was rejected." };
  }
  next(error);
  return null;
}

const reviewerProjection = (workflow: EditorialWorkflow) => ({
  courseId: workflow.courseId,
  status: workflow.status,
  currentVersion: workflow.currentVersion,
  submittedVersionId: workflow.submittedVersionId,
  approvedVersionId: workflow.approvedVersionId,
  publishedVersionId: workflow.publishedVersionId,
  reviewNote: workflow.reviewNote,
  updatedAtMs: workflow.updatedAtMs,
});

learningEditorialRouter.get("/workflows", (req, res, next) => {
  if (req.query.queue === "review" || req.query.queue === "publish") return next();
  return requirePaid(req, res, next);
}, async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (req.query.queue === "review") {
      if (!isReviewer(actor)) return fail(res, 403, "EDITORIAL_REVIEWER_REQUIRED", "Independent reviewer access is required.");
      const queue = await store.listReviewQueue();
      return res.json({ workflows: queue.map(reviewerProjection) });
    }
    if (req.query.queue === "publish") {
      if (!isPublisher(actor)) return fail(res, 403, "EDITORIAL_PUBLISHER_REQUIRED", "Administrator publishing access is required.");
      const queue = await store.listPublishQueue();
      return res.json({ workflows: queue.map(reviewerProjection) });
    }
    const workflows = await store.listMine(actor.uid);
    return res.json({ workflows });
  } catch (error) {
    const response = handleError(error, next);
    if (response) return fail(res, response.status, response.code, response.message);
  }
});

learningEditorialRouter.post("/courses", requirePaid, async (req, res, next) => {
  try {
    const workflow = await store.createDraft(req.firebaseUser!.uid, req.body);
    return res.status(201).json({ workflow });
  } catch (error) {
    const response = handleError(error, next);
    if (response) return fail(res, response.status, response.code, response.message);
  }
});

learningEditorialRouter.get("/workflows/:courseId", async (req, res, next) => {
  try {
    const workflow = await store.getWorkflow(req.params.courseId);
    if (workflow?.editorUid === req.firebaseUser?.uid) return requirePaid(req, res, next);
    return next();
  } catch (error) {
    return next(error);
  }
}, async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    const workflow = await store.getWorkflow(req.params.courseId);
    if (!workflow) return fail(res, 404, "EDITORIAL_NOT_FOUND", "The editorial workflow was not found.");
    if (workflow.editorUid === actor.uid) {
      const versions = await store.listVersions(workflow.courseId);
      return res.json({ workflow, versions });
    }
    const mayReview = isReviewer(actor) && workflow.status === "in_review";
    const mayPublish = isPublisher(actor) && workflow.status === "approved";
    if (!mayReview && !mayPublish) {
      return fail(res, 404, "EDITORIAL_NOT_FOUND", "The editorial workflow was not found.");
    }
    if (!workflow.submittedVersionId) return fail(res, 503, "EDITORIAL_VERSION_MISSING", "The submitted content snapshot is unavailable.");
    const version = await store.getVersion(workflow.submittedVersionId);
    if (!version) return fail(res, 503, "EDITORIAL_VERSION_MISSING", "The submitted content snapshot is unavailable.");
    return res.json({
      workflow: reviewerProjection(workflow),
      version: {
        id: version.id, courseId: version.courseId, version: version.version,
        content: version.content, contentHash: version.contentHash, createdAtMs: version.createdAtMs,
      },
    });
  } catch (error) {
    const response = handleError(error, next);
    if (response) return fail(res, response.status, response.code, response.message);
  }
});

learningEditorialRouter.post("/workflows/:courseId/revision", requirePaid, async (req, res, next) => {
  try {
    const workflow = await store.startRevision(req.firebaseUser!.uid, req.params.courseId);
    return res.json({ workflow });
  } catch (error) {
    const response = handleError(error, next);
    if (response) return fail(res, response.status, response.code, response.message);
  }
});

learningEditorialRouter.put("/workflows/:courseId/draft", requirePaid, async (req, res, next) => {
  try {
    const workflow = await store.saveDraft(req.firebaseUser!.uid, req.params.courseId, req.body);
    return res.json({ workflow });
  } catch (error) {
    const response = handleError(error, next);
    if (response) return fail(res, response.status, response.code, response.message);
  }
});

learningEditorialRouter.post("/workflows/:courseId/submit", requirePaid, async (req, res, next) => {
  try {
    const result = await store.submit(req.firebaseUser!.uid, req.params.courseId);
    return res.status(201).json(result);
  } catch (error) {
    const response = handleError(error, next);
    if (response) return fail(res, response.status, response.code, response.message);
  }
});

learningEditorialRouter.post("/workflows/:courseId/review", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!isReviewer(actor)) return fail(res, 403, "EDITORIAL_REVIEWER_REQUIRED", "Independent reviewer access is required.");
    const decision = req.body?.decision as EditorialDecision;
    if (decision !== "approve" && decision !== "request_changes") return fail(res, 400, "INVALID_EDITORIAL_DECISION", "Choose approve or request_changes.");
    if (typeof req.body?.note !== "string") return fail(res, 400, "EDITORIAL_REVIEW_NOTE_REQUIRED", "A substantive review note is required.");
    const workflow = await store.review(actor.uid, req.params.courseId, decision, req.body.note);
    return res.json({ workflow: reviewerProjection(workflow) });
  } catch (error) {
    const response = handleError(error, next);
    if (response) return fail(res, response.status, response.code, response.message);
  }
});

learningEditorialRouter.post("/workflows/:courseId/publish", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!isPublisher(actor)) return fail(res, 403, "EDITORIAL_PUBLISHER_REQUIRED", "Administrator publishing access is required.");
    const workflow = await store.publish(actor.uid, req.params.courseId);
    return res.json({ workflow });
  } catch (error) {
    const response = handleError(error, next);
    if (response) return fail(res, response.status, response.code, response.message);
  }
});


learningEditorialRouter.get("/feedback-report", async (req, res, next) => {
  try {
    if (!isReviewer(req.firebaseUser!)) {
      return fail(res, 403, "EDITORIAL_REVIEWER_REQUIRED", "Independent reviewer access is required.");
    }
    // The bounded live aggregation fails closed above 5,000 completed lesson
    // feedback records; it never returns free-text comments or learner IDs.
    const snapshot = await adminDb.collection("upshift_learning_progress")
      .where("feedback.rating", ">=", 1)
      .limit(5001)
      .get();
    if (snapshot.size > 5000) {
      return fail(res, 503, "EDITORIAL_FEEDBACK_REPORT_LIMIT", "The feedback report exceeds its safe live aggregation limit. Use the governed reporting pipeline.");
    }
    const aggregates = aggregateEditorialFeedback(snapshot.docs.map((doc) => ({
      lessonId: doc.data().lessonId,
      feedback: doc.data().feedback,
    })));
    return res.json({ minimumCohort: 10, aggregates });
  } catch (error) {
    const response = handleError(error, next);
    if (response) return fail(res, response.status, response.code, response.message);
  }
});
