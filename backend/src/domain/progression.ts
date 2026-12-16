export const PROGRESSION_EVENTS = ["QUIZ_COMPLETED", "QUIZ_WON"] as const;
export type ProgressionEvent = typeof PROGRESSION_EVENTS[number];
export type LevelThreshold = { level: number; title: string; pointsRequired: number };
export type MilestoneDefinition = { id: string; title: string; description: string; event: "QUIZZES_COMPLETED" | "QUIZZES_WON"; threshold: number };
export type ProgressionRulesetInput = { name: string; version: string; pointsByEvent: Partial<Record<ProgressionEvent, number>>; caps: { perQuizPoints: number; dailyPoints: number }; levels: LevelThreshold[]; milestones: MilestoneDefinition[] };
export type ProgressionValidation = { ok: true; value: ProgressionRulesetInput } | { ok: false; message: string };
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

export function validateProgressionRuleset(value: unknown): ProgressionValidation {
  if (!isRecord(value)) return { ok: false, message: "A progression ruleset object is required." };
  const name = typeof value.name === "string" ? value.name.trim() : "";
  const version = typeof value.version === "string" ? value.version.trim() : "";
  if (name.length < 3 || name.length > 80) return { ok: false, message: "Ruleset name must be between 3 and 80 characters." };
  if (!/^[a-zA-Z0-9._-]{1,40}$/.test(version)) return { ok: false, message: "Ruleset version must be 1–40 letters, numbers, dots, underscores or hyphens." };
  if (!isRecord(value.pointsByEvent)) return { ok: false, message: "Provide pointsByEvent with explicitly approved event values." };
  const pointsByEvent: Partial<Record<ProgressionEvent, number>> = {};
  for (const key of Object.keys(value.pointsByEvent)) {
    if (!(PROGRESSION_EVENTS as readonly string[]).includes(key)) return { ok: false, message: `Unsupported points event: ${key}.` };
    const points = value.pointsByEvent[key];
    if (!Number.isSafeInteger(points) || Number(points) < 0 || Number(points) > 100_000) return { ok: false, message: `Points for ${key} must be a whole number between 0 and 100000.` };
    pointsByEvent[key as ProgressionEvent] = Number(points);
  }
  if (!isRecord(value.caps) || !Number.isSafeInteger(value.caps.perQuizPoints) || Number(value.caps.perQuizPoints) < 0 || Number(value.caps.perQuizPoints) > 1_000_000 || !Number.isSafeInteger(value.caps.dailyPoints) || Number(value.caps.dailyPoints) < 0 || Number(value.caps.dailyPoints) > 1_000_000) return { ok: false, message: "Provide non-negative whole-number per-quiz and daily points caps." };
  const caps = { perQuizPoints: Number(value.caps.perQuizPoints), dailyPoints: Number(value.caps.dailyPoints) };
  if (!Array.isArray(value.levels) || value.levels.length < 1 || value.levels.length > 100) return { ok: false, message: "Provide between 1 and 100 level thresholds." };
  const levels: LevelThreshold[] = [];
  let previousPoints = -1;
  for (let index = 0; index < value.levels.length; index += 1) {
    const item = value.levels[index];
    if (!isRecord(item) || !Number.isSafeInteger(item.level) || item.level !== index + 1 || typeof item.title !== "string" || item.title.trim().length < 2 || item.title.trim().length > 40 || !Number.isSafeInteger(item.pointsRequired) || Number(item.pointsRequired) < 0 || Number(item.pointsRequired) <= previousPoints) return { ok: false, message: "Levels must be sequential, titled, and use strictly increasing non-negative point thresholds." };
    levels.push({ level: Number(item.level), title: item.title.trim(), pointsRequired: Number(item.pointsRequired) });
    previousPoints = Number(item.pointsRequired);
  }
  if (levels[0]?.pointsRequired !== 0) return { ok: false, message: "The first level must begin at zero points." };
  if (!Array.isArray(value.milestones) || value.milestones.length > 100) return { ok: false, message: "Milestones must be an array containing no more than 100 definitions." };
  const milestones: MilestoneDefinition[] = [];
  const milestoneIds = new Set<string>();
  for (const item of value.milestones) {
    if (!isRecord(item) || typeof item.id !== "string" || !/^[a-zA-Z0-9_-]{2,64}$/.test(item.id) || milestoneIds.has(item.id) || typeof item.title !== "string" || item.title.trim().length < 2 || item.title.trim().length > 80 || typeof item.description !== "string" || item.description.trim().length < 5 || item.description.trim().length > 240 || !["QUIZZES_COMPLETED", "QUIZZES_WON"].includes(String(item.event)) || !Number.isSafeInteger(item.threshold) || Number(item.threshold) < 1 || Number(item.threshold) > 1_000_000) return { ok: false, message: "Each milestone needs a unique ID, title, description, supported event and positive whole-number threshold." };
    milestoneIds.add(item.id);
    milestones.push({ id: item.id, title: item.title.trim(), description: item.description.trim(), event: item.event as MilestoneDefinition["event"], threshold: Number(item.threshold) });
  }
  return { ok: true, value: { name, version, pointsByEvent, caps, levels, milestones } };
}

export type ProgressionLevel = { level: number; title: string; pointsRequired: number; nextLevel: number | null; nextLevelPointsRequired: number | null; pointsIntoLevel: number; pointsToNextLevel: number | null; progressPercent: number };
export function calculateProgressionLevel(points: number, levels: LevelThreshold[]): ProgressionLevel | null {
  if (!Number.isSafeInteger(points) || points < 0 || levels.length === 0) return null;
  const ordered = [...levels].sort((a, b) => a.level - b.level);
  let current = ordered[0]!;
  for (const threshold of ordered) { if (threshold.pointsRequired <= points) current = threshold; else break; }
  const next = ordered.find((item) => item.level > current.level) ?? null;
  if (!next) return { level: current.level, title: current.title, pointsRequired: current.pointsRequired, nextLevel: null, nextLevelPointsRequired: null, pointsIntoLevel: points - current.pointsRequired, pointsToNextLevel: null, progressPercent: 100 };
  const span = next.pointsRequired - current.pointsRequired;
  const into = points - current.pointsRequired;
  return { level: current.level, title: current.title, pointsRequired: current.pointsRequired, nextLevel: next.level, nextLevelPointsRequired: next.pointsRequired, pointsIntoLevel: into, pointsToNextLevel: next.pointsRequired - points, progressPercent: Math.max(0, Math.min(100, Math.floor((into / span) * 100))) };
}
export function progressionAwardId(quizId: string, uid: string, rulesetVersion: string, event: ProgressionEvent): string {
  return `award_${quizId}_${uid}_${rulesetVersion}_${event}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 180);
}

export type MilestoneProgress = {
  id: string;
  title: string;
  description: string;
  event: MilestoneDefinition["event"];
  threshold: number;
  currentValue: number;
  progressPercent: number;
  earned: boolean;
};

export function calculateMilestoneProgress(
  definitions: MilestoneDefinition[],
  counts: { quizzesCompleted: number; quizzesWon: number },
  earnedMilestoneIds: readonly string[],
): MilestoneProgress[] {
  const earned = new Set(earnedMilestoneIds);
  return definitions.map((item) => {
    const currentValue = item.event === "QUIZZES_WON" ? counts.quizzesWon : counts.quizzesCompleted;
    const isEarned = earned.has(item.id);
    return {
      id: item.id,
      title: item.title,
      description: item.description,
      event: item.event,
      threshold: item.threshold,
      currentValue,
      progressPercent: isEarned ? 100 : Math.max(0, Math.min(100, Math.floor((currentValue / item.threshold) * 100))),
      earned: isEarned,
    };
  });
}


/** Only published, verified leaderboard rows can earn progression awards. */
export function eligibleProgressionEntries(entries: readonly Record<string, unknown>[]): Record<string, unknown>[] {
  return entries.filter((entry) =>
    typeof entry.userId === "string" && entry.userId.trim().length > 0 &&
    entry.completionStatus === "VERIFIED" &&
    Number.isSafeInteger(entry.rank) && Number(entry.rank) >= 1
  );
}
