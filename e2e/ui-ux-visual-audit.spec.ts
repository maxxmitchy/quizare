import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const SCREENSHOT_DIR = path.resolve("test-results/ui-audit");
mkdirSync(SCREENSHOT_DIR, { recursive: true });

const AUDIT_VIEWPORTS = [
  { name: "mobile-320", width: 320, height: 640 },
  { name: "mobile-360", width: 360, height: 800 },
  { name: "mobile-390", width: 390, height: 844 },
  { name: "mobile-430", width: 430, height: 932 },
  { name: "tablet-portrait-768", width: 768, height: 1024 },
  { name: "tablet-landscape-1024", width: 1024, height: 768 },
  { name: "desktop-1440", width: 1440, height: 900 },
] as const;

function makeAuditQuizzes() {
  const now = Date.now();
  return [
    {
      id: "quiz-audit-instant",
      title: "National Engineering & Precision Instant Cup 2026",
      description: "First eligible participant to achieve 100% accuracy wins immediately under automated zero-moderator review.",
      categoryId: "cat-stem",
      categoryName: "Science & Engineering",
      difficulty: "INTERMEDIATE",
      visibility: "PUBLIC",
      status: "REGISTRATION_OPEN",
      competitionMode: "ADMIN_INSTANT_COMPETITION",
      reviewMode: "ADMIN_ZERO_REVIEW",
      winnerPolicy: "FIRST_PERFECT_COMPLETION",
      instantCompetition: {
        zeroModeratorReviewAcknowledged: true,
        publishedBy: "admin-1",
        publishedAtMs: now - 300_000,
        closingTimeMs: now + 6 * 3_600_000,
        winner: null,
      },
      creatorId: "admin-1",
      creatorName: "Platform Host",
      reviewerId: "",
      reviewerName: "Zero Moderator Review (Admin)",
      startTimeMs: now + 3_600_000,
      registrationDeadlineMs: now + 6 * 3_600_000,
      questionTimerSeconds: 20,
      entryFeeMinor: 0,
      currency: "NGN",
      questionCount: 10,
      registeredCount: 42,
      prizeSplit: { firstPercent: 100, secondPercent: 0, thirdPercent: 0 },
      scoringConfig: { pointsPerCorrect: 10, negativeMarking: 0, tieBreakerRule: "FASTEST_TOTAL_TIME" },
      tags: ["engineering", "instant"],
      learningCourseIds: [],
      learningLessonIds: [],
      learningTopicIds: [],
      reviewerApproved: false,
      questionFlags: [],
      sponsors: [
        { name: "Meridian Research Foundation", websiteUrl: "https://meridian.example.com" },
        { name: "Atlas Technical Institute With A Long Partner Name", websiteUrl: "https://atlas.example.org" },
      ],
      createdAtMs: now - 300_000,
      updatedAtMs: now - 60_000,
    },
    {
      id: "quiz-audit-free",
      title: "Constitutional Law & Civic Reasoning Invitational",
      description: "Timed civic literacy competition reviewed by an independent specialist before publication.",
      categoryId: "cat-civics",
      categoryName: "Civics & Law",
      difficulty: "ADVANCED",
      visibility: "PUBLIC",
      status: "LIVE",
      creatorId: "creator-2",
      creatorName: "Civic Guild",
      reviewerId: "reviewer-2",
      reviewerName: "Independent Reviewer",
      startTimeMs: now - 600_000,
      registrationDeadlineMs: now - 3_600_000,
      questionTimerSeconds: 25,
      entryFeeMinor: 0,
      currency: "NGN",
      questionCount: 15,
      registeredCount: 89,
      prizeSplit: { firstPercent: 60, secondPercent: 25, thirdPercent: 15 },
      scoringConfig: { pointsPerCorrect: 10, negativeMarking: 2, tieBreakerRule: "FASTEST_TOTAL_TIME" },
      tags: ["civics", "law"],
      learningCourseIds: [],
      learningLessonIds: [],
      learningTopicIds: [],
      reviewerApproved: true,
      questionFlags: [],
      sponsors: [],
      createdAtMs: now - 900_000,
      updatedAtMs: now - 120_000,
    },
  ];
}

async function mockAuditApi(page: Page, options: { emptyDiscovery?: boolean; failDiscovery?: boolean } = {}) {
  const quizzes = makeAuditQuizzes();
  await page.route("**/v1/discovery/challenges**", async (route) => {
    const url = new URL(route.request().url());
    const matched = quizzes.find((q) => url.pathname.endsWith("/" + q.id));
    if (matched) {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ quiz: matched }) });
      return;
    }
    if (options.failDiscovery) {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ error: { code: "SERVICE_UNAVAILABLE", message: "Discovery temporarily unavailable." } }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: options.emptyDiscovery ? [] : quizzes,
        featured: options.emptyDiscovery ? null : quizzes[0],
        nextCursor: null,
      }),
    });
  });

  await page.route("**/v1/learn/taxonomy", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        nodes: [
          {
            id: "subj-stem",
            level: "SUBJECT",
            name: "Science & Engineering",
            slug: "science-engineering",
            description: "Foundational mechanics, mathematics, and systems analysis.",
            order: 1,
            active: true,
          },
        ],
      }),
    });
  });

  await page.route("**/v1/learn/courses**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ courses: [], items: [], nextCursor: null }),
    });
  });
}

async function applyTheme(page: Page, theme: "light" | "dark") {
  await page.addInitScript((mode) => {
    window.localStorage.setItem("quizare_theme", mode);
    const apply = () => {
      if (!document.documentElement) return;
      document.documentElement.classList.toggle("dark", mode === "dark");
    };
    apply();
    window.addEventListener("DOMContentLoaded", apply, { once: true });
  }, theme);
}

test("visual audit across all 7 required viewports in light and dark themes with zero horizontal overflow", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await mockAuditApi(page);

  for (const theme of ["light", "dark"] as const) {
    await applyTheme(page, theme);
    for (const vp of AUDIT_VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/", { waitUntil: "domcontentloaded" });
      await expect(page.locator("header").first()).toBeVisible();
      await expect(page.getByRole("heading", { name: /Where professionals come together/i })).toBeVisible();

      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        hasDarkClass: document.documentElement.classList.contains("dark"),
      }));

      expect(metrics.hasDarkClass, `Expected theme=${theme} on ${vp.name}`).toBe(theme === "dark");
      expect(
        metrics.scrollWidth - metrics.clientWidth,
        `Horizontal overflow on Home at ${vp.name} (${theme})`,
      ).toBeLessThanOrEqual(2);

      if (["mobile-320", "mobile-390", "tablet-portrait-768", "tablet-landscape-1024", "desktop-1440"].includes(vp.name)) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, `home-${vp.name}-${theme}.png`),
          fullPage: false,
        });
      }
    }
  }

  expect(pageErrors).toEqual([]);
});

test("visual audit of Discovery, Quiz Details with sponsors, Learn library, and Auth modal keyboard accessibility", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await mockAuditApi(page);

  // Desktop Light + Dark captures of Discovery & Quiz Details
  for (const theme of ["light", "dark"] as const) {
    await applyTheme(page, theme);
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.goto("/discover", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("National Engineering & Precision Instant Cup 2026")).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, `discover-desktop-1440-${theme}.png`), fullPage: false });

    await page.goto("/quizzes/quiz-audit-instant", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("public-challenge-sponsors")).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, `quiz-details-desktop-1440-${theme}.png`), fullPage: false });

    // Mobile 390px Quiz Details capture
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/quizzes/quiz-audit-instant", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("public-challenge-sponsors")).toBeVisible();
    const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(mobileOverflow).toBeLessThanOrEqual(2);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, `quiz-details-mobile-390-${theme}.png`), fullPage: false });
  }

  // Learn library capture
  await applyTheme(page, "light");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/learn", { waitUntil: "domcontentloaded" });
  await expect(page.locator("main").first()).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "learn-desktop-1440-light.png"), fullPage: false });

  // Auth modal keyboard accessibility (open -> verify dialog -> Escape closes)
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("header").first()).toBeVisible();
  const signInBtn = page.getByRole("button", { name: /Sign In|Get Started|Open Account/i }).first();
  if (await signInBtn.isVisible()) {
    await signInBtn.click();
    const dialog = page.getByRole("dialog").first();
    await expect(dialog).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "auth-modal-desktop-1440-light.png"), fullPage: false });
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  }

  // Reduced-motion emulation check
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/discover", { waitUntil: "domcontentloaded" });
  await expect(page.locator("main").first()).toBeVisible();

  expect(pageErrors).toEqual([]);
});

test("Discovery renders clean empty state without errors when no challenges are open", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await mockAuditApi(page, { emptyDiscovery: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/discover", { waitUntil: "domcontentloaded" });
  await expect(page.locator("main").first()).toBeVisible();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(2);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "discover-empty-mobile-390-light.png"), fullPage: false });
  expect(pageErrors).toEqual([]);
});
