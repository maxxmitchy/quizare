import assert from "node:assert/strict";
import { after, test } from "node:test";
import { randomUUID } from "node:crypto";
import { adminDb } from "./firebase.js";
import { CoachConversationStore, CoachConversationStoreError, MAX_COACH_CONVERSATION_MESSAGES } from "./repositories/coach-conversation-store.js";

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Firestore emulator is required. Run through npm run test:authz.");
const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
const ownerUid = "coach-owner-" + suffix;
const otherUid = "coach-other-" + suffix;
const store = new CoachConversationStore(adminDb);
const createdIds: string[] = [];
after(async () => {
  await Promise.all(createdIds.map((id) => adminDb.collection("upshift_coach_conversations").doc(id).delete().catch(() => {})));
});

test("Coach conversations persist bounded turns, enforce owner scope and support explicit deletion", async () => {
  let clock = 1_000;
  const clockedStore = new CoachConversationStore(adminDb, () => clock++);
  const conversation = await clockedStore.create(ownerUid);
  createdIds.push(conversation.id);
  assert.equal(conversation.messages.length, 0);
  assert.equal(conversation.title, "New conversation");

  const first = await clockedStore.appendTurn(ownerUid, conversation.id, conversation.updatedAtMs, {
    message: "Help me plan a small professional learning project.",
    reply: "Start with one audience and one learning outcome.",
    mode: "plan",
    context: { advancement: true, learning: false, build: false },
  });
  assert.equal(first.messages.length, 2);
  assert.equal(first.title, "Help me plan a small professional learning project.");
  assert.deepEqual(first.messages[0]!.contextIncluded, { advancement: true, learning: false, build: false });
  assert.equal("ownerUid" in first, false);

  await assert.rejects(() => clockedStore.get(otherUid, conversation.id),
    (error: unknown) => error instanceof CoachConversationStoreError && error.code === "COACH_CONVERSATION_NOT_FOUND");
  assert.equal((await clockedStore.list(ownerUid)).length, 1);
  assert.equal((await clockedStore.list(otherUid)).length, 0);

  await assert.rejects(() => clockedStore.appendTurn(ownerUid, conversation.id, conversation.updatedAtMs, {
    message: "A stale concurrent turn.", reply: "No.", mode: "ask",
    context: { advancement: false, learning: false, build: false },
  }), (error: unknown) => error instanceof CoachConversationStoreError && error.code === "COACH_CONVERSATION_CONFLICT");

  let current = first;
  while (current.messages.length + 2 <= MAX_COACH_CONVERSATION_MESSAGES) {
    current = await clockedStore.appendTurn(ownerUid, conversation.id, current.updatedAtMs, {
      message: "Continue with the next small step.",
      reply: "Review the result and refine it.",
      mode: "ask",
      context: { advancement: false, learning: false, build: false },
    });
  }
  assert.equal(current.messages.length, MAX_COACH_CONVERSATION_MESSAGES);
  await assert.rejects(() => clockedStore.appendTurn(ownerUid, conversation.id, current.updatedAtMs, {
    message: "One more turn.", reply: "Not available.", mode: "ask",
    context: { advancement: false, learning: false, build: false },
  }), (error: unknown) => error instanceof CoachConversationStoreError && error.code === "COACH_CONVERSATION_FULL");

  await clockedStore.delete(ownerUid, conversation.id);
  await assert.rejects(() => clockedStore.get(ownerUid, conversation.id),
    (error: unknown) => error instanceof CoachConversationStoreError && error.code === "COACH_CONVERSATION_NOT_FOUND");
});
