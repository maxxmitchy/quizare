import assert from "node:assert/strict";
import { after, test } from "node:test";
import { randomUUID } from "node:crypto";
import { adminDb } from "./firebase.js";
import { AIWorkItemStore, AIWorkItemStoreError } from "./repositories/ai-work-item-store.js";

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Firestore emulator is required. Run through npm run test:authz.");
const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
const ownerUid = "ai-worker-owner-" + suffix;
const otherUid = "ai-worker-other-" + suffix;
const store = new AIWorkItemStore(adminDb);
after(async () => {
  for (const uid of [ownerUid, otherUid]) {
    const rows = await adminDb.collection("upshift_ai_work_items").where("ownerUid", "==", uid).get();
    await Promise.all(rows.docs.map((doc) => doc.ref.delete()));
  }
});

test("AI worker outputs are owner-scoped and cannot be accepted before explicit owner approval", async () => {
  const input = {
    type: "creation" as const,
    objective: "Draft a short, clearly scoped professional service proposal.",
    sourceMaterial: "Synthetic source notes for the emulator test.",
    context: { advancement: false, learning: false, build: false },
  };
  const first = await store.create(ownerUid, input, "idem-key-worker-test-0001");
  assert.equal(first.created, true);
  const replay = await store.create(ownerUid, input, "idem-key-worker-test-0001");
  assert.equal(replay.created, false);
  assert.equal(replay.item.id, first.item.id);
  await assert.rejects(() => store.create(ownerUid, { ...input, objective: "A different task objective for the same key." }, "idem-key-worker-test-0001"),
    (error: unknown) => error instanceof AIWorkItemStoreError && error.code === "IDEMPOTENCY_KEY_REUSED");
  let item = first.item;
  assert.equal(item.status, "proposed");
  item = await store.transition(ownerUid, item.id, "validated");
  item = await store.transition(ownerUid, item.id, "running", { attemptCount: 1 });
  item = await store.transition(ownerUid, item.id, "needs_user_approval", {
    output: "Synthetic draft only.", model: "test-model", usage: { inputTokens: 20, outputTokens: 30 },
  });
  assert.equal(item.status, "needs_user_approval");
  assert.equal((await store.list(ownerUid)).length, 1);
  assert.equal((await store.list(otherUid)).length, 0);
  await assert.rejects(() => store.get(otherUid, item.id),
    (error: unknown) => error instanceof AIWorkItemStoreError && error.code === "WORK_ITEM_NOT_FOUND");
  await assert.rejects(() => store.transition(ownerUid, item.id, "completed"),
    (error: unknown) => error instanceof AIWorkItemStoreError && error.code === "WORK_ITEM_APPROVAL_REQUIRED");
  const accepted = await store.approve(ownerUid, item.id);
  assert.equal(accepted.status, "completed");
  assert.equal(accepted.approval?.actorUid, ownerUid);
  assert.equal(accepted.approval?.decision, "accepted_draft");
  assert.ok(Number.isSafeInteger(accepted.completedAtMs));

  let dismissed = (await store.create(ownerUid, input, "idem-key-worker-test-0002")).item;
  dismissed = await store.transition(ownerUid, dismissed.id, "validated");
  dismissed = await store.transition(ownerUid, dismissed.id, "running", { attemptCount: 1 });
  dismissed = await store.transition(ownerUid, dismissed.id, "needs_user_approval", {
    output: "Another synthetic draft.", model: "test-model", usage: { inputTokens: 20, outputTokens: 30 },
  });
  dismissed = await store.dismiss(ownerUid, dismissed.id);
  assert.equal(dismissed.status, "cancelled");
  assert.equal(dismissed.approval?.decision, "dismissed");
});
