import type { ProfessionalProfileSharing } from "./professional-profile-sharing.js";

/**
 * UPSHIFT Advancement domain contract.
 *
 * This module contains validation and state-transition rules only. It does not
 * read Firestore, inspect Firebase claims, or make AI-generated assertions.
 */
export const ADVANCEMENT_SCHEMA_VERSION = 1;

export const GOAL_STATUSES = ["draft", "active", "paused", "achieved", "abandoned"] as const;
export type AdvancementGoalStatus = (typeof GOAL_STATUSES)[number];

export const GOAL_PRIORITIES = ["low", "normal", "high"] as const;
export type AdvancementGoalPriority = (typeof GOAL_PRIORITIES)[number];

export const PLAN_APPROVAL_STATES = ["draft", "approved", "superseded"] as const;
export type AdvancementPlanApprovalState = (typeof PLAN_APPROVAL_STATES)[number];

export const ACTION_TYPES = ["learn", "practise", "build", "challenge", "publish", "research", "outreach", "review"] as const;
export type AdvancementActionType = (typeof ACTION_TYPES)[number];

export const ACTION_STATUSES = ["suggested", "accepted", "in_progress", "completed", "skipped", "blocked"] as const;
export type AdvancementActionStatus = (typeof ACTION_STATUSES)[number];

export interface ProfessionalIdentity {
  profession?: string;
  role?: string;
  industry?: string;
  experienceLevel?: string;
}

export interface AdvancementProfileInput {
  professionalIdentity: ProfessionalIdentity;
  selfReportedSkills: string[];
  interests: string[];
  ambitions: string[];
  availableTime?: string;
  resourceConstraints: string[];
  preferredWorkingStyle?: string;
  communicationPreferences: string[];
}

export interface AdvancementProfile extends AdvancementProfileInput {
  uid: string;
  schemaVersion: number;
  verifiedCapabilities: EvidenceReference[];
  sharing?: ProfessionalProfileSharing;
  currentPrimaryGoalId: string | null;
  profileCompleteness: number;
  lastReviewedAtMs: number | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AdvancementGoalInput {
  title: string;
  description: string;
  category: string;
  desiredOutcome: string;
  baseline?: string;
  target?: string;
  measurementMethod?: string;
  targetDate?: string;
  constraints: string[];
  priority: AdvancementGoalPriority;
}

export interface AdvancementGoalPatch {
  title?: string;
  description?: string;
  category?: string;
  desiredOutcome?: string;
  baseline?: string;
  target?: string;
  measurementMethod?: string;
  targetDate?: string | null;
  constraints?: string[];
  priority?: AdvancementGoalPriority;
}

export interface AdvancementGoal extends AdvancementGoalInput {
  id: string;
  uid: string;
  status: AdvancementGoalStatus;
  source: "user_created" | "coach_proposed";
  isPrimary: boolean;
  planVersionCounter: number;
  approvedPlanId: string | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface PlanMilestoneInput {
  title: string;
  successCriteria: string;
  dueDate?: string;
}

export interface AdvancementPlanInput {
  strategySummary: string;
  assumptions: string[];
  milestones: PlanMilestoneInput[];
  weeklyFocus: string[];
  recommendedLearningRefs: string[];
  recommendedProjectRefs: string[];
  recommendedChallengeRefs: string[];
}

export interface AdvancementPlan extends AdvancementPlanInput {
  id: string;
  uid: string;
  goalId: string;
  version: number;
  approvalStatus: AdvancementPlanApprovalState;
  approvedAtMs: number | null;
  supersedesPlanId: string | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface LinkedResourceReference {
  sourceSystem: string;
  resourceType: string;
  resourceId: string;
}

export type EvidenceProvenance = "user_reported" | "system_recorded" | "independently_verified";

export interface EvidenceReference extends LinkedResourceReference {
  label?: string;
  provenance: EvidenceProvenance;
}

export interface AdvancementActionInput {
  goalId: string;
  planId: string;
  title: string;
  description: string;
  actionType: AdvancementActionType;
  linkedResource?: LinkedResourceReference;
  scheduledDate?: string;
}

export interface AdvancementAction extends AdvancementActionInput {
  id: string;
  uid: string;
  planVersion: number;
  status: AdvancementActionStatus;
  completionEvidenceRefs: EvidenceReference[];
  acceptedAtMs: number | null;
  startedAtMs: number | null;
  completedAtMs: number | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export type AdvancementMilestoneStatus = "not_started" | "in_progress" | "achieved" | "superseded";

export interface AdvancementMilestone extends PlanMilestoneInput {
  id: string;
  uid: string;
  goalId: string;
  planId: string;
  planVersion: number;
  status: AdvancementMilestoneStatus;
  evidenceRefs: EvidenceReference[];
  achievedAtMs: number | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; message: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const hasOnlyKeys = (value: Record<string, unknown>, allowed: readonly string[]): boolean =>
  Object.keys(value).every((key) => allowed.includes(key));

const cleanText = (value: unknown, min: number, max: number): string | null => {
  if (typeof value !== "string") return null;
  const cleaned = value.trim();
  return cleaned.length >= min && cleaned.length <= max ? cleaned : null;
};

const optionalText = (value: unknown, max: number): string | undefined | null => {
  if (value === undefined) return undefined;
  if (typeof value !== "string") return null;
  const cleaned = value.trim();
  return cleaned.length <= max ? (cleaned || undefined) : null;
};

const stringList = (value: unknown, maxItems: number, maxLength: number): string[] | null => {
  if (!Array.isArray(value) || value.length > maxItems) return null;
  const result: string[] = [];
  for (const item of value) {
    const cleaned = cleanText(item, 1, maxLength);
    if (!cleaned) return null;
    if (!result.includes(cleaned)) result.push(cleaned);
  }
  return result;
};

const validDate = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

const isEnumValue = <T extends readonly string[]>(value: unknown, values: T): value is T[number] =>
  typeof value === "string" && values.includes(value);

export function calculateProfileCompleteness(input: AdvancementProfileInput): number {
  const checks = [
    Boolean(input.professionalIdentity.profession || input.professionalIdentity.role),
    Boolean(input.professionalIdentity.industry),
    input.selfReportedSkills.length > 0,
    input.interests.length > 0,
    input.ambitions.length > 0,
    Boolean(input.availableTime),
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

export function validateAdvancementProfileInput(input: unknown): ValidationResult<AdvancementProfileInput> {
  const allowed = [
    "professionalIdentity", "selfReportedSkills", "interests", "ambitions",
    "availableTime", "resourceConstraints", "preferredWorkingStyle", "communicationPreferences",
  ] as const;
  if (!isRecord(input) || !hasOnlyKeys(input, allowed)) {
    return { ok: false, message: "Provide a valid advancement profile without unknown fields." };
  }

  const identity = input.professionalIdentity === undefined ? {} : input.professionalIdentity;
  if (!isRecord(identity) || !hasOnlyKeys(identity, ["profession", "role", "industry", "experienceLevel"])) {
    return { ok: false, message: "Professional identity contains unsupported fields." };
  }
  const professionalIdentity: ProfessionalIdentity = {};
  for (const key of ["profession", "role", "industry", "experienceLevel"] as const) {
    const value = optionalText(identity[key], 100);
    if (value === null) return { ok: false, message: `${key} must be 100 characters or fewer.` };
    if (value !== undefined) professionalIdentity[key] = value;
  }

  const selfReportedSkills = input.selfReportedSkills === undefined ? [] : stringList(input.selfReportedSkills, 40, 100);
  const interests = input.interests === undefined ? [] : stringList(input.interests, 30, 100);
  const ambitions = input.ambitions === undefined ? [] : stringList(input.ambitions, 20, 240);
  const resourceConstraints = input.resourceConstraints === undefined ? [] : stringList(input.resourceConstraints, 20, 200);
  const communicationPreferences = input.communicationPreferences === undefined ? [] : stringList(input.communicationPreferences, 12, 100);
  const availableTime = optionalText(input.availableTime, 200);
  const preferredWorkingStyle = optionalText(input.preferredWorkingStyle, 120);

  if (!selfReportedSkills || !interests || !ambitions || !resourceConstraints || !communicationPreferences ||
      availableTime === null || preferredWorkingStyle === null) {
    return { ok: false, message: "One or more profile fields exceed the allowed format or length." };
  }

  return {
    ok: true,
    value: {
      professionalIdentity,
      selfReportedSkills,
      interests,
      ambitions,
      ...(availableTime ? { availableTime } : {}),
      resourceConstraints,
      ...(preferredWorkingStyle ? { preferredWorkingStyle } : {}),
      communicationPreferences,
    },
  };
}

export function validateAdvancementGoalInput(input: unknown): ValidationResult<AdvancementGoalInput> {
  const allowed = [
    "title", "description", "category", "desiredOutcome", "baseline", "target",
    "measurementMethod", "targetDate", "constraints", "priority",
  ] as const;
  if (!isRecord(input) || !hasOnlyKeys(input, allowed)) {
    return { ok: false, message: "Provide a valid goal without owner, status or system fields." };
  }
  const title = cleanText(input.title, 3, 120);
  const description = cleanText(input.description, 1, 2000);
  const category = cleanText(input.category, 2, 60);
  const desiredOutcome = cleanText(input.desiredOutcome, 5, 1000);
  const baseline = optionalText(input.baseline, 500);
  const target = optionalText(input.target, 500);
  const measurementMethod = optionalText(input.measurementMethod, 500);
  const constraints = input.constraints === undefined ? [] : stringList(input.constraints, 20, 200);
  const priority = input.priority === undefined ? "normal" : input.priority;
  const targetDate = input.targetDate;

  if (!title || !description || !category || !desiredOutcome || baseline === null || target === null ||
      measurementMethod === null || !constraints || !isEnumValue(priority, GOAL_PRIORITIES) ||
      (targetDate !== undefined && targetDate !== "" && !validDate(targetDate))) {
    return { ok: false, message: "Goal details are invalid or exceed the allowed length." };
  }

  return {
    ok: true,
    value: {
      title, description, category, desiredOutcome, constraints, priority,
      ...(baseline ? { baseline } : {}),
      ...(target ? { target } : {}),
      ...(measurementMethod ? { measurementMethod } : {}),
      ...(typeof targetDate === "string" && targetDate ? { targetDate } : {}),
    },
  };
}

export function validateAdvancementGoalPatch(input: unknown): ValidationResult<AdvancementGoalPatch> {
  const allowed = [
    "title", "description", "category", "desiredOutcome", "baseline",
    "target", "measurementMethod", "targetDate", "constraints", "priority",
  ] as const;
  if (!isRecord(input) || !hasOnlyKeys(input, allowed) || Object.keys(input).length === 0) {
    return { ok: false, message: "Provide at least one editable goal field and no system fields." };
  }
  const result: AdvancementGoalPatch = {};
  for (const [key, value] of Object.entries(input)) {
    if (key === "title") {
      const parsed = cleanText(value, 3, 120);
      if (!parsed) return { ok: false, message: "Goal title must contain 3–120 characters." };
      result.title = parsed;
    } else if (key === "description") {
      const parsed = cleanText(value, 1, 2000);
      if (!parsed) return { ok: false, message: "Goal description must contain 1–2,000 characters." };
      result.description = parsed;
    } else if (key === "category") {
      const parsed = cleanText(value, 2, 60);
      if (!parsed) return { ok: false, message: "Goal category must contain 2–60 characters." };
      result.category = parsed;
    } else if (key === "desiredOutcome") {
      const parsed = cleanText(value, 5, 1000);
      if (!parsed) return { ok: false, message: "Desired outcome must contain 5–1,000 characters." };
      result.desiredOutcome = parsed;
    } else if (key === "baseline" || key === "target" || key === "measurementMethod") {
      const parsed = optionalText(value, 500);
      if (parsed === null) return { ok: false, message: `${key} must be 500 characters or fewer.` };
      result[key] = parsed;
    } else if (key === "targetDate") {
      if (value === null || value === "") result.targetDate = null;
      else if (validDate(value)) result.targetDate = value;
      else return { ok: false, message: "Target date must use YYYY-MM-DD." };
    } else if (key === "constraints") {
      const parsed = stringList(value, 20, 200);
      if (!parsed) return { ok: false, message: "Goal constraints must contain at most 20 short entries." };
      result.constraints = parsed;
    } else if (key === "priority") {
      if (!isEnumValue(value, GOAL_PRIORITIES)) return { ok: false, message: "Goal priority is invalid." };
      result.priority = value;
    }
  }
  return { ok: true, value: result };
}

export function validateAdvancementPlanInput(input: unknown): ValidationResult<AdvancementPlanInput> {
  const allowed = [
    "strategySummary", "assumptions", "milestones", "weeklyFocus",
    "recommendedLearningRefs", "recommendedProjectRefs", "recommendedChallengeRefs",
  ] as const;
  if (!isRecord(input) || !hasOnlyKeys(input, allowed)) {
    return { ok: false, message: "Provide a valid plan draft without owner, version or approval fields." };
  }
  const strategySummary = cleanText(input.strategySummary, 10, 4000);
  const assumptions = stringList(input.assumptions ?? [], 20, 400);
  const weeklyFocus = stringList(input.weeklyFocus ?? [], 10, 240);
  const recommendedLearningRefs = stringList(input.recommendedLearningRefs ?? [], 20, 160);
  const recommendedProjectRefs = stringList(input.recommendedProjectRefs ?? [], 20, 160);
  const recommendedChallengeRefs = stringList(input.recommendedChallengeRefs ?? [], 20, 160);

  if (!strategySummary || !assumptions || !weeklyFocus || !recommendedLearningRefs ||
      !recommendedProjectRefs || !recommendedChallengeRefs || !Array.isArray(input.milestones) ||
      input.milestones.length > 20) {
    return { ok: false, message: "Plan details are invalid or exceed the allowed limits." };
  }

  const milestones: PlanMilestoneInput[] = [];
  for (const item of input.milestones) {
    if (!isRecord(item) || !hasOnlyKeys(item, ["title", "successCriteria", "dueDate"])) {
      return { ok: false, message: "Each plan milestone must contain only title, success criteria and due date." };
    }
    const title = cleanText(item.title, 3, 120);
    const successCriteria = cleanText(item.successCriteria, 5, 500);
    if (!title || !successCriteria || (item.dueDate !== undefined && !validDate(item.dueDate))) {
      return { ok: false, message: "A plan milestone is invalid." };
    }
    milestones.push({ title, successCriteria, ...(typeof item.dueDate === "string" ? { dueDate: item.dueDate } : {}) });
  }

  return {
    ok: true,
    value: {
      strategySummary, assumptions, milestones, weeklyFocus,
      recommendedLearningRefs, recommendedProjectRefs, recommendedChallengeRefs,
    },
  };
}

export function validateAdvancementActionInput(input: unknown): ValidationResult<AdvancementActionInput> {
  const allowed = ["goalId", "planId", "title", "description", "actionType", "linkedResource", "scheduledDate"] as const;
  if (!isRecord(input) || !hasOnlyKeys(input, allowed)) {
    return { ok: false, message: "Provide a valid action without owner or status fields." };
  }
  const goalId = cleanText(input.goalId, 1, 128);
  const planId = cleanText(input.planId, 1, 128);
  const title = cleanText(input.title, 3, 160);
  const description = cleanText(input.description, 1, 1500);
  if (!goalId || !planId || !title || !description || !isEnumValue(input.actionType, ACTION_TYPES) ||
      (input.scheduledDate !== undefined && !validDate(input.scheduledDate))) {
    return { ok: false, message: "Action details are invalid or exceed the allowed limits." };
  }

  let linkedResource: LinkedResourceReference | undefined;
  if (input.linkedResource !== undefined) {
    if (!isRecord(input.linkedResource) || !hasOnlyKeys(input.linkedResource, ["sourceSystem", "resourceType", "resourceId"])) {
      return { ok: false, message: "Linked resource reference is invalid." };
    }
    const sourceSystem = cleanText(input.linkedResource.sourceSystem, 1, 60);
    const resourceType = cleanText(input.linkedResource.resourceType, 1, 60);
    const resourceId = cleanText(input.linkedResource.resourceId, 1, 160);
    if (!sourceSystem || !resourceType || !resourceId) return { ok: false, message: "Linked resource reference is incomplete." };
    linkedResource = { sourceSystem, resourceType, resourceId };
  }

  return {
    ok: true,
    value: {
      goalId, planId, title, description, actionType: input.actionType,
      ...(linkedResource ? { linkedResource } : {}),
      ...(typeof input.scheduledDate === "string" ? { scheduledDate: input.scheduledDate } : {}),
    },
  };
}

export function validateEvidenceReferences(input: unknown): ValidationResult<EvidenceReference[]> {
  if (input === undefined) return { ok: true, value: [] };
  if (!Array.isArray(input) || input.length > 20) {
    return { ok: false, message: "Provide no more than 20 evidence references." };
  }
  const result: EvidenceReference[] = [];
  for (const item of input) {
    if (!isRecord(item) || !hasOnlyKeys(item, ["sourceSystem", "resourceType", "resourceId", "label"])) {
      return { ok: false, message: "Evidence must reference an authoritative source record." };
    }
    const sourceSystem = cleanText(item.sourceSystem, 1, 60);
    const resourceType = cleanText(item.resourceType, 1, 60);
    const resourceId = cleanText(item.resourceId, 1, 160);
    const label = optionalText(item.label, 120);
    if (!sourceSystem || !resourceType || !resourceId || label === null) {
      return { ok: false, message: "Evidence reference is invalid." };
    }
    // Client-supplied references are user-reported until a trusted source
    // integration checks the record and upgrades its provenance.
    result.push({ sourceSystem, resourceType, resourceId, ...(label ? { label } : {}), provenance: "user_reported" });
  }
  return { ok: true, value: result };
}

export function isValidAdvancementTransition(from: AdvancementGoalStatus, to: AdvancementGoalStatus): boolean {
  const transitions: Record<AdvancementGoalStatus, readonly AdvancementGoalStatus[]> = {
    draft: ["active", "abandoned"],
    active: ["paused", "achieved", "abandoned"],
    paused: ["active", "abandoned"],
    achieved: [],
    abandoned: [],
  };
  return transitions[from].includes(to);
}

export function isValidActionTransition(from: AdvancementActionStatus, to: AdvancementActionStatus): boolean {
  const transitions: Record<AdvancementActionStatus, readonly AdvancementActionStatus[]> = {
    suggested: ["accepted", "skipped"],
    accepted: ["in_progress", "completed", "skipped", "blocked"],
    in_progress: ["completed", "skipped", "blocked"],
    blocked: ["accepted", "skipped"],
    completed: [],
    skipped: [],
  };
  return transitions[from].includes(to);
}

export function isValidMilestoneTransition(from: AdvancementMilestoneStatus, to: AdvancementMilestoneStatus): boolean {
  const transitions: Record<AdvancementMilestoneStatus, readonly AdvancementMilestoneStatus[]> = {
    not_started: ["in_progress", "achieved"],
    in_progress: ["achieved"],
    achieved: [],
    superseded: [],
  };
  return transitions[from].includes(to);
}
