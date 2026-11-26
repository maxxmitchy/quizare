import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildMasterQuestionSearchTokens, matchesMasterQuestionSearch, normalizeMasterQuestionSearchQuery } from "./master-question-search.js";

const content = {
  questionType: "SINGLE_CHOICE" as const,
  stem: "Which medicine is commonly used to relieve mild pain?",
  options: [{ id: "a", text: "Paracetamol" }, { id: "b", text: "Amoxicillin" }],
  explanation: "Paracetamol is an analgesic for mild to moderate pain.",
  difficulty: "FOUNDATIONAL" as const,
  taxonomy: { subjectId: "pharmacy", topicId: "pharmacology" },
  tags: ["analgesics", "pain relief"],
};
const provenance = { sourceTitle: "WHO Model Formulary", sourceReference: "Chapter 4", rightsState: "PUBLIC_DOMAIN" as const };

describe("indexed master-question search", () => {
  it("normalizes Unicode and deduplicates search terms", () => {
    assert.deepEqual(normalizeMasterQuestionSearchQuery("  Analgésic pain PAIN "), ["analgesic", "pain"]);
  });

  it("builds bounded prefix tokens across question content and provenance", () => {
    const tokens = buildMasterQuestionSearchTokens({ ...content, stem: content.stem + " supercalifragilisticexpialidocious" }, provenance);
    assert.ok(tokens.includes("par"));
    assert.ok(tokens.includes("pharm"));
    assert.ok(tokens.includes("who"));
    assert.ok(tokens.includes("supercalifragilisticexpialidocious".slice(0, 32)));
    assert.ok(tokens.length <= 1200);
  });

  it("requires every query term to match a word prefix across searchable fields", () => {
    assert.equal(matchesMasterQuestionSearch(content, provenance, ["para", "analg"]), true);
    assert.equal(matchesMasterQuestionSearch(content, provenance, ["para", "insulin"]), false);
    assert.equal(matchesMasterQuestionSearch(content, provenance, []), true);
  });
});
