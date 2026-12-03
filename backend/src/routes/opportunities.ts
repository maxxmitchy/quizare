import { Router } from "express";
import { requireAuth } from "../middleware/require-auth.js";
import {
  validateArtifactReview, validateMarketFeedback, validateMarketTest, validateOfferVersion,
  validateOpportunityBrief, validateOpportunityStatus, validateResearchEvidence, validateSampleArtifact,
  type MarketTest,
} from "../domain/opportunity.js";
import { adminDb } from "../firebase.js";
import { OpportunityStore } from "../repositories/opportunity-store.js";

export const opportunitiesRouter = Router();
opportunitiesRouter.use(requireAuth);
const store = new OpportunityStore(adminDb);
type Actor = NonNullable<Express.Request["firebaseUser"]>;
const actorUid = (user: Actor) => user.uid;
const fail = (res: import("express").Response, status: number, code: string, message: string) =>
  res.status(status).json({ error: { code, message } });
const MARKET_TEST_STATUSES = ["planned", "in_progress", "completed", "cancelled"] as const;

opportunitiesRouter.get("/", async (req, res, next) => {
  try { return res.status(200).json({ opportunities: await store.list(actorUid(req.firebaseUser!)) }); }
  catch (error) { return next(error); }
});
opportunitiesRouter.post("/", async (req, res, next) => {
  try {
    const validation = validateOpportunityBrief(req.body);
    if (!validation.ok) return fail(res, 400, "INVALID_OPPORTUNITY", validation.message);
    return res.status(201).json({ opportunity: await store.create(actorUid(req.firebaseUser!), validation.value) });
  } catch (error) { return next(error); }
});
opportunitiesRouter.get("/:opportunityId", async (req, res, next) => {
  try { return res.status(200).json({ workspace: await store.workspace(actorUid(req.firebaseUser!), req.params.opportunityId) }); }
  catch (error) { return next(error); }
});
opportunitiesRouter.put("/:opportunityId", async (req, res, next) => {
  try {
    const validation = validateOpportunityBrief(req.body);
    if (!validation.ok) return fail(res, 400, "INVALID_OPPORTUNITY", validation.message);
    return res.status(200).json({ opportunity: await store.update(actorUid(req.firebaseUser!), req.params.opportunityId, validation.value) });
  } catch (error) { return next(error); }
});
opportunitiesRouter.patch("/:opportunityId/status", async (req, res, next) => {
  try {
    const validation = validateOpportunityStatus(req.body?.status);
    if (!validation.ok) return fail(res, 400, "INVALID_OPPORTUNITY_STATUS", validation.message);
    return res.status(200).json({ opportunity: await store.transition(actorUid(req.firebaseUser!), req.params.opportunityId, validation.value) });
  } catch (error) { return next(error); }
});
opportunitiesRouter.post("/:opportunityId/research", async (req, res, next) => {
  try {
    const validation = validateResearchEvidence(req.body);
    if (!validation.ok) return fail(res, 400, "INVALID_RESEARCH_EVIDENCE", validation.message);
    return res.status(201).json({ research: await store.addResearch(actorUid(req.firebaseUser!), req.params.opportunityId, validation.value) });
  } catch (error) { return next(error); }
});
opportunitiesRouter.post("/:opportunityId/offers", async (req, res, next) => {
  try {
    const validation = validateOfferVersion(req.body);
    if (!validation.ok) return fail(res, 400, "INVALID_OFFER_VERSION", validation.message);
    return res.status(201).json({ offerVersion: await store.createOfferVersion(actorUid(req.firebaseUser!), req.params.opportunityId, validation.value) });
  } catch (error) { return next(error); }
});
opportunitiesRouter.post("/:opportunityId/artifacts", async (req, res, next) => {
  try {
    const validation = validateSampleArtifact(req.body);
    if (!validation.ok) return fail(res, 400, "INVALID_SAMPLE_ARTIFACT", validation.message);
    return res.status(201).json({ artifact: await store.createArtifact(actorUid(req.firebaseUser!), req.params.opportunityId, validation.value) });
  } catch (error) { return next(error); }
});
opportunitiesRouter.post("/:opportunityId/reviews", async (req, res, next) => {
  try {
    const validation = validateArtifactReview(req.body);
    if (!validation.ok) return fail(res, 400, "INVALID_ARTIFACT_REVIEW", validation.message);
    return res.status(201).json({ review: await store.reviewArtifact(actorUid(req.firebaseUser!), req.params.opportunityId, validation.value) });
  } catch (error) { return next(error); }
});
opportunitiesRouter.post("/:opportunityId/market-tests", async (req, res, next) => {
  try {
    const validation = validateMarketTest(req.body);
    if (!validation.ok) return fail(res, 400, "INVALID_MARKET_TEST", validation.message);
    return res.status(201).json({ marketTest: await store.createMarketTest(actorUid(req.firebaseUser!), req.params.opportunityId, validation.value) });
  } catch (error) { return next(error); }
});
opportunitiesRouter.patch("/:opportunityId/market-tests/:marketTestId/status", async (req, res, next) => {
  try {
    const status = req.body?.status;
    if (!MARKET_TEST_STATUSES.includes(status)) return fail(res, 400, "INVALID_MARKET_TEST_STATUS", "Market test status is invalid.");
    return res.status(200).json({ marketTest: await store.transitionMarketTest(actorUid(req.firebaseUser!), req.params.opportunityId, req.params.marketTestId, status as MarketTest["status"]) });
  } catch (error) { return next(error); }
});
opportunitiesRouter.post("/:opportunityId/market-tests/:marketTestId/feedback", async (req, res, next) => {
  try {
    const validation = validateMarketFeedback(req.body);
    if (!validation.ok) return fail(res, 400, "INVALID_MARKET_FEEDBACK", validation.message);
    return res.status(201).json({ feedback: await store.addFeedback(actorUid(req.firebaseUser!), req.params.opportunityId, req.params.marketTestId, validation.value) });
  } catch (error) { return next(error); }
});
