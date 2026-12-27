import { randomUUID } from "node:crypto";
import { Router, type Request } from "express";
import { adminDb } from "../firebase.js";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import { QuestionTaxonomyStore, QuestionTaxonomyStoreError } from "../repositories/question-taxonomy-store.js";
import type { QuestionTaxonomyNode } from "../domain/master-question.js";

const store = new QuestionTaxonomyStore(adminDb);
export const questionTaxonomyRouter = Router();
questionTaxonomyRouter.use(requireAuth, requireVerifiedEmail);

type Actor = NonNullable<Request["firebaseUser"]>;
const isAdmin = (actor: Actor) =>
  actor.admin === true || (Array.isArray(actor.roles) && actor.roles.includes("ADMIN"));
const clean = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";
const fail = (res: import("express").Response, status: number, code: string, message: string) =>
  res.status(status).json({ error: { code, message } });

function requireAdministrator(actor: Actor, res: import("express").Response): boolean {
  if (isAdmin(actor)) return true;
  fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required to manage question taxonomy.");
  return false;
}

function toNodePayload(body: unknown): Omit<QuestionTaxonomyNode, "createdAtMs" | "updatedAtMs"> | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const data = body as Record<string, unknown>;
  const allowed = ["id", "name", "slug", "level", "parentId", "description", "active", "sortOrder", "reason"];
  if (Object.keys(data).some((key) => !allowed.includes(key))) return null;
  if (typeof data.id !== "string" || typeof data.name !== "string" || typeof data.slug !== "string" ||
      !["SUBJECT", "TOPIC", "SUBTOPIC"].includes(String(data.level)) ||
      !(data.parentId === null || typeof data.parentId === "string") ||
      (data.description !== undefined && typeof data.description !== "string") ||
      (data.active !== undefined && typeof data.active !== "boolean") ||
      (data.sortOrder !== undefined && !Number.isSafeInteger(data.sortOrder))) return null;
  return {
    id: data.id,
    name: data.name,
    slug: data.slug,
    level: data.level as QuestionTaxonomyNode["level"],
    parentId: data.parentId as string | null,
    ...(data.description !== undefined ? { description: data.description as string } : {}),
    active: data.active === undefined ? true : data.active as boolean,
    sortOrder: data.sortOrder === undefined ? 0 : data.sortOrder as number,
  };
}

function handleStoreError(error: unknown, res: import("express").Response) {
  if (error instanceof QuestionTaxonomyStoreError) {
    fail(res, error.status, error.code, error.message);
    return true;
  }
  return false;
}

questionTaxonomyRouter.get("/", async (req, res, next) => {
  try {
    if (!requireAdministrator(req.firebaseUser!, res)) return;
    const includeInactive = req.query.includeInactive === "true";
    const nodes = await store.listNodes({ includeInactive });
    // Counts are derived from canonical question records and never stored on
    // taxonomy documents, so edits/deactivation cannot disturb historical links.
    const visibleNodes = nodes.filter((node) => !(node as typeof node & { deletedAtMs?: number }).deletedAtMs);
    const nodesWithCounts = await Promise.all(visibleNodes.map(async (node) => {
      const field = node.level === "SUBJECT" ? "taxonomy.subjectId"
        : node.level === "TOPIC" ? "taxonomy.topicId" : "taxonomy.subtopicId";
      const aggregate = await adminDb.collection("master_questions").where(field, "==", node.id).count().get();
      return { ...node, questionCount: aggregate.data().count };
    }));
    return res.json({ nodes: nodesWithCounts });
  } catch (error) { next(error); }
});

questionTaxonomyRouter.get("/:nodeId", async (req, res, next) => {
  try {
    if (!requireAdministrator(req.firebaseUser!, res)) return;
    const id = clean(req.params.nodeId, 80);
    const node = await store.getNode(id);
    if (!node || (node as typeof node & { deletedAtMs?: number }).deletedAtMs) return fail(res, 404, "TAXONOMY_NOT_FOUND", "The requested taxonomy node does not exist.");
    return res.json({ node });
  } catch (error) { next(error); }
});

// Verified creators may add topics under an existing active subject. Subject and
// subtopic hierarchy governance remains administrator-controlled.
questionTaxonomyRouter.post("/topics", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    const name = clean(req.body?.name, 100);
    const parentId = clean(req.body?.parentId, 80);
    if (!name || !/^[\p{L}\p{N}][\p{L}\p{N} &'’().,-]{0,98}$/u.test(name) || !parentId) {
      return fail(res, 400, "INVALID_TOPIC", "Provide a valid topic name and parent subject.");
    }
    const parent = await store.getNode(parentId);
    if (!parent || parent.level !== "SUBJECT" || parent.active !== true) {
      return fail(res, 400, "INVALID_TOPIC_PARENT", "Choose an active subject for this topic.");
    }
    const slug = name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70);
    if (!slug) return fail(res, 400, "INVALID_TOPIC", "Use a topic name containing letters or numbers.");
    const id = "topic_" + randomUUID().replace(/-/g, "");
    const created = await store.createNode({
      node: { id, name, slug, level: "TOPIC", parentId, active: true, sortOrder: 0 },
      actorId: actor.uid,
      reason: "Creator-created topic for quiz learning and practice.",
    });
    return res.status(201).json({ node: created, alreadyApplied: false });
  } catch (error) {
    if (handleStoreError(error, res)) return;
    next(error);
  }
});

questionTaxonomyRouter.post("/", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!requireAdministrator(actor, res)) return;
    const reason = clean(req.body?.reason, 500);
    if (reason.length < 8) return fail(res, 400, "TAXONOMY_REASON_REQUIRED", "Provide a governance reason of at least eight characters.");
    const node = toNodePayload(req.body);
    if (!node) return fail(res, 400, "INVALID_TAXONOMY_PAYLOAD", "Provide only supported taxonomy fields with valid types.");
    const created = await store.createNode({ node, actorId: actor.uid, reason });
    return res.status(201).json({ node: created, alreadyApplied: false });
  } catch (error) {
    if (handleStoreError(error, res)) return;
    next(error);
  }
});

questionTaxonomyRouter.patch("/:nodeId", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!requireAdministrator(actor, res)) return;
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return fail(res, 400, "INVALID_TAXONOMY_UPDATE", "Provide supported taxonomy metadata changes.");
    }
    const body = req.body as Record<string, unknown>;
    const reason = clean(body.reason, 500);
    if (reason.length < 8) return fail(res, 400, "TAXONOMY_REASON_REQUIRED", "Provide a governance reason of at least eight characters.");
    const changes = { ...body };
    delete changes.reason;
    const allowed = ["name", "description", "sortOrder", "active"];
    if (Object.keys(changes).length === 0 || Object.keys(changes).some((key) => !allowed.includes(key))) {
      return fail(res, 400, "INVALID_TAXONOMY_UPDATE", "Only name, description, sortOrder and active may be changed; stable identity and hierarchy are immutable.");
    }
    const result = await store.updateNode({
      id: clean(req.params.nodeId, 80),
      actorId: actor.uid,
      reason,
      changes: changes as { name?: string; description?: string; sortOrder?: number; active?: boolean },
    });
    return res.json({ node: result.node, alreadyApplied: result.alreadyApplied });
  } catch (error) {
    if (handleStoreError(error, res)) return;
    next(error);
  }
});
