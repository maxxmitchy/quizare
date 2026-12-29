import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, CheckCircle2, Play, ShieldCheck, Trophy, Users } from 'lucide-react';
import { useQuizare } from '../services/QuizareContext';
import { formatMinorCurrency } from '../config/brand';
import type { Quiz, RegisteredQuizSummary } from '../types/domain';
import { hasIndependentReviewerApproval } from '../domain/public-challenge';
import {
  formatSittingDuration,
  getChallengeTimingSummary,
  isChallengeLiveNow,
  isChallengeRegistrationOpen,
  isRewardFundingPending,
} from '../domain/challenge-presentation';
import { canAccessProtectedView } from '../domain/view-access';
import { HeroChallengePreviewCard } from './HeroChallengePreviewCard';

const ChallengeArt: React.FC<{ quiz?: Quiz }> = ({ quiz }) => {
  if (quiz?.coverImage) {
    return <img src={quiz.coverImage} alt="" className="absolute inset-0 h-full w-full object-cover" referrerPolicy="no-referrer" />;
  }
  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden bg-[var(--quizare-brand-ink)]">
      <div className="absolute -right-16 -top-28 h-[26rem] w-[26rem] rounded-full border border-white/10" />
      <div className="absolute -right-4 -top-16 h-[20rem] w-[20rem] rounded-full border border-white/10" />
      <div className="absolute right-16 top-12 h-44 w-44 rounded-full border border-[var(--quizare-accent-ink)]/25" />
      <div className="absolute -bottom-28 left-1/3 h-72 w-72 rounded-full bg-[var(--quizare-accent-ink)]/20 blur-3xl" />
      <div className="absolute right-[18%] top-[18%] rotate-12 text-[11rem] font-bold leading-none text-white/[0.035]">Q</div>
      <Trophy className="absolute bottom-8 right-8 h-20 w-20 text-[var(--quizare-accent-ink)]/70" strokeWidth={1} />
    </div>
  );
};

const getRewardChallengeStatusLabel = (quiz?: Quiz | null): string | null => {
  if (quiz?.challengeType !== 'REWARD') return null;
  switch (quiz.rewardChallenge?.status) {
    case 'LIVE': return quiz.status !== 'SUSPENDED' && Date.now() > Number(quiz.rewardChallenge?.endsAtMs ?? 0) ? 'Window closed · expiry review' : null;
    case 'AWAITING_FUNDING': return quiz.rewardChallenge?.fundingStatus === 'FAILED' ? 'Funding attention' : 'Funding pending';
    case 'WINNER_PENDING_VERIFICATION': return 'Winner verification';
    case 'AWARDED': return 'Winner verified · payout unavailable';
    case 'PAID': return 'Payout record · disbursement inactive';
    case 'EXPIRED': return 'No perfect score · refund review';
    case 'REFUND_PENDING': return 'Refund pending';
    case 'REFUNDED': return 'Reward refunded';
    default: return null;
  }
};

const HomeChallengeCard: React.FC<{ quiz: Quiz; now: number; isRegistered?: boolean; onOpen: () => void }> = ({
  quiz,
  now,
  isRegistered = false,
  onOpen,
}) => {
  const live = isChallengeLiveNow(quiz, now);
  const rewardStatusLabel = getRewardChallengeStatusLabel(quiz);
  const sittingDuration = formatSittingDuration(quiz.questionCount, quiz.questionTimerSeconds, quiz.durationSeconds);
  const timingSummary = getChallengeTimingSummary(quiz, now);

  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex w-full items-center gap-4 rounded-2xl border border-[var(--quizare-brand-ink)]/10 bg-white p-3.5 text-left transition hover:-translate-y-0.5 hover:border-[var(--quizare-accent-strong)]/50 hover:shadow-xl hover:shadow-[var(--quizare-brand-ink)]/[0.06] dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] sm:gap-5 sm:p-4"
    >
      <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-[var(--quizare-brand-ink)] sm:h-28 sm:w-28">
        <ChallengeArt quiz={quiz} />
        <span className={'absolute bottom-2 left-2 whitespace-nowrap rounded-md px-2 py-1 text-[10px] font-bold uppercase tracking-wider ' + (live ? 'bg-[var(--quizare-danger-soft)] text-[var(--quizare-danger-strong)]' : 'bg-black/55 text-white')}>
          {live ? 'Live' : rewardStatusLabel ?? quiz.difficulty}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] font-extrabold uppercase leading-[1.4] tracking-[0.12em] text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">
          <span>{quiz.categoryName}</span>
          {hasIndependentReviewerApproval(quiz) && (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-[0.1em] text-emerald-700 dark:text-emerald-400">
              <ShieldCheck className="h-2.5 w-2.5" />Verified
            </span>
          )}
          {isRegistered && (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-[0.1em] text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-2.5 w-2.5" />Registered
            </span>
          )}
        </div>
        <h3 className="mt-1.5 line-clamp-2 type-card-title text-[var(--quizare-brand-ink)] dark:text-white sm:text-lg">{quiz.title}</h3>
        <p className="mt-1.5 text-[11px] tabular-nums text-neutral-500 dark:text-neutral-400">
          {quiz.questionCount} questions <span className="px-1">·</span> {sittingDuration} <span className="px-1">·</span> {quiz.registeredCount.toLocaleString()} joined
        </p>
        <p className="mt-1 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">{timingSummary}</p>
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-[var(--quizare-brand-ink)] dark:text-white">
            {quiz.challengeType === 'REWARD' && quiz.rewardChallenge
              ? `Configured reward · illustrative ${formatMinorCurrency(quiz.rewardChallenge.amountMinor, quiz.rewardChallenge.currency)}`
              : quiz.entryFeeMinor === 0
                ? 'Free participation'
                : 'Paid entry unavailable'}
          </span>
          <span className={'inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-bold ' + (live ? 'text-red-600 dark:text-red-400' : 'text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]')}>
            {live ? (isRegistered ? 'ENTER ARENA' : 'ENTER CHALLENGE') : 'VIEW CHALLENGE'}
            <ArrowUpRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </span>
        </div>
      </div>
    </button>
  );
};

const FeaturedQuizCard: React.FC<{
  quiz: Quiz;
  now: number;
  isRegistered?: boolean;
  onOpen: (quizId: string) => void;
  onEnterLive?: (quizId: string) => void;
}> = ({ quiz, now, isRegistered = false, onOpen, onEnterLive }) => {
  const isLive = isChallengeLiveNow(quiz, now);
  const isJoinable = isChallengeRegistrationOpen(quiz, now);
  const rewardStatusLabel = getRewardChallengeStatusLabel(quiz);
  const sittingDuration = formatSittingDuration(quiz.questionCount, quiz.questionTimerSeconds, quiz.durationSeconds);
  const timingSummary = getChallengeTimingSummary(quiz, now);

  const statusText = isLive
    ? 'Live now'
    : isRegistered
      ? 'Registered'
      : isJoinable
        ? 'Registration open'
        : rewardStatusLabel ?? quiz.status.replace(/_/g, ' ');

  return (
    <div className="relative flex min-h-[268px] flex-col justify-between overflow-hidden rounded-2xl border border-white/15 bg-[var(--quizare-brand-mid)]/92 p-5 shadow-[0_24px_60px_rgba(0,0,0,0.36)] backdrop-blur-sm sm:p-7">
      <div className="flex min-w-0 items-center justify-between gap-3 border-b border-white/10 pb-3.5">
        <span className="truncate text-[11px] font-semibold tracking-[0.04em] text-[var(--quizare-accent-ink)]">
          Featured challenge
        </span>
        <span className={'shrink-0 whitespace-nowrap text-[11px] font-bold ' + (isLive ? 'text-rose-300' : isRegistered ? 'text-emerald-300' : isJoinable ? 'text-white/90' : 'text-white/65')}>
          {statusText}
        </span>
      </div>
      <button type="button" onClick={() => onOpen(quiz.id)} className="mt-4 block w-full rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--quizare-accent-ink)]/60">
        <p className="text-xs font-medium text-white/70">
          {quiz.categoryName} <span aria-hidden="true">·</span> {quiz.difficulty.charAt(0) + quiz.difficulty.slice(1).toLowerCase()} <span aria-hidden="true">·</span> {sittingDuration}
        </p>
        <h2 className="mt-2 max-w-xl break-words font-display text-lg font-semibold leading-snug text-white sm:text-xl">{quiz.title}</h2>
        <p className="mt-2 line-clamp-2 max-w-xl text-xs leading-5 text-white/75">{quiz.description || 'A focused professional knowledge challenge. Explore the details and take part.'}</p>
        {timingSummary && (
          <p className="mt-3 text-xs font-semibold text-[var(--quizare-accent-ink)]">{timingSummary}</p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/10 pt-3.5 text-xs tabular-nums text-white/75">
          <span>{quiz.questionCount} questions</span>
          <span aria-hidden="true" className="text-white/30">·</span>
          <span>{quiz.registeredCount.toLocaleString()} joined</span>
          <span aria-hidden="true" className="text-white/30">·</span>
          <span>
            {quiz.challengeType === 'REWARD' && quiz.rewardChallenge
              ? `Illustrative reward ${formatMinorCurrency(quiz.rewardChallenge.amountMinor, quiz.rewardChallenge.currency)}`
              : quiz.entryFeeMinor === 0
                ? 'Free entry'
                : 'Paid entry unavailable'}
          </span>
        </div>
      </button>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            if (isLive && isRegistered && onEnterLive) {
              onEnterLive(quiz.id);
              return;
            }
            onOpen(quiz.id);
          }}
          className="inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[var(--quizare-brand-ink)] transition hover:bg-[var(--quizare-accent-hover)]"
        >
          {isLive
            ? (isRegistered ? 'Enter live arena' : 'Enter challenge')
            : isRegistered
              ? 'Open challenge'
              : isJoinable
                ? 'Join challenge'
                : 'View challenge'}
          <ArrowUpRight className="h-4 w-4" />
        </button>
        {isRegistered && (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />Place reserved
          </span>
        )}
      </div>
    </div>
  );
};

type ExplainerKind = 'discover' | 'participate' | 'verify' | 'progress';

const ExplainerVisual: React.FC<{ kind: ExplainerKind }> = ({ kind }) => {
  if (kind === 'discover') return (
    <div className="quizare-story-visual quizare-story-discovery" aria-hidden="true">
      <div className="quizare-story-windowbar"><i/><i/><i/><span>CHALLENGE DISCOVERY</span></div>
      <div className="quizare-story-search"><span>⌕</span> Find a knowledge challenge <kbd>⌘ K</kbd></div>
      <div className="quizare-story-challenge"><div className="quizare-story-subject">PHARMACY · CLINICAL KNOWLEDGE</div><strong>Clinical practice challenge</strong><div className="quizare-story-meta"><span>20 questions</span><span>Intermediate</span><span>Registration open</span></div></div>
      <div className="quizare-story-chiprow"><span>Pharmacy</span><span>Clinical</span><span>Open to join</span></div>
    </div>
  );
  if (kind === 'participate') return (
    <div className="quizare-story-visual quizare-story-question" aria-hidden="true">
      <div className="quizare-story-windowbar"><i/><i/><i/><span>LIVE CHALLENGE</span></div>
      <div className="quizare-story-question-top"><span>QUESTION 08 / 20</span><span className="quizare-story-timer">◷ 00:24</span></div>
      <strong className="quizare-story-question-title">Which factor is most important when evaluating a patient's medication adherence?</strong>
      <div className="quizare-story-answer">A <span>Medication cost alone</span></div>
      <div className="quizare-story-answer quizare-story-answer-active">B <span>Patient understanding and barriers</span><b>✓</b></div>
      <div className="quizare-story-answer">C <span>Prescription length</span></div>
      <div className="quizare-story-progress"><span/></div>
    </div>
  );
  if (kind === 'verify') return (
    <div className="quizare-story-visual quizare-story-result" aria-hidden="true">
      <div className="quizare-story-windowbar"><i/><i/><i/><span>CHALLENGE RESULT</span></div>
      <div className="quizare-story-result-body"><div><span className="quizare-story-result-kicker">YOUR RESULT</span><strong className="quizare-story-score">18<span>/20</span></strong><span className="quizare-story-result-label">90% · Score recorded</span></div><div className="quizare-story-verified"><ShieldCheck size={23}/><b>VERIFIED</b><small>Review completed</small></div></div>
      <div className="quizare-story-result-foot"><span>Independent review</span><b>✓ Complete</b></div>
    </div>
  );
  return (
    <div className="quizare-story-visual quizare-story-progress" aria-hidden="true">
      <div className="quizare-story-windowbar"><i/><i/><i/><span>YOUR PARTICIPATION</span></div>
      <div className="quizare-story-profile"><div className="quizare-story-avatar">Q</div><div><b>Learning in motion</b><small>Your progress, over time</small></div></div>
      <div className="quizare-story-milestone"><span className="quizare-story-medal">✦</span><div><b>Consistent participant</b><small>Milestone earned</small></div><span className="quizare-story-earned">EARNED</span></div>
      <div className="quizare-story-progress-track"><span/></div>
      <div className="quizare-story-progress-caption"><span>Participation record</span><b>Growing with every challenge</b></div>
    </div>
  );
};

const ExplainerStep: React.FC<{
  number: string;
  eyebrow: string;
  title: string;
  description: string;
  kind: ExplainerKind;
  reverse?: boolean;
}> = ({ number, eyebrow, title, description, kind, reverse = false }) => {
  const stepRef = useRef<HTMLElement | null>(null);
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    const node = stepRef.current;
    if (!node) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
      setRevealed(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setRevealed(true);
        observer.disconnect();
      }
    }, { threshold: 0.18, rootMargin: '0px 0px -8% 0px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return (
    <article ref={stepRef} className={'quizare-story-step' + (revealed ? ' is-revealed' : '') + (reverse ? ' quizare-story-step-reverse' : '')}>
      <div className="quizare-story-rail"><span>{number}</span><i/></div>
      <div className="quizare-story-copy">
        <p className="type-eyebrow">{eyebrow}</p>
        <h3>{title}</h3>
        <p>{description}</p>
      </div>
      <div className="quizare-story-demo"><ExplainerVisual kind={kind}/></div>
    </article>
  );
};

const ParticipationStory: React.FC = () => (
  <section className="quizare-participation-story" aria-labelledby="quizare-story-title">
    <div className="quizare-story-intro">
      <p className="type-eyebrow">THE QUIZARE EXPERIENCE</p>
      <h2 id="quizare-story-title">From knowledge to recognition.</h2>
      <p>Every challenge is part of a bigger journey. Here is how QUIZARE brings discovery, participation and meaningful progress together.</p>
    </div>
    <div className="quizare-story-steps">
      <ExplainerStep number="01" eyebrow="FIND YOUR NEXT CHALLENGE" title="Discover what you want to know." description="Explore knowledge challenges by subject, difficulty and availability. Find the right place to put your knowledge into practice." kind="discover"/>
      <ExplainerStep number="02" eyebrow="TAKE PART" title="Put your knowledge to the test." description="Join a challenge and work through focused, timed questions. Your participation is recorded as you progress." kind="participate" reverse/>
      <ExplainerStep number="03" eyebrow="TRUST THE OUTCOME" title="Results built on fair review." description="Independent review and fair-play safeguards support reliable challenge outcomes before results are finalized." kind="verify"/>
      <ExplainerStep number="04" eyebrow="KEEP MOVING FORWARD" title="Build a record of progress." description="Your profile brings together participation history, verified results and milestones you have actually earned." kind="progress" reverse/>
    </div>
  </section>
);

export const HomeView: React.FC = () => {
  const { quizzes, categories, registrations, leaderboardsByQuiz, navigate, currentUser, setAuthModalOpen } = useQuizare();
  const now = Date.now();

  const registeredQuizIds = useMemo(() => {
    if (!currentUser) return new Set<string>();
    return new Set(
      registrations
        .filter((r) => r.userId === currentUser.uid && r.paymentStatus !== 'REFUNDED')
        .map((r) => r.quizId),
    );
  }, [registrations, currentUser]);

  const publicQuizzes = useMemo(() => quizzes.filter((quiz) =>
    quiz.visibility === 'PUBLIC' &&
    !isRewardFundingPending(quiz) &&
    !['DRAFT', 'SUSPENDED', 'SUBMITTED_FOR_REVIEW', 'REVIEW_IN_PROGRESS', 'CHANGES_REQUESTED', 'APPROVED', 'PUBLISHED', 'CANCELLED'].includes(quiz.status)
  ), [quizzes]);

  const liveQuizzes = publicQuizzes.filter((quiz) => isChallengeLiveNow(quiz, now));
  const openQuizzes = publicQuizzes.filter((quiz) => isChallengeRegistrationOpen(quiz, now));
  const previewQuizzes = [...publicQuizzes].sort((a, b) => {
    const priority = (quiz: Quiz) =>
      isChallengeLiveNow(quiz, now) ? 0
        : isChallengeRegistrationOpen(quiz, now) ? 1
          : quiz.status === 'REGISTRATION_CLOSED' ? 2
            : 3;
    return priority(a) - priority(b) || b.updatedAtMs - a.updatedAtMs;
  });

  const featured = publicQuizzes.find((quiz) => quiz.featuredOnHome && hasIndependentReviewerApproval(quiz))
    ?? liveQuizzes[0]
    ?? openQuizzes[0]
    ?? previewQuizzes[0]
    ?? null;

  const challenges = [...liveQuizzes, ...openQuizzes]
    .filter((quiz, index, rows) => rows.findIndex((item) => item.id === quiz.id) === index && quiz.id !== featured?.id)
    .slice(0, 4);

  const resumeQuiz = useMemo(() => {
    if (!currentUser) return null;
    const quizById = new Map(quizzes.map((q) => [q.id, q]));
    const myJoinedQuizzes = registrations
      .filter((r) => r.userId === currentUser.uid && r.paymentStatus !== 'REFUNDED')
      .map((r): Quiz | RegisteredQuizSummary | null => quizById.get(r.quizId) ?? r.quiz ?? null)
      .filter((q): q is Quiz | RegisteredQuizSummary => q !== null && q.status !== 'CANCELLED');

    const liveJoined = myJoinedQuizzes.find((q) => isChallengeLiveNow(q, now));
    if (liveJoined) return liveJoined;

    const upcomingJoined = myJoinedQuizzes
      .filter((q) => isChallengeRegistrationOpen(q, now) || (q.status === 'REGISTRATION_CLOSED' && q.startTimeMs > now))
      .sort((a, b) => a.startTimeMs - b.startTimeMs);
    return upcomingJoined[0] ?? null;
  }, [currentUser, registrations, quizzes, now]);

  const approvedCategories = categories.filter((category) => category.moderationStatus === 'APPROVED');
  const latestFinalizedQuiz = quizzes
    .filter((quiz) => quiz.visibility === 'PUBLIC' && quiz.status === 'RESULTS_FINALIZED')
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs)[0] ?? null;
  const rankingRows = latestFinalizedQuiz
    ? (leaderboardsByQuiz[latestFinalizedQuiz.id] ?? [])
        .filter((row) => row.completionStatus === 'VERIFIED')
        .sort((a, b) => a.rank - b.rank)
        .slice(0, 3)
    : [];
  const liveCount = liveQuizzes.length;
  const openCount = openQuizzes.length;
  const resumeIsLive = resumeQuiz ? isChallengeLiveNow(resumeQuiz, now) : false;
  const canCreateChallenge = canAccessProtectedView('create', {
    authenticated: Boolean(currentUser),
    emailVerified: Boolean(currentUser?.emailVerified),
    uid: currentUser?.uid ?? null,
    roles: currentUser?.roles ?? [],
    quizzes,
  }).allowed;
  const showChallengesSection = Boolean((currentUser && resumeQuiz) || challenges.length > 0);

  const heroActivityStats = useMemo(() => {
    const stats: Array<{ value: string; label: string; live?: boolean }> = [];
    if (liveCount > 0) {
      stats.push({ value: String(liveCount), label: 'live now', live: true });
    }
    if (openCount > 0) {
      stats.push({ value: String(openCount), label: 'open for registration' });
    }
    if (stats.length > 0 && approvedCategories.length > 0) {
      stats.push({
        value: String(approvedCategories.length),
        label: approvedCategories.length === 1 ? 'knowledge area' : 'knowledge areas',
      });
    }
    return stats;
  }, [liveCount, openCount, approvedCategories.length]);

  return (
    <main className="quizare-public-view min-h-screen overflow-hidden bg-[var(--quizare-canvas-warm)] text-[var(--quizare-brand-ink)] dark:bg-[var(--quizare-canvas-ink)] dark:text-[var(--quizare-text-on-ink)]">
      <section className="relative isolate overflow-hidden bg-[var(--quizare-brand-deepest)] text-white">
        {featured?.coverImage && (
          <img
            src={featured.coverImage}
            alt=""
            referrerPolicy="no-referrer"
            className="absolute inset-0 -z-20 h-full w-full object-cover opacity-20"
          />
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-br from-[var(--quizare-brand-deepest)] via-[var(--quizare-brand-deep)]/95 to-[var(--quizare-brand-ink)]/90"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 -z-10 h-[34rem] w-[34rem] rounded-full bg-[var(--quizare-accent-ink)]/[0.08] blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 top-1/2 -z-10 h-[32rem] w-[32rem] -translate-y-1/2 rounded-full border border-white/[0.06]"
        />
        <div className="relative mx-auto grid min-h-[380px] max-w-[1240px] items-center gap-8 px-4 py-10 sm:px-6 sm:py-12 lg:min-h-[500px] lg:grid-cols-[1.15fr_0.85fr] lg:gap-12 lg:px-10 lg:py-16">
          <svg
            aria-hidden="true"
            data-testid="hero-preview-guide-arrow"
            className="pointer-events-none absolute inset-0 z-[5] h-full w-full overflow-visible lg:hidden"
            viewBox="0 0 1000 1000"
            preserveAspectRatio="none"
          >
            <path
              d="M 850 365 C 925 335 985 405 975 495 C 965 585 905 675 850 735 C 828 758 812 779 800 808"
              fill="none"
              stroke="rgba(221, 229, 222, 0.82)"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
            <path
              d="M 800 808 Q 798 785 812 765 M 800 808 Q 820 794 842 792"
              fill="none"
              stroke="rgba(221, 229, 222, 0.82)"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <div className="relative z-10 max-w-2xl">
            <p className="text-xs font-semibold tracking-wide text-[var(--quizare-accent-ink)]">
              Timed professional challenges <span aria-hidden="true" className="px-1 text-white/35">·</span> Verified rankings
            </p>
            <h1 id="quizare-hero-heading" className="relative z-10 mt-3 max-w-2xl font-display text-[clamp(2rem,4vw,3.15rem)] font-bold leading-[1.07] tracking-[-0.035em] text-balance text-white">
              Where professionals come together <span className="text-[var(--quizare-accent-ink)]">through knowledge.</span>
            </h1>
            <p className="mt-4 max-w-xl text-sm leading-6 text-white/80 sm:text-base sm:leading-7">
              Prepare with structured lessons, compete in independently reviewed challenges, and build a verified record of your expertise.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => navigate('discover')}
                className="inline-flex min-h-12 items-center gap-2 whitespace-nowrap rounded-xl bg-[var(--quizare-accent-ink)] px-6 text-sm font-bold text-[var(--quizare-brand-ink)] shadow-lg shadow-black/25 transition hover:-translate-y-0.5 hover:bg-[var(--quizare-accent-hover)]"
              >
                Explore challenges
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => currentUser ? navigate('dashboard') : setAuthModalOpen(true)}
                className="inline-flex min-h-12 items-center whitespace-nowrap rounded-xl border border-white/25 bg-white/[0.04] px-5 text-sm font-semibold text-white transition hover:border-white/40 hover:bg-white/10"
              >
                {currentUser ? 'My Activity' : 'Join QUIZARE'}
              </button>
            </div>
            {heroActivityStats.length > 0 && (
              <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs tabular-nums text-white/75">
                {heroActivityStats.map((stat, index) => (
                  <React.Fragment key={stat.label}>
                    {index > 0 && <span aria-hidden="true" className="text-white/30">·</span>}
                    <span className="inline-flex items-center gap-1.5">
                      {stat.live && <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-rose-400" />}
                      <strong className="font-semibold text-white">{stat.value}</strong>
                      <span>{stat.label}</span>
                    </span>
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>
          <div id="quizare-live-preview" className="relative z-10 mx-auto w-full max-w-[460px] lg:ml-auto">
            {featured ? (
              <FeaturedQuizCard
                quiz={featured}
                now={now}
                isRegistered={registeredQuizIds.has(featured.id)}
                onOpen={(quizId) => navigate('quiz-details', quizId)}
                onEnterLive={(quizId) => navigate('live-arena', quizId)}
              />
            ) : (
              <HeroChallengePreviewCard
                isSignedIn={Boolean(currentUser)}
                canCreate={canCreateChallenge}
                onExploreLearn={() => navigate('learn')}
                onExploreChallenges={() => navigate('discover')}
                onCreateChallenge={() => navigate('create')}
                onJoin={() => setAuthModalOpen(true)}
              />
            )}
          </div>
        </div>
      </section>

      {showChallengesSection && (
        <section className="quizare-page-frame mx-auto max-w-[1240px] space-y-6 py-8 sm:space-y-7 sm:py-9 lg:py-10">
          {currentUser && resumeQuiz && (
            <div className="flex flex-col gap-4 rounded-2xl border border-[var(--quizare-accent-strong)]/30 bg-white p-4 shadow-sm dark:border-[var(--quizare-accent-ink)]/25 dark:bg-[var(--quizare-surface-ink)] sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="min-w-0 space-y-1">
                <p className="flex flex-wrap items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">
                  <span>Continue your challenge</span>
                  <span className="text-neutral-300 dark:text-white/25">·</span>
                  <span className={resumeIsLive ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}>
                    {resumeIsLive ? 'Live now' : 'Registered'}
                  </span>
                </p>
                <h2 className="truncate font-display text-base font-semibold text-[var(--quizare-brand-ink)] dark:text-white sm:text-lg">
                  {resumeQuiz.title}
                </h2>
                <p className="text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                  {getChallengeTimingSummary(resumeQuiz, now)} · {resumeQuiz.questionCount} questions · {formatSittingDuration(resumeQuiz.questionCount, resumeQuiz.questionTimerSeconds, resumeQuiz.durationSeconds)}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate(resumeIsLive ? 'live-arena' : 'quiz-details', resumeQuiz.id)}
                  className="inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-xl bg-[var(--quizare-brand-ink)] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[var(--quizare-brand-hover)] dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)] dark:hover:bg-[var(--quizare-accent-hover)]"
                >
                  {resumeIsLive ? <Play className="h-3.5 w-3.5 fill-current" /> : null}
                  {resumeIsLive ? 'Enter live arena' : 'Open challenge'}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {challenges.length > 0 && (
            <>
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">Explore professional knowledge</p>
                  <h2 className="mt-2 type-section-title">Knowledge worth engaging with.</h2>
                </div>
                <button type="button" onClick={() => navigate('discover')} className="inline-flex min-h-10 items-center gap-2 whitespace-nowrap text-xs font-bold text-[var(--quizare-accent-deep)] hover:gap-3 dark:text-[var(--quizare-accent-ink)]">Explore all <ArrowRight className="h-4 w-4" /></button>
              </div>
              <div className="grid gap-3 lg:grid-cols-2">
                {challenges.map((quiz) => (
                  <HomeChallengeCard
                    key={quiz.id}
                    quiz={quiz}
                    now={now}
                    isRegistered={registeredQuizIds.has(quiz.id)}
                    onOpen={() => navigate('quiz-details', quiz.id)}
                  />
                ))}
              </div>
            </>
          )}
        </section>
      )}

      <ParticipationStory />

      {approvedCategories.length > 0 && (
        <section className="quizare-page-frame mx-auto max-w-[1240px] py-8 sm:py-9 lg:py-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">Explore your professional interests</p>
              <h2 className="mt-2 type-section-title">Explore knowledge areas.</h2>
              <p className="mt-2 max-w-xl text-xs leading-6 text-neutral-500 dark:text-neutral-400">Discover the knowledge areas represented on QUIZARE. We are starting with pharmacy and intend to welcome more professional communities over time.</p>
            </div>
            <span className="text-[11px] tabular-nums text-neutral-500">{approvedCategories.length} available</span>
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            {approvedCategories.slice(0, 12).map((category) => (
              <button
                key={category.id}
                type="button"
                onClick={() => {
                  navigate('discover');
                  const params = new URLSearchParams(window.location.search);
                  params.set('category', category.id);
                  window.history.replaceState(window.history.state, '', `${window.location.pathname}?${params.toString()}`);
                }}
                className="min-h-11 rounded-full border border-[var(--quizare-brand-ink)]/15 bg-white px-4 py-2.5 text-xs font-bold transition hover:border-[var(--quizare-accent-strong)]/60 hover:bg-[var(--quizare-accent-ink)]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--quizare-accent-strong)] dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] dark:hover:bg-white/10"
              >
                {category.name}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="bg-[var(--quizare-brand-ink)] text-white">
        <div className="mx-auto grid max-w-[1240px] gap-4 px-4 py-7 sm:px-6 lg:grid-cols-[1fr_1fr] lg:px-6 lg:py-8">
          <div>
            <p className="type-eyebrow text-[var(--quizare-accent-ink)]">Recognition and achievement</p>
            <h2 className="mt-2 type-section-title">Let your knowledge speak.</h2>
            {latestFinalizedQuiz && <p className="mt-2 text-[11px] font-semibold text-[var(--quizare-accent-ink)]">{latestFinalizedQuiz.title}</p>}
            <p className="mt-3 max-w-sm text-xs leading-6 text-white/60">Verified results from finalized challenges recognise achievement and fair participation.</p>
            <button type="button" onClick={() => navigate('results')} className="mt-6 inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-lg bg-[var(--quizare-accent-ink)] px-4 py-2.5 text-xs font-bold text-[var(--quizare-brand-ink)] transition hover:bg-[var(--quizare-accent-hover)]">View rankings <ArrowRight className="h-4 w-4" /></button>
          </div>
          <div className="space-y-2">
            {rankingRows.length ? rankingRows.map((row) => (
              <div key={row.userId} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.05] px-4 py-3">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-[var(--quizare-accent-ink)]/15 font-display text-sm font-bold tabular-nums text-[var(--quizare-accent-ink)]">#{row.rank}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold">{row.userName}</p>
                  <p className="truncate text-[11px] text-white/50">{row.handle ? `@${row.handle}` : 'Verified player'}</p>
                </div>
                <span className="text-xs font-bold tabular-nums">{row.score} pts</span>
              </div>
            )) : (
              <div className="flex min-h-32 items-center justify-center rounded-xl border border-dashed border-white/15 px-5 text-center text-xs text-white/55">
                <Users className="mr-2 h-4 w-4 shrink-0 text-[var(--quizare-accent-ink)]" />Verified rankings will appear after results are finalized.
              </div>
            )}
          </div>
        </div>
      </section>
    </main>
  );
};
