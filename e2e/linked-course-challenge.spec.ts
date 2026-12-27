import { expect, test, type Page } from "@playwright/test";

function makeQuiz(overrides: Record<string, unknown> = {}) {
  const now = Date.now();
  return {
    id: "quiz-linked-course-regression",
    title: "Challenge with linked course",
    description: "Browser regression for challenge learning pathways.",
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
    questionCount: 5,
    registeredCount: 12,
    prizeSplit: { firstPercent: 60, secondPercent: 30, thirdPercent: 10 },
    scoringConfig: { pointsPerCorrect: 10, negativeMarking: 0, tieBreakerRule: "FASTEST_TOTAL_TIME" },
    tags: ["regression"],
    learningCourseIds: [],
    learningLessonIds: [],
    learningTopicIds: [],
    reviewerApproved: true,
    questionFlags: [],
    createdAtMs: now,
    updatedAtMs: now,
    ...overrides,
  };
}

async function mockChallengeRoutes(page: Page, quiz: ReturnType<typeof makeQuiz>) {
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

test("quiz with no linked learning content opens cleanly without requesting the learning catalog", async ({ page }) => {
  const quiz = makeQuiz({
    id: "quiz-no-learning",
    title: "Challenge without learning links",
    learningCourseIds: [],
    learningLessonIds: [],
  });
  const catalogRequests: string[] = [];
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await mockChallengeRoutes(page, quiz);
  await page.route("**/v1/learn/catalog**", async (route) => {
    catalogRequests.push(route.request().url());
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ schemaVersion: 1, courses: [], lessons: [], standaloneLessons: [], summary: { publishedCourses: 0, totalLessons: 0, completedLessons: 0 } }) });
  });

  await page.goto("/quizzes/" + quiz.id);
  await expect(page.getByRole("heading", { name: quiz.title, exact: true })).toBeVisible();
  expect(catalogRequests).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("quiz with one individual lesson attached renders only the standalone lesson and opens it", async ({ page }) => {
  const lessonId = "lesson-3c569f16";
  const quiz = makeQuiz({
    id: "quiz-single-lesson",
    title: "Challenge with individual lesson",
    learningCourseIds: [],
    learningLessonIds: [lessonId],
  });
  const lesson = {
    id: lessonId,
    title: "Standalone preparation lesson",
    summary: "A focused single lesson linked directly to this challenge.",
    estimatedMinutes: 10,
    objective: "Master one specific concept before competing.",
    sections: [{
      id: "slide-standalone",
      heading: "Core principle",
      body: "Standalone lesson body content rendered cleanly.",
      takeaways: ["Focused takeaway"],
      images: [],
      links: [],
    }],
    exercise: { prompt: "Apply the principle.", deliverable: "One paragraph." },
    progress: "not_started",
    startedAtMs: null,
    completedAtMs: null,
    currentSlideIndex: 0,
    locked: false,
  };
  const requestedCatalogUrls: string[] = [];
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await mockChallengeRoutes(page, quiz);
  await page.route("**/v1/learn/catalog**", async (route) => {
    requestedCatalogUrls.push(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        schemaVersion: 1,
        courses: [],
        lessons: [lesson],
        standaloneLessons: [lesson],
        summary: { publishedCourses: 0, totalLessons: 1, completedLessons: 0 },
      }),
    });
  });
  await page.route("**/v1/learn/lessons/" + lessonId, async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ lesson }) });
  });

  await page.goto("/quizzes/" + quiz.id);
  await expect(page.getByRole("heading", { name: quiz.title, exact: true })).toBeVisible();
  expect(requestedCatalogUrls).toEqual([]);
  const openPreparationButton = page.getByTestId("open-challenge-preparation-button");
  await openPreparationButton.hover();
  expect(await openPreparationButton.evaluate((element) => getComputedStyle(element).backgroundColor))
    .not.toBe("rgb(255, 255, 255)");
  await openPreparationButton.click();
  await expect(page).toHaveURL(new RegExp(`/quizzes/${quiz.id}/learnimport { expect, test, type Page } from "@playwright/test";

function makeQuiz(overrides: Record<string, unknown> = {}) {
  const now = Date.now();
  return {
    id: "quiz-linked-course-regression",
    title: "Challenge with linked course",
    description: "Browser regression for challenge learning pathways.",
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
    questionCount: 5,
    registeredCount: 12,
    prizeSplit: { firstPercent: 60, secondPercent: 30, thirdPercent: 10 },
    scoringConfig: { pointsPerCorrect: 10, negativeMarking: 0, tieBreakerRule: "FASTEST_TOTAL_TIME" },
    tags: ["regression"],
    learningCourseIds: [],
    learningLessonIds: [],
    learningTopicIds: [],
    reviewerApproved: true,
    questionFlags: [],
    createdAtMs: now,
    updatedAtMs: now,
    ...overrides,
  };
}

async function mockChallengeRoutes(page: Page, quiz: ReturnType<typeof makeQuiz>) {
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

test("quiz with no linked learning content opens cleanly without requesting the learning catalog", async ({ page }) => {
  const quiz = makeQuiz({
    id: "quiz-no-learning",
    title: "Challenge without learning links",
    learningCourseIds: [],
    learningLessonIds: [],
  });
  const catalogRequests: string[] = [];
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await mockChallengeRoutes(page, quiz);
  await page.route("**/v1/learn/catalog**", async (route) => {
    catalogRequests.push(route.request().url());
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ schemaVersion: 1, courses: [], lessons: [], standaloneLessons: [], summary: { publishedCourses: 0, totalLessons: 0, completedLessons: 0 } }) });
  });

  await page.goto("/quizzes/" + quiz.id);
  await expect(page.getByRole("heading", { name: quiz.title, exact: true })).toBeVisible();
  expect(catalogRequests).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("quiz with one individual lesson attached renders only the standalone lesson and opens it", async ({ page }) => {
  const lessonId = "lesson-3c569f16";
  const quiz = makeQuiz({
    id: "quiz-single-lesson",
    title: "Challenge with individual lesson",
    learningCourseIds: [],
    learningLessonIds: [lessonId],
  });
  const lesson = {
    id: lessonId,
    title: "Standalone preparation lesson",
    summary: "A focused single lesson linked directly to this challenge.",
    estimatedMinutes: 10,
    objective: "Master one specific concept before competing.",
    sections: [{
      id: "slide-standalone",
      heading: "Core principle",
      body: "Standalone lesson body content rendered cleanly.",
      takeaways: ["Focused takeaway"],
      images: [],
      links: [],
    }],
    exercise: { prompt: "Apply the principle.", deliverable: "One paragraph." },
    progress: "not_started",
    startedAtMs: null,
    completedAtMs: null,
    currentSlideIndex: 0,
    locked: false,
  };
  const requestedCatalogUrls: string[] = [];
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await mockChallengeRoutes(page, quiz);
  await page.route("**/v1/learn/catalog**", async (route) => {
    requestedCatalogUrls.push(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        schemaVersion: 1,
        courses: [],
        lessons: [lesson],
        standaloneLessons: [lesson],
        summary: { publishedCourses: 0, totalLessons: 1, completedLessons: 0 },
      }),
    });
  });
  await page.route("**/v1/learn/lessons/" + lessonId, async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ lesson }) });
  });

  await page.goto("/quizzes/" + quiz.id);
  await expect(page.getByRole("heading", { name: quiz.title, exact: true })).toBeVisible();
  expect(requestedCatalogUrls).toEqual([]);
));
  await expect(page.getByText(lesson.title, { exact: true })).toBeVisible();
  await expect(page.getByText("Standalone lesson", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Open lesson/i }).click();
  await expect(page.getByRole("dialog", { name: lesson.title })).toBeVisible();
  await expect(page.getByText("Standalone lesson body content rendered cleanly.")).toBeVisible();
  await page.getByRole("button", { name: "Close lesson introduction" }).click();
  const challengeBreadcrumb = page.getByRole("navigation", { name: "Breadcrumb" })
    .getByRole("button", { name: `Back to ${quiz.title}` });
  await challengeBreadcrumb.hover();
  expect(await challengeBreadcrumb.evaluate((element) => getComputedStyle(element).backgroundColor))
    .not.toBe("rgb(255, 255, 255)");
  await challengeBreadcrumb.click();
  await expect(page).toHaveURL(new RegExp(`/quizzes/${quiz.id}$`));
  await expect(page.getByRole("heading", { name: quiz.title, exact: true })).toBeVisible();
  expect(requestedCatalogUrls).toHaveLength(1);
  expect(requestedCatalogUrls[0]).toContain("lessonIds=" + lessonId);
  expect(requestedCatalogUrls[0]).not.toContain("courseIds=");
  expect(pageErrors).toEqual([]);
});

test("quiz with full course course-title-bcbc117a attached opens its preparation library, course overview, and lessons without freezing", async ({ page }) => {
  const quizId = "quiz-course-bcbc117a-regression";
  const courseId = "course-title-bcbc117a";
  const lessonOneId = "nsuzbznz-x-a8d52b2e";
  const lessonTwoId = "lesson-3c569f16";
  const quiz = makeQuiz({
    id: quizId,
    title: "Challenge with full course attached",
    learningCourseIds: [courseId],
    learningLessonIds: [],
  });
  const lessonOne = {
    id: lessonOneId,
    title: "nsuzbznz x",
    summary: "First lesson in course-title-bcbc117a.",
    estimatedMinutes: 10,
    objective: "Verify the first course lesson opens cleanly.",
    sections: [
      {
        id: "slide-1",
        heading: "Opening concept",
        body: "First slide of lesson one has loaded successfully.",
        takeaways: ["First takeaway"],
        images: [],
        links: [],
      },
      {
        id: "slide-2",
        heading: "Second concept",
        body: "Second slide of lesson one.",
        takeaways: ["Second takeaway"],
        images: [],
        links: [],
      },
    ],
    exercise: { prompt: "Summarize lesson one.", deliverable: "A short summary." },
    progress: "not_started",
    startedAtMs: null,
    completedAtMs: null,
    currentSlideIndex: 0,
    locked: false,
  };
  const lessonTwo = {
    id: lessonTwoId,
    title: "Lesson",
    summary: "Second lesson in course-title-bcbc117a.",
    estimatedMinutes: 10,
    objective: "Verify the second course lesson is visible.",
    sections: [{
      id: "slide-3",
      heading: "Follow-up idea",
      body: "Lesson two slide body.",
      takeaways: ["Follow-up takeaway"],
      images: [],
      links: [],
    }],
    exercise: { prompt: "Summarize lesson two.", deliverable: "Notes." },
    progress: "not_started",
    startedAtMs: null,
    completedAtMs: null,
    currentSlideIndex: 0,
    locked: false,
  };
  const course = {
    id: courseId,
    title: "Course title",
    summary: "Full course attached to this challenge.",
    audience: "Challenge participants",
    outcomes: ["Complete both lessons."],
    level: "introductory",
    estimatedMinutes: 30,
    topicIds: [],
    skillIds: [],
    prerequisiteCourseIds: [],
    relatedCourseIds: [],
    version: 5,
    moduleCount: 1,
    lessonCount: 2,
    progress: {
      totalLessons: 2,
      completedLessons: 0,
      inProgressLessons: 0,
      percentComplete: 0,
      nextLessonId: lessonOneId,
    },
    modules: [{
      id: "c9f53951-f968-45db-8ec9-f22f2d935117",
      title: "Module 1",
      purpose: "Core lessons for the challenge.",
      lessonIds: [lessonOneId, lessonTwoId],
      lessons: [lessonOne, lessonTwo],
    }],
  };
  const courseDetail = {
    schemaVersion: 1,
    course,
    modules: course.modules,
  };
  const requested: string[] = [];
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await mockChallengeRoutes(page, quiz);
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
        summary: { publishedCourses: 1, totalLessons: 2, completedLessons: 0 },
      }),
    });
  });
  await page.route("**/v1/learn/courses/" + courseId, async (route) => {
    requested.push("course");
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(courseDetail) });
  });

  await page.goto("/quizzes/" + quizId);
  await expect(page.getByRole("heading", { name: quiz.title, exact: true })).toBeVisible();
  await page.getByTestId("open-challenge-preparation-button").click();
  await expect(page).toHaveURL(new RegExp(`/quizzes/${quizId}/learn$`));
  await expect(page.getByText(course.title, { exact: true })).toBeVisible();
  await expect(page.getByText("2 lessons")).toBeVisible();
  await expect(page.getByText("1 modules")).toBeVisible();
  await page.getByRole("button", { name: "Explore course" }).click();
  await expect(page.getByText("Module 1", { exact: true })).toBeVisible();
  await expect(page.getByText(lessonOne.title, { exact: true })).toBeVisible();
  await expect(page.getByText(lessonTwo.title, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: new RegExp(lessonOne.title) }).click();
  await expect(page.getByRole("dialog", { name: lessonOne.title })).toBeVisible();
  await expect(page.getByText("First slide of lesson one has loaded successfully.")).toBeVisible();
  await expect(page.getByText("Loading course overview…")).toHaveCount(0);
  await page.getByRole("button", { name: "Close lesson introduction" }).click();
  await page.getByRole("button", { name: "Challenge details" }).click();
  await expect(page).toHaveURL(new RegExp(`/quizzes/${quizId}$`));
  await expect(page.getByRole("heading", { name: quiz.title, exact: true })).toBeVisible();
  expect(requested.filter((item) => item === "catalog")).toHaveLength(1);
  expect(requested.filter((item) => item === "course")).toHaveLength(1);
  expect(pageErrors).toEqual([]);
});

test("multi-module course with duplicate/malformed entries renders cleanly without hanging", async ({ page }) => {
  const courseId = "course-multi-module-resilient";
  const quiz = makeQuiz({
    id: "quiz-multi-module",
    title: "Multi-module challenge",
    learningCourseIds: [courseId],
  });
  const lessonA = {
    id: "lesson-m1-a",
    title: "Module 1 Lesson A",
    summary: "First lesson",
    estimatedMinutes: 6,
    objective: "Objective A",
    sections: [{ id: "s1", heading: "Intro", body: "Intro body", takeaways: ["A", "A"], images: [], links: [] }],
    exercise: null,
    progress: "not_started",
    startedAtMs: null,
    completedAtMs: null,
    currentSlideIndex: 0,
    locked: false,
  };
  const lessonB = {
    id: "lesson-m2-b",
    title: "Module 2 Lesson B",
    summary: "Second module lesson",
    estimatedMinutes: 9,
    objective: "Objective B",
    sections: [{ id: "s2", heading: "Deep dive", body: "Deep dive body", takeaways: [], images: [], links: [] }],
    exercise: { prompt: "Reflect", deliverable: "Notes" },
    progress: "not_started",
    startedAtMs: null,
    completedAtMs: null,
    currentSlideIndex: 0,
    locked: false,
  };
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await mockChallengeRoutes(page, quiz);
  await page.route("**/v1/learn/catalog**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        schemaVersion: 1,
        courses: [{
          id: courseId,
          title: "Resilient Multi-Module Course",
          summary: "Course with messy optional fields",
          audience: "All learners",
          level: "intermediate",
          estimatedMinutes: 25,
          topicIds: null,
          progress: null,
          modules: [
            null,
            { id: "mod-1", title: "Foundations", purpose: "Start here", lessonIds: ["lesson-m1-a", "lesson-m1-a"], lessons: [lessonA, lessonA] },
            { id: "mod-1", title: "Duplicate Foundations", lessonIds: ["lesson-m1-a"], lessons: [lessonA] },
            { id: "mod-2", title: "Applied Practice", purpose: "Go deeper", lessonIds: ["lesson-m2-b"], lessons: [lessonB] },
          ],
        }],
        lessons: [],
        standaloneLessons: [],
        summary: { publishedCourses: 1, totalLessons: 2, completedLessons: 0 },
      }),
    });
  });
  await page.route("**/v1/learn/courses/" + courseId, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        schemaVersion: 1,
        course: { id: courseId, title: "Resilient Multi-Module Course", summary: "Course with messy optional fields", audience: "All learners", level: "intermediate", estimatedMinutes: 25, topicIds: null },
        modules: [
          null,
          { id: "mod-1", title: "Foundations", purpose: "Start here", lessonIds: ["lesson-m1-a"], lessons: [lessonA] },
          { id: "mod-2", title: "Applied Practice", purpose: "Go deeper", lessonIds: ["lesson-m2-b"], lessons: [lessonB] },
        ],
      }),
    });
  });

  await page.goto("/quizzes/" + quiz.id);
  await expect(page.getByRole("heading", { name: quiz.title, exact: true })).toBeVisible();
  await page.getByTestId("open-challenge-preparation-button").click();
  await expect(page).toHaveURL(new RegExp(`/quizzes/${quiz.id}/learn$`));
  await expect(page.getByText("Resilient Multi-Module Course", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Explore course" }).click();
  await expect(page.getByText("Foundations", { exact: true })).toBeVisible();
  await expect(page.getByText("Applied Practice", { exact: true })).toBeVisible();
  await expect(page.getByText("Module 1 Lesson A", { exact: true })).toBeVisible();
  await expect(page.getByText("Module 2 Lesson B", { exact: true })).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test("failed catalog and course-detail requests are isolated inside preparation without blocking quiz details", async ({ page }) => {
  const courseId = "course-failing-requests";
  const quiz = makeQuiz({
    id: "quiz-learning-failure-isolation",
    title: "Challenge with resilient quiz details",
    learningCourseIds: [courseId],
  });
  let catalogAttempts = 0;
  let courseAttempts = 0;
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await mockChallengeRoutes(page, quiz);
  await page.route("**/v1/learn/catalog**", async (route) => {
    catalogAttempts += 1;
    if (catalogAttempts === 1) {
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ error: { code: "LEARN_UNAVAILABLE", message: "Catalog temporarily unavailable." } }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        schemaVersion: 1,
        courses: [{
          id: courseId,
          title: "Recovered Course",
          summary: "Loaded after retry",
          audience: "Learners",
          outcomes: [],
          level: "introductory",
          estimatedMinutes: 12,
          topicIds: [],
          skillIds: [],
          prerequisiteCourseIds: [],
          relatedCourseIds: [],
          version: 1,
          moduleCount: 1,
          lessonCount: 1,
          progress: { totalLessons: 1, completedLessons: 0, inProgressLessons: 0, percentComplete: 0, nextLessonId: "l1" },
          modules: [{ id: "m1", title: "Module 1", purpose: "Purpose", lessonIds: ["l1"], lessons: [] }],
        }],
        lessons: [],
        standaloneLessons: [],
        summary: { publishedCourses: 1, totalLessons: 1, completedLessons: 0 },
      }),
    });
  });
  await page.route("**/v1/learn/courses/" + courseId, async (route) => {
    courseAttempts += 1;
    await route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: "COURSE_LOAD_FAILED", message: "Course detail temporarily unavailable." } }),
    });
  });

  await page.goto("/quizzes/" + quiz.id);
  // Quiz details remain visible and interactive without fetching the learning catalog.
  await expect(page.getByRole("heading", { name: quiz.title, exact: true })).toBeVisible();
  await page.getByTestId("open-challenge-preparation-button").click();
  await expect(page).toHaveURL(new RegExp(`/quizzes/${quiz.id}/learn$`));
  await expect(page.getByRole("alert")).toContainText("Catalog temporarily unavailable.");

  // Retrying the catalog recovers cleanly.
  await page.getByRole("button", { name: /Retry/i }).click();
  await expect(page.getByText("Recovered Course", { exact: true })).toBeVisible();

  // A failed course-detail request surfaces a bounded error and returns to the library without losing the breadcrumb back to quiz details.
  await page.getByRole("button", { name: "Explore course" }).click();
  await expect(page.getByRole("alert")).toContainText("Course detail temporarily unavailable.");
  await page.getByRole("button", { name: "Challenge details" }).click();
  await expect(page.getByRole("heading", { name: quiz.title, exact: true })).toBeVisible();
  expect(catalogAttempts).toBe(2);
  expect(courseAttempts).toBe(1);
  expect(pageErrors).toEqual([]);
});

test("malformed catalog payload fails safely inside the preparation page without crashing quiz details", async ({ page }) => {
  const quiz = makeQuiz({
    id: "quiz-malformed-catalog",
    title: "Challenge with malformed learning payload",
    learningCourseIds: ["course-malformed"],
  });
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await mockChallengeRoutes(page, quiz);
  await page.route("**/v1/learn/catalog**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(null),
    });
  });

  await page.goto("/quizzes/" + quiz.id);
  await expect(page.getByRole("heading", { name: quiz.title, exact: true })).toBeVisible();
  await page.getByTestId("open-challenge-preparation-button").click();
  await expect(page).toHaveURL(new RegExp(`/quizzes/${quiz.id}/learn$`));
  await expect(page.getByRole("alert")).toContainText(/invalid catalogue response/i);
  await page.getByRole("button", { name: "Challenge details" }).click();
  await expect(page.getByRole("heading", { name: quiz.title, exact: true })).toBeVisible();
  expect(pageErrors).toEqual([]);
});
