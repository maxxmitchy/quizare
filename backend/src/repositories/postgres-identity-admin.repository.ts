import { randomUUID } from "node:crypto";
import type { SqlPool } from "./postgres-learning-progress.repository.js";
import type {
  IdentityAdminRepository,
  IdentityAuditEventRecord,
  IdentityRoleAssignmentRecord,
  PlatformRole,
} from "./identity-admin.repository.js";

const VALID_ROLES = new Set<PlatformRole>(["PARTICIPANT", "CREATOR", "REVIEWER", "MODERATOR", "ADMIN"]);

class IdentityAdminRepositoryError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

type RoleRow = {
  user_id: string;
  roles: PlatformRole[];
  suspended: boolean;
  suspension_reason: string | null;
  updated_by: string;
  updated_at_ms: string | number;
};

type AuditRow = {
  id: string;
  actor_uid: string;
  actor_roles: PlatformRole[];
  target_uid: string;
  action: string;
  summary: string;
  reason: string | null;
  metadata: Record<string, unknown> | null;
  created_at_ms: string | number;
};

function mapRoleRow(row: RoleRow): IdentityRoleAssignmentRecord {
  return {
    userId: row.user_id,
    roles: Array.isArray(row.roles) ? row.roles : [],
    suspended: Boolean(row.suspended),
    suspensionReason: row.suspension_reason ?? null,
    updatedBy: row.updated_by,
    updatedAtMs: Number(row.updated_at_ms),
  };
}

function mapAuditRow(row: AuditRow): IdentityAuditEventRecord {
  return {
    id: row.id,
    actorUid: row.actor_uid,
    actorRoles: Array.isArray(row.actor_roles) ? row.actor_roles : [],
    targetUid: row.target_uid,
    action: row.action,
    summary: row.summary,
    reason: row.reason ?? null,
    metadata: row.metadata ?? {},
    createdAtMs: Number(row.created_at_ms),
  };
}

/**
 * Engineering-only PostgreSQL adapter for identity role assignments and append-only audit logs.
 * Not routed for production traffic while Firestore remains the sole datastore authority.
 */
export class PostgresIdentityAdminRepository implements IdentityAdminRepository {
  constructor(private readonly pool: SqlPool) {}

  async updateRoleAssignment(input: {
    actorUid: string;
    actorRoles: PlatformRole[];
    targetUid: string;
    nextRoles: PlatformRole[];
    reason: string;
    nowMs: number;
  }): Promise<{
    assignment: IdentityRoleAssignmentRecord;
    auditEvent: IdentityAuditEventRecord;
  }> {
    if (!input.actorRoles.includes("ADMIN")) {
      throw new IdentityAdminRepositoryError("ADMIN_REQUIRED", "Only an administrator may update role assignments.", 403);
    }
    const cleanReason = input.reason.trim();
    if (cleanReason.length < 8) {
      throw new IdentityAdminRepositoryError("REASON_REQUIRED", "Provide a role change reason of at least 8 characters.", 400);
    }
    const normalizedRoles = Array.from(new Set(input.nextRoles));
    if (normalizedRoles.some((role) => !VALID_ROLES.has(role))) {
      throw new IdentityAdminRepositoryError("INVALID_ROLE", "One or more requested roles are invalid.", 400);
    }
    if (input.actorUid === input.targetUid && !normalizedRoles.includes("ADMIN")) {
      throw new IdentityAdminRepositoryError("SELF_ADMIN_LOCKOUT", "Administrators cannot revoke their own ADMIN role.", 409);
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");

      const roleRes = await client.query<RoleRow>(
        `INSERT INTO identity_role_assignments (user_id, roles, suspended, suspension_reason, updated_by, updated_at_ms)
         VALUES ($1, $2::text[], FALSE, NULL, $3, $4)
         ON CONFLICT (user_id) DO UPDATE
           SET roles=EXCLUDED.roles, updated_by=EXCLUDED.updated_by, updated_at_ms=EXCLUDED.updated_at_ms
         RETURNING *`,
        [input.targetUid, normalizedRoles, input.actorUid, input.nowMs],
      );

      const auditId = `idaud_${randomUUID()}`;
      const auditRes = await client.query<AuditRow>(
        `INSERT INTO identity_audit_events (
          id, actor_uid, actor_roles, target_uid, action, summary, reason, metadata, created_at_ms
        ) VALUES ($1,$2,$3::text[],$4,'ROLE_ASSIGNMENT_UPDATED',$5,$6,$7::jsonb,$8)
        RETURNING *`,
        [
          auditId,
          input.actorUid,
          input.actorRoles,
          input.targetUid,
          `Updated roles for ${input.targetUid} to [${normalizedRoles.join(", ") || "none"}]`,
          cleanReason,
          JSON.stringify({ nextRoles: normalizedRoles }),
          input.nowMs,
        ],
      );

      await client.query("COMMIT");
      return {
        assignment: mapRoleRow(roleRes.rows[0]!),
        auditEvent: mapAuditRow(auditRes.rows[0]!),
      };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async setSuspension(input: {
    actorUid: string;
    actorRoles: PlatformRole[];
    targetUid: string;
    suspended: boolean;
    reason: string | null;
    nowMs: number;
  }): Promise<{
    assignment: IdentityRoleAssignmentRecord;
    auditEvent: IdentityAuditEventRecord;
  }> {
    if (!input.actorRoles.includes("ADMIN")) {
      throw new IdentityAdminRepositoryError("ADMIN_REQUIRED", "Only an administrator may suspend or reinstate accounts.", 403);
    }
    if (input.actorUid === input.targetUid && input.suspended) {
      throw new IdentityAdminRepositoryError("SELF_SUSPENSION_FORBIDDEN", "Administrators cannot suspend their own account.", 409);
    }
    const cleanReason = input.reason?.trim() ?? null;
    if (input.suspended && (!cleanReason || cleanReason.length < 8)) {
      throw new IdentityAdminRepositoryError("REASON_REQUIRED", "Provide a suspension reason of at least 8 characters.", 400);
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");

      const roleRes = await client.query<RoleRow>(
        `INSERT INTO identity_role_assignments (user_id, roles, suspended, suspension_reason, updated_by, updated_at_ms)
         VALUES ($1, ARRAY['PARTICIPANT']::text[], $2, $3, $4, $5)
         ON CONFLICT (user_id) DO UPDATE
           SET suspended=EXCLUDED.suspended,
               suspension_reason=EXCLUDED.suspension_reason,
               updated_by=EXCLUDED.updated_by,
               updated_at_ms=EXCLUDED.updated_at_ms
         RETURNING *`,
        [input.targetUid, input.suspended, input.suspended ? cleanReason : null, input.actorUid, input.nowMs],
      );

      const auditId = `idaud_${randomUUID()}`;
      const action = input.suspended ? "ACCOUNT_SUSPENDED" : "ACCOUNT_REINSTATED";
      const auditRes = await client.query<AuditRow>(
        `INSERT INTO identity_audit_events (
          id, actor_uid, actor_roles, target_uid, action, summary, reason, metadata, created_at_ms
        ) VALUES ($1,$2,$3::text[],$4,$5,$6,$7,$8::jsonb,$9)
        RETURNING *`,
        [
          auditId,
          input.actorUid,
          input.actorRoles,
          input.targetUid,
          action,
          `${input.suspended ? "Suspended" : "Reinstated"} account ${input.targetUid}`,
          cleanReason,
          JSON.stringify({ suspended: input.suspended }),
          input.nowMs,
        ],
      );

      await client.query("COMMIT");
      return {
        assignment: mapRoleRow(roleRes.rows[0]!),
        auditEvent: mapAuditRow(auditRes.rows[0]!),
      };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async listAuditEventsForTarget(targetUid: string, limit = 50): Promise<IdentityAuditEventRecord[]> {
    const safeLimit = Math.min(100, Math.max(1, Math.trunc(limit)));
    const result = await this.pool.query<AuditRow>(
      "SELECT * FROM identity_audit_events WHERE target_uid=$1 ORDER BY created_at_ms DESC LIMIT $2",
      [targetUid, safeLimit],
    );
    return result.rows.map(mapAuditRow);
  }
}
