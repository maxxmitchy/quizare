import { auth, quizareApiBaseUrl } from "./firebase";

const API_BASE = quizareApiBaseUrl;
export class LearningApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) { super(message); this.name = "LearningApiError"; }
}
async function request<T>(path: string, init: RequestInit = {}, retryTransient = false, allowAnonymous = false): Promise<T> {
  const signal = init.signal;
  if (signal?.aborted) throw new DOMException("The learning request was cancelled.", "AbortError");
  const user = auth.currentUser;
  if (!user && !allowAnonymous) throw new Error("Sign in to access your saved learning progress.");
  const token = user ? await user.getIdToken() : null;
  if (signal?.aborted) throw new DOMException("The learning request was cancelled.", "AbortError");
  const method = (init.method ?? "GET").toUpperCase();
  const canRetry = method === "GET" || retryTransient;
  let response: Response | undefined;
  for (let attempt = 0; attempt < (canRetry ? 2 : 1); attempt += 1) {
    try {
      response = await fetch(`${API_BASE}${path}`, { ...init, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), "Content-Type": "application/json", ...(init.headers ?? {}) } });
    } catch (error) {
      if (signal?.aborted || (error instanceof DOMException && error.name === "AbortError")) throw error;
      if (attempt + 1 < (canRetry ? 2 : 1)) continue;
      throw new Error("The learning service could not be reached. Check your connection and try again.");
    }
    if (![502, 503, 504].includes(response.status) || attempt + 1 >= (canRetry ? 2 : 1)) break;
  }
  if (!response) throw new Error("The learning service could not be reached. Check your connection and try again.");
  const payload = await response.json().catch(() => ({})) as { error?: { message?: string; code?: string }; [key: string]: unknown };
  if (signal?.aborted) throw new DOMException("The learning request was cancelled.", "AbortError");
  if (!response.ok) throw new LearningApiError(payload.error?.message || `Request failed (${response.status}).`, response.status, payload.error?.code);
  return payload as T;
}
export type LearningProgressStatus = "not_started" | "in_progress" | "completed";
export interface LearningLesson {
  id: string; title: string; summary: string; estimatedMinutes: number; objective: string;
  sections: Array<{ id?: string; heading: string; body: string; takeaways: string[]; images?: Array<{ url: string; alt: string; caption?: string }>; links?: Array<{ id: string; label: string; targetType: "course" | "lesson" | "slide" | "external"; courseId?: string; lessonId?: string; slideId?: string; url?: string }> }>;
  exercise: { prompt: string; deliverable: string };
  progress: LearningProgressStatus; startedAtMs: number | null; completedAtMs: number | null; currentSlideIndex: number; locked?: boolean;
}
export interface LearningPath { pathVersion: number; lessons: LearningLesson[]; summary: { total: number; completed: number; inProgress: number }; }
export interface LearningCourseSummary {
  id: string; title: string; summary: string; audience: string; outcomes: string[];
  level: "introductory" | "intermediate" | "advanced"; estimatedMinutes: number; topicIds: string[]; skillIds: string[];
  prerequisiteCourseIds: string[]; relatedCourseIds: string[]; version: number; moduleCount: number; lessonCount: number;
  modules?: Array<{ id: string; title: string; purpose: string; lessonIds: string[]; lessons?: LearningLesson[] }>;
  progress: { totalLessons: number; completedLessons: number; inProgressLessons: number; percentComplete: number; nextLessonId: string | null };
}
export interface LearningCatalog { schemaVersion: number; courses: LearningCourseSummary[]; lessons?: LearningLesson[]; standaloneLessons?: LearningLesson[]; archivedLessonIds?: string[]; summary: { publishedCourses: number; totalLessons: number; completedLessons: number }; }
export type LearningCourseDetail = Omit<LearningCourseSummary, "moduleCount" | "lessonCount">;
export interface LearningCourseModule { id: string; title: string; purpose: string; lessonIds: string[]; lessons: LearningLesson[]; }
export interface LearningTaxonomyNode {
  id: string; name: string; level: "SUBJECT" | "TOPIC" | "SUBTOPIC";
  parentId: string | null; description?: string; sortOrder: number; questionCount?: number;
}
export async function fetchLearningTaxonomy(signal?: AbortSignal): Promise<LearningTaxonomyNode[]> {
  const response = await request<{ nodes: LearningTaxonomyNode[] }>("/v1/learn/taxonomy", { signal }, false, true);
  return response.nodes;
}
export async function createLearningTopic(input: { name: string; parentId: string }): Promise<LearningTaxonomyNode> {
  const response = await request<{ node: LearningTaxonomyNode }>("/v1/question-taxonomy/topics", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return response.node;
}
export async function fetchLearningCatalog(courseIds: readonly string[] = [], lessonIds: readonly string[] = [], signal?: AbortSignal): Promise<LearningCatalog> {
  const params = new URLSearchParams();
  if (courseIds.length) params.set("courseIds", [...new Set(courseIds)].join(","));
  if (lessonIds.length) params.set("lessonIds", [...new Set(lessonIds)].join(","));
  const query = params.toString();
  return request<LearningCatalog>(`/v1/learn/catalog${query ? `?${query}` : ""}`, { signal }, false, true);
}
export async function fetchLearningPath(): Promise<LearningPath> { return request<LearningPath>("/v1/learn/path"); }
export async function fetchLatestLearningResume(signal?: AbortSignal): Promise<LearningLesson | null> {
  return (await request<{ lesson: LearningLesson | null }>("/v1/learn/dashboard", { signal })).lesson;
}
export async function fetchLearningCourse(courseId: string, signal?: AbortSignal): Promise<{ schemaVersion: number; course: LearningCourseDetail; modules: LearningCourseModule[] }> {
  return request<{ schemaVersion: number; course: LearningCourseDetail; modules: LearningCourseModule[] }>(`/v1/learn/courses/${encodeURIComponent(courseId)}`, { signal }, false, true);
}
export async function fetchLearningLesson(lessonId: string): Promise<LearningLesson> { return (await request<{ lesson: LearningLesson }>(`/v1/learn/lessons/${encodeURIComponent(lessonId)}`, {}, false, true)).lesson; }
export async function startLearningLesson(lessonId: string): Promise<LearningLesson> {
  return (await request<{ lesson: LearningLesson }>(`/v1/learn/lessons/${encodeURIComponent(lessonId)}/start`, { method: "POST", body: "{}" }, true)).lesson;
}
export async function saveLearningLessonSlide(lessonId: string, currentSlideIndex: number): Promise<LearningLesson> {
  return (await request<{ lesson: LearningLesson }>(`/v1/learn/lessons/${encodeURIComponent(lessonId)}/slide`, { method: "POST", body: JSON.stringify({ currentSlideIndex }) }, true)).lesson;
}
export async function completeLearningLesson(lessonId: string): Promise<LearningLesson> {
  return (await request<{ lesson: LearningLesson }>(`/v1/learn/lessons/${encodeURIComponent(lessonId)}/complete`, { method: "POST", body: "{}" }, true)).lesson;
}

export async function submitLearningLessonFeedback(lessonId: string, rating: "helpful" | "not_helpful", comment = ""): Promise<{ message: string }> {
  return request<{ message: string }>(`/v1/learn/lessons/${encodeURIComponent(lessonId)}/feedback`, { method: "POST", body: JSON.stringify({ rating, comment }) });
}

export interface LearningPracticeQuestion {
  index: number; id: string; version: number;
  questionType: "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "TRUE_FALSE";
  stem: string; options: Array<{ id: string; text: string }>;
  difficulty: string; taxonomy: { subjectId: string; topicId: string; subtopicId?: string }; tags: string[];
}
export interface LearningPracticeSession {
  id: string; topicId: string; topicName: string; mode: "PRACTICE" | "MOCK";
  status: "IN_PROGRESS" | "COMPLETED" | "EXPIRED"; questionCount: number; correctCount: number;
  answeredCount: number; createdAtMs: number; expiresAtMs: number | null; questions: LearningPracticeQuestion[];
}
export interface LearningPracticeResult {
  correct: boolean; explanation: string; correctOptionIds: string[];
  answeredCount: number; questionCount: number; correctCount: number;
  status: "IN_PROGRESS" | "COMPLETED";
}
export interface LearningPracticeSummary {
  sessions: Array<{ id: string; topicId: string; topicName: string; mode: "PRACTICE" | "MOCK"; status: string; questionCount: number; answeredCount: number; correctCount: number; createdAtMs: number; completedAtMs: number | null; expiresAtMs: number | null }>;
  summary: { completedSessions: number; answered: number; correct: number; accuracyPercent: number };
  topics: Array<{ topicId: string; topicName: string; answered: number; correct: number; sessions: number; accuracyPercent: number }>;
}
export async function startLearningPracticeSession(topicId: string, mode: "PRACTICE" | "MOCK" = "PRACTICE", questionCount = 10): Promise<LearningPracticeSession> {
  const response = await request<{ session: LearningPracticeSession }>("/v1/learn/practice/sessions", {
    method: "POST", body: JSON.stringify({ topicId, mode, questionCount }),
  });
  return response.session;
}
export async function submitLearningPracticeAnswer(sessionId: string, questionIndex: number, selectedOptionIds: string[]): Promise<LearningPracticeResult> {
  const response = await request<{ result: LearningPracticeResult }>(`/v1/learn/practice/sessions/${encodeURIComponent(sessionId)}/answers`, {
    method: "POST", body: JSON.stringify({ questionIndex, selectedOptionIds }),
  });
  return response.result;
}
export async function fetchLearningPracticeSummary(signal?: AbortSignal): Promise<LearningPracticeSummary> {
  const sessions = new Map<string, LearningPracticeSummary["sessions"][number]>();
  const visitedCursors = new Set<string>();
  let cursor: string | null = null;
  do {
    const params = new URLSearchParams({ limit: "50" });
    if (cursor) params.set("cursor", cursor);
    const page = await request<{ sessions: LearningPracticeSummary["sessions"]; nextCursor: string | null }>(
      `/v1/learn/practice/sessions?${params.toString()}`, { signal },
    );
    if (!Array.isArray(page.sessions) || !(page.nextCursor === null || typeof page.nextCursor === "string")) {
      throw new Error("Your practice history could not be loaded completely. Refresh and try again.");
    }
    page.sessions.forEach((session) => sessions.set(session.id, session));
    cursor = page.nextCursor;
    if (cursor) {
      if (visitedCursors.has(cursor)) throw new Error("The practice history cursor repeated. Refresh and try again.");
      visitedCursors.add(cursor);
    }
  } while (cursor);

  const allSessions = Array.from(sessions.values()).sort((a, b) =>
    b.createdAtMs - a.createdAtMs || b.id.localeCompare(a.id));
  const completed = allSessions.filter((item) => item.status === "COMPLETED");
  const answered = completed.reduce((total, item) => total + item.answeredCount, 0);
  const correct = completed.reduce((total, item) => total + item.correctCount, 0);
  const byTopic = new Map<string, { topicId: string; topicName: string; answered: number; correct: number; sessions: number }>();
  for (const item of completed) {
    const entry = byTopic.get(item.topicId) ?? { topicId: item.topicId, topicName: item.topicName, answered: 0, correct: 0, sessions: 0 };
    entry.answered += item.answeredCount;
    entry.correct += item.correctCount;
    entry.sessions += 1;
    byTopic.set(item.topicId, entry);
  }
  return {
    sessions: allSessions,
    summary: { completedSessions: completed.length, answered, correct, accuracyPercent: answered ? Math.round(correct / answered * 100) : 0 },
    topics: [...byTopic.values()].map((item) => ({
      ...item, accuracyPercent: item.answered ? Math.round(item.correct / item.answered * 100) : 0,
    })),
  };
}

export interface LearningMistake {
  id: string; topicId: string; topicName: string;
  question: LearningPracticeQuestion; selectedOptionIds: string[];
  correctOptionIds: string[]; explanation: string; createdAtMs: number;
}
export async function startLearningMistakeReviewSession(): Promise<LearningPracticeSession> {
  const response = await request<{ session: LearningPracticeSession }>("/v1/learn/practice/mistakes/retry", {
    method: "POST", body: "{}",
  });
  return response.session;
}
export async function fetchLearningMistakes(signal?: AbortSignal): Promise<LearningMistake[]> {
  const mistakes = new Map<string, LearningMistake>();
  const visitedCursors = new Set<string>();
  let cursor: string | null = null;
  do {
    const params = new URLSearchParams({ limit: "50" });
    if (cursor) params.set("cursor", cursor);
    const page = await request<{ mistakes: LearningMistake[]; nextCursor: string | null }>(
      `/v1/learn/practice/mistakes?${params.toString()}`, { signal },
    );
    if (!Array.isArray(page.mistakes) || !(page.nextCursor === null || typeof page.nextCursor === "string")) {
      throw new Error("Your saved mistakes could not be loaded completely. Refresh and try again.");
    }
    page.mistakes.forEach((mistake) => mistakes.set(mistake.id, mistake));
    cursor = page.nextCursor;
    if (cursor) {
      if (visitedCursors.has(cursor)) throw new Error("The saved mistakes cursor repeated. Refresh and try again.");
      visitedCursors.add(cursor);
    }
  } while (cursor);
  return Array.from(mistakes.values()).sort((a, b) =>
    b.createdAtMs - a.createdAtMs || b.id.localeCompare(a.id));
}
export async function markLearningMistakeReviewed(mistakeId: string): Promise<void> {
  await request<{ reviewed: boolean }>(`/v1/learn/practice/mistakes/${encodeURIComponent(mistakeId)}/reviewed`, { method: "POST", body: "{}" });
}
