import { randomUUID } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import {
  transitionPeerReview,
  validatePeerReviewAssignment,
  validatePeerReviewSubmission,
  type PeerReviewAssignment,
  type PeerReviewSubmission,
  type PeerReviewSubmissionInput,
} from "../domain/artifact-review.js";

const COLLECTION = "upshift_peer_review_assignments";
const SUBMISSIONS = "upshift_peer_review_submissions";

export class PeerReviewStoreError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) {
    super(message);
    this.name = "PeerReviewStoreError";
  }
}

type ArtifactSnapshot = {
  title: string;
  kind: string;
  summary: string;
  content: string;
  offerVersionId: string;
  versionCreatedAtMs: number;
};

type StoredAssignment = PeerReviewAssignment & {
  opportunityId: string;
  artifactSnapshot: ArtifactSnapshot;
};

const assertId = (value: string, label: string) => {
  if (typeof value !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(value)) {
    throw new PeerReviewStoreError(`The ${label} identifier is invalid.`, "INVALID_RESOURCE_ID", 400);
  }
};
const notFound = () => new PeerReviewStoreError("Peer review assignment not found.", "PEER_REVIEW_NOT_FOUND", 404);
const publicAssignment = (value: StoredAssignment) => {
  const { artifactSnapshot: _privateSnapshot, ...assignment } = value;
  return assignment;
};

export class PeerReviewStore {
  constructor(private readonly db: Firestore, private readonly now: () => number = Date.now) {}

  async create(ownerUid: string, opportunityId: string, input: unknown): Promise<PeerReviewAssignment> {
    assertId(ownerUid, "owner");
    assertId(opportunityId, "opportunity");
    const now = this.now();
    const validated = validatePeerReviewAssignment(input, ownerUid, now);
    if (!validated.ok) throw new PeerReviewStoreError(validated.message, "INVALID_PEER_REVIEW_ASSIGNMENT", 400);

    const assignmentId = randomUUID().replace(/-/g, "");
    const opportunityRef = this.db.collection("upshift_opportunities").doc(opportunityId);
    const artifactRef = this.db.collection("upshift_sample_artifacts").doc(validated.value.artifactId);
    const reviewerRef = this.db.collection("users").doc(validated.value.reviewerUid);
    const assignmentCollection = this.db.collection(COLLECTION);
    const assignmentRef = assignmentCollection.doc(assignmentId);

    return this.db.runTransaction(async (tx) => {
      const [opportunity, artifact, reviewer, existingAssignments] = await Promise.all([
        tx.get(opportunityRef), tx.get(artifactRef), tx.get(reviewerRef),
        tx.get(assignmentCollection.where("ownerUid", "==", ownerUid).limit(201)),
      ]);
      const opportunityData = opportunity.data();
      const artifactData = artifact.data();
      const reviewerData = reviewer.data();
      if (!opportunity.exists || opportunityData?.uid !== ownerUid) {
        throw new PeerReviewStoreError("Opportunity not found.", "OPPORTUNITY_NOT_FOUND", 404);
      }
      if (!artifact.exists || artifactData?.uid !== ownerUid || artifactData?.opportunityId !== opportunityId) {
        throw new PeerReviewStoreError("Sample artifact not found.", "ARTIFACT_NOT_FOUND", 404);
      }
      if (!reviewer.exists || reviewerData?.suspended === true || reviewerData?.uid !== validated.value.reviewerUid) {
        throw new PeerReviewStoreError("The invited reviewer account is unavailable.", "REVIEWER_NOT_AVAILABLE", 404);
      }
      if (existingAssignments.size > 200) {
        throw new PeerReviewStoreError("This opportunity has reached its peer review assignment limit.", "PEER_REVIEW_LIMIT_EXCEEDED", 409);
      }
      const activeForArtifact = existingAssignments.docs.map((doc) => doc.data() as StoredAssignment)
        .filter((item) => item.opportunityId === opportunityId && item.artifactId === validated.value.artifactId
          && (item.status === "invited" || item.status === "accepted") && item.expiresAtMs > now);
      if (activeForArtifact.some((item) => item.reviewerUid === validated.value.reviewerUid)) {
        throw new PeerReviewStoreError("This reviewer already has an active invitation for the artifact.", "PEER_REVIEW_INVITATION_EXISTS", 409);
      }
      if (activeForArtifact.length >= 5) {
        throw new PeerReviewStoreError("An artifact can have no more than five active independent reviewers.", "PEER_REVIEW_LIMIT_REACHED", 409);
      }
      if (artifactData.content !== undefined &&
          (typeof artifactData.content !== "string" || artifactData.content.length > 20000)) {
        throw new PeerReviewStoreError("The artifact cannot be safely shared for review.", "ARTIFACT_NOT_REVIEWABLE", 409);
      }
      const assignment: StoredAssignment = {
        ...validated.value,
        id: assignmentId,
        ownerUid,
        opportunityId,
        status: "invited",
        createdAtMs: now,
        updatedAtMs: now,
        artifactSnapshot: {
          title: String(artifactData.title ?? ""),
          kind: String(artifactData.kind ?? "other"),
          summary: String(artifactData.summary ?? ""),
          content: String(artifactData.content ?? ""),
          offerVersionId: String(artifactData.offerVersionId ?? ""),
          versionCreatedAtMs: Number(artifactData.createdAtMs ?? now),
        },
      };
      tx.create(assignmentRef, assignment);
      return publicAssignment(assignment);
    });
  }

  async findReviewerByHandle(ownerUid: string, handleInput: string): Promise<{ uid: string; handle: string; displayName: string }> {
    assertId(ownerUid, "owner");
    const handle = typeof handleInput === "string" ? handleInput.trim().replace(/^@/, "").toLowerCase() : "";
    if (!/^[a-zA-Z0-9_]{2,40}$/.test(handle)) {
      throw new PeerReviewStoreError("Enter a valid public handle.", "INVALID_REVIEWER_HANDLE", 400);
    }
    const matches = await this.db.collection("users").where("handle", "==", handle).limit(2).get();
    const profile = matches.docs[0]?.data();
    if (matches.size !== 1 || !profile || profile.uid === ownerUid || profile.suspended === true
      || typeof profile.uid !== "string") {
      throw new PeerReviewStoreError("No eligible reviewer was found for that handle.", "REVIEWER_NOT_AVAILABLE", 404);
    }
    return {
      uid: profile.uid,
      handle: String(profile.handle ?? handle),
      displayName: String(profile.displayName ?? "QUIZARE member"),
    };
  }

  async listForOwner(ownerUid: string, opportunityId: string): Promise<PeerReviewAssignment[]> {
    assertId(ownerUid, "owner");
    assertId(opportunityId, "opportunity");
    const opportunity = await this.db.collection("upshift_opportunities").doc(opportunityId).get();
    if (!opportunity.exists || opportunity.data()?.uid !== ownerUid) {
      throw new PeerReviewStoreError("Opportunity not found.", "OPPORTUNITY_NOT_FOUND", 404);
    }
    const rows = await this.db.collection(COLLECTION).where("ownerUid", "==", ownerUid).limit(201).get();
    if (rows.size > 200) throw new PeerReviewStoreError("Too many peer reviews to load.", "PEER_REVIEW_LIMIT_EXCEEDED", 409);
    return rows.docs.map((doc) => doc.data() as StoredAssignment)
      .filter((item) => item.opportunityId === opportunityId)
      .map(publicAssignment);
  }

  async listForReviewer(reviewerUid: string): Promise<PeerReviewAssignment[]> {
    assertId(reviewerUid, "reviewer");
    const rows = await this.db.collection(COLLECTION).where("reviewerUid", "==", reviewerUid).limit(101).get();
    if (rows.size > 100) throw new PeerReviewStoreError("Too many invitations to load.", "PEER_REVIEW_LIMIT_EXCEEDED", 409);
    return rows.docs.map((doc) => publicAssignment(doc.data() as StoredAssignment))
      .filter((item) => (item.status === "invited" || item.status === "accepted") && item.expiresAtMs > this.now())
      .sort((a, b) => a.expiresAtMs - b.expiresAtMs);
  }

  async getArtifactForReviewer(reviewerUid: string, assignmentId: string): Promise<{
    assignment: PeerReviewAssignment;
    artifact: ArtifactSnapshot;
  }> {
    assertId(reviewerUid, "reviewer");
    assertId(assignmentId, "assignment");
    const snapshot = await this.db.collection(COLLECTION).doc(assignmentId).get();
    const value = snapshot.data() as StoredAssignment | undefined;
    if (!value || value.reviewerUid !== reviewerUid) throw notFound();
    if (value.status !== "accepted" || value.expiresAtMs <= this.now()) {
      throw new PeerReviewStoreError("Accept a current invitation before accessing its artifact.", "PEER_REVIEW_ACCESS_NOT_GRANTED", 403);
    }
    return { assignment: publicAssignment(value), artifact: value.artifactSnapshot };
  }

  async transition(actorUid: string, assignmentId: string, action: "accept" | "decline" | "revoke"): Promise<PeerReviewAssignment> {
    assertId(actorUid, "actor");
    assertId(assignmentId, "assignment");
    const ref = this.db.collection(COLLECTION).doc(assignmentId);
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      const current = snapshot.data() as StoredAssignment | undefined;
      if (!current || (actorUid !== current.ownerUid && actorUid !== current.reviewerUid)) throw notFound();
      const result = transitionPeerReview(current, actorUid, action, this.now());
      if (!result.ok) throw new PeerReviewStoreError(result.message, "INVALID_PEER_REVIEW_TRANSITION", 409);
      const updated = { ...current, status: result.value, updatedAtMs: this.now() };
      tx.update(ref, { status: updated.status, updatedAtMs: updated.updatedAtMs });
      return publicAssignment(updated);
    });
  }

  async submit(reviewerUid: string, assignmentId: string, input: unknown): Promise<PeerReviewSubmission> {
    assertId(reviewerUid, "reviewer");
    assertId(assignmentId, "assignment");
    const validation = validatePeerReviewSubmission(input);
    if (!validation.ok) throw new PeerReviewStoreError(validation.message, "INVALID_PEER_REVIEW_SUBMISSION", 400);
    const ref = this.db.collection(COLLECTION).doc(assignmentId);
    const submissionRef = this.db.collection(SUBMISSIONS).doc(randomUUID().replace(/-/g, ""));
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      const current = snapshot.data() as StoredAssignment | undefined;
      if (!current || current.reviewerUid !== reviewerUid) throw notFound();
      const transition = transitionPeerReview(current, reviewerUid, "submit", this.now());
      if (!transition.ok) throw new PeerReviewStoreError(transition.message, "INVALID_PEER_REVIEW_TRANSITION", 409);
      const value: PeerReviewSubmission = {
        ...validation.value as PeerReviewSubmissionInput,
        id: submissionRef.id,
        assignmentId,
        artifactId: current.artifactId,
        ownerUid: current.ownerUid,
        reviewerUid,
        submittedAtMs: this.now(),
        provenance: "independent_reviewer",
      };
      tx.create(submissionRef, value);
      tx.update(ref, { status: "submitted", updatedAtMs: value.submittedAtMs });
      return value;
    });
  }

  async listSubmissionsForOwner(ownerUid: string, opportunityId: string): Promise<PeerReviewSubmission[]> {
    assertId(ownerUid, "owner");
    assertId(opportunityId, "opportunity");
    const opportunity = await this.db.collection("upshift_opportunities").doc(opportunityId).get();
    if (!opportunity.exists || opportunity.data()?.uid !== ownerUid) {
      throw new PeerReviewStoreError("Opportunity not found.", "OPPORTUNITY_NOT_FOUND", 404);
    }
    const assignments = await this.db.collection(COLLECTION).where("ownerUid", "==", ownerUid).limit(201).get();
    if (assignments.size > 200) throw new PeerReviewStoreError("Too many peer reviews to load.", "PEER_REVIEW_LIMIT_EXCEEDED", 409);
    const assignmentIds = assignments.docs.map((doc) => doc.data() as StoredAssignment)
      .filter((item) => item.opportunityId === opportunityId).map((item) => item.id);
    if (assignmentIds.length === 0) return [];
    const submissions = await this.db.collection(SUBMISSIONS)
      .where("ownerUid", "==", ownerUid).limit(200).get();
    return submissions.docs.map((doc) => doc.data() as PeerReviewSubmission)
      .filter((item) => assignmentIds.includes(item.assignmentId))
      .sort((a, b) => a.submittedAtMs - b.submittedAtMs);
  }
}
