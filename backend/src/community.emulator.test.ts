import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { adminDb } from "./firebase.js";
import { CommunityStore, CommunityStoreError } from "./repositories/community-store.js";

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Firestore emulator is required. Run through npm run test:authz.");
const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
const owner = "community-owner-" + suffix, member = "community-member-" + suffix, moderator = "community-moderator-" + suffix;
const store = new CommunityStore(adminDb, () => 1_800_000_000_000);
const collections = ["upshift_community_posts", "upshift_community_comments", "upshift_community_reports", "upshift_community_moderation_events"];
after(async () => {
  for (const collection of collections) for (const uid of [owner, member, moderator]) {
    const field = collection === "upshift_community_reports" ? "reporterUid" : collection === "upshift_community_moderation_events" ? "actorUid" : "ownerUid";
    const rows = await adminDb.collection(collection).where(field, "==", uid).get();
    await Promise.all(rows.docs.map((doc) => doc.ref.delete()));
  }
  for (const uid of [owner, member, moderator]) await adminDb.collection("users").doc(uid).delete().catch(() => {});
});
async function addProfile(uid: string, handle: string) {
  await adminDb.collection("users").doc(uid).set({ uid, handle, displayName: handle, suspended: false });
}
test("Community discussions require moderation, isolate private drafts, gate comments and preserve report decisions", async () => {
  await Promise.all([addProfile(owner, "community_owner_" + suffix), addProfile(member, "community_member_" + suffix), addProfile(moderator, "community_mod_" + suffix)]);
  const privateDraft = await store.createPost(owner, {
    title: "Private workflow reflection", body: "This is a private note that should never enter the member feed.",
    visibility: "private", tags: ["operations"],
  });
  assert.equal(privateDraft.status, "draft");
  const post = await store.createPost(owner, {
    title: "A workflow lesson for pharmacy teams", body: "What practical process has helped your team reduce avoidable expiry risk?",
    visibility: "members", tags: ["pharmacy", "operations"],
  });
  assert.equal(post.status, "pending_review");
  assert.equal((await store.listFeed()).length, 0);
  assert.equal((await store.listMine(owner)).length, 2);
  await assert.rejects(() => store.listComments(member, privateDraft.id),
    (error: unknown) => error instanceof CommunityStoreError && error.code === "COMMUNITY_ITEM_NOT_FOUND");

  const approvedPost = await store.moderate(moderator, "post", post.id, "approve", "The discussion is relevant, respectful and does not expose private information.");
  assert.equal(approvedPost.status, "published");
  assert.equal((await store.listFeed()).length, 1);

  const pendingComment = await store.createComment(member, post.id, { body: "We now review the short-dated list every Monday." });
  assert.equal(pendingComment.status, "pending_review");
  assert.equal((await store.listComments(owner, post.id)).length, 0);
  assert.equal((await store.listComments(member, post.id)).length, 1);
  const approvedComment = await store.moderate(moderator, "comment", pendingComment.id, "approve", "The reply is relevant and constructive.");
  assert.equal(approvedComment.status, "published");
  assert.equal((await store.listComments(owner, post.id)).length, 1);
  assert.equal("ownerUid" in (await store.listFeed())[0]!, false);
  const commentReport = await store.createReport(owner, {
    targetType: "comment", targetId: pendingComment.id, reason: "privacy", details: "A personal detail appears in this reply and needs review.",
  });
  await store.resolveReport(moderator, commentReport.id, "action_taken", "The reported personal detail was confirmed and the reply was hidden.");
  assert.equal((await adminDb.collection("upshift_community_comments").doc(pendingComment.id).get()).data()?.status, "hidden");
  assert.equal((await store.listComments(owner, post.id)).length, 0);
  const withdrawable = await store.createComment(member, post.id, { body: "This reply will be withdrawn by its author." });
  const withdrawn = await store.withdrawComment(member, withdrawable.id);
  assert.equal(withdrawn.status, "withdrawn");
  assert.equal((await store.listComments(owner, post.id)).length, 0);

  const report = await store.createReport(member, {
    targetType: "post", targetId: post.id, reason: "misinformation", details: "Please verify the factual claim in the second paragraph.",
  });
  await assert.rejects(() => store.createReport(member, {
    targetType: "post", targetId: post.id, reason: "misinformation", details: "A duplicate report.",
  }), (error: unknown) => error instanceof CommunityStoreError && error.code === "COMMUNITY_REPORT_EXISTS");
  const queue = await store.moderationQueue();
  assert.equal(queue.reports.length, 1);
  assert.equal(queue.reports[0]?.id, report.id);
  const resolved = await store.resolveReport(moderator, report.id, "dismiss", "The report was reviewed and no policy breach was found.");
  assert.equal(resolved.status, "resolved");
  await assert.rejects(() => store.resolveReport(moderator, report.id, "dismiss", "This is a duplicate resolution."),
    (error: unknown) => error instanceof CommunityStoreError && error.code === "COMMUNITY_REPORT_RESOLVED");

  const initiallyHidden = await store.moderate(moderator, "post", post.id, "hide", "The content needs temporary review before it returns.");
  assert.equal(initiallyHidden.status, "hidden");
  assert.equal((await store.listFeed()).length, 0);
  const restored = await store.moderate(moderator, "post", post.id, "restore", "The temporary review is complete and the post may return.");
  assert.equal(restored.status, "published");
  const actionReport = await store.createReport(member, {
    targetType: "post", targetId: post.id, reason: "privacy", details: "A personal detail needs to be removed from this post.",
  });
  const actioned = await store.resolveReport(moderator, actionReport.id, "action_taken", "The reported privacy concern was confirmed and the post was hidden.");
  assert.equal(actioned.status, "resolved");
  assert.equal((await store.listFeed()).length, 0);
  const hidden = await adminDb.collection("upshift_community_posts").doc(post.id).get();
  assert.equal(hidden.data()?.status, "hidden");
  await assert.rejects(() => store.listComments(member, post.id),
    (error: unknown) => error instanceof CommunityStoreError && error.code === "COMMUNITY_ITEM_NOT_FOUND");
  await assert.rejects(() => store.withdrawPost(member, privateDraft.id),
    (error: unknown) => error instanceof CommunityStoreError && error.code === "COMMUNITY_ITEM_NOT_FOUND");
  assert.equal((await store.withdrawPost(owner, privateDraft.id)).status, "withdrawn");
});
