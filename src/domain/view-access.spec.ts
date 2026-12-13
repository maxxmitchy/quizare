import { describe, expect, it } from "vitest";
import { canAccessGovernanceWorkspace, canAccessPlatformOversight, canAccessProtectedView } from "./view-access";
import type { UserRole } from "../types/domain";

const participant = {
  authenticated: true,
  emailVerified: true,
  uid: "member-1",
  roles: ["PARTICIPANT", "CREATOR"] as UserRole[],
  quizzes: [],
};

describe("protected app view access", () => {
  it("keeps the governance entry point available to reviewers without granting oversight", () => {
    expect(canAccessGovernanceWorkspace(["REVIEWER"])).toBe(true);
    expect(canAccessGovernanceWorkspace(["MODERATOR"])).toBe(true);
    expect(canAccessGovernanceWorkspace(["ADMIN"])).toBe(true);
    expect(canAccessGovernanceWorkspace(["PARTICIPANT"])).toBe(false);
  });

  it("keeps platform oversight exclusive to moderators and administrators", () => {
    expect(canAccessPlatformOversight(["REVIEWER"])).toBe(false);
    expect(canAccessPlatformOversight(["PARTICIPANT", "REVIEWER"])).toBe(false);
    expect(canAccessPlatformOversight(["MODERATOR"])).toBe(true);
    expect(canAccessPlatformOversight(["ADMIN"])).toBe(true);
    expect(canAccessPlatformOversight(["REVIEWER", "MODERATOR"])).toBe(true);
  });

  it("blocks anonymous visitors from creator and member workspaces", () => {
    expect(canAccessProtectedView("create", { ...participant, authenticated: false }).allowed).toBe(false);
    expect(canAccessProtectedView("dashboard", { ...participant, authenticated: false }).allowed).toBe(false);
    expect(canAccessProtectedView("profile", { ...participant, authenticated: false }).allowed).toBe(false);
  });

  it("requires verified email before opening server-protected workspaces", () => {
    const unverified = { ...participant, emailVerified: false };
    for (const view of ["create", "review", "admin", "learn-studio", "live-arena"] as const) {
      expect(canAccessProtectedView(view, unverified)).toEqual({
        allowed: false,
        reason: "EMAIL_VERIFICATION_REQUIRED",
      });
    }
  });

  it("keeps Learn Studio administrator-only", () => {
    expect(canAccessProtectedView("learn-studio", {
      ...participant,
      roles: ["PARTICIPANT", "ADMIN"],
    })).toEqual({ allowed: true });
    expect(canAccessProtectedView("learn-studio", participant)).toEqual({
      allowed: false,
      reason: "ROLE_REQUIRED",
    });
  });

  it("requires a verified account for assigned reviewer and platform roles", () => {
    const unverifiedReviewer = {
      ...participant,
      emailVerified: false,
      roles: ["PARTICIPANT", "REVIEWER"] as UserRole[],
    };
    expect(canAccessProtectedView("review", unverifiedReviewer)).toEqual({
      allowed: false,
      reason: "EMAIL_VERIFICATION_REQUIRED",
    });
    expect(canAccessProtectedView("admin", {
      ...unverifiedReviewer,
      roles: ["PARTICIPANT", "ADMIN"],
    })).toEqual({
      allowed: false,
      reason: "EMAIL_VERIFICATION_REQUIRED",
    });
  });

  it("allows an authenticated participant to view their own player profile", () => {
    expect(canAccessProtectedView("profile", participant)).toEqual({ allowed: true });
  });

  it("allows a verified participant to create a quiz", () => {
    expect(canAccessProtectedView("create", participant)).toEqual({ allowed: true });
  });

  it("allows an assigned reviewer without a global reviewer claim", () => {
    expect(canAccessProtectedView("review", {
      ...participant,
      quizzes: [{ reviewerId: "member-1" }],
    })).toEqual({ allowed: true });
  });

  it("blocks an unassigned participant from reviewer workspace", () => {
    expect(canAccessProtectedView("review", participant)).toEqual({
      allowed: false,
      reason: "ROLE_REQUIRED",
    });
  });

  it("allows scoped reviewers and moderators into governance but not ordinary participants", () => {
    expect(canAccessProtectedView("admin", { ...participant, roles: ["PARTICIPANT", "REVIEWER"] as UserRole[] })).toEqual({ allowed: true });
    expect(canAccessProtectedView("admin", { ...participant, roles: ["PARTICIPANT", "MODERATOR"] as UserRole[] })).toEqual({ allowed: true });
    expect(canAccessProtectedView("admin", participant)).toEqual({ allowed: false, reason: "ROLE_REQUIRED" });
  });
});
