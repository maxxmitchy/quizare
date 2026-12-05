import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildLearningRecommendations } from "./learning-recommendations.js";
import type { LearningCourseWithProgress } from "./curriculum.js";

const courses: LearningCourseWithProgress[] = [
  {
    id: "starter", title: "Start with discovery", summary: "Problem and buyer research",
    audience: "Professionals", outcomes: [], level: "introductory", estimatedMinutes: 30,
    topicIds: ["problem-discovery"], skillIds: ["research"], modules: [],
    prerequisiteCourseIds: [], relatedCourseIds: [], status: "published", version: 1,
    progress: { totalLessons: 4, completedLessons: 2, inProgressLessons: 1, percentComplete: 50, nextLessonId: "lesson-3" },
  },
  {
    id: "advanced", title: "Advanced analysis", summary: "Deeper operational analysis",
    audience: "Professionals", outcomes: [], level: "advanced", estimatedMinutes: 40,
    topicIds: ["analysis"], skillIds: ["data-analysis"], modules: [],
    prerequisiteCourseIds: ["starter"], relatedCourseIds: [], status: "published", version: 1,
    progress: { totalLessons: 3, completedLessons: 0, inProgressLessons: 0, percentComplete: 0, nextLessonId: "lesson-5" },
  },
];

describe("learning recommendations", () => {
  it("prioritizes continuing in-progress learning and explains the signal", () => {
    const result = buildLearningRecommendations(courses, [], [], []);
    assert.equal(result[0]?.courseId, "starter");
    assert.ok(result[0]?.signals.includes("continue_progress"));
  });

  it("uses profile interests and recent learner feedback as explainable signals", () => {
    const result = buildLearningRecommendations(courses, ["data analysis"], [], [{
      rating: 3, usefulness: "somewhat_useful", confidenceChange: "unchanged",
      nextNeed: "deeper_detail", comment: "", createdAtMs: 1, updatedAtMs: 2,
    }]);
    assert.ok(result.find((item) => item.courseId === "advanced")?.signals.includes("matches_profile_interests"));
    assert.ok(result.find((item) => item.courseId === "advanced")?.signals.includes("learner_requested_more_depth"));
  });

  it("keeps fully completed courses available for review and reinforcement", () => {
    const complete = courses.map((course) => ({
      ...course, progress: { ...course.progress, completedLessons: course.progress.totalLessons, inProgressLessons: 0 },
    }));
    const result = buildLearningRecommendations(complete, [], [], []);
    assert.equal(result.length, 2);
    assert.ok(result.every((item) => item.signals.includes("completed_course")));
    assert.ok(result.every((item) => item.reason.includes("You've completed this course")));
  });
});
