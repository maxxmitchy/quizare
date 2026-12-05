import type { LearningCourseWithProgress } from "./curriculum.js";
import type { LearningFeedback } from "./learning-feedback.js";

export type LearningRecommendation = {
  courseId: string;
  title: string;
  summary: string;
  reason: string;
  signals: string[];
  score: number;
};

export function buildLearningRecommendations(
  courses: readonly LearningCourseWithProgress[],
  interests: readonly string[],
  ambitions: readonly string[],
  feedback: readonly LearningFeedback[],
  limit = 5,
): LearningRecommendation[] {
  const completedIds = new Set(courses.filter((course) =>
    course.progress.totalLessons > 0 && course.progress.completedLessons === course.progress.totalLessons,
  ).map((course) => course.id));
  const interestTerms = [...interests, ...ambitions]
    .flatMap((value) => value.toLowerCase().split(/[^a-z0-9]+/))
    .filter((value) => value.length > 2);
  const latestNeed = [...feedback].sort((a, b) => b.updatedAtMs - a.updatedAtMs)[0]?.nextNeed;

  return courses
    .map((course) => {
      const signals: string[] = [];
      const completed = completedIds.has(course.id);
      let score = completed ? -20 : 0;
      if (completed) signals.push("completed_course");
      if (course.progress.inProgressLessons > 0) {
        score += 60;
        signals.push("continue_progress");
      }
      if (course.prerequisiteCourseIds.every((id) => completedIds.has(id))) {
        score += 30;
        signals.push("prerequisites_met");
      }
      const searchable = [...course.topicIds, ...course.skillIds, course.title, course.summary]
        .join(" ").toLowerCase();
      const matched = interestTerms.filter((term) => searchable.includes(term));
      if (matched.length) {
        score += Math.min(20, matched.length * 5);
        signals.push("matches_profile_interests");
      }
      if (latestNeed === "different_topic" && course.progress.inProgressLessons === 0) {
        score += 12;
        signals.push("learner_requested_a_new_topic");
      } else if (latestNeed === "deeper_detail" && course.level !== "introductory") {
        score += 12;
        signals.push("learner_requested_more_depth");
      } else if (latestNeed === "more_examples" && course.progress.inProgressLessons > 0) {
        score += 12;
        signals.push("learner_requested_more_examples");
      }
      const reason = completed
        ? "You've completed this course. Revisit it whenever you want to reinforce the learning."
        : signals.includes("continue_progress")
          ? "Continue the course you have already started."
          : signals.includes("prerequisites_met")
            ? "Your completed learning has unlocked this next course."
            : signals.includes("matches_profile_interests")
              ? "This course connects with interests in your professional profile."
              : "This is the next available course in the published library.";
      return { courseId: course.id, title: course.title, summary: course.summary, reason, signals, score };
    })
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
    .slice(0, Math.max(0, Math.min(5, limit)));
}
