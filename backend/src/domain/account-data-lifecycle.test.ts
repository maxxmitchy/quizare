import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createAccountDeletionOperation,
  isValidAccountDeletionTransition,
  isValidAccountExportTransition,
  transitionAccountDeletionOperation,
  transitionAccountExportOperation,
  type AccountExportOperation,
} from "./account-data-lifecycle.js";

describe("account deletion lifecycle", () => {
  it("creates a minimal operation with an explicit initial state", () => {
    const result = createAccountDeletionOperation({ operationId: "delete_op_123", uid: "user_123", nowMs: 100 });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.value.status, "REQUESTED");
    assert.equal(result.value.cursor, null);
    assert.equal(result.value.errorCode, null);
    assert.equal(result.value.completedAtMs, null);
  });

  it("rejects invalid identity and timestamps", () => {
    assert.equal(createAccountDeletionOperation({ operationId: "", uid: "user_123", nowMs: 100 }).ok, false);
    assert.equal(createAccountDeletionOperation({ operationId: "op", uid: "", nowMs: 100 }).ok, false);
    assert.equal(createAccountDeletionOperation({ operationId: "op", uid: "user_123", nowMs: -1 }).ok, false);
  });

  it("requires access blocking and dependency reconciliation before data deletion", () => {
    assert.equal(isValidAccountDeletionTransition("REQUESTED", "BLOCKING_ACCESS"), true);
    assert.equal(isValidAccountDeletionTransition("BLOCKING_ACCESS", "BLOCKED"), true);
    assert.equal(isValidAccountDeletionTransition("BLOCKED", "RECONCILING_DEPENDENCIES"), true);
    assert.equal(isValidAccountDeletionTransition("RECONCILING_DEPENDENCIES", "DELETING_DATA"), true);
    assert.equal(isValidAccountDeletionTransition("REQUESTED", "DELETING_DATA"), false);
    assert.equal(isValidAccountDeletionTransition("BLOCKED", "DELETING_AUTH_IDENTITY"), false);
  });

  it("allows failed steps to resume only at the failed phase", () => {
    assert.equal(isValidAccountDeletionTransition("BLOCK_FAILED", "BLOCKING_ACCESS"), true);
    assert.equal(isValidAccountDeletionTransition("DATA_DELETE_FAILED", "DELETING_DATA"), true);
    assert.equal(isValidAccountDeletionTransition("AUTH_DELETE_FAILED", "DELETING_AUTH_IDENTITY"), true);
    assert.equal(isValidAccountDeletionTransition("DATA_DELETE_FAILED", "DELETING_AUTH_IDENTITY"), false);
  });

  it("requires classified failures and monotonic timestamps", () => {
    const created = createAccountDeletionOperation({ operationId: "delete_op_123", uid: "user_123", nowMs: 100 });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const blocking = transitionAccountDeletionOperation(created.value, "BLOCKING_ACCESS", 110);
    assert.equal(blocking.ok, true);
    if (!blocking.ok) return;
    assert.equal(transitionAccountDeletionOperation(blocking.value, "BLOCK_FAILED", 120).ok, false);
    const failed = transitionAccountDeletionOperation(blocking.value, "BLOCK_FAILED", 120, { errorCode: "AUTH_DISABLE_FAILED" });
    assert.equal(failed.ok, true);
    if (!failed.ok) return;
    assert.equal(transitionAccountDeletionOperation(failed.value, "BLOCKING_ACCESS", 119).ok, false);
    assert.equal(transitionAccountDeletionOperation(failed.value, "BLOCKING_ACCESS", 130).ok, true);
  });

  it("makes completion terminal and records completion time", () => {
    const created = createAccountDeletionOperation({ operationId: "delete_op_123", uid: "user_123", nowMs: 100 });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    let current = created.value;
    const path = [
      "BLOCKING_ACCESS", "BLOCKED", "RECONCILING_DEPENDENCIES",
      "DELETING_DATA", "DELETING_AUTH_IDENTITY", "COMPLETED",
    ] as const;
    for (const status of path) {
      const next = transitionAccountDeletionOperation(current, status, current.updatedAtMs + 10);
      assert.equal(next.ok, true);
      if (!next.ok) return;
      current = next.value;
    }
    assert.equal(current.completedAtMs, current.updatedAtMs);
    assert.equal(isValidAccountDeletionTransition("COMPLETED", "DELETING_DATA"), false);
  });
});

describe("account export lifecycle", () => {
  const initial: AccountExportOperation = {
    schemaVersion: 1,
    exportId: "export_123",
    uid: "user_123",
    status: "REQUESTED",
    createdAtMs: 100,
    updatedAtMs: 100,
    expiresAtMs: null,
    errorCode: null,
  };

  it("requires processing before an export can become ready", () => {
    assert.equal(isValidAccountExportTransition("REQUESTED", "PROCESSING"), true);
    assert.equal(isValidAccountExportTransition("REQUESTED", "READY"), false);
    assert.equal(isValidAccountExportTransition("READY", "EXPIRED"), true);
    assert.equal(isValidAccountExportTransition("EXPIRED", "PROCESSING"), false);
  });

  it("requires a future expiry before marking an export ready", () => {
    const processing = transitionAccountExportOperation(initial, "PROCESSING", 110);
    assert.equal(processing.ok, true);
    if (!processing.ok) return;
    assert.equal(transitionAccountExportOperation(processing.value, "READY", 120).ok, false);
    const ready = transitionAccountExportOperation(processing.value, "READY", 120, { expiresAtMs: 500 });
    assert.equal(ready.ok, true);
    if (!ready.ok) return;
    assert.equal(ready.value.expiresAtMs, 500);
    const earlyExpiry = transitionAccountExportOperation(ready.value, "EXPIRED", 499);
    assert.equal(earlyExpiry.ok, false);
    const changedExpiry = transitionAccountExportOperation(ready.value, "EXPIRED", 500, { expiresAtMs: 499 });
    assert.equal(changedExpiry.ok, false);
    const expired = transitionAccountExportOperation(ready.value, "EXPIRED", 500);
    assert.equal(expired.ok, true);
  });

  it("requires an error code for failure and allows a retry", () => {
    assert.equal(transitionAccountExportOperation(initial, "FAILED", 110).ok, false);
    const failed = transitionAccountExportOperation(initial, "FAILED", 110, { errorCode: "EXPORT_QUERY_FAILED" });
    assert.equal(failed.ok, true);
    if (!failed.ok) return;
    const retry = transitionAccountExportOperation(failed.value, "PROCESSING", 120);
    assert.equal(retry.ok, true);
  });
});
