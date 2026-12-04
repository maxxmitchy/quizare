import { Router } from "express";
import { requireAuth } from "../middleware/require-auth.js";
import { adminDb } from "../firebase.js";
import { CommunityStore, CommunityStoreError } from "../repositories/community-store.js";

export const communityRouter = Router();
communityRouter.use(requireAuth);
const store = new CommunityStore(adminDb);
const uid = (req: import("express").Request) => req.firebaseUser!.uid;
const fail = (res: import("express").Response, status: number, code: string, message: string) => res.status(status).json({ error: { code, message } });
const isModerator = (req: import("express").Request) => {
  const roles = req.firebaseUser?.roles;
  return req.firebaseUser?.admin === true || (Array.isArray(roles) && (roles.includes("MODERATOR") || roles.includes("ADMIN")));
};
const requireModerator = (req: import("express").Request, res: import("express").Response) => {
  if (isModerator(req)) return true;
  fail(res, 403, "COMMUNITY_MODERATOR_REQUIRED", "A community moderator role is required for this action.");
  return false;
};

communityRouter.get("/feed", async (_req, res, next) => {
  try { return res.status(200).json({ posts: await store.listFeed() }); } catch (error) { return next(error); }
});
communityRouter.get("/mine", async (req, res, next) => {
  try { return res.status(200).json({ posts: await store.listMine(uid(req)) }); } catch (error) { return next(error); }
});
communityRouter.post("/posts", async (req, res, next) => {
  try { return res.status(201).json({ post: await store.createPost(uid(req), req.body) }); } catch (error) { return next(error); }
});
communityRouter.post("/posts/:postId/comments", async (req, res, next) => {
  try { return res.status(201).json({ comment: await store.createComment(uid(req), req.params.postId, req.body) }); } catch (error) { return next(error); }
});
communityRouter.get("/posts/:postId/comments", async (req, res, next) => {
  try { return res.status(200).json({ comments: await store.listComments(uid(req), req.params.postId) }); } catch (error) { return next(error); }
});
communityRouter.post("/comments/:commentId/withdraw", async (req, res, next) => {
  try { return res.status(200).json({ comment: await store.withdrawComment(uid(req), req.params.commentId) }); } catch (error) { return next(error); }
});
communityRouter.post("/posts/:postId/withdraw", async (req, res, next) => {
  try { return res.status(200).json({ post: await store.withdrawPost(uid(req), req.params.postId) }); } catch (error) { return next(error); }
});
communityRouter.post("/reports", async (req, res, next) => {
  try { return res.status(201).json({ report: await store.createReport(uid(req), req.body) }); } catch (error) { return next(error); }
});
communityRouter.get("/moderation/queue", async (req, res, next) => {
  if (!requireModerator(req, res)) return;
  try { return res.status(200).json(await store.moderationQueue()); } catch (error) { return next(error); }
});
communityRouter.post("/moderation/:targetType/:targetId", async (req, res, next) => {
  if (!requireModerator(req, res)) return;
  try {
    const targetType = req.params.targetType;
    if (targetType !== "post" && targetType !== "comment") return fail(res, 400, "INVALID_MODERATION_TARGET", "Choose a post or comment.");
    return res.status(200).json({ item: await store.moderate(uid(req), targetType, req.params.targetId, req.body?.action, req.body?.reason) });
  } catch (error) { return next(error); }
});
communityRouter.post("/moderation/reports/:reportId/resolve", async (req, res, next) => {
  if (!requireModerator(req, res)) return;
  try { return res.status(200).json({ report: await store.resolveReport(uid(req), req.params.reportId, req.body?.decision, req.body?.note) }); }
  catch (error) { return next(error); }
});
communityRouter.use((error: unknown, _req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) => {
  if (error instanceof CommunityStoreError) return fail(res, error.status, error.code, error.message);
  return next(error);
});
