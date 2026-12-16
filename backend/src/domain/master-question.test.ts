import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canPublishCanonicalQuestion, validateCanonicalQuestionDraft, validateCanonicalQuestionIdentity,
  answerSelectionMatchesProtectedKey, validateIndependentAnswerSelection,
  validateProtectedAnswerKey, validateQuestionTaxonomyNode,
  type CanonicalQuestionDraft,
} from "./master-question.js";

const draft: CanonicalQuestionDraft = {
  questionType: "SINGLE_CHOICE",
  stem: "Which receptor is preferentially blocked by metoprolol?",
  options: [
    { id: "option_a", text: "Beta-1 adrenergic receptor" },
    { id: "option_b", text: "Beta-2 adrenergic receptor" },
    { id: "option_c", text: "Alpha-1 adrenergic receptor" },
    { id: "option_d", text: "Muscarinic receptor" },
  ],
  explanation: "Metoprolol is relatively selective for beta-1 adrenergic receptors at usual doses.",
  difficulty: "INTERMEDIATE",
  taxonomy: { subjectId: "pharmacology", topicId: "autonomic_pharmacology", subtopicId: "adrenergic_blockers" },
  tags: ["cardiology", "beta-blockers"],
  provenance: {
    sourceTitle: "British National Formulary", sourceReference: "Section 2.4",
    rightsState: "LICENSED", licenceName: "Institutional educational licence",
    permissionEvidenceRef: "permissions/BNF-2026",
  },
};

describe("canonical master-question schema", () => {
  it("validates stable identity, positive versions and audit timestamps", () => {
    assert.equal(validateCanonicalQuestionIdentity({
      id: "question_123", version: 1, createdAtMs: 100, updatedAtMs: 100,
      createdBy: "editor_123", updatedBy: "editor_123",
    }).valid, true);
    const invalid = validateCanonicalQuestionIdentity({
      id: "", version: 0, createdAtMs: 200, updatedAtMs: 100,
      createdBy: "", updatedBy: "editor_123",
    });
    assert.equal(invalid.valid, false);
    assert.ok(invalid.issues.some((issue) => issue.code === "INVALID_VERSION"));
    assert.ok(invalid.issues.some((issue) => issue.code === "UPDATE_BEFORE_CREATION"));
  });
  it("accepts a complete provenance-backed editorial draft", () => {
    assert.deepEqual(validateCanonicalQuestionDraft(draft), { valid: true, issues: [] });
  });
  it("rejects malformed content, duplicate option identity/text and invalid taxonomy IDs", () => {
    const result = validateCanonicalQuestionDraft({
      ...draft, stem: "Short",
      options: [{ id: "same", text: "Yes" }, { id: "same", text: " yes " }],
      taxonomy: { subjectId: "", topicId: "topic" },
    });
    assert.equal(result.valid, false);
    for (const code of ["INVALID_STEM", "DUPLICATE_OPTION_ID", "DUPLICATE_OPTION_TEXT", "INVALID_SUBJECT_ID"]) {
      assert.ok(result.issues.some((issue) => issue.code === code), code);
    }
  });
  it("requires attribution for Creative Commons material", () => {
    const result = validateCanonicalQuestionDraft({ ...draft, provenance: { sourceTitle: "Open resource", rightsState: "CC_BY" } });
    assert.ok(result.issues.some((issue) => issue.code === "ATTRIBUTION_REQUIRED"));
  });
  it("requires permission evidence for licensed material", () => {
    const result = validateCanonicalQuestionDraft({ ...draft, provenance: { sourceTitle: "Reference", rightsState: "LICENSED" } });
    assert.ok(result.issues.some((issue) => issue.code === "LICENSE_EVIDENCE_REQUIRED"));
  });
  it("requires independent approval and commercially usable rights before publication", () => {
    const base = { ...draft, reviewState: "APPROVED" as const, publicationState: "UNPUBLISHED" as const };
    assert.equal(canPublishCanonicalQuestion(base), true);
    assert.equal(canPublishCanonicalQuestion({ ...base, provenance: { ...base.provenance, rightsState: "PERMISSION_PENDING" } }), false);
    assert.equal(canPublishCanonicalQuestion({ ...base, provenance: { ...base.provenance, rightsState: "CC_BY_NC" } }), false);
    assert.equal(canPublishCanonicalQuestion({ ...base, reviewState: "PENDING_REVIEW" }), false);
    assert.equal(canPublishCanonicalQuestion({ ...base, publicationState: "PUBLISHED" }), false);
    assert.equal(canPublishCanonicalQuestion({ ...base, publicationState: "PUBLISHED", version: 2, publishedVersion: 1 }), true);
    assert.equal(canPublishCanonicalQuestion({ ...base, publicationState: "PUBLISHED", version: 2, publishedVersion: 2 }), false);

    assert.equal(canPublishCanonicalQuestion({ ...base, provenance: { ...base.provenance, permissionEvidenceRef: "" } }), false);
  });
  it("binds answer keys to option IDs and rejects unknown or duplicate answers", () => {
    const result = validateProtectedAnswerKey(draft, {
      questionId: "question_123", version: 2,
      correctOptionIds: ["option_a", "missing_option", "option_a"],
      createdAtMs: 1_800_000_000_000, createdBy: "editor_123",
    });
    assert.equal(result.valid, false);
    assert.ok(result.issues.some((issue) => issue.code === "UNKNOWN_OPTION"));
    assert.ok(result.issues.some((issue) => issue.code === "DUPLICATE_ANSWER"));
  });
  it("allows multiple correct answers only for multiple-choice questions", () => {
    const result = validateProtectedAnswerKey({ ...draft, questionType: "MULTIPLE_CHOICE" }, {
      questionId: "question_123", version: 1, correctOptionIds: ["option_a", "option_b"],
      createdAtMs: 1_800_000_000_000, createdBy: "editor_123",
    });
    assert.equal(result.valid, true);
  });
  it("validates a reviewer's selected option without exposing the protected answer", () => {
    const valid = validateIndependentAnswerSelection(draft, ["option_b"]);
    assert.equal(valid.valid, true);
    assert.equal(answerSelectionMatchesProtectedKey(["option_a"], ["option_a"]), true);
    assert.equal(answerSelectionMatchesProtectedKey(["option_a"], ["option_b"]), false);
  });
  it("requires a unique option from the immutable version and exactly one single-choice answer", () => {
    const unknown = validateIndependentAnswerSelection(draft, ["missing_option"]);
    assert.equal(unknown.valid, false);
    assert.ok(unknown.issues.some((issue) => issue.code === "UNKNOWN_SELECTED_OPTION"));
    const duplicate = validateIndependentAnswerSelection(draft, ["option_a", "option_a"]);
    assert.equal(duplicate.valid, false);
    assert.ok(duplicate.issues.some((issue) => issue.code === "DUPLICATE_SELECTED_OPTION"));
    const multiple = validateIndependentAnswerSelection(draft, ["option_a", "option_b"]);
    assert.equal(multiple.valid, false);
    assert.ok(multiple.issues.some((issue) => issue.code === "SINGLE_SELECTION_REQUIRED"));
  });
  it("supports order-independent answer checking for multiple-choice questions", () => {
    const content = { ...draft, questionType: "MULTIPLE_CHOICE" as const };
    assert.equal(validateIndependentAnswerSelection(content, ["option_b", "option_a"]).valid, true);
    assert.equal(answerSelectionMatchesProtectedKey(["option_a", "option_b"], ["option_b", "option_a"]), true);
    assert.equal(answerSelectionMatchesProtectedKey(["option_a", "option_b"], ["option_a"]), false);
  });
  it("requires exactly two options for true/false questions", () => {
    const result = validateCanonicalQuestionDraft({ ...draft, questionType: "TRUE_FALSE" });
    assert.ok(result.issues.some((issue) => issue.code === "TRUE_FALSE_REQUIRES_TWO_OPTIONS"));
  });
  it("validates taxonomy hierarchy shape and slug format", () => {
    assert.equal(validateQuestionTaxonomyNode({
      id: "pharmacology", name: "Pharmacology", slug: "pharmacology", level: "SUBJECT",
      parentId: null, active: true, sortOrder: 0, createdAtMs: 1_800_000_000_000, updatedAtMs: 1_800_000_000_000,
    }).valid, true);
    const invalid = validateQuestionTaxonomyNode({
      id: "topic", name: "Autonomic", slug: "Autonomic Pharmacology", level: "TOPIC",
      parentId: null, active: true, sortOrder: -1, createdAtMs: -1, updatedAtMs: 0,
    });
    assert.equal(invalid.valid, false);
    assert.ok(invalid.issues.some((issue) => issue.code === "TAXONOMY_PARENT_REQUIRED"));
    assert.ok(invalid.issues.some((issue) => issue.code === "INVALID_TAXONOMY_SLUG"));
  });
  it("rejects unknown input shapes without throwing", () => {
    assert.equal(validateCanonicalQuestionDraft(null).valid, false);
    assert.equal(validateCanonicalQuestionDraft("question").valid, false);
  });
});
