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
  assert.equal(ids.length, 5);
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
  assert.equal(second.progress, "completed");
  assert.equal(second.completedAtMs, 300);
  assert.equal(third.progress, "not_started");
  assert.equal(third.completedAtMs, null);
});

test("lesson lookup rejects unknown identifiers", () => {
  assert.equal(isLearningLessonId("find-a-real-problem"), true);
  assert.equal(isLearningLessonId("../other-user"), false);
  assert.equal(getLearningLesson("missing-lesson"), null);
});


import {
  getPublishedCourse,
  projectLearningCatalog,
  projectLearningCourse,
  UPSHIFT_COURSES,
  validateCurriculum,
  type LearningCourse
} from "./curriculum.js";

test("published curriculum has stable hierarchy, valid lesson references and useful metadata", () => {
  assert.deepEqual(validateCurriculum(UPSHIFT_COURSES), []);
  const course = getPublishedCourse("turn-expertise-into-an-offer");
  assert.ok(course);
  assert.equal(course.modules.length, 2);
  assert.equal(course.modules.reduce((count, module) => count + module.lessonIds.length, 0), 5);
  assert.equal(getPublishedCourse("draft-or-missing"), null);
});

test("catalogue projection calculates course progress and next lesson from persisted learner progress", () => {
  const path = projectLearningPath([{
    id: "learner_find-a-real-problem",
    uid: "learner",
    lessonId: "find-a-real-problem",
    pathVersion: LEARNING_PATH_VERSION,
    status: "completed",
    startedAtMs: 10,
    completedAtMs: 20,
    updatedAtMs: 20
  }]);
  const catalog = projectLearningCatalog(path);
  assert.equal(catalog.length, 1);
  assert.deepEqual(catalog[0]?.progress, {
    totalLessons: 5,
    completedLessons: 1,
    inProgressLessons: 0,
    percentComplete: 20,
    nextLessonId: "research-buyer-demand"
  });
});

test("curriculum validation rejects duplicate modules, self-relations and unknown course references", () => {
  const course = UPSHIFT_COURSES[0]!;
  const invalid: LearningCourse = {
    ...course,
    relatedCourseIds: [course.id, "missing-course"],
    modules: [...course.modules, course.modules[0]!]
  };
  const errors = validateCurriculum([invalid]);
  assert.ok(errors.some((error) => error.includes("duplicate module ID")));
  assert.ok(errors.some((error) => error.includes("cannot relate to itself")));
  assert.ok(errors.some((error) => error.includes("unknown course")));
});

test("course detail projection keeps lesson order and progress scoped to supplied learner records", () => {
  const course = UPSHIFT_COURSES[0]!;
  const path = projectLearningPath([]);
  const detail = projectLearningCourse(course, path);
  assert.equal(detail.progress.percentComplete, 0);
  assert.equal(detail.progress.nextLessonId, "find-a-real-problem");
});
