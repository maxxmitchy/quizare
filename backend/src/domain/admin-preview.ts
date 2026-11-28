export interface AdminPreviewIdentity {
  admin?: boolean;
  roles?: string[];
}

/** Only trusted Firebase custom claims grant administrator preview access. */
export function hasAdminPreviewAccess(identity: AdminPreviewIdentity | undefined): boolean {
  return identity?.admin === true || (Array.isArray(identity?.roles) && identity.roles.includes("ADMIN"));
}

export function isAdminPreviewAttemptId(attemptId: string): boolean {
  return attemptId.startsWith("preview_att_");
}

export function attemptCollectionName(attemptId: string): "quiz_preview_attempts" | "quiz_attempts" {
  return isAdminPreviewAttemptId(attemptId) ? "quiz_preview_attempts" : "quiz_attempts";
}
