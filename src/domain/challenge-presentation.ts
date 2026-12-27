import type { Quiz } from '../types/domain';
import { computeEnforcedRegistrationDeadline } from './registration';

export type DiscoverySortOption = 'RECOMMENDED' | 'STARTING_SOON' | 'MOST_JOINED' | 'NEWEST';

export type ChallengeTimingSubject = Pick<
  Quiz,
  'status' | 'startTimeMs' | 'registrationDeadlineMs' | 'challengeType' | 'competitionMode' | 'endTimeMs' | 'instantCompetition'
> & {
  rewardChallenge?: Quiz['rewardChallenge'];
};

export function isRewardFundingPending(quiz: ChallengeTimingSubject): boolean {
  return (
    quiz.challengeType === 'REWARD' &&
    quiz.rewardChallenge?.status === 'AWAITING_FUNDING' &&
    quiz.rewardChallenge.fundingStatus !== 'VERIFIED'
  );
}

export function resolveInstantClosingTimeMs(quiz: ChallengeTimingSubject): number {
  const configured = Number(quiz.instantCompetition?.closingTimeMs ?? quiz.endTimeMs ?? quiz.registrationDeadlineMs);
  return Number.isFinite(configured) && configured > 0 ? configured : quiz.startTimeMs + 24 * 60 * 60 * 1000;
}

export function isChallengeLiveNow(quiz: ChallengeTimingSubject, nowMs: number = Date.now()): boolean {
  if (quiz.status === 'CANCELLED' || quiz.instantCompetition?.cancelledAtMs) return false;
  if (quiz.competitionMode === 'ADMIN_INSTANT_COMPETITION') {
    if (quiz.instantCompetition?.winner) return false;
    const closingMs = resolveInstantClosingTimeMs(quiz);
    return (quiz.status === 'LIVE' || (quiz.status === 'REGISTRATION_OPEN' && nowMs >= quiz.startTimeMs)) && nowMs < closingMs;
  }
  if (quiz.status !== 'LIVE') return false;
  if (quiz.challengeType === 'REWARD') {
    return (
      ['LIVE', 'WINNER_PENDING_VERIFICATION'].includes(String(quiz.rewardChallenge?.status)) &&
      nowMs <= Number(quiz.rewardChallenge?.endsAtMs ?? 0)
    );
  }
  return true;
}

export function isChallengeRegistrationOpen(quiz: ChallengeTimingSubject, nowMs: number = Date.now()): boolean {
  if (isRewardFundingPending(quiz)) return false;
  if (quiz.status === 'CANCELLED' || quiz.instantCompetition?.cancelledAtMs) return false;
  if (quiz.competitionMode === 'ADMIN_INSTANT_COMPETITION') {
    if (quiz.instantCompetition?.winner) return false;
    return ['REGISTRATION_OPEN', 'LIVE'].includes(quiz.status) && nowMs < resolveInstantClosingTimeMs(quiz);
  }
  if (quiz.challengeType === 'REWARD') {
    return (
      quiz.status === 'REGISTRATION_OPEN' &&
      ['LIVE', 'WINNER_PENDING_VERIFICATION'].includes(String(quiz.rewardChallenge?.status)) &&
      nowMs <= Number(quiz.rewardChallenge?.endsAtMs ?? 0) &&
      nowMs < computeEnforcedRegistrationDeadline(quiz.startTimeMs, quiz.registrationDeadlineMs)
    );
  }
  return (
    quiz.status === 'REGISTRATION_OPEN' &&
    nowMs < computeEnforcedRegistrationDeadline(quiz.startTimeMs, quiz.registrationDeadlineMs)
  );
}

export function formatRelativeCountdown(targetMs: number, nowMs: number = Date.now()): string {
  const remaining = targetMs - nowMs;
  if (!Number.isFinite(remaining) || remaining <= 0) return 'now';
  const totalMinutes = Math.floor(remaining / 60_000);
  if (totalMinutes < 1) return 'under 1m';
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  if (hours > 0) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  return `${minutes}m`;
}

export function formatSittingDuration(
  questionCount: number,
  questionTimerSeconds: number,
  durationSeconds?: number,
): string {
  const computedSeconds =
    typeof durationSeconds === 'number' && Number.isFinite(durationSeconds) && durationSeconds > 0
      ? durationSeconds
      : Math.max(0, questionCount) * Math.max(5, questionTimerSeconds);
  if (computedSeconds <= 0) return '—';
  if (computedSeconds < 60) return `${Math.round(computedSeconds)} sec`;
  const minutes = Math.ceil(computedSeconds / 60);
  return `~${minutes} min`;
}

export function getChallengeTimingSummary(quiz: ChallengeTimingSubject, nowMs: number = Date.now()): string {
  if (quiz.status === 'CANCELLED' || quiz.instantCompetition?.cancelledAtMs) {
    return 'Cancelled by administrator';
  }
  if (quiz.competitionMode === 'ADMIN_INSTANT_COMPETITION') {
    if (quiz.instantCompetition?.winner) return 'Winner confirmed · competition closed';
    const closingMs = resolveInstantClosingTimeMs(quiz);
    if (quiz.status === 'RESULTS_FINALIZED' || nowMs >= closingMs) return 'Window closed · no winner';
    if (nowMs >= quiz.startTimeMs) return `Live now · closes in ${formatRelativeCountdown(closingMs, nowMs)}`;
    return `Starts in ${formatRelativeCountdown(quiz.startTimeMs, nowMs)}`;
  }
  if (isRewardFundingPending(quiz)) {
    return quiz.rewardChallenge?.fundingStatus === 'FAILED'
      ? 'Reward funding needs attention'
      : 'Awaiting verified reward funding';
  }
  if (quiz.challengeType === 'REWARD') {
    const rewardStatus = quiz.rewardChallenge?.status;
    if (rewardStatus === 'WINNER_PENDING_VERIFICATION') return 'Winner verification in progress';
    if (quiz.status !== 'SUSPENDED' && rewardStatus === 'LIVE' && nowMs > Number(quiz.rewardChallenge?.endsAtMs ?? 0)) {
      return 'Challenge window closed · expiry review pending';
    }
    if (rewardStatus === 'EXPIRED') return 'No perfect score · refund review';
    if (rewardStatus === 'REFUND_PENDING') return 'Reward refund pending';
    if (rewardStatus === 'REFUNDED') return 'Reward refunded';
    if (rewardStatus === 'AWARDED') return 'Winner verified · payout unavailable';
    if (rewardStatus === 'PAID') return 'Payout record · disbursement inactive';
  }
  if (quiz.status === 'LIVE') return 'Live now · enter arena';
  if (quiz.status === 'REGISTRATION_OPEN') {
    const deadlineMs = computeEnforcedRegistrationDeadline(quiz.startTimeMs, quiz.registrationDeadlineMs);
    if (deadlineMs > nowMs) return `Registration closes in ${formatRelativeCountdown(deadlineMs, nowMs)}`;
    return 'Registration closed';
  }
  if (quiz.status === 'REGISTRATION_CLOSED') {
    if (quiz.startTimeMs > nowMs) return `Registration closed · starts in ${formatRelativeCountdown(quiz.startTimeMs, nowMs)}`;
    return 'Registration closed';
  }
  if (quiz.status === 'RESULTS_FINALIZED') return 'Results published';
  if (quiz.status === 'COMPLETED') return 'Challenge completed · verifying results';
  return quiz.status.replace(/_/g, ' ').toLowerCase();
}

export function sortDiscoveryQuizzes(
  quizzes: Quiz[],
  sortBy: DiscoverySortOption,
  nowMs: number = Date.now(),
  registeredQuizIds: ReadonlySet<string> = new Set(),
): Quiz[] {
  const copy = [...quizzes];
  if (sortBy === 'MOST_JOINED') {
    return copy.sort((a, b) => b.registeredCount - a.registeredCount || b.createdAtMs - a.createdAtMs);
  }
  if (sortBy === 'NEWEST') {
    return copy.sort((a, b) => b.createdAtMs - a.createdAtMs);
  }
  if (sortBy === 'STARTING_SOON') {
    const bucket = (quiz: Quiz) => {
      if (isChallengeLiveNow(quiz, nowMs)) return 0;
      if (quiz.startTimeMs > nowMs && isChallengeRegistrationOpen(quiz, nowMs)) return 1;
      if (quiz.startTimeMs > nowMs) return 2;
      return 3;
    };
    return copy.sort((a, b) => {
      const diff = bucket(a) - bucket(b);
      if (diff !== 0) return diff;
      if (bucket(a) <= 2) return a.startTimeMs - b.startTimeMs;
      return b.startTimeMs - a.startTimeMs;
    });
  }
  const priority = (quiz: Quiz) => {
    const isRegistered = registeredQuizIds.has(quiz.id);
    const live = isChallengeLiveNow(quiz, nowMs);
    const open = isChallengeRegistrationOpen(quiz, nowMs);
    if (isRegistered && live) return 0;
    if (live) return 1;
    if (isRegistered && open) return 2;
    if (open) return 3;
    if (quiz.status === 'REGISTRATION_CLOSED') return 4;
    return 5;
  };
  return copy.sort(
    (a, b) =>
      priority(a) - priority(b) ||
      (priority(a) <= 3 ? a.startTimeMs - b.startTimeMs : b.updatedAtMs - a.updatedAtMs),
  );
}
