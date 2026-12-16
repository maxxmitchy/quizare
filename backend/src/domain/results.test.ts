import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { allocateTopThreeMinor, buildFinalStandings, parseLeaderboardRankCursor, unresolvedModeratorTies } from "./results.js";

const split = { firstPercent: 60, secondPercent: 25, thirdPercent: 15 };
const candidate = (attemptId: string, score: number, extra: Record<string, unknown> = {}) => ({
  attemptId, userId: attemptId, userName: attemptId, handle: attemptId,
  score, correctCount: score, totalQuestions: 10, totalResponseMs: 1000,
  completedAtMs: 100, completionStatus: "VERIFIED", ...extra,
});

describe("verified result finalization", () => {
  it("allocates every kobo without rounding loss", () => {
    const prizes = allocateTopThreeMinor(10001, split, 3);
    assert.deepEqual(prizes, [6001, 2500, 1500]);
    assert.equal(prizes.reduce((sum, value) => sum + value, 0), 10001);
  });
  it("sorts by score and configured speed tie-break", () => {
    const rows = buildFinalStandings([
      candidate("slow", 10, { totalResponseMs: 3000 }),
      candidate("fast", 10, { totalResponseMs: 1200 }),
      candidate("winner", 20),
    ], { tieBreakerRule: "FASTEST_TOTAL_TIME", prizeSplit: split }, 0);
    assert.deepEqual(rows.map((row) => row.attemptId), ["winner", "fast", "slow"]);
  });
  it("excludes moderator-disqualified attempts", () => {
    const rows = buildFinalStandings([
      candidate("valid", 10),
      candidate("removed", 100, { completionStatus: "DISQUALIFIED" }),
    ], { tieBreakerRule: "EARLIEST_SUBMISSION", prizeSplit: split }, 0);
    assert.deepEqual(rows.map((row) => row.attemptId), ["valid"]);
  });
  it("requires an explicit moderator order for score ties when configured", () => {
    const tied = [candidate("a", 10), candidate("b", 10)];
    assert.equal(unresolvedModeratorTies(tied, "MODERATOR_REVIEW").length, 1);
    const resolved = [candidate("a", 10, { moderatorRank: 2 }), candidate("b", 10, { moderatorRank: 1 })];
    assert.equal(unresolvedModeratorTies(resolved, "MODERATOR_REVIEW").length, 0);
    const rows = buildFinalStandings(resolved, { tieBreakerRule: "MODERATOR_REVIEW", prizeSplit: split }, 0);
    assert.deepEqual(rows.map((row) => row.attemptId), ["b", "a"]);
  });
  it("parses positive one-based leaderboard rank cursors", () => {
    assert.equal(parseLeaderboardRankCursor(undefined), null);
    assert.equal(parseLeaderboardRankCursor(null), null);
    assert.equal(parseLeaderboardRankCursor(""), null);
    assert.equal(parseLeaderboardRankCursor("1"), 1);
    assert.equal(parseLeaderboardRankCursor("250"), 250);
    assert.equal(parseLeaderboardRankCursor("9007199254740991"), Number.MAX_SAFE_INTEGER);
  });
  it("rejects malformed, non-positive and unsafe leaderboard rank cursors", () => {
    for (const value of ["0", "-1", "01", "1.5", "1x", "9007199254740992", "10000000000000000"]) {
      assert.equal(parseLeaderboardRankCursor(value), undefined, String(value));
    }
    assert.equal(parseLeaderboardRankCursor(10), undefined);
    assert.equal(parseLeaderboardRankCursor({ rank: 10 }), undefined);
  });
});
