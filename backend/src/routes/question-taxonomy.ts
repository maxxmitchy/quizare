import { Router, type Request } from "express";
import { FieldValue } from "firebase-admin/firestore";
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
  const allowed = ["id", "name", "slug", "level", "parentId", "description", "active", "sortOrder"];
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
    return res.json({ nodes });
  } catch (error) { next(error); }
});

questionTaxonomyRouter.get("/:nodeId", async (req, res, next) => {
  try {
    if (!requireAdministrator(req.firebaseUser!, res)) return;
    const id = clean(req.params.nodeId, 80);
    const node = await store.getNode(id);
    if (!node) return fail(res, 404, "TAXONOMY_NOT_FOUND", "The requested taxonomy node does not exist.");
    return res.json({ node });
  } catch (error) { next(error); }
});

questionTaxonomyRouter.post("/", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!requireAdministrator(actor, res)) return;
    const node = toNodePayload(req.body);
    if (!node) return fail(res, 400, "INVALID_TAXONOMY_PAYLOAD", "Provide only supported taxonomy fields with valid types.");
    const created = await store.createNode({ node, actorId: actor.uid });
    await writeAudit(actor, "QUESTION_TAXONOMY_CREATED", created.id, `Created ${created.level.toLowerCase()} taxonomy node “${created.name}”.`);
    return res.status(201).json({ node: created });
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
    const changes = req.body as Record<string, unknown>;
    const allowed = ["name", "description", "sortOrder", "active"];
    if (Object.keys(changes).length === 0 || Object.keys(changes).some((key) => !allowed.includes(key))) {
      return fail(res, 400, "INVALID_TAXONOMY_UPDATE", "Only name, description, sortOrder and active may be changed; stable identity and hierarchy are immutable.");
    }
    const updated = await store.updateNode({
      id: clean(req.params.nodeId, 80),
      actorId: actor.uid,
      changes: changes as { name?: string; description?: string; sortOrder?: number; active?: boolean },
    });
    await writeAudit(actor, "QUESTION_TAXONOMY_UPDATED", updated.id, `Updated taxonomy node “${updated.name}”.`);
    return res.json({ node: updated });
  } catch (error) {
    if (handleStoreError(error, res)) return;
    next(error);
  }
});
