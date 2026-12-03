export type LearningFeedback = {
  rating: 1 | 2 | 3 | 4 | 5;
  usefulness: "very_useful" | "somewhat_useful" | "not_useful";
  confidenceChange: "more_confident" | "unchanged" | "less_confident";
  nextNeed: "more_examples" | "deeper_detail" | "different_topic" | "no_follow_up";
  comment: string;
  createdAtMs: number;
  updatedAtMs: number;
};

export type LearningFeedbackInput = Omit<LearningFeedback, "createdAtMs" | "updatedAtMs">;

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function validateLearningFeedback(input: unknown):
  | { ok: true; value: LearningFeedbackInput }
  | { ok: false; message: string } {
  if (!record(input) || Object.keys(input).some((key) =>
    !["rating", "usefulness", "confidenceChange", "nextNeed", "comment"].includes(key))) {
    return { ok: false, message: "Provide only the requested lesson feedback fields." };
  }
  if (![1, 2, 3, 4, 5].includes(input.rating as number)) {
    return { ok: false, message: "Choose a rating from 1 to 5." };
  }
  if (!["very_useful", "somewhat_useful", "not_useful"].includes(String(input.usefulness))) {
    return { ok: false, message: "Choose a valid usefulness rating." };
  }
  if (!["more_confident", "unchanged", "less_confident"].includes(String(input.confidenceChange))) {
    return { ok: false, message: "Choose a valid confidence response." };
  }
  if (!["more_examples", "deeper_detail", "different_topic", "no_follow_up"].includes(String(input.nextNeed))) {
    return { ok: false, message: "Choose a valid follow-up preference." };
  }
  if (typeof input.comment !== "string" || input.comment.length > 1200 || input.comment.trim().length > 1200) {
    return { ok: false, message: "Feedback comments must be 1,200 characters or fewer." };
  }
  return {
    ok: true,
    value: {
      rating: input.rating as 1 | 2 | 3 | 4 | 5,
      usefulness: input.usefulness as LearningFeedbackInput["usefulness"],
      confidenceChange: input.confidenceChange as LearningFeedbackInput["confidenceChange"],
      nextNeed: input.nextNeed as LearningFeedbackInput["nextNeed"],
      comment: input.comment.trim(),
    },
  };
}
