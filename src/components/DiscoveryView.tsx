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
  Flame,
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
import type { DifficultyLevel, Quiz, QuizVisibility } from '../types/domain';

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
  const [visibility, setVisibility] = useState<'ALL' | QuizVisibility>('ALL');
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

  const resetFilters = () => { setSearch(''); setCategory('ALL'); setDifficulty('ALL'); setFee('ALL'); setStatus('ALL'); setVisibility('ALL'); };

  return (
    <main className="min-h-screen bg-[#F7F7F3] text-[#172D29] dark:bg-[#0B100E] dark:text-[#F4F1E9]">
      <div className="mx-auto max-w-[1320px] px-4 pb-16 pt-8 sm:px-6 lg:px-10 lg:pt-12">
        <section className="relative overflow-hidden rounded-[30px] bg-[#172D29] px-6 py-9 text-white shadow-[0_24px_80px_-42px_rgba(23,45,41,0.55)] sm:px-10 sm:py-12 lg:px-14 lg:py-14">
          <div className="pointer-events-none absolute -right-24 -top-36 h-[430px] w-[430px] rounded-full border border-white/[0.08]" />
          <div className="pointer-events-none absolute -right-8 -top-20 h-[300px] w-[300px] rounded-full border border-white/[0.09]" />
          <div className="pointer-events-none absolute -bottom-32 right-[18%] h-[300px] w-[300px] rounded-full bg-[#F3B76B]/10 blur-3xl" />
          <div className="relative grid items-end gap-10 lg:grid-cols-[1.15fr_0.85fr]">
            <div className="max-w-[700px]">
              <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#F3B76B]">
                <Sparkles className="h-3.5 w-3.5" /> The knowledge arena
              </div>
              <h1 className="font-display text-[clamp(2.55rem,6vw,5.2rem)] font-semibold leading-[0.99] tracking-[-0.065em] text-balance">
                Your next big<br className="hidden sm:block" /> moment starts <span className="text-[#F3B76B]">with a question.</span>
              </h1>
              <p className="mt-6 max-w-[560px] text-sm leading-7 text-white/70 sm:text-base">
                Discover knowledge challenges, test what you know, and compete with people who take learning seriously. Or create a challenge of your own.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <button type="button" onClick={() => document.getElementById('public-tournaments')?.scrollIntoView({ behavior: 'smooth' })} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#F3B76B] px-5 text-sm font-semibold text-[#172D29] transition hover:bg-[#F8C987] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                  Explore tournaments <ArrowDownRight className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => navigate('create')} className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/20 bg-white/[0.06] px-5 text-sm font-semibold text-white transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F3B76B]">
                  Create a challenge <ArrowUpRight className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-white/10 pt-6 text-[11px] text-white/55">
                <span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-[#F3B76B]" /> Independent review</span>
                <span className="inline-flex items-center gap-2"><Timer className="h-4 w-4 text-[#F3B76B]" /> 5–10 second rounds</span>
                <span className="inline-flex items-center gap-2"><Award className="h-4 w-4 text-[#F3B76B]" /> Transparent top-three rewards</span>
              </div>
            </div>
            <div className="relative mx-auto w-full max-w-[430px] lg:pb-1">
              <div className="rounded-[26px] border border-white/15 bg-white/[0.07] p-5 shadow-2xl shadow-black/10 backdrop-blur-sm sm:p-6">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/55">QUIZARE / LIVE PULSE</span>
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-medium text-[#A8D6B6]"><span className="h-1.5 w-1.5 rounded-full bg-[#A8D6B6]" /> Updated from current listings</span>
                </div>
                <div className="mt-8 grid grid-cols-2 gap-3">
                  <div className="rounded-2xl bg-[#F3B76B] p-4 text-[#172D29]">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.13em] opacity-65">Open tournaments</p>
                    <p className="mt-3 font-display text-4xl font-semibold tracking-[-0.06em]">{activeCount}</p>
                    <p className="mt-1 text-[10px] opacity-65">Ready to join</p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-black/10 p-4">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.13em] text-white/50">Closing soon</p>
                    <p className="mt-3 font-display text-4xl font-semibold tracking-[-0.06em]">{closingSoon}</p>
                    <p className="mt-1 text-[10px] text-white/50">Within 24 hours</p>
                  </div>
                </div>
                <div className="mt-3 rounded-2xl border border-white/10 bg-black/10 p-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-white/55">Public challenges</span>
                    <span className="font-semibold text-white">{publicQuizzes.length}</span>
                  </div>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full rounded-full bg-[#F3B76B]" style={{ width: `${publicQuizzes.length ? Math.max(8, (activeCount / publicQuizzes.length) * 100) : 0}%` }} />
                  </div>
                  <p className="mt-3 text-[10px] leading-relaxed text-white/45">Every public tournament is reviewed before registration opens. Your challenge. Your rules. A fair arena.</p>
                </div>
                {featured && (
                  <button type="button" onClick={() => navigate('quiz-details', featured.id)} className="mt-4 flex w-full items-center justify-between rounded-2xl bg-white px-4 py-3 text-left text-[#172D29] transition hover:bg-[#F7E7D0]">
                    <span><span className="block text-[9px] font-semibold uppercase tracking-[0.15em] text-[#8A592A]">Featured now</span><span className="mt-1 block max-w-[250px] truncate text-sm font-semibold">{featured.title}</span></span>
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F3B76B]"><ArrowUpRight className="h-4 w-4" /></span>
                  </button>
                )}
              </div>
              <div className="absolute -bottom-5 -left-5 hidden rounded-2xl border border-white/15 bg-[#243F38] px-4 py-3 shadow-xl sm:block">
                <div className="flex items-center gap-2"><Crown className="h-4 w-4 text-[#F3B76B]" /><span className="text-[11px] font-semibold">Compete. Learn. Earn.</span></div>
                <p className="mt-1 text-[10px] text-white/50">Knowledge deserves a stage.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="mt-12 grid gap-3 sm:grid-cols-3">
          <button type="button" onClick={() => document.getElementById('public-tournaments')?.scrollIntoView({ behavior: 'smooth' })} className="group flex min-h-[94px] items-center justify-between rounded-2xl border border-neutral-200 bg-white px-5 text-left transition hover:border-[#C89B64] hover:shadow-lg hover:shadow-neutral-900/[0.04] dark:border-white/[0.08] dark:bg-[#111713]">
            <span><span className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-400">01 / Discover</span><span className="mt-1 block font-display text-lg font-semibold">Find your next challenge</span></span><Compass className="h-5 w-5 text-[#A66D31] transition-transform group-hover:translate-x-1" />
          </button>
          <button type="button" onClick={() => navigate('create')} className="group flex min-h-[94px] items-center justify-between rounded-2xl border border-neutral-200 bg-white px-5 text-left transition hover:border-[#C89B64] hover:shadow-lg hover:shadow-neutral-900/[0.04] dark:border-white/[0.08] dark:bg-[#111713]">
            <span><span className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-400">02 / Create</span><span className="mt-1 block font-display text-lg font-semibold">Host your own quiz</span></span><Sparkles className="h-5 w-5 text-[#A66D31] transition-transform group-hover:rotate-12" />
          </button>
          <button type="button" onClick={() => navigate('discussions')} className="group flex min-h-[94px] items-center justify-between rounded-2xl border border-neutral-200 bg-white px-5 text-left transition hover:border-[#C89B64] hover:shadow-lg hover:shadow-neutral-900/[0.04] dark:border-white/[0.08] dark:bg-[#111713]">
            <span><span className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-400">03 / Discuss</span><span className="mt-1 block font-display text-lg font-semibold">Learn with the community</span></span><MessageCircle className="h-5 w-5 text-[#A66D31] transition-transform group-hover:translate-x-1" />
          </button>
        </section>

        <section id="public-tournaments" className="scroll-mt-24 pt-14">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#9A672F] dark:text-[#F3B76B]">The open arena</p>
              <h2 className="mt-2 font-display text-3xl font-semibold tracking-[-0.045em] sm:text-4xl">Public tournaments</h2>
              <p className="mt-2 max-w-xl text-sm leading-6 text-neutral-500 dark:text-neutral-400">Open competitions across subjects and professions. Find a topic you know, or one you want to master.</p>
            </div>
            <div className="flex w-full flex-col gap-2 sm:flex-row lg:w-auto">
              <label className="relative min-w-0 flex-1 sm:min-w-[250px]">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search topics, hosts, quizzes" aria-label="Search public tournaments" className="h-11 w-full rounded-xl border border-neutral-200 bg-white pl-10 pr-4 text-xs text-[#172D29] outline-none transition placeholder:text-neutral-400 focus:border-[#B7834B] focus:ring-2 focus:ring-[#F3B76B]/20 dark:border-white/10 dark:bg-[#111713] dark:text-white" />
              </label>
              <button type="button" onClick={() => setFiltersOpen((open) => !open)} aria-expanded={filtersOpen} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 text-xs font-semibold transition hover:bg-neutral-50 dark:border-white/10 dark:bg-[#111713] dark:hover:bg-white/[0.06]"><Filter className="h-3.5 w-3.5" /> Filters <ChevronDown className={`h-3.5 w-3.5 transition-transform ${filtersOpen ? 'rotate-180' : ''}`} /></button>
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
            <label className="text-[11px] font-medium text-neutral-500">Visibility<select value={visibility} onChange={(event) => setVisibility(event.target.value as typeof visibility)} className="mt-2 h-10 w-full rounded-lg border border-neutral-200 bg-transparent px-3 text-xs text-[#172D29] dark:border-white/10 dark:text-white"><option value="ALL">All public</option><option value="PUBLIC">Public</option><option value="PRIVATE">Private</option></select></label>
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

        <section className="mt-16 grid gap-6 lg:grid-cols-[1fr_0.9fr]">
          <div className="rounded-[26px] border border-[#E5D3B9] bg-[#F1E7D8] p-6 dark:border-[#F3B76B]/15 dark:bg-[#18231E] sm:p-8">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#8A592A] dark:text-[#F3B76B]">Your circle, your rules</span>
              <LockKeyhole className="h-5 w-5 text-[#8A592A] dark:text-[#F3B76B]" />
            </div>
            <h2 className="mt-5 max-w-md font-display text-3xl font-semibold leading-tight tracking-[-0.04em] text-[#172D29] dark:text-white">Private challenges bring your people together.</h2>
            <p className="mt-3 max-w-md text-sm leading-6 text-[#5F655D] dark:text-neutral-400">Create an invite-only quiz for classmates, colleagues, teams, or friends. Keep the room focused and the competition personal.</p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => navigate('create')} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#172D29] px-4 text-xs font-semibold text-white transition hover:bg-[#294A41] dark:bg-[#F3B76B] dark:text-[#172D29]"><Sparkles className="h-4 w-4" /> Create private challenge</button>
              <span className="text-[10px] text-[#6D756D] dark:text-neutral-500">Invitation access only</span>
            </div>
            {currentUser && <div className="mt-7 border-t border-[#172D29]/10 pt-5 dark:border-white/10"><p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8A592A] dark:text-[#F3B76B]">Your private challenges</p>{privateQuizzes.length ? <div className="mt-3 space-y-2">{privateQuizzes.slice(0, 2).map((quiz) => <button key={quiz.id} type="button" onClick={() => navigate('quiz-details', quiz.id)} className="flex w-full items-center justify-between rounded-xl bg-white/70 px-3 py-3 text-left text-xs font-semibold text-[#172D29] transition hover:bg-white dark:bg-white/[0.05] dark:text-white dark:hover:bg-white/10"><span className="truncate">{quiz.title}</span><ArrowUpRight className="ml-3 h-4 w-4 shrink-0" /></button>)}</div> : <p className="mt-2 text-xs text-[#6D756D] dark:text-neutral-500">Private challenges shared with you will appear here.</p>}</div>}
          </div>

          <div className="rounded-[26px] border border-neutral-200 bg-white p-6 dark:border-white/[0.08] dark:bg-[#111713] sm:p-8">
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
