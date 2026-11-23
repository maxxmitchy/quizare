import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Award,
  CalendarDays,
  Check,
  ChevronDown,
  Clock3,
  Compass,
  Crown,
  Filter,
  LockKeyhole,
  MessageCircle,
  Search,
  ShieldCheck,
  Sparkles,
  Timer,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { BRAND_CONFIG, formatMinorCurrency } from '../config/brand';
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

const QuizCard: React.FC<{ quiz: Quiz; now: number; onOpen: () => void; featured?: boolean }> = ({ quiz, now, onOpen, featured }) => {
  const isOpen = quiz.status === 'REGISTRATION_OPEN';
  const approved = quiz.reviewerApproved && quiz.moderatorApproved;
  const pool = getPrizePool(quiz);
  return (
    <article className={`group overflow-hidden rounded-[22px] border bg-white transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-neutral-900/[0.05] dark:bg-[#111713] dark:hover:shadow-black/20 ${featured ? 'border-[#172D29]/25 dark:border-[#F3B76B]/20' : 'border-neutral-200/80 dark:border-white/[0.08]'}`}>
      <button type="button" onClick={onOpen} className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#B87A31]" aria-label={`Open ${quiz.title}`}>
        <div className="relative h-40 overflow-hidden sm:h-44">
          <QuizArtwork quiz={quiz} />
          <div className="absolute inset-0 bg-gradient-to-t from-[#101D1A]/85 via-transparent to-black/10" />
          <div className="absolute left-4 top-4 flex items-center gap-2">
            <span className="rounded-full bg-white/95 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#172D29]">{quiz.categoryName}</span>
            {quiz.visibility === 'PRIVATE' && <span className="rounded-full border border-white/20 bg-black/30 px-2.5 py-1 text-[10px] font-medium text-white backdrop-blur"><LockKeyhole className="mr-1 inline h-3 w-3" />Private</span>}
          </div>
          <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between gap-3 text-white">
            <div>
              <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-white/65">{featured ? 'Featured tournament' : 'Knowledge challenge'}</p>
              <p className="mt-1 text-sm font-semibold">{quiz.difficulty.charAt(0) + quiz.difficulty.slice(1).toLowerCase()} level</p>
            </div>
            <span className="rounded-full border border-white/20 bg-black/25 px-2.5 py-1 text-[10px] text-white/90 backdrop-blur">{quiz.questionCount} questions</span>
          </div>
        </div>
        <div className="space-y-4 p-5">
          <div className="min-h-[74px]">
            <h3 className="font-display text-[17px] font-semibold leading-snug tracking-[-0.025em] text-[#172D29] transition-colors group-hover:text-[#9A6228] dark:text-[#F4F1E9] dark:group-hover:text-[#F3B76B]">{quiz.title}</h3>
            <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">{quiz.description}</p>
          </div>
          <div className="flex items-center justify-between border-y border-neutral-100 py-3 text-[11px] dark:border-white/[0.07]">
            <span className="inline-flex items-center gap-1.5 text-neutral-500 dark:text-neutral-400"><Users className="h-3.5 w-3.5" />{quiz.registeredCount.toLocaleString()} joined</span>
            <span className="inline-flex items-center gap-1.5 text-neutral-500 dark:text-neutral-400"><Timer className="h-3.5 w-3.5" />{quiz.questionTimerSeconds}s per question</span>
            {approved && <span className="inline-flex items-center gap-1 text-[#39745C] dark:text-[#91C6A8]"><ShieldCheck className="h-3.5 w-3.5" />Reviewed</span>}
          </div>
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-[10px] uppercase tracking-[0.14em] text-neutral-400">{pool > 0 ? 'Current prize pool' : 'Entry'}</p>
              <p className="mt-1 font-display text-lg font-semibold tracking-tight text-[#172D29] dark:text-white">{pool > 0 ? formatMinorCurrency(pool, quiz.currency) : quiz.entryFeeMinor === 0 ? 'Free' : formatMinorCurrency(quiz.entryFeeMinor, quiz.currency)}</p>
            </div>
            <div className="text-right">
              <p className={`text-[11px] font-semibold ${isOpen ? 'text-[#39745C] dark:text-[#91C6A8]' : 'text-neutral-500 dark:text-neutral-400'}`}>{statusLabel(quiz, now)}</p>
              <p className="mt-1 text-[10px] text-neutral-400">{isOpen ? 'Closes 24h before start' : formatDate(quiz.startTimeMs)}</p>
            </div>
          </div>
        </div>
      </button>
      <div className="flex items-center justify-between border-t border-neutral-100 px-5 py-3 dark:border-white/[0.07]">
        <span className="text-[11px] text-neutral-500 dark:text-neutral-400">Hosted by {quiz.creatorName}</span>
        <button type="button" onClick={onOpen} className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8A592A] transition-colors hover:text-[#172D29] dark:text-[#F3B76B] dark:hover:text-white">View challenge <ArrowUpRight className="h-3.5 w-3.5" /></button>
      </div>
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

  const featured = publicQuizzes.find((quiz) => quiz.status === 'REGISTRATION_OPEN' && quiz.reviewerApproved && quiz.moderatorApproved) ?? publicQuizzes[0];
  const approvedCategories = categories.filter((item) => item.moderationStatus === 'APPROVED');
  const closingSoon = publicQuizzes.filter((quiz) => quiz.status === 'REGISTRATION_OPEN' && quiz.registrationDeadlineMs > now && quiz.registrationDeadlineMs - now <= 86_400_000).length;
  const activeCount = publicQuizzes.filter((quiz) => quiz.status === 'REGISTRATION_OPEN').length;
  const recentDiscussions = [...discussions].sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, 3);

  const resetFilters = () => { setSearch(''); setCategory('ALL'); setDifficulty('ALL'); setFee('ALL'); setStatus('ALL'); };

  return (
    <main className="min-h-screen bg-[#F7F7F3] text-[#172D29] dark:bg-[#0B100E] dark:text-[#F4F1E9]">
      <div className="mx-auto max-w-[1320px] px-4 pb-16 pt-8 sm:px-6 lg:px-10 lg:pt-12">

        {/* QUIZARE editorial cover: open composition, with the featured challenge on its own cream surface. */}
        <section className="relative isolate min-w-0 overflow-hidden text-[#172D29] dark:text-[#F4F1E9]">
          <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-28 -z-10 h-[420px] w-[420px] rounded-full border border-[#172D29]/[0.06] dark:border-white/[0.06]" />
          <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-14 -z-10 h-[300px] w-[300px] rounded-full border border-[#172D29]/[0.06] dark:border-white/[0.06]" />
          <div className="grid min-w-0 items-center gap-9 py-3 sm:gap-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(320px,0.95fr)] lg:gap-16 lg:py-8">
            <div className="min-w-0 self-center">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[9px] font-bold uppercase tracking-[0.2em] text-[#9A672F] dark:text-[#F3B76B] sm:text-[10px]">
                <span>QUIZARE / THE KNOWLEDGE ARENA</span><span className="h-px w-8 bg-[#B7834B]/60" /><span>Issue No. 001</span>
              </div>
              <h1 className="mt-7 max-w-[700px] font-display text-[clamp(2.8rem,7.2vw,5.6rem)] font-semibold leading-[1.04] tracking-[-0.025em] text-balance">
                Knowledge has a <span className="text-[#B7834B] dark:text-[#F3B76B]">competitive side.</span>
              </h1>
              <p className="mt-6 max-w-[34rem] text-sm leading-8 text-[#626D66] dark:text-neutral-400 sm:text-base">
                Not another question feed. A meeting place for curious minds, bold challengers and people who want to prove what they know.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                <button type="button" onClick={() => document.getElementById('public-tournaments')?.scrollIntoView({ behavior: 'smooth' })} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#172D29] px-5 text-sm font-bold text-white transition hover:bg-[#294A41] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B7834B] dark:bg-[#F3B76B] dark:text-[#172D29] sm:w-auto">
                  Enter the arena <ArrowDownRight className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => navigate('create')} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-[#172D29]/20 bg-white/50 px-5 text-sm font-semibold text-[#172D29] transition hover:bg-white dark:border-white/15 dark:bg-white/[0.04] dark:text-white dark:hover:bg-white/[0.08] sm:w-auto">
                  Stage your own challenge <ArrowUpRight className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-8 grid max-w-[530px] grid-cols-3 gap-3 border-t border-[#172D29]/15 pt-5 dark:border-white/10">
                <div className="min-w-0"><p className="font-display text-2xl font-semibold tracking-tight text-[#B7834B] dark:text-[#F3B76B] sm:text-3xl">{activeCount}</p><p className="mt-1 text-[9px] uppercase leading-4 tracking-[0.13em] text-[#858E87] dark:text-white/50 sm:text-[10px]">Open arenas</p></div>
                <div className="min-w-0"><p className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">{closingSoon}</p><p className="mt-1 text-[9px] uppercase leading-4 tracking-[0.13em] text-[#858E87] dark:text-white/50 sm:text-[10px]">Closing soon</p></div>
                <div className="min-w-0"><p className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">{approvedCategories.length}</p><p className="mt-1 text-[9px] uppercase leading-4 tracking-[0.13em] text-[#858E87] dark:text-white/50 sm:text-[10px]">Disciplines</p></div>
              </div>
            </div>
            <div className="min-w-0 self-center lg:pl-1">
              <div className="flex items-center justify-between gap-3 text-[9px] font-bold uppercase tracking-[0.18em] text-[#858E87] dark:text-white/45"><span>01 / The noticeboard</span><span className="inline-flex items-center gap-2 text-[#39745C] dark:text-[#A8D6B6]"><span className="h-1.5 w-1.5 rounded-full bg-[#5A9B76]" /> {featured ? 'Taking entries' : 'Awaiting challengers'}</span></div>
              {featured ? (
                <button type="button" onClick={() => navigate('quiz-details', featured.id)} className="group mt-4 block w-full min-w-0 overflow-hidden rounded-[24px] border border-[#E5D3B9] bg-[#F1E7D8] p-5 text-left text-[#172D29] shadow-[0_18px_55px_-38px_rgba(54,42,25,0.35)] transition hover:-translate-y-1 hover:shadow-[0_24px_65px_-38px_rgba(54,42,25,0.4)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B7834B] sm:p-7">
                  <div className="flex items-center justify-between gap-3"><span className="rounded-full bg-[#172D29] px-3 py-1.5 text-[9px] font-bold uppercase tracking-[0.13em] text-[#F3B76B]">Featured challenge</span><ArrowUpRight className="h-5 w-5 shrink-0 text-[#6D756D] transition-transform group-hover:translate-x-1 group-hover:-translate-y-1" /></div>
                  <p className="mt-8 text-[10px] font-bold uppercase tracking-[0.18em] text-[#9A672F]">{featured.categoryName} / {featured.difficulty.toLowerCase()}</p>
                  <h2 className="mt-3 break-words font-display text-2xl font-semibold leading-[1.16] tracking-[-0.02em] sm:text-3xl">{featured.title}</h2>
                  <p className="mt-3 text-xs leading-7 text-[#626D66]">{featured.description}</p>
                  <div className="mt-7 grid grid-cols-2 gap-3 border-t border-[#172D29]/10 pt-4">
                    <div><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-[#8A7460]">The stakes</p><p className="mt-1 text-sm font-semibold">{featured.entryFeeMinor > 0 ? formatMinorCurrency(getPrizePool(featured), featured.currency) : 'Open entry'}</p></div>
                    <div><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-[#8A7460]">The format</p><p className="mt-1 text-sm font-semibold">{featured.questionCount} questions · {featured.questionTimerSeconds}s each</p></div>
                  </div>
                  <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#172D29]/10 pt-4"><span className="text-[10px] font-semibold text-[#6D756D]">{statusLabel(featured, now)}</span><span className="text-xs font-bold text-[#8A592A]">Explore challenge <ArrowRight className="ml-1 inline h-3.5 w-3.5 transition-transform group-hover:translate-x-1" /></span></div>
                </button>
              ) : (
                <div className="mt-4 rounded-[24px] border border-dashed border-[#D8C8B2] bg-[#F1E7D8]/70 p-7 dark:border-white/15 dark:bg-white/[0.03]"><Sparkles className="h-7 w-7 text-[#B7834B] dark:text-[#F3B76B]" /><h2 className="mt-5 font-display text-2xl font-semibold">The next great challenge starts here.</h2><p className="mt-2 text-sm leading-7 text-[#626D66] dark:text-neutral-400">Explore the disciplines or create the first arena for your community.</p></div>
              )}
              <p className="mt-3 text-right text-[9px] uppercase tracking-[0.16em] text-[#929A93] dark:text-white/35">A good question changes the room.</p>
            </div>
          </div>
        </section>
        <section className="mt-5 overflow-hidden rounded-2xl border border-[#E5D3B9] bg-[#F1E7D8] px-4 py-4 text-[#172D29] dark:border-white/10 dark:bg-[#18231E] dark:text-white sm:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0"><p className="text-[9px] font-bold uppercase tracking-[0.18em] text-[#8A592A] dark:text-[#F3B76B]">Pick a direction</p><p className="mt-1 font-display text-lg font-semibold tracking-tight">What are you curious about?</p></div>
            <div className="flex min-w-0 gap-2 overflow-x-auto pb-1">
              {approvedCategories.slice(0, 8).map((item) => <button key={item.id} type="button" onClick={() => { setCategory(item.id); document.getElementById('public-tournaments')?.scrollIntoView({ behavior: 'smooth' }); }} className="shrink-0 rounded-full border border-[#172D29]/15 bg-white/60 px-3.5 py-2 text-[10px] font-semibold transition hover:bg-white dark:border-white/15 dark:bg-white/[0.05] dark:hover:bg-white/10">{item.name}</button>)}
            </div>
          </div>
        </section>
        <section id="public-tournaments" className="scroll-mt-24 pt-14">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#9A672F] dark:text-[#F3B76B]">The open arena</p>
              <h2 className="mt-2 font-display text-3xl font-semibold tracking-[-0.045em] sm:text-4xl">Public tournaments</h2>
              <p className="mt-2 max-w-xl text-sm leading-6 text-neutral-500 dark:text-neutral-400">Open competitions across subjects and professions. Find a topic you know, or one you want to master.</p>
            </div>
            <div className="grid w-full min-w-0 grid-cols-5 gap-2 lg:w-[420px]">
              <label className="relative col-span-4 min-w-0">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search topics, hosts, quizzes" aria-label="Search public tournaments" className="h-11 w-full min-w-0 rounded-xl border border-neutral-200 bg-white pl-10 pr-3 text-xs text-[#172D29] outline-none transition placeholder:text-neutral-400 focus:border-[#B7834B] focus:ring-2 focus:ring-[#F3B76B]/20 dark:border-white/10 dark:bg-[#111713] dark:text-white" />
              </label>
              <button type="button" onClick={() => setFiltersOpen((open) => !open)} aria-label={filtersOpen ? "Hide tournament filters" : "Show tournament filters"} title="Filters" aria-expanded={filtersOpen} className="col-span-1 inline-flex h-11 w-full items-center justify-center rounded-xl border border-neutral-200 bg-white text-[#172D29] transition hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F3B76B] dark:border-white/10 dark:bg-[#111713] dark:text-white dark:hover:bg-white/[0.06]"><Filter className="h-4 w-4" /></button>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2">
            {[
              { value: 'ALL', label: 'All' },
              { value: 'REGISTRATION_OPEN', label: 'Open now' },
              { value: 'CLOSING_SOON', label: 'Closing soon' },
              { value: 'RESULTS_FINALIZED', label: 'Completed' },
            ].map((tab) => (
              <button key={tab.value} type="button" onClick={() => setStatus(tab.value as StatusFilter)} className={`rounded-full px-4 py-2 text-[11px] font-semibold transition ${status === tab.value ? 'bg-[#172D29] text-white dark:bg-[#F3B76B] dark:text-[#172D29]' : 'border border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300 dark:border-white/10 dark:bg-[#111713] dark:text-neutral-400'}`}>{tab.label}</button>
            ))}
            <span className="ml-auto text-[11px] text-neutral-400">{publicQuizzes.length} result{publicQuizzes.length === 1 ? '' : 's'}</span>
          </div>

          <div className="mt-4 flex gap-2 overflow-x-auto pb-2">
            <button type="button" onClick={() => setCategory('ALL')} className={`shrink-0 rounded-full border px-3.5 py-2 text-[11px] font-medium transition ${category === 'ALL' ? 'border-[#172D29] bg-[#E9EEE9] text-[#172D29] dark:border-[#F3B76B] dark:bg-[#F3B76B]/10 dark:text-[#F3B76B]' : 'border-neutral-200 bg-white text-neutral-500 dark:border-white/10 dark:bg-[#111713]'}`}>All subjects</button>
            {approvedCategories.map((item) => <button key={item.id} type="button" onClick={() => setCategory(item.id)} className={`shrink-0 rounded-full border px-3.5 py-2 text-[11px] font-medium transition ${category === item.id ? 'border-[#172D29] bg-[#E9EEE9] text-[#172D29] dark:border-[#F3B76B] dark:bg-[#F3B76B]/10 dark:text-[#F3B76B]' : 'border-neutral-200 bg-white text-neutral-500 dark:border-white/10 dark:bg-[#111713]'}`}>{item.name}</button>)}
          </div>

          {filtersOpen && <div className="mt-3 grid gap-3 rounded-2xl border border-neutral-200 bg-white p-4 sm:grid-cols-3 dark:border-white/10 dark:bg-[#111713]">
            <label className="text-[11px] font-medium text-neutral-500">Difficulty<select value={difficulty} onChange={(event) => setDifficulty(event.target.value as typeof difficulty)} className="mt-2 h-10 w-full rounded-lg border border-neutral-200 bg-transparent px-3 text-xs text-[#172D29] dark:border-white/10 dark:text-white"><option value="ALL">All levels</option><option value="FOUNDATIONAL">Foundational</option><option value="INTERMEDIATE">Intermediate</option><option value="ADVANCED">Advanced</option><option value="EXPERT">Expert</option></select></label>
            <label className="text-[11px] font-medium text-neutral-500">Entry<select value={fee} onChange={(event) => setFee(event.target.value as typeof fee)} className="mt-2 h-10 w-full rounded-lg border border-neutral-200 bg-transparent px-3 text-xs text-[#172D29] dark:border-white/10 dark:text-white"><option value="ALL">Free and paid</option><option value="FREE">Free only</option><option value="PAID">Paid only</option></select></label>
            
          </div>}

          {publicQuizzes.length ? <div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {publicQuizzes.map((quiz, index) => <QuizCard key={quiz.id} quiz={quiz} now={now} featured={quiz.id === featured?.id && index === 0} onOpen={() => navigate('quiz-details', quiz.id)} />)}
          </div> : <div className="mt-6 rounded-[22px] border border-dashed border-neutral-300 bg-white px-6 py-12 text-center dark:border-white/10 dark:bg-[#111713]">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F3B76B]/20 text-[#8A592A]"><Search className="h-5 w-5" /></div>
            <h3 className="mt-4 font-display text-lg font-semibold">No tournaments found</h3>
            <p className="mt-2 text-xs text-neutral-500">Try another subject or clear your filters to see all public competitions.</p>
            <button type="button" onClick={resetFilters} className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#172D29] px-4 py-2.5 text-xs font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Clear filters <X className="h-3.5 w-3.5" /></button>
          </div>}
        </section>

        <section className="mt-16 grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
          <div className="min-w-0 w-full max-w-full overflow-hidden rounded-[26px] border border-[#E5D3B9] bg-[#F1E7D8] p-4 dark:border-[#F3B76B]/15 dark:bg-[#18231E] sm:p-8">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#8A592A] dark:text-[#F3B76B]">Your circle, your rules</span>
              <LockKeyhole className="h-5 w-5 text-[#8A592A] dark:text-[#F3B76B]" />
            </div>
            <h2 className="mt-5 w-full max-w-full break-words font-display text-[clamp(1.55rem,6vw,2.25rem)] font-semibold leading-[1.08] tracking-[-0.045em] text-[#172D29] dark:text-white">Private challenges bring your people together.</h2>
            <p className="mt-3 w-full max-w-full break-words text-sm leading-6 text-[#5F655D] dark:text-neutral-400">Create an invite-only quiz for classmates, colleagues, teams, or friends. Keep the room focused and the competition personal.</p>
            <div className="mt-6 flex min-w-0 flex-col items-start gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <button type="button" onClick={() => navigate('create')} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#172D29] px-4 text-xs font-semibold text-white transition hover:bg-[#294A41] dark:bg-[#F3B76B] dark:text-[#172D29]"><Sparkles className="h-4 w-4" /> Create private challenge</button>
              <span className="text-[10px] text-[#6D756D] dark:text-neutral-500">Invitation access only</span>
            </div>
            {currentUser && <div className="mt-7 border-t border-[#172D29]/10 pt-5 dark:border-white/10"><p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8A592A] dark:text-[#F3B76B]">Your private challenges</p>{privateQuizzes.length ? <div className="mt-3 space-y-2">{privateQuizzes.slice(0, 2).map((quiz) => <button key={quiz.id} type="button" onClick={() => navigate('quiz-details', quiz.id)} className="flex w-full items-center justify-between rounded-xl bg-white/70 px-3 py-3 text-left text-xs font-semibold text-[#172D29] transition hover:bg-white dark:bg-white/[0.05] dark:text-white dark:hover:bg-white/10"><span className="truncate">{quiz.title}</span><ArrowUpRight className="ml-3 h-4 w-4 shrink-0" /></button>)}</div> : <p className="mt-2 text-xs text-[#6D756D] dark:text-neutral-500">Private challenges shared with you will appear here.</p>}</div>}
          </div>

          <div className="min-w-0 w-full max-w-full overflow-hidden rounded-[26px] border border-neutral-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#111713] sm:p-8">
            <div className="flex items-center justify-between"><div><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#9A672F] dark:text-[#F3B76B]">Beyond the leaderboard</p><h2 className="mt-2 font-display text-2xl font-semibold tracking-[-0.04em]">The conversation continues.</h2></div><MessageCircle className="h-5 w-5 text-[#A66D31]" /></div>
            {recentDiscussions.length ? <div className="mt-5 divide-y divide-neutral-100 dark:divide-white/[0.07]">{recentDiscussions.map((thread) => <button key={thread.id} type="button" onClick={() => navigate('discussions')} className="flex w-full items-start justify-between gap-4 py-4 text-left"><span className="min-w-0"><span className="block truncate text-sm font-semibold text-[#172D29] dark:text-white">{thread.title}</span><span className="mt-1 block text-[11px] text-neutral-500">{thread.categoryName} · {thread.authorName}</span></span><ArrowUpRight className="mt-1 h-4 w-4 shrink-0 text-neutral-400" /></button>)}</div> : <p className="mt-5 text-xs leading-6 text-neutral-500">Join the community to exchange ideas, discuss quiz topics, and keep learning beyond the competition.</p>}
            <button type="button" onClick={() => navigate('discussions')} className="mt-3 inline-flex items-center gap-2 text-xs font-semibold text-[#8A592A] hover:text-[#172D29] dark:text-[#F3B76B] dark:hover:text-white">Explore discussions <ArrowRight className="h-3.5 w-3.5" /></button>
          </div>
        </section>

        <section className="mt-14 flex flex-col items-start justify-between gap-5 rounded-[24px] border border-neutral-200 bg-white px-6 py-7 dark:border-white/[0.08] dark:bg-[#111713] sm:flex-row sm:items-center sm:px-8">
          <div><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#9A672F] dark:text-[#F3B76B]">Make the first move</p><h2 className="mt-2 font-display text-2xl font-semibold tracking-[-0.04em]">Have a subject worth sharing?</h2><p className="mt-1 text-xs text-neutral-500">Build a quiz, invite an independent reviewer, and bring your community together.</p></div>
          <button type="button" onClick={() => navigate('create')} className="inline-flex h-12 shrink-0 items-center gap-2 rounded-xl bg-[#172D29] px-5 text-xs font-semibold text-white transition hover:bg-[#294A41] dark:bg-[#F3B76B] dark:text-[#172D29]">Start creating <ArrowUpRight className="h-4 w-4" /></button>
        </section>
        <p className="mt-8 text-center text-[10px] tracking-[0.12em] text-neutral-400">{BRAND_CONFIG.tagline}</p>
      </div>
    </main>
  );
};
