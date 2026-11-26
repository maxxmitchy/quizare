import { FieldValue, type Firestore } from "firebase-admin/firestore";
import type { ParsedMasterQuestionImportRow } from "../domain/master-question-import.js";

export class MasterQuestionImportStoreError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) {
    super(message);
    this.name = "MasterQuestionImportStoreError";
  }
}

export interface StoredImportBatch {
  batch: Record<string, unknown>;
  rows: Array<Record<string, unknown>>;
}

/** Trusted-server persistence for import previews, staging state and protected answer keys. */
export class MasterQuestionImportStore {
  constructor(private readonly db: Firestore) {}

  async createPreview(input: {
    batchId: string; actorId: string; rows: ParsedMasterQuestionImportRow[]; sourceName: string;
  }): Promise<{ batchId: string; counts: { total: number; ready: number; invalid: number; duplicate: number; possibleDuplicate: number } }> {
    if (!/^mqi_[a-f0-9]{32}$/.test(input.batchId) || !/^[A-Za-z0-9_-]{2,128}$/.test(input.actorId)) {
      throw new MasterQuestionImportStoreError("Invalid import identity.", "INVALID_IMPORT_IDENTITY", 400);
    }
    if (input.rows.length < 1 || input.rows.length > 200) {
      throw new MasterQuestionImportStoreError("Import row count is outside the supported limit.", "INVALID_IMPORT_SIZE", 400);
    }
    const batchRef = this.db.collection("master_question_imports").doc(input.batchId);
    const batch = this.db.batch();
    const counts = { total: input.rows.length, ready: 0, invalid: 0, duplicate: 0, possibleDuplicate: 0 };
    for (const row of input.rows) {
      counts[row.status === "READY" ? "ready" : row.status === "INVALID" ? "invalid" : "duplicate"] += 1;
      if (row.libraryMatches?.possible.length) counts.possibleDuplicate += 1;
    }
    batch.create(batchRef, {
      id: input.batchId, actorId: input.actorId, sourceName: input.sourceName.slice(0, 120),
      status: "PREVIEWED", counts, stagingSummary: { staged: 0, failed: 0, remaining: counts.ready },
      createdAt: FieldValue.serverTimestamp(),
    });
    for (const row of input.rows) {
      const rowId = String(row.rowNumber).padStart(4, "0");
      const rowRef = batchRef.collection("rows").doc(rowId);
      batch.create(rowRef, {
        rowNumber: row.rowNumber, status: row.status, draft: row.draft,
        issues: row.issues, libraryMatches: row.libraryMatches ?? { exact: [], possible: [] }, createdAt: FieldValue.serverTimestamp(),
      });
      // Correct answers are deliberately stored separately from preview content.
      batch.create(batchRef.collection("protected_answer_keys").doc(rowId), {
        rowNumber: row.rowNumber, correctOptionIds: row.correctOptionIds,
      });
    }
    await batch.commit();
    return { batchId: input.batchId, counts };
  }

  async listBatches(limit = 50): Promise<Array<Record<string, unknown>>> {
    const safeLimit = Number.isSafeInteger(limit) ? Math.max(1, Math.min(100, limit)) : 50;
    const snapshot = await this.db.collection("master_question_imports")
      .orderBy("createdAt", "desc").limit(safeLimit).get();
    return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  }

  async getBatch(batchId: string): Promise<StoredImportBatch | null> {
    if (!/^mqi_[a-f0-9]{32}$/.test(batchId)) return null;
    const batchRef = this.db.collection("master_question_imports").doc(batchId);
    const snapshot = await batchRef.get();
    if (!snapshot.exists) return null;
    const rows = await batchRef.collection("rows").orderBy("rowNumber", "asc").get();
    return {
      batch: snapshot.data() as Record<string, unknown>,
      rows: rows.docs.map((row) => row.data() as Record<string, unknown>),
    };
  }

  async getProtectedAnswerKey(batchId: string, rowNumber: number): Promise<string[] | null> {
    if (!/^mqi_[a-f0-9]{32}$/.test(batchId) || !Number.isSafeInteger(rowNumber) || rowNumber < 2) return null;
    const snapshot = await this.db.collection("master_question_imports").doc(batchId)
      .collection("protected_answer_keys").doc(String(rowNumber).padStart(4, "0")).get();
    if (!snapshot.exists) return null;
    const value = snapshot.data()?.correctOptionIds;
    return Array.isArray(value) && value.every((item) => typeof item === "string") ? value as string[] : null;
  }

  async markRowStaged(batchId: string, rowNumber: number, questionId: string, actorId: string): Promise<void> {
    const ref = this.db.collection("master_question_imports").doc(batchId)
      .collection("rows").doc(String(rowNumber).padStart(4, "0"));
    await ref.set({
      status: "STAGED", questionId, stagedBy: actorId, stagingError: null,
      stagedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  }

  async markRowFailed(batchId: string, rowNumber: number, code: string, message: string): Promise<void> {
    const ref = this.db.collection("master_question_imports").doc(batchId)
      .collection("rows").doc(String(rowNumber).padStart(4, "0"));
    await ref.set({
      status: "STAGING_FAILED", stagingError: { code, message: message.slice(0, 300) },
      stagingAttemptedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  }

  async updateBatchStatus(batchId: string, status: string, stagingSummary: {
    staged: number; failed: number; remaining: number;
  }): Promise<void> {
    await this.db.collection("master_question_imports").doc(batchId).set({
      status, stagingSummary, updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  }
}
