import { auth, quizareApiBaseUrl } from "./firebase";

const API_BASE = quizareApiBaseUrl;

export class UpshiftApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
    this.name = "UpshiftApiError";
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in to access your private UPSHIFT workspace.");
  const token = await user.getIdToken();
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new Error("UPSHIFT could not reach the trusted API. Check your connection and try again.");
  }
  const payload = await response.json().catch(() => ({})) as {
    error?: { message?: string; code?: string };
    [key: string]: unknown;
  };
  if (!response.ok) {
    throw new UpshiftApiError(
      payload.error?.message || `Request failed (${response.status}).`,
      response.status,
      payload.error?.code,
    );
  }
  return payload as T;
}

export interface AdvancementProfile {
  uid: string;
  professionalIdentity: { profession?: string; role?: string; industry?: string; experienceLevel?: string };
  selfReportedSkills: string[];
  interests: string[];
  ambitions: string[];
  availableTime?: string;
  resourceConstraints: string[];
  preferredWorkingStyle?: string;
  communicationPreferences: string[];
  currentPrimaryGoalId: string | null;
  profileCompleteness: number;
  lastReviewedAtMs: number | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AdvancementGoal {
  id: string;
  title: string;
  description: string;
  category: string;
  desiredOutcome: string;
  baseline?: string;
  target?: string;
  measurementMethod?: string;
  targetDate?: string;
  constraints: string[];
  priority: "low" | "normal" | "high";
  status: "draft" | "active" | "paused" | "achieved" | "abandoned";
  isPrimary: boolean;
  approvedPlanId: string | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AdvancementPlan {
  id: string;
  goalId: string;
  version: number;
  strategySummary: string;
  assumptions: string[];
  milestones: Array<{ title: string; successCriteria: string; dueDate?: string }>;
  weeklyFocus: string[];
  recommendedLearningRefs: string[];
  recommendedProjectRefs: string[];
  recommendedChallengeRefs: string[];
  approvalStatus: "draft" | "approved" | "superseded";
  approvedAtMs: number | null;
  createdAtMs: number;
}

export interface AdvancementAction {
  id: string;
  goalId: string;
  planId: string;
  title: string;
  description: string;
  actionType: "learn" | "practise" | "build" | "challenge" | "publish" | "research" | "outreach" | "review";
  status: "suggested" | "accepted" | "in_progress" | "completed" | "skipped" | "blocked";
  scheduledDate?: string;
  completionEvidenceRefs: Array<{ sourceSystem: string; resourceType: string; resourceId: string; label?: string; provenance: string }>;
  createdAtMs: number;
}

export interface AdvancementToday {
  profile: AdvancementProfile | null;
  primaryGoal: AdvancementGoal | null;
  approvedPlan: AdvancementPlan | null;
  nextAction: (AdvancementAction & { reason: string }) | null;
  recommendation: { title: string; reason: string } | null;
}

export async function fetchAdvancementToday(): Promise<AdvancementToday> {
  return (await request<{ today: AdvancementToday }>("/v1/advancement/today")).today;
}

export async function saveAdvancementProfile(input: {
  professionalIdentity: AdvancementProfile["professionalIdentity"];
  selfReportedSkills: string[];
  interests: string[];
  ambitions: string[];
  availableTime?: string;
  resourceConstraints: string[];
  preferredWorkingStyle?: string;
  communicationPreferences: string[];
}): Promise<AdvancementProfile> {
  return (await request<{ profile: AdvancementProfile }>("/v1/advancement/profile", {
    method: "PUT", body: JSON.stringify(input),
  })).profile;
}

export async function createAdvancementGoal(input: {
  title: string; description: string; category: string; desiredOutcome: string;
  baseline?: string; target?: string; measurementMethod?: string; targetDate?: string;
  constraints: string[]; priority: "low" | "normal" | "high";
}): Promise<AdvancementGoal> {
  return (await request<{ goal: AdvancementGoal }>("/v1/advancement/goals", {
    method: "POST", body: JSON.stringify(input),
  })).goal;
}

export async function patchAdvancementGoal(goalId: string, input: {
  title?: string; description?: string; category?: string; desiredOutcome?: string;
  baseline?: string; target?: string; measurementMethod?: string; targetDate?: string | null;
  constraints?: string[]; priority?: "low" | "normal" | "high";
}): Promise<AdvancementGoal> {
  return (await request<{ goal: AdvancementGoal }>(`/v1/advancement/goals/${encodeURIComponent(goalId)}`, {
    method: "PATCH", body: JSON.stringify(input),
  })).goal;
}
export async function activateAdvancementGoal(goalId: string): Promise<AdvancementGoal> {
  return (await request<{ goal: AdvancementGoal }>(`/v1/advancement/goals/${encodeURIComponent(goalId)}/activate`, {
    method: "POST", body: "{}",
  })).goal;
}

export async function createAdvancementPlan(goalId: string, input: {
  strategySummary: string; assumptions: string[];
  milestones: Array<{ title: string; successCriteria: string; dueDate?: string }>;
  weeklyFocus: string[];
  recommendedLearningRefs: string[]; recommendedProjectRefs: string[]; recommendedChallengeRefs: string[];
}): Promise<AdvancementPlan> {
  return (await request<{ plan: AdvancementPlan }>(`/v1/advancement/goals/${encodeURIComponent(goalId)}/plans`, {
    method: "POST", body: JSON.stringify(input),
  })).plan;
}

export async function approveAdvancementPlan(planId: string): Promise<AdvancementPlan> {
  return (await request<{ plan: AdvancementPlan }>(`/v1/advancement/plans/${encodeURIComponent(planId)}/approve`, {
    method: "POST", body: JSON.stringify({ confirm: true }),
  })).plan;
}

export async function createAdvancementAction(input: {
  goalId: string; planId: string; title: string; description: string;
  actionType: AdvancementAction["actionType"]; scheduledDate?: string;
}): Promise<AdvancementAction> {
  return (await request<{ action: AdvancementAction }>("/v1/advancement/actions", {
    method: "POST", body: JSON.stringify(input),
  })).action;
}

export async function transitionAdvancementAction(
  actionId: string,
  transition: "accept" | "start" | "complete" | "skip",
  evidenceRefs?: Array<{ sourceSystem: string; resourceType: string; resourceId: string; label?: string }>,
): Promise<AdvancementAction> {
  return (await request<{ action: AdvancementAction }>(
    `/v1/advancement/actions/${encodeURIComponent(actionId)}/${transition}`,
    { method: "POST", body: JSON.stringify(transition === "complete" ? { evidenceRefs: evidenceRefs ?? [] } : {}) },
  )).action;
}

export async function fetchAdvancementGoals(): Promise<AdvancementGoal[]> {
  return (await request<{ goals: AdvancementGoal[] }>("/v1/advancement/goals")).goals;
}


export interface AdvancementMilestone {
  id: string;
  goalId: string;
  planId: string;
  title: string;
  successCriteria: string;
  dueDate?: string;
  status: "not_started" | "in_progress" | "achieved" | "superseded";
  evidenceRefs: Array<{ sourceSystem: string; resourceType: string; resourceId: string; label?: string; provenance: string }>;
  achievedAtMs: number | null;
}

export async function fetchAdvancementMilestones(goalId: string): Promise<AdvancementMilestone[]> {
  return (await request<{ milestones: AdvancementMilestone[] }>(
    `/v1/advancement/goals/${encodeURIComponent(goalId)}/milestones`,
  )).milestones;
}


export async function fetchAdvancementPlans(goalId: string): Promise<AdvancementPlan[]> {
  return (await request<{ plans: AdvancementPlan[] }>(
    `/v1/advancement/goals/${encodeURIComponent(goalId)}/plans`,
  )).plans;
}


export type LearningProgressStatus = "not_started" | "in_progress" | "completed";

export interface LearningLesson {
  id: string;
  title: string;
  summary: string;
  estimatedMinutes: number;
  objective: string;
  sections: Array<{ heading: string; body: string; takeaways: string[] }>;
  exercise: { prompt: string; deliverable: string };
  progress: LearningProgressStatus;
  startedAtMs: number | null;
  completedAtMs: number | null;
}

export interface LearningPath {
  pathVersion: number;
  lessons: LearningLesson[];
  summary: { total: number; completed: number; inProgress: number };
}

export async function fetchLearningPath(): Promise<LearningPath> {
  return request<LearningPath>("/v1/learn/path");
}

export async function startLearningLesson(lessonId: string): Promise<LearningLesson> {
  return (await request<{ lesson: LearningLesson }>(
    `/v1/learn/lessons/${encodeURIComponent(lessonId)}/start`,
    { method: "POST", body: "{}" },
  )).lesson;
}

export async function completeLearningLesson(lessonId: string): Promise<LearningLesson> {
  return (await request<{ lesson: LearningLesson }>(
    `/v1/learn/lessons/${encodeURIComponent(lessonId)}/complete`,
    { method: "POST", body: "{}" },
  )).lesson;
}
