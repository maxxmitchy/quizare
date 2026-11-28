import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canModerateQuiz, canReviewQuiz, canSubmitQuiz, createQuizDocument, resolveQuestionTimerSeconds, validateCreateQuizInput, type CreateQuizInput } from "./quiz-lifecycle.js";

const validInput = (): CreateQuizInput => ({
  title: "A proper pharmacology challenge",
  description: "A reviewed competitive assessment for clinical professionals.",
  categoryId: "cat-medical",
  categoryName: "Medicine",
  difficulty: "ADVANCED",
  visibility: "PUBLIC",
  startTimeMs: Date.now() + 72 * 60 * 60 * 1000,
  questionTimerSeconds: 8,
  entryFeeMinor: 100000,
  currency: "NGN",
  prizeSplit: { firstPercent: 50, secondPercent: 30, thirdPercent: 20 },
  scoringConfig: { pointsPerCorrect: 10, negativeMarking: 0, tieBreakerRule: "FASTEST_TOTAL_TIME" },
  tags: ["pharmacology"],
  reviewerId: "reviewer-1",
  reviewerName: "Independent Reviewer",
  moderatorId: "moderator-1",
  moderatorName: "Independent Moderator",
  submitImmediately: true,
  questions: [{
    prompt: "Which receptor is primarily responsible for this response?",
    options: ["Alpha-1", "Beta-1", "Beta-2", "Muscarinic"],
    difficulty: "ADVANCED",
    timerSeconds: 8,
    correctOptionIndex: 0,
    explanation: "The alpha-1 receptor mediates the stated response.",
    sourceReference: "Standard pharmacology reference, chapter 4.",
  }],
});

describe("trusted quiz lifecycle domain", () => {
  it("uses a question override when present and otherwise inherits the competition timer", () => {
    assert.equal(resolveQuestionTimerSeconds(6, 8), 6);
    assert.equal(resolveQuestionTimerSeconds(undefined, 8), 8);
    assert.equal(resolveQuestionTimerSeconds(undefined, undefined), 8);
  });

  it("accepts a complete valid quiz draft", () => {
    assert.equal(validateCreateQuizInput(validInput(), "creator-1").ok, true);
  });

  it("accepts canonical options up to 300 characters and rejects longer options", () => {
    const input = validInput();
    input.questions[0]!.options[0] = "A".repeat(248);
    assert.equal(validateCreateQuizInput(input, "creator-1").ok, true);

    input.questions[0]!.options[0] = "A".repeat(301);
    assert.equal(validateCreateQuizInput(input, "creator-1").ok, false);
  });

  it("accepts canonical explanations up to 4,000 characters and rejects longer explanations", () => {
    const input = validInput();
    input.questions[0]!.explanation = "E".repeat(4000);
    assert.equal(validateCreateQuizInput(input, "creator-1").ok, true);

    input.questions[0]!.explanation = "E".repeat(4001);
    assert.equal(validateCreateQuizInput(input, "creator-1").ok, false);
  });

  it("rejects creators appointing themselves", () => {
    const input = validInput();
    input.reviewerId = "creator-1";
    assert.equal(validateCreateQuizInput(input, "creator-1").ok, false);
    input.reviewerId = "reviewer-1";
    input.moderatorId = "creator-1";
    assert.equal(validateCreateQuizInput(input, "creator-1").ok, false);
  });

  it("rejects a shared reviewer and moderator", () => {
    const input = validInput();
    input.moderatorId = input.reviewerId;
    assert.equal(validateCreateQuizInput(input).ok, false);
  });

  it("validates canonical master-question source references as an immutable ID/version pair", () => {
    const input = validInput();
    input.questions[0]!.sourceMasterQuestionId = "mq_canonical_123";
    input.questions[0]!.sourceMasterQuestionVersion = 1;
    assert.equal(validateCreateQuizInput(input).ok, true);
    delete input.questions[0]!.sourceMasterQuestionVersion;
    assert.equal(validateCreateQuizInput(input).ok, false);
    input.questions[0]!.sourceMasterQuestionVersion = 0;
    assert.equal(validateCreateQuizInput(input).ok, false);
  });

  it("rejects missing question source references", () => {
    const input = validInput();
    input.questions[0]!.sourceReference = "";
    assert.equal(validateCreateQuizInput(input).ok, false);
  });

  it("rejects question timer values outside the 5–10 second policy", () => {
    const input = validInput();
    input.questions[0]!.timerSeconds = 11;
    assert.equal(validateCreateQuizInput(input).ok, false);
  });

  it("allows a question to inherit the competition timer when no override is supplied", () => {
    const input = validInput();
    delete input.questions[0]!.timerSeconds;
    assert.equal(validateCreateQuizInput(input).ok, true);
  });

  it("rejects an explicitly supplied question timer override outside policy", () => {
    const input = validInput();
    input.questions[0]!.timerSeconds = 4;
    assert.equal(validateCreateQuizInput(input).ok, false);
  });

  it("creates a quiz with deterministic 24-hour registration cutoff and isolated answer-key payloads", () => {
    const input = validInput();
    const now = Date.now();
    const result = createQuizDocument(input, { uid: "creator-1", displayName: "Creator" }, now);
    assert.equal(result.quiz.registrationDeadlineMs, input.startTimeMs - 86_400_000);
    assert.equal(result.quiz.status, "SUBMITTED_FOR_REVIEW");
    assert.equal(result.questions.length, 1);
    assert.equal("correctOptionIndex" in result.questions[0]!.publicQuestion, false);
    assert.equal(result.questions[0]!.answerKey.correctOptionIndex, 0);
  });

  it("persists canonical master source identity and version on the quiz snapshot", () => {
    const input = validInput();
    input.questions[0]!.sourceMasterQuestionId = "mq_canonical_123";
    input.questions[0]!.sourceMasterQuestionVersion = 3;
    const result = createQuizDocument(input, { uid: "creator-1", displayName: "Creator" }, Date.now());
    assert.equal(result.questions[0]!.publicQuestion.sourceMasterQuestionId, "mq_canonical_123");
    assert.equal(result.questions[0]!.publicQuestion.sourceMasterQuestionVersion, 3);
  });

  it("allows only the creator to submit drafts and requested changes", () => {
    assert.equal(canSubmitQuiz("DRAFT", "creator-1", "creator-1"), true);
    assert.equal(canSubmitQuiz("CHANGES_REQUESTED", "creator-1", "creator-1"), true);
    assert.equal(canSubmitQuiz("DRAFT", "creator-1", "other-user"), false);
    assert.equal(canSubmitQuiz("APPROVED", "creator-1", "creator-1"), false);
  });

  it("requires the appointed reviewer and moderator to act in sequence", () => {
    assert.equal(canReviewQuiz("SUBMITTED_FOR_REVIEW", "reviewer-1", "reviewer-1"), true);
    assert.equal(canReviewQuiz("SUBMITTED_FOR_REVIEW", "reviewer-1", "creator-1"), false);
    assert.equal(canModerateQuiz("APPROVED", "moderator-1", "moderator-1", true), true);
    assert.equal(canModerateQuiz("SUBMITTED_FOR_REVIEW", "moderator-1", "moderator-1", false), false);
  });
});
