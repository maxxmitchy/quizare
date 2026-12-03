import { Router } from "express";
import { requireAuth } from "../middleware/require-auth.js";
import { adminDb } from "../firebase.js";
import { PeerReviewStore, PeerReviewStoreError } from "../repositories/peer-review-store.js";

export const peerReviewsRouter = Router();
peerReviewsRouter.use(requireAuth);
const store = new PeerReviewStore(adminDb);
type Actor = NonNullable<Express.Request["firebaseUser"]>;
const uid = (req: import("express").Request) => (req.firebaseUser as Actor).uid;
const fail = (res: import("express").Response, status: number, code: string, message: string) =>
  res.status(status).json({ error: { code, message } });

peerReviewsRouter.post("/assignments", async (req, res, next) => {
  try {
    const { opportunityId, ...input } = req.body ?? {};
    if (typeof opportunityId !== "string") return fail(res, 400, "INVALID_OPPORTUNITY", "An opportunity ID is required.");
    const assignment = await store.create(uid(req), opportunityId, input);
    return res.status(201).json({ assignment });
  } catch (error) { return next(error); }
});

peerReviewsRouter.get("/reviewers", async (req, res, next) => {
  try {
    const handle = typeof req.query.handle === "string" ? req.query.handle : "";
    return res.status(200).json({ reviewer: await store.findReviewerByHandle(uid(req), handle) });
  } catch (error) { return next(error); }
});

peerReviewsRouter.get("/invitations", async (req, res, next) => {
  try { return res.status(200).json({ invitations: await store.listForReviewer(uid(req)) }); }
  catch (error) { return next(error); }
});

peerReviewsRouter.get("/opportunities/:opportunityId/assignments", async (req, res, next) => {
  try { return res.status(200).json({ assignments: await store.listForOwner(uid(req), req.params.opportunityId) }); }
  catch (error) { return next(error); }
});

peerReviewsRouter.get("/opportunities/:opportunityId/submissions", async (req, res, next) => {
  try { return res.status(200).json({ submissions: await store.listSubmissionsForOwner(uid(req), req.params.opportunityId) }); }
  catch (error) { return next(error); }
});

peerReviewsRouter.get("/:assignmentId/artifact", async (req, res, next) => {
  try { return res.status(200).json(await store.getArtifactForReviewer(uid(req), req.params.assignmentId)); }
  catch (error) { return next(error); }
});

peerReviewsRouter.post("/:assignmentId/accept", async (req, res, next) => {
  try { return res.status(200).json({ assignment: await store.transition(uid(req), req.params.assignmentId, "accept") }); }
  catch (error) { return next(error); }
});

peerReviewsRouter.post("/:assignmentId/decline", async (req, res, next) => {
  try { return res.status(200).json({ assignment: await store.transition(uid(req), req.params.assignmentId, "decline") }); }
  catch (error) { return next(error); }
});

peerReviewsRouter.post("/:assignmentId/revoke", async (req, res, next) => {
  try { return res.status(200).json({ assignment: await store.transition(uid(req), req.params.assignmentId, "revoke") }); }
  catch (error) { return next(error); }
});

peerReviewsRouter.post("/:assignmentId/submission", async (req, res, next) => {
  try { return res.status(201).json({ submission: await store.submit(uid(req), req.params.assignmentId, req.body) }); }
  catch (error) { return next(error); }
});

peerReviewsRouter.use((error: unknown, _req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) => {
  if (error instanceof PeerReviewStoreError) {
    return fail(res, error.status, error.code, error.message);
  }
  return next(error);
});
