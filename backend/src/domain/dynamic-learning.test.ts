import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isValidLearnContentId,
  normalizeDynamicCourseModules,
  normalizePublishedDynamicLesson,
  projectDynamicCourse,
  type DynamicProgressProjection,
  type NormalizedDynamicLesson,
} from "./dynamic-learning.js";

function makeLesson(docId: string, overrides: Record<string, unknown> = {}): NormalizedDynamicLesson {
  const normalized = normalizePublishedDynamicLesson(docId, {
    id: docId,
    status: "PUBLISHED",
    title: `Lesson ${docId}`,
    summary: "Summary",
    objective: "Objective",
    estimatedMinutes: 8,
    version: 2,
    slides: [{ id: "slide-1", heading: "Heading", body: "Body", takeaways: ["Key point"], images: [], links: [] }],
    exercise: { prompt: "Prompt", deliverable: "Deliverable" },
    ...overrides,
  });
  assert.ok(normalized);
  return normalized;
}

test("isValidLearnContentId accepts safe document IDs and rejects path traversal or empty values", () => {
  assert.equal(isValidLearnContentId("course-title-bcbc117a"), true);
  assert.equal(isValidLearnContentId("lesson_3c569f16"), true);
  assert.equal(isValidLearnContentId(""), false);
  assert.equal(isValidLearnContentId("../secret"), false);
  assert.equal(isValidLearnContentId("a/b"), false);
  assert.equal(isValidLearnContentId("a".repeat(129)), false);
  assert.equal(isValidLearnContentId(null), false);
});

test("projectDynamicCourse projects the exact course-title-bcbc117a structure consistently", () => {
  const lessonA = makeLesson("nsuzbznz-x-a8d52b2e", {
    title: "nsuzbznz x",
    slides: [
      { id: "s1", heading: "Slide 1", body: "First slide", takeaways: ["A"], images: [], links: [] },
      { id: "s2", heading: "Slide 2", body: "Second slide", takeaways: ["B"], images: [], links: [] },
    ],
  });
  const lessonB = makeLesson("lesson-3c569f16", { title: "Lesson" });
  const publishedLessons = new Map([
    [lessonA.id, lessonA],
    [lessonB.id, lessonB],
  ]);
  const progress = new Map<string, DynamicProgressProjection>([
    [lessonA.id, { progress: "completed", startedAtMs: 100, completedAtMs: 200, currentSlideIndex: 2 }],
  ]);

  const projected = projectDynamicCourse(
    "course-title-bcbc117a",
    {
      id: "course-title-bcbc117a",
      status: "PUBLISHED",
      title: "Course title",
      summary: "Course summary",
      audience: "Learners",
      outcomes: ["Outcome 1"],
      level: "introductory",
      estimatedMinutes: 30,
      topicIds: [],
      skillIds: [],
      version: 5,
      modules: [
        {
          id: "c9f53951-f968-45db-8ec9-f22f2d935117",
          title: "Module 1",
          purpose: "Purpose",
          lessonIds: ["nsuzbznz-x-a8d52b2e", "lesson-3c569f16"],
        },
      ],
    },
    publishedLessons,
    progress,
  );

  assert.equal(projected.id, "course-title-bcbc117a");
  assert.equal(projected.moduleCount, 1);
  assert.equal(projected.lessonCount, 2);
  assert.deepEqual(projected.modules[0]?.lessonIds, ["nsuzbznz-x-a8d52b2e", "lesson-3c569f16"]);
  assert.deepEqual(projected.modules[0]?.lessons.map((lesson) => lesson.id), ["nsuzbznz-x-a8d52b2e", "lesson-3c569f16"]);
  assert.deepEqual(projected.progress, {
    totalLessons: 2,
    completedLessons: 1,
    inProgressLessons: 0,
    percentComplete: 50,
    nextLessonId: "lesson-3c569f16",
  });
});

test("projectDynamicCourse handles multi-module courses with missing, unpublished, duplicate lessons and malformed module/lesson entries", () => {
  const lesson1 = makeLesson("lesson-1", {
    slides: [
      null,
      "invalid-slide",
      {
        id: "",
        heading: "Slide 1",
        body: "Body 1",
        takeaways: ["Keep me", 123, null],
        images: [null, { url: "https://example.com/a.png", alt: "Diagram" }, { alt: "Missing URL" }],
        links: [
          null,
          { id: "", label: "Bad type", targetType: "javascript" },
          { id: "link-1", label: "Next", targetType: "lesson", lessonId: "lesson-2" },
        ],
      },
    ],
    exercise: null,
  });
  const lesson2 = makeLesson("lesson-2");
  const lesson3 = makeLesson("lesson-3");
  const draftLesson = normalizePublishedDynamicLesson("lesson-draft", { status: "DRAFT", title: "Draft" });
  const archivedLesson = normalizePublishedDynamicLesson("lesson-archived", { status: "ARCHIVED", title: "Archived" });
  assert.equal(draftLesson, null);
  assert.equal(archivedLesson, null);

  const publishedLessons = new Map([
    [lesson1.id, lesson1],
    [lesson2.id, lesson2],
    [lesson3.id, lesson3],
  ]);
  const progress = new Map<string, DynamicProgressProjection>([
    ["lesson-1", { progress: "completed", startedAtMs: 10, completedAtMs: 20, currentSlideIndex: 1 }],
    ["lesson-2", { progress: "in_progress", startedAtMs: 30, completedAtMs: null, currentSlideIndex: 0 }],
  ]);

  const projected = projectDynamicCourse(
    "multi-module-course",
    {
      status: "PUBLISHED",
      title: "Multi-module resilient course",
      topicIds: null,
      skillIds: "not-an-array",
      outcomes: [123, "Valid outcome"],
      estimatedMinutes: -5,
      modules: [
        null,
        "broken-module",
        {
          id: "mod-1",
          title: "Module 1",
          purpose: "First module",
          lessonIds: ["lesson-1", "lesson-1", "lesson-missing", "lesson-draft", "lesson-archived", "../bad", "lesson-2"],
        },
        {
          id: "mod-1",
          title: "Duplicate module ID ignored",
          lessonIds: ["lesson-3"],
        },
        {
          id: "",
          title: "",
          purpose: null,
          // References lesson-2 again across modules to verify unique progress counting.
          lessonIds: ["lesson-2", "lesson-3"],
        },
      ],
    },
    publishedLessons,
    progress,
  );

  assert.equal(projected.estimatedMinutes, 1);
  assert.deepEqual(projected.topicIds, []);
  assert.deepEqual(projected.skillIds, []);
  assert.deepEqual(projected.outcomes, ["Valid outcome"]);
  assert.equal(projected.moduleCount, 2);
  assert.equal(projected.lessonCount, 3);
  assert.deepEqual(projected.modules[0]?.lessonIds, ["lesson-1", "lesson-2"]);
  assert.deepEqual(projected.modules[0]?.lessons.map((l) => l.id), ["lesson-1", "lesson-2"]);
  assert.equal(projected.modules[1]?.id, "module-5");
  assert.equal(projected.modules[1]?.title, "Module 5");
  assert.deepEqual(projected.modules[1]?.lessonIds, ["lesson-2", "lesson-3"]);
  assert.deepEqual(projected.progress, {
    totalLessons: 3,
    completedLessons: 1,
    inProgressLessons: 1,
    percentComplete: 33,
    nextLessonId: "lesson-2",
  });

  // Verify sanitized malformed lesson internals.
  const projectedLesson1 = projected.modules[0]!.lessons[0]!;
  assert.equal(projectedLesson1.sections.length, 1);
  assert.deepEqual(projectedLesson1.sections[0]?.takeaways, ["Keep me"]);
  assert.equal(projectedLesson1.sections[0]?.images.length, 1);
  assert.equal(projectedLesson1.sections[0]?.links.length, 1);
  assert.deepEqual(projectedLesson1.exercise, { prompt: "", deliverable: "" });
});

test("normalizeDynamicCourseModules handles non-array input cleanly", () => {
  assert.deepEqual(normalizeDynamicCourseModules(null), []);
  assert.deepEqual(normalizeDynamicCourseModules({}), []);
});
