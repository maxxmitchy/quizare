import type { UserRole } from "../types/domain";

export const PROTECTED_APP_VIEWS = [
  "create", "review", "dashboard", "profile", "admin", "learn-studio", "live-arena",
] as const;

export type ProtectedAppView = (typeof PROTECTED_APP_VIEWS)[number];

export type AppViewAccess =
  | { allowed: true }
  | { allowed: false; reason: "AUTH_REQUIRED" | "EMAIL_VERIFICATION_REQUIRED" | "ROLE_REQUIRED" };

type QuizAssignment = {
  creatorId?: string;
  reviewerId?: string;
  moderatorId?: string;
};

export function canAccessGovernanceWorkspace(roles: UserRole[]): boolean {
  return roles.some((role) => role === "REVIEWER" || role === "MODERATOR" || role === "ADMIN");
}

export function canAccessPlatformOversight(roles: UserRole[]): boolean {
  return roles.includes("MODERATOR") || roles.includes("ADMIN");
}

export function canAccessProtectedView(
  view: ProtectedAppView,
  actor: {
    authenticated: boolean;
    emailVerified: boolean;
    uid: string | null;
    roles: UserRole[];
    quizzes: QuizAssignment[];
  },
): AppViewAccess {
  if (!actor.authenticated || !actor.uid) {
    return { allowed: false, reason: "AUTH_REQUIRED" };
  }

  if (
    (view === "create" || view === "review" || view === "admin" || view === "learn-studio" || view === "live-arena") &&
    !actor.emailVerified
  ) {
    return { allowed: false, reason: "EMAIL_VERIFICATION_REQUIRED" };
  }

  if (view === "review") {
    const hasGlobalRole = canAccessGovernanceWorkspace(actor.roles);
    const hasAssignment = actor.quizzes.some(
      (quiz) => quiz.reviewerId === actor.uid || quiz.moderatorId === actor.uid,
    );
    if (!hasGlobalRole && !hasAssignment) {
      return { allowed: false, reason: "ROLE_REQUIRED" };
    }
  }

  // The Governance shell contains role-specific workspaces: reviewers get the
  // independent master-question review queue, moderators get category review,
  // and administrators get the full console. Backend endpoints still enforce
  // each capability independently.

  if (view === "learn-studio" && !actor.roles.includes("ADMIN")) {
    return { allowed: false, reason: "ROLE_REQUIRED" };
  }

  if (view === "admin" && !canAccessGovernanceWorkspace(actor.roles)) {
    return { allowed: false, reason: "ROLE_REQUIRED" };
  }

  return { allowed: true };
}
