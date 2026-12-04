import { randomUUID } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import {
  validateCommunityCommentInput, validateCommunityPostInput, validateCommunityReportInput,
  type CommunityComment, type CommunityCommentPublic, type CommunityModerationAction, type CommunityPost, type CommunityPostPublic, type CommunityReport,
  type CommunityReportDecision, type CommunityTargetType,
} from "../domain/community.js";

const POSTS = "upshift_community_posts";
const COMMENTS = "upshift_community_comments";
const REPORTS = "upshift_community_reports";
const EVENTS = "upshift_community_moderation_events";

export class CommunityStoreError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) { super(message); this.name = "CommunityStoreError"; }
}
const assertUid = (uid: string) => { if (typeof uid !== "string" || !uid.trim() || uid.length > 128) throw new CommunityStoreError("A valid account is required.", "INVALID_ACTOR", 401); };
const assertId = (id: string) => { if (typeof id !== "string" || !/^[A-Za-z0-9_-]{10,128}$/.test(id)) throw new CommunityStoreError("The community item identifier is invalid.", "INVALID_COMMUNITY_ID", 400); };
const notFound = () => new CommunityStoreError("Community item not found.", "COMMUNITY_ITEM_NOT_FOUND", 404);
const eventId = () => randomUUID().replace(/-/g, "");

export class CommunityStore {
  constructor(private readonly db: Firestore, private readonly now: () => number = Date.now) {}

  private async author(uid: string): Promise<{ handle: string; displayName: string }> {
    const profile = await this.db.collection("users").doc(uid).get();
    const data = profile.data();
    if (!profile.exists || data?.uid !== uid || data.suspended === true || typeof data.handle !== "string" || !/^[a-zA-Z0-9_]{2,40}$/.test(data.handle)) {
      throw new CommunityStoreError("Your member profile must have an active public handle before posting.", "COMMUNITY_PROFILE_REQUIRED", 409);
    }
    return { handle: data.handle, displayName: typeof data.displayName === "string" ? data.displayName.slice(0, 80) : "QUIZARE member" };
  }

  async createPost(uid: string, input: unknown): Promise<CommunityPost> {
    assertUid(uid);
    const valid = validateCommunityPostInput(input);
    if (!valid.ok) throw new CommunityStoreError(valid.message, "INVALID_COMMUNITY_POST", 400);
    const author = await this.author(uid), now = this.now(), id = eventId();
    const post: CommunityPost = {
      id, ownerUid: uid, authorHandle: author.handle, authorDisplayName: author.displayName, ...valid.value,
      status: valid.value.visibility === "private" ? "draft" : "pending_review",
      createdAtMs: now, updatedAtMs: now, moderation: null,
    };
    await this.db.collection(POSTS).doc(id).create(post);
    return post;
  }

  async listFeed(): Promise<CommunityPostPublic[]> {
    const rows = await this.db.collection(POSTS).where("status", "==", "published").limit(100).get();
    return rows.docs.map((doc) => doc.data() as CommunityPost)
      .filter((post) => post.visibility === "members")
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .map(({ ownerUid: _ownerUid, moderation: _moderation, ...post }) => post);
  }

  async listMine(uid: string): Promise<CommunityPost[]> {
    assertUid(uid);
    const rows = await this.db.collection(POSTS).where("ownerUid", "==", uid).limit(51).get();
    if (rows.size > 50) throw new CommunityStoreError("Your discussion history exceeds its safe live-read limit.", "COMMUNITY_LIMIT_EXCEEDED", 409);
    return rows.docs.map((doc) => doc.data() as CommunityPost).sort((a, b) => b.createdAtMs - a.createdAtMs);
  }

  async createComment(uid: string, postId: string, input: unknown): Promise<CommunityComment> {
    assertUid(uid); assertId(postId);
    const valid = validateCommunityCommentInput(input);
    if (!valid.ok) throw new CommunityStoreError(valid.message, "INVALID_COMMUNITY_COMMENT", 400);
    const author = await this.author(uid), postRef = this.db.collection(POSTS).doc(postId), id = eventId(), now = this.now();
    return this.db.runTransaction(async (tx) => {
      const post = await tx.get(postRef), data = post.data() as CommunityPost | undefined;
      if (!post.exists || data?.status !== "published" || data.visibility !== "members") throw notFound();
      const comment: CommunityComment = {
        id, postId, ownerUid: uid, authorHandle: author.handle, authorDisplayName: author.displayName, ...valid.value,
        status: "pending_review", createdAtMs: now, updatedAtMs: now, moderation: null,
      };
      tx.create(this.db.collection(COMMENTS).doc(id), comment);
      return comment;
    });
  }

  async listComments(uid: string, postId: string): Promise<CommunityCommentPublic[]> {
    assertUid(uid); assertId(postId);
    const post = await this.db.collection(POSTS).doc(postId).get();
    if (!post.exists || post.data()?.status !== "published" || post.data()?.visibility !== "members") throw notFound();
    const rows = await this.db.collection(COMMENTS).where("postId", "==", postId).limit(100).get();
    return rows.docs.map((doc) => doc.data() as CommunityComment)
      .filter((comment) => comment.status === "published" || comment.ownerUid === uid)
      .sort((a, b) => a.createdAtMs - b.createdAtMs)
      .map(({ ownerUid, moderation: _moderation, ...comment }) => ({ ...comment, isOwn: ownerUid === uid }));
  }

  async createReport(uid: string, input: unknown): Promise<CommunityReport> {
    assertUid(uid);
    const valid = validateCommunityReportInput(input);
    if (!valid.ok) throw new CommunityStoreError(valid.message, "INVALID_COMMUNITY_REPORT", 400);
    const { targetType, targetId, reason, details } = valid.value;
    const target = await this.readPublishedTarget(targetType, targetId);
    if (target.ownerUid === uid) throw new CommunityStoreError("You cannot report your own content.", "SELF_REPORT_NOT_ALLOWED", 403);
    const existing = await this.db.collection(REPORTS).where("reporterUid", "==", uid).limit(201).get();
    if (existing.size > 200) throw new CommunityStoreError("Your report history exceeds its safe live-read limit.", "COMMUNITY_LIMIT_EXCEEDED", 409);
    if (existing.docs.some((doc) => { const item = doc.data() as CommunityReport; return item.targetType === targetType && item.targetId === targetId && item.status === "open"; })) {
      throw new CommunityStoreError("You already have an open report for this item.", "COMMUNITY_REPORT_EXISTS", 409);
    }
    const id = eventId(), now = this.now();
    const report: CommunityReport = { id, reporterUid: uid, targetType, targetId, postId: target.postId, reason, details, status: "open", createdAtMs: now, updatedAtMs: now, resolution: null };
    await this.db.collection(REPORTS).doc(id).create(report);
    return report;
  }

  private async readPublishedTarget(type: CommunityTargetType, id: string): Promise<{ ownerUid: string; postId: string }> {
    assertId(id);
    if (type === "post") {
      const snap = await this.db.collection(POSTS).doc(id).get(), post = snap.data() as CommunityPost | undefined;
      if (!snap.exists || post?.status !== "published" || post.visibility !== "members") throw notFound();
      return { ownerUid: post.ownerUid, postId: post.id };
    }
    const snap = await this.db.collection(COMMENTS).doc(id).get(), comment = snap.data() as CommunityComment | undefined;
    if (!snap.exists || comment?.status !== "published") throw notFound();
    const post = await this.db.collection(POSTS).doc(comment.postId).get();
    if (!post.exists || post.data()?.status !== "published" || post.data()?.visibility !== "members") throw notFound();
    return { ownerUid: comment.ownerUid, postId: comment.postId };
  }

  async moderationQueue(): Promise<{ posts: CommunityPost[]; comments: CommunityComment[]; reports: CommunityReport[] }> {
    const [posts, comments, reports] = await Promise.all([
      this.db.collection(POSTS).where("status", "in", ["pending_review", "hidden"]).limit(51).get(),
      this.db.collection(COMMENTS).where("status", "in", ["pending_review", "hidden"]).limit(51).get(),
      this.db.collection(REPORTS).where("status", "==", "open").limit(51).get(),
    ]);
    if (posts.size > 50 || comments.size > 50 || reports.size > 50) throw new CommunityStoreError("The moderation queue exceeds its safe live-read limit.", "COMMUNITY_QUEUE_LIMIT_EXCEEDED", 409);
    return {
      posts: posts.docs.map((doc) => doc.data() as CommunityPost).sort((a, b) => a.createdAtMs - b.createdAtMs),
      comments: comments.docs.map((doc) => doc.data() as CommunityComment).sort((a, b) => a.createdAtMs - b.createdAtMs),
      reports: reports.docs.map((doc) => doc.data() as CommunityReport).sort((a, b) => a.createdAtMs - b.createdAtMs),
    };
  }

  async moderate(uid: string, targetType: CommunityTargetType, targetId: string, action: CommunityModerationAction, reason: string): Promise<CommunityPost | CommunityComment> {
    assertUid(uid); assertId(targetId);
    if (!["approve", "hide", "restore"].includes(action) || typeof reason !== "string" || reason.trim().length < 5 || reason.trim().length > 500) {
      throw new CommunityStoreError("Choose a moderation action and provide a substantive reason.", "INVALID_MODERATION_DECISION", 400);
    }
    const collection = targetType === "post" ? POSTS : COMMENTS;
    const ref = this.db.collection(collection).doc(targetId), eventRef = this.db.collection(EVENTS).doc(eventId()), now = this.now();
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) throw notFound();
      const current = snapshot.data() as CommunityPost | CommunityComment;
      const nextStatus = action === "approve" ? "published" : action === "hide" ? "hidden" : "published";
      if (action === "approve" && current.status !== "pending_review") throw new CommunityStoreError("Only pending content can be approved.", "COMMUNITY_TRANSITION_INVALID", 409);
      if (action === "restore" && current.status !== "hidden") throw new CommunityStoreError("Only hidden content can be restored.", "COMMUNITY_TRANSITION_INVALID", 409);
      if (action === "hide" && current.status !== "published" && current.status !== "pending_review") throw new CommunityStoreError("This content cannot be hidden from its current state.", "COMMUNITY_TRANSITION_INVALID", 409);
      if (targetType === "post" && action === "approve" && (current as CommunityPost).visibility !== "members") throw new CommunityStoreError("Private drafts cannot be published by moderation.", "COMMUNITY_TRANSITION_INVALID", 409);
      const updated = { ...current, status: nextStatus, updatedAtMs: now, moderation: { actorUid: uid, action, reason: reason.trim(), decidedAtMs: now } };
      tx.set(ref, updated);
      tx.create(eventRef, { id: eventRef.id, actorUid: uid, targetType, targetId, postId: targetType === "post" ? targetId : (current as CommunityComment).postId, action, reason: reason.trim(), createdAtMs: now });
      return updated as CommunityPost | CommunityComment;
    });
  }

  async resolveReport(uid: string, reportId: string, decision: CommunityReportDecision, note: string): Promise<CommunityReport> {
    assertUid(uid); assertId(reportId);
    if (!["dismiss", "action_taken"].includes(decision) || typeof note !== "string" || note.trim().length < 5 || note.trim().length > 500) {
      throw new CommunityStoreError("Choose a report decision and provide a substantive note.", "INVALID_REPORT_RESOLUTION", 400);
    }
    const ref = this.db.collection(REPORTS).doc(reportId), eventRef = this.db.collection(EVENTS).doc(eventId()), now = this.now();
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref), current = snapshot.data() as CommunityReport | undefined;
      if (!snapshot.exists || !current) throw notFound();
      if (current.status !== "open") throw new CommunityStoreError("This report has already been resolved.", "COMMUNITY_REPORT_RESOLVED", 409);
      let targetEvent: Record<string, unknown> | undefined;
      if (decision === "action_taken") {
        const targetCollection = current.targetType === "post" ? POSTS : COMMENTS;
        const targetRef = this.db.collection(targetCollection).doc(current.targetId);
        const targetSnapshot = await tx.get(targetRef);
        if (!targetSnapshot.exists) throw notFound();
        const target = targetSnapshot.data() as CommunityPost | CommunityComment;
        if (target.status === "published" || target.status === "pending_review") {
          const hidden = {
            ...target, status: "hidden", updatedAtMs: now,
            moderation: { actorUid: uid, action: "hide" as const, reason: note.trim(), decidedAtMs: now },
          };
          tx.set(targetRef, hidden);
          targetEvent = {
            id: eventId(), actorUid: uid, targetType: current.targetType,
            targetId: current.targetId, postId: current.postId,
            action: "hide", reason: note.trim(), createdAtMs: now,
          };
        } else if (target.status !== "hidden") {
          throw new CommunityStoreError("The reported content is no longer eligible for a moderation action.", "COMMUNITY_TRANSITION_INVALID", 409);
        }
      }
      const updated: CommunityReport = { ...current, status: "resolved", updatedAtMs: now, resolution: { actorUid: uid, decision, note: note.trim(), decidedAtMs: now } };
      tx.set(ref, updated);
      tx.create(eventRef, { id: eventRef.id, actorUid: uid, targetType: "report", targetId: reportId, postId: current.postId, action: decision, reason: note.trim(), createdAtMs: now });
      if (targetEvent) tx.create(this.db.collection(EVENTS).doc(String(targetEvent.id)), targetEvent);
      return updated;
    });
  }

  async withdrawComment(uid: string, commentId: string): Promise<CommunityComment> {
    assertUid(uid); assertId(commentId);
    const ref = this.db.collection(COMMENTS).doc(commentId), now = this.now();
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref), current = snap.data() as CommunityComment | undefined;
      if (!snap.exists || !current || current.ownerUid !== uid) throw notFound();
      if (current.status === "withdrawn") return current;
      if (current.status === "hidden") throw new CommunityStoreError("Hidden replies must be reviewed before withdrawal.", "COMMUNITY_TRANSITION_INVALID", 409);
      const updated = { ...current, status: "withdrawn" as const, updatedAtMs: now };
      tx.set(ref, updated);
      return updated;
    });
  }

  async withdrawPost(uid: string, postId: string): Promise<CommunityPost> {
    assertUid(uid); assertId(postId);
    const ref = this.db.collection(POSTS).doc(postId), now = this.now();
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref), current = snap.data() as CommunityPost | undefined;
      if (!snap.exists || !current || current.ownerUid !== uid) throw notFound();
      if (current.status === "withdrawn") return current;
      if (current.status === "hidden") throw new CommunityStoreError("Hidden content must be reviewed before withdrawal.", "COMMUNITY_TRANSITION_INVALID", 409);
      const updated = { ...current, status: "withdrawn" as const, updatedAtMs: now };
      tx.set(ref, updated);
      return updated;
    });
  }
}
