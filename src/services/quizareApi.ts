import { signOut } from "firebase/auth";
import { auth, quizareApiBaseUrl } from "./firebase";
import type { InstantCompetitionWinner, QuestionFlag, Quiz, QuizCreationInput, QuizAnswerKey, QuizQuestionPublic, QuizRegistration, QuizStatus, UserProfile, AuditLogEntry } from "../types/domain";

const API_BASE = quizareApiBaseUrl;

export const isTrustedApiConfigured = true;

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly details?: Record<string, unknown>;
  constructor(message: string, status: number, code?: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface PublicChallengeFilters {
  categoryId?: string;
  difficulty?: string;
  status?: string;
  search?: string;
}

export interface PublicChallengePage {
  items: Quiz[];
  featured: Quiz | null;
  nextCursor: string | null;
}

async function publicApiRequest<T>(path: string): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(`${API_BASE}${path}`, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    const payload = await response.json().catch(() => ({})) as {
      error?: { message?: string; code?: string };
      message?: string;
    };
    if (!response.ok) {
      throw new ApiRequestError(payload.error?.message || payload.message || `Request failed (${response.status}).`, response.status, payload.error?.code);
    }
    return payload as T;
  } catch (error) {
    if (error instanceof ApiRequestError) throw error;
    if (controller.signal.aborted) {
      throw new Error("The challenge lookup timed out. Your challenge details can still be opened from your quiz workspace.");
    }
    throw new Error("The public challenge catalogue could not be reached. Check your connection and try again.");
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchPublicChallenges(params: PublicChallengeFilters & {
  cursor?: string | null;
  limit?: number;
} = {}): Promise<PublicChallengePage> {
  const query = new URLSearchParams();
  if (params.cursor) query.set("cursor", params.cursor);
  if (params.limit) query.set("limit", String(params.limit));
  if (params.categoryId && params.categoryId !== "ALL") query.set("categoryId", params.categoryId);
  if (params.difficulty && params.difficulty !== "ALL") query.set("difficulty", params.difficulty);
  if (params.status && params.status !== "ALL") query.set("status", params.status);
  if (params.search?.trim()) query.set("q", params.search.trim());
  return publicApiRequest<PublicChallengePage>(`/v1/discovery/challenges?${query.toString()}`);
}

export async function fetchPublicChallenge(quizId: string): Promise<Quiz> {
  const response = await publicApiRequest<{ quiz: Quiz }>(`/v1/discovery/challenges/${encodeURIComponent(quizId)}`);
  return response.quiz;
}

export async function fetchPrivateChallenge(quizId: string, inviteCode: string): Promise<Quiz> {
  const response = await apiRequest<{ quiz: Quiz }>(
    `/v1/quizzes/${encodeURIComponent(quizId)}?inviteCode=${encodeURIComponent(inviteCode.trim().toUpperCase())}`
  );
  return response.quiz;
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in with a QUIZARE account to continue.");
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
    if (!API_BASE) {
      throw new Error(
        "The trusted QUIZARE API on this origin could not be reached. Refresh the page and try again."
      );
    }
    let apiOrigin = API_BASE;
    try {
      apiOrigin = new URL(API_BASE).origin;
    } catch {
      // The environment validator already checks this value; retain a safe fallback.
    }
    throw new Error(
      `The trusted QUIZARE API at ${apiOrigin} could not be reached. Check that the API is deployed, the URL is correct, and its CORS allowlist includes this app's origin.`
    );
  }
  const payload = await response.json().catch(() => ({})) as {
    error?: { message?: string; code?: string; attemptId?: string };
    message?: string;
  };
  if (!response.ok) {
    const error = new ApiRequestError(
      payload.error?.message || payload.message || `Request failed (${response.status}).`,
      response.status,
      payload.error?.code,
      payload.error?.attemptId ? { attemptId: payload.error.attemptId } : undefined,
    );
    if (response.status === 401 && payload.error?.code === "INVALID_TOKEN") {
      // The trusted API checks token revocation. Clear the local session too,
      // so stale client-side roles never survive a server-side role change.
      await signOut(auth).catch(() => undefined);
    }
    throw error;
  }
  return payload as T;
}


export interface ApiMemberProfile {
  uid: string;
  displayName: string;
  handle: string;
  bio: string;
  email: string | null;
  phoneNumber?: string | null;
  emailVerified: boolean;
  roles: UserProfile["roles"];
  quizzesPlayed: number;
  quizzesWon: number;
  totalEarningsMinor?: number;
  suspended?: boolean;
}

export async function fetchMyActivity(cursor?: string | null): Promise<{ entries: AuditLogEntry[]; nextCursor: string | null }> {
  const params = new URLSearchParams({ limit: "20" });
  if (cursor) params.set("cursor", cursor);
  return apiRequest(`/v1/me/activity?${params.toString()}`);
}

export async function fetchMyProfile(): Promise<ApiMemberProfile> {
  // Auth hydration gates protected navigation. Bound this read so a stalled
  // profile endpoint cannot leave the entire app in an unresolved auth state.
  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), 12_000);
  try {
    return await apiRequest<ApiMemberProfile>("/v1/me/profile", { signal: controller.signal });
  } finally {
    globalThis.clearTimeout(timeout);
  }
}

export async function updateMyProfile(input: {
  displayName: string;
  handle: string;
  bio: string;
  phoneNumber?: string;
}): Promise<ApiMemberProfile> {
  return apiRequest<ApiMemberProfile>("/v1/me/profile", {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export interface ApiAttemptQuestion {
  id: string;
  prompt: string;
  options: string[];
  difficulty: string;
  categoryTag: string;
  timerSeconds: number;
  questionIndex: number;
  questionCount: number;
}

export interface ApiAttemptResult {
  attemptId: string;
  quizId: string;
  userId: string;
  userName: string;
  handle: string;
  score: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  totalQuestions: number;
  totalResponseMs: number;
  completedAtMs: number;
  finalized: boolean;
  completionStatus: string;
  focusLossCount: number;
}

export async function startCompetitionAttempt(quizId: string, previewSessionId?: string): Promise<{
  attemptId: string;
  status: string;
  currentQuestionIndex: number;
  questionCount: number;
  resumed?: boolean;
  isAdminPreview?: boolean;
  quizDurationSeconds?: number;
  quizEndsAtMs?: number;
  serverNowMs?: number;
}> {
  return apiRequest(`/v1/attempts/quizzes/${encodeURIComponent(quizId)}/start`, {
    method: "POST",
    body: JSON.stringify({ ...(previewSessionId ? { previewSessionId } : {}) }),
  });
}

export async function finalizeAttemptResult(attemptId: string): Promise<{ complete: boolean; message: string }> {
  return apiRequest(`/v1/attempts/${encodeURIComponent(attemptId)}/finalize`, {
    method: "POST",
    body: "{}",
  });
}

export async function fetchAttemptQuestion(attemptId: string): Promise<{
  complete: boolean;
  status?: string;
  question?: ApiAttemptQuestion;
  startedAtMs?: number;
  expiresAtMs?: number;
  quizEndsAtMs?: number;
  serverNowMs?: number;
}> {
  return apiRequest(`/v1/attempts/${encodeURIComponent(attemptId)}/question`);
}

export async function submitAttemptAnswer(
  attemptId: string,
  selectedOptionIndex: number,
  questionId: string,
  questionIndex: number,
): Promise<{
  accepted: boolean;
  duplicate?: boolean;
  nextQuestionIndex: number;
  complete: boolean;
  message: string;
}> {
  return apiRequest(`/v1/attempts/${encodeURIComponent(attemptId)}/answer`, {
    method: "POST",
    body: JSON.stringify({ selectedOptionIndex, questionId, questionIndex }),
  });
}

export async function recordAttemptFocusLoss(attemptId: string): Promise<void> {
  await apiRequest(`/v1/attempts/${encodeURIComponent(attemptId)}/focus-loss`, {
    method: "POST",
    body: "{}",
  });
}

export async function fetchAttemptResult(attemptId: string): Promise<ApiAttemptResult> {
  const response = await apiRequest<{ result: ApiAttemptResult }>(`/v1/attempts/${encodeURIComponent(attemptId)}/result`);
  return response.result;
}

export async function registerForCompetition(quizId: string, inviteCode?: string): Promise<{
  registration: QuizRegistration;
  alreadyRegistered: boolean;
  registeredCount: number;
  message: string;
}> {
  return apiRequest(`/v1/quizzes/${encodeURIComponent(quizId)}/register`, {
    method: "POST",
    body: JSON.stringify({ inviteCode }),
  });
}

export async function fetchMyRegistrations(): Promise<QuizRegistration[]> {
  const registrations = new Map<string, QuizRegistration>();
  const visitedCursors = new Set<string>();
  let cursor: string | null = null;
  do {
    const params = new URLSearchParams({ limit: "50" });
    if (cursor) params.set("cursor", cursor);
    const page = await apiRequest<{ registrations: QuizRegistration[]; nextCursor: string | null }>(
      `/v1/registrations/mine?${params.toString()}`,
    );
    if (!Array.isArray(page.registrations) || !(page.nextCursor === null || typeof page.nextCursor === "string")) {
      throw new Error("Your competition registrations could not be loaded completely. Refresh and try again.");
    }
    page.registrations.forEach((registration) => registrations.set(registration.id, registration));
    cursor = page.nextCursor;
    if (cursor) {
      if (visitedCursors.has(cursor)) throw new Error("The registration cursor repeated. Refresh and try again.");
      visitedCursors.add(cursor);
    }
  } while (cursor);
  return Array.from(registrations.values()).sort((a, b) =>
    b.registeredAtMs - a.registeredAtMs || b.id.localeCompare(a.id));
}

export interface ApiModerationResult {
  attemptId: string;
  quizId: string;
  userId: string;
  userName: string;
  handle: string;
  score: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  totalQuestions: number;
  totalResponseMs: number;
  completedAtMs: number;
  finalized: boolean;
  completionStatus: string;
  focusLossCount: number;
  moderatorRank?: number;
  moderatorDecisionNote?: string;
  appealNote?: string;
  leaderboardEntry?: ApiLeaderboardEntry | null;
}

export interface ApiResultReviewWorkspace {
  quiz: {
    id: string; title: string; status: QuizStatus;
    questionCount: number; currency: string; tieBreakerRule: string;
  };
  rewardClaim: {
    status: string; amountMinor: number; currency: string;
    provisionalWinnerUserId: string | null; provisionalWinnerAttemptId: string | null;
    confirmedWinnerUserId: string | null; confirmedWinnerAttemptId: string | null;
    provisionalWinnerOrdinal?: number | null; candidateCount?: number;
  } | null;
  rewardReviewReady: boolean;
  rewardScoringProgress: { accepted: number; scored: number };
  rewardCandidates: {
    id: string; attemptId: string; userId: string; userName: string;
    acceptedOrdinal: number; acceptedAtMs: number; score: number;
    correctCount: number; totalQuestions: number; completionStatus?: string; reviewStatus?: string;
    fairPlayCase?: { status: string; riskScore: number; signals: string[]; appealNote?: string };
  }[];
  rewardCandidatesCount: number;
  nextRewardCandidatesCursor: string | null;
  provisionalWinnerCandidate: ApiResultReviewWorkspace["rewardCandidates"][number] | null;
  results: ApiModerationResult[];
  totalResultsCount: number;
  unresolvedResultsCount: number;
  nextResultsCursor: string | null;
  activeAttemptsCount: number;
  finalizationInProgress: boolean;
  registrationsCount: number;
  fairPlayCases: { id: string; attemptId: string; userName: string; status: string; riskScore: number; signals: string[]; appealNote?: string; moderatorDecisionNote?: string }[];
  fairPlayCasesCount: number;
  unresolvedFairPlayCasesCount: number;
  nextFairPlayCursor: string | null;
  missingResultsCount: number;
  reviewCapacityExceeded: boolean;
  canFinalize: boolean;
}

export interface ApiLeaderboardEntry {
  attemptId: string;
  userId: string;
  userName: string;
  handle: string;
  rank: number;
  score: number;
  correctCount: number;
  totalQuestions: number;
  totalResponseMs: number;
  completedAtMs: number;
  completionStatus: string;
  prizeAllocationMinor: number;
}

export async function fetchResultReviewWorkspace(quizId: string, cursor?: string | null, fairPlayCursor?: string | null, rewardCursor?: string | null): Promise<ApiResultReviewWorkspace> {
  const params = new URLSearchParams({ limit: "200" });
  if (cursor) params.set("cursor", cursor);
  if (fairPlayCursor) params.set("fairPlayCursor", fairPlayCursor);
  if (rewardCursor) params.set("rewardCursor", rewardCursor);
  return apiRequest(`/v1/results/quizzes/${encodeURIComponent(quizId)}/review?${params.toString()}`);
}

export async function closeCompetitionForResults(quizId: string): Promise<{ message: string; status: string }> {
  return apiRequest(`/v1/results/quizzes/${encodeURIComponent(quizId)}/close`, { method: "POST", body: "{}" });
}

export async function reviewParticipantResult(quizId: string, attemptId: string, decision: "CLEARED" | "DISQUALIFIED", note: string): Promise<{ message: string; completionStatus: string }> {
  return apiRequest(`/v1/results/quizzes/${encodeURIComponent(quizId)}/attempts/${encodeURIComponent(attemptId)}/review`, {
    method: "POST", body: JSON.stringify({ decision, note }),
  });
}

export async function reviewRewardChallengeWinner(
  quizId: string,
  decision: "CONFIRM" | "DISQUALIFIED",
  note: string,
): Promise<{ message: string; status: string; winnerAttemptId: string; promotedAttemptId: string | null }> {
  return apiRequest(`/v1/results/quizzes/${encodeURIComponent(quizId)}/reward-claim/review`, {
    method: "POST", body: JSON.stringify({ decision, note }),
  });
}

export async function resolveCompetitionTie(quizId: string, score: number, attemptIds: string[], note: string): Promise<{ message: string }> {
  return apiRequest(`/v1/results/quizzes/${encodeURIComponent(quizId)}/tie-break`, {
    method: "POST", body: JSON.stringify({ score, attemptIds, note }),
  });
}

export async function finalizeCompetitionResults(quizId: string): Promise<{ message: string; leaderboard: ApiLeaderboardEntry[]; prizePoolMinor: number }> {
  // Each request prepares the snapshot (when needed) or commits one idempotent
  // 200-result chunk. Repeating the same operation resumes from the persisted
  // cursor; a failed request never advances the stored cursor.
  let complete = false;
  let message = "Finalization is still processing.";
  for (let batch = 0; batch < 110; batch += 1) {
    const result = await apiRequest<{
      complete: boolean; alreadyFinalized?: boolean; message: string;
      processed?: number; processedCount?: number; entryCount?: number;
    }>(`/v1/results/quizzes/${encodeURIComponent(quizId)}/finalize`, {
      method: "POST", body: "{}",
    });
    message = result.message;
    if (result.complete) {
      complete = true;
      break;
    }
  }
  if (!complete) {
    throw new Error("Result finalization has not completed after 110 batches. The saved job remains resumable; retry Finalize results to continue.");
  }

  // Result finality is independent of progression. If progression is disabled or
  // temporarily unavailable, it must never undo or misreport a published board.
  try {
    await apiRequest(`/v1/progression/admin/process-quiz/${encodeURIComponent(quizId)}`, { method: "POST", body: "{}" });
  } catch {
    // Optional progression work can be retried independently.
  }
  const board = await fetchVerifiedLeaderboard(quizId);
  return {
    message: message || "Verified leaderboard published.",
    leaderboard: board.leaderboard,
    prizePoolMinor: board.prizePoolMinor,
  };
}

export async function fetchVerifiedLeaderboard(quizId: string, cursor?: string | null): Promise<{
  leaderboard: ApiLeaderboardEntry[];
  myEntry: ApiLeaderboardEntry | null;
  participantCount: number;
  prizePoolMinor: number;
  currency: string;
  finalizedAt: string | null;
  nextCursor: string | null;
  instantCompetitionWinner: InstantCompetitionWinner | null;
  endedWithoutWinner: boolean;
}> {
  const params = new URLSearchParams({ limit: "50" });
  if (cursor) params.set("cursor", cursor);
  const result = await apiRequest<{
    leaderboard: ApiLeaderboardEntry[];
    myEntry?: ApiLeaderboardEntry | null;
    participantCount: number;
    prizePoolMinor: number;
    currency: string;
    finalizedAt: string | null;
    nextCursor?: string | null;
    instantCompetitionWinner?: InstantCompetitionWinner | null;
    endedWithoutWinner?: boolean;
  }>(`/v1/results/quizzes/${encodeURIComponent(quizId)}/leaderboard?${params.toString()}`);
  if (!Array.isArray(result.leaderboard)) throw new Error("The server returned an invalid leaderboard page.");
  return {
    leaderboard: result.leaderboard,
    myEntry: result.myEntry ?? null,
    participantCount: result.participantCount,
    prizePoolMinor: result.prizePoolMinor,
    currency: result.currency,
    finalizedAt: result.finalizedAt,
    nextCursor: result.nextCursor ?? null,
    instantCompetitionWinner: result.instantCompetitionWinner ?? null,
    endedWithoutWinner: Boolean(result.endedWithoutWinner),
  };
}

export async function submitFairPlayAppealThroughApi(attemptId: string, reason: string): Promise<{ message: string }> {
  return apiRequest(`/v1/results/attempts/${encodeURIComponent(attemptId)}/appeal`, {
    method: "POST", body: JSON.stringify({ reason }),
  });
}

export type ApiFairPlayAppealOutcome = "UPHELD" | "OVERTURNED_CORRECTION_REQUIRED" | "DISMISSED";
export type ApiFairPlayAppealStatus = "SUBMITTED" | ApiFairPlayAppealOutcome;

export interface ApiFairPlayDisqualificationAppeal {
  id: string;
  attemptId: string;
  quizId: string;
  quizTitle: string;
  participantId: string;
  participantName: string;
  originalDecisionBy: string;
  originalDecisionNote: string;
  disqualifiedAtMs: number;
  deadlineAtMs: number;
  status: ApiFairPlayAppealStatus;
  reason: string;
  evidenceReferences: string[];
  submittedAtMs: number;
  canCurrentActorDecide?: boolean;
  decision: null | {
    outcome: ApiFairPlayAppealOutcome;
    reason: string;
    reviewedBy: string;
    reviewedByName: string;
    decidedAtMs: number;
    correctionProcedure: {
      required: boolean;
      status: "NOT_REQUIRED" | "MANUAL_CORRECTION_REQUIRED";
      mutatedFinalizedResult: false;
      mutatedFinancialLedger: false;
      guidance: string;
    };
  };
}

export async function submitFairPlayDisqualificationAppeal(
  attemptId: string,
  reason: string,
  evidenceReferences: string[] = [],
): Promise<{ appeal: ApiFairPlayDisqualificationAppeal; message: string }> {
  return apiRequest(`/v1/results/attempts/${encodeURIComponent(attemptId)}/disqualification-appeal`, {
    method: "POST",
    body: JSON.stringify({ reason, evidenceReferences }),
  });
}

export async function fetchMyFairPlayDisqualificationAppeals(quizId?: string): Promise<ApiFairPlayDisqualificationAppeal[]> {
  const params = new URLSearchParams();
  if (quizId) params.set("quizId", quizId);
  const query = params.toString();
  const response = await apiRequest<{ appeals?: ApiFairPlayDisqualificationAppeal[] }>(
    `/v1/results/fairplay-appeals/mine${query ? `?${query}` : ""}`,
  );
  return Array.isArray(response?.appeals) ? response.appeals : [];
}

export async function fetchFairPlayDisqualificationAppealsQueue(
  status?: ApiFairPlayAppealStatus | "",
  cursor?: string | null,
): Promise<{ appeals: ApiFairPlayDisqualificationAppeal[]; nextCursor: string | null }> {
  const params = new URLSearchParams({ limit: "50" });
  if (status) params.set("status", status);
  if (cursor) params.set("cursor", cursor);
  const response = await apiRequest<{ appeals?: ApiFairPlayDisqualificationAppeal[]; nextCursor?: string | null }>(
    `/v1/results/fairplay-appeals?${params.toString()}`,
  );
  return {
    appeals: Array.isArray(response?.appeals) ? response.appeals : [],
    nextCursor: response?.nextCursor ?? null,
  };
}

export async function decideFairPlayDisqualificationAppeal(
  appealId: string,
  outcome: ApiFairPlayAppealOutcome,
  reason: string,
): Promise<{ appealId: string; status: ApiFairPlayAppealOutcome; message: string }> {
  return apiRequest(`/v1/results/fairplay-appeals/${encodeURIComponent(appealId)}/decide`, {
    method: "POST",
    body: JSON.stringify({ outcome, reason }),
  });
}

export async function fetchMyResults(quizId?: string): Promise<ApiModerationResult[]> {
  const results: ApiModerationResult[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  do {
    const params = new URLSearchParams({ limit: "100" });
    if (quizId) params.set("quizId", quizId);
    if (cursor) params.set("cursor", cursor);
    const response = await apiRequest<{ results?: unknown; nextCursor?: unknown }>(
      `/v1/results/mine?${params.toString()}`,
    );
    if (!Array.isArray(response?.results)
      || (response.nextCursor !== null && typeof response.nextCursor !== "string")) {
      throw new Error("The server returned an invalid challenge result history response.");
    }
    for (const item of response.results as ApiModerationResult[]) {
      if (!seen.has(item.attemptId)) {
        seen.add(item.attemptId);
        results.push(item);
      }
    }
    cursor = response.nextCursor as string | null;
  } while (cursor);
  return results;
}

export interface ApiVerifiedResultsPage {
  results: ApiModerationResult[];
  nextCursor: string | null;
  totalCount: number;
}

export async function fetchMyVerifiedResults(cursor?: string | null): Promise<ApiVerifiedResultsPage> {
  const params = new URLSearchParams({ limit: "50" });
  if (cursor) params.set("cursor", cursor);
  const response = await apiRequest<{ results?: unknown; nextCursor?: unknown; totalCount?: unknown }>(
    "/v1/results/mine/verified?" + params.toString(),
  );
  if (!Array.isArray(response?.results)
    || (response.nextCursor !== null && typeof response.nextCursor !== "string")
    || !Number.isSafeInteger(response.totalCount) || Number(response.totalCount) < 0) {
    throw new Error("The server returned an invalid verified challenge history response. Check that the staging API URL points to the QUIZARE staging backend.");
  }
  return {
    results: response.results as ApiModerationResult[],
    nextCursor: response.nextCursor as string | null,
    totalCount: Number(response.totalCount),
  };
}


export interface ApiQuestionBankItem {
  id: string;
  prompt: string;
  options: string[];
  difficulty: "FOUNDATIONAL" | "INTERMEDIATE" | "ADVANCED" | "EXPERT";
  categoryId: string;
  categoryName: string;
  topicTag: string;
  sourceReference: string;
  status: "PENDING_REVIEW" | "APPROVED" | "REJECTED" | "CHANGES_REQUESTED" | "ARCHIVED";
  reviewNote?: string;
  createdBy: string;
  createdByName: string;
  reviewedAtMs: number | null;
  createdAtMs: number;
}

export interface ApiQuestionBankPage {
  questions: ApiQuestionBankItem[];
  nextCursor: string | null;
  pageSize: number;
}

export async function fetchQuestionBank(params: {
  q?: string; categoryId?: string; difficulty?: string; status?: string; mine?: boolean; cursor?: string;
} = {}): Promise<ApiQuestionBankPage> {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== "") query.set(key, String(value));
  });
  return apiRequest<ApiQuestionBankPage>(`/v1/question-bank?${query.toString()}`);
}

export async function submitQuestionBankItem(input: {
  prompt: string; options: string[]; correctOptionIndex: number; explanation: string;
  sourceReference: string; categoryId: string; topicTag: string;
  difficulty: "FOUNDATIONAL" | "INTERMEDIATE" | "ADVANCED" | "EXPERT";
}): Promise<{ id: string; status: string; message: string }> {
  return apiRequest("/v1/question-bank", { method: "POST", body: JSON.stringify(input) });
}

export async function updateQuestionBankItem(id: string, input: {
  prompt: string; options: string[]; correctOptionIndex: number; explanation: string;
  sourceReference: string; categoryId: string; topicTag: string;
  difficulty: "FOUNDATIONAL" | "INTERMEDIATE" | "ADVANCED" | "EXPERT";
}): Promise<{ id: string; status: string; message: string }> {
  return apiRequest(`/v1/question-bank/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(input) });
}

export async function fetchQuestionBankQuizPayload(id: string): Promise<{
  question: ApiQuestionBankItem;
  answerKey: { correctOptionIndex: number; explanation: string; sourceReference: string };
}> {
  return apiRequest(`/v1/question-bank/${encodeURIComponent(id)}/quiz-payload`);
}

export async function reviewQuestionBankItem(id: string, decision: "APPROVED" | "REJECTED" | "CHANGES_REQUESTED", note: string): Promise<{ id: string; status: string; message: string }> {
  return apiRequest(`/v1/question-bank/${encodeURIComponent(id)}/review`, {
    method: "POST", body: JSON.stringify({ decision, note }),
  });
}

export async function bulkReviewQuestionBankItems(questionIds: string[], decision: "APPROVED" | "REJECTED" | "CHANGES_REQUESTED", note: string): Promise<{ reviewedCount: number; status: string; message: string }> {
  return apiRequest("/v1/question-bank/bulk-review", {
    method: "POST",
    body: JSON.stringify({ questionIds, decision, note }),
  });
}

export interface ApiQuizWorkspace {
  quizzes: Quiz[];
  questionsByQuiz: Record<string, QuizQuestionPublic[]>;
  answerKeysByQuiz: Record<string, QuizAnswerKey[]>;
  inviteCodesByQuiz: Record<string, string>;
  nextCursor: string | null;
}

export async function fetchMyQuizWorkspace(): Promise<ApiQuizWorkspace> {
  const quizzes = new Map<string, Quiz>();
  const questionsByQuiz: Record<string, QuizQuestionPublic[]> = {};
  const answerKeysByQuiz: Record<string, QuizAnswerKey[]> = {};
  const inviteCodesByQuiz: Record<string, string> = {};
  const visitedCursors = new Set<string>();
  let cursor: string | null = null;

  do {
    const params = new URLSearchParams({ limit: "50" });
    if (cursor) params.set("cursor", cursor);
    const page = await apiRequest<ApiQuizWorkspace>(`/v1/quizzes/mine?${params.toString()}`);
    if (!Array.isArray(page.quizzes) || !page.questionsByQuiz || !page.answerKeysByQuiz ||
        !page.inviteCodesByQuiz || !(page.nextCursor === null || typeof page.nextCursor === "string")) {
      throw new Error("The quiz workspace returned an incomplete page. Refresh and try again.");
    }
    page.quizzes.forEach((quiz) => quizzes.set(quiz.id, quiz));
    Object.assign(questionsByQuiz, page.questionsByQuiz);
    Object.assign(answerKeysByQuiz, page.answerKeysByQuiz);
    Object.assign(inviteCodesByQuiz, page.inviteCodesByQuiz);

    cursor = page.nextCursor;
    if (cursor) {
      if (visitedCursors.has(cursor)) throw new Error("The quiz workspace pagination cursor repeated. Refresh and try again.");
      visitedCursors.add(cursor);
    }
  } while (cursor);

  return {
    quizzes: Array.from(quizzes.values()).sort((a, b) =>
      Number(b.createdAtMs ?? 0) - Number(a.createdAtMs ?? 0) || b.id.localeCompare(a.id)),
    questionsByQuiz, answerKeysByQuiz, inviteCodesByQuiz, nextCursor: null,
  };
}

export interface ApiQuizQuestionSet {
  quiz: Quiz;
  questions: QuizQuestionPublic[];
  answerKeys: QuizAnswerKey[];
}

export async function fetchQuizQuestionSet(quizId: string): Promise<ApiQuizQuestionSet> {
  return apiRequest<ApiQuizQuestionSet>(`/v1/quizzes/${encodeURIComponent(quizId)}`);
}

export async function fetchEligibleMembers(): Promise<Pick<UserProfile, "uid" | "displayName" | "handle">[]> {
  const users: Pick<UserProfile, "uid" | "displayName" | "handle">[] = [];
  let cursor: string | null = null;
  do {
    const params = new URLSearchParams({ limit: "50" });
    if (cursor) params.set("cursor", cursor);
    const page = await apiRequest<{
      users: Pick<UserProfile, "uid" | "displayName" | "handle">[];
      nextCursor: string | null;
    }>(`/v1/users/eligible?${params.toString()}`);
    users.push(...page.users);
    cursor = page.nextCursor;
  } while (cursor);
  return users;
}

export async function createQuizThroughApi(params: {
  quiz: QuizCreationInput;
  questions: QuizQuestionPublic[];
  answerKeys: QuizAnswerKey[];
  submitImmediately: boolean;
}): Promise<{ quiz: Quiz; sharePath?: string; message: string }> {
  const keys = new Map(params.answerKeys.map((key) => [key.questionId, key]));
  const questions = params.questions.map((question) => {
    const key = keys.get(question.id);
    if (!key) throw new Error(`Question "${question.id}" is missing its protected answer key.`);
    return {
      ...question,
      correctOptionIndex: key.correctOptionIndex,
      explanation: key.explanation,
      sourceReference: key.sourceReference,
    };
  });
  return apiRequest<{ quiz: Quiz; sharePath?: string; message: string }>("/v1/quizzes", {
    method: "POST",
    body: JSON.stringify({
      ...params.quiz,
      questions,
      submitImmediately: params.submitImmediately,
    }),
  });
}

export async function updateInstantCompetitionThroughApi(
  quizId: string,
  patch: {
    title?: string;
    description?: string;
    startTimeMs?: number;
    closingTimeMs?: number;
  },
): Promise<{ quiz: Quiz; message: string }> {
  return apiRequest<{ quiz: Quiz; message: string }>(
    `/v1/quizzes/${encodeURIComponent(quizId)}/instant-competition`,
    {
      method: "PATCH",
      body: JSON.stringify(patch),
    },
  );
}

export async function cancelInstantCompetitionThroughApi(
  quizId: string,
  reason: string,
): Promise<{ quizId: string; status: QuizStatus; message: string }> {
  return apiRequest<{ quizId: string; status: QuizStatus; message: string }>(
    `/v1/quizzes/${encodeURIComponent(quizId)}/cancel`,
    {
      method: "POST",
      body: JSON.stringify({ reason }),
    },
  );
}

export interface SponsorLogoUpload {
  assetId: string; storagePath: string; uploadUrl: string; headers: Record<string, string>; expiresAtMs: number;
}
export async function uploadChallengeSponsorLogo(quizId: string, file: File): Promise<{ id: string; logoAssetId: string; logoStoragePath: string; logoUrl: string; logoProvider: 'R2' }> {
  const allowed = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
  if (!allowed.has(file.type) || file.size < 1 || file.size > 10 * 1024 * 1024) throw new Error('Choose a JPEG, PNG, WebP or GIF logo no larger than 10 MB.');
  const ticket = await apiRequest<{ upload: SponsorLogoUpload }>(`/v1/quizzes/${encodeURIComponent(quizId)}/sponsors/upload-url`, {
    method: 'POST', body: JSON.stringify({ contentType: file.type, fileName: file.name, sizeBytes: file.size }),
  });
  const uploaded = await fetch(ticket.upload.uploadUrl, { method: 'PUT', headers: ticket.upload.headers, body: file });
  if (!uploaded.ok) throw new Error('The sponsor logo could not be uploaded. Please try again.');
  const completed = await apiRequest<{ asset: { assetId: string; storagePath: string; logoUrl: string; provider: 'R2' } }>(
    `/v1/quizzes/${encodeURIComponent(quizId)}/sponsors/${encodeURIComponent(ticket.upload.assetId)}/complete`, { method: 'POST', body: '{}' },
  );
  return { id: crypto.randomUUID(), logoAssetId: completed.asset.assetId, logoStoragePath: completed.asset.storagePath, logoUrl: completed.asset.logoUrl, logoProvider: 'R2' };
}
export async function discardChallengeSponsorLogo(quizId: string, assetId: string): Promise<void> {
  await apiRequest(`/v1/quizzes/${encodeURIComponent(quizId)}/sponsors/${encodeURIComponent(assetId)}/upload`, { method: 'DELETE' });
}
export async function saveChallengeSponsors(quizId: string, sponsors: Array<{ id: string; name: string; websiteUrl: string; logoUrl: string; logoAssetId: string; logoStoragePath: string; logoProvider: 'R2' }>): Promise<{ sponsors: Array<{ id: string; name: string; websiteUrl: string; logoUrl: string; logoAssetId: string; logoStoragePath: string; logoProvider: 'R2' }>; message: string }> {
  return apiRequest(`/v1/quizzes/${encodeURIComponent(quizId)}/sponsors`, { method: 'PUT', body: JSON.stringify({ sponsors }) });
}

export async function updateQuizLearningLinks(params: { quizId: string; expectedRevision: number; learningCourseIds: string[]; learningLessonIds: string[]; learningTopicIds?: string[] }): Promise<{ message: string; learningCourseIds: string[]; learningLessonIds: string[]; learningTopicIds: string[] }> {
  return apiRequest("/v1/quizzes/" + encodeURIComponent(params.quizId) + "/learning-links", { method: "PATCH", body: JSON.stringify({ expectedRevision: params.expectedRevision, learningCourseIds: params.learningCourseIds, learningLessonIds: params.learningLessonIds, learningTopicIds: params.learningTopicIds ?? [] }) });
}

export async function updateQuizQuestionChanges(params: {
  quizId: string;
  expectedRevision: number;
  questionChanges: Array<{ question: QuizQuestionPublic; answerKey: QuizAnswerKey }>;
  removedQuestionIds?: string[];
  questionOrder?: string[];
  questionTimerSeconds?: number;
}): Promise<{ message: string; questionCount: number; questionSetRevision: number; resubmittedForReview?: boolean }> {
  return apiRequest("/v1/quizzes/" + encodeURIComponent(params.quizId) + "/question-changes", {
    method: "PATCH",
    body: JSON.stringify({
      expectedRevision: params.expectedRevision,
      questionChanges: params.questionChanges.map(({ question, answerKey }) => ({
        question,
        answerKey: { questionId: answerKey.questionId, correctOptionIndex: answerKey.correctOptionIndex,
          explanation: answerKey.explanation, sourceReference: answerKey.sourceReference },
      })),
      ...(params.removedQuestionIds?.length ? { removedQuestionIds: params.removedQuestionIds } : {}),
      ...(params.questionOrder ? { questionOrder: params.questionOrder } : {}),
      ...(params.questionTimerSeconds !== undefined ? { questionTimerSeconds: params.questionTimerSeconds } : {}),
    }),
  });
}

export async function updateQuizQuestionSet(params: {
  quizId: string;
  questions: QuizQuestionPublic[];
  answerKeys: QuizAnswerKey[];
  expectedRevision: number;
  questionTimerSeconds?: number;
}): Promise<{ message: string; questionCount: number; questionSetRevision: number; resubmittedForReview?: boolean }> {
  const keys = new Map(params.answerKeys.map((key) => [key.questionId, key]));
  const questions = params.questions.map((question) => {
    const key = keys.get(question.id);
    if (!key) throw new Error(`Question "${question.id}" is missing its protected answer key.`);
    return {
      ...question,
      correctOptionIndex: key.correctOptionIndex,
      explanation: key.explanation,
      sourceReference: key.sourceReference,
    };
  });
  return apiRequest(`/v1/quizzes/${encodeURIComponent(params.quizId)}/questions`, {
    method: "PATCH",
    body: JSON.stringify({
      questions,
      expectedRevision: params.expectedRevision,
      ...(params.questionTimerSeconds !== undefined ? { questionTimerSeconds: params.questionTimerSeconds } : {}),
    }),
  });
}

export interface ApiRewardCheckout {
  attemptId: string;
  status: string;
  checkoutUrl: string;
  reused: boolean;
}

export interface ApiRewardFundingVerification {
  attemptId: string;
  status: string;
  verified: boolean;
  reconciliationRequired: boolean;
  duplicate?: boolean;
}

export async function createRewardFundingCheckout(quizId: string, idempotencyKey: string): Promise<ApiRewardCheckout> {
  return apiRequest<ApiRewardCheckout>(`/v1/quizzes/${encodeURIComponent(quizId)}/reward-funding/checkout`, {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: "{}",
  });
}

export async function verifyRewardFundingAttempt(quizId: string, attemptId: string): Promise<ApiRewardFundingVerification> {
  return apiRequest<ApiRewardFundingVerification>(
    `/v1/quizzes/${encodeURIComponent(quizId)}/reward-funding/attempts/${encodeURIComponent(attemptId)}/verify`,
    { method: "POST", body: "{}" },
  );
}

export interface ApiRewardPayoutStatus {
  quizId: string;
  winnerConfirmed: boolean;
  beneficiary: null | { verified: boolean; accountName: string; bankCode: string; accountNumberLast4: string };
  payout: null | { status: string; amountMinor: number; currency: string; createdAtMs: number | null; updatedAtMs: number | null };
}
export interface ApiRewardPayoutQueueItem {
  quizId: string; title: string; quizStatus: string; rewardStatus: string;
  winnerUserId: string; winnerName: string; amountMinor: number; currency: string;
  fundingStatus: string;
  beneficiary: null | { verified: boolean; accountName: string; accountNumberLast4: string; bankCode: string };
  payout: null | { status: string; providerReference: string | null; amountMinor: number; currency: string };
}
export async function fetchRewardPayoutStatus(quizId: string): Promise<ApiRewardPayoutStatus> {
  return apiRequest<ApiRewardPayoutStatus>(`/v1/quizzes/${encodeURIComponent(quizId)}/reward-payout`);
}
export async function submitRewardPayoutBeneficiary(quizId: string, bankCode: string, accountNumber: string): Promise<{ verified: boolean; accountName: string; bankCode: string; accountNumberLast4: string; message: string }> {
  return apiRequest(`/v1/quizzes/${encodeURIComponent(quizId)}/reward-payout/beneficiary`, {
    method: "POST", body: JSON.stringify({ bankCode, accountNumber }),
  });
}
export async function fetchAdminRewardPayouts(): Promise<ApiRewardPayoutQueueItem[]> {
  const items: ApiRewardPayoutQueueItem[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 100; page += 1) {
    const params = new URLSearchParams({ limit: "100" });
    if (cursor) params.set("cursor", cursor);
    const result = await apiRequest<{ payouts: ApiRewardPayoutQueueItem[]; nextCursor: string | null }>(
      `/v1/admin/reward-payouts?${params.toString()}`
    );
    items.push(...result.payouts);
    cursor = result.nextCursor;
    if (!cursor) return items;
  }
  throw new Error("The Reward Challenge payout queue exceeds the safe pagination limit. Narrow the queue before retrying.");
}
export async function releaseAdminRewardPayout(quizId: string, reason: string): Promise<{ payout: { status: string; amountMinor: number }; message: string }> {
  return apiRequest(`/v1/quizzes/${encodeURIComponent(quizId)}/reward-payout/release`, { method: "POST", body: JSON.stringify({ reason }) });
}
export async function requeryAdminRewardPayout(quizId: string, reason: string): Promise<{ status: string; message: string }> {
  return apiRequest(`/v1/quizzes/${encodeURIComponent(quizId)}/reward-payout/requery`, { method: "POST", body: JSON.stringify({ reason }) });
}

export interface ApiRewardRefundQueueItem {
  quizId: string;
  title: string;
  rewardStatus: string;
  fundingStatus: string;
  amountMinor: number;
  currency: string;
  eligible: boolean;
  refund: null | {
    status: string;
    refundReference: string | null;
    requestedBy: string;
    reconciliationRequestedBy: string | null;
    reconciliationNote: string | null;
    reconciliationEvidenceReference: string | null;
    confirmedBy: string | null;
  };
}
export async function fetchAdminRewardRefunds(): Promise<ApiRewardRefundQueueItem[]> {
  const items: ApiRewardRefundQueueItem[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 100; page += 1) {
    const params = new URLSearchParams({ limit: "100" });
    if (cursor) params.set("cursor", cursor);
    const result = await apiRequest<{ refunds: ApiRewardRefundQueueItem[]; nextCursor: string | null }>(
      `/v1/admin/reward-refunds?${params.toString()}`
    );
    items.push(...result.refunds);
    cursor = result.nextCursor;
    if (!cursor) return items;
  }
  throw new Error("The Reward Challenge refund queue exceeds the safe pagination limit. Narrow the queue before retrying.");
}
export async function expireRewardChallenges(cursor?: string | null): Promise<{ scanned: number; expired: number; waitingForScoring: number; protectedClaims: number; nextCursor: string | null; message: string }> {
  const params = new URLSearchParams({ limit: "100" });
  if (cursor) params.set("cursor", cursor);
  return apiRequest<{ scanned: number; expired: number; waitingForScoring: number; protectedClaims: number; nextCursor: string | null; message: string }>(`/v1/admin/reward-challenges/expire-sweep?${params.toString()}`, { method: "POST", body: "{}" });
}
export async function releaseAdminRewardRefund(quizId: string, reason: string): Promise<{ refund: { status: string; amountMinor: number; refundReference?: string | null }; duplicate?: boolean; message: string }> {
  return apiRequest<{ refund: { status: string; amountMinor: number; refundReference?: string | null }; duplicate?: boolean; message: string }>(`/v1/admin/quizzes/${encodeURIComponent(quizId)}/reward-refund/release`, { method: "POST", body: JSON.stringify({ reason }) });
}
export async function confirmAdminRewardRefund(quizId: string, evidenceReference: string, note: string): Promise<{ status: string; duplicate: boolean; message: string }> {
  return apiRequest<{ status: string; duplicate: boolean; message: string }>(`/v1/admin/quizzes/${encodeURIComponent(quizId)}/reward-refund/confirm`, {
    method: "POST", body: JSON.stringify({ evidenceReference, note }),
  });
}

export async function submitQuizForReview(quizId: string): Promise<{ message: string }> {
  return apiRequest(`/v1/quizzes/${encodeURIComponent(quizId)}/submit`, { method: "POST", body: "{}" });
}

export async function submitQuizReview(params: {
  quizId: string;
  expectedRevision: number;
  decision: "APPROVED" | "CHANGES_REQUESTED";
  note: string;
  flags: QuestionFlag[];
}): Promise<{ message: string; status: QuizStatus; rewardStatus?: "DRAFT" | "AWAITING_FUNDING" | "LIVE"; questionSetRevision: number }> {
  return apiRequest(`/v1/quizzes/${encodeURIComponent(params.quizId)}/review`, {
    method: "POST",
    body: JSON.stringify({ expectedRevision: params.expectedRevision, decision: params.decision, note: params.note, flags: params.flags }),
  });
}

export async function submitPlatformModeration(params: {
  quizId: string;
  decision: "SUSPENDED" | "ESCALATED";
  note: string;
}): Promise<{ message: string }> {
  return apiRequest(`/v1/quizzes/${encodeURIComponent(params.quizId)}/moderation`, {
    method: "POST",
    body: JSON.stringify({ decision: params.decision, note: params.note }),
  });
}

export interface ApiAdminUser {
  uid: string; displayName: string; handle: string; email: string | null;
  emailVerified: boolean; disabled: boolean; suspended: boolean;
  roles: Array<"REVIEWER" | "MODERATOR" | "ADMIN">;
}
export interface ApiAdminUserPage {
  users: ApiAdminUser[]; scanned: number; nextCursor: string | null; scope: "CURRENT_PAGE_ONLY";
}
export interface ApiCategoryProposal {
  id: string; name: string; description: string; tags: string[];
  status: "PENDING" | "APPROVED" | "REJECTED"; proposedByName?: string;
  decisionNote?: string;
}
export interface ApiCategoryProposalPage {
  proposals: ApiCategoryProposal[]; scanned: number; nextCursor: string | null; scope: "CURRENT_PAGE_ONLY";
}
export interface ApiAdminTransaction {
  id: string; quizId: string; userId: string; provider: string; status: string;
  reference: string; amountMinor: number; currency: string; createdAtMs: number;
}
export interface ApiAdminTransactionPage {
  transactions: ApiAdminTransaction[]; scanned: number; nextCursor: string | null; scope: "CURRENT_PAGE_ONLY";
}
export async function setHomepageFeaturedQuiz(quizId: string | null, reason: string): Promise<{ message: string }> {
  return apiRequest("/v1/admin/homepage/featured-quiz", {
    method: "PATCH",
    body: JSON.stringify({ quizId, reason }),
  });
}
export async function fetchAdminTransactions(params: {
  q?: string; status?: string; provider?: string; cursor?: string | null;
} = {}): Promise<ApiAdminTransactionPage> {
  const query = new URLSearchParams({ limit: "50" });
  Object.entries(params).forEach(([key, value]) => { if (value) query.set(key, value); });
  return apiRequest<ApiAdminTransactionPage>(`/v1/admin/transactions?${query.toString()}`);
}
export async function fetchAdminUsers(params: { q?: string; cursor?: string | null } = {}): Promise<ApiAdminUserPage> {
  const query = new URLSearchParams({ limit: "50" });
  Object.entries(params).forEach(([key, value]) => { if (value) query.set(key, value); });
  return apiRequest<ApiAdminUserPage>(`/v1/admin/users?${query.toString()}`);
}
export async function updateMemberRoles(uid: string, roles: ApiAdminUser["roles"], reason: string): Promise<void> {
  await apiRequest(`/v1/admin/users/${encodeURIComponent(uid)}/roles`, { method: "PATCH", body: JSON.stringify({ roles, reason }) });
}
export async function setMemberSuspension(uid: string, suspended: boolean, reason = ""): Promise<void> {
  await apiRequest(`/v1/admin/users/${encodeURIComponent(uid)}/suspension`, { method: "PATCH", body: JSON.stringify({ suspended, reason }) });
}
export async function fetchCategoryProposals(params: { q?: string; status?: string; cursor?: string | null } = {}): Promise<ApiCategoryProposalPage> {
  const query = new URLSearchParams({ limit: "50" });
  Object.entries(params).forEach(([key, value]) => { if (value) query.set(key, value); });
  return apiRequest<ApiCategoryProposalPage>(`/v1/admin/categories/proposals?${query.toString()}`);
}
export async function decideCategoryProposal(id: string, decision: "APPROVED" | "REJECTED", note = ""): Promise<void> {
  await apiRequest(`/v1/admin/categories/proposals/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ decision, note }) });
}
export async function submitCategoryProposal(input: { name: string; description: string; tags?: string[] }): Promise<ApiCategoryProposal> {
  const result = await apiRequest<{ proposal: ApiCategoryProposal }>("/v1/admin/categories/proposals", {
    method: "POST", body: JSON.stringify(input),
  });
  return result.proposal;
}
export async function fetchMyCategoryProposals(): Promise<ApiCategoryProposal[]> {
  const proposals = new Map<string, ApiCategoryProposal>();
  const visitedCursors = new Set<string>();
  let cursor: string | null = null;
  do {
    const params = new URLSearchParams({ limit: "50" });
    if (cursor) params.set("cursor", cursor);
    const page = await apiRequest<{ proposals: ApiCategoryProposal[]; nextCursor: string | null }>(
      `/v1/admin/categories/proposals/mine?${params.toString()}`,
    );
    if (!Array.isArray(page.proposals) || !(page.nextCursor === null || typeof page.nextCursor === "string")) {
      throw new Error("Your category proposals could not be loaded completely. Refresh and try again.");
    }
    page.proposals.forEach((proposal) => proposals.set(proposal.id, proposal));
    cursor = page.nextCursor;
    if (cursor) {
      if (visitedCursors.has(cursor)) throw new Error("The category proposal cursor repeated. Refresh and try again.");
      visitedCursors.add(cursor);
    }
  } while (cursor);
  return Array.from(proposals.values());
}

export interface ApiProgressionLevel {
  level: number;
  title: string;
  pointsRequired: number;
  nextLevel: number | null;
  nextLevelPointsRequired: number | null;
  pointsIntoLevel: number;
  pointsToNextLevel: number | null;
  progressPercent: number;
}
export interface ApiProgressionRecord {
  id: string;
  uid?: string;
  pointsDelta?: number;
  event?: string;
  sourceId?: string;
  createdAtMs?: number;
  milestoneId?: string;
  title?: string;
  description?: string;
  threshold?: number;
  earnedAt?: string;
}
export interface ApiMilestoneProgress {
  id: string;
  title: string;
  description: string;
  event: "QUIZZES_COMPLETED" | "QUIZZES_WON";
  threshold: number;
  currentValue: number;
  progressPercent: number;
  earned: boolean;
  earnedAtMs: number | null;
}
export interface ApiMyProgression {
  enabled: boolean;
  totalPoints: number;
  quizzesCompleted: number;
  quizzesWon: number;
  level: ApiProgressionLevel | null;
  milestones: ApiProgressionRecord[];
  milestoneProgress?: ApiMilestoneProgress[];
  ledger: ApiProgressionRecord[];
}
export async function fetchMyProgression(): Promise<ApiMyProgression> {
  return apiRequest<ApiMyProgression>("/v1/progression/me");
}

export interface ApiProgressionRuleset {
  id: string;
  name: string;
  version: string;
  status: "DRAFT" | "ACTIVE" | "ARCHIVED";
  createdAtMs?: number;
}
export async function fetchProgressionRulesets(): Promise<ApiProgressionRuleset[]> {
  return (await apiRequest<{ rulesets: ApiProgressionRuleset[] }>("/v1/progression/admin/rulesets")).rulesets;
}
export async function createProgressionRuleset(input: unknown): Promise<{ id: string; status: string; message: string }> {
  return apiRequest("/v1/progression/admin/rulesets", { method: "POST", body: JSON.stringify(input) });
}
export async function activateProgressionRuleset(rulesetId: string, reason: string): Promise<void> {
  await apiRequest(`/v1/progression/admin/rulesets/${encodeURIComponent(rulesetId)}/activate`, { method: "POST", body: JSON.stringify({ confirm: true, reason }) });
}
export async function disableProgression(reason: string): Promise<void> {
  await apiRequest("/v1/progression/admin/disable", { method: "POST", body: JSON.stringify({ confirm: true, reason }) });
}
export async function processFinalizedQuizProgression(quizId: string): Promise<{ processed: number; alreadyProcessed: number; skipped?: boolean; message: string }> {
  return apiRequest(`/v1/progression/admin/process-quiz/${encodeURIComponent(quizId)}`, { method: "POST", body: "{}" });
}

export async function fetchProgressionAdminStatus(): Promise<{ enabled: boolean; activeRulesetId: string | null }> {
  return apiRequest("/v1/progression/admin/status");
}

export async function enableProgression(reason: string): Promise<void> {
  await apiRequest("/v1/progression/admin/enable", { method: "POST", body: JSON.stringify({ confirm: true, reason }) });
}

export interface ApiProgressionAccount {
  uid: string;
  account: { totalPoints: number; quizzesCompleted: number; quizzesWon: number };
  ledger: Array<{ id: string; pointsDelta: number; event: string; reason?: string; createdAt?: unknown }>;
  milestones: Array<{ id: string; title: string; description: string }>;
}
export async function fetchProgressionAccount(uid: string): Promise<ApiProgressionAccount> {
  return apiRequest(`/v1/progression/admin/accounts/${encodeURIComponent(uid)}`);
}
export async function adjustProgressionPoints(uid: string, pointsDelta: number, reason: string, idempotencyKey: string): Promise<{ message: string; alreadyApplied: boolean }> {
  return apiRequest(`/v1/progression/admin/accounts/${encodeURIComponent(uid)}/adjustments`, {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: JSON.stringify({ pointsDelta, reason }),
  });
}

export async function reverseProgressionAward(entryId: string, reason: string, idempotencyKey: string): Promise<{ sourceEntryId: string; alreadyApplied: boolean; message: string }> {
  return apiRequest(`/v1/progression/admin/ledger/${encodeURIComponent(entryId)}/reversal`, {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: JSON.stringify({ reason }),
  });
}


export interface ApiMasterQuestion {
  id: string; version: number; questionType: "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "TRUE_FALSE";
  stem: string; options: { id: string; text: string }[]; explanation: string;
  difficulty: "FOUNDATIONAL" | "INTERMEDIATE" | "ADVANCED" | "EXPERT";
  taxonomy: { subjectId: string; topicId: string; subtopicId?: string }; tags: string[];
  provenance: { sourceTitle: string; sourceReference?: string; sourceUrl?: string; authorOrPublisher?: string; attributionText?: string; rightsState: string; licenceName?: string; licenceUrl?: string; permissionEvidenceRef?: string };
  reviewState: "APPROVED"; publicationState: "PUBLISHED";
}
export interface ApiQuestionTaxonomyNode {
  id: string; name: string; slug: string; level: "SUBJECT" | "TOPIC" | "SUBTOPIC";
  parentId: string | null; description?: string; active: boolean; sortOrder: number;
  questionCount?: number; createdAtMs?: number; updatedAtMs?: number;
}
export interface ApiQuestionTaxonomyDraft {
  id: string; name: string; slug: string; level: "SUBJECT" | "TOPIC" | "SUBTOPIC";
  parentId: string | null; description: string; active: boolean; sortOrder: number;
}
export async function fetchAdminQuestionTaxonomy(): Promise<ApiQuestionTaxonomyNode[]> {
  return (await apiRequest<{ nodes: ApiQuestionTaxonomyNode[] }>("/v1/question-taxonomy?includeInactive=true")).nodes;
}
export async function createQuestionTaxonomyNode(input: ApiQuestionTaxonomyDraft & { reason: string }): Promise<ApiQuestionTaxonomyNode> {
  return (await apiRequest<{ node: ApiQuestionTaxonomyNode }>("/v1/question-taxonomy", { method: "POST", body: JSON.stringify(input) })).node;
}
export async function updateQuestionTaxonomyNode(id: string, changes: Partial<Pick<ApiQuestionTaxonomyDraft, "name" | "description" | "sortOrder" | "active">>, reason: string): Promise<ApiQuestionTaxonomyNode> {
  return (await apiRequest<{ node: ApiQuestionTaxonomyNode }>("/v1/question-taxonomy/" + encodeURIComponent(id), { method: "PATCH", body: JSON.stringify({ ...changes, reason }) })).node;
}
export async function fetchMasterQuestionTaxonomy(): Promise<ApiQuestionTaxonomyNode[]> {
  return (await apiRequest<{ nodes: ApiQuestionTaxonomyNode[] }>("/v1/master-questions/taxonomy")).nodes;
}

export interface ApiMasterQuestionAdminRow {
  id: string; version: number; stem: string; questionType: "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "TRUE_FALSE";
  difficulty: string; taxonomy: { subjectId: string; topicId: string; subtopicId?: string };
  tags: string[]; provenance: ApiMasterQuestion["provenance"]; reviewState: string;
  publicationState: string; publishedVersion?: number | null; createdBy: string; updatedAtMs: number;
}
export interface ApiMasterQuestionAdminDetail {
  question: ApiMasterQuestionAdminRow & { createdAtMs: number; updatedBy: string };
  version: { questionId: string; version: number; content: Omit<ApiMasterQuestion, "id" | "version" | "provenance" | "reviewState" | "publicationState">; provenance: ApiMasterQuestion["provenance"]; changeSummary: string; createdAtMs: number; createdBy: string };
  reviews: Array<{
    id: string; questionId: string; questionVersion: number; reviewerId: string; decision: string;
    requestedDecision?: string; selectedOptionIds?: string[]; answerVerification?: "MATCH" | "MISMATCH";
    note: string; decidedAtMs: number;
  }>;
  correctOptionIds?: string[];
}
export interface ApiCanonicalQuestionDraft {
  questionType: "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "TRUE_FALSE";
  stem: string; options: Array<{ id: string; text: string }>; explanation: string;
  difficulty: "FOUNDATIONAL" | "INTERMEDIATE" | "ADVANCED" | "EXPERT";
  taxonomy: { subjectId: string; topicId: string; subtopicId?: string };
  tags: string[];
  provenance: ApiMasterQuestion["provenance"];
}
export async function fetchMasterQuestionAdminList(params: { status?: string; q?: string; cursor?: string } = {}): Promise<{ questions: ApiMasterQuestionAdminRow[]; nextCursor: string | null; pageSize: number; scanned: number }> {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => { if (value) query.set(key, value); });
  const encoded = query.toString();
  return apiRequest("/v1/master-questions/admin/list" + (encoded ? "?" + encoded : ""));
}
export async function fetchMasterQuestionAdminDetail(id: string): Promise<ApiMasterQuestionAdminDetail> {
  return apiRequest("/v1/master-questions/" + encodeURIComponent(id) + "/admin-detail");
}
export async function createMasterQuestionDraft(draft: ApiCanonicalQuestionDraft, correctOptionIds: string[], changeSummary: string) {
  return apiRequest<{ question: ApiMasterQuestionAdminRow }>("/v1/master-questions", {
    method: "POST", body: JSON.stringify({ draft, correctOptionIds, changeSummary }),
  });
}
export async function reviseMasterQuestionDraft(id: string, expectedVersion: number, draft: ApiCanonicalQuestionDraft, correctOptionIds: string[], changeSummary: string) {
  return apiRequest<{ question: ApiMasterQuestionAdminRow }>("/v1/master-questions/" + encodeURIComponent(id) + "/revisions", {
    method: "POST", body: JSON.stringify({ expectedVersion, draft, correctOptionIds, changeSummary }),
  });
}
export async function submitMasterQuestionForReview(id: string, expectedVersion: number) {
  return apiRequest("/v1/master-questions/" + encodeURIComponent(id) + "/submit-for-review", {
    method: "POST", body: JSON.stringify({ expectedVersion }),
  });
}
export interface ApiMasterQuestionReviewDecision {
  id: string; questionId: string; questionVersion: number; reviewerId: string;
  decision: "APPROVED" | "REJECTED" | "CHANGES_REQUESTED";
  requestedDecision: "APPROVED" | "REJECTED" | "CHANGES_REQUESTED";
  selectedOptionIds: string[];
  answerVerification: "MATCH" | "MISMATCH";
  note: string; decidedAtMs: number;
}
export async function decideMasterQuestionReview(
  id: string,
  questionVersion: number,
  decision: "APPROVED" | "REJECTED" | "CHANGES_REQUESTED",
  note: string,
  selectedOptionIds: string[],
) {
  return apiRequest<{ decision: ApiMasterQuestionReviewDecision }>("/v1/master-questions/" + encodeURIComponent(id) + "/review", {
    method: "POST", body: JSON.stringify({ questionVersion, decision, note, selectedOptionIds }),
  });
}
export async function publishMasterQuestion(id: string, expectedVersion: number, reason: string) {
  return apiRequest("/v1/master-questions/" + encodeURIComponent(id) + "/publish", {
    method: "POST", body: JSON.stringify({ expectedVersion, reason }),
  });
}
export interface ApiMasterQuestionImportRow {
  rowNumber: number;
  status: "READY" | "INVALID" | "DUPLICATE" | "STAGED" | "STAGING_FAILED";
  stem?: string;
  questionType?: ApiCanonicalQuestionDraft["questionType"];
  options?: ApiCanonicalQuestionDraft["options"];
  explanation?: string;
  difficulty?: ApiCanonicalQuestionDraft["difficulty"];
  taxonomy?: ApiCanonicalQuestionDraft["taxonomy"];
  tags?: string[];
  provenance?: ApiCanonicalQuestionDraft["provenance"];
  draft?: ApiCanonicalQuestionDraft;
  issues: Array<{ path: string; code: string; message: string }>;
  libraryMatches?: {
    exact: Array<{ questionId: string; stem: string; publicationState: string }>;
    possible: Array<{ questionId: string; stem: string; publicationState: string; similarity: number; stemSimilarity: number }>;
  };
  questionId?: string | null;
  stagingError?: { code: string; message: string } | null;
}
export interface ApiMasterQuestionImportPreview {
  batchId: string;
  status: string;
  counts: { total: number; ready: number; invalid: number; duplicate: number; possibleDuplicate: number };
  rows: ApiMasterQuestionImportRow[];
}
export interface ApiMasterQuestionImportBatch {
  id: string;
  sourceName: string;
  status: string;
  counts: { total: number; ready: number; invalid: number; duplicate: number; possibleDuplicate?: number };
  stagingSummary: { staged: number; failed: number; remaining: number };
  createdAtMs?: number | null;
  createdAt?: unknown;
}
export async function previewMasterQuestionCsv(csv: string, sourceName: string): Promise<ApiMasterQuestionImportPreview> {
  return apiRequest("/v1/master-questions/imports/preview?sourceName=" + encodeURIComponent(sourceName), {
    method: "POST", headers: { "Content-Type": "text/csv" }, body: csv,
  });
}
export async function fetchMasterQuestionImportBatches(): Promise<ApiMasterQuestionImportBatch[]> {
  const response = await apiRequest<{ batches: ApiMasterQuestionImportBatch[] }>("/v1/master-questions/imports/admin/list");
  return response.batches;
}
export async function fetchMasterQuestionImportBatch(batchId: string): Promise<ApiMasterQuestionImportPreview & {
  sourceName: string;
  stagingSummary: { staged: number; failed: number; remaining: number };
  rows: ApiMasterQuestionImportRow[];
}> {
  return apiRequest("/v1/master-questions/imports/" + encodeURIComponent(batchId));
}
export interface ApiMasterQuestionStageResult {
  status: string;
  stagingSummary: { staged: number; failed: number; remaining: number; stagedThisRun?: number; failedThisRun?: number };
  rows: Array<{ rowNumber: number; status: string; questionId?: string | null; stagingError?: { code: string; message: string } | null }>;
}
export async function stageMasterQuestionImport(batchId: string): Promise<ApiMasterQuestionStageResult> {
  return apiRequest("/v1/master-questions/imports/" + encodeURIComponent(batchId) + "/stage", {
    method: "POST", body: "{}",
  });
}
export async function searchMasterQuestions(params: {
  q?: string; subjectId?: string; topicId?: string; subtopicId?: string; difficulty?: string;
  questionType?: "SINGLE_CHOICE" | "TRUE_FALSE"; cursor?: string;
} = {}): Promise<{ questions: ApiMasterQuestion[]; pageSize: number; nextCursor: string | null; scanned: number }> {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => { if (value !== undefined && value !== "") query.set(key, String(value)); });
  return apiRequest("/v1/master-questions/search?" + query.toString());
}


export interface ApiRewardReconciliationRow {
  quizId: string; title: string; challengeStatus: string; rewardStatus: string;
  expectedAmountMinor: number | null; currency: string;
  funding: null | { status: string; amountMinor: number | null; currency: string; provider: string; referencePresent: boolean };
  claim: null | { status: string; winnerPresent: boolean };
  refund: null | { status: string; amountMinor: number | null };
  payout: null | { status: string; amountMinor: number | null };
  issues: string[];
}
export interface ApiRewardReconciliationPage {
  rows: ApiRewardReconciliationRow[];
  scanned: number; issueCount: number; cleanCount: number;
  totalsByCurrency: Record<string, { challengeCount: number; expectedAmountMinor: number }>;
  nextCursor: string | null; scope: "CURRENT_PAGE_ONLY"; readOnly: true;
}
export async function fetchAdminRewardReconciliation(cursor?: string | null): Promise<ApiRewardReconciliationPage> {
  const params = new URLSearchParams({ limit: "100" });
  if (cursor) params.set("cursor", cursor);
  return apiRequest<ApiRewardReconciliationPage>(`/v1/admin/reward-reconciliation?${params.toString()}`);
}


export interface ApiCampaignRiskSignal {
  code: string; severity: "HIGH" | "MEDIUM"; explanation: string;
}
export interface ApiCampaignOversightRow {
  quizId: string; title: string; challengeType: "REWARD" | "STANDARD";
  status: string; visibility: string; creatorName: string; creatorId: string;
  reviewerId: string; moderatorId?: string; registeredCount: number; questionCount: number;
  rewardAmountMinor: number | null; currency: string; fundingStatus: string;
  signalCount: number; severity: "HIGH" | "MEDIUM" | "NONE"; signals: ApiCampaignRiskSignal[];
}
export interface ApiCampaignOversightPage {
  rows: ApiCampaignOversightRow[]; scanned: number; flaggedCount: number;
  highSeverityCount: number; mediumSeverityCount: number; cleanCount: number;
  nextCursor: string | null; scope: "CURRENT_PAGE_ONLY";
  policy: "ADVISORY_HUMAN_REVIEW_ONLY";
}
export async function fetchAdminCampaignOversight(cursor?: string | null): Promise<ApiCampaignOversightPage> {
  const params = new URLSearchParams({ limit: "100" });
  if (cursor) params.set("cursor", cursor);
  return apiRequest<ApiCampaignOversightPage>(`/v1/admin/campaign-oversight?${params.toString()}`);
}


export type ApiDisputeType = "RESULT" | "FAIRPLAY" | "REWARD_WINNER" | "PAYOUT" | "REFUND" | "CAMPAIGN";
export interface ApiRewardDispute {
  id: string; quizId: string; quizTitle: string; type: ApiDisputeType; status: string;
  reason: string; submittedBy: string; attemptId: string | null; appealOf: string | null;
  evidenceReferences: string[]; createdAtMs: number;
  decision: null | { outcome: string; note: string; reviewedBy: string; decidedAtMs: number };
}
export interface ApiRewardDisputePage { disputes: ApiRewardDispute[]; scanned: number; nextCursor: string | null; scope: "CURRENT_PAGE_ONLY"; }
export async function submitChallengeDispute(input: {
  quizId: string; type: ApiDisputeType; reason: string; attemptId?: string;
  evidenceReferences?: string[]; appealOf?: string;
}): Promise<{ dispute: { id: string; quizId: string; type: ApiDisputeType; status: string }; message: string }> {
  const { quizId, ...body } = input;
  return apiRequest(`/v1/quizzes/${encodeURIComponent(quizId)}/disputes`, { method: "POST", body: JSON.stringify(body) });
}
export interface ApiMyChallengeDispute {
  id: string; quizId: string; type: ApiDisputeType; status: string; reason: string;
  appealOf: string | null; appealSubmittedAtMs: number | null; createdAtMs: number;
  evidenceReferences: string[];
  decision: null | { outcome: string; note: string; decidedAtMs: number };
}
export async function fetchMyChallengeDisputes(quizId: string): Promise<ApiMyChallengeDispute[]> {
  return (await apiRequest<{ disputes: ApiMyChallengeDispute[] }>(`/v1/quizzes/${encodeURIComponent(quizId)}/disputes/mine`)).disputes;
}
export async function fetchAdminRewardDisputes(cursor?: string | null): Promise<ApiRewardDisputePage> {
  const params = new URLSearchParams({ limit: "50" });
  if (cursor) params.set("cursor", cursor);
  return apiRequest<ApiRewardDisputePage>(`/v1/admin/disputes?${params.toString()}`);
}
export async function decideAdminRewardDispute(id: string, outcome: "UPHELD" | "OVERTURNED" | "DISMISSED", note: string): Promise<{ message: string }> {
  return apiRequest(`/v1/admin/disputes/${encodeURIComponent(id)}/decision`, {
    method: "PATCH", body: JSON.stringify({ outcome, note }),
  });
}

export interface ApiRewardObligation {
  quizId: string; title: string; kind: "PAYOUT" | "REFUND"; status: string;
  amountMinor: number; currency: string; providerReferencePresent: boolean;
  updatedAtMs: number | null; ageHours: number | null;
  attention: "RECONCILIATION_REQUIRED" | "OLDER_THAN_24_HOURS" | "FOLLOW_UP"; guidance: string;
}
export interface ApiRewardObligationsPage {
  rows: ApiRewardObligation[]; scanned: number; reconciliationCount: number;
  olderThan24HoursCount: number; followUpCount: number; nextCursor: string | null;
  scope: "CURRENT_PAGE_ONLY"; slaPolicy: string;
}
export async function fetchAdminRewardObligations(cursor?: string | null): Promise<ApiRewardObligationsPage> {
  const params = new URLSearchParams({ limit: "100" });
  if (cursor) params.set("cursor", cursor);
  return apiRequest<ApiRewardObligationsPage>(`/v1/admin/reward-obligations?${params.toString()}`);
}

export interface ApiAdminAuditPage {
  entries: AuditLogEntry[]; scanned: number; nextCursor: string | null; scope: "CURRENT_PAGE_ONLY";
}
export async function fetchAdminAuditHistoryPage(params: {
  q?: string; action?: string; actorId?: string; targetId?: string; cursor?: string | null;
} = {}): Promise<ApiAdminAuditPage> {
  const query = new URLSearchParams({ limit: "50" });
  Object.entries(params).forEach(([key, value]) => { if (value) query.set(key, value); });
  return apiRequest<ApiAdminAuditPage>(`/v1/admin/audit-history?${query.toString()}`);
}

export type ApiDiagnosticSignalStatus = "HEALTHY" | "ATTENTION" | "CRITICAL" | "UNAVAILABLE";

export interface ApiOperationalSignal {
  id: string;
  label: string;
  status: ApiDiagnosticSignalStatus;
  count: number;
  oldestAgeMinutes: number | null;
  sampleIds: string[];
  errorCode: string | null;
  recoveryGuidance: string;
}

export interface ApiOperationsDiagnostics {
  generatedAtMs: number;
  readOnly: true;
  piiRedacted: true;
  liveMoneyEnabled: false;
  datastoreAuthority: "FIRESTORE";
  scope: "BOUNDED_RECENT_SAMPLE";
  sampleLimitPerCollection: number;
  overallStatus: ApiDiagnosticSignalStatus;
  signals: {
    pendingFinalizations: ApiOperationalSignal;
    expiredLeases: ApiOperationalSignal;
    failedAttempts: ApiOperationalSignal;
    fundingBacklog: ApiOperationalSignal;
    payoutAndRefundBacklog: ApiOperationalSignal;
    unknownProviderOutcomes: ApiOperationalSignal;
    deferredEvents: ApiOperationalSignal;
    unresolvedFairPlayCases: ApiOperationalSignal;
    failedNotificationDelivery: ApiOperationalSignal;
    backgroundOperationStatus: ApiOperationalSignal;
  };
}

export async function fetchOperationsDiagnostics(): Promise<ApiOperationsDiagnostics> {
  return apiRequest<ApiOperationsDiagnostics>("/v1/admin/operations/diagnostics");
}


export type AdminTrashKind = "challenges" | "questions" | "courses" | "lessons" | "taxonomy";
export type AdminTrashItem = { id: string; kind: AdminTrashKind; parentId?: string; title: string; deletedAtMs: number; deletedBy?: string | null; deleteReason?: string; previousStatus?: string | null };
export async function fetchAdminContentTrash() {
  return apiRequest<{ items: AdminTrashItem[]; count: number }>("/v1/admin/content-trash?limit=100");
}
export async function softDeleteAdminContent(kind: AdminTrashKind, id: string, reason: string, parentId?: string) {
  return apiRequest<{ deleted: boolean; kind: AdminTrashKind; id: string }>(`/v1/admin/content-trash/${kind}/${encodeURIComponent(id)}`, { method: "POST", body: JSON.stringify({ reason, ...(parentId ? { parentId } : {}) }) });
}
export async function restoreAdminContent(item: AdminTrashItem, reason: string) {
  return apiRequest<{ restored: boolean; kind: AdminTrashKind; id: string }>(`/v1/admin/content-trash/${item.kind}/${encodeURIComponent(item.id)}/restore`, { method: "POST", body: JSON.stringify({ reason, ...(item.parentId ? { parentId: item.parentId } : {}) }) });
}
