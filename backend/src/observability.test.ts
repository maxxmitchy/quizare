import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { emitRewardReconciliationEvent } from "./observability/operational-events.js";

describe("reward operational events", () => {
  it("emits a structured reconciliation signal without financial or personal data", () => {
    const originalWarn = console.warn;
    const lines: string[] = [];
    console.warn = (message?: unknown) => { lines.push(String(message)); };

    try {
      emitRewardReconciliationEvent({
        subsystem: "PAYOUT",
        quizId: "quiz_123",
        reasonCode: "PAYOUT_SUBMISSION_OUTCOME_UNKNOWN",
      });
    } finally {
      console.warn = originalWarn;
    }

    assert.equal(lines.length, 1);
    const firstLine = lines[0];
    assert.ok(firstLine, "expected the reconciliation event to be logged");
    const event = JSON.parse(firstLine);
    assert.equal(event.severity, "WARNING");
    assert.equal(event.event, "QUIZARE_REWARD_OPERATION_RECONCILIATION_REQUIRED");
    assert.equal(event.subsystem, "PAYOUT");
    assert.equal(event.quizId, "quiz_123");
    assert.equal(event.reasonCode, "PAYOUT_SUBMISSION_OUTCOME_UNKNOWN");
    assert.equal(typeof event.occurredAt, "string");
    assert.equal("providerReference" in event, false);
    assert.equal("accountNumber" in event, false);
    assert.equal("email" in event, false);
  });

  it("bounds identifiers and reason codes before logging", () => {
    const originalWarn = console.warn;
    let line = "";
    console.warn = (message?: unknown) => { line = String(message); };

    try {
      emitRewardReconciliationEvent({
        subsystem: "FUNDING",
        quizId: "q".repeat(120),
        reasonCode: "r".repeat(120),
        operationId: "o".repeat(140),
      });
    } finally {
      console.warn = originalWarn;
    }

    const event = JSON.parse(line);
    assert.equal(event.quizId.length, 80);
    assert.equal(event.reasonCode.length, 80);
    assert.equal(event.operationId.length, 100);
  });
});
