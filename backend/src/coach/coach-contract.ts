import type { AdvancementToday } from "../repositories/advancement-store.js";
import type { OpportunityBrief } from "../domain/opportunity.js";
import type { LearningLessonWithProgress } from "../domain/learning.js";

export const COACH_MODES = ["ask", "plan", "learn", "review"] as const;
export type CoachMode = (typeof COACH_MODES)[number];
export interface CoachContextConsent { advancement: boolean; learning: boolean; build: boolean; }
export interface CoachRequest { mode: CoachMode; message: string; context: CoachContextConsent; }
export type CoachRequestValidation = { ok: true; value: CoachRequest } | { ok: false; message: string };
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function validateCoachRequest(value: unknown): CoachRequestValidation {
  if (!isRecord(value) || Object.keys(value).some((key) => !["mode", "message", "context"].includes(key)) ||
      !["mode", "message", "context"].every((key) => Object.hasOwn(value, key))) {
    return { ok: false, message: "Choose a Coach mode, enter a message and review the context permissions." };
  }
  if (typeof value.mode !== "string" || !COACH_MODES.includes(value.mode as CoachMode)) {
    return { ok: false, message: "Choose Ask, Plan, Learn or Review." };
  }
  if (typeof value.message !== "string" || !value.message.trim() || value.message.trim().length > 4_000) {
    return { ok: false, message: "Your message must contain between 1 and 4,000 characters." };
  }
  const context = value.context;
  if (!isRecord(context) || Object.keys(context).some((key) => !["advancement", "learning", "build"].includes(key)) ||
      !["advancement", "learning", "build"].every((key) => typeof context[key] === "boolean")) {
    return { ok: false, message: "Context permissions must be explicit true or false choices." };
  }
  return { ok: true, value: {
    mode: value.mode as CoachMode, message: value.message.trim(),
    context: { advancement: context.advancement as boolean, learning: context.learning as boolean, build: context.build as boolean },
  } };
}

export function coachModeInstruction(mode: CoachMode): string {
  const instructions: Record<CoachMode, string> = {
    ask: "ASK MODE: answer clearly, distinguish facts from assumptions, and ask one focused follow-up only when it materially changes the answer.",
    plan: "PLAN MODE: define one outcome, identify constraints and assumptions, then propose a realistic sequence of no more than three priorities. Do not create or save a plan.",
    learn: "LEARN MODE: teach the relevant concept in plain language, use a short example, check understanding and suggest one useful practice activity. Do not claim the user completed a lesson.",
    review: "REVIEW MODE: critically assess work or evidence supplied. Separate strengths, gaps, unsupported claims and next improvements. Never imply independent verification unless supplied context records it.",
  };
  return instructions[mode];
}

export function buildCoachContext(input: {
  consent: CoachContextConsent;
  advancement?: AdvancementToday;
  learning?: LearningLessonWithProgress[];
  opportunities?: OpportunityBrief[];
}): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  if (input.consent.advancement && input.advancement) {
    const value = input.advancement;
    result.advancement = {
      profile: value.profile ? {
        profession: value.profile.professionalIdentity.profession ?? null,
        role: value.profile.professionalIdentity.role ?? null,
        industry: value.profile.professionalIdentity.industry ?? null,
        experienceLevel: value.profile.professionalIdentity.experienceLevel ?? null,
        selfReportedSkills: value.profile.selfReportedSkills.slice(0, 15),
        interests: value.profile.interests.slice(0, 12),
        ambitions: value.profile.ambitions.slice(0, 8),
        availableTime: value.profile.availableTime ?? null,
        resourceConstraints: value.profile.resourceConstraints.slice(0, 10),
        preferredWorkingStyle: value.profile.preferredWorkingStyle ?? null,
      } : null,
      primaryGoal: value.primaryGoal ? {
        title: value.primaryGoal.title, description: value.primaryGoal.description,
        desiredOutcome: value.primaryGoal.desiredOutcome, status: value.primaryGoal.status,
        priority: value.primaryGoal.priority, targetDate: value.primaryGoal.targetDate ?? null,
      } : null,
      approvedPlan: value.approvedPlan ? {
        strategySummary: value.approvedPlan.strategySummary,
        weeklyFocus: value.approvedPlan.weeklyFocus.slice(0, 5),
        milestones: value.approvedPlan.milestones.slice(0, 8).map((item) => ({
          title: item.title, successCriteria: item.successCriteria, dueDate: item.dueDate ?? null,
        })),
      } : null,
      nextAction: value.nextAction ? {
        title: value.nextAction.title, description: value.nextAction.description,
        status: value.nextAction.status, scheduledDate: value.nextAction.scheduledDate ?? null,
      } : null,
      recommendation: value.recommendation,
    };
  }
  if (input.consent.learning && input.learning) {
    result.learning = input.learning.slice(0, 40).map((lesson) => ({
      title: lesson.title, summary: lesson.summary, objective: lesson.objective,
      estimatedMinutes: lesson.estimatedMinutes, progress: lesson.progress,
    }));
  }
  if (input.consent.build && input.opportunities) {
    result.build = input.opportunities.slice(0, 20).map((item) => ({
      title: item.title, audience: item.audience, problem: item.problem,
      desiredOutcome: item.desiredOutcome, status: item.status, context: item.context ?? null,
    }));
  }
  return result;
}
