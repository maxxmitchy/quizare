import { describe, expect, it } from "vitest";
import { EDITORIAL_COURSE_TEMPLATES } from "./editorial-course-templates";

describe("source-backed editorial course templates", () => {
  it("keeps every starter template clearly structured for independent editorial review", () => {
    expect(EDITORIAL_COURSE_TEMPLATES.length).toBeGreaterThanOrEqual(3);

    for (const course of EDITORIAL_COURSE_TEMPLATES) {
      expect(course.title.trim().length).toBeGreaterThan(10);
      expect(course.outcomes.length).toBeGreaterThanOrEqual(3);
      expect(course.modules.length).toBeGreaterThan(0);
      expect(course.lessons.length).toBeGreaterThan(0);
      expect(new Set(course.lessons.map((lesson) => lesson.id)).size).toBe(course.lessons.length);

      for (const lesson of course.lessons) {
        expect(lesson.objective.trim().length).toBeGreaterThan(20);
        expect(lesson.sections.length).toBeGreaterThanOrEqual(2);
        expect(lesson.exercise.prompt.trim().length).toBeGreaterThan(20);
        expect(lesson.exercise.deliverable.trim().length).toBeGreaterThan(10);
        expect(lesson.sources.length).toBeGreaterThan(0);

        for (const source of lesson.sources) {
          expect(source.url).toMatch(/^https:\/\//);
          expect(source.title.trim().length).toBeGreaterThan(5);
          expect(source.publisher.trim().length).toBeGreaterThan(2);
        }
      }

      const referencedLessons = course.modules.flatMap((module) => module.lessonIds);
      expect(new Set(referencedLessons).size).toBe(course.lessons.length);
      expect(referencedLessons.sort()).toEqual(course.lessons.map((lesson) => lesson.id).sort());
    }
  });

  it("does not link draft templates to other unpublished template courses", () => {
    const templateIds = new Set(EDITORIAL_COURSE_TEMPLATES.map((course) => course.id));

    for (const course of EDITORIAL_COURSE_TEMPLATES) {
      for (const reference of [...course.prerequisiteCourseIds, ...course.relatedCourseIds]) {
        expect(templateIds.has(reference)).toBe(false);
      }
    }
  });

  it("provides a Nigerian community-pharmacy operations pathway grounded in PCN and NAFDAC guidance", () => {
    const course = EDITORIAL_COURSE_TEMPLATES.find(
      (candidate) => candidate.id === "run-a-safe-and-reliable-community-pharmacy",
    );

    expect(course).toBeDefined();
    expect(course?.lessons).toHaveLength(7);
    expect(course?.modules).toHaveLength(4);

    const sources = course?.lessons.flatMap((lesson) => lesson.sources) ?? [];
    expect(sources.some((source) => source.publisher === "Pharmacy Council of Nigeria")).toBe(true);
    expect(sources.some((source) => source.publisher === "National Agency for Food and Drug Administration and Control")).toBe(true);

    const lessonText = course?.lessons
      .flatMap((lesson) => [lesson.title, ...lesson.sections.map((section) => section.body)])
      .join(" ")
      .toLowerCase() ?? "";

    for (const concept of ["supplier", "batch", "expiry", "fefo", "quarantine", "recall", "temperature", "self-inspection"]) {
      expect(lessonText).toContain(concept);
    }
  });
});
