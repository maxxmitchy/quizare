import React, { useMemo, useState } from 'react';
import {
  ArrowRight, ArrowUpRight, Clock3, Filter, LockKeyhole, Search, Sparkles, Trophy, Users, X,
} from 'lucide-react';
import { formatMinorCurrency } from '../config/brand';
import { calculateFeeBreakdown } from '../domain/payments';
import { useQuizare } from '../services/QuizareContext';
import type { DifficultyLevel, Quiz } from '../types/domain';

type StatusFilter = 'ALL' | 'REGISTRATION_OPEN' | 'CLOSING_SOON' | 'LIVE' | 'RESULTS_FINALIZED';

const formatRemaining = (target: number, now: number) => {
  const remaining = target - now;
  if (remaining <= 0) return 'Registration closed';
  const hours = Math.floor(remaining / 3_600_000);
  const days = Math.floor(hours / 24);
  if (days > 0) return `${days}d ${hours % 24}h left`;
  const minutes = Math.floor((remaining % 3_600_000) / 60_000);
  return `${hours}h ${minutes}m left`;
};

const getPrizePool = (quiz: Quiz) => {
  if (quiz.entryFeeMinor <= 0 || quiz.registeredCount <= 0) return 0;
  return calculateFeeBreakdown(quiz.entryFeeMinor, quiz.currency).netPrizeContributionMinor * quiz.registeredCount;
};

const getStatusLabel = (quiz: Quiz, now: number) => {
  if (quiz.status === 'REGISTRATION_OPEN') return formatRemaining(quiz.registrationDeadlineMs, now);
  if (quiz.status === 'RESULTS_FINALIZED') return 'Results published';
  if (quiz.status === 'COMPLETED') return 'Competition completed';
  if (quiz.status === 'LIVE') return 'Live now';
  return quiz.status.replace(/_/g, ' ').toLowerCase();
};

const QuizArtwork: React.FC<{ quiz: Quiz; compact?: boolean }> = ({ quiz, compact = false }) => {
  const [failed, setFailed] = useState(false);
  if (quiz.coverImage && !failed) {
    return <img src={quiz.coverImage} alt="" onError={() => setFailed(true)} referrerPolicy="no-referrer" className="h-full w-full object-cover" />;
  }
  return (
    <div aria-hidden="true" className="relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-br from-[#29483F] via-[#172D29] to-[#101D19]">
      <div className="absolute -right-12 -top-20 h-52 w-52 rounded-full border border-white/10" />
      <div className="absolute -right-5 -top-12 h-40 w-40 rounded-full border border-[#F3B76B]/20" />
      <div className="absolute -bottom-20 -left-8 h-48 w-48 rounded-full bg-[#F3B76B]/15 blur-2xl" />
      <span className="absolute right-4 top-1 rotate-12 font-display text-8xl font-black text-white/[0.045]">Q</span>
      <Trophy className={compact ? 'relative h-8 w-8 text-[#F3B76B]' : 'relative h-11 w-11 text-[#F3B76B]'} strokeWidth={1.25} />
    </div>
  );
};

const ChallengeCard: React.FC<{ quiz: Quiz; now: number; onOpen: () => void }> = ({ quiz, now, onOpen }) => {
  const live = quiz.status === 'LIVE';
  const open = quiz.status === 'REGISTRATION_OPEN';
  const pool = getPrizePool(quiz);
  const feeLabel = pool > 0
    ? formatMinorCurrency(pool, quiz.currency) + ' prize pool'
    : quiz.entryFeeMinor > 0 ? formatMinorCurrency(quiz.entryFeeMinor, quiz.currency) + ' entry' : 'Free entry';
  return (
    <article className="group overflow-hidden rounded-[18px] border border-[#172D29]/10 bg-white transition duration-200 hover:-translate-y-1 hover:border-[#B7834B]/45 hover:shadow-xl hover:shadow-[#172D29]/[0.07] dark:border-white/10 dark:bg-[#111713]">
      <button type="button" onClick={onOpen} className="block w-full text-left" aria-label={'Open ' + quiz.title}>
        <div className="relative h-32 overflow-hidden sm:h-36">
          <QuizArtwork quiz={quiz} />
          <div className="absolute inset-0 bg-gradient-to-t from-[#101D19]/65 via-transparent to-transparent" />
          <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
            <span className={'rounded-full px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.09em] ' + (live ? 'bg-[#FCE5E2] text-[#A9433B]' : open ? 'bg-[#F3B76B] text-[#172D29]' : 'bg-white/90 text-[#172D29]')}>{live ? 'Live now' : open ? 'Registration open' : 'Results published'}</span>
            {quiz.visibility === 'PRIVATE' && <span className="inline-flex items-center gap-1 rounded-full bg-black/40 px-2 py-1 text-[9px] font-bold text-white"><LockKeyhole className="h-3 w-3" />Invite only</span>}
          </div>
          <span className="absolute bottom-3 left-3 text-[9px] font-extrabold uppercase tracking-[0.15em] text-white/85">{quiz.categoryName}</span>
          {quiz.reviewerApproved && quiz.moderatorApproved && <span className="absolute bottom-3 right-3 rounded-full border border-white/25 bg-black/25 px-2 py-1 text-[8px] font-bold uppercase tracking-wider text-white">Reviewed</span>}
        </div>
        <div className="p-4">
          <div className="flex items-center justify-between gap-2 text-[9px] font-bold uppercase tracking-wider text-[#9A672F] dark:text-[#F3B76B]">
            <span>{quiz.difficulty.toLowerCase()}</span>
            <span className="inline-flex items-center gap-1 text-neutral-400"><Clock3 className="h-3 w-3" />{quiz.questionTimerSeconds}s per question</span>
          </div>
          <h3 className="mt-2 line-clamp-2 min-h-[42px] font-display text-[16px] font-bold leading-[1.3] tracking-tight text-[#172D29] group-hover:text-[#8A592A] dark:text-white dark:group-hover:text-[#F3B76B]">{quiz.title}</h3>
          <p className="mt-1.5 line-clamp-2 min-h-[32px] text-[10px] leading-4 text-neutral-500 dark:text-neutral-400">{quiz.description || 'A QUIZARE competition. Open the challenge to review its details and participation requirements.'}</p>
          <div className="mt-4 grid grid-cols-2 gap-3 border-y border-neutral-100 py-3 dark:border-white/[0.08]">
            <div><p className="text-[9px] uppercase tracking-wider text-neutral-400">Questions</p><p className="mt-0.5 text-sm font-extrabold tabular-nums text-[#172D29] dark:text-white">{quiz.questionCount}</p></div>
            <div><p className="text-[9px] uppercase tracking-wider text-neutral-400">Participants</p><p className="mt-0.5 inline-flex items-center gap-1 text-sm font-extrabold tabular-nums text-[#172D29] dark:text-white"><Users className="h-3 w-3 text-neutral-400" />{quiz.registeredCount.toLocaleString()}</p></div>
          </div>
          <div className="flex items-center justify-between gap-2 pt-3">
            <div className="min-w-0"><p className="text-[9px] uppercase tracking-wider text-neutral-400">{pool > 0 ? 'Prize pool' : 'Entry'}</p><p className="mt-0.5 truncate text-xs font-extrabold text-[#172D29] dark:text-white">{feeLabel}</p></div>
            <span className={'inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-2 text-[10px] font-extrabold transition ' + (live ? 'bg-[#FCE5E2] text-[#A9433B]' : 'bg-[#172D29] text-white group-hover:bg-[#29483F] dark:bg-[#F3B76B] dark:text-[#172D29]')}>{quiz.status === 'RESULTS_FINALIZED' || quiz.status === 'COMPLETED' ? 'View results' : live ? 'Enter challenge' : 'View challenge'}<ArrowUpRight className="h-3 w-3" /></span>
          </div>
          <p className="mt-2 text-[9px] font-semibold text-neutral-400">{getStatusLabel(quiz, now)}</p>
        </div>
      </button>
    </article>
  );
};

const FilterChip: React.FC<{ active: boolean; children: React.ReactNode; onClick: () => void }> = ({ active, children, onClick }) => (
  <button type="button" onClick={onClick} aria-pressed={active} className={'shrink-0 rounded-full px-4 py-2 text-[10px] font-bold transition ' + (active ? 'bg-[#172D29] text-white shadow-sm dark:bg-[#F3B76B] dark:text-[#172D29]' : 'border border-[#172D29]/10 bg-white text-neutral-600 hover:border-[#B7834B]/50 hover:text-[#172D29] dark:border-white/10 dark:bg-[#111713] dark:text-neutral-300')}>
    {children}
  </button>
);

export const DiscoveryView: React.FC = () => {
  const { quizzes, categories, registrations, currentUser, navigate } = useQuizare();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(() => new URLSearchParams(window.location.search).get('category') || 'ALL');
  const [difficulty, setDifficulty] = useState<'ALL' | DifficultyLevel>('ALL');
  const [fee, setFee] = useState<'ALL' | 'FREE' | 'PAID'>('ALL');
  const [status, setStatus] = useState<StatusFilter>('ALL');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const now = Date.now();

  const allPublicQuizzes = useMemo(() => quizzes.filter((quiz) =>
    quiz.visibility === 'PUBLIC' && !['DRAFT', 'SUSPENDED'].includes(quiz.status)
  ), [quizzes]);

  const featured = allPublicQuizzes.find((quiz) => quiz.status === 'LIVE')
    ?? allPublicQuizzes.find((quiz) => quiz.status === 'REGISTRATION_OPEN' && quiz.reviewerApproved && quiz.moderatorApproved)
    ?? null;

  const filteredQuizzes = useMemo(() => allPublicQuizzes.filter((quiz) => {
    if (category !== 'ALL' && quiz.categoryId !== category) return false;
    if (difficulty !== 'ALL' && quiz.difficulty !== difficulty) return false;
    if (fee === 'FREE' && quiz.entryFeeMinor > 0) return false;
    if (fee === 'PAID' && quiz.entryFeeMinor === 0) return false;
    if (status === 'REGISTRATION_OPEN' && quiz.status !== 'REGISTRATION_OPEN') return false;
    if (status === 'LIVE' && quiz.status !== 'LIVE') return false;
    if (status === 'RESULTS_FINALIZED' && !['COMPLETED', 'RESULTS_FINALIZED'].includes(quiz.status)) return false;
    if (status === 'CLOSING_SOON') {
      const remaining = quiz.registrationDeadlineMs - now;
      if (quiz.status !== 'REGISTRATION_OPEN' || remaining <= 0 || remaining > 86_400_000) return false;
    }
    const needle = search.trim().toLowerCase();
    return !needle || `${quiz.title} ${quiz.description} ${quiz.categoryName} ${quiz.creatorName} ${quiz.tags.join(' ')}`.toLowerCase().includes(needle);
  }), [allPublicQuizzes, category, difficulty, fee, status, search, now]);

  const hasActiveFilters = Boolean(search.trim()) || category !== 'ALL' || difficulty !== 'ALL' || fee !== 'ALL' || status !== 'ALL';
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
    setFee('ALL');
    setStatus('ALL');
    setFiltersOpen(false);
  };

  const statusTabs: { value: StatusFilter; label: string }[] = [
    { value: 'ALL', label: 'All challenges' },
    { value: 'REGISTRATION_OPEN', label: 'Open' },
    { value: 'CLOSING_SOON', label: 'Closing soon' },
    { value: 'LIVE', label: 'Live now' },
    { value: 'RESULTS_FINALIZED', label: 'Completed' },
  ];

  return (
    <main className="min-h-screen bg-[#F6F6F1] px-4 pb-14 pt-6 text-[#172D29] dark:bg-[#0B100E] dark:text-[#F4F1E9] sm:px-6 sm:pt-8">
      <div className="mx-auto max-w-[1240px] space-y-7">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-[9px] font-black uppercase tracking-[0.22em] text-[#A66C2D] dark:text-[#F3B76B]"><span className="h-px w-5 bg-[#D99B4D]" />THE CHALLENGE LOBBY</p>
            <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-[42px] sm:leading-[1.08]">Find your next challenge.</h1>
            <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400 sm:text-sm">Choose a competition. Put your knowledge to the test.</p>
          </div>
          <button type="button" onClick={() => navigate('create')} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#172D29] px-4 text-xs font-extrabold text-white shadow-lg shadow-[#172D29]/10 transition hover:bg-[#29483F] dark:bg-[#F3B76B] dark:text-[#172D29]"><Sparkles className="h-4 w-4" />Create quiz</button>
        </header>

        {featured ? (
          <section className="relative isolate overflow-hidden rounded-[23px] bg-[#172D29] p-5 text-white shadow-xl shadow-[#172D29]/10 dark:bg-[#17342B] sm:p-7 lg:p-8">
            <div className="absolute inset-0 -z-20 opacity-35"><QuizArtwork quiz={featured} /></div>
            <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#10211C] via-[#10211C]/95 to-[#10211C]/45" />
            <div className="absolute -right-20 -top-36 -z-10 h-[390px] w-[390px] rounded-full border border-white/10 shadow-[0_0_0_35px_rgba(255,255,255,0.025),0_0_0_70px_rgba(255,255,255,0.02)]" />
            <div className="grid items-center gap-6 lg:grid-cols-[1fr_230px]">
              <div className="max-w-3xl">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={'rounded-full px-3 py-1.5 text-[9px] font-black uppercase tracking-[0.12em] ' + (featured.status === 'LIVE' ? 'bg-[#FCE5E2] text-[#A9433B]' : 'bg-[#F3B76B] text-[#172D29]')}>{featured.status === 'LIVE' ? '● Live now' : 'Registration open'}</span>
                  {featured.reviewerApproved && featured.moderatorApproved && <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[9px] font-bold uppercase tracking-wider text-white/85">Reviewed challenge</span>}
                  <span className="text-[10px] font-semibold text-white/55">Featured competition</span>
                </div>
                <p className="mt-5 text-[9px] font-black uppercase tracking-[0.18em] text-[#F3B76B]">{featured.categoryName} · {featured.difficulty.toLowerCase()}</p>
                <h2 className="mt-2 max-w-2xl font-display text-2xl font-extrabold leading-[1.12] tracking-tight sm:text-3xl lg:text-[38px]">{featured.title}</h2>
                {featured.description && <p className="mt-3 line-clamp-2 max-w-2xl text-xs leading-5 text-white/70 sm:text-sm">{featured.description}</p>}
                <div className="mt-5 flex flex-wrap gap-x-6 gap-y-3">
                  <div><p className="text-[9px] uppercase tracking-wider text-white/50">Questions</p><p className="mt-0.5 text-sm font-extrabold">{featured.questionCount}</p></div>
                  <div><p className="text-[9px] uppercase tracking-wider text-white/50">Question timer</p><p className="mt-0.5 text-sm font-extrabold">{featured.questionTimerSeconds}s</p></div>
                  <div><p className="text-[9px] uppercase tracking-wider text-white/50">Participants</p><p className="mt-0.5 text-sm font-extrabold">{featured.registeredCount.toLocaleString()}</p></div>
                  <div><p className="text-[9px] uppercase tracking-wider text-white/50">{getPrizePool(featured) > 0 ? 'Prize pool' : 'Entry'}</p><p className="mt-0.5 text-sm font-extrabold">{getPrizePool(featured) > 0 ? formatMinorCurrency(getPrizePool(featured), featured.currency) : featured.entryFeeMinor > 0 ? formatMinorCurrency(featured.entryFeeMinor, featured.currency) : 'Free'}</p></div>
                </div>
                <button type="button" onClick={() => navigate('quiz-details', featured.id)} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#F3B76B] px-4 py-3 text-xs font-black text-[#172D29] transition hover:bg-[#F7C987]">View challenge <ArrowRight className="h-4 w-4" /></button>
              </div>
              <div className="relative hidden h-[190px] items-center justify-center overflow-hidden rounded-2xl border border-white/15 bg-white/[0.045] lg:flex">
                <div className="absolute h-40 w-40 rounded-full border border-[#F3B76B]/35" />
                <div className="absolute h-28 w-28 rounded-full border border-white/20" />
                <Trophy className="relative h-16 w-16 text-[#F3B76B]" strokeWidth={1.1} />
                <span className="absolute bottom-4 text-[8px] font-black tracking-[0.22em] text-white/55">KNOWLEDGE IN PLAY</span>
              </div>
            </div>
          </section>
        ) : (
          <section className="relative overflow-hidden rounded-[22px] bg-[#172D29] px-5 py-6 text-white sm:px-7 sm:py-7">
            <div className="absolute -right-12 -top-24 h-64 w-64 rounded-full border border-white/10" />
            <div className="relative max-w-xl">
              <p className="text-[9px] font-black uppercase tracking-[0.2em] text-[#F3B76B]">Your next challenge starts here</p>
              <h2 className="mt-2 font-display text-xl font-extrabold sm:text-2xl">The lobby is ready when you are.</h2>
              <p className="mt-2 text-xs leading-5 text-white/65">Explore available competitions below, or check back when a new challenge opens.</p>
            </div>
          </section>
        )}

        <section className="space-y-5" aria-label="Discover competitions">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div><h2 className="font-display text-xl font-extrabold tracking-tight sm:text-2xl">Explore challenges <span className="ml-1 align-middle text-xs font-semibold text-neutral-400">{visibleQuizzes.length.toLocaleString()}</span></h2><p className="mt-1 text-[10px] text-neutral-500 dark:text-neutral-400">Find a subject. Choose your competition. Make your mark.</p></div>
            <div className="flex w-full gap-2 sm:max-w-[470px]">
              <label className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search competitions, subjects or topics" aria-label="Search challenges" className="h-11 w-full rounded-xl border border-neutral-200 bg-white pl-9 pr-3 text-[10px] placeholder:text-[10px] outline-none transition focus:border-[#B7834B] focus:ring-2 focus:ring-[#F3B76B]/20 dark:border-white/10 dark:bg-[#111713]" /></label>
              <button type="button" onClick={() => setFiltersOpen((open) => !open)} aria-expanded={filtersOpen} aria-label="Toggle advanced filters" className={'grid h-11 w-11 shrink-0 place-items-center rounded-xl border transition ' + (filtersOpen ? 'border-[#172D29] bg-[#172D29] text-white dark:border-[#F3B76B] dark:bg-[#F3B76B] dark:text-[#172D29]' : 'border-neutral-200 bg-white text-[#172D29] dark:border-white/10 dark:bg-[#111713] dark:text-white')}><Filter className="h-4 w-4" /></button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {statusTabs.map((tab) => <FilterChip key={tab.value} active={status === tab.value} onClick={() => setStatus(tab.value)}>{tab.label}</FilterChip>)}
          </div>

          <div className="flex flex-wrap gap-1.5 border-b border-[#172D29]/10 pb-4 dark:border-white/10">
            <button type="button" onClick={() => selectCategory('ALL')} aria-pressed={category === 'ALL'} className={'rounded-lg px-3 py-2 text-[10px] font-bold transition ' + (category === 'ALL' ? 'bg-[#E5EDE8] text-[#172D29] dark:bg-[#F3B76B]/15 dark:text-[#F3B76B]' : 'text-neutral-500 hover:bg-white dark:hover:bg-white/5')}>All disciplines</button>
            {approvedCategories.map((item) => <button key={item.id} type="button" onClick={() => selectCategory(item.id)} aria-pressed={category === item.id} className={'rounded-lg px-3 py-2 text-[10px] font-bold transition ' + (category === item.id ? 'bg-[#E5EDE8] text-[#172D29] dark:bg-[#F3B76B]/15 dark:text-[#F3B76B]' : 'text-neutral-500 hover:bg-white dark:hover:bg-white/5')}>{item.name}</button>)}
          </div>

          {filtersOpen && <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713]">
            <label className="min-w-[180px] flex-1 text-[10px] font-bold text-neutral-500">Difficulty<select value={difficulty} onChange={(event) => setDifficulty(event.target.value as typeof difficulty)} className="mt-1.5 h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-xs text-[#172D29] outline-none dark:border-white/10 dark:bg-[#0B100E] dark:text-white"><option value="ALL">All levels</option><option value="FOUNDATIONAL">Foundational</option><option value="INTERMEDIATE">Intermediate</option><option value="ADVANCED">Advanced</option><option value="EXPERT">Expert</option></select></label>
            <label className="min-w-[180px] flex-1 text-[10px] font-bold text-neutral-500">Entry fee<select value={fee} onChange={(event) => setFee(event.target.value as typeof fee)} className="mt-1.5 h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-xs text-[#172D29] outline-none dark:border-white/10 dark:bg-[#0B100E] dark:text-white"><option value="ALL">Free and paid</option><option value="FREE">Free only</option><option value="PAID">Paid only</option></select></label>
            <button type="button" onClick={resetFilters} className="inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-[10px] font-bold text-[#9A672F] hover:bg-[#F3B76B]/10 dark:text-[#F3B76B]"><X className="h-3.5 w-3.5" />Reset filters</button>
          </div>}

          <div className="flex items-center justify-between gap-3 pt-1">
            <h3 className="font-display text-sm font-extrabold">{hasActiveFilters ? 'Matching challenges' : 'In the lobby'}</h3>
            <span className="text-[9px] font-semibold uppercase tracking-wider text-neutral-400">Sorted by relevance</span>
          </div>

          {visibleQuizzes.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {visibleQuizzes.map((quiz) => <ChallengeCard key={quiz.id} quiz={quiz} now={now} onOpen={() => navigate('quiz-details', quiz.id)} />)}
            </div>
          ) : (
            <div className="relative overflow-hidden rounded-[20px] border border-dashed border-[#172D29]/20 bg-white px-5 py-12 text-center dark:border-white/15 dark:bg-[#111713] sm:py-16">
              <div className="absolute -right-12 -top-16 h-48 w-48 rounded-full border border-[#172D29]/[0.05] dark:border-white/[0.04]" />
              <div className="relative mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#F3B76B]/20 text-[#A66C2D] dark:text-[#F3B76B]"><Trophy className="h-7 w-7" strokeWidth={1.5} /></div>
              <h3 className="relative mt-4 font-display text-lg font-extrabold text-[#172D29] dark:text-white">{hasActiveFilters ? 'No challenges match those filters' : featured ? 'You’ve found the featured challenge' : 'No challenges in the lobby just yet'}</h3>
              <p className="relative mx-auto mt-1.5 max-w-sm text-xs leading-5 text-neutral-500">{hasActiveFilters ? 'Try another discipline or adjust your search to see more competitions.' : featured ? 'That’s the current featured competition. More challenges will appear here as they open.' : 'New competitions will appear here as soon as they open for participation.'}</p>
              {hasActiveFilters && <button type="button" onClick={resetFilters} className="relative mt-5 inline-flex items-center gap-2 rounded-lg bg-[#172D29] px-4 py-2.5 text-[10px] font-extrabold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Clear filters <ArrowRight className="h-3.5 w-3.5" /></button>}
            </div>
          )}
        </section>

        {currentUser && privateQuizzes.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3"><div><h2 className="font-display text-lg font-extrabold">Private challenges</h2><p className="mt-0.5 text-[10px] text-neutral-500">Competitions you've been invited to or joined</p></div><span className="rounded-full bg-[#E5EDE8] px-3 py-1.5 text-[9px] font-black uppercase tracking-wider text-[#172D29] dark:bg-white/10 dark:text-white">Invite only</span></div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{privateQuizzes.map((quiz) => <button key={quiz.id} type="button" onClick={() => navigate('quiz-details', quiz.id)} className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white p-4 text-left transition hover:border-[#B7834B]/50 hover:shadow-md dark:border-white/10 dark:bg-[#111713]"><span className="min-w-0"><span className="block truncate text-xs font-bold">{quiz.title}</span><span className="mt-1 block text-[9px] text-neutral-500">{quiz.categoryName} · {quiz.questionCount} questions</span></span><span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-extrabold text-[#9A672F] dark:text-[#F3B76B]">Open <ArrowRight className="h-3 w-3" /></span></button>)}</div>
          </section>
        )}
      </div>
    </main>
  );
};
