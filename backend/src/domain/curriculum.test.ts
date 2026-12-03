import assert from "node:assert/strict";
import test from "node:test";
import { LEARNING_PATH_VERSION, projectLearningPath } from "./learning.js";
import {
  getPublishedCourse,
  getPreviousLessonId,
  getCoursePrerequisiteLessonIds,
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
  assert.equal(UPSHIFT_COURSES.length, 3);
  assert.deepEqual(getCoursePrerequisiteLessonIds("define-a-bounded-engagement"), [
    "find-a-real-problem", "research-buyer-demand", "scope-a-clear-offer", "make-proof-before-promises", "run-a-responsible-market-test"
  ]);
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
  assert.equal(catalog.length, 3);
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
  const detail = projectLearningCourse(course, projectLearningPath([]));
  assert.equal(detail.progress.percentComplete, 0);
  assert.equal(detail.progress.nextLessonId, "find-a-real-problem");
});


test("published lesson order exposes only the immediately preceding prerequisite", () => {
  assert.equal(getPreviousLessonId("find-a-real-problem"), null);
  assert.equal(getPreviousLessonId("research-buyer-demand"), "find-a-real-problem");
  assert.equal(getPreviousLessonId("scope-a-clear-offer"), "research-buyer-demand");
  assert.equal(getPreviousLessonId("missing-lesson"), null);
});


test("the published course sequence declares prerequisites and unique lesson ownership", () => {
  const allLessonIds = UPSHIFT_COURSES.flatMap((course) => course.modules.flatMap((module) => module.lessonIds));
  assert.equal(allLessonIds.length, 15);
  assert.equal(new Set(allLessonIds).size, allLessonIds.length);
  assert.deepEqual(UPSHIFT_COURSES[1]?.prerequisiteCourseIds, ["turn-expertise-into-an-offer"]);
  assert.deepEqual(UPSHIFT_COURSES[2]?.prerequisiteCourseIds, ["deliver-a-reliable-advisory-sprint"]);
  assert.equal(getCoursePrerequisiteLessonIds("present-findings-clearly").length, 5);
});
