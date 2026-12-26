export interface AdminPreviewIdentity {
  admin?: boolean;
  roles?: string[];
}

/** Only trusted Firebase custom claims grant administrator preview access. */
export function hasAdminPreviewAccess<T extends object>(identity: T | undefined): boolean {
  const claims = identity as (AdminPreviewIdentity & { admin?: unknown; roles?: unknown }) | undefined;
  return claims?.admin === true || (Array.isArray(claims?.roles) && claims.roles.includes("ADMIN"));
}

export function isAdminPreviewAttemptId(attemptId: string): boolean {
  return attemptId.startsWith("preview_att_");
}

export function attemptCollectionName(attemptId: string): "quiz_preview_attempts" | "quiz_attempts" {
  return isAdminPreviewAttemptId(attemptId) ? "quiz_preview_attempts" : "quiz_attempts";
}

export function answerCollectionName(isAdminPreview: boolean): "quiz_preview_answers" | "quiz_answers" {
  return isAdminPreview ? "quiz_preview_answers" : "quiz_answers";
}
