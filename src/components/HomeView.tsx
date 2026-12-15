import React, { useMemo } from 'react';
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
        <div className="relative mx-auto grid min-h-[340px] max-w-[1240px] items-center gap-5 px-4 py-6 sm:px-8 sm:py-8 lg:min-h-[460px] lg:grid-cols-[1.08fr_0.92fr] lg:px-10 lg:py-12">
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
            <div className="absolute -inset-5 rounded-[2rem] border border-[var(--quizare-accent-ink)]/15 rotate-3" />
            <div className="relative overflow-hidden rounded-[1.8rem] border border-white/15 bg-[var(--quizare-brand-deepest)] p-4 shadow-2xl shadow-black/40 sm:p-5">
              <FeaturedQuizCard quiz={featured} onOpen={(quizId) => navigate('quiz-details', quizId)} onBrowse={() => navigate('discover')} />
            </div>
            <div className="absolute -bottom-6 -left-5 hidden items-center gap-3 rounded-xl border border-white/10 bg-[var(--quizare-brand-mid)] px-4 py-3 shadow-xl sm:flex"><div className="grid h-9 w-9 place-items-center rounded-lg bg-[var(--quizare-accent-ink)]/15 text-[var(--quizare-accent-ink)]"><Clock3 className="h-4 w-4" /></div><div><p className="text-[11px] font-bold text-white">Focused participation</p><p className="text-[11px] text-white/45">One question at a time</p></div></div>
          </div>
        </div>
      </section>

      <section className="quizare-page-frame mx-auto max-w-[1240px] space-y-6 py-8 sm:space-y-7 sm:py-9 lg:py-10">
        <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">Explore professional knowledge</p><h2 className="mt-2 type-section-title">Knowledge worth engaging with.</h2></div><button type="button" onClick={() => navigate('discover')} className="inline-flex items-center gap-2 text-xs font-bold text-[var(--quizare-accent-deep)] hover:gap-3 dark:text-[var(--quizare-accent-ink)]">Explore all <ArrowRight className="h-4 w-4" /></button></div>
        {challenges.length ? <div className="grid gap-3 lg:grid-cols-2">{challenges.map((quiz) => <HomeChallengeCard key={quiz.id} quiz={quiz} onOpen={() => navigate('quiz-details', quiz.id)} />)}</div> : <FeaturedQuizCard quiz={null} onOpen={(quizId) => navigate('quiz-details', quizId)} onBrowse={() => navigate('discover')} compact />}
      </section>

      <section className="border-y border-[var(--quizare-brand-ink)]/10 bg-[var(--quizare-surface-warm)] dark:border-white/10 dark:bg-[var(--quizare-surface-ink)]">
        <div className="mx-auto grid max-w-[1240px] gap-4 px-4 py-6 sm:px-8 lg:grid-cols-[0.85fr_1.15fr] lg:px-10 lg:py-7">
          <div><p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">How participation works</p><h2 className="mt-2 type-section-title">Knowledge brings us together.</h2><p className="mt-4 max-w-sm text-xs leading-6 text-neutral-600 dark:text-neutral-400">Discover professional challenges, take part, learn from every experience and build a record of participation.</p></div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[{n:'01',title:'Discover',desc:'Find a knowledge challenge'},{n:'02',title:'Join',desc:'Take your place'},{n:'03',title:'Participate',desc:'Put knowledge into action'},{n:'04',title:'Grow',desc:'Learn and build recognition'}].map((step) => <div key={step.n} className="rounded-xl border border-[var(--quizare-brand-ink)]/10 bg-white p-3 dark:border-white/10 dark:bg-[var(--quizare-canvas-ink)]"><p className="font-mono text-[11px] font-bold text-[var(--quizare-accent-strong)]">{step.n}</p><h3 className="mt-3 font-display text-sm font-semibold">{step.title}</h3><p className="mt-1 text-[11px] text-neutral-500">{step.desc}</p></div>)}
          </div>
        </div>
      </section>

      <section className="quizare-page-frame mx-auto max-w-[1240px] py-8 sm:py-9 lg:py-10">
        <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">Explore your professional interests</p><h2 className="mt-2 type-section-title">Explore knowledge areas.</h2><p className="mt-2 max-w-xl text-xs leading-6 text-neutral-500 dark:text-neutral-400">Discover the knowledge areas represented on QUIZARE. We are starting with pharmacy and intend to welcome more professional communities over time.</p></div><span className="text-[11px] text-neutral-500">{approvedCategories.length} available</span></div>
        <div className="mt-6 flex flex-wrap gap-2">{approvedCategories.slice(0, 12).map((category) => <button key={category.id} type="button" onClick={() => { navigate('discover'); const params = new URLSearchParams(window.location.search); params.set('category', category.id); window.history.replaceState(window.history.state, '', `${window.location.pathname}?${params.toString()}`); }} className="rounded-full border border-[var(--quizare-brand-ink)]/15 bg-white px-4 py-2.5 text-xs font-bold transition hover:border-[var(--quizare-accent-strong)]/60 hover:bg-[var(--quizare-accent-ink)]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--quizare-accent-strong)] dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] dark:hover:bg-white/10">{category.name}</button>)}</div>
      </section>

      <section className="bg-[var(--quizare-brand-ink)] text-white">
        <div className="mx-auto grid max-w-[1240px] gap-4 px-4 py-7 sm:px-8 lg:grid-cols-[1fr_1fr] lg:px-10 lg:py-8">
          <div><p className="type-eyebrow text-[var(--quizare-accent-ink)]">Recognition and achievement</p><h2 className="mt-2 type-section-title">Let your knowledge speak.</h2>{latestFinalizedQuiz && <p className="mt-2 text-[11px] font-semibold text-[var(--quizare-accent-ink)]">{latestFinalizedQuiz.title}</p>}<p className="mt-3 max-w-sm text-xs leading-6 text-white/55">Verified results from finalized challenges recognise achievement and fair participation.</p><button type="button" onClick={() => navigate('results')} className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[var(--quizare-accent-ink)] px-4 py-2.5 text-xs font-bold text-[var(--quizare-brand-ink)]">View rankings <ArrowRight className="h-4 w-4" /></button></div>
          <div className="space-y-2">
            {rankingRows.length ? rankingRows.map((row, index) => <div key={row.userId} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.05] px-4 py-3"><span className="grid h-9 w-9 place-items-center rounded-lg bg-[var(--quizare-accent-ink)]/15 font-display text-sm font-bold text-[var(--quizare-accent-ink)]">#{row.rank}</span><div className="min-w-0 flex-1"><p className="truncate text-xs font-bold">{row.userName}</p><p className="truncate text-[11px] text-white/45">{row.handle ? `@${row.handle}` : 'Verified player'}</p></div><span className="text-xs font-bold tabular-nums">{row.score} pts</span></div>) : <div className="flex min-h-32 items-center justify-center rounded-xl border border-dashed border-white/15 px-5 text-center text-xs text-white/45"><Users className="mr-2 h-4 w-4 shrink-0 text-[var(--quizare-accent-ink)]" />Verified rankings will appear after results are finalized.</div>}
          </div>
        </div>
      </section>

    </main>
  );
};
