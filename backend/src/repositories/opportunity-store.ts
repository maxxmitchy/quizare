import { randomUUID } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import type {
  ArtifactReviewInput, ArtifactReview, MarketFeedbackInput, MarketFeedback,
  MarketTestInput, MarketTest, OpportunityBrief, OpportunityBriefInput,
  OpportunityEvidence, OpportunityWorkspace, OfferVersion, OfferVersionInput,
  ResearchEvidence, ResearchEvidenceInput, SampleArtifact, SampleArtifactInput,
  OpportunityStatus,
} from "../domain/opportunity.js";

const COLLECTIONS = {
  opportunities: "upshift_opportunities",
  research: "upshift_research_evidence",
  offers: "upshift_offer_versions",
  artifacts: "upshift_sample_artifacts",
  reviews: "upshift_artifact_reviews",
  marketTests: "upshift_market_tests",
  feedback: "upshift_market_feedback",
} as const;

export class OpportunityStoreError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) {
    super(message);
    this.name = "OpportunityStoreError";
  }
}
const assertUid = (uid: string) => {
  if (typeof uid !== "string" || uid.trim().length < 1 || uid.length > 128) {
    throw new OpportunityStoreError("A valid authenticated account is required.", "INVALID_ACTOR", 401);
  }
};
const assertId = (id: string, label: string) => {
  if (typeof id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id)) {
    throw new OpportunityStoreError("The " + label + " identifier is invalid.", "INVALID_RESOURCE_ID", 400);
  }
};
const asData = <T>(data: FirebaseFirestore.DocumentData): T => data as T;

export class OpportunityStore {
  constructor(private readonly db: Firestore, private readonly now: () => number = Date.now) {}

  private async ownedOpportunity(uid: string, opportunityId: string): Promise<OpportunityBrief> {
    assertUid(uid); assertId(opportunityId, "opportunity");
    const snapshot = await this.db.collection(COLLECTIONS.opportunities).doc(opportunityId).get();
    if (!snapshot.exists || snapshot.data()?.uid !== uid) {
      throw new OpportunityStoreError("Opportunity not found.", "OPPORTUNITY_NOT_FOUND", 404);
    }
    return asData<OpportunityBrief>(snapshot.data()!);
  }

  private async ownedOffer(uid: string, opportunityId: string, offerVersionId: string): Promise<OfferVersion> {
    assertId(offerVersionId, "offer version");
    const snapshot = await this.db.collection(COLLECTIONS.offers).doc(offerVersionId).get();
    const value = snapshot.exists ? snapshot.data() : undefined;
    if (!value || value.uid !== uid || value.opportunityId !== opportunityId) {
      throw new OpportunityStoreError("Offer version not found.", "OFFER_VERSION_NOT_FOUND", 404);
    }
    return asData<OfferVersion>(value);
  }

  private async ownedRecords<T>(collection: string, uid: string, opportunityId: string): Promise<T[]> {
    const snapshot = await this.db.collection(collection).where("uid", "==", uid).limit(201).get();
    if (snapshot.size > 200) {
      throw new OpportunityStoreError("This workspace contains more records than the current bounded view can load.", "WORKSPACE_LIMIT_EXCEEDED", 409);
    }
    return snapshot.docs.map((doc) => asData<T>(doc.data())).filter((record) =>
      (record as { opportunityId?: string }).opportunityId === opportunityId);
  }

  private async ownedEvidenceReference(uid: string, opportunityId: string, resourceId: string): Promise<void> {
    assertId(resourceId, "evidence");
    const collections = [
      COLLECTIONS.research, COLLECTIONS.offers, COLLECTIONS.artifacts,
      COLLECTIONS.reviews, COLLECTIONS.marketTests, COLLECTIONS.feedback,
    ];
    const snapshots = await Promise.all(collections.map((name) => this.db.collection(name).doc(resourceId).get()));
    const owned = snapshots.some((snapshot) => {
      const value = snapshot.data();
      return snapshot.exists && value?.uid === uid && value?.opportunityId === opportunityId;
    });
    if (!owned) {
      throw new OpportunityStoreError("An evidence reference does not belong to this opportunity.", "EVIDENCE_REFERENCE_NOT_FOUND", 404);
    }
  }

  async list(uid: string): Promise<OpportunityBrief[]> {
    assertUid(uid);
    const snapshot = await this.db.collection(COLLECTIONS.opportunities).where("uid", "==", uid).limit(101).get();
    if (snapshot.size > 100) throw new OpportunityStoreError("Too many opportunities to load in one request.", "OPPORTUNITY_LIMIT_EXCEEDED", 409);
    return snapshot.docs.map((doc) => asData<OpportunityBrief>(doc.data()))
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  }

  async create(uid: string, input: OpportunityBriefInput): Promise<OpportunityBrief> {
    assertUid(uid);
    if (input.linkedGoalId) {
      const goal = await this.db.collection("advancement_goals").doc(input.linkedGoalId).get();
      if (!goal.exists || goal.data()?.uid !== uid) {
        throw new OpportunityStoreError("The linked advancement goal was not found.", "GOAL_NOT_FOUND", 404);
      }
    }
    const now = this.now(), id = randomUUID().replace(/-/g, "");
    const value: OpportunityBrief = { ...input, id, uid, status: "draft", createdAtMs: now, updatedAtMs: now };
    await this.db.collection(COLLECTIONS.opportunities).doc(id).create(value);
    return value;
  }

  async update(uid: string, opportunityId: string, input: OpportunityBriefInput): Promise<OpportunityBrief> {
    const current = await this.ownedOpportunity(uid, opportunityId);
    if (input.linkedGoalId) {
      const goal = await this.db.collection("advancement_goals").doc(input.linkedGoalId).get();
      if (!goal.exists || goal.data()?.uid !== uid) {
        throw new OpportunityStoreError("The linked advancement goal was not found.", "GOAL_NOT_FOUND", 404);
      }
    }
    const value: OpportunityBrief = { ...current, ...input, id: current.id, uid, status: current.status, createdAtMs: current.createdAtMs, updatedAtMs: this.now() };
    await this.db.collection(COLLECTIONS.opportunities).doc(opportunityId).set(value);
    return value;
  }

  async transition(uid: string, opportunityId: string, status: OpportunityStatus): Promise<OpportunityBrief> {
    const current = await this.ownedOpportunity(uid, opportunityId);
    if (status === "qualified") {
      const research = await this.ownedRecords<ResearchEvidence>(COLLECTIONS.research, uid, opportunityId);
      if (research.length === 0) {
        throw new OpportunityStoreError("Add at least one sourced research record before qualifying an opportunity.", "RESEARCH_EVIDENCE_REQUIRED", 409);
      }
    }
    const allowed: Record<OpportunityStatus, OpportunityStatus[]> = {
      draft: ["researching", "parked", "closed"],
      researching: ["qualified", "parked", "closed"],
      qualified: ["researching", "parked", "closed"],
      parked: ["researching", "closed"],
      closed: [],
    };
    const ref = this.db.collection(COLLECTIONS.opportunities).doc(opportunityId);
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      const data = snapshot.data();
      if (!data || data.uid !== uid) {
        throw new OpportunityStoreError("Opportunity not found.", "OPPORTUNITY_NOT_FOUND", 404);
      }
      const latest = asData<OpportunityBrief>(data);
      if (!Object.prototype.hasOwnProperty.call(allowed, latest.status)) {
        throw new OpportunityStoreError("The stored opportunity status is unknown; manual review is required.", "UNKNOWN_OPPORTUNITY_STATUS", 409);
      }
      if (latest.status !== status && !allowed[latest.status].includes(status)) {
        throw new OpportunityStoreError("That opportunity status transition is not allowed.", "INVALID_OPPORTUNITY_TRANSITION", 409);
      }
      if (latest.status === status) return latest;
      const next = { ...latest, status, updatedAtMs: this.now() };
      tx.update(ref, { status, updatedAtMs: next.updatedAtMs });
      return next;
    });
  }

  async addResearch(uid: string, opportunityId: string, input: ResearchEvidenceInput): Promise<ResearchEvidence> {
    await this.ownedOpportunity(uid, opportunityId);
    const value: ResearchEvidence = { ...input, id: randomUUID().replace(/-/g, ""), uid, opportunityId, createdAtMs: this.now() };
    await this.db.collection(COLLECTIONS.research).doc(value.id).create(value);
    return value;
  }

  async createOfferVersion(uid: string, opportunityId: string, input: OfferVersionInput): Promise<OfferVersion> {
    await this.ownedOpportunity(uid, opportunityId);
    await Promise.all(input.proofReferences.map((resourceId) => this.ownedEvidenceReference(uid, opportunityId, resourceId)));
    const collection = this.db.collection(COLLECTIONS.offers);
    const ref = collection.doc(randomUUID().replace(/-/g, ""));
    return this.db.runTransaction(async (tx) => {
      const existing = await tx.get(collection.where("uid", "==", uid).limit(501));
      if (existing.size >= 500) {
        throw new OpportunityStoreError("The offer version history has reached its bounded limit.", "OFFER_VERSION_LIMIT_EXCEEDED", 409);
      }
      const versions = existing.docs
        .map((doc) => doc.data())
        .filter((item) => item.opportunityId === opportunityId)
        .map((item) => Number(item.version))
        .filter((version) => Number.isSafeInteger(version) && version > 0);
      const value: OfferVersion = {
        ...input, id: ref.id, uid, opportunityId,
        version: Math.max(0, ...versions) + 1, createdAtMs: this.now(),
      };
      tx.create(ref, value);
      return value;
    });
  }

  async createArtifact(uid: string, opportunityId: string, input: SampleArtifactInput): Promise<SampleArtifact> {
    await this.ownedOpportunity(uid, opportunityId);
    await this.ownedOffer(uid, opportunityId, input.offerVersionId);
    await Promise.all(input.evidenceReferences.map((resourceId) => this.ownedEvidenceReference(uid, opportunityId, resourceId)));
    const now = this.now(), id = randomUUID().replace(/-/g, "");
    const value: SampleArtifact = { ...input, id, uid, opportunityId, reviewStatus: "not_reviewed", createdAtMs: now, updatedAtMs: now };
    await this.db.collection(COLLECTIONS.artifacts).doc(id).create(value);
    return value;
  }

  async reviewArtifact(uid: string, opportunityId: string, input: ArtifactReviewInput): Promise<ArtifactReview> {
    await this.ownedOpportunity(uid, opportunityId);
    await this.ownedOffer(uid, opportunityId, input.offerVersionId);
    const artifactRef = this.db.collection(COLLECTIONS.artifacts).doc(input.artifactId);
    const reviewRef = this.db.collection(COLLECTIONS.reviews).doc(randomUUID().replace(/-/g, ""));
    const now = this.now();
    return this.db.runTransaction(async (tx) => {
      const artifact = await tx.get(artifactRef);
      const data = artifact.data();
      if (!data || data.uid !== uid || data.opportunityId !== opportunityId || data.offerVersionId !== input.offerVersionId) {
        throw new OpportunityStoreError("Sample artifact not found.", "ARTIFACT_NOT_FOUND", 404);
      }
      const value: ArtifactReview = { ...input, id: reviewRef.id, uid, opportunityId, createdAtMs: now };
      tx.create(reviewRef, value);
      tx.update(artifactRef, { reviewStatus: input.decision, updatedAtMs: now });
      return value;
    });
  }

  async createMarketTest(uid: string, opportunityId: string, input: MarketTestInput): Promise<MarketTest> {
    await this.ownedOpportunity(uid, opportunityId);
    await this.ownedOffer(uid, opportunityId, input.offerVersionId);
    const now = this.now(), id = randomUUID().replace(/-/g, "");
    const value: MarketTest = { ...input, id, uid, opportunityId, status: "planned", createdAtMs: now, updatedAtMs: now };
    await this.db.collection(COLLECTIONS.marketTests).doc(id).create(value);
    return value;
  }

  async transitionMarketTest(uid: string, opportunityId: string, marketTestId: string, status: MarketTest["status"]): Promise<MarketTest> {
    await this.ownedOpportunity(uid, opportunityId); assertId(marketTestId, "market test");
    const ref = this.db.collection(COLLECTIONS.marketTests).doc(marketTestId);
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref), current = snapshot.data();
      if (!current || current.uid !== uid || current.opportunityId !== opportunityId) {
        throw new OpportunityStoreError("Market test not found.", "MARKET_TEST_NOT_FOUND", 404);
      }
      const allowed: Record<MarketTest["status"], MarketTest["status"][]> = {
        planned: ["in_progress", "cancelled"],
        in_progress: ["completed", "cancelled"],
        completed: [], cancelled: [],
      };
      if (!Object.prototype.hasOwnProperty.call(allowed, current.status)) {
        throw new OpportunityStoreError("The stored market-test status is unknown; manual review is required.", "UNKNOWN_MARKET_TEST_STATUS", 409);
      }
      if (current.status !== status && !allowed[current.status as MarketTest["status"]].includes(status)) {
        throw new OpportunityStoreError("That market test transition is not allowed.", "INVALID_MARKET_TEST_TRANSITION", 409);
      }
      const value = { ...current, status, updatedAtMs: this.now() } as MarketTest;
      tx.update(ref, { status, updatedAtMs: value.updatedAtMs });
      return value;
    });
  }

  async addFeedback(uid: string, opportunityId: string, marketTestId: string, input: MarketFeedbackInput): Promise<MarketFeedback> {
    await this.ownedOpportunity(uid, opportunityId); assertId(marketTestId, "market test");
    const test = await this.db.collection(COLLECTIONS.marketTests).doc(marketTestId).get();
    if (!test.exists || test.data()?.uid !== uid || test.data()?.opportunityId !== opportunityId) {
      throw new OpportunityStoreError("Market test not found.", "MARKET_TEST_NOT_FOUND", 404);
    }
    if (test.data()?.status !== "in_progress" && test.data()?.status !== "completed") {
      throw new OpportunityStoreError("Feedback can only be recorded for an active or completed market test.", "MARKET_TEST_NOT_FEEDBACKABLE", 409);
    }
    const id = randomUUID().replace(/-/g, "");
    const value: MarketFeedback = { ...input, id, uid, opportunityId, marketTestId, createdAtMs: this.now() };
    await this.db.collection(COLLECTIONS.feedback).doc(id).create(value);
    return value;
  }

  async workspace(uid: string, opportunityId: string): Promise<OpportunityWorkspace> {
    const opportunity = await this.ownedOpportunity(uid, opportunityId);
    const [research, offerVersions, artifacts, reviews, marketTests, feedback] = await Promise.all([
      this.ownedRecords<ResearchEvidence>(COLLECTIONS.research, uid, opportunityId),
      this.ownedRecords<OfferVersion>(COLLECTIONS.offers, uid, opportunityId),
      this.ownedRecords<SampleArtifact>(COLLECTIONS.artifacts, uid, opportunityId),
      this.ownedRecords<ArtifactReview>(COLLECTIONS.reviews, uid, opportunityId),
      this.ownedRecords<MarketTest>(COLLECTIONS.marketTests, uid, opportunityId),
      this.ownedRecords<MarketFeedback>(COLLECTIONS.feedback, uid, opportunityId),
    ]);
    const evidence: OpportunityEvidence[] = [
      ...research.map((item) => ({ sourceSystem: "upshift" as const, resourceType: "research" as const, resourceId: item.id, label: item.title, provenance: "system_recorded" as const, verification: "not_independently_verified" as const })),
      ...offerVersions.map((item) => ({ sourceSystem: "upshift" as const, resourceType: "offer_version" as const, resourceId: item.id, label: "Offer version " + item.version, provenance: "system_recorded" as const, verification: "not_independently_verified" as const })),
      ...artifacts.map((item) => ({ sourceSystem: "upshift" as const, resourceType: "sample_artifact" as const, resourceId: item.id, label: item.title, provenance: "system_recorded" as const, verification: "not_independently_verified" as const })),
      ...reviews.map((item) => ({ sourceSystem: "upshift" as const, resourceType: "artifact_review" as const, resourceId: item.id, label: "Artifact review: " + item.decision, provenance: "system_recorded" as const, verification: "not_independently_verified" as const })),
      ...marketTests.map((item) => ({ sourceSystem: "upshift" as const, resourceType: "market_test" as const, resourceId: item.id, label: "Market test: " + item.status, provenance: "system_recorded" as const, verification: "not_independently_verified" as const })),
      ...feedback.map((item) => ({ sourceSystem: "upshift" as const, resourceType: "market_feedback" as const, resourceId: item.id, label: "User-reported feedback: " + item.feedbackType, provenance: "user_reported" as const, verification: "not_independently_verified" as const })),
    ];
    return { opportunity, research, offerVersions, artifacts, reviews, marketTests, feedback, evidence };
  }
}
