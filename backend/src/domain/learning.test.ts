import assert from "node:assert/strict";
import test from "node:test";
import {
  getLearningLesson,
  isLearningLessonId,
  LEARNING_PATH_VERSION,
  projectLearningPath,
  UPSHIFT_LESSONS,
  type LearningProgressRecord,
} from "./learning.js";

test("UPSHIFT learning path has unique stable lesson identifiers and practical exercises", () => {
  const ids = UPSHIFT_LESSONS.map((lesson) => lesson.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, 15);
  for (const lesson of UPSHIFT_LESSONS) {
    assert.ok(lesson.objective.length > 0);
    assert.ok(lesson.sections.length > 0);
    assert.ok(lesson.exercise.prompt.length > 0);
    assert.ok(lesson.exercise.deliverable.length > 0);
  }
});

test("learning progress projection is owner-independent, version-scoped and defaults missing lessons", () => {
  const records: LearningProgressRecord[] = [
    {
      id: "owner_find-a-real-problem",
      uid: "owner",
      lessonId: "find-a-real-problem",
      pathVersion: LEARNING_PATH_VERSION,
      status: "in_progress",
      startedAtMs: 100,
      completedAtMs: null,
      updatedAtMs: 100,
    },
    {
      id: "owner_research-buyer-demand",
      uid: "owner",
      lessonId: "research-buyer-demand",
      pathVersion: LEARNING_PATH_VERSION,
      status: "completed",
      startedAtMs: 200,
      completedAtMs: 300,
      updatedAtMs: 300,
    },
    {
      id: "owner_scope-a-clear-offer",
      uid: "owner",
      lessonId: "scope-a-clear-offer",
      pathVersion: LEARNING_PATH_VERSION - 1,
      status: "completed",
      startedAtMs: 50,
      completedAtMs: 60,
      updatedAtMs: 60,
    },
  ];
  const path = projectLearningPath(records);
  assert.equal(path.length, UPSHIFT_LESSONS.length);
  const first = path[0]!;
  const second = path[1]!;
  const third = path[2]!;
  assert.equal(first.progress, "in_progress");
  assert.equal(first.startedAtMs, 100);
  assert.equal(first.currentSlideIndex, 0);
  assert.equal(second.progress, "completed");
  assert.equal(second.currentSlideIndex, 0);
  assert.equal(second.completedAtMs, 300);
  assert.equal(third.progress, "not_started");
  assert.equal(third.completedAtMs, null);
});

test("learning progress projection resumes from the persisted slide without changing lesson identity", () => {
  const path = projectLearningPath([{
    id: "owner_find-a-real-problem",
    uid: "owner",
    lessonId: "find-a-real-problem",
    pathVersion: LEARNING_PATH_VERSION,
    status: "in_progress",
    startedAtMs: 100,
    completedAtMs: null,
    currentSlideIndex: 1,
    updatedAtMs: 200,
  }]);
  assert.equal(path[0]?.currentSlideIndex, 1);
  assert.equal(path[0]?.id, "find-a-real-problem");
});

test("lesson lookup rejects unknown identifiers", () => {
  assert.equal(isLearningLessonId("find-a-real-problem"), true);
  assert.equal(isLearningLessonId("../other-user"), false);
  assert.equal(getLearningLesson("missing-lesson"), null);
});

