export const AI_WORKER_TYPES = ["research", "creation", "review"] as const;
export type AIWorkerType = (typeof AI_WORKER_TYPES)[number];
export type AIWorkItemStatus = "proposed" | "validated" | "running" | "needs_user_approval" | "completed" | "failed" | "cancelled";
export type AIWorkItemApproval = { decision: "accepted_draft" | "dismissed"; actorUid: string; decidedAtMs: number };
export interface AIWorkItemInput { type: AIWorkerType; objective: string; sourceMaterial: string; context: { advancement: boolean; learning: boolean; build: boolean }; }
export interface AIWorkItem extends AIWorkItemInput {
  id: string; ownerUid: string; schemaVersion: 1; status: AIWorkItemStatus; approval: AIWorkItemApproval | null;
  output: string | null; model: string | null; usage: { inputTokens: number | null; outputTokens: number | null } | null;
  attemptCount: number; errorCode: string | null; createdAtMs: number; updatedAtMs: number; completedAtMs: number | null;
}
export type AIWorkItemValidation = { ok: true; value: AIWorkItemInput } | { ok: false; message: string };
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

export function validateAIWorkItemInput(value: unknown): AIWorkItemValidation {
  if (!isRecord(value) || Object.keys(value).some((key) => !["type", "objective", "sourceMaterial", "context"].includes(key)) ||
      !["type", "objective", "sourceMaterial", "context"].every((key) => Object.hasOwn(value, key))) {
    return { ok: false, message: "Provide a worker type, objective, source material and explicit context permissions." };
  }
  if (typeof value.type !== "string" || !AI_WORKER_TYPES.includes(value.type as AIWorkerType)) return { ok: false, message: "Choose Research, Creation or Review." };
  if (typeof value.objective !== "string" || value.objective.trim().length < 10 || value.objective.trim().length > 1_000) {
    return { ok: false, message: "The task objective must contain between 10 and 1,000 characters." };
  }
  if (typeof value.sourceMaterial !== "string" || value.sourceMaterial.length > 8_000) return { ok: false, message: "Source material must be text of no more than 8,000 characters." };
  if (!isRecord(value.context) || Object.keys(value.context).some((key) => !["advancement", "learning", "build"].includes(key)) ||
      !["advancement", "learning", "build"].every((key) => typeof value.context[key] === "boolean")) {
    return { ok: false, message: "Context permissions must be explicit true or false choices." };
  }
  return { ok: true, value: {
    type: value.type as AIWorkerType, objective: value.objective.trim(), sourceMaterial: value.sourceMaterial.trim(),
    context: { advancement: value.context.advancement as boolean, learning: value.context.learning as boolean, build: value.context.build as boolean },
  } };
}

export function aiWorkerInstruction(type: AIWorkerType): string {
  const prompts: Record<AIWorkerType, string> = {
    research: "RESEARCH WORKER: analyse the question and user-supplied source material. Do not browse or claim to retrieve external sources. Never invent citations, URLs, dates, statistics or quotations. Separate supplied facts, interpretation, assumptions, limitations and unanswered questions. If no source material is supplied, produce a research plan and source checklist rather than pretending research was completed.",
    creation: "CREATION WORKER: produce a useful first draft for the stated audience and objective. Label assumptions and placeholders. Do not invent customer results, testimonials, credentials or measured outcomes. This is a private draft, not a published deliverable.",
    review: "REVIEW WORKER: assess the supplied material against the stated objective. Identify strengths, gaps, unsupported claims, risks and prioritised revisions. Do not claim independent verification, professional certification or formal approval.",
  };
  return prompts[type];
}

export function canTransitionAIWorkItem(from: AIWorkItemStatus, to: AIWorkItemStatus): boolean {
  const transitions: Record<AIWorkItemStatus, readonly AIWorkItemStatus[]> = {
    proposed: ["validated", "failed", "cancelled"], validated: ["running", "failed", "cancelled"],
    running: ["needs_user_approval", "failed", "cancelled"], needs_user_approval: ["completed", "cancelled"],
    completed: [], failed: [], cancelled: [],
  };
  return transitions[from].includes(to);
}
