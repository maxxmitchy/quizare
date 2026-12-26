import { describe, expect, it } from "vitest";
import { canAdminPreviewQuiz, extractTrustedRolesFromClaims, hasAdminRole } from "./auth-claims";

describe("trusted Firebase custom claims and admin preview eligibility", () => {
  it("grants ADMIN role when claims.admin === true", () => {
    const roles = extractTrustedRolesFromClaims({ admin: true });
    expect(roles).toContain("ADMIN");
    expect(roles).toContain("PARTICIPANT");
    expect(roles).toContain("CREATOR");
    expect(hasAdminRole(roles)).toBe(true);
  });

  it("grants ADMIN role when claims.roles includes ADMIN", () => {
    const roles = extractTrustedRolesFromClaims({ roles: ["ADMIN", "MODERATOR"] });
    expect(roles).toContain("ADMIN");
    expect(roles).toContain("MODERATOR");
    expect(hasAdminRole(roles)).toBe(true);
  });

  it("ignores unknown or tampered role names and denies ADMIN to regular users", () => {
    const roles = extractTrustedRolesFromClaims({ roles: ["SUPERADMIN", "PARTICIPANT"] });
    expect(hasAdminRole(roles)).toBe(false);
    expect(roles).toEqual(["PARTICIPANT", "CREATOR"]);
    expect(extractTrustedRolesFromClaims(null)).toEqual(["PARTICIPANT", "CREATOR"]);
  });

  it("allows admins to preview draft, scheduled, live, completed, and finalized quizzes with questions", () => {
    const adminRoles = extractTrustedRolesFromClaims({ admin: true });
    for (const status of [
      "DRAFT",
      "SUBMITTED_FOR_REVIEW",
      "REVIEW_IN_PROGRESS",
      "CHANGES_REQUESTED",
      "APPROVED",
      "REGISTRATION_OPEN",
      "REGISTRATION_CLOSED",
      "LIVE",
      "COMPLETED",
      "RESULTS_FINALIZED",
    ] as const) {
      expect(canAdminPreviewQuiz({ status, questionCount: 5 }, adminRoles)).toBe(true);
    }
  });

  it("blocks preview for non-admins, suspended/cancelled quizzes, or quizzes without questions", () => {
    const adminRoles = extractTrustedRolesFromClaims({ admin: true });
    const participantRoles = extractTrustedRolesFromClaims({ roles: ["PARTICIPANT"] });
    expect(canAdminPreviewQuiz({ status: "LIVE", questionCount: 5 }, participantRoles)).toBe(false);
    expect(canAdminPreviewQuiz({ status: "SUSPENDED", questionCount: 5 }, adminRoles)).toBe(false);
    expect(canAdminPreviewQuiz({ status: "CANCELLED", questionCount: 5 }, adminRoles)).toBe(false);
    expect(canAdminPreviewQuiz({ status: "DRAFT", questionCount: 0 }, adminRoles)).toBe(false);
  });
});
