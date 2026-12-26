import { expect, test, type Page } from "@playwright/test";

function makeSponsoredQuiz(sponsors: Array<Record<string, unknown>>, overrides: Record<string, unknown> = {}) {
  const now = Date.now();
  return {
    id: "quiz-sponsor-showcase-1",
    title: "National Engineering & Sciences Cup",
    description: "Timed public challenge with verified challenge sponsors.",
    categoryId: "cat-stem",
    categoryName: "Science & Engineering",
    difficulty: "INTERMEDIATE",
    visibility: "PUBLIC",
    status: "REGISTRATION_OPEN",
    creatorId: "creator-1",
    creatorName: "Platform Host",
    reviewerId: "reviewer-1",
    reviewerName: "Independent Reviewer",
    startTimeMs: now + 3_600_000,
    registrationDeadlineMs: now + 1_800_000,
    questionTimerSeconds: 20,
    entryFeeMinor: 0,
    currency: "NGN",
    questionCount: 5,
    registeredCount: 14,
    prizeSplit: { firstPercent: 60, secondPercent: 25, thirdPercent: 15 },
    scoringConfig: { pointsPerCorrect: 10, negativeMarking: 0, tieBreakerRule: "FASTEST_TOTAL_TIME" },
    tags: ["stem", "sponsored"],
    learningCourseIds: [],
    learningLessonIds: [],
    learningTopicIds: [],
    reviewerApproved: true,
    questionFlags: [],
    sponsors,
    createdAtMs: now - 300_000,
    updatedAtMs: now - 60_000,
    ...overrides,
  };
}

async function mockQuizDetailsRoutes(page: Page, quiz: ReturnType<typeof makeSponsoredQuiz>) {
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
}

test("signed-out QuizDetailsView renders verified sponsors, filters unsafe URLs, and falls back gracefully on broken logo images", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  // Block broken logo URL deterministically so the fallback path is exercised.
  await page.route("https://cdn.example.invalid/broken-logo.png", (route) => route.abort("failed"));

  const validSvgDataUrl = "data:image/svg+xml;utf8," + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" rx="6" fill="#0f766e"/></svg>'
  );
  await page.route("https://cdn.quizare.test/valid-logo.svg", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "image/svg+xml",
      body: decodeURIComponent(validSvgDataUrl.split(",")[1] ?? ""),
    });
  });

  const quiz = makeSponsoredQuiz([
    {
      name: "Meridian Labs",
      websiteUrl: "https://meridian.example.com",
      logoUrl: "https://cdn.quizare.test/valid-logo.svg",
    },
    {
      name: "Fallback Foundation With An Exceptionally Long Sponsor Name That Must Truncate Cleanly",
      websiteUrl: "https://fallback.example.org",
      logoUrl: "https://cdn.example.invalid/broken-logo.png",
    },
    {
      // Non-HTTPS website URL should be filtered out defensively on the public view.
      name: "Unsafe Protocol Sponsor",
      websiteUrl: "javascript:alert(1)",
    },
  ]);

  await mockQuizDetailsRoutes(page, quiz);
  await page.goto(`/quizzes/${quiz.id}`);

  const sponsorsSection = page.getByTestId("public-challenge-sponsors");
  await expect(sponsorsSection).toBeVisible();
  await expect(sponsorsSection.getByRole("link", { name: /Meridian Labs/i })).toHaveAttribute(
    "href",
    "https://meridian.example.com",
  );
  await expect(sponsorsSection.getByRole("link", { name: /Meridian Labs/i })).toHaveAttribute(
    "rel",
    "noopener noreferrer",
  );

  // Broken logo image must be replaced by a graceful text fallback (no broken image element left behind).
  const fallbackLink = sponsorsSection.getByRole("link", { name: /Fallback Foundation/i });
  await expect(fallbackLink).toBeVisible();
  await expect(fallbackLink.locator("img")).toHaveCount(0);

  // Unsafe URL sponsor must not render as an anchor.
  await expect(sponsorsSection.getByText("Unsafe Protocol Sponsor")).toHaveCount(0);

  // Verify zero horizontal overflow even with an 80+ character sponsor name.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(2);
  expect(pageErrors).toEqual([]);
});

test("QuizDetailsView hides the sponsors section when a challenge has no sponsors", async ({ page }) => {
  const quiz = makeSponsoredQuiz([], { id: "quiz-no-sponsors-1" });
  await mockQuizDetailsRoutes(page, quiz);
  await page.goto(`/quizzes/${quiz.id}`);

  await expect(page.getByRole("heading", { name: quiz.title, exact: true })).toBeVisible();
  await expect(page.getByTestId("public-challenge-sponsors")).toHaveCount(0);
});

test("QuizDetailsView caps and renders up to 10 sponsors without overflow on mobile viewports", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const sponsors = Array.from({ length: 10 }, (_, index) => ({
    name: `Sponsor Partner ${index + 1}`,
    websiteUrl: `https://sponsor-${index + 1}.example.com`,
  }));
  const quiz = makeSponsoredQuiz(sponsors, { id: "quiz-ten-sponsors-1" });
  await mockQuizDetailsRoutes(page, quiz);
  await page.goto(`/quizzes/${quiz.id}`);

  const sponsorsSection = page.getByTestId("public-challenge-sponsors");
  await expect(sponsorsSection).toBeVisible();
  await expect(sponsorsSection.locator("a")).toHaveCount(10);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(2);
});
