import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, Clock3, Play, ShieldCheck, Sparkles, Trophy, Users } from 'lucide-react';
import { useQuizare } from '../services/QuizareContext';
import { formatMinorCurrency } from '../config/brand';
import type { Quiz } from '../types/domain';
import { hasIndependentReviewerApproval, isPubliclyJoinableChallenge } from '../domain/public-challenge';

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

const HomeChallengeCard: React.FC<{ quiz: Quiz; onOpen: () => void }> = ({ quiz, onOpen }) => {
  const live = quiz.status === 'LIVE' && (quiz.challengeType !== 'REWARD' || (['LIVE', 'WINNER_PENDING_VERIFICATION'].includes(String(quiz.rewardChallenge?.status)) && Date.now() <= Number(quiz.rewardChallenge?.endsAtMs ?? 0)));
  const rewardStatusLabel = getRewardChallengeStatusLabel(quiz);
  return (
    <button type="button" onClick={onOpen} className="group flex w-full items-center gap-4 rounded-2xl border border-[var(--quizare-brand-ink)]/10 bg-white p-3 text-left transition hover:-translate-y-0.5 hover:border-[var(--quizare-accent-strong)]/50 hover:shadow-xl hover:shadow-[var(--quizare-brand-ink)]/[0.06] dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] sm:gap-5 sm:p-4">
      <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-[var(--quizare-brand-ink)] sm:h-28 sm:w-28">
        <ChallengeArt quiz={quiz} />
        <span className="absolute bottom-2 left-2 whitespace-nowrap rounded-md bg-black/45 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-white">{live ? 'Live' : rewardStatusLabel ?? quiz.difficulty}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-extrabold uppercase leading-[1.4] tracking-[0.12em] text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">
          <span>{quiz.categoryName}</span>
          {hasIndependentReviewerApproval(quiz) && <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-[0.1em] text-emerald-700 dark:text-emerald-400"><ShieldCheck className="h-2.5 w-2.5" />Verified</span>}
        </div>
        <h3 className="mt-2 line-clamp-2 type-card-title text-[var(--quizare-brand-ink)] dark:text-white sm:text-lg">{quiz.title}</h3>
        <p className="mt-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">{quiz.questionCount} questions <span className="px-1">·</span> {quiz.questionTimerSeconds}s each <span className="px-1">·</span> {quiz.registeredCount.toLocaleString()} joined</p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-[var(--quizare-brand-ink)] dark:text-white">{quiz.challengeType === 'REWARD' && quiz.rewardChallenge ? `Configured reward · illustrative ${formatMinorCurrency(quiz.rewardChallenge.amountMinor, quiz.rewardChallenge.currency)}` : quiz.entryFeeMinor === 0 ? 'Free participation' : 'Paid entry unavailable'}{rewardStatusLabel ? ' · ' + rewardStatusLabel : ''}</span>
          <span className={'inline-flex items-center gap-1 text-[11px] font-bold ' + (live ? 'text-red-600 dark:text-red-400' : 'text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]')}>{live ? 'ENTER CHALLENGE' : 'VIEW CHALLENGE'} <ArrowUpRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" /></span>
        </div>
      </div>
    </button>
  );
};



const FeaturedQuizCard: React.FC<{
  quiz: Quiz | null;
  onOpen: (quizId: string) => void;
  onBrowse: () => void;
  compact?: boolean;
}> = ({ quiz, onOpen, onBrowse, compact = false }) => {
  const isJoinable = quiz !== null && quiz !== undefined && isPubliclyJoinableChallenge(quiz) && (quiz.challengeType !== 'REWARD' || (['LIVE', 'WINNER_PENDING_VERIFICATION'].includes(String(quiz.rewardChallenge?.status)) && Date.now() <= Number(quiz.rewardChallenge?.endsAtMs ?? 0)));
  const isLive = quiz?.status === 'LIVE' && (quiz.challengeType !== 'REWARD' || (['LIVE', 'WINNER_PENDING_VERIFICATION'].includes(String(quiz.rewardChallenge?.status)) && Date.now() <= Number(quiz.rewardChallenge?.endsAtMs ?? 0)));
  const rewardStatusLabel = getRewardChallengeStatusLabel(quiz);

  return (
    <div className={'relative flex flex-col justify-between overflow-hidden rounded-[1.4rem] border border-white/15 bg-[var(--quizare-brand-deep)] ' + (compact ? 'min-h-[180px] p-4 sm:p-5' : 'min-h-[230px] p-4 sm:p-5')}>
      <div className="flex min-w-0 items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5 text-[10px] font-extrabold uppercase leading-tight tracking-[0.14em] text-[var(--quizare-accent-ink)]">
          <Sparkles className="h-2.5 w-2.5 shrink-0" />
          <span>{quiz ? 'Featured challenge' : 'Challenge preview'}</span>
        </div>
        <span className="status-pill max-w-[44%] shrink-0 overflow-hidden text-ellipsis bg-white/10 text-center text-white/70 sm:max-w-[48%]">{quiz ? (isLive ? 'Live now' : isJoinable ? 'Registration open' : rewardStatusLabel ?? quiz.status.replace(/_/g, ' ')) : 'Coming soon'}</span>
      </div>
      {quiz ? (
        <button type="button" onClick={() => onOpen(quiz.id)} className="mt-5 block w-full text-left sm:mt-6">
          <p className="text-[10px] font-extrabold uppercase leading-[1.5] tracking-[0.13em] text-[var(--quizare-accent-ink)]">{quiz.categoryName} · {quiz.difficulty.toLowerCase()}</p>
          <h2 className="mt-2 max-w-xl break-words font-display text-xl font-semibold leading-tight text-white sm:text-2xl">{quiz.title}</h2>
          <p className="mt-2 line-clamp-2 max-w-xl text-xs leading-5 text-white/65">{quiz.description || 'A focused professional knowledge challenge. Explore the details and take part.'}</p>
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-white/65">
            <span>{quiz.questionCount} questions</span><span>{quiz.registeredCount.toLocaleString()} joined</span><span>{quiz.challengeType === 'REWARD' && quiz.rewardChallenge ? `Configured reward · illustrative ${formatMinorCurrency(quiz.rewardChallenge.amountMinor, quiz.rewardChallenge.currency)}` : quiz.entryFeeMinor === 0 ? 'Free participation' : 'Paid entry unavailable'}</span>
          </div>
        </button>
      ) : (
        <div className="mt-7">
          <h2 className="font-display text-2xl font-bold text-white">The next challenge is taking shape.</h2>
          <p className="mt-2 text-xs leading-5 text-white/65">New knowledge challenges will appear here when they are ready for participation.</p>
        </div>
      )}
      <div className="mt-6 flex items-center justify-between gap-3">
        <button type="button" onClick={quiz ? () => onOpen(quiz.id) : onBrowse} className="inline-flex items-center gap-2 rounded-xl bg-[var(--quizare-accent-ink)] px-4 py-3 text-xs font-bold text-[var(--quizare-brand-ink)] transition hover:bg-[var(--quizare-accent-hover)]">{quiz ? (isLive ? 'Enter challenge' : isJoinable ? 'Join challenge' : 'View challenge') : 'Explore challenges'} <ArrowUpRight className="h-4 w-4" /></button>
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
  const { quizzes, categories, leaderboardsByQuiz, navigate, currentUser, setAuthModalOpen } = useQuizare();
  const publicQuizzes = useMemo(() => quizzes.filter((quiz) =>
    quiz.visibility === 'PUBLIC' &&
    !(quiz.challengeType === 'REWARD' && quiz.rewardChallenge?.status === 'AWAITING_FUNDING' && quiz.rewardChallenge.fundingStatus !== 'VERIFIED') &&
    !['DRAFT', 'SUSPENDED', 'SUBMITTED_FOR_REVIEW', 'REVIEW_IN_PROGRESS', 'CHANGES_REQUESTED', 'APPROVED', 'PUBLISHED'].includes(quiz.status)
  ), [quizzes]);
  const liveQuizzes = publicQuizzes.filter((quiz) => quiz.status === 'LIVE');
  const openQuizzes = publicQuizzes.filter(isPubliclyJoinableChallenge);
  const previewQuizzes = [...publicQuizzes].sort((a, b) => {
    const priority = (quiz: Quiz) => quiz.status === 'LIVE' ? 0 : isPubliclyJoinableChallenge(quiz) ? 1 : quiz.status === 'PUBLISHED' || quiz.status === 'APPROVED' ? 2 : 3;
    return priority(a) - priority(b) || b.updatedAtMs - a.updatedAtMs;
  });
  const featured = publicQuizzes.find((quiz) => quiz.featuredOnHome && hasIndependentReviewerApproval(quiz)) ?? liveQuizzes[0] ?? openQuizzes[0] ?? previewQuizzes[0] ?? null;
  const challenges = [...liveQuizzes, ...openQuizzes].filter((quiz, index, rows) => rows.findIndex((item) => item.id === quiz.id) === index && quiz.id !== featured?.id).slice(0, 4);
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

  return (
    <main className="quizare-public-view min-h-screen overflow-hidden bg-[var(--quizare-canvas-warm)] text-[var(--quizare-brand-ink)] dark:bg-[var(--quizare-canvas-ink)] dark:text-[var(--quizare-text-on-ink)]">
      <section className="relative isolate overflow-hidden bg-[var(--quizare-brand-ink)] text-white">
        <div className="absolute inset-0 opacity-70"><ChallengeArt quiz={featured ?? undefined} /></div>
        <div className="absolute inset-0 bg-gradient-to-r from-[var(--quizare-brand-deep)] via-[var(--quizare-brand-deep)]/95 to-[var(--quizare-brand-deep)]/55" />
        <div className="relative mx-auto grid min-h-[340px] max-w-[1240px] items-center gap-10 px-4 py-7 sm:px-6 sm:py-9 lg:min-h-[460px] lg:grid-cols-[1.08fr_0.92fr] lg:gap-8 lg:px-10 lg:py-12">
          <div className="max-w-2xl">
            <h1 className="max-w-2xl font-display text-[1.5rem] font-semibold leading-[1.16] tracking-[-0.03em] sm:text-[1.75rem] lg:text-[1.875rem]">Where professionals come together <span className="text-[var(--quizare-accent-ink)]">through knowledge.</span></h1>
            <p className="mt-3 max-w-lg text-[13px] leading-5 text-white/70 sm:text-sm">Learn. Participate. Grow.</p>
            <div className="mt-6 flex flex-wrap gap-2.5">
              <button type="button" onClick={() => navigate('discover')} className="inline-flex h-13 items-center gap-3 rounded-xl bg-[var(--quizare-accent-ink)] px-6 text-sm font-bold text-[var(--quizare-brand-ink)] shadow-lg shadow-black/20 transition hover:-translate-y-0.5 hover:bg-[var(--quizare-accent-hover)]"><Play className="h-4 w-4 fill-current" />Explore challenges <ArrowRight className="h-4 w-4" /></button>
              <button type="button" onClick={() => currentUser ? navigate('dashboard') : setAuthModalOpen(true)} className="inline-flex h-13 items-center rounded-xl border border-white/20 px-5 text-sm font-bold text-white transition hover:bg-white/10">{currentUser ? 'My Activity' : 'Join QUIZARE'}</button>
            </div>
            <div className="mt-7 flex flex-wrap gap-x-6 gap-y-2 border-t border-white/10 pt-5">
              <div><p className="font-display text-lg font-bold tabular-nums sm:text-xl">{liveCount}</p><p className="mt-0.5 text-[10px] font-semibold uppercase leading-tight tracking-[0.14em] text-white/45 sm:type-eyebrow">Live now</p></div>
              <div><p className="font-display text-lg font-bold tabular-nums sm:text-xl">{openCount}</p><p className="mt-0.5 text-[10px] font-semibold uppercase leading-tight tracking-[0.14em] text-white/45 sm:type-eyebrow">Open to join</p></div>
              <div><p className="font-display text-lg font-bold tabular-nums sm:text-xl">{approvedCategories.length}</p><p className="mt-0.5 text-[10px] font-semibold uppercase leading-tight tracking-[0.14em] text-white/45 sm:type-eyebrow">Knowledge areas</p></div>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-[480px] lg:ml-auto">
            <div className="pointer-events-none absolute -inset-3 hidden rounded-[2rem] border border-[var(--quizare-accent-ink)]/15 rotate-2 sm:block" />
            <div className="relative overflow-hidden rounded-[1.8rem] border border-white/15 bg-[var(--quizare-brand-deepest)] p-4 shadow-2xl shadow-black/40 sm:p-5">
              <FeaturedQuizCard quiz={featured} onOpen={(quizId) => navigate('quiz-details', quizId)} onBrowse={() => navigate('discover')} />
            </div>
            <div className="pointer-events-none absolute -bottom-6 right-5 hidden items-center gap-3 rounded-xl border border-white/15 bg-[var(--quizare-brand-mid)] px-4 py-2.5 shadow-xl sm:flex"><div className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--quizare-accent-ink)]/15 text-[var(--quizare-accent-ink)]"><Clock3 className="h-4 w-4" /></div><div><p className="text-[11px] font-bold text-white">Focused participation</p><p className="text-[11px] text-white/60">One question at a time</p></div></div>
          </div>
        </div>
      </section>

      <section className="quizare-page-frame mx-auto max-w-[1240px] space-y-6 py-8 sm:space-y-7 sm:py-9 lg:py-10">
        <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">Explore professional knowledge</p><h2 className="mt-2 type-section-title">Knowledge worth engaging with.</h2></div><button type="button" onClick={() => navigate('discover')} className="inline-flex items-center gap-2 text-xs font-bold text-[var(--quizare-accent-deep)] hover:gap-3 dark:text-[var(--quizare-accent-ink)]">Explore all <ArrowRight className="h-4 w-4" /></button></div>
        {challenges.length ? <div className="grid gap-3 lg:grid-cols-2">{challenges.map((quiz) => <HomeChallengeCard key={quiz.id} quiz={quiz} onOpen={() => navigate('quiz-details', quiz.id)} />)}</div> : <FeaturedQuizCard quiz={null} onOpen={(quizId) => navigate('quiz-details', quizId)} onBrowse={() => navigate('discover')} compact />}
      </section>

      <ParticipationStory />

      <section className="quizare-page-frame mx-auto max-w-[1240px] py-8 sm:py-9 lg:py-10">
        <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">Explore your professional interests</p><h2 className="mt-2 type-section-title">Explore knowledge areas.</h2><p className="mt-2 max-w-xl text-xs leading-6 text-neutral-500 dark:text-neutral-400">Discover the knowledge areas represented on QUIZARE. We are starting with pharmacy and intend to welcome more professional communities over time.</p></div><span className="text-[11px] text-neutral-500">{approvedCategories.length} available</span></div>
        <div className="mt-6 flex flex-wrap gap-2">{approvedCategories.slice(0, 12).map((category) => <button key={category.id} type="button" onClick={() => { navigate('discover'); const params = new URLSearchParams(window.location.search); params.set('category', category.id); window.history.replaceState(window.history.state, '', `${window.location.pathname}?${params.toString()}`); }} className="rounded-full border border-[var(--quizare-brand-ink)]/15 bg-white px-4 py-2.5 text-xs font-bold transition hover:border-[var(--quizare-accent-strong)]/60 hover:bg-[var(--quizare-accent-ink)]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--quizare-accent-strong)] dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] dark:hover:bg-white/10">{category.name}</button>)}</div>
      </section>

      <section className="bg-[var(--quizare-brand-ink)] text-white">
        <div className="mx-auto grid max-w-[1240px] gap-4 px-4 py-7 sm:px-6 lg:grid-cols-[1fr_1fr] lg:px-6 lg:py-8">
          <div><p className="type-eyebrow text-[var(--quizare-accent-ink)]">Recognition and achievement</p><h2 className="mt-2 type-section-title">Let your knowledge speak.</h2>{latestFinalizedQuiz && <p className="mt-2 text-[11px] font-semibold text-[var(--quizare-accent-ink)]">{latestFinalizedQuiz.title}</p>}<p className="mt-3 max-w-sm text-xs leading-6 text-white/55">Verified results from finalized challenges recognise achievement and fair participation.</p><button type="button" onClick={() => navigate('results')} className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[var(--quizare-accent-ink)] px-4 py-2.5 text-xs font-bold text-[var(--quizare-brand-ink)]">View rankings <ArrowRight className="h-4 w-4" /></button></div>
          <div className="space-y-2">
            {rankingRows.length ? rankingRows.map((row, index) => <div key={row.userId} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.05] px-4 py-3"><span className="grid h-9 w-9 place-items-center rounded-lg bg-[var(--quizare-accent-ink)]/15 font-display text-sm font-bold text-[var(--quizare-accent-ink)]">#{row.rank}</span><div className="min-w-0 flex-1"><p className="truncate text-xs font-bold">{row.userName}</p><p className="truncate text-[11px] text-white/45">{row.handle ? `@${row.handle}` : 'Verified player'}</p></div><span className="text-xs font-bold tabular-nums">{row.score} pts</span></div>) : <div className="flex min-h-32 items-center justify-center rounded-xl border border-dashed border-white/15 px-5 text-center text-xs text-white/45"><Users className="mr-2 h-4 w-4 shrink-0 text-[var(--quizare-accent-ink)]" />Verified rankings will appear after results are finalized.</div>}
          </div>
        </div>
      </section>

    </main>
  );
};
