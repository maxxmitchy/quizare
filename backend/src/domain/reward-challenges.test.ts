import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  REWARD_WINNER_RULE,
  canCreateOrActivateRewardChallenges,
  allocateRewardAcceptanceOrdinal,
  canAcceptRewardQualifier,
  canRefundReward,
  canSettleRewardPayout,
  considerRewardQualifier,
  confirmRewardWinner,
  disqualifyRewardWinner,
  isPerfectScoreQualifier,
  isRewardParticipationOpen,
  reserveRewardClaim,
  requireRewardClaimReview,
  promoteNextRewardQualifier,
  reopenRewardClaimAfterDisqualification,
  selectFirstPerfectScoreQualifier,
  validateRewardChallengeConfig,
  type RewardClaim,
  type RewardQualifier,
} from "./reward-challenges.js";

const config = () => ({
  quizId: "quiz_123",
  creatorId: "creator_123",
  amountMinor: 10_000_000,
  currency: "ngn",
  startsAtMs: 2_000,
  endsAtMs: 5_000,
  winnerRule: REWARD_WINNER_RULE,
});

const qualifier = (attemptId: string, acceptedOrdinal: number, extra: Partial<RewardQualifier> = {}): RewardQualifier => ({
  attemptId,
  quizId: "quiz_123",
  userId: `user_${attemptId}`,
  correctCount: 10,
  incorrectCount: 0,
  unansweredCount: 0,
  totalQuestions: 10,
  acceptedOrdinal,
  acceptedAtMs: 3_000 + acceptedOrdinal,
  ...extra,
});

const claim = (overrides: Partial<RewardClaim> = {}): RewardClaim => ({
  quizId: "quiz_123",
  amountMinor: 10_000_000,
  currency: "NGN",
  status: "OPEN",
  provisionalWinnerUserId: null,
  provisionalWinnerAttemptId: null,
  confirmedWinnerUserId: null,
  confirmedWinnerAttemptId: null,
  reservedAtMs: null,
  confirmedAtMs: null,
  ...overrides,
});

describe("Reward Challenge domain foundation", () => {
  it("requires an explicit opt-in and always blocks new Reward Challenge activation in production", () => {
    assert.equal(canCreateOrActivateRewardChallenges({ NODE_ENV: "test" } as NodeJS.ProcessEnv), false);
    assert.equal(canCreateOrActivateRewardChallenges({ NODE_ENV: "test", QUIZARE_REWARD_CHALLENGES_ENABLED: "true" } as NodeJS.ProcessEnv), true);
    assert.equal(canCreateOrActivateRewardChallenges({ NODE_ENV: "production", QUIZARE_REWARD_CHALLENGES_ENABLED: "true" } as NodeJS.ProcessEnv), false);
    assert.equal(canCreateOrActivateRewardChallenges({ QUIZARE_REWARD_CHALLENGES_ENABLED: "true" } as NodeJS.ProcessEnv), false);
    assert.equal(canCreateOrActivateRewardChallenges({ NODE_ENV: "development", QUIZARE_REWARD_CHALLENGES_ENABLED: "TRUE" } as NodeJS.ProcessEnv), false);
  });

  it("validates and normalizes a funded-reward configuration", () => {
    const result = validateRewardChallengeConfig(config(), 1_000);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.currency, "NGN");
      assert.equal(result.value.amountMinor, 10_000_000);
      assert.equal(result.value.winnerRule, "FIRST_PERFECT_SCORE");
    }
  });

  it("rejects zero, fractional, unsafe and excessive reward amounts", () => {
    for (const amountMinor of [0, -1, 1.5, Number.MAX_SAFE_INTEGER, "1000"]) {
      assert.equal(validateRewardChallengeConfig({ ...config(), amountMinor }, 1_000).ok, false);
    }
  });

  it("rejects invalid currency, dates, identifiers and winner rules", () => {
    assert.equal(validateRewardChallengeConfig({ ...config(), currency: "NG" }, 1_000).ok, false);
    assert.equal(validateRewardChallengeConfig({ ...config(), startsAtMs: 1_000 }, 1_000).ok, false);
    assert.equal(validateRewardChallengeConfig({ ...config(), endsAtMs: 2_000 }, 1_000).ok, false);
    assert.equal(validateRewardChallengeConfig({ ...config(), quizId: "../bad" }, 1_000).ok, false);
    assert.equal(validateRewardChallengeConfig({ ...config(), winnerRule: "HIGHEST_SCORE" }, 1_000).ok, false);
  });

  it("keeps reward participation open only while funded and within the live window", () => {
    const base = {
      challengeType: "REWARD", challengeStatus: "LIVE",
      fundingStatus: "VERIFIED", endsAtMs: 5_000, nowMs: 4_999,
    };
    assert.equal(isRewardParticipationOpen(base), true);
    assert.equal(isRewardParticipationOpen({ ...base, challengeStatus: "WINNER_PENDING_VERIFICATION" }), true);
    assert.equal(isRewardParticipationOpen({ ...base, nowMs: 5_001 }), false);
    assert.equal(isRewardParticipationOpen({ ...base, challengeStatus: "EXPIRED" }), false);
    assert.equal(isRewardParticipationOpen({ ...base, challengeStatus: "REFUND_PENDING" }), false);
    assert.equal(isRewardParticipationOpen({ ...base, fundingStatus: "PENDING" }), false);
    assert.equal(isRewardParticipationOpen({ ...base, endsAtMs: 0 }), false);
    assert.equal(isRewardParticipationOpen({ ...base, challengeType: "STANDARD" }), true);
  });

  it("allocates server acceptance ordinals only for final submissions in funded active challenges", () => {
    const base = {
      challengeType: "REWARD",
      challengeStatus: "LIVE",
      fundingStatus: "VERIFIED",
      endsAtMs: 5_000,
      acceptedSubmissionCount: 7,
      isAdminPreview: false,
      isFinalSubmission: true,
      acceptedAtMs: 4_000,
    };
    assert.equal(allocateRewardAcceptanceOrdinal(base), 8);
    assert.equal(allocateRewardAcceptanceOrdinal({ ...base, isFinalSubmission: false }), null);
    assert.equal(allocateRewardAcceptanceOrdinal({ ...base, isAdminPreview: true }), null);
    assert.equal(allocateRewardAcceptanceOrdinal({ ...base, fundingStatus: "PENDING" }), null);
    assert.equal(allocateRewardAcceptanceOrdinal({ ...base, challengeStatus: "AWAITING_FUNDING" }), null);
    assert.equal(allocateRewardAcceptanceOrdinal({ ...base, acceptedAtMs: 5_001 }), null);
    assert.equal(allocateRewardAcceptanceOrdinal({ ...base, acceptedSubmissionCount: Number.NaN }), null);
  });

  it("requires every question to be answered correctly for a perfect score", () => {
    assert.equal(isPerfectScoreQualifier(qualifier("attempt_1", 1)), true);
    assert.equal(isPerfectScoreQualifier(qualifier("attempt_2", 2, { incorrectCount: 1, correctCount: 9 })), false);
    assert.equal(isPerfectScoreQualifier(qualifier("attempt_3", 3, { unansweredCount: 1, correctCount: 9 })), false);
    assert.equal(isPerfectScoreQualifier(qualifier("attempt_4", 4, { totalQuestions: 0 })), false);
  });

  it("selects the earliest trusted transaction ordinal, not array order or client time", () => {
    const first = qualifier("attempt_first", 1, { acceptedAtMs: 9_000 });
    const later = qualifier("attempt_later", 2, { acceptedAtMs: 1_000 });
    assert.equal(selectFirstPerfectScoreQualifier([later, first])?.attemptId, "attempt_first");
  });

  it("ignores candidates without a trusted server ordinal and timestamp", () => {
    const untrusted = qualifier("attempt_untrusted", 0);
    assert.equal(selectFirstPerfectScoreQualifier([untrusted]), null);
  });

  it("accepts qualifying submissions while the funded challenge is active, including during winner review", () => {
    assert.equal(canAcceptRewardQualifier("LIVE", "VERIFIED", "OPEN", 4_000, 5_000), true);
    assert.equal(canAcceptRewardQualifier("LIVE", "PENDING", "OPEN", 4_000, 5_000), false);
    assert.equal(canAcceptRewardQualifier("EXPIRED", "VERIFIED", "OPEN", 4_000, 5_000), false);
    assert.equal(canAcceptRewardQualifier("LIVE", "VERIFIED", "RESERVED", 4_000, 5_000), true);
    assert.equal(canAcceptRewardQualifier("WINNER_PENDING_VERIFICATION", "VERIFIED", "AWAITING_REVIEW", 4_000, 5_000), true);
    assert.equal(canAcceptRewardQualifier("LIVE", "VERIFIED", "CONFIRMED", 4_000, 5_000), false);
    assert.equal(canAcceptRewardQualifier("LIVE", "VERIFIED", "OPEN", 5_001, 5_000), false);
  });

  it("atomically reserves the full reward for one qualifying participant", () => {
    const reserved = reserveRewardClaim(claim(), qualifier("attempt_first", 1), 3_001);
    assert.equal(reserved?.status, "RESERVED");
    assert.equal(reserved?.provisionalWinnerUserId, "user_attempt_first");
    assert.equal(reserved?.amountMinor, 10_000_000);
    assert.equal(reserveRewardClaim(reserved!, qualifier("attempt_second", 2), 3_002), null);
  });

  it("corrects delayed scoring work when an earlier accepted perfect score arrives, but freezes once review starts", () => {
    const later = considerRewardQualifier(claim(), qualifier("attempt_later", 2), 3_002)!;
    assert.equal(later.provisionalWinnerAttemptId, "attempt_later");
    assert.equal(later.provisionalWinnerOrdinal, 2);
    const earlier = considerRewardQualifier(later, qualifier("attempt_earlier", 1), 3_003)!;
    assert.equal(earlier.provisionalWinnerAttemptId, "attempt_earlier");
    assert.equal(earlier.provisionalWinnerOrdinal, 1);
    const underReview = { ...earlier, status: "AWAITING_REVIEW" as const };
    const frozen = considerRewardQualifier(underReview, qualifier("attempt_zero", 0), 3_004);
    assert.equal(frozen, null);
    const laterValid = considerRewardQualifier(underReview, qualifier("attempt_third", 3), 3_005);
    assert.equal(laterValid, null);
  });

  it("does not reserve for a non-perfect submission or an untrusted ordinal", () => {
    assert.equal(reserveRewardClaim(claim(), qualifier("attempt_bad", 1, { correctCount: 9 }), 3_001), null);
    assert.equal(reserveRewardClaim(claim(), qualifier("attempt_bad", 0), 3_001), null);
  });

  it("confirms a reserved winner only after the review gate", () => {
    const reserved = reserveRewardClaim(claim(), qualifier("attempt_first", 1), 3_001)!;
    const awaiting = requireRewardClaimReview(reserved)!;
    const confirmed = confirmRewardWinner(awaiting, 3_500);
    assert.equal(confirmed?.status, "CONFIRMED");
    assert.equal(confirmed?.confirmedWinnerUserId, "user_attempt_first");
    assert.equal(confirmRewardWinner(reserved, 3_500), null);
    assert.equal(confirmRewardWinner(claim(), 3_500), null);
  });

  it("clears a disqualified winner claim so the next eligible qualifier can be considered", () => {
    const reserved = reserveRewardClaim(claim(), qualifier("attempt_first", 1), 3_001)!;
    const cleared = disqualifyRewardWinner({ ...reserved, status: "AWAITING_REVIEW" });
    assert.equal(cleared?.status, "DISQUALIFIED");
    assert.equal(cleared?.confirmedWinnerUserId, null);
    assert.equal(reserveRewardClaim(cleared!, qualifier("attempt_second", 2), 3_100), null);
    const reopened = reopenRewardClaimAfterDisqualification(cleared!);
    assert.equal(reopened?.status, "OPEN");
    assert.equal(reserveRewardClaim(reopened!, qualifier("attempt_second", 2), 3_100)?.provisionalWinnerUserId, "user_attempt_second");
  });

  it("promotes the next earliest eligible candidate after a winner is disqualified", () => {
    const reserved = reserveRewardClaim(claim(), qualifier("attempt_first", 1), 3_001)!;
    const disqualified = disqualifyRewardWinner({ ...reserved, status: "AWAITING_REVIEW" });
    const promoted = promoteNextRewardQualifier(
      disqualified!,
      [qualifier("attempt_first", 1), qualifier("attempt_third", 3), qualifier("attempt_second", 2)],
      ["attempt_first"],
      3_500,
    );
    assert.equal(promoted?.status, "RESERVED");
    assert.equal(promoted?.provisionalWinnerAttemptId, "attempt_second");
    assert.equal(promoted?.provisionalWinnerOrdinal, 2);
  });

  it("requires the claim to pass through the human-review state before confirmation", () => {
    const reserved = reserveRewardClaim(claim(), qualifier("attempt_first", 1), 3_001)!;
    assert.equal(confirmRewardWinner(reserved, 3_500), null);
    assert.equal(requireRewardClaimReview(reserved)?.status, "AWAITING_REVIEW");
    assert.equal(requireRewardClaimReview(claim()), null);
  });

  it("requires a confirmed winner and verified funding before payout settlement", () => {
    const reserved = reserveRewardClaim(claim(), qualifier("attempt_first", 1), 3_001)!;
    const awaiting = requireRewardClaimReview(reserved)!;
    const confirmed = confirmRewardWinner(awaiting, 3_500)!;
    assert.equal(canSettleRewardPayout(confirmed, "VERIFIED"), true);
    assert.equal(canSettleRewardPayout(confirmed, "PENDING"), false);
    assert.equal(canSettleRewardPayout(reserved, "VERIFIED"), false);
  });

  it("permits refund only after expiry with verified funding and no reward claim", () => {
    assert.equal(canRefundReward("EXPIRED", "VERIFIED", "OPEN", 5_001, 5_000), true);
    assert.equal(canRefundReward("LIVE", "VERIFIED", "OPEN", 5_001, 5_000), false);
    assert.equal(canRefundReward("EXPIRED", "PENDING", "OPEN", 5_001, 5_000), false);
    assert.equal(canRefundReward("EXPIRED", "VERIFIED", "RESERVED", 5_001, 5_000), false);
  });
});
