import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { buildMasterQuestionSearchTokens } from "../domain/master-question-search.js";
import {
  answerSelectionMatchesProtectedKey,
  canPublishCanonicalQuestion,
  validateIndependentAnswerSelection,
  validateProtectedAnswerKey,
  type CanonicalQuestionRecord,
  type CanonicalQuestionVersion,
  type ProtectedCanonicalAnswerKey,
  type QuestionReviewDecision,
} from "../domain/master-question.js";

export class MasterQuestionWorkflowError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) {
    super(message);
    this.name = "MasterQuestionWorkflowError";
  }
}

const validId = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{1,127}$/.test(value);

const reviewIdFor = (version: number, reviewerId: string) => `v${version}_${reviewerId}`;

export interface SubmitMasterQuestionInput {
  questionId: string;
  expectedVersion: number;
  actorId: string;
}

export interface DecideMasterQuestionReviewInput {
  questionId: string;
  questionVersion: number;
  reviewerId: string;
  decision: QuestionReviewDecision["decision"];
  selectedOptionIds: string[];
  note: string;
}

export interface PublishMasterQuestionInput {
  questionId: string;
  expectedVersion: number;
  actorId: string;
  reason: string;
}

/**
 * Owns the review and publication state machine. Every transition and its audit
 * event are committed in the same Firestore transaction.
 */
export class MasterQuestionWorkflowStore {
  constructor(private readonly db: Firestore, private readonly now: () => number = Date.now) {}

  async submitForReview(input: SubmitMasterQuestionInput): Promise<CanonicalQuestionRecord> {
    if (!validId(input.questionId) || !validId(input.actorId) ||
        !Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 1) {
      throw new MasterQuestionWorkflowError("A valid question, actor and expected version are required.", "INVALID_SUBMISSION", 400);
    }
    const now = this.now();
    if (!Number.isSafeInteger(now) || now < 0) {
      throw new MasterQuestionWorkflowError("The workflow clock returned an invalid timestamp.", "INVALID_TIMESTAMP", 500);
    }
    const questionRef = this.db.collection("master_questions").doc(input.questionId);
    const versionRef = questionRef.collection("versions").doc(String(input.expectedVersion));
    const auditRef = this.db.collection("audit_logs").doc();

    return this.db.runTransaction(async (tx) => {
      const [questionSnapshot, versionSnapshot] = await Promise.all([
        tx.get(questionRef), tx.get(versionRef),
      ]);
      if (!questionSnapshot.exists) throw new MasterQuestionWorkflowError("The question does not exist.", "QUESTION_NOT_FOUND", 404);
      const current = questionSnapshot.data() as CanonicalQuestionRecord;
      if (current.version !== input.expectedVersion) {
        throw new MasterQuestionWorkflowError("The question changed. Reload it before submitting for review.", "QUESTION_VERSION_CONFLICT", 409);
      }
      const unpublishedDraft = current.publicationState === "UNPUBLISHED" && current.reviewState === "DRAFT";
      const unpublishedRevisionOfPublishedQuestion = current.publicationState === "PUBLISHED" &&
        current.reviewState === "DRAFT" && Number.isSafeInteger(current.publishedVersion) &&
        current.publishedVersion! < current.version;
      if (!unpublishedDraft && !unpublishedRevisionOfPublishedQuestion) {
        throw new MasterQuestionWorkflowError("Only a new unpublished draft version can enter review.", "QUESTION_NOT_SUBMITTABLE", 409);
      }
      if (!versionSnapshot.exists) throw new MasterQuestionWorkflowError("The immutable question version is missing.", "QUESTION_VERSION_MISSING", 409);

      const updated: CanonicalQuestionRecord = {
        ...current, reviewState: "PENDING_REVIEW", updatedAtMs: now, updatedBy: input.actorId,
      };
      tx.update(questionRef, { reviewState: "PENDING_REVIEW", updatedAtMs: now, updatedBy: input.actorId });
      tx.create(auditRef, {
        actorId: input.actorId, action: "MASTER_QUESTION_SUBMITTED_FOR_REVIEW",
        targetId: input.questionId, summary: `Submitted canonical question version ${input.expectedVersion} for independent review.`,
        createdAt: FieldValue.serverTimestamp(),
      });
      return updated;
    });
  }

  async decideReview(input: DecideMasterQuestionReviewInput): Promise<QuestionReviewDecision> {
    if (!validId(input.questionId) || !validId(input.reviewerId) ||
        !Number.isSafeInteger(input.questionVersion) || input.questionVersion < 1 ||
        !["APPROVED", "REJECTED", "CHANGES_REQUESTED"].includes(input.decision) ||
        typeof input.note !== "string" || input.note.trim().length < 8 || input.note.trim().length > 800 ||
        !Array.isArray(input.selectedOptionIds)) {
      throw new MasterQuestionWorkflowError("Provide a valid version-specific decision, answer selection and review note of 8–800 characters.", "INVALID_REVIEW_DECISION", 400);
    }
    const now = this.now();
    if (!Number.isSafeInteger(now) || now < 0) {
      throw new MasterQuestionWorkflowError("The workflow clock returned an invalid timestamp.", "INVALID_TIMESTAMP", 500);
    }
    const questionRef = this.db.collection("master_questions").doc(input.questionId);
    const versionRef = questionRef.collection("versions").doc(String(input.questionVersion));
    const answerKeyRef = questionRef.collection("answer_keys").doc(String(input.questionVersion));
    const reviewRef = questionRef.collection("reviews").doc(reviewIdFor(input.questionVersion, input.reviewerId));
    const auditRef = this.db.collection("audit_logs").doc();

    return this.db.runTransaction(async (tx) => {
      const [questionSnapshot, versionSnapshot, answerKeySnapshot, existingReview] = await Promise.all([
        tx.get(questionRef), tx.get(versionRef), tx.get(answerKeyRef), tx.get(reviewRef),
      ]);
      if (!questionSnapshot.exists) throw new MasterQuestionWorkflowError("The question does not exist.", "QUESTION_NOT_FOUND", 404);
      const current = questionSnapshot.data() as CanonicalQuestionRecord;
      if (current.version !== input.questionVersion) {
        throw new MasterQuestionWorkflowError("This review targets an outdated question version. Reload the latest version.", "QUESTION_VERSION_CONFLICT", 409);
      }
      const pendingUnpublishedQuestion = current.publicationState === "UNPUBLISHED";
      const pendingPublishedRevision = current.publicationState === "PUBLISHED" &&
        Number.isSafeInteger(current.publishedVersion) && current.publishedVersion! < current.version;
      if ((!pendingUnpublishedQuestion && !pendingPublishedRevision) || current.reviewState !== "PENDING_REVIEW") {
        throw new MasterQuestionWorkflowError("Only a new unpublished version awaiting review can receive a decision.", "QUESTION_NOT_PENDING", 409);
      }
      if (!versionSnapshot.exists) throw new MasterQuestionWorkflowError("The immutable question version is missing.", "QUESTION_VERSION_MISSING", 409);
      if (!answerKeySnapshot.exists) throw new MasterQuestionWorkflowError("The protected answer key for this version is missing.", "QUESTION_ANSWER_KEY_MISSING", 409);
      const version = versionSnapshot.data() as CanonicalQuestionVersion;
      const answerKey = answerKeySnapshot.data() as ProtectedCanonicalAnswerKey;
      if (version.createdBy === input.reviewerId || current.createdBy === input.reviewerId) {
        throw new MasterQuestionWorkflowError("Authors cannot independently review their own questions.", "INDEPENDENT_REVIEW_REQUIRED", 403);
      }
      if (existingReview.exists) {
        throw new MasterQuestionWorkflowError("This reviewer has already decided this question version.", "REVIEW_ALREADY_RECORDED", 409);
      }

      const answerKeyValidation = validateProtectedAnswerKey(version.content, answerKey);
      if (!answerKeyValidation.valid || answerKey.questionId !== input.questionId || answerKey.version !== input.questionVersion) {
        throw new MasterQuestionWorkflowError("The protected answer key for this version is invalid.", "INVALID_PROTECTED_ANSWER_KEY", 409);
      }
      const selectionValidation = validateIndependentAnswerSelection(version.content, input.selectedOptionIds);
      if (!selectionValidation.valid) {
        throw new MasterQuestionWorkflowError("Select valid answer option(s) from this exact question version before deciding the review.", "INVALID_REVIEW_ANSWER", 400);
      }

      const answerVerification = answerSelectionMatchesProtectedKey(answerKey.correctOptionIds, input.selectedOptionIds)
        ? "MATCH" as const
        : "MISMATCH" as const;
      const recordedDecision = input.decision === "APPROVED" && answerVerification === "MISMATCH"
        ? "CHANGES_REQUESTED" as const
        : input.decision;
      const decision: QuestionReviewDecision = {
        id: reviewRef.id,
        questionId: input.questionId,
        questionVersion: input.questionVersion,
        reviewerId: input.reviewerId,
        decision: recordedDecision,
        requestedDecision: input.decision,
        selectedOptionIds: [...input.selectedOptionIds],
        answerVerification,
        note: input.note.trim(),
        decidedAtMs: now,
      };

      tx.create(reviewRef, decision);
      tx.update(questionRef, {
        reviewState: recordedDecision,
        currentReviewId: decision.id,
        updatedAtMs: now,
      });
      tx.create(auditRef, {
        actorId: input.reviewerId, action: "MASTER_QUESTION_REVIEW_DECIDED",
        targetId: input.questionId,
        summary: `Version ${input.questionVersion}: requested ${input.decision}, recorded ${recordedDecision}; independent answer check ${answerVerification}. ${decision.note}`,
        createdAt: FieldValue.serverTimestamp(),
      });
      return decision;
    });
  }
  async publish(input: PublishMasterQuestionInput): Promise<CanonicalQuestionRecord> {
    if (!validId(input.questionId) || !validId(input.actorId) ||
        !Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 1 ||
        typeof input.reason !== "string" || input.reason.trim().length < 8 || input.reason.trim().length > 800) {
      throw new MasterQuestionWorkflowError("A valid question, actor and expected version are required.", "INVALID_PUBLICATION", 400);
    }
    const now = this.now();
    if (!Number.isSafeInteger(now) || now < 0) {
      throw new MasterQuestionWorkflowError("The workflow clock returned an invalid timestamp.", "INVALID_TIMESTAMP", 500);
    }
    const questionRef = this.db.collection("master_questions").doc(input.questionId);
    const versionRef = questionRef.collection("versions").doc(String(input.expectedVersion));
    const answerKeyRef = questionRef.collection("answer_keys").doc(String(input.expectedVersion));
    const auditRef = this.db.collection("audit_logs").doc();

    return this.db.runTransaction(async (tx) => {
      const [questionSnapshot, versionSnapshot, answerKeySnapshot] = await Promise.all([
        tx.get(questionRef), tx.get(versionRef), tx.get(answerKeyRef),
      ]);
      if (!questionSnapshot.exists) throw new MasterQuestionWorkflowError("The question does not exist.", "QUESTION_NOT_FOUND", 404);
      const current = questionSnapshot.data() as CanonicalQuestionRecord;
      if (current.publicationState === "PUBLISHED" && current.publishedVersion === input.expectedVersion) return current;
      if (current.version !== input.expectedVersion) {
        throw new MasterQuestionWorkflowError("The question changed. Reload it before publication.", "QUESTION_VERSION_CONFLICT", 409);
      }
      if (!versionSnapshot.exists || !answerKeySnapshot.exists) {
        throw new MasterQuestionWorkflowError("The exact question version or its protected answer key is missing.", "QUESTION_PUBLICATION_EVIDENCE_MISSING", 409);
      }
      const version = versionSnapshot.data() as CanonicalQuestionVersion;
      const answerKey = answerKeySnapshot.data() as ProtectedCanonicalAnswerKey;
      if (version.questionId !== input.questionId || version.version !== input.expectedVersion ||
          answerKey.questionId !== input.questionId || answerKey.version !== input.expectedVersion ||
          !validateProtectedAnswerKey(version.content, answerKey).valid) {
        throw new MasterQuestionWorkflowError("The version-bound protected answer key is invalid.", "INVALID_ANSWER_KEY", 409);
      }
      if (current.reviewState !== "APPROVED" || !current.currentReviewId) {
        throw new MasterQuestionWorkflowError("An independently approved review decision is required before publication.", "QUESTION_NOT_APPROVED", 409);
      }
      const reviewRef = questionRef.collection("reviews").doc(current.currentReviewId);
      const reviewSnapshot = await tx.get(reviewRef);
      if (!reviewSnapshot.exists) {
        throw new MasterQuestionWorkflowError("The current independent review evidence is missing.", "REVIEW_EVIDENCE_MISSING", 409);
      }
      const review = reviewSnapshot.data() as QuestionReviewDecision;
      if (review.questionVersion !== input.expectedVersion || review.decision !== "APPROVED" ||
          review.reviewerId === current.createdBy || review.reviewerId === version.createdBy) {
        throw new MasterQuestionWorkflowError("The current version does not have a valid independent approval.", "INVALID_REVIEW_EVIDENCE", 409);
      }
      if (!canPublishCanonicalQuestion(current)) {
        throw new MasterQuestionWorkflowError("The question's review state, publication state, source or usage rights do not permit publication.", "QUESTION_NOT_PUBLISHABLE", 422);
      }

      const published: CanonicalQuestionRecord = {
        ...current, publicationState: "PUBLISHED", publishedAtMs: now, publishedVersion: input.expectedVersion,
        searchTokens: buildMasterQuestionSearchTokens(version.content, version.provenance),
      };
      tx.update(questionRef, {
        publicationState: "PUBLISHED", publishedAtMs: now, publishedVersion: input.expectedVersion,
        searchTokens: buildMasterQuestionSearchTokens(version.content, version.provenance),
        updatedAtMs: now, updatedBy: input.actorId,
      });
      tx.create(auditRef, {
        actorId: input.actorId, action: "MASTER_QUESTION_PUBLISHED",
        targetId: input.questionId,
        summary: `Published canonical question version ${input.expectedVersion}. Reason: ${input.reason.trim()}`,
        createdAt: FieldValue.serverTimestamp(),
      });
      return published;
    });
  }
}
