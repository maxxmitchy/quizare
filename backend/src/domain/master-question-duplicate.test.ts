import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CanonicalQuestionContent } from "./master-question.js";
import {
  buildQuestionDuplicateFingerprint,
  buildQuestionDuplicateSignature,
  normalizeQuestionDuplicateText,
  scoreQuestionDuplicateSimilarity,
} from "./master-question-duplicate.js";

const content = (): CanonicalQuestionContent => ({
  questionType: "SINGLE_CHOICE",
  stem: "Which medicine is commonly used to relieve mild pain?",
  options: [
    { id: "option_a", text: "Paracetamol" },
    { id: "option_b", text: "Amoxicillin" },
    { id: "option_c", text: "Omeprazole" },
    { id: "option_d", text: "Metformin" },
  ],
  explanation: "Paracetamol is an analgesic commonly used for mild to moderate pain.",
  difficulty: "FOUNDATIONAL",
  taxonomy: { subjectId: "pharmacy", topicId: "pharmacology" },
  tags: ["analgesics"],
});

describe("master-question duplicate identity", () => {
  it("normalizes accents, case, punctuation and whitespace", () => {
    assert.equal(normalizeQuestionDuplicateText("  CAFÉ—MEDICINE!  "), "cafe medicine");
  });

  it("produces the same fingerprint when answer options are reordered", () => {
    const first = content();
    const reordered = content();
    reordered.options.reverse();
    assert.equal(buildQuestionDuplicateFingerprint(first), buildQuestionDuplicateFingerprint(reordered));
    assert.equal(buildQuestionDuplicateSignature(first), buildQuestionDuplicateSignature(reordered));
  });

  it("does not include option IDs, taxonomy, explanation or provenance in duplicate identity", () => {
    const first = content();
    const changed = content();
    changed.options = changed.options.map((option, index) => ({ id: "new_" + index, text: option.text }));
    changed.taxonomy = { subjectId: "medicine", topicId: "analgesia" };
    changed.explanation = "A different editorial explanation for the same question.";
    assert.equal(buildQuestionDuplicateFingerprint(first), buildQuestionDuplicateFingerprint(changed));
  });

  it("keeps materially different stems or option sets distinct", () => {
    const first = content();
    const changed = content();
    changed.stem = "Which medicine is commonly used to treat bacterial infections?";
    assert.notEqual(buildQuestionDuplicateFingerprint(first), buildQuestionDuplicateFingerprint(changed));
  });

  it("scores close wording as an advisory match without equating fingerprints", () => {
    const first = content();
    const similar = content();
    similar.stem = "Which medication is commonly used to relieve mild pain?";
    const score = scoreQuestionDuplicateSimilarity(first, similar);
    assert.ok(score.score > 0.65);
    assert.notEqual(buildQuestionDuplicateFingerprint(first), buildQuestionDuplicateFingerprint(similar));
  });
});
