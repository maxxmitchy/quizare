import { Router } from "express";
import { FieldValue } from "firebase-admin/firestore";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import { adminDb } from "../firebase.js";

export const communityRouter = Router();
communityRouter.use(requireAuth, requireVerifiedEmail);

const fail = (res: import("express").Response, status: number, code: string, message: string) =>
  res.status(status).json({ error: { code, message } });
const clean = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";
const isAdmin = (user: NonNullable<Express.Request["firebaseUser"]>) =>
  user.admin === true || (Array.isArray(user.roles) && user.roles.includes("ADMIN"));
const profileName = async (uid: string, fallback: string) => {
  const snapshot = await adminDb.collection("users").doc(uid).get();
  return String(snapshot.data()?.displayName ?? fallback ?? "QUIZARE member").slice(0, 80);
};

communityRouter.get("/discussions", async (_req, res, next) => {
  try {
    const [threads, comments, follows] = await Promise.all([
      adminDb.collection("discussions").orderBy("createdAt", "desc").limit(100).get(),
      adminDb.collection("discussion_comments").orderBy("createdAt", "desc").limit(500).get(),
      adminDb.collection("discussion_follows").where("userId", "==", _req.firebaseUser!.uid).limit(500).get(),
    ]);
    return res.json({
      discussions: threads.docs.map((doc) => ({ ...doc.data(), id: doc.id, createdAtMs: doc.data().createdAt?.toMillis?.() ?? 0 })),
      comments: comments.docs.slice().reverse().map((doc) => ({ ...doc.data(), id: doc.id, createdAtMs: doc.data().createdAt?.toMillis?.() ?? 0 })),
      followedDiscussionIds: follows.docs.map((doc) => String(doc.data().discussionId)),
    });
  } catch (error) { next(error); }
});

communityRouter.post("/discussions", async (req, res, next) => {
  try {
    const user = req.firebaseUser!;
    const title = clean(req.body?.title, 160);
    const body = clean(req.body?.body, 4000);
    const categoryId = clean(req.body?.categoryId, 100);
    const scope = req.body?.scope === "QUIZ" ? "QUIZ" : "CATEGORY";
    const quizId = clean(req.body?.quizId, 100);
    if (title.length < 4 || body.length < 10 || !categoryId || (scope === "QUIZ" && !quizId)) {
      return fail(res, 400, "INVALID_DISCUSSION", "Provide a title, a meaningful discussion body, and a valid category or quiz.");
    }
    if (scope === "QUIZ") {
      const quiz = await adminDb.collection("quizzes").doc(quizId).get();
      if (!quiz.exists || quiz.data()?.visibility !== "PUBLIC" && quiz.data()?.creatorId !== user.uid && quiz.data()?.reviewerId !== user.uid && quiz.data()?.moderatorId !== user.uid && !isAdmin(user)) {
        return fail(res, 404, "QUIZ_NOT_FOUND", "The competition is unavailable for discussion.");
      }
    }
    const category = await adminDb.collection("categories").doc(categoryId).get();
    if (!category.exists || category.data()?.moderationStatus !== "APPROVED") return fail(res, 400, "INVALID_CATEGORY", "Choose an approved category.");
    const ref = adminDb.collection("discussions").doc();
    const authorName = await profileName(user.uid, user.name ?? "");
    const now = Date.now();
    const batch = adminDb.batch();
    batch.create(ref, {
      id: ref.id, scope, ...(scope === "QUIZ" ? { quizId } : {}), categoryId,
      categoryName: String(category.data()?.name ?? "General"), title, body,
      authorId: user.uid, authorName, isPinned: false, isAnnouncement: false,
      followersCount: 0, createdAt: FieldValue.serverTimestamp(), createdAtMs: now,
    });
    batch.create(adminDb.collection("audit_logs").doc(), {
      actorId: user.uid, actorName: authorName, action: "DISCUSSION_CREATED", targetId: ref.id,
      summary: `Published discussion: ${title}`, createdAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();
    return res.status(201).json({ discussion: { id: ref.id, scope, ...(scope === "QUIZ" ? { quizId } : {}), categoryId, categoryName: String(category.data()?.name ?? "General"), title, body, authorId: user.uid, authorName, isPinned: false, isAnnouncement: false, followersCount: 0, createdAtMs: now } });
  } catch (error) { next(error); }
});

communityRouter.post("/discussions/:discussionId/comments", async (req, res, next) => {
  try {
    const user = req.firebaseUser!;
    const discussionId = String(req.params.discussionId ?? "");
    const body = clean(req.body?.body, 2000);
    if (body.length < 1) return fail(res, 400, "INVALID_COMMENT", "Write a reply before submitting.");
    const threadRef = adminDb.collection("discussions").doc(discussionId);
    const thread = await threadRef.get();
    if (!thread.exists) return fail(res, 404, "DISCUSSION_NOT_FOUND", "Discussion not found.");
    const ref = adminDb.collection("discussion_comments").doc();
    const authorName = await profileName(user.uid, user.name ?? "");
    const createdAtMs = Date.now();
    await ref.create({ id: ref.id, discussionId, authorId: user.uid, authorName, body, createdAt: FieldValue.serverTimestamp(), createdAtMs });
    return res.status(201).json({ comment: { id: ref.id, discussionId, authorId: user.uid, authorName, body, createdAtMs } });
  } catch (error) { next(error); }
});

communityRouter.post("/discussions/:discussionId/follow", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const discussionId = String(req.params.discussionId ?? "");
    const threadRef = adminDb.collection("discussions").doc(discussionId);
    const followRef = adminDb.collection("discussion_follows").doc(`${uid}_${discussionId}`);
    const following = await adminDb.runTransaction(async (tx) => {
      const [thread, follow] = await Promise.all([tx.get(threadRef), tx.get(followRef)]);
      if (!thread.exists) throw Object.assign(new Error("Discussion not found."), { status: 404, code: "DISCUSSION_NOT_FOUND" });
      if (follow.exists) {
        tx.delete(followRef);
        tx.update(threadRef, { followersCount: FieldValue.increment(-1) });
        return false;
      }
      tx.create(followRef, { userId: uid, discussionId, createdAt: FieldValue.serverTimestamp() });
      tx.update(threadRef, { followersCount: FieldValue.increment(1) });
      return true;
    });
    const fresh = await threadRef.get();
    return res.json({ following, followersCount: Math.max(0, Number(fresh.data()?.followersCount ?? 0)) });
  } catch (error) { next(error); }
});

communityRouter.post("/reports", async (req, res, next) => {
  try {
    const user = req.firebaseUser!;
    const targetType = req.body?.targetType;
    const targetId = clean(req.body?.targetId, 120);
    const targetLabel = clean(req.body?.targetLabel, 160);
    const reason = clean(req.body?.reason, 600);
    if (!["DISCUSSION", "COMMENT", "QUIZ", "FAIRPLAY_APPEAL"].includes(targetType) || !targetId || reason.length < 5) {
      return fail(res, 400, "INVALID_REPORT", "Choose a valid item and provide a reason of at least five characters.");
    }
    const collection = targetType === "DISCUSSION" ? "discussions" : targetType === "COMMENT" ? "discussion_comments" : targetType === "QUIZ" ? "quizzes" : "fairplay_cases";
    const target = await adminDb.collection(collection).doc(targetId).get();
    if (!target.exists) return fail(res, 404, "REPORT_TARGET_NOT_FOUND", "The item you are reporting could not be found.");
    const ref = adminDb.collection("reports").doc();
    const reporterName = await profileName(user.uid, user.name ?? "");
    const batch = adminDb.batch();
    batch.create(ref, { id: ref.id, targetType, targetId, targetLabel: targetLabel || String(target.data()?.title ?? target.data()?.body ?? targetId).slice(0, 160), reporterId: user.uid, reporterName, reason, status: "OPEN", createdAt: FieldValue.serverTimestamp(), createdAtMs: Date.now() });
    batch.create(adminDb.collection("audit_logs").doc(), { actorId: user.uid, actorName: reporterName, action: "REPORT_SUBMITTED", targetId: ref.id, summary: `Submitted a report for ${targetType.toLowerCase()} content.`, createdAt: FieldValue.serverTimestamp() });
    await batch.commit();
    return res.status(201).json({ message: "Report submitted for moderation review.", reportId: ref.id });
  } catch (error) { next(error); }
});

communityRouter.get("/reports/mine", async (req, res, next) => {
  try {
    const snapshot = await adminDb.collection("reports").where("reporterId", "==", req.firebaseUser!.uid).limit(100).get();
    return res.json({ reports: snapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id, createdAtMs: doc.data().createdAt?.toMillis?.() ?? 0 })) });
  } catch (error) { next(error); }
});

communityRouter.get("/reports", async (req, res, next) => {
  try {
    if (!isAdmin(req.firebaseUser!)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required.");
    const snapshot = await adminDb.collection("reports").orderBy("createdAt", "desc").limit(200).get();
    return res.json({ reports: snapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id, createdAtMs: doc.data().createdAt?.toMillis?.() ?? 0 })) });
  } catch (error) { next(error); }
});

communityRouter.patch("/reports/:reportId", async (req, res, next) => {
  try {
    const user = req.firebaseUser!;
    if (!isAdmin(user)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required.");
    const reportId = String(req.params.reportId ?? "");
    const status = req.body?.status;
    const note = clean(req.body?.note, 600);
    if (!["UNDER_REVIEW", "RESOLVED", "DISMISSED"].includes(status)) return fail(res, 400, "INVALID_REPORT_STATUS", "Choose a valid report status.");
    const ref = adminDb.collection("reports").doc(reportId);
    await adminDb.runTransaction(async (tx) => {
      const report = await tx.get(ref);
      if (!report.exists) throw Object.assign(new Error("Report not found."), { status: 404, code: "REPORT_NOT_FOUND" });
      tx.update(ref, { status, reviewedBy: user.uid, reviewNote: note, reviewedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      tx.create(adminDb.collection("audit_logs").doc(), { actorId: user.uid, actorName: String(user.name ?? "Administrator"), action: `REPORT_${status}`, targetId: reportId, summary: `Report status changed to ${status}.${note ? ` ${note}` : ""}`, createdAt: FieldValue.serverTimestamp() });
    });
    return res.json({ message: `Report marked ${status.toLowerCase()}.`, status });
  } catch (error) { next(error); }
});
