export interface ResultCandidate {
  attemptId: string;
  userId: string;
  userName: string;
  handle: string;
  score: number;
  correctCount: number;
  totalQuestions: number;
  totalResponseMs: number;
  completedAtMs: number;
  completionStatus: string;
  moderatorRank?: number;
}

export interface ResultQuizConfig {
  tieBreakerRule: "FASTEST_TOTAL_TIME" | "EARLIEST_SUBMISSION" | "MODERATOR_REVIEW";
  prizeSplit: { firstPercent: number; secondPercent: number; thirdPercent: number };
}

export interface FinalStanding extends ResultCandidate {
  rank: number;
  prizeAllocationMinor: number;
}

export function allocateTopThreeMinor(poolMinor: number, split: ResultQuizConfig["prizeSplit"], eligible: number): [number, number, number] {
  const pool = Math.max(0, Math.trunc(poolMinor));
  if (!pool || eligible <= 0) return [0, 0, 0];
  if (eligible === 1) return [pool, 0, 0];
  if (eligible === 2) {
    const pct = split.firstPercent + split.secondPercent || 100;
    const first = Math.floor(pool * split.firstPercent / pct);
    return [first, pool - first, 0];
  }
  const second = Math.floor(pool * split.secondPercent / 100);
  const third = Math.floor(pool * split.thirdPercent / 100);
  return [pool - second - third, second, third];
}

export function buildFinalStandings(
  candidates: ResultCandidate[],
  config: ResultQuizConfig,
  prizePoolMinor: number,
): FinalStanding[] {
  const active = candidates.filter((item) => item.completionStatus !== "DISQUALIFIED");
  const sorted = [...active].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (config.tieBreakerRule === "MODERATOR_REVIEW") {
      return (a.moderatorRank ?? Number.MAX_SAFE_INTEGER) - (b.moderatorRank ?? Number.MAX_SAFE_INTEGER);
    }
    if (config.tieBreakerRule === "FASTEST_TOTAL_TIME" && a.totalResponseMs !== b.totalResponseMs) {
      return a.totalResponseMs - b.totalResponseMs;
    }
    if (config.tieBreakerRule === "EARLIEST_SUBMISSION" && a.completedAtMs !== b.completedAtMs) {
      return a.completedAtMs - b.completedAtMs;
    }
    return a.attemptId.localeCompare(b.attemptId);
  });
  const prizes = allocateTopThreeMinor(prizePoolMinor, config.prizeSplit, sorted.length);
  return sorted.map((item, index) => ({
    ...item,
    rank: index + 1,
    prizeAllocationMinor: index < 3 ? (prizes[index] ?? 0) : 0,
    completionStatus: "VERIFIED",
  }));
}

export function unresolvedModeratorTies(candidates: ResultCandidate[], rule: ResultQuizConfig["tieBreakerRule"]): ResultCandidate[][] {
  if (rule !== "MODERATOR_REVIEW") return [];
  const groups = new Map<number, ResultCandidate[]>();
  for (const item of candidates.filter((candidate) => candidate.completionStatus !== "DISQUALIFIED")) {
    groups.set(item.score, [...(groups.get(item.score) ?? []), item]);
  }
  return [...groups.values()].filter((group) => group.length > 1 && group.some((item) => !Number.isInteger(item.moderatorRank)));
}

/** Parse a keyset cursor for the public leaderboard's unique one-based rank. */
export function parseLeaderboardRankCursor(value: unknown): number | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !/^[1-9][0-9]{0,15}$/.test(value)) return undefined;
  const rank = Number(value);
  return Number.isSafeInteger(rank) ? rank : undefined;
}
