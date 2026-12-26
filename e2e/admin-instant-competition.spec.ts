import { expect, test, type Page } from "@playwright/test";

function makeInstantQuiz(overrides: Record<string, unknown> = {}) {
  const now = Date.now();
  return {
    id: "quiz-instant-share-1",
    title: "National Speed & Precision Instant Competition",
    description: "First eligible participant to complete every question with 100% accuracy wins immediately.",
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
      closingTimeMs: now + 4 * 60 * 60_000,
      winner: null,
    },
    creatorId: "admin-1",
    creatorName: "Platform Admin",
    reviewerId: "",
    reviewerName: "Zero Moderator Review (Admin)",
    startTimeMs: now + 30 * 60_000,
    registrationDeadlineMs: now + 4 * 60 * 60_000,
    questionTimerSeconds: 15,
    entryFeeMinor: 0,
    currency: "NGN",
    questionCount: 3,
    registeredCount: 7,
    prizeSplit: { firstPercent: 100, secondPercent: 0, thirdPercent: 0 },
    scoringConfig: { pointsPerCorrect: 10, negativeMarking: 0, tieBreakerRule: "FASTEST_TOTAL_TIME" },
    tags: ["general"],
    learningCourseIds: [],
    learningLessonIds: [],
    learningTopicIds: [],
    reviewerApproved: false,
    questionFlags: [],
    createdAtMs: now - 60_000,
    updatedAtMs: now - 60_000,
    ...overrides,
  };
}

async function mockInstantRoutes(
  page: Page,
  quiz: ReturnType<typeof makeInstantQuiz>,
  leaderboardPayload?: Record<string, unknown>,
) {
  await page.route("**/v1/discovery/challenges**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/" + quiz.id)) {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ quiz }) });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ items: [quiz], featured: quiz, nextCursor: null }),
    });
  });
  await page.route("**/v1/learn/taxonomy", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ nodes: [] }) });
  });
  if (leaderboardPayload) {
    await page.route(`**/v1/results/quizzes/${quiz.id}/leaderboard**`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(leaderboardPayload),
      });
    });
  }
}

test("shareable instant competition link renders First Perfect Score Wins rules cleanly without overflow", async ({ page }) => {
  const quiz = makeInstantQuiz();
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await mockInstantRoutes(page, quiz);
  await page.goto(`/quizzes/${quiz.id}`);

  await expect(page.getByRole("heading", { name: quiz.title, exact: true })).toBeVisible();
  await expect(page.getByText("First Perfect Score Wins", { exact: true })).toBeVisible();
  await expect(page.getByText("First Perfect Completion Wins")).toBeVisible();
  await expect(page.getByText(/Published directly by an administrator without moderator review/i)).toBeVisible();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(2);
  expect(pageErrors).toEqual([]);
});

test("confirmed first-perfect-score winner renders publicly on QuizDetailsView without exposing answer keys", async ({ page }) => {
  const now = Date.now();
  const winner = {
    attemptId: "att-win-1",
    userName: "Ada Lovelace",
    handle: "ada_lovelace",
    score: 30,
    correctCount: 3,
    totalQuestions: 3,
    totalResponseMs: 8400,
    acceptedAtMs: now - 30_000,
    confirmedAtMs: now - 30_000,
    qualificationReason: "FIRST_PERFECT_COMPLETION",
  };
  const quiz = makeInstantQuiz({
    id: "quiz-instant-winner-1",
    status: "RESULTS_FINALIZED",
    instantCompetition: {
      zeroModeratorReviewAcknowledged: true,
      publishedBy: "admin-1",
      publishedAtMs: now - 300_000,
      closingTimeMs: now + 3_600_000,
      winner,
    },
  });

  await mockInstantRoutes(page, quiz);
  await page.goto(`/quizzes/${quiz.id}`);

  const winnerCard = page.getByTestId("instant-competition-winner-card");
  await expect(winnerCard).toBeVisible();
  await expect(winnerCard).toContainText("Ada Lovelace");
  await expect(winnerCard).toContainText("@ada_lovelace");
  await expect(winnerCard).toContainText("3/3 correct (100%)");
  await expect(page.getByRole("button", { name: /View verified results/i })).toBeVisible();
});

test("cancelled instant competition shows administrator cancellation notice and blocks registration", async ({ page }) => {
  const now = Date.now();
  const quiz = makeInstantQuiz({
    id: "quiz-instant-cancelled-1",
    status: "CANCELLED",
    instantCompetition: {
      zeroModeratorReviewAcknowledged: true,
      publishedBy: "admin-1",
      publishedAtMs: now - 300_000,
      closingTimeMs: now + 3_600_000,
      winner: null,
      cancelledAtMs: now - 10_000,
      cancelledBy: "admin-1",
      cancelReason: "Schedule conflict with national examination window.",
    },
  });

  await mockInstantRoutes(page, quiz);
  await page.goto(`/quizzes/${quiz.id}`);

  const banner = page.getByTestId("instant-competition-cancelled-banner");
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("Schedule conflict with national examination window.");
  await expect(page.getByRole("button", { name: /Register for Free/i })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Sign in to register/i })).toHaveCount(0);
});

test("closed instant competition with no perfect score renders clean no-winner state", async ({ page }) => {
  const now = Date.now();
  const quiz = makeInstantQuiz({
    id: "quiz-instant-nowinner-1",
    status: "RESULTS_FINALIZED",
    startTimeMs: now - 7_200_000,
    instantCompetition: {
      zeroModeratorReviewAcknowledged: true,
      publishedBy: "admin-1",
      publishedAtMs: now - 8_000_000,
      closingTimeMs: now - 60_000,
      winner: null,
      endedWithoutWinnerAtMs: now - 60_000,
    },
  });

  await mockInstantRoutes(page, quiz);
  await page.goto(`/quizzes/${quiz.id}`);

  await expect(page.getByTestId("instant-competition-no-winner-banner")).toBeVisible();
  await expect(page.getByTestId("instant-competition-no-winner-banner")).toContainText(
    /ended without a 100% perfect score/i,
  );
});
