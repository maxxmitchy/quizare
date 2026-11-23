import { auth } from "./firebase";
import type { QuestionFlag, Quiz, QuizAnswerKey, QuizQuestionPublic, QuizRegistration, UserProfile } from "../types/domain";

const API_BASE = (import.meta.env.VITE_QUIZARE_API_URL as string | undefined)?.replace(/\/$/, "");

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!API_BASE) throw new Error("The trusted QUIZARE API is not configured. Set VITE_QUIZARE_API_URL before using production workflows.");
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in with a QUIZARE account to continue.");
  const token = await user.getIdToken();
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const payload = await response.json().catch(() => ({})) as {
    error?: { message?: string };
    message?: string;
  };
  if (!response.ok) throw new Error(payload.error?.message || payload.message || `Request failed (${response.status}).`);
  return payload as T;
}

export interface ApiMemberProfile {
  uid: string;
  displayName: string;
  handle: string;
  bio: string;
  email: string | null;
  emailVerified: boolean;
  roles: UserProfile["roles"];
  quizzesPlayed: number;
  quizzesWon: number;
  totalEarningsMinor?: number;
  suspended?: boolean;
}

export async function fetchMyProfile(): Promise<ApiMemberProfile> {
  return apiRequest<ApiMemberProfile>("/v1/me/profile");
}

export async function updateMyProfile(input: {
  displayName: string;
  handle: string;
  bio: string;
}): Promise<ApiMemberProfile> {
  return apiRequest<ApiMemberProfile>("/v1/me/profile", {
    method: "PATCH",
    body: JSON.stringify(input),
  });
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
  const result = await apiRequest<{ registrations: QuizRegistration[] }>("/v1/registrations/mine");
  return result.registrations;
}

export interface ApiQuizWorkspace {
  quizzes: Quiz[];
  questionsByQuiz: Record<string, QuizQuestionPublic[]>;
  answerKeysByQuiz: Record<string, QuizAnswerKey[]>;
  inviteCodesByQuiz: Record<string, string>;
}

export async function fetchMyQuizWorkspace(): Promise<ApiQuizWorkspace> {
  return apiRequest<ApiQuizWorkspace>("/v1/quizzes/mine");
}

export async function fetchEligibleMembers(): Promise<Pick<UserProfile, "uid" | "displayName" | "handle">[]> {
  const result = await apiRequest<{ users: Pick<UserProfile, "uid" | "displayName" | "handle">[] }>("/v1/users/eligible");
  return result.users;
}

export async function createQuizThroughApi(params: {
  quiz: Omit<Quiz, "id" | "registeredCount" | "reviewerApproved" | "moderatorApproved" | "questionFlags" | "createdAtMs" | "updatedAtMs">;
  questions: QuizQuestionPublic[];
  answerKeys: QuizAnswerKey[];
  submitImmediately: boolean;
}): Promise<{ quiz: Quiz; message: string }> {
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
  return apiRequest<{ quiz: Quiz; message: string }>("/v1/quizzes", {
    method: "POST",
    body: JSON.stringify({
      ...params.quiz,
      questions,
      submitImmediately: params.submitImmediately,
    }),
  });
}

export async function submitQuizForReview(quizId: string): Promise<{ message: string }> {
  return apiRequest(`/v1/quizzes/${encodeURIComponent(quizId)}/submit`, { method: "POST", body: "{}" });
}

export async function submitQuizReview(params: {
  quizId: string;
  decision: "APPROVED" | "CHANGES_REQUESTED";
  note: string;
  flags: QuestionFlag[];
}): Promise<{ message: string }> {
  return apiRequest(`/v1/quizzes/${encodeURIComponent(params.quizId)}/review`, {
    method: "POST",
    body: JSON.stringify({ decision: params.decision, note: params.note, flags: params.flags }),
  });
}

export async function submitQuizModeration(params: {
  quizId: string;
  decision: "APPROVED" | "REJECTED" | "SUSPENDED" | "ESCALATED";
  note: string;
}): Promise<{ message: string }> {
  return apiRequest(`/v1/quizzes/${encodeURIComponent(params.quizId)}/moderation`, {
    method: "POST",
    body: JSON.stringify({ decision: params.decision, note: params.note }),
  });
}
