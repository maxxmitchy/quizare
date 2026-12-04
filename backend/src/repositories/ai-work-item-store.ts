import type { Firestore } from "firebase-admin/firestore";
import { canTransitionAIWorkItem, type AIWorkItem, type AIWorkItemApproval, type AIWorkItemInput, type AIWorkItemStatus } from "../domain/ai-work-item.js";

export class AIWorkItemStoreError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) { super(message); this.name = "AIWorkItemStoreError"; }
}
const COLLECTION = "upshift_ai_work_items";
const assertOwner = (uid: string) => {
  if (typeof uid !== "string" || !uid.trim() || uid.length > 128) throw new AIWorkItemStoreError("A valid authenticated account is required.", "INVALID_ACTOR", 401);
};
const assertId = (id: string) => {
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{10,128}$/.test(id)) throw new AIWorkItemStoreError("The work item identifier is invalid.", "INVALID_WORK_ITEM_ID", 400);
};

export class AIWorkItemStore {
  constructor(private readonly db: Firestore, private readonly now: () => number = Date.now) {}
  async create(ownerUid: string, input: AIWorkItemInput): Promise<AIWorkItem> {
    assertOwner(ownerUid);
    const ref = this.db.collection(COLLECTION).doc(), now = this.now();
    const value: AIWorkItem = {
      id: ref.id, ownerUid, schemaVersion: 1, ...input, status: "proposed", approval: null,
      output: null, model: null, usage: null, attemptCount: 0, errorCode: null,
      createdAtMs: now, updatedAtMs: now, completedAtMs: null,
    };
    await ref.create(value);
    return value;
  }
  async get(ownerUid: string, id: string): Promise<AIWorkItem> {
    assertOwner(ownerUid); assertId(id);
    const snapshot = await this.db.collection(COLLECTION).doc(id).get();
    if (!snapshot.exists || snapshot.data()?.ownerUid !== ownerUid) throw new AIWorkItemStoreError("Work item not found.", "WORK_ITEM_NOT_FOUND", 404);
    return snapshot.data() as AIWorkItem;
  }
  async list(ownerUid: string): Promise<AIWorkItem[]> {
    assertOwner(ownerUid);
    const snapshot = await this.db.collection(COLLECTION).where("ownerUid", "==", ownerUid).limit(51).get();
    if (snapshot.size > 50) throw new AIWorkItemStoreError("Your AI work history exceeds its safe live-read limit.", "WORK_ITEM_LIMIT_EXCEEDED", 409);
    return snapshot.docs.map((doc) => doc.data() as AIWorkItem).sort((a, b) => b.createdAtMs - a.createdAtMs);
  }
  async transition(ownerUid: string, id: string, target: AIWorkItemStatus,
    patch: Partial<Pick<AIWorkItem, "output" | "model" | "usage" | "attemptCount" | "errorCode" | "completedAtMs" | "approval">> = {},
  ): Promise<AIWorkItem> {
    assertOwner(ownerUid); assertId(id);
    const ref = this.db.collection(COLLECTION).doc(id), now = this.now();
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists || snapshot.data()?.ownerUid !== ownerUid) throw new AIWorkItemStoreError("Work item not found.", "WORK_ITEM_NOT_FOUND", 404);
      const current = snapshot.data() as AIWorkItem;
      if (!canTransitionAIWorkItem(current.status, target)) throw new AIWorkItemStoreError("This work item cannot move to the requested state.", "WORK_ITEM_TRANSITION_INVALID", 409);
      if (target === "needs_user_approval" && (!patch.output || !patch.model || !patch.usage)) throw new AIWorkItemStoreError("A generated output and model provenance are required before review.", "WORK_ITEM_OUTPUT_REQUIRED", 409);
      if (target === "completed" && (!patch.approval || patch.approval.actorUid !== ownerUid || patch.approval.decision !== "accepted_draft")) throw new AIWorkItemStoreError("Only the owner can accept this draft.", "WORK_ITEM_APPROVAL_REQUIRED", 403);
      if (target === "cancelled" && patch.approval && (patch.approval.actorUid !== ownerUid || patch.approval.decision !== "dismissed")) throw new AIWorkItemStoreError("Only the owner can dismiss this draft.", "WORK_ITEM_APPROVAL_REQUIRED", 403);
      const updated: AIWorkItem = {
        ...current, ...patch, status: target, updatedAtMs: now,
        ...(target === "completed" ? { completedAtMs: now } : {}),
      };
      tx.set(ref, updated);
      return updated;
    });
  }
  async approve(ownerUid: string, id: string): Promise<AIWorkItem> {
    const approval: AIWorkItemApproval = { decision: "accepted_draft", actorUid: ownerUid, decidedAtMs: this.now() };
    return this.transition(ownerUid, id, "completed", { approval });
  }
  async dismiss(ownerUid: string, id: string): Promise<AIWorkItem> {
    const approval: AIWorkItemApproval = { decision: "dismissed", actorUid: ownerUid, decidedAtMs: this.now() };
    return this.transition(ownerUid, id, "cancelled", { approval });
  }
}
