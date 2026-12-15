import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight, ArrowUpRight, ChevronRight, Clock3, Filter, LockKeyhole, Search, Trophy, Users, X,
} from 'lucide-react';
import { useQuizare } from '../services/QuizareContext';
import { formatMinorCurrency } from '../config/brand';
import type { DifficultyLevel, Quiz } from '../types/domain';
import { computeEnforcedRegistrationDeadline } from '../domain/registration';

type StatusFilter = 'ALL' | 'REGISTRATION_OPEN' | 'LIVE' | 'RESULTS_FINALIZED';

const formatRemaining = (target: number, now: number) => {
  const remaining = target - now;
  if (remaining <= 0) return 'Registration closed';
  const hours = Math.floor(remaining / 3_600_000);
  const days = Math.floor(hours / 24);
  if (days > 0) return `${days}d ${hours % 24}h left`;
  const minutes = Math.floor((remaining % 3_600_000) / 60_000);
  return `${hours}h ${minutes}m left`;
};

const isRewardFundingPending = (quiz: Quiz) => quiz.challengeType === 'REWARD' && quiz.rewardChallenge?.status === 'AWAITING_FUNDING' && quiz.rewardChallenge.fundingStatus !== 'VERIFIED';

const isRegistrationCurrentlyOpen = (quiz: Quiz, now: number) =>
  quiz.status === 'REGISTRATION_OPEN'
  && now < computeEnforcedRegistrationDeadline(quiz.startTimeMs, quiz.registrationDeadlineMs);

const getStatusLabel = (quiz: Quiz, now: number) => {
  if (isRewardFundingPending(quiz)) return quiz.rewardChallenge?.fundingStatus === 'FAILED' ? 'Reward funding needs attention' : 'Awaiting verified reward funding';
  if (quiz.challengeType === 'REWARD' && quiz.rewardChallenge?.status === 'WINNER_PENDING_VERIFICATION') return 'Winner verification in progress';
  if (quiz.challengeType === 'REWARD' && quiz.status !== 'SUSPENDED' && quiz.rewardChallenge?.status === 'LIVE' && now > quiz.rewardChallenge.endsAtMs) return 'Challenge window closed · expiry review pending';
  if (quiz.challengeType === 'REWARD' && quiz.rewardChallenge?.status === 'EXPIRED') return 'No perfect score · refund review';
  if (quiz.challengeType === 'REWARD' && quiz.rewardChallenge?.status === 'REFUND_PENDING') return 'Reward refund pending';
  if (quiz.challengeType === 'REWARD' && quiz.rewardChallenge?.status === 'REFUNDED') return 'Reward refunded';
  if (quiz.challengeType === 'REWARD' && quiz.rewardChallenge?.status === 'AWARDED') return 'Winner verified · payout unavailable';
  if (quiz.challengeType === 'REWARD' && quiz.rewardChallenge?.status === 'PAID') return 'Payout record · disbursement inactive';
  if (quiz.status === 'REGISTRATION_OPEN') return formatRemaining(computeEnforcedRegistrationDeadline(quiz.startTimeMs, quiz.registrationDeadlineMs), now);
  if (quiz.status === 'RESULTS_FINALIZED') return 'Results published';
  if (quiz.status === 'COMPLETED') return 'Challenge completed';
  if (quiz.status === 'LIVE') return 'Live now';
  return quiz.status.replace(/_/g, ' ').toLowerCase();
};

const QuizArtwork: React.FC<{ quiz: Quiz; compact?: boolean }> = ({ quiz, compact = false }) => {
  const [failed, setFailed] = useState(false);
  if (quiz.coverImage && !failed) {
    return <img src={quiz.coverImage} alt="" onError={() => setFailed(true)} referrerPolicy="no-referrer" className="h-full w-full object-cover" />;
  }
  return (
    <div aria-hidden="true" className="relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-br from-[var(--quizare-brand-soft-ink)] via-[var(--quizare-brand-ink)] to-[var(--quizare-brand-deepest)]">
      <div className="absolute -right-12 -top-20 h-52 w-52 rounded-full border border-white/10" />
      <div className="absolute -right-5 -top-12 h-40 w-40 rounded-full border border-[var(--quizare-accent-ink)]/20" />
      <div className="absolute -bottom-20 -left-8 h-48 w-48 rounded-full bg-[var(--quizare-accent-ink)]/15 blur-2xl" />
      <span className="absolute right-4 top-1 rotate-12 font-display text-8xl font-bold text-white/[0.045]">Q</span>
      <Trophy className={compact ? 'relative h-8 w-8 text-[var(--quizare-accent-ink)]' : 'relative h-11 w-11 text-[var(--quizare-accent-ink)]'} strokeWidth={1.25} />
    </div>
  );
};

const ChallengeCard: React.FC<{ quiz: Quiz; now: number; onOpen: () => void }> = ({ quiz, now, onOpen }) => {
  const live = quiz.status === 'LIVE' && (quiz.challengeType !== 'REWARD' || (['LIVE', 'WINNER_PENDING_VERIFICATION'].includes(String(quiz.rewardChallenge?.status)) && now <= Number(quiz.rewardChallenge?.endsAtMs ?? 0)));
  const open = isRegistrationCurrentlyOpen(quiz, now) && (quiz.challengeType !== 'REWARD' || (['LIVE', 'WINNER_PENDING_VERIFICATION'].includes(String(quiz.rewardChallenge?.status)) && now <= Number(quiz.rewardChallenge?.endsAtMs ?? 0)));
  const rewardPending = isRewardFundingPending(quiz);
  const rewardStatus = quiz.challengeType === 'REWARD' ? quiz.rewardChallenge?.status : undefined;
  const completed = ['RESULTS_FINALIZED', 'COMPLETED'].includes(quiz.status);
  const feeLabel = quiz.entryFeeMinor > 0 ? 'Paid entry unavailable' : 'Free participation';
  return (
    <article className="group overflow-hidden rounded-[18px] border border-[var(--quizare-brand-ink)]/10 bg-white transition duration-200 hover:-translate-y-1 hover:border-[var(--quizare-accent-strong)]/45 hover:shadow-xl hover:shadow-[var(--quizare-brand-ink)]/[0.07] dark:border-white/10 dark:bg-[var(--quizare-surface-ink)]">
      <button type="button" onClick={onOpen} className="block w-full text-left" aria-label={'Open ' + quiz.title}>
        <div className="relative h-32 overflow-hidden sm:h-36">
          <QuizArtwork quiz={quiz} />
          <div className="absolute inset-0 bg-gradient-to-t from-[var(--quizare-brand-deepest)]/65 via-transparent to-transparent" />
          <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
            <span className={'status-pill ' + (live ? 'bg-[var(--quizare-danger-soft)] text-[var(--quizare-danger-strong)]' : open ? 'bg-[var(--quizare-accent-ink)] text-[var(--quizare-brand-ink)]' : 'bg-white/90 text-[var(--quizare-brand-ink)]')}>{live ? 'Live now' : open ? 'Registration open' : rewardPending ? (quiz.rewardChallenge?.fundingStatus === 'FAILED' ? 'Funding needs attention' : 'Reward funding pending') : rewardStatus === 'WINNER_PENDING_VERIFICATION' ? 'Winner verification' : rewardStatus === 'EXPIRED' ? 'No perfect score' : rewardStatus === 'REFUND_PENDING' ? 'Refund pending' : rewardStatus === 'REFUNDED' ? 'Reward refunded' : rewardStatus === 'AWARDED' ? 'Winner verified · payout unavailable' : rewardStatus === 'PAID' ? 'Payout record · disbursement inactive' : completed ? 'Results published' : 'Challenge details'}</span>
            {quiz.visibility === 'PRIVATE' && <span className="inline-flex items-center gap-1 rounded-full bg-black/40 px-2 py-1 text-[11px] font-bold text-white"><LockKeyhole className="h-3 w-3" />Invite only</span>}
          </div>
          <span className="absolute bottom-3 left-3 text-[10px] font-semibold text-white/85">{quiz.categoryName}</span>
          {quiz.reviewerApproved && <span className="status-pill absolute bottom-3 right-3 border border-white/25 bg-black/25 text-white">Reviewed</span>}
        </div>
        <div className="p-4">
          <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">
            <span className="text-[10px]">{quiz.difficulty.toLowerCase()}</span>
            <span className="inline-flex items-center gap-1 text-neutral-400"><Clock3 className="h-3 w-3" />{quiz.questionTimerSeconds}s per question</span>
          </div>
          <h3 className="mt-2 line-clamp-2 min-h-[42px] font-display text-[16px] font-bold leading-[1.3] tracking-tight text-[var(--quizare-brand-ink)] group-hover:text-[var(--quizare-accent-deep)] dark:text-white dark:group-hover:text-[var(--quizare-accent-ink)]">{quiz.title}</h3>
          <p className="mt-1.5 line-clamp-2 min-h-[32px] text-xs leading-5 text-neutral-500 dark:text-neutral-400">{quiz.description || 'A QUIZARE knowledge challenge. Open it to review the subject, format and participation requirements.'}</p>
          <div className="mt-4 grid grid-cols-2 gap-3 border-y border-neutral-100 py-3 dark:border-white/[0.08]">
            <div><p className="text-[11px] uppercase tracking-wider text-neutral-400">Questions</p><p className="mt-0.5 text-sm font-bold tabular-nums text-[var(--quizare-brand-ink)] dark:text-white">{quiz.questionCount}</p></div>
            <div><p className="text-[11px] uppercase tracking-wider text-neutral-400">Participants</p><p className="mt-0.5 inline-flex items-center gap-1 text-sm font-bold tabular-nums text-[var(--quizare-brand-ink)] dark:text-white"><Users className="h-3 w-3 text-neutral-400" />{quiz.registeredCount.toLocaleString()}</p></div>
          </div>
          <div className="flex items-center justify-between gap-2 pt-3">
            <div className="min-w-0"><p className="text-[11px] uppercase tracking-wider text-neutral-400">{quiz.challengeType === 'REWARD' && quiz.rewardChallenge ? 'Configured reward · illustrative' : 'Entry status'}</p><p className="mt-0.5 truncate text-xs font-bold text-[var(--quizare-brand-ink)] dark:text-white">{quiz.challengeType === 'REWARD' && quiz.rewardChallenge ? formatMinorCurrency(quiz.rewardChallenge.amountMinor, quiz.rewardChallenge.currency) : feeLabel}</p></div>
            <span className={'inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-2 text-xs font-semibold transition ' + (live ? 'bg-[var(--quizare-danger-soft)] text-[var(--quizare-danger-strong)]' : 'bg-[var(--quizare-brand-ink)] text-white group-hover:bg-[var(--quizare-brand-soft-ink)] dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]')}>{completed ? 'View results' : live ? 'Enter challenge' : 'View details'}<ArrowUpRight className="h-3 w-3" /></span>
          </div>
          <p className="mt-2 text-[11px] font-semibold text-neutral-400">{getStatusLabel(quiz, now)}</p>
        </div>
      </button>
    </article>
  );
};

const FilterChip: React.FC<{ active: boolean; children: React.ReactNode; onClick: () => void }> = ({ active, children, onClick }) => (
  <button type="button" onClick={onClick} aria-pressed={active} className={'shrink-0 rounded-full px-4 py-2 text-[11px] font-bold transition ' + (active ? 'bg-[var(--quizare-brand-ink)] text-white shadow-sm dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]' : 'border border-[var(--quizare-brand-ink)]/10 bg-white text-neutral-600 hover:border-[var(--quizare-accent-strong)]/50 hover:text-[var(--quizare-brand-ink)] dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] dark:text-neutral-300')}>
    {children}
  </button>
);

export const DiscoveryView: React.FC = () => {
  const { quizzes, categories, registrations, currentUser, navigate, quizDiscoveryStatus, quizDiscoveryError, quizDiscoveryHasMore, loadMorePublicQuizzes, searchPublicQuizzes } = useQuizare();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(() => new URLSearchParams(window.location.search).get('category') || 'ALL');
  const [difficulty, setDifficulty] = useState<'ALL' | DifficultyLevel>('ALL');
  const [status, setStatus] = useState<StatusFilter>('ALL');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState('');
  const initialFilterRequest = useRef(true);

  useEffect(() => {
    const filters = {
      categoryId: category,
      difficulty,
      status,
      search,
    };
    if (initialFilterRequest.current) {
      initialFilterRequest.current = false;
      if (category === 'ALL' && difficulty === 'ALL' && status === 'ALL' && !search.trim()) return;
    }
    const timer = window.setTimeout(() => {
      void searchPublicQuizzes(filters).catch(() => undefined);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [category, difficulty, status, search, searchPublicQuizzes]);
  const now = Date.now();

  const allPublicQuizzes = useMemo(() => quizzes.filter((quiz) =>
    quiz.visibility === 'PUBLIC' && (
      ['REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'LIVE', 'COMPLETED', 'RESULTS_FINALIZED'].includes(quiz.status) &&
      !isRewardFundingPending(quiz)
    )
  ), [quizzes]);

  const featured = allPublicQuizzes.find((quiz) => quiz.status === 'LIVE')
    ?? allPublicQuizzes.find((quiz) => quiz.status === 'REGISTRATION_OPEN' && quiz.reviewerApproved)
    ?? null;

  const filteredQuizzes = useMemo(() => allPublicQuizzes.filter((quiz) => {
    if (category !== 'ALL' && quiz.categoryId !== category) return false;
    if (difficulty !== 'ALL' && quiz.difficulty !== difficulty) return false;
    if (status === 'REGISTRATION_OPEN' && !isRegistrationCurrentlyOpen(quiz, now)) return false;
    if (status === 'LIVE' && quiz.status !== 'LIVE') return false;
    if (status === 'RESULTS_FINALIZED' && !['COMPLETED', 'RESULTS_FINALIZED'].includes(quiz.status)) return false;
    const needle = search.trim().toLowerCase();
    return !needle || `${quiz.title} ${quiz.description} ${quiz.categoryName} ${quiz.creatorName} ${quiz.tags.join(' ')}`.toLowerCase().includes(needle);
  }), [allPublicQuizzes, category, difficulty, status, search, now]);

  const activeFilterCount = [Boolean(search.trim()), category !== 'ALL', difficulty !== 'ALL', status !== 'ALL'].filter(Boolean).length;
  const hasActiveFilters = activeFilterCount > 0;
  const visibleQuizzes = !hasActiveFilters && featured
    ? filteredQuizzes.filter((quiz) => quiz.id !== featured.id)
    : filteredQuizzes;

  const privateQuizzes = useMemo(() => quizzes.filter((quiz) => {
    if (quiz.visibility !== 'PRIVATE' || ['DRAFT', 'SUSPENDED'].includes(quiz.status)) return false;
    const isHost = quiz.creatorId === currentUser?.uid;
    const isParticipant = registrations.some((registration) => registration.quizId === quiz.id && registration.userId === currentUser?.uid);
    if (!currentUser || (!isHost && !isParticipant)) return false;
    const needle = search.trim().toLowerCase();
    return !needle || `${quiz.title} ${quiz.description} ${quiz.categoryName}`.toLowerCase().includes(needle);
  }), [quizzes, currentUser, registrations, search]);

  const approvedCategories = categories.filter((item) => item.moderationStatus === 'APPROVED');
  const selectCategory = (nextCategory: string) => {
    setCategory(nextCategory);
    const params = new URLSearchParams(window.location.search);
    if (nextCategory === 'ALL') params.delete('category');
    else params.set('category', nextCategory);
    const query = params.toString();
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);
  };

  const resetFilters = () => {
    setSearch('');
    selectCategory('ALL');
    setDifficulty('ALL');
    setStatus('ALL');
    setFiltersOpen(false);
  };

  const statusTabs: { value: StatusFilter; label: string }[] = [
    { value: 'ALL', label: 'All challenges' },
    { value: 'REGISTRATION_OPEN', label: 'Open' },
    { value: 'LIVE', label: 'Live now' },
    { value: 'RESULTS_FINALIZED', label: 'Completed' },
  ];

  return (
    <main className="quizare-public-view min-h-screen bg-[var(--quizare-canvas-warm)] px-4 pb-14 pt-6 text-[var(--quizare-brand-ink)] dark:bg-[var(--quizare-canvas-ink)] dark:text-[var(--quizare-text-on-ink)] sm:px-6 sm:pt-8">
      <div className="quizare-page-frame mx-auto max-w-[1240px] space-y-8 sm:space-y-9">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
          <button type="button" onClick={() => navigate('home')} className="rounded-md py-1 transition hover:text-[var(--quizare-brand-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--quizare-accent-strong)]/50 dark:hover:text-white">
            Home
          </button>
          <ChevronRight aria-hidden="true" className="h-3 w-3 shrink-0 text-neutral-400" />
          <span aria-current="page" className="text-[var(--quizare-brand-ink)] dark:text-white">Discover knowledge</span>
        </nav>
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]"><span className="h-px w-5 bg-[var(--quizare-accent-mid)]" />DISCOVER KNOWLEDGE</p>
            <h1 className="mt-2 type-page-title">Find a knowledge challenge.</h1>
            <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400 sm:text-sm">Explore professional knowledge challenges and find opportunities to take part.</p>
          </div>

        </header>

        {!hasActiveFilters && (featured ? (
          <section className="relative isolate overflow-hidden rounded-[20px] bg-[var(--quizare-brand-ink)] p-4 text-white shadow-lg shadow-[var(--quizare-brand-ink)]/10 dark:bg-[var(--quizare-brand-mid)] sm:p-6 lg:p-7">
            <div className="absolute inset-0 -z-20 opacity-35"><QuizArtwork quiz={featured} /></div>
            <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[var(--quizare-brand-deep)] via-[var(--quizare-brand-deep)]/95 to-[var(--quizare-brand-deep)]/45" />
            <div className="absolute -right-20 -top-36 -z-10 h-[390px] w-[390px] rounded-full border border-white/10 shadow-[0_0_0_35px_rgba(255,255,255,0.025),0_0_0_70px_rgba(255,255,255,0.02)]" />
            <div className="grid items-center gap-6 lg:grid-cols-[1fr_230px]">
              <div className="max-w-3xl">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={'status-pill ' + (featured.status === 'LIVE' ? 'bg-[var(--quizare-danger-soft)] text-[var(--quizare-danger-strong)]' : isRegistrationCurrentlyOpen(featured, now) ? 'bg-[var(--quizare-accent-ink)] text-[var(--quizare-brand-ink)]' : 'border border-white/20 bg-white/10 text-white/80')}>{featured.status === 'LIVE' ? '● Live now' : isRegistrationCurrentlyOpen(featured, now) ? 'Registration open' : 'Registration closed'}</span>
                  <span className="text-[10px] font-semibold text-white/55">Featured knowledge challenge</span>
                </div>
                <p className="mt-3 text-[10px] font-semibold text-[var(--quizare-accent-ink)]">{featured.categoryName} · {featured.difficulty.toLowerCase()}</p>
                <h2 className="mt-2 max-w-2xl font-display text-lg font-semibold leading-[1.25] tracking-tight text-white sm:text-xl">{featured.title}</h2>
                {featured.description && <p className="mt-3 line-clamp-2 max-w-2xl text-xs leading-5 text-white/70 sm:text-sm">{featured.description}</p>}
                <div className="mt-5 flex flex-wrap gap-x-6 gap-y-3">
                  <div><p className="text-[11px] uppercase tracking-wider text-white/50">Questions</p><p className="mt-0.5 text-sm font-bold">{featured.questionCount}</p></div>
                  <div><p className="text-[11px] uppercase tracking-wider text-white/50">Question timer</p><p className="mt-0.5 text-sm font-bold">{featured.questionTimerSeconds}s</p></div>
                  <div><p className="text-[11px] uppercase tracking-wider text-white/50">Participants</p><p className="mt-0.5 text-sm font-bold">{featured.registeredCount.toLocaleString()}</p></div>
                  <div><p className="text-[11px] uppercase tracking-wider text-white/50">Entry status</p><p className="mt-0.5 text-sm font-bold">{featured.entryFeeMinor > 0 ? 'Paid entry unavailable' : 'Free participation'}</p></div>
                </div>
                <button type="button" onClick={() => navigate('quiz-details', featured.id)} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[var(--quizare-accent-ink)] px-4 py-3 text-xs font-bold text-[var(--quizare-brand-ink)] transition hover:bg-[var(--quizare-accent-hover)]">View challenge <ArrowRight className="h-4 w-4" /></button>
              </div>
              <div className="relative hidden h-[190px] items-center justify-center overflow-hidden rounded-2xl border border-white/15 bg-white/[0.045] lg:flex">
                <div className="absolute h-40 w-40 rounded-full border border-[var(--quizare-accent-ink)]/35" />
                <div className="absolute h-28 w-28 rounded-full border border-white/20" />
                <Trophy className="relative h-16 w-16 text-[var(--quizare-accent-ink)]" strokeWidth={1.1} />
                <span className="absolute bottom-4 text-[10px] font-bold tracking-[0.22em] text-white/55">KNOWLEDGE IN PLAY</span>
              </div>
            </div>
          </section>
        ) : quizDiscoveryStatus === 'loading' ? (
          <section role="status" aria-live="polite" aria-label="Loading featured challenge" className="animate-pulse rounded-[20px] bg-[var(--quizare-brand-ink)] p-5 text-white dark:bg-[var(--quizare-brand-mid)]"><div className="h-3 w-28 rounded bg-white/15"/><div className="mt-4 h-5 w-2/3 rounded bg-white/15"/><div className="mt-3 h-3 w-1/2 rounded bg-white/10"/></section>
        ) : (
          <section className="relative overflow-hidden rounded-[22px] bg-[var(--quizare-brand-ink)] px-5 py-6 text-white sm:px-7 sm:py-7">
            <div className="absolute -right-12 -top-24 h-64 w-64 rounded-full border border-white/10" />
            <div className="relative max-w-xl">
              <p className="type-eyebrow text-[var(--quizare-accent-ink)]">Your next challenge starts here</p>
              <h2 className="mt-2 font-display text-xl font-bold sm:text-2xl">The lobby is ready when you are.</h2>
              <p className="mt-2 text-xs leading-5 text-white/65">Explore the available knowledge challenges below, or check back as new opportunities open.</p>
            </div>
          </section>
        ))}

        <section className="space-y-6" aria-label="Discover knowledge challenges">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div><h2 className="type-section-title">Explore knowledge challenges <span aria-live="polite" aria-atomic="true" className="ml-1 align-middle text-xs font-semibold text-neutral-400">{visibleQuizzes.length.toLocaleString()}</span></h2><p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">Explore a subject. Take part. Keep learning.</p></div>
            <div className="flex w-full gap-2 sm:max-w-[470px]">
              <label className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search challenges, subjects or topics" aria-label="Search challenges" className="h-11 w-full rounded-xl border border-neutral-200 bg-white pl-9 pr-3 text-xs placeholder:text-xs outline-none transition focus:border-[var(--quizare-accent-strong)] focus:ring-2 focus:ring-[var(--quizare-accent-ink)]/20 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)]" /></label>
              <button type="button" onClick={() => setFiltersOpen((open) => !open)} aria-expanded={filtersOpen} aria-label={activeFilterCount > 0 ? `Toggle advanced filters, ${activeFilterCount} active` : "Toggle advanced filters"} className={'relative grid h-11 w-11 shrink-0 place-items-center rounded-xl border transition ' + (filtersOpen ? 'border-[var(--quizare-brand-ink)] bg-[var(--quizare-brand-ink)] text-white dark:border-[var(--quizare-accent-ink)] dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]' : 'border-neutral-200 bg-white text-[var(--quizare-brand-ink)] dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] dark:text-white')}><Filter className="h-4 w-4" />{activeFilterCount > 0 && <span aria-hidden="true" className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-[var(--quizare-accent-ink)] px-1 text-[9px] font-bold text-[var(--quizare-brand-ink)]">{activeFilterCount}</span>}</button>
            </div>
          </div>

          <div className="hidden gap-2 sm:flex sm:flex-wrap">
            {statusTabs.map((tab) => <FilterChip key={tab.value} active={status === tab.value} onClick={() => setStatus(tab.value)}>{tab.label}</FilterChip>)}
          </div>

          <div className="hidden flex-nowrap gap-1.5 border-b border-[var(--quizare-brand-ink)]/10 pb-3 dark:border-white/10 sm:flex sm:flex-wrap">
            <button type="button" onClick={() => selectCategory('ALL')} aria-pressed={category === 'ALL'} className={'rounded-lg px-3 py-2 text-[11px] font-bold transition ' + (category === 'ALL' ? 'bg-[var(--quizare-brand-soft)] text-[var(--quizare-brand-ink)] dark:bg-[var(--quizare-accent-ink)]/15 dark:text-[var(--quizare-accent-ink)]' : 'text-neutral-500 hover:bg-white dark:hover:bg-white/5')}>All disciplines</button>
            {approvedCategories.map((item) => <button key={item.id} type="button" onClick={() => selectCategory(item.id)} aria-pressed={category === item.id} className={'rounded-lg px-3 py-2 text-[11px] font-bold transition ' + (category === item.id ? 'bg-[var(--quizare-brand-soft)] text-[var(--quizare-brand-ink)] dark:bg-[var(--quizare-accent-ink)]/15 dark:text-[var(--quizare-accent-ink)]' : 'text-neutral-500 hover:bg-white dark:hover:bg-white/5')}>{item.name}</button>)}
          </div>

          {filtersOpen && <div className="flex flex-col gap-4 rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] sm:flex-row sm:flex-wrap sm:items-end">
            <div className="sm:hidden">
              <p className="type-field-label text-neutral-500">Challenge status</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {statusTabs.map((tab) => <FilterChip key={tab.value} active={status === tab.value} onClick={() => setStatus(tab.value)}>{tab.label}</FilterChip>)}
              </div>
            </div>
            <div className="sm:hidden">
              <p className="type-field-label text-neutral-500">Discipline</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" onClick={() => selectCategory('ALL')} aria-pressed={category === 'ALL'} className={'rounded-lg border px-3 py-2 text-[11px] font-bold transition ' + (category === 'ALL' ? 'border-[var(--quizare-accent-ink)] bg-[var(--quizare-accent-ink)]/15 text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]' : 'border-neutral-200 text-neutral-600 dark:border-white/10 dark:text-neutral-300')}>All disciplines</button>
                {approvedCategories.map((item) => <button key={item.id} type="button" onClick={() => selectCategory(item.id)} aria-pressed={category === item.id} className={'rounded-lg border px-3 py-2 text-[11px] font-bold transition ' + (category === item.id ? 'border-[var(--quizare-accent-ink)] bg-[var(--quizare-accent-ink)]/15 text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]' : 'border-neutral-200 text-neutral-600 dark:border-white/10 dark:text-neutral-300')}>{item.name}</button>)}
              </div>
            </div>
            <label className="min-w-[180px] flex-1 type-field-label text-neutral-500">Difficulty<select value={difficulty} onChange={(event) => setDifficulty(event.target.value as typeof difficulty)} className="mt-1.5 h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-xs text-[var(--quizare-brand-ink)] outline-none dark:border-white/10 dark:bg-[var(--quizare-canvas-ink)] dark:text-white"><option value="ALL">All levels</option><option value="FOUNDATIONAL">Foundational</option><option value="INTERMEDIATE">Intermediate</option><option value="ADVANCED">Advanced</option><option value="EXPERT">Expert</option></select></label>
            <button type="button" onClick={resetFilters} className="inline-flex h-10 items-center gap-1.5 self-start rounded-lg px-3 text-[11px] font-bold text-[var(--quizare-accent-text)] hover:bg-[var(--quizare-accent-ink)]/10 dark:text-[var(--quizare-accent-ink)] sm:self-auto"><X className="h-3.5 w-3.5" />Reset filters</button>
          </div>}

          {hasActiveFilters && (
            <div className="flex flex-wrap items-center gap-2" aria-label="Active discovery filters">
              <span className="text-[11px] font-semibold text-neutral-500">Filtered by</span>
              {search.trim() && <button type="button" onClick={() => setSearch('')} className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-[var(--quizare-brand-ink)]/10 bg-white px-3 py-1.5 text-[11px] font-semibold text-neutral-700 hover:border-[var(--quizare-accent-strong)]/50 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] dark:text-neutral-200">“{search.trim()}” <X aria-hidden="true" className="h-3 w-3" /><span className="sr-only">Clear search filter</span></button>}
              {category !== 'ALL' && <button type="button" onClick={() => selectCategory('ALL')} className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-[var(--quizare-brand-ink)]/10 bg-white px-3 py-1.5 text-[11px] font-semibold text-neutral-700 hover:border-[var(--quizare-accent-strong)]/50 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] dark:text-neutral-200">{approvedCategories.find((item) => item.id === category)?.name ?? 'Selected discipline'} <X aria-hidden="true" className="h-3 w-3" /><span className="sr-only">Clear discipline filter</span></button>}
              {difficulty !== 'ALL' && <button type="button" onClick={() => setDifficulty('ALL')} className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-[var(--quizare-brand-ink)]/10 bg-white px-3 py-1.5 text-[11px] font-semibold text-neutral-700 hover:border-[var(--quizare-accent-strong)]/50 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] dark:text-neutral-200">{difficulty.charAt(0) + difficulty.slice(1).toLowerCase()} <X aria-hidden="true" className="h-3 w-3" /><span className="sr-only">Clear difficulty filter</span></button>}
              {status !== 'ALL' && <button type="button" onClick={() => setStatus('ALL')} className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-[var(--quizare-brand-ink)]/10 bg-white px-3 py-1.5 text-[11px] font-semibold text-neutral-700 hover:border-[var(--quizare-accent-strong)]/50 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] dark:text-neutral-200">{statusTabs.find((tab) => tab.value === status)?.label ?? 'Selected status'} <X aria-hidden="true" className="h-3 w-3" /><span className="sr-only">Clear status filter</span></button>}
              <button type="button" onClick={resetFilters} className="min-h-8 rounded-full px-2.5 py-1.5 text-[11px] font-bold text-[var(--quizare-accent-text)] hover:bg-[var(--quizare-accent-ink)]/10 dark:text-[var(--quizare-accent-ink)]">Clear all</button>
            </div>
          )}

          {quizDiscoveryStatus === 'loading' ? (
            <div role="status" aria-live="polite" aria-label="Loading challenges" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, index) => <div key={index} className="animate-pulse overflow-hidden rounded-[18px] border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)]"><div className="h-28 rounded-xl bg-neutral-100 dark:bg-white/5"/><div className="mt-4 h-3 w-1/3 rounded bg-neutral-100 dark:bg-white/5"/><div className="mt-3 h-4 w-4/5 rounded bg-neutral-100 dark:bg-white/5"/><div className="mt-2 h-3 w-full rounded bg-neutral-100 dark:bg-white/5"/></div>)}</div>
          ) : quizDiscoveryStatus === 'error' ? (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-200"><p className="font-semibold">Challenges could not be loaded.</p><p className="mt-1 text-xs">{quizDiscoveryError || 'The discovery service is temporarily unavailable. Please try again.'}</p><button type="button" onClick={() => void searchPublicQuizzes({ categoryId: category, difficulty, status, search })} className="mt-3 rounded-lg border border-current/20 px-3 py-2 text-xs font-semibold">Retry loading challenges</button></div>
          ) : visibleQuizzes.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {visibleQuizzes.map((quiz) => <ChallengeCard key={quiz.id} quiz={quiz} now={now} onOpen={() => navigate('quiz-details', quiz.id)} />)}
            </div>
          ) : (
            <div className="relative overflow-hidden rounded-[20px] border border-dashed border-[var(--quizare-brand-ink)]/20 bg-white px-5 py-12 text-center dark:border-white/15 dark:bg-[var(--quizare-surface-ink)] sm:py-16">
              <div className="absolute -right-12 -top-16 h-48 w-48 rounded-full border border-[var(--quizare-brand-ink)]/[0.05] dark:border-white/[0.04]" />
              <div className="relative mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[var(--quizare-accent-ink)]/20 text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]"><Trophy className="h-7 w-7" strokeWidth={1.5} /></div>
              <h3 className="relative mt-4 font-display text-base font-semibold text-[var(--quizare-brand-ink)] dark:text-white">{hasActiveFilters ? 'No challenges match those filters' : featured ? 'You’ve found the featured challenge' : 'No knowledge challenges just yet'}</h3>
              <p className="relative mx-auto mt-1.5 max-w-sm text-xs leading-5 text-neutral-500">{hasActiveFilters ? 'Try another discipline or adjust your search to find a suitable challenge.' : featured ? 'That’s the current featured challenge. More opportunities will appear here as they open.' : 'New knowledge challenges will appear here as they open for participation.'}</p>
              {hasActiveFilters && <button type="button" onClick={resetFilters} className="relative mt-5 inline-flex items-center gap-2 rounded-lg bg-[var(--quizare-brand-ink)] px-4 py-2.5 text-[11px] font-bold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Clear filters <ArrowRight className="h-3.5 w-3.5" /></button>}
            </div>
          )}
        </section>

        {quizDiscoveryHasMore && quizDiscoveryStatus === 'ready' && (
          <div className="flex flex-col items-center gap-2">
            {loadMoreError && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{loadMoreError}</p>}
            <button
              type="button"
              disabled={loadingMore}
              onClick={async () => {
                setLoadingMore(true);
                setLoadMoreError('');
                try { await loadMorePublicQuizzes({ categoryId: category, difficulty, status, search }); }
                catch (error) { setLoadMoreError(error instanceof Error ? error.message : 'More challenges could not be loaded. Please try again.'); }
                finally { setLoadingMore(false); }
              }}
              className="inline-flex min-h-10 items-center justify-center rounded-xl border border-[var(--quizare-brand-ink)]/15 bg-white px-5 py-2.5 text-xs font-bold text-[var(--quizare-brand-ink)] transition hover:border-[var(--quizare-accent-strong)]/60 disabled:cursor-wait disabled:opacity-60 dark:border-white/15 dark:bg-[var(--quizare-surface-ink)] dark:text-white"
            >
              {loadingMore ? 'Loading challenges…' : 'Load more challenges'}
            </button>
          </div>
        )}

        {currentUser && privateQuizzes.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3"><div><h2 className="font-display text-lg font-bold">Private knowledge challenges</h2><p className="mt-0.5 text-[11px] text-neutral-500">Challenges you've been invited to or joined</p></div><span className="rounded-full bg-[var(--quizare-brand-soft)] px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--quizare-brand-ink)] dark:bg-white/10 dark:text-white">Invite only</span></div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{privateQuizzes.map((quiz) => <button key={quiz.id} type="button" onClick={() => navigate('quiz-details', quiz.id)} className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white p-4 text-left transition hover:border-[var(--quizare-accent-strong)]/50 hover:shadow-md dark:border-white/10 dark:bg-[var(--quizare-surface-ink)]"><span className="min-w-0"><span className="block truncate text-xs font-bold">{quiz.title}</span><span className="mt-1 block text-[11px] text-neutral-500">{quiz.categoryName} · {quiz.questionCount} questions</span></span><span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-bold text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">Open <ArrowRight className="h-3 w-3" /></span></button>)}</div>
          </section>
        )}
      </div>
    </main>
  );
};
