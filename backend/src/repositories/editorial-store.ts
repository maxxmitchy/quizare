import type { Firestore } from "firebase-admin/firestore";
import {
  createEditorialVersion,
  createEditorialWorkflow,
  hashEditorialContent,
  publishEditorialVersion,
  reviewEditorialVersion,
  submitEditorialVersion,
  updateEditorialDraft,
  type EditorialDecision,
  type EditorialVersion,
  type EditorialWorkflow,
} from "../domain/editorial-workflow.js";

const WORKFLOWS = "upshift_editorial_workflows";
const VERSIONS = "upshift_editorial_versions";
const PUBLISHED = "upshift_published_courses";
const EVENTS = "upshift_editorial_events";

export class EditorialStoreError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) {
    super(message);
    this.name = "EditorialStoreError";
  }
}

const assertActor = (uid: string) => {
  if (typeof uid !== "string" || !uid.trim() || uid.length > 128) {
    throw new EditorialStoreError("An authenticated account is required.", "EDITORIAL_ACTOR_REQUIRED", 401);
  }
};

export class EditorialStore {
  constructor(private readonly db: Firestore, private readonly now: () => number = Date.now) {}

  private event(actorUid: string, courseId: string, action: string, summary: string) {
    const ref = this.db.collection(EVENTS).doc();
    return {
      ref,
      data: { id: ref.id, actorUid, courseId, action, summary, createdAtMs: this.now() },
    };
  }

  async createDraft(editorUid: string, input: unknown): Promise<EditorialWorkflow> {
    assertActor(editorUid);
    const workflow = createEditorialWorkflow(input, editorUid, this.now());
    const ref = this.db.collection(WORKFLOWS).doc(workflow.courseId);
    const event = this.event(editorUid, workflow.courseId, "DRAFT_CREATED", "Created an editorial course draft.");
    await this.db.runTransaction(async (tx) => {
      const existing = await tx.get(ref);
      if (existing.exists) throw new EditorialStoreError("A workflow already exists for this course ID.", "EDITORIAL_COURSE_EXISTS", 409);
      tx.create(ref, workflow);
      tx.create(event.ref, event.data);
    });
    return workflow;
  }

  async getWorkflow(courseId: string): Promise<EditorialWorkflow | null> {
    const snapshot = await this.db.collection(WORKFLOWS).doc(courseId).get();
    return snapshot.exists ? snapshot.data() as EditorialWorkflow : null;
  }

  async listMine(editorUid: string): Promise<EditorialWorkflow[]> {
    assertActor(editorUid);
    const snapshot = await this.db.collection(WORKFLOWS).where("editorUid", "==", editorUid).limit(100).get();
    return snapshot.docs.map((doc) => doc.data() as EditorialWorkflow).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  }

  async listReviewQueue(): Promise<EditorialWorkflow[]> {
    const snapshot = await this.db.collection(WORKFLOWS).where("status", "==", "in_review").limit(100).get();
    return snapshot.docs.map((doc) => doc.data() as EditorialWorkflow).sort((a, b) => a.updatedAtMs - b.updatedAtMs);
  }

  async listPublishQueue(): Promise<EditorialWorkflow[]> {
    const snapshot = await this.db.collection(WORKFLOWS).where("status", "==", "approved").limit(100).get();
    return snapshot.docs.map((doc) => doc.data() as EditorialWorkflow).sort((a, b) => a.updatedAtMs - b.updatedAtMs);
  }

  async listVersions(courseId: string): Promise<EditorialVersion[]> {
    const snapshot = await this.db.collection(VERSIONS).where("courseId", "==", courseId).limit(100).get();
    return snapshot.docs.map((doc) => doc.data() as EditorialVersion).sort((a, b) => b.version - a.version);
  }

  async saveDraft(editorUid: string, courseId: string, input: unknown): Promise<EditorialWorkflow> {
    assertActor(editorUid);
    const ref = this.db.collection(WORKFLOWS).doc(courseId);
    const now = this.now();
    const event = this.event(editorUid, courseId, "DRAFT_UPDATED", "Updated the editorial course draft.");
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) throw new EditorialStoreError("The editorial workflow was not found.", "EDITORIAL_NOT_FOUND", 404);
      const updated = updateEditorialDraft(snapshot.data() as EditorialWorkflow, editorUid, input, now);
      tx.set(ref, updated);
      tx.create(event.ref, event.data);
      return updated;
    });
  }

  async submit(editorUid: string, courseId: string): Promise<{ workflow: EditorialWorkflow; version: EditorialVersion }> {
    assertActor(editorUid);
    const ref = this.db.collection(WORKFLOWS).doc(courseId);
    const now = this.now();
    const event = this.event(editorUid, courseId, "VERSION_SUBMITTED", "Submitted an immutable editorial snapshot for independent review.");
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) throw new EditorialStoreError("The editorial workflow was not found.", "EDITORIAL_NOT_FOUND", 404);
      const current = snapshot.data() as EditorialWorkflow;
      if (current.editorUid !== editorUid) throw new EditorialStoreError("Only the assigned editor may submit this course.", "EDITORIAL_EDITOR_REQUIRED", 403);
      const version = createEditorialVersion(current, editorUid, now);
      const workflow = submitEditorialVersion(current, version, now);
      const versionRef = this.db.collection(VERSIONS).doc(version.id);
      const existing = await tx.get(versionRef);
      if (existing.exists) throw new EditorialStoreError("This version already exists and cannot be overwritten.", "EDITORIAL_VERSION_EXISTS", 409);
      tx.create(versionRef, version);
      tx.set(ref, workflow);
      tx.create(event.ref, event.data);
      return { workflow, version };
    });
  }

  async review(reviewerUid: string, courseId: string, decision: EditorialDecision, note: string): Promise<EditorialWorkflow> {
    assertActor(reviewerUid);
    const ref = this.db.collection(WORKFLOWS).doc(courseId);
    const now = this.now();
    const event = this.event(reviewerUid, courseId, decision === "approve" ? "VERSION_APPROVED" : "CHANGES_REQUESTED", note);
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) throw new EditorialStoreError("The editorial workflow was not found.", "EDITORIAL_NOT_FOUND", 404);
      const current = snapshot.data() as EditorialWorkflow;
      if (!current.submittedVersionId) throw new EditorialStoreError("There is no submitted version to review.", "EDITORIAL_NOT_IN_REVIEW", 409);
      const versionRef = this.db.collection(VERSIONS).doc(current.submittedVersionId);
      const versionSnapshot = await tx.get(versionRef);
      if (!versionSnapshot.exists) throw new EditorialStoreError("The submitted content snapshot is missing.", "EDITORIAL_VERSION_MISSING", 503);
      const version = versionSnapshot.data() as EditorialVersion;
      if (version.contentHash !== hashEditorialContent(version.content)) {
        throw new EditorialStoreError("The submitted content snapshot failed its integrity check.", "EDITORIAL_VERSION_INTEGRITY_FAILED", 409);
      }
      const updated = reviewEditorialVersion(current, reviewerUid, decision, note, now);
      tx.update(versionRef, {
        status: decision === "approve" ? "approved" : "changes_requested",
        reviewerUid, reviewedAtMs: now, reviewNote: note.trim(),
      });
      tx.set(ref, updated);
      tx.create(event.ref, event.data);
      return updated;
    });
  }

  async publish(publisherUid: string, courseId: string): Promise<EditorialWorkflow> {
    assertActor(publisherUid);
    const ref = this.db.collection(WORKFLOWS).doc(courseId);
    const now = this.now();
    const event = this.event(publisherUid, courseId, "VERSION_PUBLISHED", "Published the independently approved editorial version.");
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) throw new EditorialStoreError("The editorial workflow was not found.", "EDITORIAL_NOT_FOUND", 404);
      const current = snapshot.data() as EditorialWorkflow;
      if (!current.approvedVersionId) throw new EditorialStoreError("There is no approved version to publish.", "EDITORIAL_APPROVAL_REQUIRED", 409);
      const versionRef = this.db.collection(VERSIONS).doc(current.approvedVersionId);
      const versionSnapshot = await tx.get(versionRef);
      if (!versionSnapshot.exists) throw new EditorialStoreError("The approved content snapshot is missing.", "EDITORIAL_VERSION_MISSING", 503);
      const version = versionSnapshot.data() as EditorialVersion;
      const updated = publishEditorialVersion(current, version, publisherUid, now);
      tx.set(this.db.collection(PUBLISHED).doc(courseId), {
        courseId, versionId: version.id, version: version.version,
        contentHash: version.contentHash, content: version.content,
        publishedAtMs: now, publishedBy: publisherUid, reviewerUid: current.reviewerUid,
      });
      tx.update(versionRef, { status: "published", publishedAtMs: now, publishedBy: publisherUid });
      tx.set(ref, updated);
      tx.create(event.ref, event.data);
      return updated;
    });
  }

  async getVersion(id: string): Promise<EditorialVersion | null> {
    const snapshot = await this.db.collection(VERSIONS).doc(id).get();
    return snapshot.exists ? snapshot.data() as EditorialVersion : null;
  }
}
