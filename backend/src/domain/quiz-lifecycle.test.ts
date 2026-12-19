import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { calculateQuestionSetMutationWriteCount, MAX_QUESTION_SET_TRANSACTION_WRITES, calculateQuizDurationSeconds, canEditQuizQuestionSet, canReviewQuiz, canSubmitQuiz, computeEnforcedRegistrationDeadline, createQuizDocument, resolveQuestionTimerSeconds, resolveQuizReviewTransition, resolveVerifiedRewardFundingTransition, validateCreateQuizInput, type CreateQuizInput } from "./quiz-lifecycle.js";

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
  it("enforces the 24-hour registration cutoff even when stored deadlines are missing or too late", () => {
    const start = 2_000_000_000;
    const cutoff = start - 86_400_000;
    assert.equal(computeEnforcedRegistrationDeadline(start, cutoff - 60_000), cutoff - 60_000);
    assert.equal(computeEnforcedRegistrationDeadline(start, cutoff + 60_000), cutoff);
    assert.equal(computeEnforcedRegistrationDeadline(start), cutoff);
    assert.equal(computeEnforcedRegistrationDeadline(Number.NaN, cutoff), 0);
  });

  it("validates and persists optional challenge sponsors with HTTPS-only links", () => {
    const valid = validateCreateQuizInput({ ...validInput(), sponsors: [
      { name: "Health Partner", websiteUrl: "https://partner.example" },
      { name: "Professional Association" },
    ] });
    assert.equal(valid.ok, true);
    if (valid.ok) {
      const created = createQuizDocument(valid.value, { uid: "creator-1", displayName: "Creator" }, Date.now());
      assert.deepEqual(created.quiz.sponsors, [
        { name: "Health Partner", websiteUrl: "https://partner.example" },
        { name: "Professional Association" },
      ]);
    }
    assert.equal(validateCreateQuizInput({ ...validInput(), sponsors: [{ name: "Bad Link", websiteUrl: "http://partner.example" }] }).ok, false);
    assert.equal(validateCreateQuizInput({ ...validInput(), sponsors: Array.from({ length: 11 }, (_, i) => ({ name: `Sponsor ${i}` })) }).ok, false);
    assert.equal(validateCreateQuizInput({ ...validInput(), sponsors: [{ name: "x" }] }).ok, false);
  });

  it("accepts explicit unique challenge topic links and rejects malformed or duplicate topic IDs", () => {
    const valid = validateCreateQuizInput({ ...validInput(), learningTopicIds: ["biology-genetics", "biology-cells"] });
    assert.equal(valid.ok, true);
    const duplicate = validateCreateQuizInput({ ...validInput(), learningTopicIds: ["biology-genetics", "biology-genetics"] });
    assert.equal(duplicate.ok, false);
    const malformed = validateCreateQuizInput({ ...validInput(), learningTopicIds: ["invalid topic id"] });
    assert.equal(malformed.ok, false);
    const tooMany = validateCreateQuizInput({ ...validInput(), learningTopicIds: Array.from({ length: 31 }, (_, index) => "topic-" + index) });
    assert.equal(tooMany.ok, false);
  });

  it("opens standard competitions after reviewer approval without a second approval", () => {
    const nowMs = 2_000_000_000;
    const startTimeMs = nowMs + 72 * 60 * 60 * 1000;
    const transition = resolveQuizReviewTransition({
      decision: "APPROVED", challengeType: "STANDARD", startTimeMs,
      registrationDeadlineMs: startTimeMs - 86_400_000, nowMs,
    });
    assert.equal(transition.ok, true);
    if (transition.ok) assert.equal(transition.value.status, "REGISTRATION_OPEN");
  });

  it("keeps unfunded Reward Challenges closed after review and opens them only after verified funding", () => {
    const nowMs = 2_000_000_000;
    const startTimeMs = nowMs + 72 * 60 * 60 * 1000;
    const review = resolveQuizReviewTransition({
      decision: "APPROVED", challengeType: "REWARD", fundingStatus: "PENDING",
      startTimeMs, registrationDeadlineMs: startTimeMs - 86_400_000, nowMs,
    });
    assert.equal(review.ok, true);
    if (review.ok) {
      assert.equal(review.value.status, "APPROVED");
      assert.equal(review.value.rewardStatus, "AWAITING_FUNDING");
    }
    const funding = resolveVerifiedRewardFundingTransition({
      startTimeMs, registrationDeadlineMs: startTimeMs - 86_400_000, nowMs,
    });
    assert.equal(funding.status, "REGISTRATION_OPEN");
    assert.equal(funding.rewardStatus, "LIVE");
  });

  it("does not reopen a funded Reward Challenge after its registration cutoff or start time", () => {
    const nowMs = 2_000_000_000;
    const startTimeMs = nowMs + 72 * 60 * 60 * 1000;
    const closed = resolveVerifiedRewardFundingTransition({
      startTimeMs, registrationDeadlineMs: nowMs - 1, nowMs,
    });
    assert.equal(closed.status, "REGISTRATION_CLOSED");
    const started = resolveVerifiedRewardFundingTransition({
      startTimeMs: nowMs - 1, registrationDeadlineMs: nowMs - 86_400_001, nowMs,
    });
    assert.equal(started.status, "REGISTRATION_CLOSED");
  });

  it("rejects reviewer publication after the scheduled start but still permits a changes request", () => {
    const nowMs = 2_000_000_000;
    const rejected = resolveQuizReviewTransition({
      decision: "APPROVED", challengeType: "STANDARD", startTimeMs: nowMs - 1, nowMs,
    });
    assert.equal(rejected.ok, false);
    const changes = resolveQuizReviewTransition({
      decision: "CHANGES_REQUESTED", challengeType: "REWARD", startTimeMs: nowMs - 1, nowMs,
    });
    assert.equal(changes.ok, true);
    if (changes.ok) {
      assert.equal(changes.value.status, "CHANGES_REQUESTED");
      assert.equal(changes.value.rewardStatus, "DRAFT");
    }
  });

  it("counts targeted question-set writes and enforces Firestore's transaction write ceiling", () => {
    const ordinaryEdit = calculateQuestionSetMutationWriteCount({
      changedQuestionCount: 1,
      removedQuestionCount: 0,
      reorderedUnchangedQuestionCount: 0,
      resubmittedForReview: true,
    });
    assert.equal(ordinaryEdit, 5);

    const maximumSafeReplacement = calculateQuestionSetMutationWriteCount({
      changedQuestionCount: 124,
      removedQuestionCount: 124,
      reorderedUnchangedQuestionCount: 0,
      resubmittedForReview: true,
    });
    assert.equal(maximumSafeReplacement, 499);

    const oversizedReplacement = calculateQuestionSetMutationWriteCount({
      changedQuestionCount: 125,
      removedQuestionCount: 125,
      reorderedUnchangedQuestionCount: 0,
      resubmittedForReview: true,
    });
    assert.ok(oversizedReplacement > MAX_QUESTION_SET_TRANSACTION_WRITES);
  });

  it("uses a question override when present and otherwise inherits the competition timer", () => {
    assert.equal(resolveQuestionTimerSeconds(6, 8), 6);
    assert.equal(resolveQuestionTimerSeconds(undefined, 8), 8);
    assert.equal(resolveQuestionTimerSeconds(undefined, undefined), 15);
    assert.equal(resolveQuestionTimerSeconds(60, 15), 60);
    assert.equal(resolveQuestionTimerSeconds(65, 15), 60);
  });

  it("calculates a fixed quiz duration from every question timer plus reveal and transition allowances", () => {
    assert.equal(calculateQuizDurationSeconds([8], 15), 9);
    assert.equal(calculateQuizDurationSeconds([8, undefined, 60], 15), 90);
    assert.equal(calculateQuizDurationSeconds([30, 30, 30], 30), 97);
    assert.throws(() => calculateQuizDurationSeconds([], 15), /at least one question/);
  });

  it("accepts a complete valid quiz draft", () => {
    assert.equal(validateCreateQuizInput(validInput(), "creator-1").ok, true);
  });

  it("validates and persists a single-winner Reward Challenge without changing standard quiz defaults", () => {
    const input = validInput();
    input.entryFeeMinor = 0;
    input.challengeType = "REWARD";
    input.rewardChallenge = {
      amountMinor: 5_000_000,
      currency: "NGN",
      endsAtMs: input.startTimeMs + 7 * 24 * 60 * 60 * 1000,
      winnerRule: "FIRST_PERFECT_SCORE",
    };
    assert.equal(validateCreateQuizInput(input, "creator-1").ok, true);
    const result = createQuizDocument(input, { uid: "creator-1", displayName: "Creator" }, Date.now());
    assert.equal(result.quiz.challengeType, "REWARD");
    assert.equal(result.quiz.rewardChallenge?.amountMinor, 5_000_000);
    assert.equal(result.quiz.rewardChallenge?.winnerRule, "FIRST_PERFECT_SCORE");
    assert.equal(result.quiz.rewardChallenge?.fundingStatus, "PENDING");
    assert.equal(result.quiz.rewardChallenge?.acceptedSubmissionCount, 0);
    assert.equal(result.quiz.rewardChallenge?.scoredSubmissionCount, 0);
    assert.equal(result.quiz.rewardChallenge?.status, "AWAITING_REVIEW");
  });

  it("rejects Reward Challenges with invalid funding amounts, expiry, winner rule, or paid entry", () => {
    const input = validInput();
    input.entryFeeMinor = 0;
    input.challengeType = "REWARD";
    input.rewardChallenge = {
      amountMinor: 5_000_000,
      currency: "NGN",
      endsAtMs: input.startTimeMs + 60_000,
      winnerRule: "FIRST_PERFECT_SCORE",
    };
    assert.equal(validateCreateQuizInput(input).ok, true);
    input.rewardChallenge.amountMinor = 0;
    assert.equal(validateCreateQuizInput(input).ok, false);
    input.rewardChallenge.amountMinor = 5_000_000;
    input.rewardChallenge.endsAtMs = input.startTimeMs;
    assert.equal(validateCreateQuizInput(input).ok, false);
    input.rewardChallenge.endsAtMs = input.startTimeMs + 60_000;
    input.rewardChallenge.currency = "USD";
    assert.equal(validateCreateQuizInput(input).ok, false);
    input.rewardChallenge.currency = "NGN";
    input.rewardChallenge.winnerRule = "TOP_THREE" as "FIRST_PERFECT_SCORE";
    assert.equal(validateCreateQuizInput(input).ok, false);
    input.rewardChallenge.winnerRule = "FIRST_PERFECT_SCORE";
    input.entryFeeMinor = 100;
    assert.equal(validateCreateQuizInput(input).ok, false);
  });

  it("rejects reward metadata on standard quizzes", () => {
    const input = validInput();
    input.rewardChallenge = {
      amountMinor: 5_000_000,
      currency: "NGN",
      endsAtMs: input.startTimeMs + 60_000,
      winnerRule: "FIRST_PERFECT_SCORE",
    };
    assert.equal(validateCreateQuizInput(input).ok, false);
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

  it("requires one independent reviewer and prevents creator self-review", () => {
    const input = validInput();
    input.reviewerId = "creator-1";
    assert.equal(validateCreateQuizInput(input, "creator-1").ok, false);
    input.reviewerId = "";
    assert.equal(validateCreateQuizInput(input, "creator-1").ok, false);
    input.reviewerId = "reviewer-1";
    assert.equal(validateCreateQuizInput(input, "creator-1").ok, true);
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

  it("accepts question timers up to 60 seconds and rejects values above the limit", () => {
    const input = validInput();
    input.questionTimerSeconds = 60;
    input.questions[0]!.timerSeconds = 60;
    assert.equal(validateCreateQuizInput(input, "creator-1").ok, true);
    input.questions[0]!.timerSeconds = 61;
    assert.equal(validateCreateQuizInput(input, "creator-1").ok, false);
  });

  it("allows a question to inherit the competition timer when no override is supplied", () => {
    const input = validInput();
    delete input.questions[0]!.timerSeconds;
    assert.equal(validateCreateQuizInput(input).ok, true);
  });

  it("rejects an explicitly supplied question timer override below the minimum", () => {
    const input = validInput();
    input.questions[0]!.timerSeconds = 4;
    assert.equal(validateCreateQuizInput(input).ok, false);
  });

  it("permits only the owner to edit before the 24-hour cutoff and before any official attempt", () => {
    const startTimeMs = 200_000_000;
    const nowMs = startTimeMs - 25 * 60 * 60 * 1000;
    assert.equal(canEditQuizQuestionSet("REGISTRATION_OPEN", "owner", "owner", startTimeMs, nowMs, false), true);
    assert.equal(canEditQuizQuestionSet("REGISTRATION_CLOSED", "owner", "owner", startTimeMs, nowMs, false), true);
    assert.equal(canEditQuizQuestionSet("SUBMITTED_FOR_REVIEW", "owner", "owner", startTimeMs, nowMs, false), true);
    assert.equal(canEditQuizQuestionSet("REVIEW_IN_PROGRESS", "owner", "owner", startTimeMs, nowMs, false), true);
    assert.equal(canEditQuizQuestionSet("APPROVED", "owner", "owner", startTimeMs, nowMs, false), true);
    assert.equal(canEditQuizQuestionSet("REGISTRATION_OPEN", "owner", "other", startTimeMs, nowMs, false), false);
    assert.equal(canEditQuizQuestionSet("LIVE", "owner", "owner", startTimeMs, nowMs, false), false);
    assert.equal(canEditQuizQuestionSet("REGISTRATION_OPEN", "owner", "owner", startTimeMs, nowMs, true), false);
  });

  it("locks question editing at and after the exact 24-hour cutoff", () => {
    const startTimeMs = 200_000_000;
    const cutoff = startTimeMs - 86_400_000;
    assert.equal(canEditQuizQuestionSet("APPROVED", "owner", "owner", startTimeMs, cutoff - 1, false), true);
    assert.equal(canEditQuizQuestionSet("APPROVED", "owner", "owner", startTimeMs, cutoff, false), false);
    assert.equal(canEditQuizQuestionSet("APPROVED", "owner", "owner", startTimeMs, cutoff + 1, false), false);
  });

  it("creates a quiz with deterministic 24-hour registration cutoff and isolated answer-key payloads", () => {
    const input = validInput();
    const now = Date.now();
    const result = createQuizDocument(input, { uid: "creator-1", displayName: "Creator" }, now);
    assert.equal(result.quiz.registrationDeadlineMs, input.startTimeMs - 86_400_000);
    assert.equal(result.quiz.durationSeconds, 9);
    assert.equal(result.quiz.endTimeMs, input.startTimeMs + 9_000);
    assert.equal(result.quiz.status, "SUBMITTED_FOR_REVIEW");
    assert.equal(result.quiz.challengeType, "STANDARD");
    assert.equal(result.quiz.rewardChallenge, null);
    assert.equal("moderatorId" in result.quiz, false);
    assert.equal("moderatorApproved" in result.quiz, false);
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

  it("requires only the appointed independent reviewer to decide publication readiness", () => {
    assert.equal(canReviewQuiz("SUBMITTED_FOR_REVIEW", "reviewer-1", "reviewer-1"), true);
    assert.equal(canReviewQuiz("SUBMITTED_FOR_REVIEW", "reviewer-1", "creator-1"), false);
    assert.equal(canReviewQuiz("APPROVED", "reviewer-1", "reviewer-1"), false);
  });
});


describe("quiz preparation lesson links", () => {
  it("accepts published lesson links and persists them on the quiz", () => {
    const input = validInput();
    input.learningLessonIds = ["find-a-real-problem", "present-findings-clearly"];
    const validation = validateCreateQuizInput(input, "creator-1");
    assert.equal(validation.ok, true);
    if (!validation.ok) return;
    const created = createQuizDocument(validation.value, { uid: "creator-1", displayName: "Creator" }, Date.now());
    assert.deepEqual(created.quiz.learningLessonIds, input.learningLessonIds);
  });

  it("rejects malformed and duplicate lesson links before trusted publication lookup", () => {
    const unknown = validInput();
    unknown.learningLessonIds = ["invalid/lesson/id"];
    const unknownResult = validateCreateQuizInput(unknown, "creator-1");
    assert.equal(unknownResult.ok, false);
    const duplicate = validInput();
    duplicate.learningLessonIds = ["find-a-real-problem", "find-a-real-problem"];
    const duplicateResult = validateCreateQuizInput(duplicate, "creator-1");
    assert.equal(duplicateResult.ok, false);
  });
});
