export const REWARD_WINNER_RULE = "FIRST_PERFECT_SCORE" as const;

/** Reward Challenges are opt-in outside production while live-money approval is pending. */
export function canCreateOrActivateRewardChallenges(env: NodeJS.ProcessEnv): boolean {
  return env.QUIZARE_REWARD_CHALLENGES_ENABLED === "true" && ["development", "test", "staging"].includes(env.NODE_ENV ?? "");
}


export type RewardChallengeStatus =
  | "DRAFT"
  | "AWAITING_REVIEW"
  | "AWAITING_FUNDING"
  | "LIVE"
  | "WINNER_PENDING_VERIFICATION"
  | "AWARDED"
  | "PAID"
  | "EXPIRED"
  | "REFUND_PENDING"
  | "REFUNDED"
  | "CANCELLED";

export type RewardFundingStatus =
  | "NOT_REQUIRED"
  | "PENDING"
  | "VERIFIED"
  | "FAILED"
  | "RECONCILIATION_REQUIRED"
  | "REFUND_PENDING"
  | "REFUNDED";

export type RewardClaimStatus =
  | "OPEN"
  | "RESERVED"
  | "AWAITING_REVIEW"
  | "CONFIRMED"
  | "DISQUALIFIED"
  | "SETTLED";

export type RewardPayoutStatus =
  | "NOT_CREATED"
  | "PENDING"
  | "PROCESSING"
  | "PAID"
  | "FAILED"
  | "REVERSED"
  | "RECONCILIATION_REQUIRED";

export interface RewardChallengeConfig {
  quizId: string;
  creatorId: string;
  amountMinor: number;
  currency: string;
  startsAtMs: number;
  endsAtMs: number;
  winnerRule: typeof REWARD_WINNER_RULE;
}

export interface RewardQualifier {
  attemptId: string;
  quizId: string;
  userId: string;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  totalQuestions: number;
  /** Assigned by the trusted backend from the committed server transaction. */
  acceptedOrdinal: number;
  /** Server timestamp captured when the qualifying submission is accepted. */
  acceptedAtMs: number;
}

export interface RewardClaim {
  quizId: string;
  amountMinor: number;
  currency: string;
  status: RewardClaimStatus;
  provisionalWinnerUserId: string | null;
  provisionalWinnerAttemptId: string | null;
  confirmedWinnerUserId: string | null;
  confirmedWinnerAttemptId: string | null;
  reservedAtMs: number | null;
  confirmedAtMs: number | null;
  provisionalWinnerOrdinal?: number | null;
}

export interface RewardFundingRecord {
  id: string;
  quizId: string;
  creatorId: string;
  amountMinor: number;
  currency: string;
  provider: "TRANSACTPAY" | "PAYSTACK" | "FLUTTERWAVE" | "SANDBOX";
  providerReference: string;
  status: RewardFundingStatus;
}

export interface RewardPayoutRecord {
  id: string;
  quizId: string;
  claimId: string;
  userId: string;
  amountMinor: number;
  currency: string;
  status: RewardPayoutStatus;
  providerReference?: string;
}

export type RewardValidation<T> = { ok: true; value: T } | { ok: false; message: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isValidId = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const isPositiveMinorAmount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 1_000_000_000_000;

export function validateRewardChallengeConfig(
  raw: unknown,
  nowMs: number,
): RewardValidation<RewardChallengeConfig> {
  if (!isRecord(raw)) return { ok: false, message: "A reward challenge configuration is required." };
  if (!isValidId(raw.quizId) || !isValidId(raw.creatorId)) {
    return { ok: false, message: "A valid quiz and creator reference are required." };
  }
  if (!isPositiveMinorAmount(raw.amountMinor)) {
    return { ok: false, message: "Reward amount must be a positive whole number of minor currency units." };
  }
  if (typeof raw.currency !== "string" || !/^[A-Za-z]{3}$/.test(raw.currency)) {
    return { ok: false, message: "Reward currency must be a valid three-letter currency code." };
  }
  if (!Number.isSafeInteger(raw.startsAtMs) || Number(raw.startsAtMs) <= nowMs) {
    return { ok: false, message: "Reward challenge start time must be in the future." };
  }
  if (!Number.isSafeInteger(raw.endsAtMs) || Number(raw.endsAtMs) <= Number(raw.startsAtMs)) {
    return { ok: false, message: "Reward challenge expiry must be after its start time." };
  }
  if (raw.winnerRule !== REWARD_WINNER_RULE) {
    return { ok: false, message: "Reward challenges must use the first-perfect-score winner rule." };
  }
  return {
    ok: true,
    value: {
      quizId: raw.quizId,
      creatorId: raw.creatorId,
      amountMinor: raw.amountMinor,
      currency: raw.currency.toUpperCase(),
      startsAtMs: Number(raw.startsAtMs),
      endsAtMs: Number(raw.endsAtMs),
      winnerRule: REWARD_WINNER_RULE,
    },
  };
}

/** A Reward Challenge accepts attempts only while funded and inside its live window.
 * WINNER_PENDING_VERIFICATION remains open so later perfect-score candidates are retained.
 */
export function isRewardParticipationOpen(input: {
  challengeType: unknown;
  challengeStatus: unknown;
  fundingStatus: unknown;
  endsAtMs: unknown;
  nowMs: number;
}): boolean {
  if (input.challengeType !== "REWARD") return true;
  const endsAtMs = Number(input.endsAtMs);
  return ["LIVE", "WINNER_PENDING_VERIFICATION"].includes(String(input.challengeStatus))
    && input.fundingStatus === "VERIFIED"
    && Number.isSafeInteger(endsAtMs) && endsAtMs > 0
    && Number.isSafeInteger(input.nowMs) && input.nowMs > 0
    && input.nowMs <= endsAtMs;
}

/** Assign an ordinal only to the final answer of an eligible, funded challenge. */
export function allocateRewardAcceptanceOrdinal(input: {
  challengeType: unknown;
  challengeStatus: unknown;
  fundingStatus: unknown;
  endsAtMs: unknown;
  acceptedSubmissionCount: unknown;
  isAdminPreview: boolean;
  isFinalSubmission: boolean;
  acceptedAtMs: number;
}): number | null {
  const count = Number(input.acceptedSubmissionCount ?? 0);
  const endsAtMs = Number(input.endsAtMs);
  if (input.challengeType !== "REWARD"
    || input.isAdminPreview
    || !input.isFinalSubmission
    || !["LIVE", "WINNER_PENDING_VERIFICATION"].includes(String(input.challengeStatus))
    || input.fundingStatus !== "VERIFIED"
    || !Number.isSafeInteger(endsAtMs)
    || !Number.isSafeInteger(input.acceptedAtMs)
    || input.acceptedAtMs < 1
    || input.acceptedAtMs > endsAtMs
    || !Number.isSafeInteger(count)
    || count < 0
    || count >= Number.MAX_SAFE_INTEGER) return null;
  return count + 1;
}

/** A reward qualifier must be a complete, exact, all-correct submission. */
export function isPerfectScoreQualifier(candidate: Omit<RewardQualifier, "acceptedOrdinal" | "acceptedAtMs">): boolean {
  return isValidId(candidate.attemptId)
    && isValidId(candidate.quizId)
    && isValidId(candidate.userId)
    && Number.isSafeInteger(candidate.totalQuestions)
    && candidate.totalQuestions > 0
    && candidate.correctCount === candidate.totalQuestions
    && candidate.incorrectCount === 0
    && candidate.unansweredCount === 0;
}

/**
 * Orders candidates by the ordinal assigned inside the trusted Firestore
 * transaction. Client timestamps and client-supplied ordering are never used.
 */
export function selectFirstPerfectScoreQualifier(candidates: RewardQualifier[]): RewardQualifier | null {
  const eligible = candidates
    .filter((candidate) => isPerfectScoreQualifier(candidate))
    .filter((candidate) => Number.isSafeInteger(candidate.acceptedOrdinal) && candidate.acceptedOrdinal > 0)
    .filter((candidate) => Number.isSafeInteger(candidate.acceptedAtMs) && candidate.acceptedAtMs > 0)
    .sort((a, b) => a.acceptedOrdinal - b.acceptedOrdinal);
  return eligible[0] ?? null;
}

export function canAcceptRewardQualifier(
  challengeStatus: RewardChallengeStatus,
  fundingStatus: RewardFundingStatus,
  claimStatus: RewardClaimStatus,
  nowMs: number,
  endsAtMs: number,
): boolean {
  return ["LIVE", "WINNER_PENDING_VERIFICATION"].includes(challengeStatus)
    && fundingStatus === "VERIFIED"
    && ["OPEN", "RESERVED", "AWAITING_REVIEW", "DISQUALIFIED"].includes(claimStatus)
    && Number.isSafeInteger(nowMs)
    && Number.isSafeInteger(endsAtMs)
    && nowMs <= endsAtMs;
}

export function reserveRewardClaim(
  claim: RewardClaim,
  qualifier: RewardQualifier,
  nowMs: number,
): RewardClaim | null {
  if (claim.status !== "OPEN" || !isPerfectScoreQualifier(qualifier)) return null;
  if (qualifier.quizId !== claim.quizId || !Number.isSafeInteger(qualifier.acceptedOrdinal) || qualifier.acceptedOrdinal < 1) return null;
  if (!Number.isSafeInteger(qualifier.acceptedAtMs) || qualifier.acceptedAtMs < 1) return null;
  if (!Number.isSafeInteger(nowMs) || nowMs < 1) return null;
  return {
    ...claim,
    status: "RESERVED",
    provisionalWinnerUserId: qualifier.userId,
    provisionalWinnerAttemptId: qualifier.attemptId,
    reservedAtMs: nowMs,
    provisionalWinnerOrdinal: qualifier.acceptedOrdinal,
  };
}

/** Keep the earliest server-accepted perfect score as provisional until review begins.
 * Later-arriving scoring work may belong to an earlier accepted submission, so
 * a RESERVED claim can be corrected by a lower trusted ordinal. Once review
 * starts, the provisional candidate is frozen and later candidates are retained.
 */
export function considerRewardQualifier(
  claim: RewardClaim,
  qualifier: RewardQualifier,
  nowMs: number,
): RewardClaim | null {
  if (!isPerfectScoreQualifier(qualifier)
    || qualifier.quizId !== claim.quizId
    || !Number.isSafeInteger(qualifier.acceptedOrdinal)
    || qualifier.acceptedOrdinal < 1
    || !Number.isSafeInteger(qualifier.acceptedAtMs)
    || qualifier.acceptedAtMs < 1
    || !Number.isSafeInteger(nowMs)
    || nowMs < 1) return null;

  if (claim.status === "OPEN") return reserveRewardClaim(claim, qualifier, nowMs);
  if (claim.status !== "RESERVED") return null;

  const currentOrdinal = Number(claim.provisionalWinnerOrdinal ?? Number.MAX_SAFE_INTEGER);
  if (qualifier.acceptedOrdinal >= currentOrdinal) return claim;
  return {
    ...claim,
    status: "RESERVED",
    provisionalWinnerUserId: qualifier.userId,
    provisionalWinnerAttemptId: qualifier.attemptId,
    reservedAtMs: nowMs,
    provisionalWinnerOrdinal: qualifier.acceptedOrdinal,
  };
}

export function requireRewardClaimReview(claim: RewardClaim): RewardClaim | null {
  if (claim.status !== "RESERVED") return null;
  return { ...claim, status: "AWAITING_REVIEW" };
}

export function confirmRewardWinner(claim: RewardClaim, nowMs: number): RewardClaim | null {
  if (claim.status !== "AWAITING_REVIEW") return null;
  if (!claim.provisionalWinnerUserId || !claim.provisionalWinnerAttemptId || !Number.isSafeInteger(nowMs) || nowMs < 1) return null;
  return {
    ...claim,
    status: "CONFIRMED",
    confirmedWinnerUserId: claim.provisionalWinnerUserId,
    confirmedWinnerAttemptId: claim.provisionalWinnerAttemptId,
    confirmedAtMs: nowMs,
  };
}

export function disqualifyRewardWinner(claim: RewardClaim): RewardClaim | null {
  if (!["RESERVED", "AWAITING_REVIEW", "CONFIRMED"].includes(claim.status)) return null;
  return {
    ...claim,
    status: "DISQUALIFIED",
    provisionalWinnerUserId: null,
    provisionalWinnerAttemptId: null,
    confirmedWinnerUserId: null,
    confirmedWinnerAttemptId: null,
    reservedAtMs: null,
    confirmedAtMs: null,
    provisionalWinnerOrdinal: null,
  };
}

export function reopenRewardClaimAfterDisqualification(claim: RewardClaim): RewardClaim | null {
  if (claim.status !== "DISQUALIFIED") return null;
  return {
    ...claim,
    status: "OPEN",
    provisionalWinnerUserId: null,
    provisionalWinnerAttemptId: null,
    confirmedWinnerUserId: null,
    confirmedWinnerAttemptId: null,
    reservedAtMs: null,
    confirmedAtMs: null,
    provisionalWinnerOrdinal: null,
  };
}

/** Reopens a disqualified claim and reserves the earliest remaining eligible candidate. */
export function promoteNextRewardQualifier(
  claim: RewardClaim,
  candidates: RewardQualifier[],
  disqualifiedAttemptIds: string[],
  nowMs: number,
): RewardClaim | null {
  const reopened = reopenRewardClaimAfterDisqualification(claim);
  if (!reopened) return null;
  const excluded = new Set(disqualifiedAttemptIds);
  const next = selectFirstPerfectScoreQualifier(candidates.filter((candidate) => !excluded.has(candidate.attemptId)));
  return next ? reserveRewardClaim(reopened, next, nowMs) : reopened;
}

export function canSettleRewardPayout(claim: RewardClaim, fundingStatus: RewardFundingStatus): boolean {
  return claim.status === "CONFIRMED"
    && fundingStatus === "VERIFIED"
    && Boolean(claim.confirmedWinnerUserId)
    && Boolean(claim.confirmedWinnerAttemptId)
    && Number.isSafeInteger(claim.amountMinor)
    && claim.amountMinor > 0;
}

export function canRefundReward(
  challengeStatus: RewardChallengeStatus,
  fundingStatus: RewardFundingStatus,
  claimStatus: RewardClaimStatus,
  nowMs: number,
  endsAtMs: number,
): boolean {
  return challengeStatus === "EXPIRED"
    && fundingStatus === "VERIFIED"
    && claimStatus === "OPEN"
    && Number.isSafeInteger(nowMs)
    && Number.isSafeInteger(endsAtMs)
    && nowMs > endsAtMs;
}
