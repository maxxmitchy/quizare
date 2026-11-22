import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Lock,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trophy,
  Users,
} from 'lucide-react';
import { BRAND_CONFIG, formatMinorCurrency } from '../config/brand';
import { HERO_IMAGE_URL } from '../data/seedData';
import { calculateFeeBreakdown } from '../domain/payments';
import { useQuizare } from '../services/QuizareContext';
import type { DifficultyLevel, Quiz, QuizVisibility } from '../types/domain';

function formatCountdownShort(targetMs: number, nowMs: number): string {
  const diff = targetMs - nowMs;
  if (diff <= 0) return 'Closed';
  const hours = Math.floor(diff / (60 * 60 * 1000));
  const days = Math.floor(hours / 24);
  if (days >= 1) return `${days}d ${hours % 24}h left`;
  const mins = Math.floor((diff % (60 * 60 * 1000)) / (60 * 1000));
  return `${hours}h ${mins}m left`;
}

function formatDateCompact(ms: number): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ms));
}

function getExpectedPrizePoolMinor(quiz: Quiz): number {
  if (quiz.entryFeeMinor === 0) return 0;
  const fees = calculateFeeBreakdown(quiz.entryFeeMinor, quiz.currency);
  return fees.netPrizeContributionMinor * quiz.registeredCount;
}

const QuizCoverImage: React.FC<{ src?: string; title: string; className?: string }> = ({
  src,
  title,
  className = '',
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br from-neutral-100 to-neutral-200 dark:from-neutral-900 dark:to-neutral-800 ${className}`}
      >
        <Trophy className="h-7 w-7 text-neutral-400 dark:text-neutral-600" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={title}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
};

export const DiscoveryView: React.FC = () => {
  const { quizzes, categories, discussions, navigate } = useQuizare();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('ALL');
  const [difficultyFilter, setDifficultyFilter] = useState<'ALL' | DifficultyLevel>('ALL');
  const [feeFilter, setFeeFilter] = useState<'ALL' | 'FREE' | 'PAID'>('ALL');
  const [visibilityFilter, setVisibilityFilter] = useState<'ALL' | QuizVisibility>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'REGISTRATION_OPEN' | 'CLOSING_SOON' | 'RESULTS_FINALIZED'>('ALL');
  const [showFilters, setShowFilters] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const nowMs = Date.now();

  const discoverableQuizzes = useMemo(() => {
    return quizzes.filter((q) => {
      if (q.status === 'DRAFT' || q.status === 'SUSPENDED') return false;
      if (selectedCategoryId !== 'ALL' && q.categoryId !== selectedCategoryId) return false;
      if (difficultyFilter !== 'ALL' && q.difficulty !== difficultyFilter) return false;
      if (feeFilter === 'FREE' && q.entryFeeMinor > 0) return false;
      if (feeFilter === 'PAID' && q.entryFeeMinor === 0) return false;
      if (visibilityFilter !== 'ALL' && q.visibility !== visibilityFilter) return false;
      if (statusFilter === 'REGISTRATION_OPEN' && q.status !== 'REGISTRATION_OPEN') return false;
      if (statusFilter === 'RESULTS_FINALIZED' && q.status !== 'RESULTS_FINALIZED') return false;
      if (statusFilter === 'CLOSING_SOON') {
        const msLeft = q.registrationDeadlineMs - nowMs;
        if (q.status !== 'REGISTRATION_OPEN' || msLeft <= 0 || msLeft > 24 * 60 * 60 * 1000) {
          return false;
        }
      }
      if (searchQuery.trim()) {
        const needle = searchQuery.toLowerCase();
        const hay = `${q.title} ${q.description} ${q.categoryName} ${q.creatorName} ${q.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [
    quizzes,
    selectedCategoryId,
    difficultyFilter,
    feeFilter,
    visibilityFilter,
    statusFilter,
    searchQuery,
    nowMs,
  ]);

  const featuredQuiz = useMemo(
    () => quizzes.find((q) => q.status === 'REGISTRATION_OPEN' && q.visibility === 'PUBLIC') || quizzes[0],
    [quizzes]
  );

  const approvedCategories = categories.filter((c) => c.moderationStatus === 'APPROVED');

  const clearFilters = () => {
    setSearchQuery('');
    setSelectedCategoryId('ALL');
    setDifficultyFilter('ALL');
    setFeeFilter('ALL');
    setVisibilityFilter('ALL');
    setStatusFilter('ALL');
  };

  return (
    <main className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 lg:py-12 space-y-12">
      {/* Hero Split Section */}
      <section className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <p className="text-xs font-medium tracking-wide text-blue-600 dark:text-blue-400">
              {BRAND_CONFIG.tagline}
            </p>
            <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-neutral-950 dark:text-white text-balance leading-[1.12]">
              Verified competitive quizzes built for precision and fair play.
            </h1>
            <p className="max-w-xl text-base text-neutral-600 dark:text-neutral-400 leading-relaxed">
              Host public or private knowledge competitions, appoint independent reviewers and moderators, enforce 24-hour registration deadlines, and reward top performers transparently.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {featuredQuiz && (
              <button
                type="button"
                onClick={() => navigate('quiz-details', featuredQuiz.id)}
                className="inline-flex items-center gap-2 rounded-lg bg-neutral-950 px-5 py-2.5 text-sm font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 transition-colors whitespace-nowrap shrink-0"
              >
                Explore featured quiz
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('create')}
              className="inline-flex items-center gap-2 rounded-lg border border-neutral-300 bg-white px-5 py-2.5 text-sm font-medium text-neutral-900 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap shrink-0"
            >
              Host a competition
            </button>
            {featuredQuiz && (
              <button
                type="button"
                onClick={() => navigate('live-arena', featuredQuiz.id)}
                className="inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/30 transition-colors whitespace-nowrap shrink-0"
              >
                Try live arena prototype
              </button>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 relative overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-900 min-h-[260px]">
          {!heroImgFailed ? (
            <img
              src={HERO_IMAGE_URL}
              alt="Minimalist architectural competition podium"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-neutral-900 p-8 text-neutral-400">
              <Trophy className="h-10 w-10" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
          {featuredQuiz && (
            <div className="absolute inset-x-0 bottom-0 p-5 text-white space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-300">
                <span>Featured competition</span>
                <span aria-hidden="true">·</span>
                <span>{featuredQuiz.categoryName}</span>
              </div>
              <h2 className="font-display text-lg font-semibold leading-snug">
                {featuredQuiz.title}
              </h2>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-300 tabular-nums">
                <span>{featuredQuiz.registeredCount} registered</span>
                <span aria-hidden="true">·</span>
                <span>Pool {formatMinorCurrency(getExpectedPrizePoolMinor(featuredQuiz), featuredQuiz.currency)}</span>
                <span aria-hidden="true">·</span>
                <span>{featuredQuiz.questionTimerSeconds}s / question</span>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Discovery Filter Bar */}
      <section className="space-y-5 border-t border-neutral-200 pt-8 dark:border-neutral-800">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-xl font-semibold text-neutral-950 dark:text-white">
              Competitions
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              All public and invited quizzes undergo independent review prior to opening registration.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-64 sm:flex-initial">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
              <input
                type="search"
                aria-label="Search competitions"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, host, topic..."
                className="w-full rounded-lg border border-neutral-200 bg-white py-2 pl-9 pr-3 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-blue-600 focus:outline-none dark:border-neutral-800 dark:bg-[#111318] dark:text-white"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowFilters((s) => !s)}
              aria-expanded={showFilters}
              className="inline-flex items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3.5 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-[#111318] dark:text-neutral-200 dark:hover:bg-neutral-900 whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Filters
            </button>
          </div>
        </div>

        {/* Status Quick Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-900">
            {[
              { id: 'ALL', label: 'All' },
              { id: 'REGISTRATION_OPEN', label: 'Registration Open' },
              { id: 'CLOSING_SOON', label: 'Closing Soon' },
              { id: 'RESULTS_FINALIZED', label: 'Completed' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id as typeof statusFilter)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === tab.id
                    ? 'bg-white text-neutral-950 shadow-xs dark:bg-neutral-800 dark:text-white'
                    : 'text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <span className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
            Showing {discoverableQuizzes.length} competition{discoverableQuizzes.length === 1 ? '' : 's'}
          </span>
        </div>

        {/* Category Selector Strip (all 13 categories) */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategoryId('ALL')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 border ${
              selectedCategoryId === 'ALL'
                ? 'border-neutral-950 bg-neutral-950 text-white dark:border-white dark:bg-white dark:text-neutral-950'
                : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-[#111318] dark:text-neutral-300'
            }`}
          >
            All Categories ({approvedCategories.length})
          </button>
          {approvedCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategoryId(cat.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 border ${
                selectedCategoryId === cat.id
                  ? 'border-neutral-950 bg-neutral-950 text-white dark:border-white dark:bg-white dark:text-neutral-950'
                  : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-[#111318] dark:text-neutral-300'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {showFilters && (
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#111318] sm:grid-cols-3">
            <div>
              <label htmlFor="filter-difficulty" className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Difficulty
              </label>
              <select
                id="filter-difficulty"
                value={difficultyFilter}
                onChange={(e) => setDifficultyFilter(e.target.value as typeof difficultyFilter)}
                className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-900 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
              >
                <option value="ALL">All difficulty levels</option>
                <option value="FOUNDATIONAL">Foundational</option>
                <option value="INTERMEDIATE">Intermediate</option>
                <option value="ADVANCED">Advanced</option>
                <option value="EXPERT">Expert</option>
              </select>
            </div>

            <div>
              <label htmlFor="filter-fee" className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Entry Fee
              </label>
              <select
                id="filter-fee"
                value={feeFilter}
                onChange={(e) => setFeeFilter(e.target.value as typeof feeFilter)}
                className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-900 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
              >
                <option value="ALL">Free & Paid</option>
                <option value="FREE">Free entry only</option>
                <option value="PAID">Paid entry only</option>
              </select>
            </div>

            <div>
              <label htmlFor="filter-visibility" className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Visibility
              </label>
              <select
                id="filter-visibility"
                value={visibilityFilter}
                onChange={(e) => setVisibilityFilter(e.target.value as typeof visibilityFilter)}
                className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-900 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
              >
                <option value="ALL">Public & Private Invitations</option>
                <option value="PUBLIC">Public Competitions</option>
                <option value="PRIVATE">Private (Invite Code)</option>
              </select>
            </div>
          </div>
        )}

        {/* Quiz Grid */}
        {discoverableQuizzes.length === 0 ? (
          <div className="rounded-xl border border-neutral-200 bg-white p-10 text-center dark:border-neutral-800 dark:bg-[#111318]">
            <p className="font-display text-base font-semibold text-neutral-900 dark:text-white">
              No competitions match your current filters
            </p>
            <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
              Try broadening your category or entry fee selection, or host a new quiz.
            </p>
            <button
              type="button"
              onClick={clearFilters}
              className="mt-4 rounded-lg border border-neutral-300 px-4 py-2 text-xs font-medium text-neutral-800 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {discoverableQuizzes.map((quiz) => {
              const expectedPoolMinor = getExpectedPrizePoolMinor(quiz);
              const isApproved = quiz.reviewerApproved && quiz.moderatorApproved;
              const deadlineText =
                quiz.status === 'REGISTRATION_OPEN'
                  ? formatCountdownShort(quiz.registrationDeadlineMs, nowMs)
                  : quiz.status.replace(/_/g, ' ');

              return (
                <article
                  key={quiz.id}
                  className="flex flex-col justify-between overflow-hidden rounded-xl border border-neutral-200 bg-white transition-colors hover:border-neutral-300 dark:border-neutral-800 dark:bg-[#111318] dark:hover:border-neutral-700"
                >
                  <div>
                    <div className="relative h-36 w-full overflow-hidden border-b border-neutral-100 dark:border-neutral-800">
                      <QuizCoverImage src={quiz.coverImage} title={quiz.title} className="h-full w-full" />
                    </div>

                    <div className="p-5 space-y-3">
                      {/* Clean unboxed inline metadata — ZERO static pill badges */}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400">
                        <span className="font-medium text-neutral-700 dark:text-neutral-300">
                          {quiz.categoryName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{quiz.difficulty.charAt(0) + quiz.difficulty.slice(1).toLowerCase()}</span>
                        {quiz.visibility === 'PRIVATE' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                              <Lock className="h-3 w-3" /> Private
                            </span>
                          </>
                        )}
                      </div>

                      <h3 className="font-display text-base font-semibold leading-snug text-neutral-950 dark:text-white">
                        {quiz.title}
                      </h3>

                      <p className="text-xs text-neutral-600 dark:text-neutral-400 line-clamp-2 leading-relaxed">
                        {quiz.description}
                      </p>

                      {/* Key facts grid with tabular numerals */}
                      <div className="grid grid-cols-2 gap-y-2 gap-x-3 border-t border-neutral-100 pt-3 text-xs dark:border-neutral-800/80 tabular-nums">
                        <div>
                          <span className="block text-[11px] text-neutral-500 dark:text-neutral-400">Entry fee</span>
                          <span className="font-medium text-neutral-900 dark:text-white">
                            {quiz.entryFeeMinor === 0
                              ? 'Free'
                              : formatMinorCurrency(quiz.entryFeeMinor, quiz.currency)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[11px] text-neutral-500 dark:text-neutral-400">
                            {quiz.entryFeeMinor === 0 ? 'Format' : 'Expected pool'}
                          </span>
                          <span className="font-medium text-neutral-900 dark:text-white">
                            {quiz.entryFeeMinor === 0
                              ? `${quiz.questionCount} Qs · ${quiz.questionTimerSeconds}s`
                              : formatMinorCurrency(expectedPoolMinor, quiz.currency)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[11px] text-neutral-500 dark:text-neutral-400">Starts</span>
                          <span className="font-medium text-neutral-900 dark:text-white">
                            {formatDateCompact(quiz.startTimeMs)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[11px] text-neutral-500 dark:text-neutral-400">Registration</span>
                          <span className="inline-flex items-center gap-1 font-medium text-neutral-900 dark:text-white">
                            <Clock className="h-3 w-3 text-neutral-400" />
                            {deadlineText}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-neutral-100 px-5 py-3 dark:border-neutral-800">
                    <div className="flex items-center gap-3 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" />
                        {quiz.registeredCount}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          isApproved
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        {isApproved ? 'Verified' : 'In Review'}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => navigate('quiz-details', quiz.id)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 whitespace-nowrap shrink-0"
                    >
                      {quiz.status === 'RESULTS_FINALIZED' ? 'View results' : 'View details'}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Community Discussions Preview */}
      <section className="border-t border-neutral-200 pt-8 dark:border-neutral-800 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-neutral-950 dark:text-white">
              Community Discussions
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Syllabus clarifications, post-quiz explanations, and discipline threads.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('discussions')}
            className="text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 whitespace-nowrap shrink-0"
          >
            All discussions
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {discussions.slice(0, 3).map((thread) => (
            <button
              key={thread.id}
              type="button"
              onClick={() => navigate('discussions')}
              className="rounded-xl border border-neutral-200 bg-white p-4 text-left hover:border-neutral-300 dark:border-neutral-800 dark:bg-[#111318] dark:hover:border-neutral-700 transition-colors"
            >
              <div className="flex items-center gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
                <span>{thread.categoryName}</span>
                <span aria-hidden="true">·</span>
                <span>{thread.isAnnouncement ? 'Host Announcement' : thread.scope === 'QUIZ' ? 'Quiz Thread' : 'Category'}</span>
              </div>
              <h3 className="mt-1.5 font-display text-sm font-semibold text-neutral-950 dark:text-white line-clamp-2">
                {thread.title}
              </h3>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                By {thread.authorName} · {thread.followersCount} following
              </p>
            </button>
          ))}
        </div>
      </section>
    </main>
  );
};
