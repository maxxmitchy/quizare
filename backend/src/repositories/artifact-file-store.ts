import { randomUUID } from "node:crypto";
import type { Firestore, QueryDocumentSnapshot } from "firebase-admin/firestore";
import {
  buildArtifactFileObjectPath,
  type ArtifactFileRecord,
  type ArtifactFileUploadInput,
} from "../domain/artifact-file.js";

const COLLECTION = "upshift_artifact_files";
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

export class ArtifactFileStoreError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) {
    super(message);
    this.name = "ArtifactFileStoreError";
  }
}

const assertIdentity = (uid: string, id: string, label: string) => {
  if (!ID.test(uid) || !ID.test(id)) {
    throw new ArtifactFileStoreError(`The ${label} identity is invalid.`, "INVALID_RESOURCE_ID", 400);
  }
};

export class ArtifactFileStore {
  constructor(private readonly db: Firestore, private readonly now: () => number = Date.now) {}

  async createPending(uid: string, input: ArtifactFileUploadInput): Promise<ArtifactFileRecord> {
    assertIdentity(uid, input.opportunityId, "opportunity");
    assertIdentity(uid, input.artifactId, "artifact");
    const [opportunity, artifact] = await Promise.all([
      this.db.collection("upshift_opportunities").doc(input.opportunityId).get(),
      this.db.collection("upshift_sample_artifacts").doc(input.artifactId).get(),
    ]);
    if (!opportunity.exists || opportunity.data()?.uid !== uid) {
      throw new ArtifactFileStoreError("Opportunity not found.", "OPPORTUNITY_NOT_FOUND", 404);
    }
    const artifactData = artifact.data();
    if (!artifact.exists || artifactData?.uid !== uid || artifactData?.opportunityId !== input.opportunityId) {
      throw new ArtifactFileStoreError("Sample artifact not found.", "ARTIFACT_NOT_FOUND", 404);
    }
    const id = randomUUID().replace(/-/g, "");
    const now = this.now();
    const record: ArtifactFileRecord = {
      ...input,
      id,
      ownerUid: uid,
      objectPath: buildArtifactFileObjectPath(uid, input.opportunityId, input.artifactId, id),
      status: "upload_pending",
      createdAtMs: now,
      updatedAtMs: now,
      uploadedAtMs: null,
      sha256: null,
    };
    await this.db.collection(COLLECTION).doc(id).create(record);
    return record;
  }

  async markAvailable(uid: string, fileId: string, sha256: string): Promise<ArtifactFileRecord> {
    assertIdentity(uid, fileId, "file");
    const ref = this.db.collection(COLLECTION).doc(fileId);
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      const current = snapshot.data() as ArtifactFileRecord | undefined;
      if (!current || current.ownerUid !== uid) {
        throw new ArtifactFileStoreError("Artifact file not found.", "ARTIFACT_FILE_NOT_FOUND", 404);
      }
      if (current.status !== "upload_pending") {
        throw new ArtifactFileStoreError("The artifact file is not awaiting upload.", "INVALID_FILE_STATE", 409);
      }
      const now = this.now();
      const next: ArtifactFileRecord = { ...current, status: "available", sha256, uploadedAtMs: now, updatedAtMs: now };
      tx.update(ref, { status: next.status, sha256, uploadedAtMs: now, updatedAtMs: now });
      return next;
    });
  }

  async markRejected(uid: string, fileId: string): Promise<void> {
    assertIdentity(uid, fileId, "file");
    const ref = this.db.collection(COLLECTION).doc(fileId);
    await this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      const current = snapshot.data() as ArtifactFileRecord | undefined;
      if (!current || current.ownerUid !== uid || current.status !== "upload_pending") return;
      tx.update(ref, { status: "rejected", updatedAtMs: this.now() });
    });
  }

  async getOwned(uid: string, opportunityId: string, artifactId: string, fileId: string): Promise<ArtifactFileRecord> {
    assertIdentity(uid, opportunityId, "opportunity");
    assertIdentity(uid, artifactId, "artifact");
    assertIdentity(uid, fileId, "file");
    const snapshot = await this.db.collection(COLLECTION).doc(fileId).get();
    const value = snapshot.data() as ArtifactFileRecord | undefined;
    if (!value || value.ownerUid !== uid || value.opportunityId !== opportunityId || value.artifactId !== artifactId) {
      throw new ArtifactFileStoreError("Artifact file not found.", "ARTIFACT_FILE_NOT_FOUND", 404);
    }
    return value;
  }

  async listOwned(uid: string, opportunityId: string, artifactId: string): Promise<ArtifactFileRecord[]> {
    assertIdentity(uid, opportunityId, "opportunity");
    assertIdentity(uid, artifactId, "artifact");
    const snapshot = await this.db.collection(COLLECTION).where("ownerUid", "==", uid).limit(501).get();
    if (snapshot.size > 500) {
      throw new ArtifactFileStoreError("The attachment inventory exceeds the current bounded view.", "ARTIFACT_FILE_LIMIT_EXCEEDED", 409);
    }
    return snapshot.docs.map((doc) => doc.data() as ArtifactFileRecord)
      .filter((item) => item.opportunityId === opportunityId && item.artifactId === artifactId)
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  }

  async beginDelete(uid: string, opportunityId: string, artifactId: string, fileId: string): Promise<ArtifactFileRecord> {
    assertIdentity(uid, opportunityId, "opportunity");
    assertIdentity(uid, artifactId, "artifact");
    assertIdentity(uid, fileId, "file");
    const ref = this.db.collection(COLLECTION).doc(fileId);
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      const current = snapshot.data() as ArtifactFileRecord | undefined;
      if (!current || current.ownerUid !== uid || current.opportunityId !== opportunityId || current.artifactId !== artifactId) {
        throw new ArtifactFileStoreError("Artifact file not found.", "ARTIFACT_FILE_NOT_FOUND", 404);
      }
      if (current.status === "deleted") return current;
      if (current.status !== "available" && current.status !== "rejected" && current.status !== "deleting") {
        throw new ArtifactFileStoreError("The artifact file cannot be deleted in its current state.", "INVALID_FILE_STATE", 409);
      }
      if (current.status === "deleting") return current;
      const next = { ...current, status: "deleting" as const, updatedAtMs: this.now() };
      tx.update(ref, { status: next.status, updatedAtMs: next.updatedAtMs });
      return next;
    });
  }

  async finishDelete(uid: string, fileId: string): Promise<void> {
    assertIdentity(uid, fileId, "file");
    const ref = this.db.collection(COLLECTION).doc(fileId);
    await this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      const current = snapshot.data() as ArtifactFileRecord | undefined;
      if (!current || current.ownerUid !== uid) {
        throw new ArtifactFileStoreError("Artifact file not found.", "ARTIFACT_FILE_NOT_FOUND", 404);
      }
      if (current.status === "deleted") return;
      if (current.status !== "deleting") {
        throw new ArtifactFileStoreError("The artifact file is not being deleted.", "INVALID_FILE_STATE", 409);
      }
      tx.update(ref, { status: "deleted", updatedAtMs: this.now() });
    });
  }
  /** Returns a bounded, oldest-first inventory of stale non-terminal file records. */
  async listReconciliationCandidates(cutoffMs: number, limit = 100): Promise<ArtifactFileRecord[]> {
    if (!Number.isSafeInteger(cutoffMs) || cutoffMs < 0 || !Number.isInteger(limit) || limit < 1 || limit > 500) {
      throw new ArtifactFileStoreError("The reconciliation bounds are invalid.", "INVALID_RECONCILIATION_BOUNDS", 400);
    }
    const candidates: ArtifactFileRecord[] = [];
    let cursor: QueryDocumentSnapshot | undefined;
    let scanned = 0;
    // Scan a bounded oldest-first window without requiring a composite Firestore index.
    while (candidates.length < limit && scanned < 5000) {
      let query = this.db.collection(COLLECTION).orderBy("updatedAtMs", "asc").limit(500);
      if (cursor) query = query.startAfter(cursor);
      const page = await query.get();
      if (page.empty) break;
      scanned += page.size;
      cursor = page.docs[page.docs.length - 1];
      for (const doc of page.docs) {
        const item = doc.data() as ArtifactFileRecord;
        if (item.updatedAtMs > cutoffMs) break;
        if (item.status === "upload_pending" || item.status === "rejected" || item.status === "deleting") {
          candidates.push(item);
          if (candidates.length >= limit) break;
        }
      }
      if (page.size < 500) break;
    }
    return candidates.sort((a, b) => a.updatedAtMs - b.updatedAtMs).slice(0, limit);
  }

  /** Moves an interrupted upload or rejected record into a durable deletion tombstone. */
  async beginReconciliationDelete(uid: string, fileId: string): Promise<ArtifactFileRecord> {
    assertIdentity(uid, fileId, "file");
    const ref = this.db.collection(COLLECTION).doc(fileId);
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      const current = snapshot.data() as ArtifactFileRecord | undefined;
      if (!current || current.ownerUid !== uid) {
        throw new ArtifactFileStoreError("Artifact file not found.", "ARTIFACT_FILE_NOT_FOUND", 404);
      }
      if (current.status === "deleted" || current.status === "deleting") return current;
      if (current.status !== "upload_pending" && current.status !== "rejected") {
        throw new ArtifactFileStoreError("The artifact file is not eligible for reconciliation deletion.", "INVALID_FILE_STATE", 409);
      }
      const updatedAtMs = this.now();
      tx.update(ref, { status: "deleting", updatedAtMs });
      return { ...current, status: "deleting", updatedAtMs };
    });
  }
}
