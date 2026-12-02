/**
 * Pure lifecycle contracts for account export and deletion.
 *
 * This module deliberately performs no Firebase calls. Persistence and
 * cross-system side effects belong to the saga/orchestrator layer.
 */
export const ACCOUNT_DELETION_STATUSES = [
  "REQUESTED",
  "BLOCKING_ACCESS",
  "BLOCKED",
  "RECONCILING_DEPENDENCIES",
  "DEPENDENCY_REVIEW_REQUIRED",
  "DELETING_DATA",
  "DELETING_AUTH_IDENTITY",
  "COMPLETED",
  "BLOCK_FAILED",
  "DATA_DELETE_FAILED",
  "AUTH_DELETE_FAILED",
] as const;

export type AccountDeletionStatus = (typeof ACCOUNT_DELETION_STATUSES)[number];

export const ACCOUNT_EXPORT_STATUSES = [
  "REQUESTED",
  "PROCESSING",
  "READY",
  "FAILED",
  "EXPIRED",
] as const;

export type AccountExportStatus = (typeof ACCOUNT_EXPORT_STATUSES)[number];

export interface AccountDeletionOperation {
  schemaVersion: 1;
  operationId: string;
  uid: string;
  status: AccountDeletionStatus;
  createdAtMs: number;
  updatedAtMs: number;
  cursor: string | null;
  errorCode: string | null;
  completedAtMs: number | null;
}

export interface AccountExportOperation {
  schemaVersion: 1;
  exportId: string;
  uid: string;
  status: AccountExportStatus;
  createdAtMs: number;
  updatedAtMs: number;
  expiresAtMs: number | null;
  errorCode: string | null;
}

export type LifecycleValidation<T> =
  | { ok: true; value: T }
  | { ok: false; message: string };

const deletionTransitions: Record<AccountDeletionStatus, readonly AccountDeletionStatus[]> = {
  REQUESTED: ["BLOCKING_ACCESS"],
  BLOCKING_ACCESS: ["BLOCKED", "BLOCK_FAILED"],
  BLOCKED: ["RECONCILING_DEPENDENCIES"],
  RECONCILING_DEPENDENCIES: ["DEPENDENCY_REVIEW_REQUIRED", "DELETING_DATA"],
  DEPENDENCY_REVIEW_REQUIRED: ["RECONCILING_DEPENDENCIES"],
  DELETING_DATA: ["DELETING_AUTH_IDENTITY", "DATA_DELETE_FAILED"],
  DELETING_AUTH_IDENTITY: ["COMPLETED", "AUTH_DELETE_FAILED"],
  COMPLETED: [],
  BLOCK_FAILED: ["BLOCKING_ACCESS"],
  DATA_DELETE_FAILED: ["DELETING_DATA"],
  AUTH_DELETE_FAILED: ["DELETING_AUTH_IDENTITY"],
};

const exportTransitions: Record<AccountExportStatus, readonly AccountExportStatus[]> = {
  REQUESTED: ["PROCESSING", "FAILED"],
  PROCESSING: ["READY", "FAILED"],
  READY: ["EXPIRED"],
  FAILED: ["PROCESSING"],
  EXPIRED: [],
};

const deletionFailureStatuses = new Set<AccountDeletionStatus>([
  "BLOCK_FAILED",
  "DATA_DELETE_FAILED",
  "AUTH_DELETE_FAILED",
]);

export function isValidAccountDeletionTransition(
  from: AccountDeletionStatus,
  to: AccountDeletionStatus,
): boolean {
  return deletionTransitions[from].includes(to);
}

export function isValidAccountExportTransition(
  from: AccountExportStatus,
  to: AccountExportStatus,
): boolean {
  return exportTransitions[from].includes(to);
}

export function createAccountDeletionOperation(input: {
  operationId: string;
  uid: string;
  nowMs: number;
}): LifecycleValidation<AccountDeletionOperation> {
  const operationId = typeof input.operationId === "string" ? input.operationId.trim() : "";
  const uid = typeof input.uid === "string" ? input.uid.trim() : "";
  if (!operationId || operationId.length > 128) {
    return { ok: false, message: "A valid deletion operation ID is required." };
  }
  if (!uid || uid.length > 128) {
    return { ok: false, message: "A valid authenticated account ID is required." };
  }
  if (!Number.isSafeInteger(input.nowMs) || input.nowMs < 0) {
    return { ok: false, message: "A valid operation timestamp is required." };
  }
  return {
    ok: true,
    value: {
      schemaVersion: 1,
      operationId,
      uid,
      status: "REQUESTED",
      createdAtMs: input.nowMs,
      updatedAtMs: input.nowMs,
      cursor: null,
      errorCode: null,
      completedAtMs: null,
    },
  };
}

export function transitionAccountDeletionOperation(
  operation: AccountDeletionOperation,
  nextStatus: AccountDeletionStatus,
  nowMs: number,
  options: { errorCode?: string | null; cursor?: string | null } = {},
): LifecycleValidation<AccountDeletionOperation> {
  if (!isValidAccountDeletionTransition(operation.status, nextStatus)) {
    return { ok: false, message: `The deletion operation cannot move from ${operation.status} to ${nextStatus}.` };
  }
  if (!Number.isSafeInteger(nowMs) || nowMs < operation.updatedAtMs) {
    return { ok: false, message: "The operation timestamp cannot move backwards." };
  }
  const errorCode = typeof options.errorCode === "string" ? options.errorCode.trim().slice(0, 100) : null;
  if (deletionFailureStatuses.has(nextStatus) && !errorCode) {
    return { ok: false, message: "A classified error code is required for a failed deletion step." };
  }
  if (!deletionFailureStatuses.has(nextStatus) && errorCode) {
    return { ok: false, message: "An error code is only valid when recording a failed deletion step." };
  }
  return {
    ok: true,
    value: {
      ...operation,
      status: nextStatus,
      updatedAtMs: nowMs,
      cursor: options.cursor === undefined ? operation.cursor : options.cursor,
      errorCode,
      completedAtMs: nextStatus === "COMPLETED" ? nowMs : null,
    },
  };
}

export function transitionAccountExportOperation(
  operation: AccountExportOperation,
  nextStatus: AccountExportStatus,
  nowMs: number,
  options: { errorCode?: string | null; expiresAtMs?: number | null } = {},
): LifecycleValidation<AccountExportOperation> {
  if (!isValidAccountExportTransition(operation.status, nextStatus)) {
    return { ok: false, message: `The export operation cannot move from ${operation.status} to ${nextStatus}.` };
  }
  if (!Number.isSafeInteger(nowMs) || nowMs < operation.updatedAtMs) {
    return { ok: false, message: "The operation timestamp cannot move backwards." };
  }
  const errorCode = typeof options.errorCode === "string" ? options.errorCode.trim().slice(0, 100) : null;
  if (nextStatus === "FAILED" && !errorCode) {
    return { ok: false, message: "A classified error code is required for a failed export." };
  }
  if (nextStatus !== "FAILED" && errorCode) {
    return { ok: false, message: "An error code is only valid when recording a failed export." };
  }
  const expiresAtMs = options.expiresAtMs === undefined ? operation.expiresAtMs : options.expiresAtMs;
  if (nextStatus === "READY" && (!Number.isSafeInteger(expiresAtMs) || (expiresAtMs ?? 0) <= nowMs)) {
    return { ok: false, message: "A ready export must have a future expiry timestamp." };
  }
  if (nextStatus === "EXPIRED") {
    if (options.expiresAtMs !== undefined && options.expiresAtMs !== operation.expiresAtMs) {
      return { ok: false, message: "An export's expiry timestamp cannot be changed while expiring it." };
    }
    if (!Number.isSafeInteger(operation.expiresAtMs) || nowMs < (operation.expiresAtMs ?? Number.POSITIVE_INFINITY)) {
      return { ok: false, message: "An export cannot expire before its recorded expiry timestamp." };
    }
  }
  return {
    ok: true,
    value: {
      ...operation,
      status: nextStatus,
      updatedAtMs: nowMs,
      expiresAtMs: nextStatus === "READY" ? expiresAtMs : nextStatus === "EXPIRED" ? expiresAtMs : null,
      errorCode,
    },
  };
}
