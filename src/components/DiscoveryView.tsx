import React, { useMemo, useState } from 'react';
import { ArrowRight, Filter, LockKeyhole, Search, ShieldCheck, Sparkles, Timer, Trophy } from 'lucide-react';
import { formatMinorCurrency } from '../config/brand';
import { calculateFeeBreakdown } from '../domain/payments';
import { useQuizare } from '../services/QuizareContext';
import type { DifficultyLevel, Quiz } from '../types/domain';

type StatusFilter = 'ALL' | 'REGISTRATION_OPEN' | 'CLOSING_SOON' | 'RESULTS_FINALIZED';

const formatDate = (value: number) =>
  new Intl.DateTimeFormat('en-NG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(value));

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

const statusLabel = (quiz: Quiz, now: number) => {
  if (quiz.status === 'REGISTRATION_OPEN') return formatRemaining(quiz.registrationDeadlineMs, now);
  if (quiz.status === 'RESULTS_FINALIZED') return 'Results published';
  if (quiz.status === 'LIVE') return 'Live now';
  if (quiz.status === 'COMPLETED') return 'Competition completed';
  return quiz.status.replace(/_/g, ' ').toLowerCase();
};

const QuizArtwork: React.FC<{ quiz: Quiz; compact?: boolean }> = ({ quiz, compact }) => {
  const [failed, setFailed] = useState(false);
  const fallback = (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#172D29]">
      <div className="absolute -right-8 -top-12 h-44 w-44 rounded-full border border-white/10" />
      <div className="absolute -right-2 -top-6 h-32 w-32 rounded-full border border-white/10" />
      <div className="absolute -bottom-16 -left-8 h-44 w-44 rounded-full bg-[#F3B76B]/10 blur-2xl" />
      <Trophy className={compact ? 'relative h-8 w-8 text-[#F3B76B]' : 'relative h-10 w-10 text-[#F3B76B]'} strokeWidth={1.3} />
    </div>
  );
  if (!quiz.coverImage || failed) return fallback;
  return <img src={quiz.coverImage} alt="" onError={() => setFailed(true)} referrerPolicy="no-referrer" className="h-full w-full object-cover" />;
};

const QuizCard: React.FC<{ quiz: Quiz; now: number; onOpen: () => void }> = ({ quiz, now, onOpen }) => {
  const isOpen = quiz.status === 'REGISTRATION_OPEN';
  const approved = quiz.reviewerApproved && quiz.moderatorApproved;
  const pool = getPrizePool(quiz);
  return (
    <article className="group overflow-hidden rounded-2xl border border-neutral-200 bg-white transition hover:-translate-y-0.5 hover:border-[#B7834B]/50 hover:shadow-lg dark:border-white/[0.08] dark:bg-[#111713]">
      <button type="button" onClick={onOpen} className="flex w-full items-stretch gap-4 p-3 text-left sm:gap-5 sm:p-4" aria-label={'Open ' + quiz.title}>
        <div className="h-28 w-24 shrink-0 overflow-hidden rounded-xl sm:h-32 sm:w-28"><QuizArtwork quiz={quiz} compact /></div>
        <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-[9px] font-bold uppercase tracking-wider text-[#9A672F] dark:text-[#F3B76B]">
              <span>{quiz.categoryName}</span><span className="text-neutral-300">·</span><span>{quiz.difficulty.toLowerCase()}</span>
              {quiz.visibility === 'PRIVATE' && <LockKeyhole className="h-3 w-3" />}
            </div>
            <h3 className="mt-2 line-clamp-2 font-display text-base font-semibold leading-tight text-[#172D29] group-hover:text-[#8A592A] dark:text-white dark:group-hover:text-[#F3B76B] sm:text-lg">{quiz.title}</h3>
            <p className="mt-1.5 line-clamp-1 text-[11px] text-neutral-500 dark:text-neutral-400">{quiz.questionCount} questions · {quiz.questionTimerSeconds}s each · {quiz.registeredCount.toLocaleString()} joined</p>
          </div>
          <div className="mt-3 flex items-end justify-between gap-2">
            <div><p className="text-[9px] uppercase tracking-wider text-neutral-400">{pool > 0 ? 'Prize pool' : 'Entry'}</p><p className="mt-0.5 text-sm font-bold text-[#172D29] dark:text-white">{pool > 0 ? formatMinorCurrency(pool, quiz.currency) : quiz.entryFeeMinor === 0 ? 'Free' : formatMinorCurrency(quiz.entryFeeMinor, quiz.currency)}</p></div>
            <span className={'inline-flex items-center gap-1 text-[10px] font-bold ' + (isOpen ? 'text-emerald-700 dark:text-emerald-400' : quiz.status === 'LIVE' ? 'text-red-600 dark:text-red-400' : 'text-neutral-500')}>{quiz.status === 'LIVE' ? 'LIVE NOW' : statusLabel(quiz, now)} <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-1" /></span>
          </div>
          {approved && <span className="sr-only">Reviewed and moderated</span>}
        </div>
      </button>
    </article>
  );
};

export const DiscoveryView: React.FC = () => {
  const { quizzes, categories, discussions, registrations, currentUser, navigate } = useQuizare();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const [difficulty, setDifficulty] = useState<'ALL' | DifficultyLevel>('ALL');
  const [fee, setFee] = useState<'ALL' | 'FREE' | 'PAID'>('ALL');
  const [status, setStatus] = useState<StatusFilter>('ALL');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const now = Date.now();

  const publicQuizzes = useMemo(() => quizzes.filter((quiz) => {
    if (quiz.visibility !== 'PUBLIC' || ['DRAFT', 'SUSPENDED'].includes(quiz.status)) return false;
    if (category !== 'ALL' && quiz.categoryId !== category) return false;
    if (difficulty !== 'ALL' && quiz.difficulty !== difficulty) return false;
    if (fee === 'FREE' && quiz.entryFeeMinor > 0) return false;
    if (fee === 'PAID' && quiz.entryFeeMinor === 0) return false;
    if (status === 'REGISTRATION_OPEN' && quiz.status !== 'REGISTRATION_OPEN') return false;
    if (status === 'RESULTS_FINALIZED' && quiz.status !== 'RESULTS_FINALIZED') return false;
    if (status === 'CLOSING_SOON') {
      const remaining = quiz.registrationDeadlineMs - now;
      if (quiz.status !== 'REGISTRATION_OPEN' || remaining <= 0 || remaining > 86_400_000) return false;
    }
    const needle = search.trim().toLowerCase();
    return !needle || `${quiz.title} ${quiz.description} ${quiz.categoryName} ${quiz.creatorName} ${quiz.tags.join(' ')}`.toLowerCase().includes(needle);
  }), [quizzes, category, difficulty, fee, status, search, now]);

  const privateQuizzes = useMemo(() => quizzes.filter((quiz) => {
    if (quiz.visibility !== 'PRIVATE' || ['DRAFT', 'SUSPENDED'].includes(quiz.status)) return false;
    const isHost = quiz.creatorId === currentUser?.uid;
    const isParticipant = registrations.some((registration) => registration.quizId === quiz.id && registration.userId === currentUser?.uid);
    if (!currentUser || (!isHost && !isParticipant)) return false;
    const needle = search.trim().toLowerCase();
    return !needle || `${quiz.title} ${quiz.description} ${quiz.categoryName}`.toLowerCase().includes(needle);
  }), [quizzes, currentUser, registrations, search]);

  const featured = publicQuizzes.find((quiz) => quiz.status === 'LIVE') ?? publicQuizzes.find((quiz) => quiz.status === 'REGISTRATION_OPEN' && quiz.reviewerApproved && quiz.moderatorApproved) ?? publicQuizzes[0];
  const approvedCategories = categories.filter((item) => item.moderationStatus === 'APPROVED');

  const resetFilters = () => { setSearch(''); setCategory('ALL'); setDifficulty('ALL'); setFee('ALL'); setStatus('ALL'); };

  return (
    <main className="min-h-screen bg-[#F7F7F3] px-4 pb-12 pt-5 text-[#172D29] dark:bg-[#0B100E] dark:text-[#F4F1E9] sm:px-6 sm:pt-7">
      <div className="mx-auto max-w-[1180px] space-y-7">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div><p className="text-[9px] font-bold uppercase tracking-[0.2em] text-[#9A672F] dark:text-[#F3B76B]">QUIZARE</p><h1 className="mt-1 font-display text-3xl font-bold tracking-tight sm:text-4xl">Pick your challenge.</h1></div>
          <button type="button" onClick={() => navigate('create')} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#172D29] px-4 text-xs font-bold text-white transition hover:bg-[#294A41] dark:bg-[#F3B76B] dark:text-[#172D29]"><Sparkles className="h-4 w-4" />Create quiz</button>
        </header>

        {featured && (
          <button type="button" onClick={() => navigate('quiz-details', featured.id)} className="group relative flex min-h-[190px] w-full overflow-hidden rounded-[26px] bg-[#172D29] text-left text-white shadow-lg shadow-[#172D29]/10 dark:bg-[#17342B] sm:min-h-[230px]">
            <div className="absolute inset-0 opacity-25"><QuizArtwork quiz={featured} /></div>
            <div className="absolute inset-0 bg-gradient-to-r from-[#10211C] via-[#10211C]/90 to-[#10211C]/25" />
            <div className="relative z-10 flex w-full flex-col justify-between gap-6 p-5 sm:p-8">
              <div className="flex items-center gap-2"><span className="rounded-full bg-[#F3B76B] px-3 py-1 text-[9px] font-black tracking-[0.14em] text-[#172D29]">{featured.status === 'LIVE' ? 'PLAYING NOW' : 'FEATURED CHALLENGE'}</span>{featured.reviewerApproved && featured.moderatorApproved && <span className="text-[10px] font-semibold text-white/65">Verified</span>}</div>
              <div className="max-w-2xl">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#F3B76B]">{featured.categoryName} · {featured.difficulty.toLowerCase()}</p>
                <h2 className="mt-2 font-display text-2xl font-bold leading-tight tracking-tight sm:text-4xl">{featured.title}</h2>
                <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] font-medium text-white/75"><span>{featured.questionCount} questions</span><span>{featured.questionTimerSeconds}s per question</span><span>{featured.entryFeeMinor > 0 ? formatMinorCurrency(getPrizePool(featured), featured.currency) + ' prize pool' : 'Free entry'}</span></div>
              </div>
              <span className="inline-flex w-fit items-center gap-2 rounded-xl bg-[#F3B76B] px-4 py-2.5 text-xs font-extrabold text-[#172D29] transition group-hover:gap-3">{featured.status === 'LIVE' ? 'Enter challenge' : 'View challenge'} <ArrowRight className="h-4 w-4" /></span>
            </div>
          </button>
        )}

        <section id="public-tournaments" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="font-display text-xl font-bold tracking-tight sm:text-2xl">Explore challenges <span className="ml-1 align-middle text-xs font-medium text-neutral-400">{publicQuizzes.length}</span></h2>
            <div className="flex w-full gap-2 sm:max-w-[390px]">
              <label className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search challenges" aria-label="Search challenges" className="h-10 w-full rounded-xl border border-neutral-200 bg-white pl-9 pr-3 text-xs outline-none focus:border-[#B7834B] dark:border-white/10 dark:bg-[#111713]" /></label>
              <button type="button" onClick={() => setFiltersOpen((open) => !open)} aria-expanded={filtersOpen} aria-label="Toggle filters" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-[#111713]"><Filter className="h-4 w-4" /></button>
            </div>
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1">
            {[{ value: 'ALL', label: 'All' }, { value: 'REGISTRATION_OPEN', label: 'Open' }, { value: 'CLOSING_SOON', label: 'Closing soon' }, { value: 'RESULTS_FINALIZED', label: 'Completed' }].map((tab) => (
              <button key={tab.value} type="button" onClick={() => setStatus(tab.value as StatusFilter)} className={'shrink-0 rounded-full px-4 py-2 text-[10px] font-bold transition ' + (status === tab.value ? 'bg-[#172D29] text-white dark:bg-[#F3B76B] dark:text-[#172D29]' : 'border border-neutral-200 bg-white text-neutral-500 dark:border-white/10 dark:bg-[#111713]')}>{tab.label}</button>
            ))}
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button type="button" onClick={() => setCategory('ALL')} className={'shrink-0 rounded-full px-3 py-1.5 text-[10px] font-semibold ' + (category === 'ALL' ? 'bg-[#E6EDE7] text-[#172D29] dark:bg-[#F3B76B]/15 dark:text-[#F3B76B]' : 'text-neutral-500')}>All disciplines</button>
            {approvedCategories.map((item) => <button key={item.id} type="button" onClick={() => setCategory(item.id)} className={'shrink-0 rounded-full px-3 py-1.5 text-[10px] font-semibold ' + (category === item.id ? 'bg-[#E6EDE7] text-[#172D29] dark:bg-[#F3B76B]/15 dark:text-[#F3B76B]' : 'text-neutral-500')}>{item.name}</button>)}
          </div>
          {filtersOpen && <div className="grid gap-3 rounded-xl border border-neutral-200 bg-white p-3 sm:grid-cols-2 dark:border-white/10 dark:bg-[#111713]">
            <label className="text-[10px] font-semibold text-neutral-500">Difficulty<select value={difficulty} onChange={(event) => setDifficulty(event.target.value as typeof difficulty)} className="mt-1.5 h-9 w-full rounded-lg border border-neutral-200 bg-transparent px-2 text-xs dark:border-white/10"><option value="ALL">All levels</option><option value="FOUNDATIONAL">Foundational</option><option value="INTERMEDIATE">Intermediate</option><option value="ADVANCED">Advanced</option><option value="EXPERT">Expert</option></select></label>
            <label className="text-[10px] font-semibold text-neutral-500">Entry<select value={fee} onChange={(event) => setFee(event.target.value as typeof fee)} className="mt-1.5 h-9 w-full rounded-lg border border-neutral-200 bg-transparent px-2 text-xs dark:border-white/10"><option value="ALL">Free and paid</option><option value="FREE">Free only</option><option value="PAID">Paid only</option></select></label>
          </div>}

          {publicQuizzes.length ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{publicQuizzes.filter((quiz) => quiz.id !== featured?.id).map((quiz) => <QuizCard key={quiz.id} quiz={quiz} now={now} onOpen={() => navigate('quiz-details', quiz.id)} />)}</div> : <div className="rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-10 text-center dark:border-white/10 dark:bg-[#111713]"><Trophy className="mx-auto h-7 w-7 text-[#B7834B]" /><h3 className="mt-3 font-display text-lg font-bold">No challenges found</h3><p className="mt-1 text-xs text-neutral-500">Try another filter.</p><button type="button" onClick={resetFilters} className="mt-4 text-xs font-bold text-[#8A592A] dark:text-[#F3B76B]">Clear filters</button></div>}
        </section>

        {currentUser && (privateQuizzes.length > 0) && <section className="space-y-3"><div className="flex items-center justify-between"><h2 className="font-display text-lg font-bold">Private challenges</h2><span className="text-[10px] text-neutral-400">Invite only</span></div><div className="grid gap-2 sm:grid-cols-2">{privateQuizzes.map((quiz) => <button key={quiz.id} type="button" onClick={() => navigate('quiz-details', quiz.id)} className="flex items-center justify-between rounded-xl border border-neutral-200 bg-white px-4 py-3 text-left text-xs font-semibold dark:border-white/10 dark:bg-[#111713]"><span className="truncate">{quiz.title}</span><ArrowRight className="ml-3 h-4 w-4 shrink-0 text-[#A66D31]" /></button>)}</div></section>}
      </div>
    </main>
  );
};

};
