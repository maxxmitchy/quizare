import assert from "node:assert/strict";
import testRunner from "node:test";
import {
  AccountDataExportLoadError,
  AccountDataExportStore,
  type AccountDataExportCursor,
  type AccountDataExportPage,
  type AccountDataExportReader,
} from "./account-data-export-store.js";
import type { ExportRecord } from "../domain/account-data-export.js";

const test = testRunner;

class FakeReader implements AccountDataExportReader {
  readonly documents = new Map<string, ExportRecord | null>();
  readonly collections = new Map<string, ExportRecord[]>();
  readonly calls: Array<{ collection: string; ownerField: string; uid: string }> = [];
  failCollection: string | null = null;
  overridePage: ((collection: string, cursor: AccountDataExportCursor | null, pageSize: number) => AccountDataExportPage) | null = null;

  async getDocument(collection: string, documentId: string): Promise<ExportRecord | null> {
    return this.documents.get(`${collection}/${documentId}`) ?? null;
  }

  async getOwnedPage(
    collection: string,
    ownerField: string,
    uid: string,
    pageSize: number,
    cursor: AccountDataExportCursor | null,
  ): Promise<AccountDataExportPage> {
    this.calls.push({ collection, ownerField, uid });
    if (this.failCollection === collection) throw new Error("reader failure");
    if (this.overridePage) return this.overridePage(collection, cursor, pageSize);
    const owned = (this.collections.get(collection) ?? [])
      .filter((record) => record.data[ownerField] === uid)
      .sort((a, b) => a.id.localeCompare(b.id));
    const offset = cursor ? Number(cursor.token) : 0;
    const records = owned.slice(offset, offset + pageSize);
    const nextOffset = offset + records.length;
    return {
      records,
      nextCursor: records.length === pageSize
        ? { id: records.at(-1)!.id, token: nextOffset }
        : null,
    };
  }
}

test("loads all confirmed owner-scoped collections across pages and direct documents", async () => {
  const reader = new FakeReader();
  reader.documents.set("users/user-1", { id: "user-1", data: { uid: "user-1", displayName: "Member" } });
  reader.documents.set("advancement_profiles/user-1", { id: "user-1", data: { uid: "user-1" } });
  reader.documents.set("progression_accounts/user-1", { id: "user-1", data: { uid: "user-1", totalPoints: 7 } });
  reader.collections.set("advancement_goals", [
    ...[1, 2, 3, 4, 5].map((n) => ({ id: `goal-${n}`, data: { uid: "user-1", title: `Goal ${n}` } })),
    { id: "goal-foreign", data: { uid: "user-2", title: "Not yours" } },
  ]);
  reader.collections.set("quiz_answers", [{ id: "answer-1", data: { userId: "user-1", attemptId: "attempt-1" } }]);
  reader.collections.set("transactions", [
    { id: "tx-own", data: { userId: "user-1", quizId: "quiz-1", status: "VERIFIED" } },
    { id: "tx-foreign", data: { userId: "user-2", quizId: "quiz-2", status: "VERIFIED" } },
  ]);
  reader.collections.set("reward_disputes", [{ id: "dispute-1", data: { submittedBy: "user-1", reason: "My dispute" } }]);
  reader.collections.set("upshift_learning_progress", [
    { id: "learn-1", data: { uid: "user-1", lessonId: "find-a-real-problem" } },
    { id: "learn-foreign", data: { uid: "user-2", lessonId: "find-a-real-problem" } },
  ]);
  reader.collections.set("upshift_artifact_files", [
    { id: "file-own", data: { ownerUid: "user-1", opportunityId: "opportunity-1", artifactId: "artifact-1", fileName: "proof.pdf", status: "available" } },
    { id: "file-foreign", data: { ownerUid: "user-2", fileName: "foreign.pdf" } },
  ]);
  reader.collections.set("upshift_coach_conversations", [
    { id: "coach-own", data: { ownerUid: "user-1", title: "My chat" } },
    { id: "coach-foreign", data: { ownerUid: "user-2", title: "Foreign chat" } },
  ]);
  reader.collections.set("upshift_ai_work_items", [
    { id: "worker-own", data: { ownerUid: "user-1", type: "research" } },
    { id: "worker-foreign", data: { ownerUid: "user-2", type: "review" } },
  ]);
  reader.collections.set("upshift_community_posts", [
    { id: "post-own", data: { ownerUid: "user-1", status: "published" } },
    { id: "post-other", data: { ownerUid: "user-2", status: "published" } },
  ]);
  reader.collections.set("upshift_community_comments", [
    { id: "comment-own", data: { ownerUid: "user-1", status: "published" } },
  ]);
  reader.collections.set("upshift_community_reports", [
    { id: "report-own", data: { reporterUid: "user-1", status: "open" } },
  ]);
  reader.collections.set("upshift_community_moderation_events", [
    { id: "event-own", data: { actorUid: "user-1", action: "hide" } },
  ]);
  reader.collections.set("notifications", [
    { id: "notification-1", data: { userId: "user-1", title: "Competition updated", body: "New questions are available.", read: false } },
    { id: "notification-foreign", data: { userId: "user-2", title: "Not yours" } },
  ]);

  const store = new AccountDataExportStore(reader, { pageSize: 2, maxPagesPerCollection: 3 });
  const source = await store.load("user-1", { uid: "user-1", email: "member@example.test" });

  assert.equal(source.profile?.id, "user-1");
  assert.equal(source.advancementProfiles?.[0]?.id, "user-1");
  assert.equal(source.progressionAccount?.id, "user-1");
  assert.deepEqual(source.advancementGoals?.map((record) => record.id), ["goal-1", "goal-2", "goal-3", "goal-4", "goal-5"]);
  assert.equal(source.answers?.[0]?.id, "answer-1");
  assert.deepEqual(source.transactions?.map((record) => record.id), ["tx-own"]);
  assert.equal(source.disputes?.[0]?.id, "dispute-1");
  assert.equal(source.notifications?.[0]?.id, "notification-1");
  assert.deepEqual(source.aiWorkItems?.map((record) => record.id), ["worker-own"]);
  assert.deepEqual(source.coachConversations?.map((record) => record.id), ["coach-own"]);
  assert.deepEqual(source.communityPostsOwned?.map((record) => record.id), ["post-own"]);
  assert.deepEqual(source.communityCommentsAuthored?.map((record) => record.id), ["comment-own"]);
  assert.deepEqual(source.communityReportsFiled?.map((record) => record.id), ["report-own"]);
  assert.deepEqual(source.communityModerationEventsAuthored?.map((record) => record.id), ["event-own"]);
  assert.deepEqual(source.editorialWorkflows, []);
  assert.deepEqual(source.editorialVersionsAuthored, []);
  assert.deepEqual(source.editorialVersionsReviewed, []);
  assert.deepEqual(source.editorialEvents, []);
  assert.equal(new Set(reader.calls.map((call) => call.collection)).size, 34);
  assert.deepEqual(reader.calls.find((call) => call.collection === "transactions"), {
    collection: "transactions", ownerField: "userId", uid: "user-1",
  });
  assert.deepEqual(reader.calls.find((call) => call.collection === "quiz_answers"), {
    collection: "quiz_answers", ownerField: "userId", uid: "user-1",
  });
  assert.deepEqual(reader.calls.find((call) => call.collection === "reward_disputes"), {
    collection: "reward_disputes", ownerField: "submittedBy", uid: "user-1",
  });
  assert.equal(source.learningProgress?.[0]?.id, "learn-1");
  assert.deepEqual(source.opportunityFiles?.map((record) => record.id), ["file-own"]);
  assert.deepEqual(reader.calls.find((call) => call.collection === "upshift_learning_progress"), {
    collection: "upshift_learning_progress", ownerField: "uid", uid: "user-1",
  });
  assert.deepEqual(reader.calls.find((call) => call.collection === "notifications"), {
    collection: "notifications", ownerField: "userId", uid: "user-1",
  });
  assert.deepEqual(reader.calls.find((call) => call.collection === "upshift_community_posts"), { collection: "upshift_community_posts", ownerField: "ownerUid", uid: "user-1" });
  assert.deepEqual(reader.calls.find((call) => call.collection === "upshift_community_comments"), { collection: "upshift_community_comments", ownerField: "ownerUid", uid: "user-1" });
  assert.deepEqual(reader.calls.find((call) => call.collection === "upshift_community_reports"), { collection: "upshift_community_reports", ownerField: "reporterUid", uid: "user-1" });
  assert.deepEqual(reader.calls.find((call) => call.collection === "upshift_community_moderation_events"), { collection: "upshift_community_moderation_events", ownerField: "actorUid", uid: "user-1" });
  assert.deepEqual(reader.calls.find((call) => call.collection === "upshift_coach_conversations"), {
    collection: "upshift_coach_conversations", ownerField: "ownerUid", uid: "user-1",
  });
  assert.deepEqual(reader.calls.find((call) => call.collection === "upshift_ai_work_items"), {
    collection: "upshift_ai_work_items", ownerField: "ownerUid", uid: "user-1",
  });
  assert.deepEqual(reader.calls.find((call) => call.collection === "upshift_opportunities"), {
    collection: "upshift_opportunities", ownerField: "uid", uid: "user-1",
  });
  assert.equal(reader.calls.some((call) => ["fairplay_cases", "quiz_preview_answers"].includes(call.collection)), false);
});

test("returns empty arrays for empty owned collections and rejects a mismatched identity", async () => {
  const reader = new FakeReader();
  const source = await new AccountDataExportStore(reader).load("user-1", { uid: "user-1" });
  assert.deepEqual(source.advancementGoals, []);
  assert.deepEqual(source.disputes, []);
  await assert.rejects(
    () => new AccountDataExportStore(reader).load("user-1", { uid: "user-2" }),
    (error: unknown) => error instanceof AccountDataExportLoadError && error.code === "INVALID_EXPORT_IDENTITY",
  );
});

test("fails closed when any collection read fails", async () => {
  const reader = new FakeReader();
  reader.failCollection = "quiz_attempts";
  await assert.rejects(() => new AccountDataExportStore(reader).load("user-1", { uid: "user-1" }), /reader failure/);
});

test("allows an exact page-limit boundary only after an empty continuation probe", async () => {
  const reader = new FakeReader();
  reader.collections.set("advancement_goals", [{ id: "goal-1", data: { uid: "user-1" } }]);
  const source = await new AccountDataExportStore(reader, { pageSize: 1, maxPagesPerCollection: 1 })
    .load("user-1", { uid: "user-1" });
  assert.equal(source.advancementGoals?.length, 1);

  reader.collections.set("advancement_goals", [
    { id: "goal-1", data: { uid: "user-1" } },
    { id: "goal-2", data: { uid: "user-1" } },
  ]);
  await assert.rejects(
    () => new AccountDataExportStore(reader, { pageSize: 1, maxPagesPerCollection: 1 }).load("user-1", { uid: "user-1" }),
    (error: unknown) => error instanceof AccountDataExportLoadError && error.code === "EXPORT_PAGE_LIMIT_EXCEEDED",
  );
});

test("rejects owner mismatches, duplicate records and invalid cursors", async () => {
  const reader = new FakeReader();
  reader.overridePage = (collection) => collection === "advancement_goals"
    ? { records: [{ id: "foreign", data: { uid: "user-2" } }], nextCursor: null }
    : { records: [], nextCursor: null };
  await assert.rejects(
    () => new AccountDataExportStore(reader).load("user-1", { uid: "user-1" }),
    (error: unknown) => { assert.equal((error as { code?: unknown })?.code, "EXPORT_OWNER_MISMATCH"); return true; },
  );

  reader.overridePage = (collection, cursor) => collection !== "advancement_goals"
    ? { records: [], nextCursor: null }
    : cursor
      ? { records: [{ id: "same", data: { uid: "user-1" } }], nextCursor: null }
      : { records: [{ id: "same", data: { uid: "user-1" } }], nextCursor: { id: "wrong", token: 1 } };
  await assert.rejects(
    () => new AccountDataExportStore(reader, { pageSize: 1 }).load("user-1", { uid: "user-1" }),
    (error: unknown) => error instanceof AccountDataExportLoadError && error.code === "EXPORT_CURSOR_INVALID",
  );

  reader.overridePage = (collection, cursor) => collection !== "advancement_goals"
    ? { records: [], nextCursor: null }
    : cursor
      ? { records: [{ id: "same", data: { uid: "user-1" } }], nextCursor: null }
      : { records: [{ id: "same", data: { uid: "user-1" } }], nextCursor: { id: "same", token: 1 } };
  await assert.rejects(
    () => new AccountDataExportStore(reader, { pageSize: 1 }).load("user-1", { uid: "user-1" }),
    (error: unknown) => error instanceof AccountDataExportLoadError && error.code === "EXPORT_DUPLICATE_RECORD",
  );
});
