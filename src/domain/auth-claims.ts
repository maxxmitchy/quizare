import type { Quiz, UserRole } from "../types/domain";

const VALID_ROLES: ReadonlySet<UserRole> = new Set([
  "PARTICIPANT",
  "CREATOR",
  "REVIEWER",
  "MODERATOR",
  "ADMIN",
]);

export function extractTrustedRolesFromClaims(
  claims: Record<string, unknown> | null | undefined,
): UserRole[] {
  const roles = new Set<UserRole>(["PARTICIPANT", "CREATOR"]);
  if (!claims || typeof claims !== "object") {
    return Array.from(roles);
  }
  if (Array.isArray(claims.roles)) {
    for (const rawRole of claims.roles) {
      if (typeof rawRole === "string" && VALID_ROLES.has(rawRole as UserRole)) {
        roles.add(rawRole as UserRole);
      }
    }
  }
  if (claims.admin === true) {
    roles.add("ADMIN");
  }
  return Array.from(roles);
}

export function hasAdminRole(roles: readonly UserRole[] | null | undefined): boolean {
  return Array.isArray(roles) && roles.includes("ADMIN");
}

const NON_PREVIEWABLE_STATUSES: ReadonlySet<string> = new Set([
  "SUSPENDED",
  "CANCELLED",
]);

export function canAdminPreviewQuiz(
  quiz: Pick<Quiz, "status" | "questionCount"> | null | undefined,
  roles: readonly UserRole[] | null | undefined,
): boolean {
  if (!quiz || !hasAdminRole(roles)) return false;
  if (NON_PREVIEWABLE_STATUSES.has(String(quiz.status))) return false;
  return Number(quiz.questionCount ?? 0) > 0;
}
