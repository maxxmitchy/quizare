import { describe, expect, it } from "vitest";
import {
  normalizeLearningCatalog,
  normalizeLearningCourseResponse,
  normalizeLearningLesson,
  resolveVisibleCourseIds,
} from "./learning-pathway";
import type { LearningCourseSummary } from "../services/learningApi";

const makeCourse = (id: string, prerequisiteCourseIds: string[] = []): LearningCourseSummary => ({
  id,
  title: `Course ${id}`,
  summary: "Summary",
  audience: "Learners",
  outcomes: [],
  level: "introductory",
  estimatedMinutes: 15,
  topicIds: [],
  skillIds: [],
  prerequisiteCourseIds,
  relatedCourseIds: [],
  version: 1,
  moduleCount: 1,
  lessonCount: 1,
  modules: [],
  progress: {
    totalLessons: 1,
    completedLessons: 0,
    inProgressLessons: 0,
    percentComplete: 0,
    nextLessonId: null,
  },
});

describe("resolveVisibleCourseIds", () => {
  it("terminates immediately when courses is empty or catalog is not yet loaded", () => {
    expect([...resolveVisibleCourseIds(["course-title-bcbc117a"], [])]).toEqual([
      "course-title-bcbc117a",
    ]);
    expect([...resolveVisibleCourseIds(["course-title-bcbc117a"], null)]).toEqual([
      "course-title-bcbc117a",
    ]);
    expect([...resolveVisibleCourseIds(["course-title-bcbc117a"], undefined)]).toEqual([
      "course-title-bcbc117a",
    ]);
  });

  it("expands transitive prerequisites across multiple courses without dropping entries", () => {
    const courses = [
      makeCourse("course-a"),
      makeCourse("course-b", ["course-a"]),
      makeCourse("course-c", ["course-b"]),
      makeCourse("course-d"),
    ];
    const visible = resolveVisibleCourseIds(["course-c", "course-d"], courses);
    expect([...visible].sort()).toEqual(["course-a", "course-b", "course-c", "course-d"]);
  });

  it("handles cyclic and missing prerequisites cleanly without infinite loops", () => {
    const courses = [
      makeCourse("course-a", ["course-b", "missing-course"]),
      makeCourse("course-b", ["course-a"]),
    ];
    const visible = resolveVisibleCourseIds(["course-a"], courses);
    expect([...visible].sort()).toEqual(["course-a", "course-b", "missing-course"]);
  });

  it("ignores empty or non-string IDs and malformed course entries", () => {
    const courses = [
      null as unknown as LearningCourseSummary,
      { id: "course-valid", prerequisiteCourseIds: ["prereq-1", "", null] } as unknown as LearningCourseSummary,
    ];
    const visible = resolveVisibleCourseIds(["course-valid", ""], courses);
    expect([...visible].sort()).toEqual(["course-valid", "prereq-1"]);
  });
});

describe("normalizeLearningCatalog and normalizeLearningCourseResponse", () => {
  it("normalizes the exact course-title-bcbc117a structure cleanly", () => {
    const fixture = {
      schemaVersion: 1,
      courses: [
        {
          id: "course-title-bcbc117a",
          title: "Course title",
          summary: "Course summary",
          audience: "Course audience",
          outcomes: ["Course outcome"],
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
            nextLessonId: "nsuzbznz-x-a8d52b2e",
          },
          modules: [
            {
              id: "c9f53951-f968-45db-8ec9-f22f2d935117",
              title: "Module 1",
              purpose: "Module purpose",
              lessonIds: ["nsuzbznz-x-a8d52b2e", "lesson-3c569f16"],
              lessons: [
                {
                  id: "nsuzbznz-x-a8d52b2e",
                  title: "nsuzbznz x",
                  summary: "Lesson summary",
                  objective: "Lesson objective",
                  estimatedMinutes: 10,
                  sections: [
                    { id: "s1", heading: "Slide 1", body: "Body 1", takeaways: ["Takeaway 1"], images: [], links: [] },
                    { id: "s2", heading: "Slide 2", body: "Body 2", takeaways: ["Takeaway 2"], images: [], links: [] },
                  ],
                  exercise: { prompt: "Practice prompt", deliverable: "Deliverable" },
                  progress: "not_started",
                  startedAtMs: null,
                  completedAtMs: null,
                  currentSlideIndex: 0,
                  locked: false,
                },
                {
                  id: "lesson-3c569f16",
                  title: "Lesson",
                  summary: "Second lesson",
                  objective: "Second objective",
                  estimatedMinutes: 10,
                  sections: [
                    { id: "s3", heading: "Only slide", body: "Body 3", takeaways: [], images: [], links: [] },
                  ],
                  exercise: { prompt: "Prompt", deliverable: "Output" },
                  progress: "not_started",
                  startedAtMs: null,
                  completedAtMs: null,
                  currentSlideIndex: 0,
                  locked: false,
                },
              ],
            },
          ],
        },
      ],
      lessons: [],
      standaloneLessons: [],
      summary: { publishedCourses: 1, totalLessons: 2, completedLessons: 0 },
    };

    const normalized = normalizeLearningCatalog(fixture);
    expect(normalized.courses).toHaveLength(1);
    expect(normalized.courses[0]!.id).toBe("course-title-bcbc117a");
    expect(normalized.courses[0]!.moduleCount).toBe(1);
    expect(normalized.courses[0]!.lessonCount).toBe(2);
    expect(normalized.courses[0]!.modules?.[0]?.lessons).toHaveLength(2);
    expect(normalized.summary).toEqual({ publishedCourses: 1, totalLessons: 2, completedLessons: 0 });
  });

  it("normalizes multi-module courses with duplicate/malformed modules, missing progress, and null topicIds", () => {
    const rawCatalog = {
      courses: [
        null,
        { id: "" },
        {
          id: "multi-module-course",
          title: "Multi-module course",
          topicIds: null,
          progress: null,
          modules: [
            null,
            {
              id: "mod-1",
              title: "Module 1",
              lessonIds: ["l1", "l1", "l2"],
              lessons: [
                { id: "l1", title: "L1", sections: [null, { heading: "S1", body: "B1", takeaways: [42, "ok"] }], progress: "completed" },
                { id: "l1", title: "L1 duplicate" },
                { id: "l2", title: "L2", sections: null, exercise: null },
              ],
            },
            { id: "mod-1", title: "Duplicate module" },
            {
              id: "mod-2",
              title: "Module 2",
              lessonIds: ["l3"],
              lessons: [{ id: "l3", title: "L3", sections: [], progress: "in_progress" }],
            },
          ],
        },
      ],
      standaloneLessons: [
        { id: "standalone-1", title: "Standalone", sections: [{ heading: "A", body: "B" }] },
      ],
    };

    const catalog = normalizeLearningCatalog(rawCatalog);
    expect(catalog.courses).toHaveLength(1);
    const course = catalog.courses[0]!;
    expect(course.topicIds).toEqual([]);
    expect(course.moduleCount).toBe(2);
    expect(course.lessonCount).toBe(3);
    expect(course.modules?.map((m) => m.id)).toEqual(["mod-1", "mod-2"]);
    expect(course.modules?.[0]?.lessonIds).toEqual(["l1", "l2"]);
    expect(course.modules?.[0]?.lessons?.[0]?.sections[0]?.takeaways).toEqual(["ok"]);
    expect(course.progress).toEqual({
      totalLessons: 3,
      completedLessons: 1,
      inProgressLessons: 1,
      percentComplete: 33,
      nextLessonId: "l2",
    });
    expect(catalog.standaloneLessons).toHaveLength(1);
    expect(catalog.lessons).toHaveLength(1);
  });

  it("normalizes course detail responses and rejects mismatched or non-object payloads", () => {
    expect(() => normalizeLearningCatalog(null)).toThrow(/invalid catalogue response/i);
    expect(() => normalizeLearningCourseResponse({ course: { id: "other" }, modules: [] }, "expected"))
      .toThrow(/invalid course structure/i);

    const detail = normalizeLearningCourseResponse(
      {
        schemaVersion: 1,
        course: { id: "course-1", title: "Course 1", topicIds: null },
        modules: [
          null,
          {
            id: "m1",
            title: "M1",
            lessons: [
              null,
              { id: "l1", title: "Lesson 1", sections: [{ heading: "H", body: "B" }], progress: "not_started" },
              { id: "l1", title: "Lesson 1 dup" },
            ],
          },
          { id: "m1", title: "M1 dup", lessons: [] },
        ],
      },
      "course-1",
    );

    expect(detail.course.id).toBe("course-1");
    expect(detail.course.topicIds).toEqual([]);
    expect(detail.modules).toHaveLength(1);
    expect(detail.modules[0]!.lessonIds).toEqual(["l1"]);
    expect(detail.modules[0]!.lessons).toHaveLength(1);
    expect(normalizeLearningLesson(null)).toBeNull();
  });
});
