import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  collectAllQueryPages,
  collectBoundedQueryPages,
  isFirestoreIndexUnavailableError,
  requireCompleteFinancialFallback,
  normalizeCreatedItems,
  normalizeResultsForUser,
  runIndexedQueryWithFallback,
  readInBatches,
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


describe("large fallback result sets", () => {
  it("stops at max plus one records to detect overflow without scanning the full collection", async () => {
    const rows = Array.from({ length: 5_000 }, (_, index) => index);
    let calls = 0;
    const bounded = await collectBoundedQueryPages(async (cursor: number | null, pageSize: number) => {
      calls += 1;
      const start = cursor ?? 0;
      const items = rows.slice(start, start + pageSize);
      return {
        items,
        nextCursor: items.length === pageSize ? start + items.length : null,
      };
    }, 1_000, 400);

    assert.equal(bounded.length, 1_001);
    assert.equal(calls, 3);
    assert.equal(bounded[1_000], 1_000);
  });

  it("returns an exactly bounded collection without reporting overflow", async () => {
    const rows = Array.from({ length: 1_000 }, (_, index) => index);
    let calls = 0;
    const bounded = await collectBoundedQueryPages(async (cursor: number | null, pageSize: number) => {
      calls += 1;
      const start = cursor ?? 0;
      const items = rows.slice(start, start + pageSize);
      return {
        items,
        nextCursor: items.length === pageSize && start + items.length < rows.length
          ? start + items.length : null,
      };
    }, 1_000, 400);

    assert.equal(bounded.length, 1_000);
    assert.equal(calls, 3);
  });

  it("collects every page before sorting, including records beyond the first 500", async () => {
    const rows = Array.from({ length: 1_205 }, (_, index) => ({
      attemptId: `attempt-${String(index).padStart(4, "0")}`,
      completedAtMs: index,
      completionStatus: index % 2 === 0 ? "VERIFIED" : "PENDING_VERIFICATION",
      finalized: index % 2 === 0,
    }));
    let calls = 0;
    const all = await collectAllQueryPages(async (cursor: number | null) => {
      calls += 1;
      const start = cursor ?? 0;
      const items = rows.slice(start, start + 500);
      return {
        items,
        nextCursor: start + items.length < rows.length ? start + items.length : null,
      };
    });
    assert.equal(calls, 3);
    assert.equal(all.length, 1_205);
    const latest = normalizeResultsForUser(all, { verifiedOnly: false, limit: 100 });
    assert.equal(latest[0]?.completedAtMs, 1_204);
    assert.equal(latest[99]?.completedAtMs, 1_105);
    const verified = normalizeResultsForUser(all, { verifiedOnly: true, limit: 100 });
    assert.equal(verified[0]?.completedAtMs, 1_204);
    assert.equal(verified.every((item) => item.completionStatus === "VERIFIED" && item.finalized), true);
  });

  it("collects all activity and ledger pages before applying the display limit", async () => {
    const rows = Array.from({ length: 1_101 }, (_, index) => ({
      id: `entry-${String(index).padStart(4, "0")}`,
      createdAtMs: index,
    }));
    const all = await collectAllQueryPages(async (cursor: number | null) => {
      const start = cursor ?? 0;
      const items = rows.slice(start, start + 500);
      return { items, nextCursor: start + items.length < rows.length ? start + items.length : null };
    });
    const latest = normalizeCreatedItems(all, 100);
    assert.equal(all.length, 1_101);
    assert.equal(latest[0]?.createdAtMs, 1_100);
    assert.equal(latest[99]?.createdAtMs, 1_001);
  });

  it("rejects truncated financial fallback sets instead of calculating partial prize pools", () => {
    assert.equal(requireCompleteFinancialFallback([1, 2, 3], 3).length, 3);
    assert.throws(
      () => requireCompleteFinancialFallback(Array.from({ length: 451 }, (_, index) => index), 450),
      (error: unknown) => typeof error === "object" && error !== null
        && "code" in error && (error as { code?: unknown }).code === "FINANCIAL_INDEX_REQUIRED",
    );
  });
});


describe("bounded Firestore document reads", () => {
  it("chunks references, preserves order and skips empty reads", async () => {
    const batches: number[][] = [];
    const values = Array.from({ length: 7 }, (_, index) => index);
    const result = await readInBatches(values, async (batch) => {
      batches.push([...batch]);
      return batch.map((value) => value * 10);
    }, 3);

    assert.deepEqual(batches, [[0, 1, 2], [3, 4, 5], [6]]);
    assert.deepEqual(result, [0, 10, 20, 30, 40, 50, 60]);
    let emptyReadCalled = false;
    assert.deepEqual(await readInBatches([], async () => {
      emptyReadCalled = true;
      return [];
    }), []);
    assert.equal(emptyReadCalled, false);
  });
});
