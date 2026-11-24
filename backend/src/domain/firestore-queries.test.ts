import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isFirestoreIndexUnavailableError,
  normalizeCreatedItems,
  normalizeResultsForUser,
  runIndexedQueryWithFallback,
} from "./firestore-queries.js";

describe("Firestore index resilience helpers", () => {
  it("recognizes building or missing Firestore composite index errors", () => {
    const building = Object.assign(
      new Error("9 FAILED_PRECONDITION: The query requires an index. That index is currently building and cannot be used yet. See its status here: https://console.firebase.google.com/v1/r/project/quizare-prod/firestore/indexes?create_composite=abc"),
      { code: 9 },
    );
    const missing = Object.assign(
      new Error("The query requires an index."),
      { code: "failed-precondition" },
    );
    const unrelatedPrecondition = Object.assign(
      new Error("9 FAILED_PRECONDITION: Document version mismatch."),
      { code: 9 },
    );
    const permissionDenied = Object.assign(
      new Error("7 PERMISSION_DENIED: Missing or insufficient permissions."),
      { code: 7 },
    );

    assert.equal(isFirestoreIndexUnavailableError(building), true);
    assert.equal(isFirestoreIndexUnavailableError(missing), true);
    assert.equal(isFirestoreIndexUnavailableError(unrelatedPrecondition), false);
    assert.equal(isFirestoreIndexUnavailableError(permissionDenied), false);
    assert.equal(isFirestoreIndexUnavailableError(null), false);
  });

  it("falls back cleanly only when Firestore reports an unavailable index", async () => {
    const primarySuccess = await runIndexedQueryWithFallback(
      async () => ["indexed"],
      async () => ["fallback"],
    );
    assert.deepEqual(primarySuccess, ["indexed"]);

    const buildingError = Object.assign(
      new Error("9 FAILED_PRECONDITION: The query requires an index. That index is currently building and cannot be used yet."),
      { code: 9 },
    );
    const fallbackResult = await runIndexedQueryWithFallback(
      async () => { throw buildingError; },
      async () => ["fallback"],
    );
    assert.deepEqual(fallbackResult, ["fallback"]);

    let fallbackCalled = false;
    await assert.rejects(
      () => runIndexedQueryWithFallback(
        async () => { throw new Error("network timeout"); },
        async () => { fallbackCalled = true; return []; },
      ),
      /network timeout/,
    );
    assert.equal(fallbackCalled, false);
  });

  it("filters verified finalized results and sorts newest-first with deterministic tie-breaks", () => {
    const rows = [
      { attemptId: "a1", completedAtMs: 1000, completionStatus: "VERIFIED", finalized: true },
      { attemptId: "a2", completedAtMs: 3000, completionStatus: "PENDING_VERIFICATION", finalized: false },
      { attemptId: "a3", completedAtMs: 2000, completionStatus: "VERIFIED", finalized: false },
      { attemptId: "a4", completedAtMs: 2500, completionStatus: "VERIFIED", finalized: true },
      { attemptId: "a5", completedAtMs: 2500, completionStatus: "VERIFIED", finalized: true },
    ];

    const all = normalizeResultsForUser(rows, { verifiedOnly: false, limit: 3 });
    assert.deepEqual(all.map((item) => item.attemptId), ["a2", "a5", "a4"]);

    const verified = normalizeResultsForUser(rows, { verifiedOnly: true, limit: 10 });
    assert.deepEqual(verified.map((item) => item.attemptId), ["a5", "a4", "a1"]);
  });

  it("sorts timestamped ledger and activity entries newest-first and caps length", () => {
    const entries = [
      { id: "e1", createdAtMs: 100 },
      { id: "e2", createdAtMs: 300 },
      { id: "e3", createdAtMs: 300 },
      { id: "e4", createdAtMs: 200 },
    ];
    const normalized = normalizeCreatedItems(entries, 3);
    assert.deepEqual(normalized.map((item) => item.id), ["e3", "e2", "e4"]);
  });
});
