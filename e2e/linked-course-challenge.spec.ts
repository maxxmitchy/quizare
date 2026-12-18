import { expect, test } from "@playwright/test";

test("a quiz with an attached course opens its preparation library and course without freezing", async ({ page }) => {
  const quizId = "quiz-linked-course-regression";
  const courseId = "course-linked-regression";
  const lessonId = "lesson-linked-regression";
  const now = Date.now();
  const quiz = {
    id: quizId,
    title: "Challenge with linked course",
    description: "Browser regression for a challenge with linked preparation content.",
    categoryId: "category-regression",
    categoryName: "Regression",
    difficulty: "INTERMEDIATE",
    visibility: "PUBLIC",
    status: "REGISTRATION_OPEN",
    creatorId: "creator-regression",
    creatorName: "Regression Creator",
    reviewerId: "reviewer-regression",
    reviewerName: "Regression Reviewer",
    startTimeMs: now + 86_400_000,
    registrationDeadlineMs: now + 43_200_000,
    questionTimerSeconds: 20,
    entryFeeMinor: 0,
    currency: "NGN",
    questionCount: 1,
    registeredCount: 0,
    prizeSplit: { firstPercent: 60, secondPercent: 30, thirdPercent: 10 },
    scoringConfig: { pointsPerCorrect: 10, negativeMarking: 0, tieBreakerRule: "FASTEST_TOTAL_TIME" },
    tags: ["regression"],
    learningCourseIds: [courseId],
    learningLessonIds: [],
    learningTopicIds: [],
    reviewerApproved: true,
    questionFlags: [],
    createdAtMs: now,
    updatedAtMs: now,
  };
  const lesson = {
    id: lessonId,
    title: "Linked lesson content",
    summary: "A lesson returned through the attached course.",
    estimatedMinutes: 8,
    objective: "Verify that the linked lesson is rendered.",
    sections: [{
      id: "section-regression",
      heading: "The lesson is available",
      body: "The course and lesson relationship has loaded successfully.",
      takeaways: ["The linked lesson remains available."],
      images: [],
      links: [],
    }],
    exercise: { prompt: "Summarize the lesson.", deliverable: "A short summary." },
    progress: "not_started",
    startedAtMs: null,
    completedAtMs: null,
    currentSlideIndex: 0,
    locked: false,
  };
  const course = {
    id: courseId,
    title: "Attached preparation course",
    summary: "A course attached to this challenge.",
    audience: "Challenge participants",
    outcomes: ["Review the linked lesson."],
    level: "introductory",
    estimatedMinutes: 8,
    topicIds: [],
    skillIds: [],
    prerequisiteCourseIds: [],
    relatedCourseIds: [],
    version: 1,
    moduleCount: 1,
    lessonCount: 1,
    progress: {
      totalLessons: 1,
      completedLessons: 0,
      inProgressLessons: 0,
      percentComplete: 0,
      nextLessonId: lessonId,
    },
    modules: [{
      id: "module-regression",
      title: "Preparation module",
      purpose: "Verify linked course content.",
      lessonIds: [lessonId],
      lessons: [lesson],
    }],
  };
  const courseDetail = {
    schemaVersion: 1,
    course: { ...course, modules: undefined },
    modules: [{
      id: "module-regression",
      title: "Preparation module",
      purpose: "Verify linked course content.",
      lessonIds: [lessonId],
      lessons: [lesson],
    }],
  };
  const requested: string[] = [];
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.route("**/v1/discovery/challenges**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/" + quizId)) {
      requested.push("challenge");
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
    requested.push("taxonomy");
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ nodes: [] }) });
  });
  await page.route("**/v1/learn/catalog**", async (route) => {
    requested.push("catalog");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        schemaVersion: 1,
        courses: [course],
        lessons: [],
        standaloneLessons: [],
        summary: { publishedCourses: 1, totalLessons: 1, completedLessons: 0 },
      }),
    });
  });
  await page.route("**/v1/learn/courses/" + courseId, async (route) => {
    requested.push("course");
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(courseDetail) });
  });

  await page.goto("/quizzes/" + quizId);
  await expect(page.getByRole("heading", { name: quiz.title })).toBeVisible();
  await expect(page.getByText(course.title, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Explore course" }).click();
  await expect(page.getByText("Preparation module", { exact: true })).toBeVisible();
  await expect(page.getByText(lesson.title, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: new RegExp(lesson.title) }).click();
  await expect(page.getByRole("dialog", { name: lesson.title })).toBeVisible();
  await expect(page.getByText("The course and lesson relationship has loaded successfully.")).toBeVisible();
  await expect(page.getByText("Loading course overview…")).toHaveCount(0);
  expect(requested).toContain("catalog");
  expect(requested).toContain("course");
  expect(requested.filter((item) => item === "catalog")).toHaveLength(1);
  expect(requested.filter((item) => item === "course")).toHaveLength(1);
  expect(pageErrors).toEqual([]);
});
