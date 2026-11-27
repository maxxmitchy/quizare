/**
 * Canonical master-question contract.
 * Editorial/domain model only; persistence and authorization belong to trusted services.
 * Protected answer keys are deliberately separate from public question content.
 */
export const QUESTION_TYPES = ["SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE"] as const;
export type CanonicalQuestionType = (typeof QUESTION_TYPES)[number];
export const QUESTION_DIFFICULTIES = ["FOUNDATIONAL", "INTERMEDIATE", "ADVANCED", "EXPERT"] as const;
export type CanonicalQuestionDifficulty = (typeof QUESTION_DIFFICULTIES)[number];
export const QUESTION_REVIEW_STATES = ["DRAFT", "PENDING_REVIEW", "CHANGES_REQUESTED", "APPROVED", "REJECTED"] as const;
export type QuestionReviewState = (typeof QUESTION_REVIEW_STATES)[number];
export const QUESTION_PUBLICATION_STATES = ["UNPUBLISHED", "PUBLISHED", "RETIRED", "ARCHIVED"] as const;
export type QuestionPublicationState = (typeof QUESTION_PUBLICATION_STATES)[number];
export const QUESTION_RIGHTS_STATES = ["ORIGINAL", "PUBLIC_DOMAIN", "CC_BY", "CC_BY_SA", "CC_BY_NC", "LICENSED", "PERMISSION_PENDING", "UNKNOWN"] as const;
export type QuestionRightsState = (typeof QUESTION_RIGHTS_STATES)[number];

export interface CanonicalQuestionOption { id: string; text: string; }
export interface QuestionProvenance {
  sourceTitle: string;
  sourceUrl?: string;
  sourceReference?: string;
  authorOrPublisher?: string;
  attributionText?: string;
  rightsState: QuestionRightsState;
  licenceName?: string;
  licenceUrl?: string;
  permissionEvidenceRef?: string;
}
export interface QuestionTaxonomy { subjectId: string; topicId: string; subtopicId?: string; }
export interface CanonicalQuestionContent {
  questionType: CanonicalQuestionType;
  stem: string;
  options: CanonicalQuestionOption[];
  explanation: string;
  difficulty: CanonicalQuestionDifficulty;
  taxonomy: QuestionTaxonomy;
  tags: string[];
}
export interface CanonicalQuestionDraft extends CanonicalQuestionContent { provenance: QuestionProvenance; }
export interface CanonicalQuestionRecord extends CanonicalQuestionContent {
  id: string;
  version: number;
  provenance: QuestionProvenance;
  reviewState: QuestionReviewState;
  publicationState: QuestionPublicationState;
  createdAtMs: number;
  updatedAtMs: number;
  createdBy: string;
  updatedBy: string;
  /** Bounded prefix-token index used only by trusted indexed search. */
  searchTokens?: string[];
  /** SHA-256 of normalized question type, stem and order-independent option texts. */
  contentFingerprint?: string;
  /** Trusted import provenance used only to make CSV staging retries idempotent. */
  importSource?: { batchId: string; rowNumber: number };
  currentReviewId?: string;
  publishedAtMs?: number;
  publishedVersion?: number;
  retiredAtMs?: number;
  archivedAtMs?: number;
}
/** Immutable content snapshot for one editorial revision. */
export interface CanonicalQuestionVersion {
  questionId: string;
  version: number;
  content: CanonicalQuestionContent;
  provenance: QuestionProvenance;
  changeSummary: string;
  createdAtMs: number;
  createdBy: string;
}
export interface ProtectedCanonicalAnswerKey {
  questionId: string;
  version: number;
  correctOptionIds: string[];
  createdAtMs: number;
  createdBy: string;
}
export interface QuestionReviewDecision {
  id: string;
  questionId: string;
  questionVersion: number;
  reviewerId: string;
  decision: "APPROVED" | "REJECTED" | "CHANGES_REQUESTED";
  /** The reviewer's requested decision before the protected-key answer check. */
  requestedDecision?: "APPROVED" | "REJECTED" | "CHANGES_REQUESTED";
  /** The reviewer’s own answer selection; never populated from the protected key. */
  selectedOptionIds?: string[];
  /** Server-side comparison result. The correct option IDs remain protected. */
  answerVerification?: "MATCH" | "MISMATCH";
  note: string;
  decidedAtMs: number;
}
export interface QuestionTaxonomyNode {
  id: string;
  name: string;
  slug: string;
  level: "SUBJECT" | "TOPIC" | "SUBTOPIC";
  parentId: string | null;
  description?: string;
  active: boolean;
  sortOrder: number;
  createdAtMs: number;
  updatedAtMs: number;
}
export interface ValidationIssue { path: string; code: string; message: string; }
export interface ValidationResult { valid: boolean; issues: ValidationIssue[]; }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isOneOf = <T extends readonly string[]>(value: unknown, values: T): value is T[number] =>
  typeof value === "string" && (values as readonly string[]).includes(value);
const hasText = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;
const validId = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{1,127}$/.test(value);
const validTaxonomyId = (value: unknown): value is string =>
  typeof value === "string" && /^[a-z0-9][a-z0-9_-]{1,79}$/.test(value);
const PUBLISHABLE_RIGHTS: readonly QuestionRightsState[] = ["ORIGINAL", "PUBLIC_DOMAIN", "CC_BY", "CC_BY_SA", "LICENSED"];

/** Validates stable identity, monotonic version metadata and editorial audit actors. */
export function validateCanonicalQuestionIdentity(input: unknown): ValidationResult {
  if (!isRecord(input)) return { valid: false, issues: [{ path: "$", code: "OBJECT_REQUIRED", message: "Question identity must be an object." }] };
  const issues: ValidationIssue[] = [];
  if (!validId(input.id)) issues.push({ path: "id", code: "INVALID_QUESTION_ID", message: "Question IDs must be stable non-empty identifiers." });
  if (!Number.isSafeInteger(input.version) || (input.version as number) < 1) issues.push({ path: "version", code: "INVALID_VERSION", message: "Question versions must be positive integers." });
  if (!Number.isSafeInteger(input.createdAtMs) || (input.createdAtMs as number) < 0) issues.push({ path: "createdAtMs", code: "INVALID_TIMESTAMP", message: "Creation time must be integer milliseconds." });
  if (!Number.isSafeInteger(input.updatedAtMs) || (input.updatedAtMs as number) < 0) issues.push({ path: "updatedAtMs", code: "INVALID_TIMESTAMP", message: "Update time must be integer milliseconds." });
  if (typeof input.createdAtMs === "number" && typeof input.updatedAtMs === "number" && input.updatedAtMs < input.createdAtMs) {
    issues.push({ path: "updatedAtMs", code: "UPDATE_BEFORE_CREATION", message: "A question cannot be updated before it was created." });
  }
  if (!validId(input.createdBy)) issues.push({ path: "createdBy", code: "INVALID_ACTOR", message: "A valid creating actor is required." });
  if (!validId(input.updatedBy)) issues.push({ path: "updatedBy", code: "INVALID_ACTOR", message: "A valid updating actor is required." });
  return { valid: issues.length === 0, issues };
}

/** Validates editorial content before it is persisted or imported. */
export function validateCanonicalQuestionDraft(input: unknown): ValidationResult {
  const issues: ValidationIssue[] = [];
  const add = (path: string, code: string, message: string) => issues.push({ path, code, message });
  if (!isRecord(input)) return { valid: false, issues: [{ path: "$", code: "OBJECT_REQUIRED", message: "Question data must be an object." }] };

  if (!isOneOf(input.questionType, QUESTION_TYPES)) add("questionType", "INVALID_QUESTION_TYPE", "Choose a supported question format.");
  if (!hasText(input.stem) || input.stem.trim().length < 12 || input.stem.trim().length > 2000) add("stem", "INVALID_STEM", "The question stem must contain 12–2,000 characters.");
  if (!hasText(input.explanation) || input.explanation.trim().length < 12 || input.explanation.trim().length > 4000) add("explanation", "INVALID_EXPLANATION", "The explanation must contain 12–4,000 characters.");
  if (!isOneOf(input.difficulty, QUESTION_DIFFICULTIES)) add("difficulty", "INVALID_DIFFICULTY", "Choose a supported difficulty.");

  const options = Array.isArray(input.options) ? input.options : [];
  if (!Array.isArray(input.options)) add("options", "OPTIONS_REQUIRED", "Provide an options array.");
  else if (options.length < 2 || options.length > 8) add("options", "INVALID_OPTION_COUNT", "Provide between two and eight options.");
  else {
    const ids = new Set<string>();
    const texts = new Set<string>();
    options.forEach((option, index) => {
      if (!isRecord(option) || !validId(option.id) || !hasText(option.text) || option.text.trim().length > 500) {
        add("options[" + index + "]", "INVALID_OPTION", "Each option needs a stable ID and 1–500 characters of text.");
        return;
      }
      if (ids.has(option.id)) add("options[" + index + "].id", "DUPLICATE_OPTION_ID", "Option IDs must be unique within a question.");
      ids.add(option.id);
      const normalized = option.text.trim().toLocaleLowerCase();
      if (texts.has(normalized)) add("options[" + index + "].text", "DUPLICATE_OPTION_TEXT", "Option text must be distinct.");
      texts.add(normalized);
    });
  }
  if (input.questionType === "TRUE_FALSE" && options.length !== 2) add("options", "TRUE_FALSE_REQUIRES_TWO_OPTIONS", "True/false questions must have exactly two options.");

  if (!isRecord(input.taxonomy)) add("taxonomy", "TAXONOMY_REQUIRED", "Subject and topic taxonomy are required.");
  else {
    if (!validTaxonomyId(input.taxonomy.subjectId)) add("taxonomy.subjectId", "INVALID_SUBJECT_ID", "Choose a valid subject.");
    if (!validTaxonomyId(input.taxonomy.topicId)) add("taxonomy.topicId", "INVALID_TOPIC_ID", "Choose a valid topic.");
    if (input.taxonomy.subtopicId !== undefined && !validTaxonomyId(input.taxonomy.subtopicId)) add("taxonomy.subtopicId", "INVALID_SUBTOPIC_ID", "Choose a valid subtopic.");
  }

  if (!Array.isArray(input.tags) || input.tags.length > 20 || input.tags.some((tag) => !hasText(tag) || tag.trim().length > 40)) {
    add("tags", "INVALID_TAGS", "Provide up to 20 non-empty tags, each no longer than 40 characters.");
  } else {
    const tags = input.tags.map((tag) => tag.trim().toLocaleLowerCase());
    if (new Set(tags).size !== tags.length) add("tags", "DUPLICATE_TAGS", "Tags must be unique.");
  }

  if (!isRecord(input.provenance)) add("provenance", "PROVENANCE_REQUIRED", "Source and rights metadata are required.");
  else {
    if (!hasText(input.provenance.sourceTitle) || input.provenance.sourceTitle.trim().length > 300) add("provenance.sourceTitle", "INVALID_SOURCE_TITLE", "Provide a source title of up to 300 characters.");
    if (input.provenance.sourceUrl !== undefined) {
      try {
        const url = new URL(String(input.provenance.sourceUrl));
        if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Unsupported protocol");
      } catch { add("provenance.sourceUrl", "INVALID_SOURCE_URL", "Source URL must be a valid HTTP or HTTPS URL."); }
    }
    if (!isOneOf(input.provenance.rightsState, QUESTION_RIGHTS_STATES)) add("provenance.rightsState", "INVALID_RIGHTS_STATE", "Select an explicit rights status.");
    if (input.provenance.rightsState === "LICENSED" && (!hasText(input.provenance.licenceName) || !hasText(input.provenance.permissionEvidenceRef))) {
      add("provenance", "LICENSE_EVIDENCE_REQUIRED", "Licensed material requires a licence name and permission evidence reference.");
    }
    if (["CC_BY", "CC_BY_SA", "CC_BY_NC"].includes(String(input.provenance.rightsState)) && !hasText(input.provenance.attributionText)) add("provenance.attributionText", "ATTRIBUTION_REQUIRED", "Attribution text is required for Creative Commons material.");
  }
  return { valid: issues.length === 0, issues };
}

/** Validates hierarchy shape; parent existence and ownership are repository checks. */
export function validateQuestionTaxonomyNode(input: unknown): ValidationResult {
  if (!isRecord(input)) return { valid: false, issues: [{ path: "$", code: "OBJECT_REQUIRED", message: "Taxonomy data must be an object." }] };
  const issues: ValidationIssue[] = [];
  if (!validTaxonomyId(input.id)) issues.push({ path: "id", code: "INVALID_TAXONOMY_ID", message: "Taxonomy IDs must be stable lowercase identifiers." });
  if (!hasText(input.name) || input.name.trim().length > 100) issues.push({ path: "name", code: "INVALID_TAXONOMY_NAME", message: "Provide a taxonomy name of up to 100 characters." });
  if (typeof input.slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug)) issues.push({ path: "slug", code: "INVALID_TAXONOMY_SLUG", message: "Use a lowercase, hyphen-separated slug." });
  if (!isOneOf(input.level, ["SUBJECT", "TOPIC", "SUBTOPIC"] as const)) issues.push({ path: "level", code: "INVALID_TAXONOMY_LEVEL", message: "Choose a supported taxonomy level." });
  if (input.level === "SUBJECT" && input.parentId !== null) issues.push({ path: "parentId", code: "SUBJECT_PARENT_FORBIDDEN", message: "A subject must be a root taxonomy node." });
  if ((input.level === "TOPIC" || input.level === "SUBTOPIC") && !validTaxonomyId(input.parentId)) issues.push({ path: "parentId", code: "TAXONOMY_PARENT_REQUIRED", message: "Topics and subtopics require a valid parent ID." });
  if (typeof input.active !== "boolean") issues.push({ path: "active", code: "INVALID_ACTIVE_FLAG", message: "Taxonomy active state must be explicit." });
  if (!Number.isSafeInteger(input.sortOrder) || (input.sortOrder as number) < 0) issues.push({ path: "sortOrder", code: "INVALID_SORT_ORDER", message: "Sort order must be a non-negative integer." });
  for (const field of ["createdAtMs", "updatedAtMs"] as const) {
    if (!Number.isSafeInteger(input[field]) || (input[field] as number) < 0) issues.push({ path: field, code: "INVALID_TIMESTAMP", message: "Timestamps must be non-negative integer milliseconds." });
  }
  return { valid: issues.length === 0, issues };
}

/** Publication requires independent approval, a traceable source and commercially usable rights. */
export function canPublishCanonicalQuestion(
  record: Pick<CanonicalQuestionRecord, "reviewState" | "publicationState" | "provenance"> &
    Partial<Pick<CanonicalQuestionRecord, "version" | "publishedVersion">>,
): boolean {
  const firstPublication = record.publicationState === "UNPUBLISHED";
  const approvedReplacement = record.publicationState === "PUBLISHED" &&
    Number.isSafeInteger(record.version) && Number.isSafeInteger(record.publishedVersion) &&
    (record.publishedVersion as number) < (record.version as number);
  return record.reviewState === "APPROVED" &&
    (firstPublication || approvedReplacement) &&
    PUBLISHABLE_RIGHTS.includes(record.provenance.rightsState) &&
    hasText(record.provenance.sourceTitle) &&
    (record.provenance.rightsState !== "LICENSED" ||
      (hasText(record.provenance.licenceName) && hasText(record.provenance.permissionEvidenceRef))) &&
    (!["CC_BY", "CC_BY_SA"].includes(record.provenance.rightsState) || hasText(record.provenance.attributionText));
}

/** Answer-key references are bound to one immutable question version. */
export function validateProtectedAnswerKey(
  content: Pick<CanonicalQuestionContent, "questionType" | "options">,
  answerKey: ProtectedCanonicalAnswerKey,
): ValidationResult {
  const issues: ValidationIssue[] = [];
  if (!validId(answerKey.questionId)) issues.push({ path: "questionId", code: "INVALID_QUESTION_ID", message: "A valid question ID is required." });
  if (!Number.isSafeInteger(answerKey.version) || answerKey.version < 1) issues.push({ path: "version", code: "INVALID_VERSION", message: "Answer keys must target a positive question version." });
  if (!Number.isSafeInteger(answerKey.createdAtMs) || answerKey.createdAtMs < 0) issues.push({ path: "createdAtMs", code: "INVALID_TIMESTAMP", message: "A valid creation timestamp is required." });
  if (!validId(answerKey.createdBy)) issues.push({ path: "createdBy", code: "INVALID_ACTOR", message: "A valid creating actor is required." });
  const optionIds = new Set(content.options.map((option) => option.id));
  const answers = answerKey.correctOptionIds;
  if (!Array.isArray(answers) || answers.length < 1) issues.push({ path: "correctOptionIds", code: "ANSWER_REQUIRED", message: "At least one correct option is required." });
  else {
    if (answers.some((id) => !optionIds.has(id))) issues.push({ path: "correctOptionIds", code: "UNKNOWN_OPTION", message: "Every correct answer must reference an option in this question version." });
    if (new Set(answers).size !== answers.length) issues.push({ path: "correctOptionIds", code: "DUPLICATE_ANSWER", message: "Correct option IDs must be unique." });
    if (content.questionType !== "MULTIPLE_CHOICE" && answers.length !== 1) issues.push({ path: "correctOptionIds", code: "SINGLE_ANSWER_REQUIRED", message: "This question type requires exactly one correct option." });
  }
  return { valid: issues.length === 0, issues };
}


/** Validates an independent reviewer's answer selection against the immutable option set. */
export function validateIndependentAnswerSelection(
  content: Pick<CanonicalQuestionContent, "questionType" | "options">,
  selectedOptionIds: unknown,
): ValidationResult {
  const issues: ValidationIssue[] = [];
  if (!Array.isArray(selectedOptionIds) || selectedOptionIds.length < 1 || selectedOptionIds.length > 8) {
    return {
      valid: false,
      issues: [{ path: "selectedOptionIds", code: "INVALID_SELECTION_COUNT", message: "Select one or more options before submitting the review." }],
    };
  }

  const optionIds = new Set(content.options.map((option) => option.id));
  const seen = new Set<string>();
  selectedOptionIds.forEach((optionId, index) => {
    if (typeof optionId !== "string" || !validId(optionId) || !optionIds.has(optionId)) {
      issues.push({ path: `selectedOptionIds[${index}]`, code: "UNKNOWN_SELECTED_OPTION", message: "Every selected answer must belong to this question version." });
      return;
    }
    if (seen.has(optionId)) {
      issues.push({ path: `selectedOptionIds[${index}]`, code: "DUPLICATE_SELECTED_OPTION", message: "Selected options must be unique." });
    }
    seen.add(optionId);
  });

  if (content.questionType !== "MULTIPLE_CHOICE" && selectedOptionIds.length !== 1) {
    issues.push({ path: "selectedOptionIds", code: "SINGLE_SELECTION_REQUIRED", message: "Select exactly one answer for this question type." });
  }
  return { valid: issues.length === 0, issues };
}

/** Compares answer selections as sets, so option order never affects verification. */
export function answerSelectionMatchesProtectedKey(
  correctOptionIds: string[],
  selectedOptionIds: string[],
): boolean {
  const selected = new Set(selectedOptionIds);
  const correct = new Set(correctOptionIds);
  return selected.size === correct.size && [...correct].every((optionId) => selected.has(optionId));
}
