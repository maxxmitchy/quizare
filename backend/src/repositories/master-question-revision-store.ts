import { FieldValue, type Firestore } from "firebase-admin/firestore";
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
import { buildMasterQuestionSearchTokens } from "../domain/master-question-search.js";
import { buildQuestionDuplicateCandidateTokens, buildQuestionDuplicateFingerprint } from "../domain/master-question-duplicate.js";

export class MasterQuestionRevisionError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) {
    super(message);
    this.name = "MasterQuestionRevisionError";
  }
}

export interface AppendMasterQuestionRevisionInput {
  questionId: string;
  expectedVersion: number;
  actorId: string;
  draft: CanonicalQuestionDraft;
  correctOptionIds: string[];
  changeSummary: string;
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

function assertTaxonomyNode(value: unknown, expectedId: string, level: QuestionTaxonomyNode["level"], parentId: string | null) {
  if (!validateQuestionTaxonomyNode(value).valid) {
    throw new MasterQuestionRevisionError("The selected taxonomy contains invalid data.", "INVALID_TAXONOMY", 422);
  }
  const node = value as QuestionTaxonomyNode;
  if (node.id !== expectedId || node.level !== level || node.parentId !== parentId || node.active !== true) {
    throw new MasterQuestionRevisionError("Choose active taxonomy nodes with the correct parent relationship.", "TAXONOMY_HIERARCHY_MISMATCH", 422);
  }
}

/**
 * Appends immutable editorial versions. A published question may receive a new
 * draft version while its publishedVersion pointer continues serving the prior
 * approved snapshot until the replacement completes independent review and publication.
 * Retired and archived records remain immutable.
 */
export class MasterQuestionRevisionStore {
  constructor(private readonly db: Firestore, private readonly now: () => number = Date.now) {}

  async appendDraftVersion(input: AppendMasterQuestionRevisionInput): Promise<CanonicalQuestionRecord> {
    if (!validId(input.questionId)) throw new MasterQuestionRevisionError("A valid question ID is required.", "INVALID_QUESTION_ID", 400);
    if (!validId(input.actorId)) throw new MasterQuestionRevisionError("A valid authenticated actor is required.", "INVALID_ACTOR", 401);
    if (!Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 1) {
      throw new MasterQuestionRevisionError("The expected question version is invalid.", "INVALID_EXPECTED_VERSION", 400);
    }
    if (typeof input.changeSummary !== "string" || input.changeSummary.trim().length < 8 || input.changeSummary.trim().length > 500) {
      throw new MasterQuestionRevisionError("Provide a change summary of 8–500 characters.", "INVALID_CHANGE_SUMMARY", 400);
    }
    const validation = validateCanonicalQuestionDraft(input.draft);
    if (!validation.valid) throw new MasterQuestionRevisionError("The question revision failed validation.", "INVALID_QUESTION_DRAFT", 422);

    const updatedAtMs = this.now();
    if (!Number.isSafeInteger(updatedAtMs) || updatedAtMs < 0) {
      throw new MasterQuestionRevisionError("The persistence clock returned an invalid timestamp.", "INVALID_TIMESTAMP", 500);
    }
    const content = contentFromDraft(input.draft);
    const provenance = { ...input.draft.provenance };
    const nextFingerprint = buildQuestionDuplicateFingerprint(content);
    const questionRef = this.db.collection("master_questions").doc(input.questionId);
    const nextVersion = input.expectedVersion + 1;
    const versionRef = questionRef.collection("versions").doc(String(nextVersion));
    const answerKeyRef = questionRef.collection("answer_keys").doc(String(nextVersion));
    const fingerprintRef = this.db.collection("master_question_fingerprints").doc(nextFingerprint);
    const fingerprintMeta = await this.db.collection("master_question_fingerprint_meta").doc("registry").get();
    const legacyDuplicateQueries = fingerprintMeta.data()?.backfillComplete === true
      ? []
      : buildQuestionDuplicateCandidateTokens(content.stem).map((token) =>
        this.db.collection("master_questions").where("searchTokens", "array-contains", token).limit(30),
      );
    const taxonomy = input.draft.taxonomy;
    const subjectRef = this.db.collection("question_taxonomy").doc(taxonomy.subjectId);
    const topicRef = this.db.collection("question_taxonomy").doc(taxonomy.topicId);
    const subtopicRef = taxonomy.subtopicId
      ? this.db.collection("question_taxonomy").doc(taxonomy.subtopicId)
      : null;

    const answerKey: ProtectedCanonicalAnswerKey = {
      questionId: input.questionId,
      version: nextVersion,
      correctOptionIds: [...input.correctOptionIds],
      createdAtMs: updatedAtMs,
      createdBy: input.actorId,
    };
    if (!validateProtectedAnswerKey(content, answerKey).valid) {
      throw new MasterQuestionRevisionError("The protected answer key does not match the question options.", "INVALID_ANSWER_KEY", 422);
    }

    return this.db.runTransaction(async (transaction) => {
      const [questionSnapshot, versionSnapshot, keySnapshot, fingerprintSnapshot, subjectSnapshot, topicSnapshot, subtopicSnapshot] = await Promise.all([
        transaction.get(questionRef),
        transaction.get(versionRef),
        transaction.get(answerKeyRef),
        transaction.get(fingerprintRef),
        transaction.get(subjectRef),
        transaction.get(topicRef),
        subtopicRef ? transaction.get(subtopicRef) : Promise.resolve(null),
      ]);
      const legacyCandidatePages = legacyDuplicateQueries.length
        ? await Promise.all(legacyDuplicateQueries.map((query) => transaction.get(query)))
        : [];
      if (!questionSnapshot.exists) throw new MasterQuestionRevisionError("The question does not exist.", "QUESTION_NOT_FOUND", 404);
      const current = questionSnapshot.data() as CanonicalQuestionRecord;
      const previousFingerprint = current.contentFingerprint ?? buildQuestionDuplicateFingerprint(current);
      const previousFingerprintRef = this.db.collection("master_question_fingerprints").doc(previousFingerprint);
      if (!validateCanonicalQuestionIdentity(current).valid) {
        throw new MasterQuestionRevisionError("The stored question identity is invalid.", "INVALID_STORED_QUESTION", 409);
      }
      if (current.version !== input.expectedVersion) {
        throw new MasterQuestionRevisionError("The question changed since it was opened. Reload it before saving another revision.", "QUESTION_VERSION_CONFLICT", 409);
      }
      const editableUnpublishedDraft = current.publicationState === "UNPUBLISHED" &&
        ["DRAFT", "CHANGES_REQUESTED"].includes(current.reviewState);
      const editablePublishedRevision = current.publicationState === "PUBLISHED" &&
        current.publishedVersion === current.version && current.reviewState === "APPROVED";
      if (!editableUnpublishedDraft && !editablePublishedRevision) {
        throw new MasterQuestionRevisionError("Only unpublished drafts, returned drafts or the latest published version can be revised.", "QUESTION_NOT_EDITABLE", 409);
      }
      if (versionSnapshot.exists || keySnapshot.exists) {
        throw new MasterQuestionRevisionError("The next immutable version already exists. Reload the question before retrying.", "QUESTION_VERSION_CONFLICT", 409);
      }
      for (const page of legacyCandidatePages) {
        for (const candidateDoc of page.docs) {
          if (candidateDoc.id === input.questionId) continue;
          const candidate = candidateDoc.data();
          if (typeof candidate.questionType === "string" && typeof candidate.stem === "string" &&
              Array.isArray(candidate.options) &&
              buildQuestionDuplicateFingerprint(candidate as CanonicalQuestionContent) === nextFingerprint) {
            throw new MasterQuestionRevisionError("This revision duplicates another canonical question in the library.", "DUPLICATE_QUESTION_CONTENT", 409);
          }
        }
      }
      if (fingerprintSnapshot.exists) {
        const owner = fingerprintSnapshot.data()?.questionId;
        if (typeof owner !== "string" || !validId(owner)) {
          throw new MasterQuestionRevisionError("The canonical duplicate registry contains an invalid owner reference.", "FINGERPRINT_REGISTRY_CORRUPT", 500);
        }
        if (owner !== input.questionId) {
          throw new MasterQuestionRevisionError("This revision duplicates another canonical question in the library.", "DUPLICATE_QUESTION_CONTENT", 409);
        }
      }
      const subject = subjectSnapshot.data();
      const topic = topicSnapshot.data();
      if (!subject || !topic) throw new MasterQuestionRevisionError("The selected subject or topic does not exist.", "TAXONOMY_NOT_FOUND", 422);
      assertTaxonomyNode(subject, taxonomy.subjectId, "SUBJECT", null);
      assertTaxonomyNode(topic, taxonomy.topicId, "TOPIC", taxonomy.subjectId);
      if (subtopicRef) {
        const subtopic = subtopicSnapshot?.data();
        if (!subtopic) throw new MasterQuestionRevisionError("The selected subtopic does not exist.", "TAXONOMY_NOT_FOUND", 422);
        assertTaxonomyNode(subtopic, taxonomy.subtopicId!, "SUBTOPIC", taxonomy.topicId);
      }

      const version: CanonicalQuestionVersion = {
        questionId: input.questionId,
        version: nextVersion,
        content,
        provenance,
        changeSummary: input.changeSummary.trim(),
        createdAtMs: updatedAtMs,
        createdBy: input.actorId,
      };
      const nextSearchTokens = current.publicationState === "PUBLISHED"
        ? [...new Set([...(current.searchTokens ?? []), ...buildMasterQuestionSearchTokens(content, provenance)])]
        : buildMasterQuestionSearchTokens(content, provenance);
      const updated: CanonicalQuestionRecord = {
        ...current,
        ...content,
        provenance,
        searchTokens: nextSearchTokens,
        contentFingerprint: nextFingerprint,
        version: nextVersion,
        reviewState: "DRAFT",
        updatedAtMs,
        updatedBy: input.actorId,
      };
      delete updated.currentReviewId;
      const identity = validateCanonicalQuestionIdentity(updated);
      if (!identity.valid) throw new MasterQuestionRevisionError("The revised question identity is invalid.", "INVALID_QUESTION_IDENTITY", 422);

      const previousFingerprintSnapshot = previousFingerprint !== nextFingerprint
        ? await transaction.get(previousFingerprintRef)
        : null;
      transaction.create(versionRef, version);
      transaction.create(answerKeyRef, answerKey);
      if (previousFingerprint !== nextFingerprint) {
        if (previousFingerprintSnapshot?.exists && previousFingerprintSnapshot.data()?.questionId === input.questionId) {
          transaction.delete(previousFingerprintRef);
        }
        if (!fingerprintSnapshot.exists) transaction.create(fingerprintRef, {
          fingerprint: nextFingerprint, questionId: input.questionId, currentVersion: nextVersion,
          createdAtMs: updatedAtMs, updatedAtMs,
        });
      } else if (fingerprintSnapshot.exists) {
        transaction.update(fingerprintRef, { currentVersion: nextVersion, updatedAtMs });
      } else {
        transaction.create(fingerprintRef, {
          fingerprint: nextFingerprint, questionId: input.questionId, currentVersion: nextVersion,
          createdAtMs: updatedAtMs, updatedAtMs,
        });
      }
      transaction.update(questionRef, {
        ...content,
        provenance,
        searchTokens: nextSearchTokens,
        contentFingerprint: nextFingerprint,
        version: nextVersion,
        reviewState: "DRAFT",
        updatedAtMs,
        updatedBy: input.actorId,
        currentReviewId: FieldValue.delete(),
      });
      return updated;
    });
  }
}
