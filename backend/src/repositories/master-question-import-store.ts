import { FieldValue, type Firestore } from "firebase-admin/firestore";
import type { ParsedMasterQuestionImportRow } from "../domain/master-question-import.js";

export class MasterQuestionImportStoreError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) {
    super(message);
    this.name = "MasterQuestionImportStoreError";
  }
}

export class MasterQuestionImportStore {
  constructor(private readonly db: Firestore) {}

  async createPreview(input: {
    batchId: string; actorId: string; rows: ParsedMasterQuestionImportRow[]; sourceName: string;
  }): Promise<{ batchId: string; counts: { total: number; ready: number; invalid: number; duplicate: number } }> {
    if (!/^mqi_[a-f0-9]{32}$/.test(input.batchId) || !/^[A-Za-z0-9_-]{2,128}$/.test(input.actorId)) {
      throw new MasterQuestionImportStoreError("Invalid import identity.", "INVALID_IMPORT_IDENTITY", 400);
    }
    if (input.rows.length < 1 || input.rows.length > 200) {
      throw new MasterQuestionImportStoreError("Import row count is outside the supported limit.", "INVALID_IMPORT_SIZE", 400);
    }
    const batchRef = this.db.collection("master_question_imports").doc(input.batchId);
    const batch = this.db.batch();
    const counts = { total: input.rows.length, ready: 0, invalid: 0, duplicate: 0 };
    for (const row of input.rows) {
      counts[row.status === "READY" ? "ready" : row.status === "INVALID" ? "invalid" : "duplicate"] += 1;
    }
    batch.create(batchRef, {
      id: input.batchId, actorId: input.actorId, sourceName: input.sourceName.slice(0, 120),
      status: "PREVIEWED", counts, createdAt: FieldValue.serverTimestamp(),
    });
    for (const row of input.rows) {
      const rowId = String(row.rowNumber).padStart(4, "0");
      const rowRef = batchRef.collection("rows").doc(rowId);
      batch.create(rowRef, {
        rowNumber: row.rowNumber, status: row.status, draft: row.draft,
        issues: row.issues, createdAt: FieldValue.serverTimestamp(),
      });
      // Correct answers are deliberately stored separately from preview content.
      batch.create(batchRef.collection("protected_answer_keys").doc(rowId), {
        rowNumber: row.rowNumber, correctOptionIds: row.correctOptionIds,
      });
    }
    await batch.commit();
    return { batchId: input.batchId, counts };
  }
}
