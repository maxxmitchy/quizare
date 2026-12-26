import { describe, expect, it } from "vitest";
import { checkRegistrationEligibility } from "./registration";
import { validateQuizDraft } from "./validation";
import type { Quiz } from "../types/domain";

function makeInstantQuiz(overrides: Partial<Quiz> = {}): Quiz {
  const now = Date.UTC(2026, 6, 1, 12, 0, 0);
  return {
    id: "quiz-instant-fe-1",
    title: "Frontend Instant Competition",
    description: "Scheduled admin competition with first-perfect-completion-wins rules.",
    categoryId: "cat-general",
    categoryName: "General Knowledge",
    difficulty: "INTERMEDIATE",
    visibility: "PUBLIC",
    status: "REGISTRATION_OPEN",
    competitionMode: "ADMIN_INSTANT_COMPETITION",
    reviewMode: "ADMIN_ZERO_REVIEW",
    winnerPolicy: "FIRST_PERFECT_COMPLETION",
    instantCompetition: {
      zeroModeratorReviewAcknowledged: true,
      publishedBy: "admin-1",
      publishedAtMs: now - 60_000,
      closingTimeMs: now + 3 * 60 * 60_000,
      winner: null,
    },
    creatorId: "admin-1",
    creatorName: "Admin",
    reviewerId: "",
    reviewerName: "Zero Moderator Review (Admin)",
    startTimeMs: now + 30 * 60_000,
    registrationDeadlineMs: now + 3 * 60 * 60_000,
    questionTimerSeconds: 15,
    entryFeeMinor: 0,
    currency: "NGN",
    questionCount: 5,
    registeredCount: 0,
    prizeSplit: { firstPercent: 100, secondPercent: 0, thirdPercent: 0 },
    scoringConfig: { pointsPerCorrect: 10, negativeMarking: 0, tieBreakerRule: "FASTEST_TOTAL_TIME" },
    tags: ["general"],
    reviewerApproved: false,
    questionFlags: [],
    createdAtMs: now - 60_000,
    updatedAtMs: now - 60_000,
    ...overrides,
  };
}

describe("admin instant competition frontend validation & registration", () => {
  const now = Date.UTC(2026, 6, 1, 12, 0, 0);

  it("allows instant competition registration while scheduled and while live until closingTimeMs", () => {
    const scheduled = makeInstantQuiz({ status: "REGISTRATION_OPEN" });
    expect(checkRegistrationEligibility(scheduled, "user-1", [], now).allowed).toBe(true);

    const live = makeInstantQuiz({ status: "LIVE", startTimeMs: now - 60_000 });
    expect(checkRegistrationEligibility(live, "user-1", [], now).allowed).toBe(true);

    // Host/admin creator cannot register as participant
    expect(checkRegistrationEligibility(live, "admin-1", [], now).allowed).toBe(false);
  });

  it("blocks registration once cancelled, closed, or a winner is confirmed", () => {
    const cancelled = makeInstantQuiz({ status: "CANCELLED" });
    expect(checkRegistrationEligibility(cancelled, "user-1", [], now).allowed).toBe(false);

    const won = makeInstantQuiz({
      status: "LIVE",
      instantCompetition: {
        zeroModeratorReviewAcknowledged: true,
        publishedBy: "admin-1",
        publishedAtMs: now - 60_000,
        closingTimeMs: now + 3 * 60 * 60_000,
        winner: {
          attemptId: "att-1",
          userName: "Winner",
          handle: "winner",
          score: 50,
          correctCount: 5,
          totalQuestions: 5,
          totalResponseMs: 9000,
          acceptedAtMs: now - 5_000,
          confirmedAtMs: now - 5_000,
          qualificationReason: "FIRST_PERFECT_COMPLETION",
        },
      },
    });
    expect(checkRegistrationEligibility(won, "user-1", [], now).allowed).toBe(false);

    const closed = makeInstantQuiz({
      status: "LIVE",
      instantCompetition: {
        zeroModeratorReviewAcknowledged: true,
        publishedBy: "admin-1",
        publishedAtMs: now - 60_000,
        closingTimeMs: now - 1_000,
        winner: null,
      },
    });
    expect(checkRegistrationEligibility(closed, "user-1", [], now).allowed).toBe(false);
  });

  it("validates instant mode draft without 24h wait or reviewer while keeping standard mode rules strict", () => {
    const futureSoon = Date.now() + 15 * 60_000;
    const instantValid = validateQuizDraft({
      title: "Instant Admin Quiz",
      description: "Scheduled competition published directly by an administrator.",
      categoryId: "cat-general",
      creatorId: "admin-1",
      reviewerId: "",
      startTimeMs: futureSoon,
      registrationDeadlineMs: futureSoon + 3_600_000,
      closingTimeMs: futureSoon + 3_600_000,
      questionTimerSeconds: 15,
      entryFeeMinor: 0,
      questionCount: 5,
      prizeSplit: { firstPercent: 100, secondPercent: 0, thirdPercent: 0 },
      competitionMode: "ADMIN_INSTANT_COMPETITION",
      zeroModeratorReviewAcknowledged: true,
    });
    expect(instantValid.valid).toBe(true);

    const missingAck = validateQuizDraft({
      title: "Instant Admin Quiz",
      description: "Scheduled competition published directly by an administrator.",
      categoryId: "cat-general",
      creatorId: "admin-1",
      reviewerId: "",
      startTimeMs: futureSoon,
      registrationDeadlineMs: futureSoon + 3_600_000,
      questionTimerSeconds: 15,
      entryFeeMinor: 0,
      questionCount: 5,
      prizeSplit: { firstPercent: 100, secondPercent: 0, thirdPercent: 0 },
      competitionMode: "ADMIN_INSTANT_COMPETITION",
      zeroModeratorReviewAcknowledged: false,
    });
    expect(missingAck.valid).toBe(false);

    const standardTooSoon = validateQuizDraft({
      title: "Standard Community Quiz",
      description: "Regular creator quiz that must obey the 24-hour and reviewer rules.",
      categoryId: "cat-general",
      creatorId: "creator-1",
      reviewerId: "",
      startTimeMs: futureSoon,
      registrationDeadlineMs: futureSoon - 86_400_000,
      questionTimerSeconds: 15,
      entryFeeMinor: 0,
      questionCount: 5,
      prizeSplit: { firstPercent: 50, secondPercent: 30, thirdPercent: 20 },
      competitionMode: "STANDARD",
    });
    expect(standardTooSoon.valid).toBe(false);
    expect(standardTooSoon.errors.some((e) => /reviewer/i.test(e))).toBe(true);
    expect(standardTooSoon.errors.some((e) => /24 hours/i.test(e))).toBe(true);
  });
});
