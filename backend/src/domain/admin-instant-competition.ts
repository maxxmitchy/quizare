export type CompetitionMode = "STANDARD" | "ADMIN_INSTANT_COMPETITION";
export type ReviewMode = "MODERATOR_REVIEW" | "ADMIN_ZERO_REVIEW";
export type WinnerPolicy = "LEADERBOARD" | "FIRST_PERFECT_COMPLETION";

export interface InstantCompetitionWinner {
  attemptId: string;
  userId: string;
  userName: string;
  handle: string;
  score: number;
  correctCount: number;
  totalQuestions: number;
  totalResponseMs: number;
  acceptedAtMs: number;
  confirmedAtMs: number;
  qualificationReason: "FIRST_PERFECT_COMPLETION";
  integrityState: "VERIFIED";
  idempotencyKey: string;
}

export interface PublicInstantCompetitionWinner {
  attemptId: string;
  userName: string;
  handle: string;
  score: number;
  correctCount: number;
  totalQuestions: number;
  totalResponseMs: number;
  acceptedAtMs: number;
  confirmedAtMs: number;
  qualificationReason: "FIRST_PERFECT_COMPLETION";
}

export interface InstantCompetitionConfig {
  closingTimeMs: number;
  zeroModeratorReviewAcknowledged: true;
  publishedAtMs: number;
  publishedBy: string;
  endedWithoutWinnerAtMs?: number | null;
  cancelledAtMs?: number | null;
  cancelledBy?: string | null;
  cancelReason?: string | null;
  winner?: PublicInstantCompetitionWinner | null;
}

export type InstantCompetitionPhase =
  | "CANCELLED"
  | "WON"
  | "UPCOMING"
  | "LIVE"
  | "ENDED_NO_WINNER";

export const MIN_INSTANT_START_LEAD_MS = 60_000;
export const DEFAULT_INSTANT_WINDOW_DURATION_MS = 60 * 60 * 1000;
export const MAX_INSTANT_WINDOW_DURATION_MS = 30 * 24 * 60 * 60 * 1000;

export function isAdminInstantCompetition(
  quiz: { competitionMode?: unknown } | null | undefined,
): boolean {
  return quiz?.competitionMode === "ADMIN_INSTANT_COMPETITION";
}

export function resolveInstantCompetitionClosingTimeMs(quiz: {
  startTimeMs?: unknown;
  endTimeMs?: unknown;
  durationSeconds?: unknown;
  instantCompetition?: { closingTimeMs?: unknown } | null;
}): number {
  const configured = Number(quiz.instantCompetition?.closingTimeMs);
  if (Number.isFinite(configured) && configured > 0) return configured;
  const endTime = Number(quiz.endTimeMs);
  if (Number.isFinite(endTime) && endTime > 0) return endTime;
  const start = Number(quiz.startTimeMs);
  const duration = Number(quiz.durationSeconds);
  if (Number.isFinite(start) && start > 0 && Number.isFinite(duration) && duration > 0) {
    return start + duration * 1000;
  }
  return 0;
}

export function resolveInstantCompetitionPhase(
  quiz: {
    status?: unknown;
    startTimeMs?: unknown;
    endTimeMs?: unknown;
    durationSeconds?: unknown;
    instantCompetition?: {
      closingTimeMs?: unknown;
      winner?: unknown;
      cancelledAtMs?: unknown;
      endedWithoutWinnerAtMs?: unknown;
    } | null;
  },
  nowMs: number = Date.now(),
): InstantCompetitionPhase {
  if (quiz.status === "CANCELLED" || quiz.status === "SUSPENDED" || quiz.instantCompetition?.cancelledAtMs) {
    return "CANCELLED";
  }
  if (quiz.instantCompetition?.winner) {
    return "WON";
  }
  const startTimeMs = Number(quiz.startTimeMs ?? 0);
  const closingTimeMs = resolveInstantCompetitionClosingTimeMs(quiz);
  if (quiz.instantCompetition?.endedWithoutWinnerAtMs || quiz.status === "RESULTS_FINALIZED") {
    return "ENDED_NO_WINNER";
  }
  if (Number.isFinite(closingTimeMs) && closingTimeMs > 0 && nowMs >= closingTimeMs) {
    return "ENDED_NO_WINNER";
  }
  if (Number.isFinite(startTimeMs) && startTimeMs > 0 && nowMs >= startTimeMs) {
    return "LIVE";
  }
  return "UPCOMING";
}

export function resolveEffectiveInstantQuizStatus(
  quiz: {
    status?: unknown;
    startTimeMs?: unknown;
    endTimeMs?: unknown;
    durationSeconds?: unknown;
    instantCompetition?: {
      closingTimeMs?: unknown;
      winner?: unknown;
      cancelledAtMs?: unknown;
      endedWithoutWinnerAtMs?: unknown;
    } | null;
  },
  nowMs: number = Date.now(),
): string {
  const phase = resolveInstantCompetitionPhase(quiz, nowMs);
  switch (phase) {
    case "CANCELLED":
      return quiz.status === "SUSPENDED" ? "SUSPENDED" : "CANCELLED";
    case "WON":
    case "ENDED_NO_WINNER":
      return "RESULTS_FINALIZED";
    case "LIVE":
      return "LIVE";
    case "UPCOMING":
    default:
      return "REGISTRATION_OPEN";
  }
}

export function instantWinnerIdempotencyKey(quizId: string, attemptId: string): string {
  return `instant_winner_${quizId}_${attemptId}`;
}

export interface PerfectWinnerCandidateInput {
  competitionMode?: unknown;
  isAdminPreview: boolean;
  userId: string;
  creatorId: string;
  attemptStatus: string;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  totalQuestions: number;
  focusLossCount: number;
  acceptedAtMs: number;
  startTimeMs: number;
  closingTimeMs: number;
  quizStatus: string;
}

export interface PerfectWinnerEvaluation {
  eligible: boolean;
  reason:
    | "QUALIFIED"
    | "NOT_INSTANT_COMPETITION"
    | "ADMIN_PREVIEW_EXCLUDED"
    | "CREATOR_INELIGIBLE"
    | "QUIZ_NOT_LIVE"
    | "ATTEMPT_NOT_SUBMITTED"
    | "INTEGRITY_FLAGGED"
    | "OUTSIDE_COMPETITION_WINDOW"
    | "IMPERFECT_OR_INCOMPLETE";
}

export function evaluateFirstPerfectWinnerCandidate(
  input: PerfectWinnerCandidateInput,
): PerfectWinnerEvaluation {
  if (input.competitionMode !== "ADMIN_INSTANT_COMPETITION") {
    return { eligible: false, reason: "NOT_INSTANT_COMPETITION" };
  }
  if (input.isAdminPreview) {
    return { eligible: false, reason: "ADMIN_PREVIEW_EXCLUDED" };
  }
  if (!input.userId || input.userId === input.creatorId) {
    return { eligible: false, reason: "CREATOR_INELIGIBLE" };
  }
  if (input.quizStatus !== "LIVE") {
    return { eligible: false, reason: "QUIZ_NOT_LIVE" };
  }
  if (input.attemptStatus !== "SUBMITTED") {
    return { eligible: false, reason: "ATTEMPT_NOT_SUBMITTED" };
  }
  if (input.focusLossCount >= 3) {
    return { eligible: false, reason: "INTEGRITY_FLAGGED" };
  }
  if (
    !Number.isFinite(input.acceptedAtMs)
    || !Number.isFinite(input.startTimeMs)
    || !Number.isFinite(input.closingTimeMs)
    || input.acceptedAtMs < input.startTimeMs
    || input.acceptedAtMs > input.closingTimeMs
  ) {
    return { eligible: false, reason: "OUTSIDE_COMPETITION_WINDOW" };
  }
  if (
    !Number.isSafeInteger(input.totalQuestions)
    || input.totalQuestions < 1
    || input.correctCount !== input.totalQuestions
    || input.incorrectCount !== 0
    || input.unansweredCount !== 0
  ) {
    return { eligible: false, reason: "IMPERFECT_OR_INCOMPLETE" };
  }
  return { eligible: true, reason: "QUALIFIED" };
}

export interface PerfectCompletionTieCandidate {
  attemptId: string;
  acceptedAtMs: number;
  totalResponseMs: number;
}

/**
 * Deterministic comparator for simultaneous perfect-completion candidates:
 * 1) Earliest server-accepted completion timestamp
 * 2) Fastest total response time in milliseconds
 * 3) Stable lexicographical attemptId fallback
 */
export function comparePerfectCompletionCandidates(
  a: PerfectCompletionTieCandidate,
  b: PerfectCompletionTieCandidate,
): number {
  if (a.acceptedAtMs !== b.acceptedAtMs) return a.acceptedAtMs - b.acceptedAtMs;
  if (a.totalResponseMs !== b.totalResponseMs) return a.totalResponseMs - b.totalResponseMs;
  return a.attemptId.localeCompare(b.attemptId);
}

export function canAdminEditInstantCompetition(
  quiz: {
    competitionMode?: unknown;
    status?: unknown;
    startTimeMs?: unknown;
    instantCompetition?: { winner?: unknown; cancelledAtMs?: unknown } | null;
  },
  isAdmin: boolean,
  nowMs: number,
  hasOfficialAttempt: boolean,
): boolean {
  if (!isAdmin || !isAdminInstantCompetition(quiz)) return false;
  if (quiz.status === "CANCELLED" || quiz.status === "SUSPENDED" || quiz.status === "RESULTS_FINALIZED") return false;
  if (quiz.instantCompetition?.winner || quiz.instantCompetition?.cancelledAtMs) return false;
  if (hasOfficialAttempt) return false;
  const startTimeMs = Number(quiz.startTimeMs ?? 0);
  return Number.isFinite(startTimeMs) && nowMs < startTimeMs;
}

export function canAdminCancelInstantCompetition(
  quiz: {
    competitionMode?: unknown;
    status?: unknown;
    instantCompetition?: { winner?: unknown; cancelledAtMs?: unknown } | null;
  },
  isAdmin: boolean,
): boolean {
  if (!isAdmin || !isAdminInstantCompetition(quiz)) return false;
  if (quiz.status === "CANCELLED" || quiz.status === "RESULTS_FINALIZED") return false;
  if (quiz.instantCompetition?.winner || quiz.instantCompetition?.cancelledAtMs) return false;
  return true;
}

export function toPublicInstantWinner(
  winner: Partial<InstantCompetitionWinner> | null | undefined,
): PublicInstantCompetitionWinner | null {
  if (!winner || typeof winner !== "object" || typeof winner.attemptId !== "string" || !winner.attemptId) {
    return null;
  }
  return {
    attemptId: winner.attemptId,
    userName: typeof winner.userName === "string" && winner.userName.trim() ? winner.userName : "QUIZARE member",
    handle: typeof winner.handle === "string" ? winner.handle : "",
    score: Number(winner.score ?? 0),
    correctCount: Number(winner.correctCount ?? 0),
    totalQuestions: Number(winner.totalQuestions ?? 0),
    totalResponseMs: Number(winner.totalResponseMs ?? 0),
    acceptedAtMs: Number(winner.acceptedAtMs ?? 0),
    confirmedAtMs: Number(winner.confirmedAtMs ?? 0),
    qualificationReason: "FIRST_PERFECT_COMPLETION",
  };
}
