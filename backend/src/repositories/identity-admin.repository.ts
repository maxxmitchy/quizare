export type PlatformRole = "PARTICIPANT" | "CREATOR" | "REVIEWER" | "MODERATOR" | "ADMIN";

export type IdentityRoleAssignmentRecord = {
  userId: string;
  roles: PlatformRole[];
  suspended: boolean;
  suspensionReason: string | null;
  updatedBy: string;
  updatedAtMs: number;
};

export type IdentityAuditEventRecord = {
  id: string;
  actorUid: string;
  actorRoles: PlatformRole[];
  targetUid: string;
  action: string;
  summary: string;
  reason: string | null;
  metadata: Record<string, unknown>;
  createdAtMs: number;
};

export interface IdentityAdminRepository {
  updateRoleAssignment(input: {
    actorUid: string;
    actorRoles: PlatformRole[];
    targetUid: string;
    nextRoles: PlatformRole[];
    reason: string;
    nowMs: number;
  }): Promise<{
    assignment: IdentityRoleAssignmentRecord;
    auditEvent: IdentityAuditEventRecord;
  }>;

  setSuspension(input: {
    actorUid: string;
    actorRoles: PlatformRole[];
    targetUid: string;
    suspended: boolean;
    reason: string | null;
    nowMs: number;
  }): Promise<{
    assignment: IdentityRoleAssignmentRecord;
    auditEvent: IdentityAuditEventRecord;
  }>;

  listAuditEventsForTarget(targetUid: string, limit?: number): Promise<IdentityAuditEventRecord[]>;
}
