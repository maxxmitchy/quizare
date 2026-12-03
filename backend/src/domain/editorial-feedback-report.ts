export const MINIMUM_EDITORIAL_FEEDBACK_COHORT = 10;

export type EditorialFeedbackEntry = {
  lessonId: string;
  feedback: {
    rating: number;
    usefulness: string;
    confidenceChange: string;
    nextNeed: string;
  };
};

export type EditorialFeedbackAggregate =
  | { lessonId: string; suppressed: true; responsesLabel: "Fewer than 10" }
  | {
      lessonId: string;
      suppressed: false;
      responses: number;
      averageRating: number;
      usefulnessRate: number;
      confidenceImprovedRate: number;
    };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function aggregateEditorialFeedback(
  entries: readonly unknown[],
  minimumCohort = MINIMUM_EDITORIAL_FEEDBACK_COHORT,
): EditorialFeedbackAggregate[] {
  if (!Number.isSafeInteger(minimumCohort) || minimumCohort < 10 || minimumCohort > 1000) {
    throw new RangeError("Editorial feedback cohort threshold must be between 10 and 1,000.");
  }
  const groups = new Map<string, Array<EditorialFeedbackEntry["feedback"]>>();
  for (const entry of entries) {
    if (!isRecord(entry) || typeof entry.lessonId !== "string" || !entry.lessonId ||
        !isRecord(entry.feedback)) continue;
    const feedback = entry.feedback;
    if (!Number.isInteger(feedback.rating) || (feedback.rating as number) < 1 || (feedback.rating as number) > 5 ||
        !["very_useful", "somewhat_useful", "not_useful"].includes(String(feedback.usefulness)) ||
        !["more_confident", "unchanged", "less_confident"].includes(String(feedback.confidenceChange)) ||
        !["more_examples", "deeper_detail", "different_topic", "no_follow_up"].includes(String(feedback.nextNeed))) continue;
    const current = groups.get(entry.lessonId) ?? [];
    current.push({
      rating: feedback.rating as number,
      usefulness: String(feedback.usefulness),
      confidenceChange: String(feedback.confidenceChange),
      nextNeed: String(feedback.nextNeed),
    });
    groups.set(entry.lessonId, current);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([lessonId, feedback]) => {
    if (feedback.length < minimumCohort) {
      return { lessonId, suppressed: true as const, responsesLabel: "Fewer than 10" as const };
    }
    const total = feedback.length;
    const averageRating = feedback.reduce((sum, item) => sum + item.rating, 0) / total;
    const useful = feedback.filter((item) => item.usefulness !== "not_useful").length;
    const improved = feedback.filter((item) => item.confidenceChange === "more_confident").length;
    return {
      lessonId,
      suppressed: false as const,
      responses: total,
      averageRating: Math.round(averageRating * 100) / 100,
      usefulnessRate: Math.round((useful / total) * 100),
      confidenceImprovedRate: Math.round((improved / total) * 100),
    };
  });
}
