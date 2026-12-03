import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { DEFAULT_PROFESSIONAL_PROFILE_SHARING, type ProfessionalProfileSharing } from "../domain/professional-profile-sharing.js";
import { getLearningLesson, LEARNING_PATH_VERSION } from "../domain/learning.js";
import {
  ADVANCEMENT_SCHEMA_VERSION,
  calculateProfileCompleteness,
  isValidActionTransition,
  isValidAdvancementTransition,
  isValidMilestoneTransition,
  type AdvancementAction,
  type AdvancementActionInput,
  type AdvancementActionStatus,
  type AdvancementGoal,
  type AdvancementGoalInput,
  type AdvancementGoalPatch,
  type AdvancementGoalStatus,
  type AdvancementMilestone,
  type AdvancementPlan,
  type AdvancementPlanInput,
  type AdvancementProfile,
  type AdvancementProfileInput,
  type EvidenceReference,
} from "../domain/advancement.js";

export class AdvancementStoreError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) {
    super(message);
    this.name = "AdvancementStoreError";
  }
}

const PROFILE_COLLECTION = "advancement_profiles";
const GOAL_COLLECTION = "advancement_goals";
const PLAN_COLLECTION = "advancement_plans";
const ACTION_COLLECTION = "advancement_actions";
const MILESTONE_COLLECTION = "advancement_milestones";

const assertUid = (uid: string) => {
  if (typeof uid !== "string" || uid.length < 1 || uid.length > 128) {
    throw new AdvancementStoreError("A valid authenticated account is required.", "INVALID_ACTOR", 401);
  }
};

const assertDocumentId = (id: string, label: string) => {
  if (typeof id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id)) {
    throw new AdvancementStoreError(`The ${label} identifier is invalid.`, "INVALID_RESOURCE_ID", 400);
  }
};

const byCreatedAtDescending = <T extends { createdAtMs: number }>(a: T, b: T) =>
  b.createdAtMs - a.createdAtMs;

const byScheduledDate = (a: AdvancementAction, b: AdvancementAction) => {
  const dateA = a.scheduledDate ?? "9999-12-31";
  const dateB = b.scheduledDate ?? "9999-12-31";
  return dateA.localeCompare(dateB) || a.createdAtMs - b.createdAtMs;
};

const defaultProfile = (uid: string, now: number): AdvancementProfile => ({
  uid,
  schemaVersion: ADVANCEMENT_SCHEMA_VERSION,
  professionalIdentity: {},
  selfReportedSkills: [],
  verifiedCapabilities: [],
  interests: [],
  ambitions: [],
  resourceConstraints: [],
  communicationPreferences: [],
  currentPrimaryGoalId: null,
  profileCompleteness: 0,
  lastReviewedAtMs: null,
  createdAtMs: now,
  updatedAtMs: now,
});

export interface AdvancementToday {
  profile: AdvancementProfile | null;
  primaryGoal: AdvancementGoal | null;
  approvedPlan: AdvancementPlan | null;
  nextAction: (AdvancementAction & { reason: string }) | null;
  recommendation: { title: string; reason: string } | null;
}

export class AdvancementStore {
  constructor(
    private readonly db: Firestore,
    private readonly now: () => number = Date.now,
  ) {}

  private profileRef(uid: string) {
    return this.db.collection(PROFILE_COLLECTION).doc(uid);
  }

  private goalRef(goalId: string) {
    return this.db.collection(GOAL_COLLECTION).doc(goalId);
  }

  private planRef(planId: string) {
    return this.db.collection(PLAN_COLLECTION).doc(planId);
  }

  private actionRef(actionId: string) {
    return this.db.collection(ACTION_COLLECTION).doc(actionId);
  }

  async getProfile(uid: string): Promise<AdvancementProfile | null> {
    assertUid(uid);
    const snapshot = await this.profileRef(uid).get();
    if (!snapshot.exists) return null;
    const profile = snapshot.data() as AdvancementProfile;
    return { ...profile, sharing: profile.sharing ?? DEFAULT_PROFESSIONAL_PROFILE_SHARING };
  }

  async putProfileSharing(uid: string, sharing: ProfessionalProfileSharing): Promise<ProfessionalProfileSharing> {
    assertUid(uid);
    const ref = this.profileRef(uid);
    const now = this.now();
    await this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      const previous = snapshot.exists ? snapshot.data() as AdvancementProfile : defaultProfile(uid, now);
      tx.set(ref, {
        ...previous,
        sharing,
        updatedAtMs: now,
      });
    });
    return sharing;
  }

  async putProfile(uid: string, input: AdvancementProfileInput): Promise<AdvancementProfile> {
    assertUid(uid);
    const ref = this.profileRef(uid);
    const now = this.now();
    return this.db.runTransaction(async (tx) => {
      const existing = await tx.get(ref);
      const previous = existing.exists ? existing.data() as AdvancementProfile : null;
      const profile: AdvancementProfile = {
        uid,
        schemaVersion: ADVANCEMENT_SCHEMA_VERSION,
        ...input,
        verifiedCapabilities: previous?.verifiedCapabilities ?? [],
        sharing: previous?.sharing ?? DEFAULT_PROFESSIONAL_PROFILE_SHARING,
        currentPrimaryGoalId: previous?.currentPrimaryGoalId ?? null,
        profileCompleteness: calculateProfileCompleteness(input),
        lastReviewedAtMs: now,
        createdAtMs: previous?.createdAtMs ?? now,
        updatedAtMs: now,
      };
      tx.set(ref, profile);
      return profile;
    });
  }

  async listGoals(uid: string): Promise<AdvancementGoal[]> {
    assertUid(uid);
    const snapshot = await this.db.collection(GOAL_COLLECTION)
      .where("uid", "==", uid)
      .limit(100)
      .get();
    return snapshot.docs
      .map((doc) => doc.data() as AdvancementGoal)
      .sort(byCreatedAtDescending);
  }

  async getGoal(uid: string, goalId: string): Promise<AdvancementGoal> {
    assertUid(uid);
    assertDocumentId(goalId, "goal");
    const snapshot = await this.goalRef(goalId).get();
    if (!snapshot.exists || snapshot.data()?.uid !== uid) {
      throw new AdvancementStoreError("Goal not found.", "GOAL_NOT_FOUND", 404);
    }
    return snapshot.data() as AdvancementGoal;
  }

  async createGoal(uid: string, input: AdvancementGoalInput): Promise<AdvancementGoal> {
    assertUid(uid);
    const ref = this.db.collection(GOAL_COLLECTION).doc();
    const now = this.now();
    const goal: AdvancementGoal = {
      id: ref.id,
      uid,
      ...input,
      status: "draft",
      source: "user_created",
      isPrimary: false,
      planVersionCounter: 0,
      approvedPlanId: null,
      createdAtMs: now,
      updatedAtMs: now,
    };
    await ref.create(goal);
    return goal;
  }

  async patchGoal(uid: string, goalId: string, patch: AdvancementGoalPatch): Promise<AdvancementGoal> {
    assertUid(uid);
    assertDocumentId(goalId, "goal");
    const ref = this.goalRef(goalId);
    const now = this.now();
    const changes: Record<string, unknown> = { updatedAtMs: now };
    for (const key of [
      "title", "description", "category", "desiredOutcome", "baseline", "target",
      "measurementMethod", "targetDate", "constraints", "priority",
    ] as const) {
      if (!Object.prototype.hasOwnProperty.call(patch, key)) continue;
      const value = patch[key];
      if (value === undefined || value === null || value === "") changes[key] = FieldValue.delete();
      else changes[key] = value;
    }

    await this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists || snapshot.data()?.uid !== uid) {
        throw new AdvancementStoreError("Goal not found.", "GOAL_NOT_FOUND", 404);
      }
      const goal = snapshot.data() as AdvancementGoal;
      if (goal.status === "achieved" || goal.status === "abandoned") {
        throw new AdvancementStoreError("A closed goal cannot be edited.", "GOAL_CLOSED", 409);
      }
      tx.update(ref, changes);
    });
    return this.getGoal(uid, goalId);
  }

  async activateGoal(uid: string, goalId: string): Promise<AdvancementGoal> {
    assertUid(uid);
    assertDocumentId(goalId, "goal");
    const goalRef = this.goalRef(goalId);
    const profileRef = this.profileRef(uid);
    const now = this.now();

    await this.db.runTransaction(async (tx) => {
      const [goalSnapshot, profileSnapshot] = await Promise.all([tx.get(goalRef), tx.get(profileRef)]);
      if (!goalSnapshot.exists || goalSnapshot.data()?.uid !== uid) {
        throw new AdvancementStoreError("Goal not found.", "GOAL_NOT_FOUND", 404);
      }
      const goal = goalSnapshot.data() as AdvancementGoal;
      const profile = profileSnapshot.exists
        ? profileSnapshot.data() as AdvancementProfile
        : defaultProfile(uid, now);

      if (goal.status === "active" && profile.currentPrimaryGoalId === goalId) return;
      if (!isValidAdvancementTransition(goal.status, "active")) {
        throw new AdvancementStoreError("This goal cannot be activated from its current state.", "GOAL_TRANSITION_INVALID", 409);
      }

      const activeGoalId = profile.currentPrimaryGoalId;
      if (activeGoalId && activeGoalId !== goalId) {
        const activeGoalSnapshot = await tx.get(this.goalRef(activeGoalId));
        if (activeGoalSnapshot.exists &&
            activeGoalSnapshot.data()?.uid === uid &&
            activeGoalSnapshot.data()?.status === "active") {
          throw new AdvancementStoreError(
            "Pause, complete or abandon the current primary goal before activating another.",
            "ACTIVE_PRIMARY_GOAL_EXISTS",
            409,
          );
        }
      }

      tx.update(goalRef, { status: "active", isPrimary: true, updatedAtMs: now });
      tx.set(profileRef, {
        ...profile,
        currentPrimaryGoalId: goalId,
        updatedAtMs: now,
      });
    });

    return this.getGoal(uid, goalId);
  }

  async transitionGoal(
    uid: string,
    goalId: string,
    target: Extract<AdvancementGoalStatus, "paused" | "achieved" | "abandoned">,
  ): Promise<AdvancementGoal> {
    assertUid(uid);
    assertDocumentId(goalId, "goal");
    const goalRef = this.goalRef(goalId);
    const profileRef = this.profileRef(uid);
    const now = this.now();

    await this.db.runTransaction(async (tx) => {
      const [goalSnapshot, profileSnapshot] = await Promise.all([tx.get(goalRef), tx.get(profileRef)]);
      if (!goalSnapshot.exists || goalSnapshot.data()?.uid !== uid) {
        throw new AdvancementStoreError("Goal not found.", "GOAL_NOT_FOUND", 404);
      }
      const goal = goalSnapshot.data() as AdvancementGoal;
      if (!isValidAdvancementTransition(goal.status, target)) {
        throw new AdvancementStoreError("This goal cannot move to the requested state.", "GOAL_TRANSITION_INVALID", 409);
      }
      const profile = profileSnapshot.exists ? profileSnapshot.data() as AdvancementProfile : null;
      const releasesPrimary = profile?.currentPrimaryGoalId === goalId;
      tx.update(goalRef, {
        status: target,
        isPrimary: false,
        updatedAtMs: now,
      });
      if (releasesPrimary && profile) {
        tx.update(profileRef, { currentPrimaryGoalId: null, updatedAtMs: now });
      }
    });

    return this.getGoal(uid, goalId);
  }

  async listPlansForGoal(uid: string, goalId: string): Promise<AdvancementPlan[]> {
    assertUid(uid);
    const goal = await this.getGoal(uid, goalId);
    const snapshot = await this.db.collection(PLAN_COLLECTION).where("uid", "==", uid).limit(200).get();
    return snapshot.docs
      .map((doc) => doc.data() as AdvancementPlan)
      .filter((plan) => plan.goalId === goal.id)
      .sort((a, b) => b.version - a.version);
  }

  async getPlan(uid: string, planId: string): Promise<AdvancementPlan> {
    assertUid(uid);
    assertDocumentId(planId, "plan");
    const snapshot = await this.planRef(planId).get();
    if (!snapshot.exists || snapshot.data()?.uid !== uid) {
      throw new AdvancementStoreError("Plan not found.", "PLAN_NOT_FOUND", 404);
    }
    return snapshot.data() as AdvancementPlan;
  }

  async createPlan(uid: string, goalId: string, input: AdvancementPlanInput): Promise<AdvancementPlan> {
    assertUid(uid);
    assertDocumentId(goalId, "goal");
    const goalRef = this.goalRef(goalId);
    const planRef = this.db.collection(PLAN_COLLECTION).doc();
    const now = this.now();

    const plan = await this.db.runTransaction(async (tx) => {
      const goalSnapshot = await tx.get(goalRef);
      if (!goalSnapshot.exists || goalSnapshot.data()?.uid !== uid) {
        throw new AdvancementStoreError("Goal not found.", "GOAL_NOT_FOUND", 404);
      }
      const goal = goalSnapshot.data() as AdvancementGoal;
      if (goal.status !== "active") {
        throw new AdvancementStoreError("A plan can be created only for an active goal.", "GOAL_NOT_ACTIVE", 409);
      }
      const version = Number.isSafeInteger(goal.planVersionCounter) ? goal.planVersionCounter + 1 : 1;
      const record: AdvancementPlan = {
        id: planRef.id,
        uid,
        goalId,
        ...input,
        version,
        approvalStatus: "draft",
        approvedAtMs: null,
        supersedesPlanId: null,
        createdAtMs: now,
        updatedAtMs: now,
      };
      tx.create(planRef, record);
      tx.update(goalRef, { planVersionCounter: version, updatedAtMs: now });
      return record;
    });
    return plan;
  }

  async approvePlan(uid: string, planId: string): Promise<AdvancementPlan> {
    assertUid(uid);
    assertDocumentId(planId, "plan");
    const planRef = this.planRef(planId);
    const now = this.now();

    await this.db.runTransaction(async (tx) => {
      const planSnapshot = await tx.get(planRef);
      if (!planSnapshot.exists || planSnapshot.data()?.uid !== uid) {
        throw new AdvancementStoreError("Plan not found.", "PLAN_NOT_FOUND", 404);
      }
      const plan = planSnapshot.data() as AdvancementPlan;
      const goalRef = this.goalRef(plan.goalId);
      const goalSnapshot = await tx.get(goalRef);
      if (!goalSnapshot.exists || goalSnapshot.data()?.uid !== uid) {
        throw new AdvancementStoreError("Goal not found.", "GOAL_NOT_FOUND", 404);
      }
      const goal = goalSnapshot.data() as AdvancementGoal;
      if (goal.status !== "active") {
        throw new AdvancementStoreError("Only a plan for the active goal can be approved.", "GOAL_NOT_ACTIVE", 409);
      }
      if (plan.approvalStatus === "approved" && goal.approvedPlanId === planId) return;
      if (plan.approvalStatus !== "draft") {
        throw new AdvancementStoreError("Only a draft plan can be approved.", "PLAN_NOT_DRAFT", 409);
      }
      if (plan.version !== goal.planVersionCounter) {
        throw new AdvancementStoreError(
          "Only the newest plan version can be approved. Review the latest draft and try again.",
          "PLAN_VERSION_STALE",
          409,
        );
      }

      const previousPlanId = goal.approvedPlanId;
      const previousPlanRef = previousPlanId ? this.planRef(previousPlanId) : null;
      const previousPlanSnapshot = previousPlanRef ? await tx.get(previousPlanRef) : null;
      const priorMilestones = previousPlanSnapshot?.exists && previousPlanSnapshot.data()?.uid === uid
        ? await tx.get(this.db.collection(MILESTONE_COLLECTION).where("planId", "==", previousPlanId))
        : null;

      // Firestore transactions require all reads to finish before the first write.
      if (previousPlanSnapshot?.exists && previousPlanSnapshot.data()?.uid === uid) {
        tx.update(previousPlanRef!, {
          approvalStatus: "superseded",
          updatedAtMs: now,
        });
      }
      for (const milestone of priorMilestones?.docs ?? []) {
        if (milestone.data().uid === uid) {
          tx.update(milestone.ref, { status: "superseded", updatedAtMs: now });
        }
      }

      tx.update(planRef, {
        approvalStatus: "approved",
        approvedAtMs: now,
        supersedesPlanId: previousPlanId ?? null,
        updatedAtMs: now,
      });
      tx.update(goalRef, { approvedPlanId: planId, updatedAtMs: now });

      for (const definition of plan.milestones) {
        const milestoneRef = this.db.collection(MILESTONE_COLLECTION).doc();
        const milestone: AdvancementMilestone = {
          id: milestoneRef.id,
          uid,
          goalId: goal.id,
          planId,
          planVersion: plan.version,
          ...definition,
          status: "not_started",
          evidenceRefs: [],
          achievedAtMs: null,
          createdAtMs: now,
          updatedAtMs: now,
        };
        tx.create(milestoneRef, milestone);
      }
    });
    return this.getPlan(uid, planId);
  }

  async listMilestones(uid: string, goalId: string): Promise<AdvancementMilestone[]> {
    assertUid(uid);
    await this.getGoal(uid, goalId);
    const snapshot = await this.db.collection(MILESTONE_COLLECTION).where("uid", "==", uid).limit(300).get();
    return snapshot.docs
      .map((doc) => doc.data() as AdvancementMilestone)
      .filter((milestone) => milestone.goalId === goalId)
      .sort(byCreatedAtDescending);
  }

  async transitionMilestone(
    uid: string,
    milestoneId: string,
    target: Extract<AdvancementMilestone["status"], "in_progress" | "achieved">,
    evidenceRefs: EvidenceReference[] = [],
  ): Promise<AdvancementMilestone> {
    assertUid(uid);
    assertDocumentId(milestoneId, "milestone");
    const ref = this.db.collection(MILESTONE_COLLECTION).doc(milestoneId);
    const now = this.now();

    await this.db.runTransaction(async (tx) => {
      const milestoneSnapshot = await tx.get(ref);
      if (!milestoneSnapshot.exists || milestoneSnapshot.data()?.uid !== uid) {
        throw new AdvancementStoreError("Milestone not found.", "MILESTONE_NOT_FOUND", 404);
      }
      const milestone = milestoneSnapshot.data() as AdvancementMilestone;
      const [goalSnapshot, planSnapshot] = await Promise.all([
        tx.get(this.goalRef(milestone.goalId)),
        tx.get(this.planRef(milestone.planId)),
      ]);
      if (!goalSnapshot.exists || goalSnapshot.data()?.uid !== uid) {
        throw new AdvancementStoreError("Goal not found.", "GOAL_NOT_FOUND", 404);
      }
      if (!planSnapshot.exists || planSnapshot.data()?.uid !== uid) {
        throw new AdvancementStoreError("Plan not found.", "PLAN_NOT_FOUND", 404);
      }

      const goal = goalSnapshot.data() as AdvancementGoal;
      const plan = planSnapshot.data() as AdvancementPlan;
      if (milestone.status === "superseded" || goal.status !== "active" ||
          goal.approvedPlanId !== milestone.planId || plan.approvalStatus !== "approved") {
        throw new AdvancementStoreError(
          "This milestone belongs to a plan that is no longer current.",
          "MILESTONE_PLAN_SUPERSEDED",
          409,
        );
      }
      if (!isValidMilestoneTransition(milestone.status, target)) {
        throw new AdvancementStoreError("This milestone cannot move to the requested state.", "MILESTONE_TRANSITION_INVALID", 409);
      }

      const changes: Record<string, unknown> = { status: target, updatedAtMs: now };
      if (target === "achieved") {
        changes.achievedAtMs = now;
        changes.evidenceRefs = evidenceRefs;
      }
      tx.update(ref, changes);
    });

    const snapshot = await ref.get();
    return snapshot.data() as AdvancementMilestone;
  }

  async createAction(uid: string, input: AdvancementActionInput): Promise<AdvancementAction> {
    assertUid(uid);
    assertDocumentId(input.goalId, "goal");
    assertDocumentId(input.planId, "plan");
    const actionRef = this.db.collection(ACTION_COLLECTION).doc();
    const now = this.now();

    const action = await this.db.runTransaction(async (tx) => {
      const [goalSnapshot, planSnapshot] = await Promise.all([
        tx.get(this.goalRef(input.goalId)),
        tx.get(this.planRef(input.planId)),
      ]);
      if (!goalSnapshot.exists || goalSnapshot.data()?.uid !== uid) {
        throw new AdvancementStoreError("Goal not found.", "GOAL_NOT_FOUND", 404);
      }
      if (!planSnapshot.exists || planSnapshot.data()?.uid !== uid) {
        throw new AdvancementStoreError("Plan not found.", "PLAN_NOT_FOUND", 404);
      }
      const goal = goalSnapshot.data() as AdvancementGoal;
      const plan = planSnapshot.data() as AdvancementPlan;
      if (goal.status !== "active" || goal.approvedPlanId !== plan.id ||
          plan.goalId !== goal.id || plan.approvalStatus !== "approved") {
        throw new AdvancementStoreError("Actions must be linked to the current approved plan of an active goal.", "PLAN_NOT_CURRENT", 409);
      }

      const record: AdvancementAction = {
        id: actionRef.id,
        uid,
        ...input,
        planVersion: plan.version,
        status: "suggested",
        completionEvidenceRefs: [],
        acceptedAtMs: null,
        startedAtMs: null,
        completedAtMs: null,
        createdAtMs: now,
        updatedAtMs: now,
      };
      tx.create(actionRef, record);
      return record;
    });
    return action;
  }

  async listActions(uid: string): Promise<AdvancementAction[]> {
    assertUid(uid);
    const snapshot = await this.db.collection(ACTION_COLLECTION).where("uid", "==", uid).limit(250).get();
    return snapshot.docs
      .map((doc) => doc.data() as AdvancementAction)
      .sort(byCreatedAtDescending);
  }

  async transitionAction(
    uid: string,
    actionId: string,
    target: Extract<AdvancementActionStatus, "accepted" | "in_progress" | "completed" | "skipped">,
    evidenceRefs: EvidenceReference[] = [],
  ): Promise<AdvancementAction> {
    assertUid(uid);
    assertDocumentId(actionId, "action");
    const actionRef = this.actionRef(actionId);
    const now = this.now();

    await this.db.runTransaction(async (tx) => {
      const actionSnapshot = await tx.get(actionRef);
      if (!actionSnapshot.exists || actionSnapshot.data()?.uid !== uid) {
        throw new AdvancementStoreError("Action not found.", "ACTION_NOT_FOUND", 404);
      }
      const action = actionSnapshot.data() as AdvancementAction;
      if (!isValidActionTransition(action.status, target)) {
        throw new AdvancementStoreError("This action cannot move to the requested state.", "ACTION_TRANSITION_INVALID", 409);
      }
      const goalSnapshot = await tx.get(this.goalRef(action.goalId));
      if (!goalSnapshot.exists || goalSnapshot.data()?.uid !== uid) {
        throw new AdvancementStoreError("Goal not found.", "GOAL_NOT_FOUND", 404);
      }
      const goal = goalSnapshot.data() as AdvancementGoal;
      if (goal.status !== "active" || goal.approvedPlanId !== action.planId) {
        throw new AdvancementStoreError("This action belongs to a goal or plan that is no longer active.", "ACTION_PLAN_SUPERSEDED", 409);
      }

      const changes: Record<string, unknown> = { status: target, updatedAtMs: now };
      if (target === "accepted") changes.acceptedAtMs = now;
      if (target === "in_progress") changes.startedAtMs = now;
      if (target === "completed") {
        changes.completedAtMs = now;
        changes.completionEvidenceRefs = evidenceRefs;
      }
      tx.update(actionRef, changes);
    });

    const snapshot = await actionRef.get();
    return snapshot.data() as AdvancementAction;
  }

  async linkCompletedLearningLesson(uid: string, actionId: string, lessonId: string): Promise<AdvancementAction> {
    assertUid(uid);
    assertDocumentId(actionId, "action");
    const lesson = getLearningLesson(lessonId);
    if (!lesson) throw new AdvancementStoreError("The requested lesson does not exist.", "LESSON_NOT_FOUND", 404);
    const actionRef = this.actionRef(actionId);
    const progressRef = this.db.collection("upshift_learning_progress").doc(`${uid}_${lessonId}`);
    const now = this.now();

    await this.db.runTransaction(async (tx) => {
      const [actionSnapshot, progressSnapshot] = await Promise.all([tx.get(actionRef), tx.get(progressRef)]);
      if (!actionSnapshot.exists || actionSnapshot.data()?.uid !== uid) {
        throw new AdvancementStoreError("Action not found.", "ACTION_NOT_FOUND", 404);
      }
      const action = actionSnapshot.data() as AdvancementAction;
      const evidence: EvidenceReference = {
        sourceSystem: "upshift",
        resourceType: "completed_lesson",
        resourceId: lessonId,
        label: lesson.title,
        provenance: "system_recorded",
      };
      const alreadyLinked = action.completionEvidenceRefs.some((item) =>
        item.sourceSystem === evidence.sourceSystem && item.resourceType === evidence.resourceType &&
        item.resourceId === evidence.resourceId && item.provenance === "system_recorded",
      );
      if (action.status === "completed" && alreadyLinked) return;
      if (action.actionType !== "learn" || action.status !== "in_progress") {
        throw new AdvancementStoreError("Only an in-progress learning action can be completed with a lesson record.", "LEARNING_ACTION_REQUIRED", 409);
      }
      const goalSnapshot = await tx.get(this.goalRef(action.goalId));
      if (!goalSnapshot.exists || goalSnapshot.data()?.uid !== uid) {
        throw new AdvancementStoreError("Goal not found.", "GOAL_NOT_FOUND", 404);
      }
      const goal = goalSnapshot.data() as AdvancementGoal;
      if (goal.status !== "active" || goal.approvedPlanId !== action.planId) {
        throw new AdvancementStoreError("This action belongs to a goal or plan that is no longer active.", "ACTION_PLAN_SUPERSEDED", 409);
      }
      const progress = progressSnapshot.data() as Record<string, unknown> | undefined;
      if (!progressSnapshot.exists || progress?.uid !== uid || progress?.id !== progressRef.id ||
          progress?.lessonId !== lessonId || progress?.pathVersion !== LEARNING_PATH_VERSION ||
          progress?.status !== "completed" || !Number.isSafeInteger(progress.completedAtMs)) {
        throw new AdvancementStoreError("Complete this lesson in your own learning workspace before linking it.", "LEARNING_COMPLETION_REQUIRED", 409);
      }
      tx.update(actionRef, {
        status: "completed",
        completedAtMs: now,
        completionEvidenceRefs: [...action.completionEvidenceRefs, evidence],
        updatedAtMs: now,
      });
    });

    const snapshot = await actionRef.get();
    return snapshot.data() as AdvancementAction;
  }

  async linkFinalizedCompetitionResult(uid: string, actionId: string, quizId: string): Promise<AdvancementAction> {
    assertUid(uid);
    assertDocumentId(actionId, "action");
    assertDocumentId(quizId, "competition");
    const actionRef = this.actionRef(actionId);
    const quizRef = this.db.collection("quizzes").doc(quizId);
    const leaderboardRef = this.db.collection("leaderboards").doc(quizId);
    const now = this.now();

    await this.db.runTransaction(async (tx) => {
      const [actionSnapshot, quizSnapshot, leaderboardSnapshot] = await Promise.all([
        tx.get(actionRef), tx.get(quizRef), tx.get(leaderboardRef),
      ]);
      if (!actionSnapshot.exists || actionSnapshot.data()?.uid !== uid) {
        throw new AdvancementStoreError("Action not found.", "ACTION_NOT_FOUND", 404);
      }
      const action = actionSnapshot.data() as AdvancementAction;
      const evidence: EvidenceReference = {
        sourceSystem: "quizare",
        resourceType: "finalized_competition_result",
        resourceId: quizId,
        label: "Moderator-finalized competition result",
        provenance: "system_recorded",
      };
      const alreadyLinked = action.completionEvidenceRefs.some((item) =>
        item.sourceSystem === evidence.sourceSystem && item.resourceType === evidence.resourceType &&
        item.resourceId === evidence.resourceId && item.provenance === "system_recorded",
      );
      if (action.status === "completed" && alreadyLinked) return;
      if (action.actionType !== "challenge" || action.status !== "in_progress") {
        throw new AdvancementStoreError("Only an in-progress challenge action can be completed with a competition result.", "CHALLENGE_ACTION_REQUIRED", 409);
      }
      const goalSnapshot = await tx.get(this.goalRef(action.goalId));
      if (!goalSnapshot.exists || goalSnapshot.data()?.uid !== uid) {
        throw new AdvancementStoreError("Goal not found.", "GOAL_NOT_FOUND", 404);
      }
      const goal = goalSnapshot.data() as AdvancementGoal;
      if (goal.status !== "active" || goal.approvedPlanId !== action.planId) {
        throw new AdvancementStoreError("This action belongs to a goal or plan that is no longer active.", "ACTION_PLAN_SUPERSEDED", 409);
      }
      const quiz = quizSnapshot.data();
      const board = leaderboardSnapshot.data();
      if (!quizSnapshot.exists || !leaderboardSnapshot.exists || quiz?.status !== "RESULTS_FINALIZED" ||
          quiz?.challengeType === "REWARD" || board?.status !== "FINALIZED" || board?.quizId !== quizId) {
        throw new AdvancementStoreError("Only a standard competition with moderator-finalized results can be linked.", "FINALIZED_RESULT_REQUIRED", 409);
      }
      const entries = Array.isArray(board.entries) ? board.entries as Array<Record<string, unknown>> : [];
      const ownEntry = entries.find((entry) => entry.userId === uid);
      if (!ownEntry || ownEntry.completionStatus !== "VERIFIED") {
        throw new AdvancementStoreError("No verified finalized result for this account was found.", "OWN_RESULT_REQUIRED", 404);
      }
      tx.update(actionRef, {
        status: "completed",
        completedAtMs: now,
        completionEvidenceRefs: [...action.completionEvidenceRefs, evidence],
        updatedAtMs: now,
      });
    });

    const snapshot = await actionRef.get();
    return snapshot.data() as AdvancementAction;
  }

  async getToday(uid: string): Promise<AdvancementToday> {
    assertUid(uid);
    const [profile, allActions] = await Promise.all([
      this.getProfile(uid),
      this.listActions(uid),
    ]);

    if (!profile || !profile.currentPrimaryGoalId) {
      return {
        profile,
        primaryGoal: null,
        approvedPlan: null,
        nextAction: null,
        recommendation: {
          title: "Start with your experience",
          reason: profile
            ? "You have saved some professional context, but you have not activated a primary goal."
            : "Add the professional context you want UPSHIFT to use. Only details you choose to provide are stored.",
        },
      };
    }

    let goal: AdvancementGoal;
    try {
      goal = await this.getGoal(uid, profile.currentPrimaryGoalId);
    } catch (error) {
      if (error instanceof AdvancementStoreError && error.code === "GOAL_NOT_FOUND") {
        return { profile: { ...profile, currentPrimaryGoalId: null }, primaryGoal: null, approvedPlan: null, nextAction: null, recommendation: {
          title: "Choose your next goal",
          reason: "The saved primary-goal reference no longer resolves to an owned goal.",
        } };
      }
      throw error;
    }
    if (goal.status !== "active") {
      return { profile: { ...profile, currentPrimaryGoalId: null }, primaryGoal: goal, approvedPlan: null, nextAction: null, recommendation: {
        title: "Review your goal",
        reason: "The saved goal is no longer active. Activate a draft or paused goal to continue.",
      } };
    }
    if (!goal.approvedPlanId) {
      return { profile, primaryGoal: goal, approvedPlan: null, nextAction: null, recommendation: {
        title: "Create and approve a plan",
        reason: "This goal has no user-approved plan yet. A plan must be reviewed and approved before its actions become active work.",
      } };
    }

    const plan = await this.getPlan(uid, goal.approvedPlanId);
    const actions = allActions.filter((action) =>
      action.goalId === goal.id && action.planId === plan.id &&
      ["in_progress", "accepted", "suggested"].includes(action.status),
    );
    const rank: Partial<Record<AdvancementActionStatus, number>> = { in_progress: 0, accepted: 1, suggested: 2 };
    actions.sort((a, b) => (rank[a.status] ?? 99) - (rank[b.status] ?? 99) || byScheduledDate(a, b));
    const selected = actions[0];

    if (!selected) {
      return { profile, primaryGoal: goal, approvedPlan: plan, nextAction: null, recommendation: {
        title: "Choose the first action",
        reason: "Your approved plan has no open actions. Add one concrete step from that plan before progress is shown.",
      } };
    }

    const reason = selected.status === "in_progress"
      ? "You already started this step. Continue it before opening another action."
      : selected.status === "accepted"
        ? "You accepted this step in your current plan. It is the earliest scheduled open action."
        : "This is a step in your approved plan. Review and accept it before it becomes active work.";

    return {
      profile,
      primaryGoal: goal,
      approvedPlan: plan,
      nextAction: { ...selected, reason },
      recommendation: null,
    };
  }
}
