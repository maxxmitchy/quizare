import { randomUUID } from "node:crypto";
import { Router, type Request } from "express";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "../firebase.js";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import { MasterQuestionStore, MasterQuestionStoreError } from "../repositories/master-question-store.js";
import { MasterQuestionRevisionStore, MasterQuestionRevisionError } from "../repositories/master-question-revision-store.js";
import { MasterQuestionWorkflowStore, MasterQuestionWorkflowError } from "../repositories/master-question-workflow-store.js";
import type { CanonicalQuestionDraft } from "../domain/master-question.js";

const questionStore = new MasterQuestionStore(adminDb);
const revisionStore = new MasterQuestionRevisionStore(adminDb);
const workflowStore = new MasterQuestionWorkflowStore(adminDb);
export const masterQuestionsRouter = Router();
masterQuestionsRouter.use(requireAuth, requireVerifiedEmail);

type Actor = NonNullable<Request["firebaseUser"]>;
const isAdmin = (actor: Actor) =>
  actor.admin === true || (Array.isArray(actor.roles) && actor.roles.includes("ADMIN"));
const clean = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";
const fail = (res: import("express").Response, status: number, code: string, message: string) =>
  res.status(status).json({ error: { code, message } });

function requireAdministrator(actor: Actor, res: import("express").Response): boolean {
  if (isAdmin(actor)) return true;
  fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required to author canonical questions.");
  return false;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const hasOnly = (value: Record<string, unknown>, allowed: string[]) =>
  Object.keys(value).every((key) => allowed.includes(key));

function parseDraft(value: unknown): CanonicalQuestionDraft | null {
  if (!isObject(value) || !hasOnly(value, ["questionType", "stem", "options", "explanation", "difficulty", "taxonomy", "tags", "provenance"])) return null;
  if (!Array.isArray(value.options) || value.options.some((option) =>
    !isObject(option) || !hasOnly(option, ["id", "text"]))) return null;
  if (!isObject(value.taxonomy) || !hasOnly(value.taxonomy, ["subjectId", "topicId", "subtopicId"])) return null;
  if (!isObject(value.provenance) || !hasOnly(value.provenance, [
    "sourceTitle", "sourceUrl", "sourceReference", "authorOrPublisher", "rightsState",
    "licenceName", "licenceUrl", "attributionText", "permissionEvidenceRef",
  ])) return null;
  return value as unknown as CanonicalQuestionDraft;
}

function parseAnswerIds(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 8 ||
      value.some((item) => typeof item !== "string" || item.length > 128)) return null;
  return value as string[];
}

async function writeAudit(actor: Actor, action: string, targetId: string, summary: string) {
  await adminDb.collection("audit_logs").add({
    actorId: actor.uid,
    actorName: clean(actor.name || actor.email?.split("@")[0] || "QUIZARE administrator", 80),
    action,
    targetId,
    summary,
    createdAt: FieldValue.serverTimestamp(),
  });
}

function handleStoreError(error: unknown, res: import("express").Response) {
  if (error instanceof MasterQuestionStoreError || error instanceof MasterQuestionRevisionError || error instanceof MasterQuestionWorkflowError) {
    fail(res, error.status, error.code, error.message);
    return true;
  }
  return false;
}

masterQuestionsRouter.post("/", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!requireAdministrator(actor, res)) return;
    if (!isObject(req.body) || !hasOnly(req.body, ["draft", "correctOptionIds", "changeSummary"])) {
      return fail(res, 400, "INVALID_QUESTION_PAYLOAD", "Provide only draft content, correctOptionIds and changeSummary.");
    }
    const draft = parseDraft(req.body.draft);
    const correctOptionIds = parseAnswerIds(req.body.correctOptionIds);
    const changeSummary = clean(req.body.changeSummary, 500);
    if (!draft || !correctOptionIds || changeSummary.length < 8) {
      return fail(res, 400, "INVALID_QUESTION_PAYLOAD", "Provide a valid question draft, one or more correct option IDs and a change summary of at least eight characters.");
    }
    const id = "mq_" + randomUUID().replaceAll("-", "");
    const question = await questionStore.createDraft({
      id, actorId: actor.uid, draft, correctOptionIds, changeSummary,
    });
    await writeAudit(actor, "MASTER_QUESTION_CREATED", id, "Created a new canonical question draft.");
    return res.status(201).json({ question });
  } catch (error) {
    if (handleStoreError(error, res)) return;
    next(error);
  }
});


masterQuestionsRouter.post("/:questionId/submit-for-review", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!requireAdministrator(actor, res)) return;
    if (!isObject(req.body) || !hasOnly(req.body, ["expectedVersion"]) ||
        !Number.isSafeInteger(req.body.expectedVersion) || (req.body.expectedVersion as number) < 1) {
      return fail(res, 400, "INVALID_SUBMISSION", "Provide only a positive expectedVersion.");
    }
    const question = await workflowStore.submitForReview({
      questionId: clean(req.params.questionId, 128),
      expectedVersion: req.body.expectedVersion as number,
      actorId: actor.uid,
    });
    return res.json({ question });
  } catch (error) {
    if (handleStoreError(error, res)) return;
    next(error);
  }
});

masterQuestionsRouter.post("/:questionId/review", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    const roles = Array.isArray(actor.roles) ? actor.roles : [];
    if (isAdmin(actor) || !roles.includes("REVIEWER") || roles.includes("MODERATOR")) {
      return fail(res, 403, "INDEPENDENT_REVIEWER_REQUIRED", "A reviewer-only account must decide canonical question reviews; administrators and moderators cannot substitute.");
    }
    if (!isObject(req.body) || !hasOnly(req.body, ["questionVersion", "decision", "note"]) ||
        !Number.isSafeInteger(req.body.questionVersion) || (req.body.questionVersion as number) < 1 ||
        !["APPROVED", "REJECTED", "CHANGES_REQUESTED"].includes(String(req.body.decision)) ||
        clean(req.body.note, 800).length < 8) {
      return fail(res, 400, "INVALID_REVIEW_DECISION", "Provide a questionVersion, supported decision and review note of 8–800 characters.");
    }
    const decision = await workflowStore.decideReview({
      questionId: clean(req.params.questionId, 128),
      questionVersion: req.body.questionVersion as number,
      reviewerId: actor.uid,
      decision: req.body.decision as "APPROVED" | "REJECTED" | "CHANGES_REQUESTED",
      note: clean(req.body.note, 800),
    });
    return res.json({ decision });
  } catch (error) {
    if (handleStoreError(error, res)) return;
    next(error);
  }
});

masterQuestionsRouter.post("/:questionId/publish", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!requireAdministrator(actor, res)) return;
    if (!isObject(req.body) || !hasOnly(req.body, ["expectedVersion"]) ||
        !Number.isSafeInteger(req.body.expectedVersion) || (req.body.expectedVersion as number) < 1) {
      return fail(res, 400, "INVALID_PUBLICATION", "Provide only a positive expectedVersion.");
    }
    const question = await workflowStore.publish({
      questionId: clean(req.params.questionId, 128),
      expectedVersion: req.body.expectedVersion as number,
      actorId: actor.uid,
    });
    return res.json({ question });
  } catch (error) {
    if (handleStoreError(error, res)) return;
    next(error);
  }
});

masterQuestionsRouter.get("/:questionId/versions", async (req, res, next) => {
  try {
    if (!requireAdministrator(req.firebaseUser!, res)) return;
    const questionId = clean(req.params.questionId, 128);
    const question = await questionStore.getQuestion(questionId);
    if (!question) return fail(res, 404, "QUESTION_NOT_FOUND", "The canonical question does not exist.");
    const versions = await questionStore.listVersions(questionId);
    return res.json({ questionId, currentVersion: question.version, versions });
  } catch (error) { next(error); }
});

masterQuestionsRouter.get("/:questionId", async (req, res, next) => {
  try {
    if (!requireAdministrator(req.firebaseUser!, res)) return;
    const question = await questionStore.getQuestion(clean(req.params.questionId, 128));
    if (!question) return fail(res, 404, "QUESTION_NOT_FOUND", "The canonical question does not exist.");
    return res.json({ question });
  } catch (error) { next(error); }
});

masterQuestionsRouter.post("/:questionId/revisions", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!requireAdministrator(actor, res)) return;
    if (!isObject(req.body) || !hasOnly(req.body, ["expectedVersion", "draft", "correctOptionIds", "changeSummary"])) {
      return fail(res, 400, "INVALID_REVISION_PAYLOAD", "Provide only expectedVersion, draft, correctOptionIds and changeSummary.");
    }
    const draft = parseDraft(req.body.draft);
    const correctOptionIds = parseAnswerIds(req.body.correctOptionIds);
    const changeSummary = clean(req.body.changeSummary, 500);
    if (!draft || !correctOptionIds || changeSummary.length < 8 || !Number.isSafeInteger(req.body.expectedVersion)) {
      return fail(res, 400, "INVALID_REVISION_PAYLOAD", "Provide a valid expectedVersion, question draft, answer key and change summary.");
    }
    const question = await revisionStore.appendDraftVersion({
      questionId: clean(req.params.questionId, 128),
      expectedVersion: req.body.expectedVersion as number,
      actorId: actor.uid,
      draft,
      correctOptionIds,
      changeSummary,
    });
    await writeAudit(actor, "MASTER_QUESTION_REVISED", question.id, `Appended canonical question version ${question.version}.`);
    return res.json({ question });
  } catch (error) {
    if (handleStoreError(error, res)) return;
    next(error);
  }
});
