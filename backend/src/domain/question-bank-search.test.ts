import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { matchesQuestionBankSearch } from "./question-bank-search.js";

const question = {
  prompt: "Which beta blocker is cardioselective?",
  options: ["Propranolol", "Metoprolol", "Carvedilol", "Labetalol"],
  topicTag: "Clinical pharmacology",
  categoryName: "Medicine",
  explanation: "Metoprolol preferentially blocks beta-1 adrenergic receptors.",
  sourceReference: "British National Formulary, section 2.4; DOI: 10.1000/example",
};

describe("question-bank search matching", () => {
  it("matches all terms across question, option, topic and category fields", () => {
    assert.equal(matchesQuestionBankSearch(question, "cardioselective metoprolol medicine"), true);
    assert.equal(matchesQuestionBankSearch(question, "pharmacology propranolol"), true);
  });

  it("searches explanations and source references without exposing answer keys", () => {
    assert.equal(matchesQuestionBankSearch(question, "preferentially adrenergic"), true);
    assert.equal(matchesQuestionBankSearch(question, "national formulary"), true);
    assert.equal(matchesQuestionBankSearch(question, "10.1000 example"), true);
    assert.equal(matchesQuestionBankSearch({ ...question, correctOptionIndex: 1 }, "correctOptionIndex"), false);
  });

  it("matches terms in any order and supports partial word prefixes", () => {
    assert.equal(matchesQuestionBankSearch(question, "blocker beta"), true);
    assert.equal(matchesQuestionBankSearch(question, "cardioselect metopro"), true);
  });

  it("normalizes accents, punctuation and repeated whitespace", () => {
    assert.equal(matchesQuestionBankSearch({
      prompt: "Café-based assessment: β blockers",
      options: [],
    }, "cafe based assessment"), true);
    assert.equal(matchesQuestionBankSearch(question, "   "), true);
  });

  it("requires every meaningful query term to match", () => {
    assert.equal(matchesQuestionBankSearch(question, "metoprolol anticoagulant"), false);
  });
});
