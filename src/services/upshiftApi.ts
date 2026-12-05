import { auth, quizareApiBaseUrl } from "./firebase";

const API_BASE = quizareApiBaseUrl;

export class UpshiftApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
    this.name = "UpshiftApiError";
  }
}

async function request<T>(path: string, init: RequestInit = {}, retryTransient = false): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in to access your private UPSHIFT workspace.");
  const token = await user.getIdToken();
  const method = (init.method ?? "GET").toUpperCase();
  // Retry only safe reads or explicitly opted-in idempotent lesson transitions.
  const canRetry = method === "GET" || retryTransient;
  let response: Response | undefined;
  for (let attempt = 0; attempt < (canRetry ? 2 : 1); attempt += 1) {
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
      if (attempt + 1 < (canRetry ? 2 : 1)) continue;
      throw new Error("UPSHIFT could not reach the trusted API. Check your connection and try again.");
    }
    if (![502, 503, 504].includes(response.status) || attempt + 1 >= (canRetry ? 2 : 1)) break;
  }
  if (!response) throw new Error("UPSHIFT could not reach the trusted API. Check your connection and try again.");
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

export type CoachMode = "ask" | "plan" | "learn" | "review";
export interface CoachContextConsent { advancement: boolean; learning: boolean; build: boolean; }
export interface CoachReply {
  reply: string; mode: CoachMode; model: string;
  usage: { inputTokens: number | null; outputTokens: number | null };
  contextIncluded: CoachContextConsent; persisted: false; actionsExecuted: false;
}
export async function sendCoachMessage(mode: CoachMode, message: string, context: CoachContextConsent): Promise<CoachReply> {
  return request<CoachReply>("/v1/coach/respond", { method: "POST", body: JSON.stringify({ mode, message, context }) });
}

export interface CoachConversationMessage {
  id: string;
  role: "user" | "coach";
  content: string;
  mode: CoachMode;
  createdAtMs: number;
  contextIncluded?: CoachContextConsent;
}
export interface CoachConversation {
  id: string;
  title: string;
  messages: CoachConversationMessage[];
  createdAtMs: number;
  updatedAtMs: number;
  lastMode: CoachMode;
}
export type CoachConversationSummary = Omit<CoachConversation, "messages">;
export async function fetchCoachConversations(): Promise<CoachConversationSummary[]> {
  return (await request<{ conversations: CoachConversationSummary[] }>("/v1/coach/conversations")).conversations;
}
export async function fetchCoachConversation(id: string): Promise<CoachConversation> {
  return (await request<{ conversation: CoachConversation }>(`/v1/coach/conversations/${encodeURIComponent(id)}`)).conversation;
}
export async function createCoachConversation(title = "New conversation"): Promise<CoachConversation> {
  return (await request<{ conversation: CoachConversation }>("/v1/coach/conversations", {
    method: "POST", body: JSON.stringify({ title }),
  })).conversation;
}
export async function sendCoachConversationMessage(
  id: string, mode: CoachMode, message: string, context: CoachContextConsent,
): Promise<{ conversation: CoachConversation; reply: string; mode: CoachMode; model: string; usage: CoachReply["usage"]; contextIncluded: CoachContextConsent; persisted: true; actionsExecuted: false }> {
  return request<{ conversation: CoachConversation; reply: string; mode: CoachMode; model: string; usage: CoachReply["usage"]; contextIncluded: CoachContextConsent; persisted: true; actionsExecuted: false }>(`/v1/coach/conversations/${encodeURIComponent(id)}/messages`, {
    method: "POST", body: JSON.stringify({ mode, message, context }),
  });
}
export async function deleteCoachConversation(id: string): Promise<void> {
  await request(`/v1/coach/conversations/${encodeURIComponent(id)}`, { method: "DELETE" });
}


export type AIWorkerType = "research" | "creation" | "review";
export type AIWorkItemStatus = "proposed" | "validated" | "running" | "needs_user_approval" | "completed" | "failed" | "cancelled";
export interface AIWorkItem {
  id: string; type: AIWorkerType; objective: string; sourceMaterial: string;
  context: CoachContextConsent; status: AIWorkItemStatus; output: string | null;
  model: string | null; usage: { inputTokens: number | null; outputTokens: number | null } | null;
  approval: { decision: "accepted_draft" | "dismissed"; actorUid: string; decidedAtMs: number } | null;
  attemptCount: number; createdAtMs: number; updatedAtMs: number; completedAtMs: number | null;
}
export async function fetchAIWorkItems(): Promise<AIWorkItem[]> {
  return (await request<{ workItems: AIWorkItem[] }>("/v1/ai-workforce/work-items")).workItems;
}
export async function createAIWorkItem(input: {
  type: AIWorkerType; objective: string; sourceMaterial: string; context: CoachContextConsent;
}, idempotencyKey: string): Promise<AIWorkItem> {
  return (await request<{ workItem: AIWorkItem }>("/v1/ai-workforce/work-items", {
    method: "POST", headers: { "Idempotency-Key": idempotencyKey }, body: JSON.stringify(input),
  })).workItem;
}
export async function decideAIWorkItem(id: string, decision: "approve" | "dismiss"): Promise<AIWorkItem> {
  return (await request<{ workItem: AIWorkItem }>(`/v1/ai-workforce/work-items/${encodeURIComponent(id)}/${decision}`, { method: "POST", body: "{}" })).workItem;
}


export type CommunityVisibility = "members" | "private";
export type CommunityTargetType = "post" | "comment";
export type CommunityReportReason = "spam" | "harassment" | "misinformation" | "privacy" | "other";
export interface CommunityPost {
  id: string; ownerUid?: string; authorHandle: string; authorDisplayName: string;
  title: string; body: string; visibility: CommunityVisibility; tags: string[];
  status: "draft" | "pending_review" | "published" | "hidden" | "withdrawn";
  createdAtMs: number; updatedAtMs: number;
}
export interface CommunityComment {
  id: string; postId: string; ownerUid?: string; authorHandle: string; authorDisplayName: string;
  body: string; status: "pending_review" | "published" | "hidden" | "withdrawn"; isOwn?: boolean;
  createdAtMs: number; updatedAtMs: number;
}
export interface CommunityReport {
  id: string; reporterUid: string; targetType: CommunityTargetType; targetId: string; postId: string;
  reason: CommunityReportReason; details: string; status: "open" | "resolved";
  createdAtMs: number; updatedAtMs: number;
}
export interface CommunityModerationQueue {
  posts: Array<CommunityPost & { ownerUid: string }>;
  comments: Array<CommunityComment & { ownerUid: string }>;
  reports: CommunityReport[];
}
export async function fetchCommunityFeed(): Promise<CommunityPost[]> {
  return (await request<{ posts: CommunityPost[] }>("/v1/community/feed")).posts;
}
export async function fetchMyCommunityPosts(): Promise<CommunityPost[]> {
  return (await request<{ posts: CommunityPost[] }>("/v1/community/mine")).posts;
}
export async function createCommunityPost(input: { title: string; body: string; visibility: CommunityVisibility; tags: string[] }): Promise<CommunityPost> {
  return (await request<{ post: CommunityPost }>("/v1/community/posts", { method: "POST", body: JSON.stringify(input) })).post;
}
export async function fetchCommunityComments(postId: string): Promise<CommunityComment[]> {
  return (await request<{ comments: CommunityComment[] }>(`/v1/community/posts/${encodeURIComponent(postId)}/comments`)).comments;
}
export async function createCommunityComment(postId: string, body: string): Promise<CommunityComment> {
  return (await request<{ comment: CommunityComment }>(`/v1/community/posts/${encodeURIComponent(postId)}/comments`, { method: "POST", body: JSON.stringify({ body }) })).comment;
}
export async function reportCommunityItem(input: { targetType: CommunityTargetType; targetId: string; reason: CommunityReportReason; details: string }): Promise<CommunityReport> {
  return (await request<{ report: CommunityReport }>("/v1/community/reports", { method: "POST", body: JSON.stringify(input) })).report;
}
export async function withdrawCommunityComment(commentId: string): Promise<CommunityComment> {
  return (await request<{ comment: CommunityComment }>(`/v1/community/comments/${encodeURIComponent(commentId)}/withdraw`, { method: "POST", body: "{}" })).comment;
}
export async function withdrawCommunityPost(postId: string): Promise<CommunityPost> {
  return (await request<{ post: CommunityPost }>(`/v1/community/posts/${encodeURIComponent(postId)}/withdraw`, { method: "POST", body: "{}" })).post;
}
export async function fetchCommunityModerationQueue(): Promise<CommunityModerationQueue> {
  return request<CommunityModerationQueue>("/v1/community/moderation/queue");
}
export async function moderateCommunityItem(targetType: CommunityTargetType, targetId: string, action: "approve" | "hide" | "restore", reason: string): Promise<void> {
  await request(`/v1/community/moderation/${targetType}/${encodeURIComponent(targetId)}`, { method: "POST", body: JSON.stringify({ action, reason }) });
}
export async function resolveCommunityReport(reportId: string, decision: "dismiss" | "action_taken", note: string): Promise<void> {
  await request(`/v1/community/moderation/reports/${encodeURIComponent(reportId)}/resolve`, { method: "POST", body: JSON.stringify({ decision, note }) });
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
  sharing?: ProfessionalProfileSharing;
}

export interface ProfessionalProfileSharing {
  visibility: "private" | "public";
  fields: {
    professionalIdentity: boolean;
    selfReportedSkills: boolean;
    interests: boolean;
    ambitions: boolean;
    completedWork: boolean;
    verifiedCapabilities: boolean;
    independentReviews: boolean;
  };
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

export interface ProfessionalPortfolioEvidence {
  id: string; sourceSystem: string; resourceType: string; label: string;
  provenance: string; verification: string; completedAtMs?: number | null;
  opportunityId?: string; opportunityTitle?: string; score?: number | null; rank?: number | null;
}
export interface ProfessionalPortfolio {
  schemaVersion: number; visibility: "private" | "public"; profile: AdvancementProfile | null;
  goals: Array<{ id: string; title: string; category: string; desiredOutcome: string; status: string; isPrimary: boolean; updatedAtMs: number }>;
  summary: { completedActions: number; completedLessons: number; verifiedCompetitionResults: number; opportunities: number; projectEvidence: number; independentReviews: number; totalEvidence: number };
  learning: { completedLessons: ProfessionalPortfolioEvidence[]; inProgressLessons: Array<{ id: string; title: string; currentSlideIndex: number }> };
  opportunities: Array<{ id: string; title: string; audience: string; desiredOutcome: string; status: string; updatedAtMs: number }>;
  completedActions: Array<{ id: string; title: string; actionType: string; completedAtMs: number | null; evidence: AdvancementAction["completionEvidenceRefs"] }>;
  competitionResults: ProfessionalPortfolioEvidence[];
  peerReviews: Array<{ id: string; opportunityId: string | null; decision: "accepted" | "changes_requested"; summary: string; unsupportedClaims: string[]; submittedAtMs: number; provenance: "independent_reviewer" }>;
  evidence: ProfessionalPortfolioEvidence[];
  sharing: { enabled: boolean; visibility: "private" | "public"; fields: ProfessionalProfileSharing["fields"]; reason: string };
}
export async function fetchProfessionalProfileSharing(): Promise<ProfessionalProfileSharing> {
  return (await request<{ sharing: ProfessionalProfileSharing }>("/v1/advancement/profile/sharing")).sharing;
}
export async function saveProfessionalProfileSharing(input: ProfessionalProfileSharing): Promise<ProfessionalProfileSharing> {
  return (await request<{ sharing: ProfessionalProfileSharing }>("/v1/advancement/profile/sharing", {
    method: "PUT", body: JSON.stringify(input),
  })).sharing;
}
export async function fetchAccountPublicIdentity(): Promise<{ displayName: string; handle: string }> {
  return request<{ displayName: string; handle: string }>("/v1/me/profile");
}

export async function fetchProfessionalPortfolio(): Promise<ProfessionalPortfolio> {
  return request<ProfessionalPortfolio>("/v1/advancement/portfolio");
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

export async function linkCompletedLearningLesson(actionId: string, lessonId: string): Promise<AdvancementAction> {
  return (await request<{ action: AdvancementAction }>(
    `/v1/advancement/actions/${encodeURIComponent(actionId)}/complete-learning/${encodeURIComponent(lessonId)}`,
    { method: "POST", body: "{}" },
  )).action;
}

export interface VerifiedCompetitionResult {
  attemptId: string;
  quizId: string;
  quizTitle?: string;
  score: number;
  rank?: number;
  completedAtMs: number;
}

export async function fetchMyVerifiedCompetitionResults(): Promise<VerifiedCompetitionResult[]> {
  return (await request<{ results: VerifiedCompetitionResult[] }>("/v1/results/mine/verified")).results;
}

export async function linkFinalizedCompetitionResult(actionId: string, quizId: string): Promise<AdvancementAction> {
  return (await request<{ action: AdvancementAction }>(
    `/v1/advancement/actions/${encodeURIComponent(actionId)}/complete-competition/${encodeURIComponent(quizId)}`,
    { method: "POST", body: "{}" },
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


export type OpportunityStatus = "draft" | "researching" | "qualified" | "parked" | "closed";
export type ResearchSourceType = "public_url" | "customer_interview" | "first_party_data" | "observation" | "document" | "other";
export type ArtifactKind = "sample" | "proposal" | "process" | "worksheet" | "report" | "other";
export type ArtifactReviewStatus = "not_reviewed" | "changes_requested" | "accepted";
export type MarketTestStatus = "planned" | "in_progress" | "completed" | "cancelled";
export type MarketFeedbackType = "positive" | "negative" | "mixed" | "no_response" | "meeting" | "proposal_requested" | "paid_commitment" | "other";

export interface OpportunityBriefInput {
  title: string; audience: string; problem: string; desiredOutcome: string;
  context?: string; linkedGoalId?: string;
}
export interface OpportunityBrief extends OpportunityBriefInput {
  id: string; uid: string; status: OpportunityStatus; createdAtMs: number; updatedAtMs: number;
}
export interface ResearchEvidenceInput {
  sourceType: ResearchSourceType; title: string; sourceUrl?: string; publisher?: string;
  capturedAtMs: number; summary: string; findings: string[]; limitations: string[];
}
export interface ResearchEvidence extends ResearchEvidenceInput {
  id: string; uid: string; opportunityId: string; createdAtMs: number;
}
export interface PricingHypothesis { amountMinor?: number; currency?: string; basis: string; assumptions: string[]; }
export interface OfferVersionInput {
  buyer: string; problem: string; outcome: string; scope: string; exclusions: string[];
  deliverables: string[]; method: string; timeframe: string; capacity: string;
  pricingHypothesis: PricingHypothesis; proofReferences: string[];
}
export interface OfferVersion extends OfferVersionInput {
  id: string; uid: string; opportunityId: string; version: number; createdAtMs: number;
}
export interface SampleArtifactInput {
  offerVersionId: string; title: string; kind: ArtifactKind; summary: string;
  content: string; evidenceReferences: string[];
}
export interface SampleArtifact extends SampleArtifactInput {
  id: string; uid: string; opportunityId: string; reviewStatus: ArtifactReviewStatus;
  createdAtMs: number; updatedAtMs: number;
}
export interface ArtifactReviewInput {
  artifactId: string; offerVersionId: string; reviewerMode: "self";
  decision: "accepted" | "changes_requested"; summary: string;
  criteria: Array<{ name: string; result: "pass" | "needs_work" | "not_applicable"; notes: string }>;
  unsupportedClaims: string[];
}
export interface ArtifactReview extends ArtifactReviewInput {
  id: string; uid: string; opportunityId: string; createdAtMs: number;
}
export interface MarketTestInput {
  offerVersionId: string; hypothesis: string; audience: string;
  channel: "direct_conversation" | "email" | "community" | "event" | "survey" | "other";
  plannedStartAtMs: number; plannedEndAtMs: number; successSignal: string;
}
export interface MarketTest extends MarketTestInput {
  id: string; uid: string; opportunityId: string; status: MarketTestStatus;
  createdAtMs: number; updatedAtMs: number;
}
export interface MarketFeedbackInput {
  feedbackType: MarketFeedbackType; summary: string; collectedAtMs: number; evidenceReferences: string[];
}
export interface MarketFeedback extends MarketFeedbackInput {
  id: string; uid: string; opportunityId: string; marketTestId: string; createdAtMs: number;
}
export interface OpportunityEvidence {
  sourceSystem: "upshift";
  resourceType: "research" | "offer_version" | "sample_artifact" | "artifact_review" | "market_test" | "market_feedback";
  resourceId: string; label: string; provenance: "system_recorded" | "user_reported";
  verification: "not_independently_verified";
}
export interface OpportunityWorkspace {
  opportunity: OpportunityBrief; research: ResearchEvidence[]; offerVersions: OfferVersion[];
  artifacts: SampleArtifact[]; reviews: ArtifactReview[]; marketTests: MarketTest[];
  feedback: MarketFeedback[]; evidence: OpportunityEvidence[];
}

export async function fetchOpportunities(): Promise<OpportunityBrief[]> {
  return (await request<{ opportunities: OpportunityBrief[] }>("/v1/opportunities")).opportunities;
}
export async function createOpportunity(input: OpportunityBriefInput): Promise<OpportunityBrief> {
  return (await request<{ opportunity: OpportunityBrief }>("/v1/opportunities", {
    method: "POST", body: JSON.stringify(input),
  })).opportunity;
}
export async function updateOpportunity(id: string, input: OpportunityBriefInput): Promise<OpportunityBrief> {
  return (await request<{ opportunity: OpportunityBrief }>("/v1/opportunities/" + encodeURIComponent(id), {
    method: "PUT", body: JSON.stringify(input),
  })).opportunity;
}
export async function fetchOpportunityWorkspace(id: string): Promise<OpportunityWorkspace> {
  return (await request<{ workspace: OpportunityWorkspace }>("/v1/opportunities/" + encodeURIComponent(id))).workspace;
}
export async function transitionOpportunity(id: string, status: OpportunityStatus): Promise<OpportunityBrief> {
  return (await request<{ opportunity: OpportunityBrief }>("/v1/opportunities/" + encodeURIComponent(id) + "/status", {
    method: "PATCH", body: JSON.stringify({ status }),
  })).opportunity;
}
export async function addOpportunityResearch(id: string, input: ResearchEvidenceInput): Promise<ResearchEvidence> {
  return (await request<{ research: ResearchEvidence }>("/v1/opportunities/" + encodeURIComponent(id) + "/research", {
    method: "POST", body: JSON.stringify(input),
  })).research;
}
export async function createOpportunityOfferVersion(id: string, input: OfferVersionInput): Promise<OfferVersion> {
  return (await request<{ offerVersion: OfferVersion }>("/v1/opportunities/" + encodeURIComponent(id) + "/offers", {
    method: "POST", body: JSON.stringify(input),
  })).offerVersion;
}
export async function createOpportunityArtifact(id: string, input: SampleArtifactInput): Promise<SampleArtifact> {
  return (await request<{ artifact: SampleArtifact }>("/v1/opportunities/" + encodeURIComponent(id) + "/artifacts", {
    method: "POST", body: JSON.stringify(input),
  })).artifact;
}
export interface ArtifactFile {
  id: string; opportunityId: string; artifactId: string; fileName: string;
  contentType: string; sizeBytes: number;
  status: "upload_pending" | "available" | "deleting" | "deleted" | "rejected";
  createdAtMs: number; uploadedAtMs: number | null;
}
const artifactFilesPath = (opportunityId: string, artifactId: string) =>
  `/v1/upshift/files/opportunities/${encodeURIComponent(opportunityId)}/artifacts/${encodeURIComponent(artifactId)}/files`;
export async function fetchArtifactFiles(opportunityId: string, artifactId: string): Promise<ArtifactFile[]> {
  return (await request<{ files: ArtifactFile[] }>(artifactFilesPath(opportunityId, artifactId))).files;
}
export async function uploadArtifactFile(opportunityId: string, artifactId: string, file: File): Promise<ArtifactFile> {
  return (await request<{ file: ArtifactFile }>(artifactFilesPath(opportunityId, artifactId), {
    method: "POST",
    body: file,
    headers: { "Content-Type": file.type, "X-File-Name": encodeURIComponent(file.name) },
  })).file;
}
export async function deleteArtifactFile(opportunityId: string, artifactId: string, fileId: string): Promise<ArtifactFile> {
  return (await request<{ file: ArtifactFile }>(`${artifactFilesPath(opportunityId, artifactId)}/${encodeURIComponent(fileId)}`, {
    method: "DELETE",
  })).file;
}
export async function downloadArtifactFile(opportunityId: string, artifactId: string, fileId: string): Promise<Blob> {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in to access your private UPSHIFT workspace.");
  const token = await user.getIdToken();
  const response = await fetch(`${API_BASE}${artifactFilesPath(opportunityId, artifactId)}/${encodeURIComponent(fileId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    let message = "The private file could not be downloaded.";
    try {
      const payload = await response.json() as { error?: { message?: string } };
      if (payload.error?.message) message = payload.error.message;
    } catch { /* Use the safe fallback message. */ }
    throw new UpshiftApiError(message, response.status);
  }
  return response.blob();
}

export async function reviewOpportunityArtifact(id: string, input: ArtifactReviewInput): Promise<ArtifactReview> {
  return (await request<{ review: ArtifactReview }>("/v1/opportunities/" + encodeURIComponent(id) + "/reviews", {
    method: "POST", body: JSON.stringify(input),
  })).review;
}
export async function createOpportunityMarketTest(id: string, input: MarketTestInput): Promise<MarketTest> {
  return (await request<{ marketTest: MarketTest }>("/v1/opportunities/" + encodeURIComponent(id) + "/market-tests", {
    method: "POST", body: JSON.stringify(input),
  })).marketTest;
}
export async function transitionOpportunityMarketTest(id: string, marketTestId: string, status: MarketTestStatus): Promise<MarketTest> {
  return (await request<{ marketTest: MarketTest }>("/v1/opportunities/" + encodeURIComponent(id) + "/market-tests/" + encodeURIComponent(marketTestId) + "/status", {
    method: "PATCH", body: JSON.stringify({ status }),
  })).marketTest;
}
export async function addOpportunityMarketFeedback(id: string, marketTestId: string, input: MarketFeedbackInput): Promise<MarketFeedback> {
  return (await request<{ feedback: MarketFeedback }>("/v1/opportunities/" + encodeURIComponent(id) + "/market-tests/" + encodeURIComponent(marketTestId) + "/feedback", {
    method: "POST", body: JSON.stringify(input),
  })).feedback;
}


export type PeerReviewStatus = "invited" | "accepted" | "declined" | "submitted" | "revoked" | "expired";
export interface PeerReviewAssignment {
  id: string; opportunityId: string; artifactId: string; ownerUid: string; reviewerUid: string;
  expiresAtMs: number; consentToLimitedArtifactAccess: true; status: PeerReviewStatus;
  createdAtMs: number; updatedAtMs: number;
}
export interface PeerReviewReviewer { uid: string; handle: string; displayName: string; }
export interface PeerReviewArtifact {
  title: string; kind: string; summary: string; content: string;
  offerVersionId: string; versionCreatedAtMs: number;
}
export interface PeerReviewSubmission {
  id: string; assignmentId: string; artifactId: string; ownerUid: string; reviewerUid: string;
  decision: "accepted" | "changes_requested"; summary: string;
  criteria: Array<{ name: string; result: "pass" | "needs_work" | "not_applicable"; notes: string }>;
  unsupportedClaims: string[]; submittedAtMs: number; provenance: "independent_reviewer";
}
export async function findPeerReviewer(handle: string): Promise<PeerReviewReviewer> {
  return (await request<{ reviewer: PeerReviewReviewer }>(`/v1/peer-reviews/reviewers?handle=${encodeURIComponent(handle)}`)).reviewer;
}
export async function createPeerReviewAssignment(opportunityId: string, input: {
  artifactId: string; reviewerUid: string; expiresAtMs: number; consentToLimitedArtifactAccess: true;
}): Promise<PeerReviewAssignment> {
  return (await request<{ assignment: PeerReviewAssignment }>("/v1/peer-reviews/assignments", {
    method: "POST", body: JSON.stringify({ opportunityId, ...input }),
  })).assignment;
}
export async function fetchPeerReviewAssignments(opportunityId: string): Promise<PeerReviewAssignment[]> {
  return (await request<{ assignments: PeerReviewAssignment[] }>(`/v1/peer-reviews/opportunities/${encodeURIComponent(opportunityId)}/assignments`)).assignments;
}
export async function fetchPeerReviewSubmissions(opportunityId: string): Promise<PeerReviewSubmission[]> {
  return (await request<{ submissions: PeerReviewSubmission[] }>(`/v1/peer-reviews/opportunities/${encodeURIComponent(opportunityId)}/submissions`)).submissions;
}
export async function fetchPeerReviewInvitations(): Promise<PeerReviewAssignment[]> {
  return (await request<{ invitations: PeerReviewAssignment[] }>("/v1/peer-reviews/invitations")).invitations;
}
export async function fetchPeerReviewArtifact(assignmentId: string): Promise<{ assignment: PeerReviewAssignment; artifact: PeerReviewArtifact }> {
  return request<{ assignment: PeerReviewAssignment; artifact: PeerReviewArtifact }>(`/v1/peer-reviews/${encodeURIComponent(assignmentId)}/artifact`);
}
export async function acceptPeerReviewInvitation(assignmentId: string): Promise<PeerReviewAssignment> {
  return (await request<{ assignment: PeerReviewAssignment }>(`/v1/peer-reviews/${encodeURIComponent(assignmentId)}/accept`, { method: "POST", body: "{}" })).assignment;
}
export async function declinePeerReviewInvitation(assignmentId: string): Promise<PeerReviewAssignment> {
  return (await request<{ assignment: PeerReviewAssignment }>(`/v1/peer-reviews/${encodeURIComponent(assignmentId)}/decline`, { method: "POST", body: "{}" })).assignment;
}
export async function revokePeerReviewAssignment(assignmentId: string): Promise<PeerReviewAssignment> {
  return (await request<{ assignment: PeerReviewAssignment }>(`/v1/peer-reviews/${encodeURIComponent(assignmentId)}/revoke`, { method: "POST", body: "{}" })).assignment;
}
export async function submitPeerReview(assignmentId: string, input: {
  decision: "accepted" | "changes_requested"; summary: string;
  criteria: Array<{ name: string; result: "pass" | "needs_work" | "not_applicable"; notes: string }>;
  unsupportedClaims: string[];
}): Promise<PeerReviewSubmission> {
  return (await request<{ submission: PeerReviewSubmission }>(`/v1/peer-reviews/${encodeURIComponent(assignmentId)}/submission`, {
    method: "POST", body: JSON.stringify(input),
  })).submission;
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
  sources?: Array<{ title: string; publisher: string; url: string; publishedAt?: string; accessedAt: string }>;
  progress: LearningProgressStatus;
  startedAtMs: number | null;
  completedAtMs: number | null;
  currentSlideIndex: number;
  locked?: boolean;
}

export interface LearningPath {
  pathVersion: number;
  lessons: LearningLesson[];
  summary: { total: number; completed: number; inProgress: number };
}

export async function fetchLearningPath(): Promise<LearningPath> {
  return request<LearningPath>("/v1/learn/path");
}

export interface LearningCourseSummary {
  id: string; title: string; summary: string; audience: string; outcomes: string[];
  level: "introductory" | "intermediate" | "advanced"; estimatedMinutes: number;
  topicIds: string[]; skillIds: string[]; prerequisiteCourseIds: string[]; relatedCourseIds: string[];
  version: number; moduleCount: number; lessonCount: number;
  progress: { totalLessons: number; completedLessons: number; inProgressLessons: number; percentComplete: number; nextLessonId: string | null };
}

export interface LearningCatalog {
  schemaVersion: number; courses: LearningCourseSummary[];
  summary: { publishedCourses: number; totalLessons: number; completedLessons: number };
}

export type LearningCourseDetail = Omit<LearningCourseSummary, "moduleCount" | "lessonCount">;

export interface LearningCourseModule {
  id: string;
  title: string;
  purpose: string;
  lessonIds: string[];
  lessons: LearningLesson[];
}

export interface LearningRecommendation {
  courseId: string;
  title: string;
  summary: string;
  reason: string;
  signals: string[];
  score: number;
}

export interface LearningFeedback {
  rating: 1 | 2 | 3 | 4 | 5;
  usefulness: "very_useful" | "somewhat_useful" | "not_useful";
  confidenceChange: "more_confident" | "unchanged" | "less_confident";
  nextNeed: "more_examples" | "deeper_detail" | "different_topic" | "no_follow_up";
  comment: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type LearningFeedbackInput = Omit<LearningFeedback, "createdAtMs" | "updatedAtMs">;

export async function fetchLearningRecommendations(): Promise<LearningRecommendation[]> {
  return (await request<{ recommendations: LearningRecommendation[] }>("/v1/learn/recommendations")).recommendations;
}

export async function fetchLearningCatalog(): Promise<LearningCatalog> {
  return request<LearningCatalog>("/v1/learn/catalog");
}

export async function fetchLearningCourse(courseId: string): Promise<{ schemaVersion: number; course: LearningCourseDetail; modules: LearningCourseModule[] }> {
  return request<{ schemaVersion: number; course: LearningCourseDetail; modules: LearningCourseModule[] }>(`/v1/learn/courses/${encodeURIComponent(courseId)}`);
}

export async function startLearningLesson(lessonId: string): Promise<LearningLesson> {
  return (await request<{ lesson: LearningLesson }>(
    `/v1/learn/lessons/${encodeURIComponent(lessonId)}/start`,
    { method: "POST", body: "{}" }, true,
  )).lesson;
}

export async function saveLearningLessonSlide(lessonId: string, currentSlideIndex: number): Promise<LearningLesson> {
  return (await request<{ lesson: LearningLesson }>(
    `/v1/learn/lessons/${encodeURIComponent(lessonId)}/slide`,
    { method: "POST", body: JSON.stringify({ currentSlideIndex }) }, true,
  )).lesson;
}

export async function fetchLearningLessonFeedback(lessonId: string): Promise<LearningFeedback | null> {
  return (await request<{ feedback: LearningFeedback | null }>(
    `/v1/learn/lessons/${encodeURIComponent(lessonId)}/feedback`,
  )).feedback;
}

export async function submitLearningLessonFeedback(lessonId: string, feedback: LearningFeedbackInput): Promise<LearningFeedback> {
  return (await request<{ feedback: LearningFeedback }>(
    `/v1/learn/lessons/${encodeURIComponent(lessonId)}/feedback`,
    { method: "POST", body: JSON.stringify(feedback) }, true,
  )).feedback;
}

export async function completeLearningLesson(lessonId: string): Promise<LearningLesson> {
  return (await request<{ lesson: LearningLesson }>(
    `/v1/learn/lessons/${encodeURIComponent(lessonId)}/complete`,
    { method: "POST", body: "{}" }, true,
  )).lesson;
}


export type EditorialSourceInput = {
  title: string;
  publisher: string;
  url: string;
  publishedAt?: string;
  accessedAt: string;
};

export type EditorialLessonInput = {
  id: string;
  title: string;
  summary: string;
  estimatedMinutes: number;
  objective: string;
  sections: Array<{ heading: string; body: string; takeaways: string[] }>;
  exercise: { prompt: string; deliverable: string };
  sources: EditorialSourceInput[];
};

export type EditorialCourseInput = {
  id: string;
  title: string;
  summary: string;
  audience: string;
  outcomes: string[];
  level: "introductory" | "intermediate" | "advanced";
  estimatedMinutes: number;
  topicIds: string[];
  skillIds: string[];
  prerequisiteCourseIds: string[];
  relatedCourseIds: string[];
  modules: Array<{ id: string; title: string; purpose: string; lessonIds: string[] }>;
  lessons: EditorialLessonInput[];
};

export type EditorialVersionSummary = {
  id: string;
  courseId: string;
  version: number;
  contentHash: string;
  authorUid: string;
  createdAtMs: number;
  status: "submitted" | "changes_requested" | "approved" | "published" | "superseded";
  reviewerUid?: string;
  reviewedAtMs?: number;
  reviewNote?: string;
  publishedAtMs?: number;
};

export type EditorialWorkflowSummary = {
  courseId: string;
  status: "draft" | "in_review" | "changes_requested" | "approved" | "published" | "archived";
  currentVersion: number;
  submittedVersionId: string | null;
  approvedVersionId: string | null;
  publishedVersionId: string | null;
  reviewNote: string | null;
  updatedAtMs: number;
  currentDraft?: EditorialCourseInput;
};

export type EditorialFeedbackAggregate =
  | { lessonId: string; suppressed: true; responsesLabel: "Fewer than 10" }
  | { lessonId: string; suppressed: false; responses: number; averageRating: number; usefulnessRate: number; confidenceImprovedRate: number };

export async function fetchEditorialWorkflows(queue: "mine" | "review" | "publish" = "mine"): Promise<EditorialWorkflowSummary[]> {
  const suffix = queue === "mine" ? "" : "?queue=" + queue;
  return (await request<{ workflows: EditorialWorkflowSummary[] }>("/v1/learn/editorial/workflows" + suffix)).workflows;
}

export async function createEditorialDraft(course: EditorialCourseInput): Promise<EditorialWorkflowSummary> {
  return (await request<{ workflow: EditorialWorkflowSummary }>(
    "/v1/learn/editorial/courses",
    { method: "POST", body: JSON.stringify(course) },
  )).workflow;
}

export async function fetchEditorialWorkflow(courseId: string): Promise<{
  workflow: EditorialWorkflowSummary;
  version?: { id: string; courseId: string; version: number; content: EditorialCourseInput; contentHash: string; createdAtMs: number };
  versions?: EditorialVersionSummary[];
}> {
  return request("/v1/learn/editorial/workflows/" + encodeURIComponent(courseId));
}

export async function saveEditorialDraft(courseId: string, course: EditorialCourseInput): Promise<EditorialWorkflowSummary> {
  return (await request<{ workflow: EditorialWorkflowSummary }>(
    "/v1/learn/editorial/workflows/" + encodeURIComponent(courseId) + "/draft",
    { method: "PUT", body: JSON.stringify(course) },
  )).workflow;
}

export async function submitEditorialDraft(courseId: string): Promise<{
  workflow: EditorialWorkflowSummary;
  version: { id: string; version: number; contentHash: string };
}> {
  return request("/v1/learn/editorial/workflows/" + encodeURIComponent(courseId) + "/submit", { method: "POST", body: "{}" });
}

export async function reviewEditorialDraft(
  courseId: string,
  decision: "approve" | "request_changes",
  note: string,
): Promise<EditorialWorkflowSummary> {
  return (await request<{ workflow: EditorialWorkflowSummary }>(
    "/v1/learn/editorial/workflows/" + encodeURIComponent(courseId) + "/review",
    { method: "POST", body: JSON.stringify({ decision, note }) },
  )).workflow;
}

export async function publishEditorialDraft(courseId: string): Promise<EditorialWorkflowSummary> {
  return (await request<{ workflow: EditorialWorkflowSummary }>(
    "/v1/learn/editorial/workflows/" + encodeURIComponent(courseId) + "/publish",
    { method: "POST", body: "{}" },
  )).workflow;
}

export async function fetchEditorialFeedbackReport(): Promise<{
  minimumCohort: number;
  aggregates: EditorialFeedbackAggregate[];
}> {
  return request("/v1/learn/editorial/feedback-report");
}


export async function startEditorialRevision(courseId: string): Promise<EditorialWorkflowSummary> {
  return (await request<{ workflow: EditorialWorkflowSummary }>(
    "/v1/learn/editorial/workflows/" + encodeURIComponent(courseId) + "/revision",
    { method: "POST", body: "{}" },
  )).workflow;
}
