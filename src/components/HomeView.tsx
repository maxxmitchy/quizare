import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ArrowUpRight, CheckCircle2, Clock3, Flame, Play, ShieldCheck, Sparkles, Trophy, Users } from 'lucide-react';
import { formatMinorCurrency } from '../config/brand';
import { calculateFeeBreakdown } from '../domain/payments';
import { useQuizare } from '../services/QuizareContext';
import type { Quiz } from '../types/domain';

const getPool = (quiz: Quiz) => quiz.entryFeeMinor > 0 && quiz.registeredCount > 0
  ? calculateFeeBreakdown(quiz.entryFeeMinor, quiz.currency).netPrizeContributionMinor * quiz.registeredCount
  : 0;

const ChallengeArt: React.FC<{ quiz?: Quiz }> = ({ quiz }) => {
  if (quiz?.coverImage) {
    return <img src={quiz.coverImage} alt="" className="absolute inset-0 h-full w-full object-cover" referrerPolicy="no-referrer" />;
  }
  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden bg-[#172D29]">
      <div className="absolute -right-16 -top-28 h-[26rem] w-[26rem] rounded-full border border-white/10" />
      <div className="absolute -right-4 -top-16 h-[20rem] w-[20rem] rounded-full border border-white/10" />
      <div className="absolute right-16 top-12 h-44 w-44 rounded-full border border-[#F3B76B]/25" />
      <div className="absolute -bottom-28 left-1/3 h-72 w-72 rounded-full bg-[#F3B76B]/20 blur-3xl" />
      <div className="absolute right-[18%] top-[18%] rotate-12 text-[11rem] font-black leading-none text-white/[0.035]">Q</div>
      <Trophy className="absolute bottom-8 right-8 h-20 w-20 text-[#F3B76B]/70" strokeWidth={1} />
    </div>
  );
};

const HomeChallengeCard: React.FC<{ quiz: Quiz; onOpen: () => void }> = ({ quiz, onOpen }) => {
  const pool = getPool(quiz);
  const live = quiz.status === 'LIVE';
  return (
    <button type="button" onClick={onOpen} className="group flex w-full items-center gap-4 rounded-2xl border border-[#172D29]/10 bg-white p-3 text-left transition hover:-translate-y-0.5 hover:border-[#B7834B]/50 hover:shadow-xl hover:shadow-[#172D29]/[0.06] dark:border-white/10 dark:bg-[#111713] sm:gap-5 sm:p-4">
      <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-[#172D29] sm:h-28 sm:w-28">
        <ChallengeArt quiz={quiz} />
        <span className="absolute bottom-2 left-2 rounded-md bg-black/45 px-2 py-1 text-[8px] font-black uppercase tracking-wider text-white">{live ? 'Live' : quiz.difficulty}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 text-[9px] font-bold uppercase tracking-[0.13em] text-[#9A672F] dark:text-[#F3B76B]">
          <span>{quiz.categoryName}</span>
          {quiz.reviewerApproved && quiz.moderatorApproved && <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400"><ShieldCheck className="h-3 w-3" />Verified</span>}
        </div>
        <h3 className="mt-2 line-clamp-2 font-display text-base font-bold leading-tight text-[#172D29] dark:text-white sm:text-lg">{quiz.title}</h3>
        <p className="mt-1.5 text-[10px] text-neutral-500 dark:text-neutral-400">{quiz.questionCount} questions <span className="px-1">·</span> {quiz.questionTimerSeconds}s each <span className="px-1">·</span> {quiz.registeredCount.toLocaleString()} joined</p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-[#172D29] dark:text-white">{pool > 0 ? formatMinorCurrency(pool, quiz.currency) + ' pool' : quiz.entryFeeMinor === 0 ? 'Free entry' : formatMinorCurrency(quiz.entryFeeMinor, quiz.currency) + ' entry'}</span>
          <span className={'inline-flex items-center gap-1 text-[10px] font-extrabold ' + (live ? 'text-red-600 dark:text-red-400' : 'text-[#8A592A] dark:text-[#F3B76B]')}>{live ? 'ENTER ARENA' : 'VIEW CHALLENGE'} <ArrowUpRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" /></span>
        </div>
      </div>
    </button>
  );
};



const RotatingChallengePreview: React.FC<{
  quizzes: Quiz[];
  categories: { id: string; name: string }[];
  onOpen: (quizId: string) => void;
  onBrowse: () => void;
  compact?: boolean;
}> = ({ quizzes, categories, onOpen, onBrowse, compact = false }) => {
  const slideCount = quizzes.length || categories.length;
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    setActiveIndex(0);
  }, [quizzes.length, categories.length]);

  useEffect(() => {
    if (slideCount < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const interval = window.setInterval(() => {
      setActiveIndex((current) => (current + 1) % slideCount);
    }, 7000);
    return () => window.clearInterval(interval);
  }, [slideCount]);

  const quiz = quizzes.length ? quizzes[activeIndex % quizzes.length] : null;
  const category = !quiz && categories.length ? categories[activeIndex % categories.length] : null;
  const isJoinable = quiz?.status === 'REGISTRATION_OPEN' && quiz.reviewerApproved && quiz.moderatorApproved;
  const isLive = quiz?.status === 'LIVE';

  return (
    <div className={'relative overflow-hidden rounded-[1.4rem] border border-white/15 bg-[#10211C] ' + (compact ? 'min-h-[210px] p-5 sm:p-6' : 'min-h-[330px] p-6 sm:p-8')}>
      <div key={quiz?.id ?? category?.id ?? 'empty'} className="quizare-page-turn relative flex h-full min-h-[inherit] flex-col justify-between">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[9px] font-black uppercase tracking-[0.17em] text-[#F3B76B]"><Sparkles className="h-4 w-4" />{quiz ? 'Challenge preview' : category ? 'Discipline spotlight' : 'The knowledge arena'}</div>
          <span className="rounded-full bg-white/10 px-2.5 py-1 text-[8px] font-bold uppercase tracking-wider text-white/70">{quiz ? (isLive ? 'Live now' : isJoinable ? 'Registration open' : quiz.status.replace(/_/g, ' ')) : category ? 'Explore discipline' : 'Explore QUIZARE'}</span>
        </div>
        {quiz ? (
          <button type="button" onClick={() => onOpen(quiz.id)} className="mt-7 block w-full text-left">
            <p className="text-[9px] font-bold uppercase tracking-[0.15em] text-[#F3B76B]">{quiz.categoryName} · {quiz.difficulty.toLowerCase()}</p>
            <h2 className="mt-2 max-w-xl break-words font-display text-2xl font-extrabold leading-tight text-white sm:text-3xl">{quiz.title}</h2>
            <p className="mt-2 line-clamp-2 max-w-xl text-xs leading-5 text-white/65">{quiz.description || 'A focused knowledge challenge. Explore the competition details and see what is involved.'}</p>
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[10px] text-white/65">
              <span>{quiz.questionCount} questions</span><span>{quiz.registeredCount.toLocaleString()} joined</span><span>{quiz.entryFeeMinor === 0 ? 'Free entry' : formatMinorCurrency(quiz.entryFeeMinor, quiz.currency) + ' entry'}</span>
            </div>
          </button>
        ) : category ? (
          <div className="mt-7">
            <p className="text-[9px] font-bold uppercase tracking-[0.15em] text-[#F3B76B]">A world of knowledge to explore</p>
            <h2 className="mt-2 max-w-xl break-words font-display text-2xl font-extrabold leading-tight text-white sm:text-3xl">{category.name}</h2>
            <p className="mt-2 max-w-xl text-xs leading-5 text-white/65">Discover challenges, test what you know, and find your next competition in this discipline.</p>
          </div>
        ) : (
          <div className="mt-7">
            <h2 className="font-display text-2xl font-extrabold text-white">Your next challenge starts here.</h2>
            <p className="mt-2 text-xs leading-5 text-white/65">New competitions will appear here as soon as they are ready to be shared.</p>
          </div>
        )}
        <div className="mt-6 flex items-center justify-between gap-3">
          <button type="button" onClick={quiz ? () => onOpen(quiz.id) : onBrowse} className="inline-flex items-center gap-2 rounded-xl bg-[#F3B76B] px-4 py-3 text-xs font-extrabold text-[#172D29] transition hover:bg-[#F8C987]">{quiz ? (isLive ? 'Enter arena' : isJoinable ? 'Join challenge' : 'View challenge') : 'Browse challenges'} <ArrowUpRight className="h-4 w-4" /></button>
          {slideCount > 1 && <div className="flex items-center gap-1.5" aria-label={`Preview ${activeIndex + 1} of ${slideCount}`}>{Array.from({ length: slideCount }).slice(0, 5).map((_, index) => <span key={index} className={'h-1.5 rounded-full transition-all ' + (index === activeIndex % slideCount ? 'w-5 bg-[#F3B76B]' : 'w-1.5 bg-white/30')} />)}</div>}
        </div>
      </div>
    </div>
  );
};

export const HomeView: React.FC = () => {
  const { quizzes, categories, leaderboardsByQuiz, navigate, currentUser, setAuthModalOpen } = useQuizare();
  const publicQuizzes = useMemo(() => quizzes.filter((quiz) =>
    quiz.visibility === 'PUBLIC' &&
    !['DRAFT', 'SUSPENDED', 'SUBMITTED_FOR_REVIEW', 'REVIEW_IN_PROGRESS', 'CHANGES_REQUESTED', 'APPROVED', 'PUBLISHED'].includes(quiz.status)
  ), [quizzes]);
  const liveQuizzes = publicQuizzes.filter((quiz) => quiz.status === 'LIVE');
  const openQuizzes = publicQuizzes.filter((quiz) => quiz.status === 'REGISTRATION_OPEN' && quiz.reviewerApproved && quiz.moderatorApproved);
  const previewQuizzes = [...publicQuizzes].sort((a, b) => {
    const priority = (quiz: Quiz) => quiz.status === 'LIVE' ? 0 : quiz.status === 'REGISTRATION_OPEN' && quiz.reviewerApproved && quiz.moderatorApproved ? 1 : quiz.status === 'PUBLISHED' || quiz.status === 'APPROVED' ? 2 : 3;
    return priority(a) - priority(b) || b.updatedAtMs - a.updatedAtMs;
  });
  const featured = liveQuizzes[0] ?? openQuizzes[0] ?? previewQuizzes[0] ?? null;
  const challenges = [...liveQuizzes, ...openQuizzes].filter((quiz, index, rows) => rows.findIndex((item) => item.id === quiz.id) === index && quiz.id !== featured?.id).slice(0, 4);
  const challengePreviews = previewQuizzes.filter((quiz) => quiz.id !== featured?.id).slice(0, 5);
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
    <main className="min-h-screen overflow-hidden bg-[#F7F7F3] text-[#172D29] dark:bg-[#0B100E] dark:text-[#F4F1E9]">
      <section className="relative isolate overflow-hidden bg-[#172D29] text-white">
        <div className="absolute inset-0 opacity-70"><ChallengeArt quiz={featured ?? undefined} /></div>
        <div className="absolute inset-0 bg-gradient-to-r from-[#10211C] via-[#10211C]/95 to-[#10211C]/55" />
        <div className="relative mx-auto grid min-h-[570px] max-w-[1240px] items-center gap-10 px-5 py-16 sm:px-8 lg:min-h-[610px] lg:grid-cols-[1.08fr_0.92fr] lg:px-10 lg:py-20">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#F3B76B]/35 bg-[#F3B76B]/10 px-3 py-1.5 text-[9px] font-black uppercase tracking-[0.2em] text-[#F3B76B]"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#F3B76B]" />The knowledge arena</div>
            <h1 className="mt-7 max-w-2xl font-display text-5xl font-extrabold leading-[0.98] tracking-[-0.055em] sm:text-6xl lg:text-[5.2rem]">Know more.<br /><span className="text-[#F3B76B]">Play sharper.</span><br />Rise higher.</h1>
            <p className="mt-6 max-w-lg text-sm leading-7 text-white/65 sm:text-base">Step into timed knowledge challenges. Test what you know, compete on verified results, and earn your place on the leaderboard.</p>
            <div className="mt-9 flex flex-wrap gap-3">
              <button type="button" onClick={() => navigate('discover')} className="inline-flex h-13 items-center gap-3 rounded-xl bg-[#F3B76B] px-6 text-sm font-extrabold text-[#172D29] shadow-lg shadow-black/20 transition hover:-translate-y-0.5 hover:bg-[#F8C987]"><Play className="h-4 w-4 fill-current" />Explore challenges <ArrowRight className="h-4 w-4" /></button>
              <button type="button" onClick={() => currentUser ? navigate('dashboard') : setAuthModalOpen(true)} className="inline-flex h-13 items-center rounded-xl border border-white/20 px-5 text-sm font-bold text-white transition hover:bg-white/10">{currentUser ? 'My game hub' : 'Join QUIZARE'}</button>
            </div>
            <div className="mt-12 flex flex-wrap gap-x-8 gap-y-3 border-t border-white/10 pt-5">
              <div><p className="font-display text-2xl font-extrabold tabular-nums">{liveCount}</p><p className="mt-0.5 text-[9px] font-bold uppercase tracking-[0.16em] text-white/45">Live now</p></div>
              <div><p className="font-display text-2xl font-extrabold tabular-nums">{openCount}</p><p className="mt-0.5 text-[9px] font-bold uppercase tracking-[0.16em] text-white/45">Open to join</p></div>
              <div><p className="font-display text-2xl font-extrabold tabular-nums">{approvedCategories.length}</p><p className="mt-0.5 text-[9px] font-bold uppercase tracking-[0.16em] text-white/45">Disciplines</p></div>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-[480px] lg:ml-auto">
            <div className="absolute -inset-5 rounded-[2rem] border border-[#F3B76B]/15 rotate-3" />
            <div className="relative overflow-hidden rounded-[1.8rem] border border-white/15 bg-[#0D1B17]/85 p-4 shadow-2xl shadow-black/40 backdrop-blur-md sm:p-5">
              <div className="flex items-center justify-between border-b border-white/10 pb-4"><div className="flex items-center gap-2 text-[9px] font-black uppercase tracking-[0.17em] text-[#F3B76B]"><Flame className="h-4 w-4" /> {featured?.status === 'LIVE' ? 'Live arena' : 'Featured match'}</div><span className="rounded-full bg-white/10 px-2.5 py-1 text-[8px] font-bold uppercase tracking-wider text-white/65">{featured ? featured.status.replace(/_/g, ' ') : 'Awaiting next match'}</span></div>
              {featured ? (
                <button type="button" onClick={() => navigate('quiz-details', featured.id)} className="block w-full text-left">
                  <div className="relative mt-4 h-44 overflow-hidden rounded-xl bg-[#172D29]"><ChallengeArt quiz={featured} /><div className="absolute inset-0 bg-gradient-to-t from-[#0D1B17]/95 via-transparent to-transparent" /><div className="absolute bottom-3 left-4 right-4"><p className="text-[9px] font-bold uppercase tracking-[0.15em] text-[#F3B76B]">{featured.categoryName} · {featured.difficulty.toLowerCase()}</p><h2 className="mt-1 font-display text-xl font-bold leading-tight">{featured.title}</h2></div></div>
                  <div className="mt-4 grid grid-cols-3 gap-2 text-center"><div className="rounded-lg bg-white/[0.06] p-3"><p className="font-display text-lg font-extrabold">{featured.questionCount}</p><p className="text-[8px] uppercase tracking-wider text-white/45">Questions</p></div><div className="rounded-lg bg-white/[0.06] p-3"><p className="font-display text-lg font-extrabold">{featured.questionTimerSeconds}s</p><p className="text-[8px] uppercase tracking-wider text-white/45">Per turn</p></div><div className="rounded-lg bg-white/[0.06] p-3"><p className="font-display text-lg font-extrabold">{featured.registeredCount}</p><p className="text-[8px] uppercase tracking-wider text-white/45">Players</p></div></div>
                  <div className="mt-4 flex items-center justify-between rounded-xl bg-[#F3B76B] px-4 py-3 text-xs font-extrabold text-[#172D29]"><span>{featured.status === 'LIVE' ? 'Enter the arena' : 'Challenge briefing'}</span><ArrowUpRight className="h-4 w-4" /></div>
                </button>
              ) : (
                <RotatingChallengePreview quizzes={previewQuizzes} categories={approvedCategories} onOpen={(quizId) => navigate('quiz-details', quizId)} onBrowse={() => navigate('discover')} />
              )}
            </div>
            <div className="absolute -bottom-6 -left-5 hidden items-center gap-3 rounded-xl border border-white/10 bg-[#203C33] px-4 py-3 shadow-xl sm:flex"><div className="grid h-9 w-9 place-items-center rounded-lg bg-[#F3B76B]/15 text-[#F3B76B]"><Clock3 className="h-4 w-4" /></div><div><p className="text-[10px] font-bold text-white">Beat the clock</p><p className="text-[9px] text-white/45">Every second counts</p></div></div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1240px] space-y-10 px-5 py-16 sm:px-8 lg:px-10 lg:py-20">
        <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-[9px] font-black uppercase tracking-[0.2em] text-[#9A672F] dark:text-[#F3B76B]">Choose your arena</p><h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Challenges worth showing up for.</h2></div><button type="button" onClick={() => navigate('discover')} className="inline-flex items-center gap-2 text-xs font-extrabold text-[#8A592A] hover:gap-3 dark:text-[#F3B76B]">All challenges <ArrowRight className="h-4 w-4" /></button></div>
        {challenges.length ? <div className="grid gap-3 lg:grid-cols-2">{challenges.map((quiz) => <HomeChallengeCard key={quiz.id} quiz={quiz} onOpen={() => navigate('quiz-details', quiz.id)} />)}</div> : <RotatingChallengePreview quizzes={challengePreviews} categories={approvedCategories} onOpen={(quizId) => navigate('quiz-details', quizId)} onBrowse={() => navigate('discover')} compact />}
      </section>

      <section className="border-y border-[#172D29]/10 bg-[#EDEFE7] dark:border-white/10 dark:bg-[#111713]">
        <div className="mx-auto grid max-w-[1240px] gap-10 px-5 py-14 sm:px-8 lg:grid-cols-[0.85fr_1.15fr] lg:px-10 lg:py-16">
          <div><p className="text-[9px] font-black uppercase tracking-[0.2em] text-[#9A672F] dark:text-[#F3B76B]">How the game works</p><h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight">One arena.<br />Every question counts.</h2><p className="mt-4 max-w-sm text-xs leading-6 text-neutral-600 dark:text-neutral-400">A focused competition loop built around quick decisions, fair play and verified outcomes.</p></div>
          <div className="grid gap-3 sm:grid-cols-4">
            {[{n:'01',title:'Discover',desc:'Find a challenge'},{n:'02',title:'Join',desc:'Claim your place'},{n:'03',title:'Play',desc:'Beat the clock'},{n:'04',title:'Climb',desc:'Earn your rank'}].map((step) => <div key={step.n} className="rounded-xl border border-[#172D29]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0B100E]"><p className="font-mono text-[10px] font-bold text-[#B7834B]">{step.n}</p><h3 className="mt-6 font-display text-base font-extrabold">{step.title}</h3><p className="mt-1 text-[10px] text-neutral-500">{step.desc}</p></div>)}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1240px] px-5 py-16 sm:px-8 lg:px-10">
        <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-[9px] font-black uppercase tracking-[0.2em] text-[#9A672F] dark:text-[#F3B76B]">Knowledge has no single lane</p><h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight">Choose your discipline.</h2></div><span className="text-[10px] text-neutral-500">{approvedCategories.length} available</span></div>
        <div className="mt-6 flex flex-wrap gap-2">{approvedCategories.slice(0, 12).map((category) => <span key={category.id} className="rounded-full border border-[#172D29]/15 bg-white px-4 py-2.5 text-xs font-bold dark:border-white/10 dark:bg-[#111713]">{category.name}</span>)}</div>
      </section>

      <section className="bg-[#172D29] text-white">
        <div className="mx-auto grid max-w-[1240px] gap-8 px-5 py-14 sm:px-8 lg:grid-cols-[1fr_1fr] lg:px-10 lg:py-16">
          <div><p className="text-[9px] font-black uppercase tracking-[0.2em] text-[#F3B76B]">The leaderboard</p><h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight">Earn your place.</h2>{latestFinalizedQuiz && <p className="mt-2 text-[10px] font-semibold text-[#F3B76B]">{latestFinalizedQuiz.title}</p>}<p className="mt-3 max-w-sm text-xs leading-6 text-white/55">Only verified results from a finalized competition appear here. Each position is official.</p><button type="button" onClick={() => navigate('results')} className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#F3B76B] px-4 py-2.5 text-xs font-extrabold text-[#172D29]">View rankings <ArrowRight className="h-4 w-4" /></button></div>
          <div className="space-y-2">
            {rankingRows.length ? rankingRows.map((row, index) => <div key={row.userId} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.05] px-4 py-3"><span className="grid h-9 w-9 place-items-center rounded-lg bg-[#F3B76B]/15 font-display text-sm font-extrabold text-[#F3B76B]">#{row.rank}</span><div className="min-w-0 flex-1"><p className="truncate text-xs font-bold">{row.userName}</p><p className="truncate text-[9px] text-white/45">{row.handle ? `@${row.handle}` : 'Verified player'}</p></div><span className="text-xs font-extrabold tabular-nums">{row.score} pts</span></div>) : <div className="flex min-h-32 items-center justify-center rounded-xl border border-dashed border-white/15 px-5 text-center text-xs text-white/45"><Users className="mr-2 h-4 w-4 shrink-0 text-[#F3B76B]" />Verified rankings will appear after results are finalized.</div>}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1240px] px-5 py-16 text-center sm:px-8 lg:px-10"><CheckCircle2 className="mx-auto h-7 w-7 text-[#B7834B]" /><h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight">Ready to test your edge?</h2><p className="mx-auto mt-3 max-w-md text-xs leading-6 text-neutral-500">Your next challenge is one click away.</p><button type="button" onClick={() => navigate('discover')} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#172D29] px-6 py-3 text-xs font-extrabold text-white transition hover:bg-[#294A41] dark:bg-[#F3B76B] dark:text-[#172D29]">Enter the arena <ArrowRight className="h-4 w-4" /></button></section>
    </main>
  );
};
