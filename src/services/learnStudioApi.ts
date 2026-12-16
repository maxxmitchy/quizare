import { auth, quizareApiBaseUrl } from "./firebase";

const API_BASE = quizareApiBaseUrl;
async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in with an administrator account to use Learn Studio.");
  const token = await user.getIdToken();
  const response = await fetch(API_BASE + path, { ...init, headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", ...(init.headers ?? {}) } });
  const payload = await response.json().catch(() => ({})) as { error?: { message?: string }; [key: string]: unknown };
  if (!response.ok) throw new Error(payload.error?.message || "Learn Studio request failed (" + response.status + ").");
  return payload as T;
}
export type StudioStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";
export type StudioLink = { id?: string; label: string; targetType: "course" | "lesson" | "slide" | "external"; courseId?: string; lessonId?: string; slideId?: string; url?: string };
export type StudioSlide = { id?: string; heading: string; body: string; takeaways: string[]; images: Array<{ assetId?: string; storagePath?: string; provider?: "R2"; url: string; alt: string; caption?: string }>; links: StudioLink[] };
export type StudioLesson = { id: string; title: string; summary: string; objective: string; estimatedMinutes: number; slides: StudioSlide[]; exercise: { prompt: string; deliverable: string }; status: StudioStatus; version: number; createdAtMs: number; updatedAtMs: number };
export type StudioModule = { id?: string; title: string; purpose: string; lessonIds: string[] };
export type StudioCourse = { id: string; title: string; summary: string; audience: string; level: "introductory" | "intermediate" | "advanced"; estimatedMinutes: number; outcomes: string[]; topicIds: string[]; skillIds: string[]; modules: StudioModule[]; status: StudioStatus; version: number; createdAtMs: number; updatedAtMs: number };
export async function fetchLearnStudioContent(kind: "courses" | "lessons", cursor?: string | null, limit = 40) {
  const params = new URLSearchParams({ kind, limit: String(limit) });
  if (cursor) params.set("cursor", cursor);
  return request<{ kind: typeof kind; items: Array<StudioCourse | StudioLesson>; nextCursor: string | null; hasMore: boolean }>(`/v1/admin/learn/content?${params.toString()}`);
}
export async function createStudioLesson(data: Omit<StudioLesson, "id" | "status" | "version" | "createdAtMs" | "updatedAtMs">) { return request<{ lesson: StudioLesson }>("/v1/admin/learn/lessons", { method: "POST", body: JSON.stringify(data) }); }
export async function updateStudioLesson(id: string, expectedVersion: number, data: Omit<StudioLesson, "id" | "status" | "version" | "createdAtMs" | "updatedAtMs">) { return request<{ content: StudioLesson }>("/v1/admin/learn/lessons/" + encodeURIComponent(id), { method: "PATCH", body: JSON.stringify({ ...data, expectedVersion }) }); }
export async function createStudioCourse(data: Omit<StudioCourse, "id" | "status" | "version" | "createdAtMs" | "updatedAtMs">) { return request<{ course: StudioCourse }>("/v1/admin/learn/courses", { method: "POST", body: JSON.stringify(data) }); }
export async function updateStudioCourse(id: string, expectedVersion: number, data: Omit<StudioCourse, "id" | "status" | "version" | "createdAtMs" | "updatedAtMs">) { return request<{ content: StudioCourse }>("/v1/admin/learn/courses/" + encodeURIComponent(id), { method: "PATCH", body: JSON.stringify({ ...data, expectedVersion }) }); }
export async function publishStudioLesson(id: string, expectedVersion: number) { return request<{ lesson: StudioLesson }>("/v1/admin/learn/lessons/" + encodeURIComponent(id) + "/publish", { method: "POST", body: JSON.stringify({ expectedVersion }) }); }
export async function publishStudioCourse(id: string, expectedVersion: number) { return request<{ course: StudioCourse }>("/v1/admin/learn/courses/" + encodeURIComponent(id) + "/publish", { method: "POST", body: JSON.stringify({ expectedVersion }) }); }
export async function archiveStudioContent(kind: "courses" | "lessons", id: string, expectedVersion: number) { return request<{ content: StudioCourse | StudioLesson }>("/v1/admin/learn/" + kind + "/" + encodeURIComponent(id) + "/archive", { method: "POST", body: JSON.stringify({ expectedVersion }) }); }

export async function importLegacyLearnContent() { return request<{ importedCourses: number; importedLessons: number; message: string }>("/v1/admin/learn/import-legacy", { method: "POST", body: "{}" }); }
export async function duplicateStudioContent(kind: "courses" | "lessons", id: string) {
  return request<{ course?: StudioCourse; lesson?: StudioLesson }>("/v1/admin/learn/" + kind + "/" + encodeURIComponent(id) + "/duplicate", { method: "POST", body: "{}" });
}

export type LearnAsset = { id: string; provider: "R2"; storagePath: string; downloadUrl: string; contentType: string; sizeBytes: number; fileName: string; createdAtMs: number };
export type LearnAssetUpload = { assetId: string; storagePath: string; uploadUrl: string; headers: Record<string, string>; expiresAtMs: number };
export async function beginLearnAssetUpload(input: { contentType: string; sizeBytes: number; fileName: string }) {
  return request<{ upload: LearnAssetUpload }>("/v1/admin/learn/assets/upload-url", { method: "POST", body: JSON.stringify(input) });
}
export async function completeLearnAssetUpload(assetId: string) {
  return request<{ asset: LearnAsset }>("/v1/admin/learn/assets/" + encodeURIComponent(assetId) + "/complete", { method: "POST", body: "{}" });
}
export async function cancelLearnAssetUpload(assetId: string) {
  return request<void>("/v1/admin/learn/assets/" + encodeURIComponent(assetId) + "/upload", { method: "DELETE" });
}
