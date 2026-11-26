import type { Firestore } from "firebase-admin/firestore";
import { buildMasterQuestionSearchTokens } from "../domain/master-question-search.js";
import { buildQuestionDuplicateFingerprint } from "../domain/master-question-duplicate.js";
import {
  validateCanonicalQuestionDraft,
  validateCanonicalQuestionIdentity,
  validateProtectedAnswerKey,
  validateQuestionTaxonomyNode,
  type CanonicalQuestionContent,
  type CanonicalQuestionDraft,
  type CanonicalQuestionRecord,
  type CanonicalQuestionVersion,
  type ProtectedCanonicalAnswerKey,
  type QuestionTaxonomyNode,
} from "../domain/master-question.js";

export class MasterQuestionStoreError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "MasterQuestionStoreError";
  }
}

export interface CreateMasterQuestionDraftInput {
  id: string;
  actorId: string;
  draft: CanonicalQuestionDraft;
  correctOptionIds: string[];
  changeSummary: string;
  importSource?: { batchId: string; rowNumber: number };
}

const validId = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{1,127}$/.test(value);

const contentFromDraft = (draft: CanonicalQuestionDraft): CanonicalQuestionContent => ({
  questionType: draft.questionType,
  stem: draft.stem.trim(),
  options: draft.options.map((option) => ({ id: option.id, text: option.text.trim() })),
  explanation: draft.explanation.trim(),
  difficulty: draft.difficulty,
  taxonomy: { ...draft.taxonomy },
  tags: [...draft.tags],
});

const provenanceFromDraft = (draft: CanonicalQuestionDraft) => ({ ...draft.provenance });

const assertValidTaxonomyNode = (value: unknown, expectedId: string, expectedLevel: QuestionTaxonomyNode["level"], expectedParentId: string | null) => {
  const validation = validateQuestionTaxonomyNode(value);
  if (!validation.valid) {
    throw new MasterQuestionStoreError("The selected taxonomy contains invalid data.", "INVALID_TAXONOMY", 422);
  }
  const node = value as QuestionTaxonomyNode;
  if (node.id !== expectedId || node.level !== expectedLevel || node.parentId !== expectedParentId || node.active !== true) {
    throw new MasterQuestionStoreError("Choose an active subject, topic and subtopic with the correct parent relationship.", "TAXONOMY_HIERARCHY_MISMATCH", 422);
  }
};

/**
 * Trusted Admin SDK persistence adapter. It writes only to the new master_questions
 * namespace; legacy question_bank documents and quiz snapshots are never modified.
 */
export class MasterQuestionStore {
  constructor(
    private readonly db: Firestore,
    private readonly now: () => number = Date.now,
  ) {}

  async createDraft(input: CreateMasterQuestionDraftInput): Promise<CanonicalQuestionRecord> {
    if (!validId(input.id)) {
      throw new MasterQuestionStoreError("A stable question ID is required.", "INVALID_QUESTION_ID", 400);
    }
    if (!validId(input.actorId)) {
      throw new MasterQuestionStoreError("A valid authenticated actor is required.", "INVALID_ACTOR", 401);
    }
    if (input.importSource && (!/^mqi_[a-f0-9]{32}$/.test(input.importSource.batchId) ||
        !Number.isSafeInteger(input.importSource.rowNumber) || input.importSource.rowNumber < 2)) {
      throw new MasterQuestionStoreError("The import source reference is invalid.", "INVALID_IMPORT_SOURCE", 400);
    }
    if (typeof input.changeSummary !== "string" || input.changeSummary.trim().length < 8 || input.changeSummary.trim().length > 500) {
      throw new MasterQuestionStoreError("Provide a change summary of 8–500 characters.", "INVALID_CHANGE_SUMMARY", 400);
    }

    const draftValidation = validateCanonicalQuestionDraft(input.draft);
    if (!draftValidation.valid) {
      throw new MasterQuestionStoreError("The question draft failed validation.", "INVALID_QUESTION_DRAFT", 422);
    }

    const createdAtMs = this.now();
    if (!Number.isSafeInteger(createdAtMs) || createdAtMs < 0) {
      throw new MasterQuestionStoreError("The persistence clock returned an invalid timestamp.", "INVALID_TIMESTAMP", 500);
    }

    const content = contentFromDraft(input.draft);
    const provenance = provenanceFromDraft(input.draft);
    const record: CanonicalQuestionRecord = {
      id: input.id,
      version: 1,
      ...content,
      provenance,
      searchTokens: buildMasterQuestionSearchTokens(content, provenance),
      contentFingerprint: buildQuestionDuplicateFingerprint(content),
      reviewState: "DRAFT",
      publicationState: "UNPUBLISHED",
      createdAtMs,
      updatedAtMs: createdAtMs,
      createdBy: input.actorId,
      updatedBy: input.actorId,
      ...(input.importSource ? { importSource: { ...input.importSource } } : {}),
    };
    const identityValidation = validateCanonicalQuestionIdentity(record);
    if (!identityValidation.valid) {
      throw new MasterQuestionStoreError("The question identity failed validation.", "INVALID_QUESTION_IDENTITY", 422);
    }

    const answerKey: ProtectedCanonicalAnswerKey = {
      questionId: input.id,
      version: 1,
      correctOptionIds: [...input.correctOptionIds],
      createdAtMs,
      createdBy: input.actorId,
    };
    const answerValidation = validateProtectedAnswerKey(content, answerKey);
    if (!answerValidation.valid) {
      throw new MasterQuestionStoreError("The protected answer key does not match the question options.", "INVALID_ANSWER_KEY", 422);
    }

    const questionRef = this.db.collection("master_questions").doc(input.id);
    const versionRef = questionRef.collection("versions").doc("1");
    const answerKeyRef = questionRef.collection("answer_keys").doc("1");
    const fingerprint = record.contentFingerprint!;
    const fingerprintRef = this.db.collection("master_question_fingerprints").doc(fingerprint);
    const taxonomy = input.draft.taxonomy;
    const subjectRef = this.db.collection("question_taxonomy").doc(taxonomy.subjectId);
    const topicRef = this.db.collection("question_taxonomy").doc(taxonomy.topicId);
    const subtopicRef = taxonomy.subtopicId
      ? this.db.collection("question_taxonomy").doc(taxonomy.subtopicId)
      : null;

    const persisted = await this.db.runTransaction(async (transaction) => {
      const [existing, fingerprintSnapshot, subjectSnapshot, topicSnapshot, subtopicSnapshot] = await Promise.all([
        transaction.get(questionRef),
        transaction.get(fingerprintRef),
        transaction.get(subjectRef),
        transaction.get(topicRef),
        subtopicRef ? transaction.get(subtopicRef) : Promise.resolve(null),
      ]);

      if (existing.exists) {
        const existingRecord = existing.data() as CanonicalQuestionRecord;
        const sameImportSource = input.importSource &&
          existingRecord.importSource?.batchId === input.importSource.batchId &&
          existingRecord.importSource?.rowNumber === input.importSource.rowNumber;
        if (sameImportSource) return existingRecord;
        throw new MasterQuestionStoreError("A question with this stable ID already exists.", "QUESTION_ID_CONFLICT", 409);
      }
      if (fingerprintSnapshot?.exists) {
        const owner = fingerprintSnapshot.data()?.questionId;
        if (typeof owner === "string" && owner !== input.id) {
          throw new MasterQuestionStoreError("An equivalent question already exists in the canonical library.", "DUPLICATE_QUESTION_CONTENT", 409);
        }
      }
      const subject = subjectSnapshot.data();
      const topic = topicSnapshot.data();
      if (!subject || !topic) {
        throw new MasterQuestionStoreError("The selected subject or topic does not exist.", "TAXONOMY_NOT_FOUND", 422);
      }
      assertValidTaxonomyNode(subject, taxonomy.subjectId, "SUBJECT", null);
      assertValidTaxonomyNode(topic, taxonomy.topicId, "TOPIC", taxonomy.subjectId);
      if (subtopicRef) {
        const subtopic = subtopicSnapshot?.data();
        if (!subtopic) {
          throw new MasterQuestionStoreError("The selected subtopic does not exist.", "TAXONOMY_NOT_FOUND", 422);
        }
        assertValidTaxonomyNode(subtopic, taxonomy.subtopicId!, "SUBTOPIC", taxonomy.topicId);
      }

      const version: CanonicalQuestionVersion = {
        questionId: input.id,
        version: 1,
        content,
        provenance,
        changeSummary: input.changeSummary.trim(),
        createdAtMs,
        createdBy: input.actorId,
      };

      // All three records are created atomically. Version and answer-key records
      // are append-only: later revisions must create new version-specific docs.
      transaction.create(questionRef, record);
      transaction.create(versionRef, version);
      transaction.create(answerKeyRef, answerKey);
      if (!fingerprintSnapshot?.exists) transaction.create(fingerprintRef, {
        fingerprint, questionId: input.id, currentVersion: 1, createdAtMs, updatedAtMs: createdAtMs,
      });
      return record;
    });

    return persisted;
  }

  async getQuestion(questionId: string): Promise<CanonicalQuestionRecord | null> {
    if (!validId(questionId)) return null;
    const snapshot = await this.db.collection("master_questions").doc(questionId).get();
    return snapshot.exists ? snapshot.data() as CanonicalQuestionRecord : null;
  }

  async getVersion(questionId: string, version: number): Promise<CanonicalQuestionVersion | null> {
    if (!validId(questionId) || !Number.isSafeInteger(version) || version < 1) return null;
    const snapshot = await this.db.collection("master_questions").doc(questionId)
      .collection("versions").doc(String(version)).get();
    return snapshot.exists ? snapshot.data() as CanonicalQuestionVersion : null;
  }

  /**
   * This method is intentionally a trusted-server primitive, not a public route.
   * Callers must complete authorization before returning the result to a client.
   */
  async listVersions(questionId: string): Promise<CanonicalQuestionVersion[]> {
    if (!validId(questionId)) return [];
    const snapshot = await this.db.collection("master_questions").doc(questionId)
      .collection("versions").orderBy("version", "asc").limit(100).get();
    return snapshot.docs.map((doc) => doc.data() as CanonicalQuestionVersion);
  }

  async getProtectedAnswerKey(questionId: string, version: number): Promise<ProtectedCanonicalAnswerKey | null> {
    if (!validId(questionId) || !Number.isSafeInteger(version) || version < 1) return null;
    const snapshot = await this.db.collection("master_questions").doc(questionId)
      .collection("answer_keys").doc(String(version)).get();
    return snapshot.exists ? snapshot.data() as ProtectedCanonicalAnswerKey : null;
  }
}
