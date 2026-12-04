export type CommunityVisibility = "members" | "private";
export type CommunityPostStatus = "draft" | "pending_review" | "published" | "hidden" | "withdrawn";
export type CommunityCommentStatus = "pending_review" | "published" | "hidden" | "withdrawn";
export type CommunityReportReason = "spam" | "harassment" | "misinformation" | "privacy" | "other";
export type CommunityTargetType = "post" | "comment";
export type CommunityModerationAction = "approve" | "hide" | "restore";
export type CommunityReportDecision = "dismiss" | "action_taken";

export interface CommunityPostInput { title: string; body: string; visibility: CommunityVisibility; tags: string[]; }
export interface CommunityCommentInput { body: string; }
export interface CommunityReportInput { targetType: CommunityTargetType; targetId: string; reason: CommunityReportReason; details: string; }
export interface CommunityPost {
  id: string; ownerUid: string; authorHandle: string; authorDisplayName: string;
  title: string; body: string; visibility: CommunityVisibility; tags: string[];
  status: CommunityPostStatus; createdAtMs: number; updatedAtMs: number;
  moderation: { actorUid: string; action: CommunityModerationAction; reason: string; decidedAtMs: number } | null;
}
export type CommunityPostPublic = Omit<CommunityPost, "ownerUid" | "moderation">;
export interface CommunityComment {
  id: string; postId: string; ownerUid: string; authorHandle: string; authorDisplayName: string;
  body: string; status: CommunityCommentStatus; createdAtMs: number; updatedAtMs: number;
  moderation: { actorUid: string; action: CommunityModerationAction; reason: string; decidedAtMs: number } | null;
}
export type CommunityCommentPublic = Omit<CommunityComment, "ownerUid" | "moderation"> & { isOwn: boolean };
export interface CommunityReport {
  id: string; reporterUid: string; targetType: CommunityTargetType; targetId: string; postId: string;
  reason: CommunityReportReason; details: string; status: "open" | "resolved";
  createdAtMs: number; updatedAtMs: number;
  resolution: { actorUid: string; decision: CommunityReportDecision; note: string; decidedAtMs: number } | null;
}
export interface CommunityModerationEvent {
  id: string; actorUid: string; targetType: CommunityTargetType | "report";
  targetId: string; postId: string; action: string; reason: string; createdAtMs: number;
}
export type CommunityValidation<T> = { ok: true; value: T } | { ok: false; message: string };
const record = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

export function validateCommunityPostInput(value: unknown): CommunityValidation<CommunityPostInput> {
  if (!record(value) || Object.keys(value).some((key) => !["title", "body", "visibility", "tags"].includes(key)) ||
      !["title", "body", "visibility", "tags"].every((key) => Object.hasOwn(value, key))) return { ok: false, message: "Provide a title, discussion, visibility and tags." };
  if (typeof value.title !== "string" || value.title.trim().length < 8 || value.title.trim().length > 120) return { ok: false, message: "The discussion title must contain 8 to 120 characters." };
  if (typeof value.body !== "string" || value.body.trim().length < 20 || value.body.trim().length > 5_000) return { ok: false, message: "The discussion must contain 20 to 5,000 characters." };
  if (value.visibility !== "members" && value.visibility !== "private") return { ok: false, message: "Choose member-visible or private visibility." };
  if (!Array.isArray(value.tags) || value.tags.length > 4 || value.tags.some((tag) => typeof tag !== "string" || !/^[a-z0-9-]{2,24}$/.test(tag))) return { ok: false, message: "Use up to four short lowercase topic tags." };
  return { ok: true, value: { title: value.title.trim(), body: value.body.trim(), visibility: value.visibility, tags: [...new Set(value.tags as string[])] } };
}

export function validateCommunityCommentInput(value: unknown): CommunityValidation<CommunityCommentInput> {
  if (!record(value) || Object.keys(value).some((key) => key !== "body") || typeof value.body !== "string" || value.body.trim().length < 2 || value.body.trim().length > 2_000) {
    return { ok: false, message: "A comment must contain between 2 and 2,000 characters." };
  }
  return { ok: true, value: { body: value.body.trim() } };
}

export function validateCommunityReportInput(value: unknown): CommunityValidation<CommunityReportInput> {
  if (!record(value) || Object.keys(value).some((key) => !["targetType", "targetId", "reason", "details"].includes(key)) ||
      !["targetType", "targetId", "reason", "details"].every((key) => Object.hasOwn(value, key))) return { ok: false, message: "A report target, reason and details are required." };
  if (value.targetType !== "post" && value.targetType !== "comment") return { ok: false, message: "Choose a valid report target." };
  if (typeof value.targetId !== "string" || !/^[A-Za-z0-9_-]{10,128}$/.test(value.targetId)) return { ok: false, message: "The report target is invalid." };
  if (!["spam", "harassment", "misinformation", "privacy", "other"].includes(String(value.reason))) return { ok: false, message: "Choose a report reason." };
  if (typeof value.details !== "string" || value.details.trim().length > 500) return { ok: false, message: "Report details must be 500 characters or fewer." };
  return { ok: true, value: { targetType: value.targetType, targetId: value.targetId, reason: value.reason as CommunityReportReason, details: value.details.trim() } };
}
