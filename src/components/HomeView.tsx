import React, { useMemo } from 'react';
import { ArrowRight, ArrowUpRight, BookOpen, BriefcaseBusiness, CheckCircle2, Clock3, Play, ShieldCheck, Sparkles, Trophy, Users } from 'lucide-react';
import { useQuizare } from '../services/QuizareContext';
import { formatMinorCurrency } from '../config/brand';
import type { Quiz } from '../types/domain';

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
      <div className="absolute right-[18%] top-[18%] rotate-12 text-[11rem] font-bold leading-none text-white/[0.035]">Q</div>
      <Trophy className="absolute bottom-8 right-8 h-20 w-20 text-[#F3B76B]/70" strokeWidth={1} />
    </div>
  );
};

const getRewardChallengeStatusLabel = (quiz?: Quiz | null): string | null => {
  if (quiz?.challengeType !== 'REWARD') return null;
  switch (quiz.rewardChallenge?.status) {
    case 'LIVE': return quiz.status !== 'SUSPENDED' && Date.now() > Number(quiz.rewardChallenge?.endsAtMs ?? 0) ? 'Window closed · expiry review' : null;
    case 'AWAITING_FUNDING': return quiz.rewardChallenge?.fundingStatus === 'FAILED' ? 'Funding attention' : 'Funding pending';
    case 'WINNER_PENDING_VERIFICATION': return 'Winner verification';
    case 'AWARDED': return 'Winner verified · payout pending';
    case 'PAID': return 'Reward paid';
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
    <button type="button" onClick={onOpen} className="group flex w-full items-center gap-4 rounded-2xl border border-[#172D29]/10 bg-white p-3 text-left transition hover:-translate-y-0.5 hover:border-[#B7834B]/50 hover:shadow-xl hover:shadow-[#172D29]/[0.06] dark:border-white/10 dark:bg-[#111713] sm:gap-5 sm:p-4">
      <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-[#172D29] sm:h-28 sm:w-28">
        <ChallengeArt quiz={quiz} />
        <span className="absolute bottom-2 left-2 whitespace-nowrap rounded-md bg-black/45 px-2 py-1 text-[8px] font-bold uppercase tracking-wider text-white">{live ? 'Live' : rewardStatusLabel ?? quiz.difficulty}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 type-eyebrow text-[#9A672F] dark:text-[#F3B76B]">
          <span>{quiz.categoryName}</span>
          {quiz.reviewerApproved && quiz.moderatorApproved && <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400"><ShieldCheck className="h-3 w-3" />Verified</span>}
        </div>
        <h3 className="mt-2 line-clamp-2 type-card-title text-[#172D29] dark:text-white sm:text-lg">{quiz.title}</h3>
        <p className="mt-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">{quiz.questionCount} questions <span className="px-1">·</span> {quiz.questionTimerSeconds}s each <span className="px-1">·</span> {quiz.registeredCount.toLocaleString()} joined</p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#172D29] dark:text-white">{quiz.challengeType === 'REWARD' && quiz.rewardChallenge ? `Full reward ${formatMinorCurrency(quiz.rewardChallenge.amountMinor, quiz.rewardChallenge.currency)}` : quiz.entryFeeMinor === 0 ? 'Free participation' : 'Paid entry unavailable'}{rewardStatusLabel ? ' · ' + rewardStatusLabel : ''}</span>
          <span className={'inline-flex items-center gap-1 text-[11px] font-bold ' + (live ? 'text-red-600 dark:text-red-400' : 'text-[#8A592A] dark:text-[#F3B76B]')}>{live ? 'ENTER CHALLENGE' : 'VIEW CHALLENGE'} <ArrowUpRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" /></span>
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
  const isJoinable = quiz?.status === 'REGISTRATION_OPEN' && quiz.reviewerApproved && quiz.moderatorApproved && (quiz.challengeType !== 'REWARD' || (['LIVE', 'WINNER_PENDING_VERIFICATION'].includes(String(quiz.rewardChallenge?.status)) && Date.now() <= Number(quiz.rewardChallenge?.endsAtMs ?? 0)));
  const isLive = quiz?.status === 'LIVE' && (quiz.challengeType !== 'REWARD' || (['LIVE', 'WINNER_PENDING_VERIFICATION'].includes(String(quiz.rewardChallenge?.status)) && Date.now() <= Number(quiz.rewardChallenge?.endsAtMs ?? 0)));
  const rewardStatusLabel = getRewardChallengeStatusLabel(quiz);

  return (
    <div className={'relative flex flex-col justify-between overflow-hidden rounded-[1.4rem] border border-white/15 bg-[#10211C] ' + (compact ? 'min-h-[210px] p-5 sm:p-6' : 'min-h-[330px] p-6 sm:p-8')}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[0.12em] text-[#F3B76B]"><Sparkles className="h-3.5 w-3.5" />{quiz ? 'Featured challenge' : 'Challenge preview'}</div>
        <span className="rounded-full bg-white/10 px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.1em] text-white/70">{quiz ? (isLive ? 'Live now' : isJoinable ? 'Registration open' : rewardStatusLabel ?? quiz.status.replace(/_/g, ' ')) : 'Coming soon'}</span>
      </div>
      {quiz ? (
        <button type="button" onClick={() => onOpen(quiz.id)} className="mt-7 block w-full text-left">
          <p className="type-eyebrow text-[#F3B76B]">{quiz.categoryName} · {quiz.difficulty.toLowerCase()}</p>
          <h2 className="mt-2 max-w-xl break-words font-display text-xl font-semibold leading-tight text-white sm:text-2xl">{quiz.title}</h2>
          <p className="mt-2 line-clamp-2 max-w-xl text-xs leading-5 text-white/65">{quiz.description || 'A focused professional knowledge challenge. Explore the details and take part.'}</p>
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-white/65">
            <span>{quiz.questionCount} questions</span><span>{quiz.registeredCount.toLocaleString()} joined</span><span>{quiz.challengeType === 'REWARD' && quiz.rewardChallenge ? `Full reward ${formatMinorCurrency(quiz.rewardChallenge.amountMinor, quiz.rewardChallenge.currency)}` : quiz.entryFeeMinor === 0 ? 'Free participation' : 'Paid entry unavailable'}</span>
          </div>
        </button>
      ) : (
        <div className="mt-7">
          <h2 className="font-display text-2xl font-bold text-white">The next challenge is taking shape.</h2>
          <p className="mt-2 text-xs leading-5 text-white/65">New knowledge challenges will appear here when they are ready for participation.</p>
        </div>
      )}
      <div className="mt-6 flex items-center justify-between gap-3">
        <button type="button" onClick={quiz ? () => onOpen(quiz.id) : onBrowse} className="inline-flex items-center gap-2 rounded-xl bg-[#F3B76B] px-4 py-3 text-xs font-bold text-[#172D29] transition hover:bg-[#F8C987]">{quiz ? (isLive ? 'Enter challenge' : isJoinable ? 'Join challenge' : 'View challenge') : 'Explore challenges'} <ArrowUpRight className="h-4 w-4" /></button>
      </div>
    </div>
  );
};

export const HomeView: React.FC = () => {
  const { quizzes, categories, leaderboardsByQuiz, navigate, currentUser, setAuthModalOpen } = useQuizare();
  const publicQuizzes = useMemo(() => quizzes.filter((quiz) =>
    quiz.visibility === 'PUBLIC' && (
      !['DRAFT', 'SUSPENDED', 'SUBMITTED_FOR_REVIEW', 'REVIEW_IN_PROGRESS', 'CHANGES_REQUESTED', 'APPROVED', 'PUBLISHED'].includes(quiz.status) ||
      (quiz.status === 'APPROVED' && quiz.challengeType === 'REWARD' && quiz.rewardChallenge?.status === 'AWAITING_FUNDING' && quiz.rewardChallenge.fundingStatus !== 'VERIFIED')
    )
  ), [quizzes]);
  const liveQuizzes = publicQuizzes.filter((quiz) => quiz.status === 'LIVE');
  const openQuizzes = publicQuizzes.filter((quiz) => quiz.status === 'REGISTRATION_OPEN' && quiz.reviewerApproved && quiz.moderatorApproved);
  const previewQuizzes = [...publicQuizzes].sort((a, b) => {
    const priority = (quiz: Quiz) => quiz.status === 'LIVE' ? 0 : quiz.status === 'REGISTRATION_OPEN' && quiz.reviewerApproved && quiz.moderatorApproved ? 1 : quiz.status === 'PUBLISHED' || quiz.status === 'APPROVED' ? 2 : 3;
    return priority(a) - priority(b) || b.updatedAtMs - a.updatedAtMs;
  });
  const featured = publicQuizzes.find((quiz) => quiz.featuredOnHome && quiz.reviewerApproved && quiz.moderatorApproved) ?? liveQuizzes[0] ?? openQuizzes[0] ?? previewQuizzes[0] ?? null;
  const pendingRewardQuizzes = publicQuizzes.filter((quiz) => quiz.challengeType === 'REWARD' && quiz.rewardChallenge?.status === 'AWAITING_FUNDING' && quiz.rewardChallenge.fundingStatus !== 'VERIFIED');
  const challenges = [...liveQuizzes, ...openQuizzes, ...pendingRewardQuizzes].filter((quiz, index, rows) => rows.findIndex((item) => item.id === quiz.id) === index && quiz.id !== featured?.id).slice(0, 4);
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
        <div className="relative mx-auto grid min-h-[570px] max-w-[1240px] items-center gap-10 px-5 pt-8 pb-12 sm:px-8 lg:min-h-[610px] lg:grid-cols-[1.08fr_0.92fr] lg:px-10 lg:pt-10 lg:pb-16">
          <div className="max-w-2xl">
            <h1 className="max-w-2xl font-display text-[1.75rem] font-semibold leading-[1.12] tracking-[-0.035em] sm:text-[1.875rem] lg:text-[2rem]">Where professional knowledge becomes <span className="text-[#F3B76B]">real-world progress.</span></h1>
            <p className="mt-5 max-w-lg text-[13px] leading-6 text-white/70 sm:text-sm">QUIZARE challenges meet UPSHIFT learning, practical work and personal coaching in one connected professional growth platform.</p>
            <div className="mt-9 flex flex-wrap gap-3">
              <button type="button" onClick={() => navigate('discover')} className="inline-flex h-13 items-center gap-3 rounded-xl bg-[#F3B76B] px-6 text-sm font-bold text-[#172D29] shadow-lg shadow-black/20 transition hover:-translate-y-0.5 hover:bg-[#F8C987]"><Play className="h-4 w-4 fill-current" />Explore challenges <ArrowRight className="h-4 w-4" /></button>
              <button type="button" onClick={() => currentUser ? navigate('dashboard') : setAuthModalOpen(true)} className="inline-flex h-13 items-center rounded-xl border border-white/20 px-5 text-sm font-bold text-white transition hover:bg-white/10">{currentUser ? 'My Activity' : 'Join QUIZARE'}</button>
            </div>
            <div className="mt-12 flex flex-wrap gap-x-8 gap-y-3 border-t border-white/10 pt-5">
              <div><p className="font-display text-2xl font-bold tabular-nums">{liveCount}</p><p className="mt-0.5 type-eyebrow text-white/45">Live now</p></div>
              <div><p className="font-display text-2xl font-bold tabular-nums">{openCount}</p><p className="mt-0.5 type-eyebrow text-white/45">Open to join</p></div>
              <div><p className="font-display text-2xl font-bold tabular-nums">{approvedCategories.length}</p><p className="mt-0.5 type-eyebrow text-white/45">Knowledge areas</p></div>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-[480px] lg:ml-auto">
            <div className="absolute -inset-5 rounded-[2rem] border border-[#F3B76B]/15 rotate-3" />
            <div className="relative overflow-hidden rounded-[1.8rem] border border-white/15 bg-[#0D1B17] p-4 shadow-2xl shadow-black/40 sm:p-5">
              <FeaturedQuizCard quiz={featured} onOpen={(quizId) => navigate('quiz-details', quizId)} onBrowse={() => navigate('discover')} />
            </div>
            <div className="absolute -bottom-6 -left-5 hidden items-center gap-3 rounded-xl border border-white/10 bg-[#203C33] px-4 py-3 shadow-xl sm:flex"><div className="grid h-9 w-9 place-items-center rounded-lg bg-[#F3B76B]/15 text-[#F3B76B]"><Clock3 className="h-4 w-4" /></div><div><p className="text-[11px] font-bold text-white">Focused participation</p><p className="text-[11px] text-white/45">One question at a time</p></div></div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1240px] space-y-10 px-5 py-16 sm:px-8 lg:px-10 lg:py-20">
        <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="type-eyebrow text-[#9A672F] dark:text-[#F3B76B]">Explore professional knowledge</p><h2 className="mt-2 type-section-title">Knowledge worth engaging with.</h2></div><button type="button" onClick={() => navigate('discover')} className="inline-flex items-center gap-2 text-xs font-bold text-[#8A592A] hover:gap-3 dark:text-[#F3B76B]">Explore all <ArrowRight className="h-4 w-4" /></button></div>
        {challenges.length ? <div className="grid gap-3 lg:grid-cols-2">{challenges.map((quiz) => <HomeChallengeCard key={quiz.id} quiz={quiz} onOpen={() => navigate('quiz-details', quiz.id)} />)}</div> : <FeaturedQuizCard quiz={null} onOpen={(quizId) => navigate('quiz-details', quizId)} onBrowse={() => navigate('discover')} compact />}
      </section>

      <section className="border-y border-[#172D29]/10 bg-[#EDEFE7] dark:border-white/10 dark:bg-[#111713]">
        <div className="mx-auto max-w-[1240px] px-5 py-14 sm:px-8 lg:px-10 lg:py-16">
          <div className="max-w-2xl">
            <p className="type-eyebrow text-[#9A672F] dark:text-[#F3B76B]">One connected platform · QUIZARE × UPSHIFT</p>
            <h2 className="mt-2 type-section-title">From what you know to what you can achieve.</h2>
            <p className="mt-3 text-xs leading-6 text-neutral-600 dark:text-neutral-400">Test your knowledge, strengthen your capabilities, create work you can show and get help deciding what to do next. Your progress connects across the experience.</p>
          </div>
          <div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { title: 'Challenges', eyebrow: 'QUIZARE', desc: 'Put professional knowledge to the test and build a record of verified participation.', icon: Trophy, action: () => navigate('discover') },
              { title: 'Learn', eyebrow: 'UPSHIFT', desc: 'Build practical capabilities with focused courses linked to your goals.', icon: BookOpen, action: () => navigate('learn') },
              { title: 'Build', eyebrow: 'UPSHIFT', desc: 'Turn your expertise into useful projects, tangible deliverables and evidence.', icon: BriefcaseBusiness, action: () => navigate('build') },
              { title: 'Coach', eyebrow: 'UPSHIFT', desc: 'Think through decisions, plan your next steps and keep moving forward.', icon: Sparkles, action: () => navigate('coach') },
            ].map((item) => <button key={item.title} type="button" onClick={item.action} className="group rounded-xl border border-[#172D29]/10 bg-white p-4 text-left transition hover:-translate-y-0.5 hover:border-[#B7834B]/50 hover:shadow-lg dark:border-white/10 dark:bg-[#0B100E]">
              <div className="flex items-center justify-between"><item.icon className="h-5 w-5 text-[#9A672F] dark:text-[#F3B76B]" /><span className="text-[9px] font-semibold uppercase tracking-[0.12em] text-neutral-400">{item.eyebrow}</span></div>
              <h3 className="mt-5 text-sm font-semibold text-[#172D29] dark:text-white">{item.title}</h3>
              <p className="mt-1.5 text-[11px] leading-5 text-neutral-500 dark:text-neutral-400">{item.desc}</p>
              <span className="mt-4 inline-flex items-center gap-1 text-[10px] font-semibold text-[#8A592A] group-hover:gap-2 dark:text-[#F3B76B]">Explore <ArrowUpRight className="h-3 w-3" /></span>
            </button>)}
          </div>
        </div>
      </section>

      <section className="border-y border-[#172D29]/10 bg-[#EDEFE7] dark:border-white/10 dark:bg-[#111713]">
        <div className="mx-auto grid max-w-[1240px] gap-10 px-5 py-14 sm:px-8 lg:grid-cols-[0.85fr_1.15fr] lg:px-10 lg:py-16">
          <div><p className="type-eyebrow text-[#9A672F] dark:text-[#F3B76B]">How participation works</p><h2 className="mt-2 type-section-title">Knowledge brings us together.</h2><p className="mt-4 max-w-sm text-xs leading-6 text-neutral-600 dark:text-neutral-400">Discover professional challenges, take part, learn from every experience and build a record of participation.</p></div>
          <div className="grid gap-3 sm:grid-cols-4">
            {[{n:'01',title:'Discover',desc:'Find a knowledge challenge'},{n:'02',title:'Join',desc:'Take your place'},{n:'03',title:'Participate',desc:'Put knowledge into action'},{n:'04',title:'Grow',desc:'Learn and build recognition'}].map((step) => <div key={step.n} className="rounded-xl border border-[#172D29]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0B100E]"><p className="font-mono text-[11px] font-bold text-[#B7834B]">{step.n}</p><h3 className="mt-6 font-display text-base font-bold">{step.title}</h3><p className="mt-1 text-[11px] text-neutral-500">{step.desc}</p></div>)}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1240px] px-5 py-16 sm:px-8 lg:px-10">
        <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="type-eyebrow text-[#9A672F] dark:text-[#F3B76B]">Explore your professional interests</p><h2 className="mt-2 type-section-title">Explore knowledge areas.</h2><p className="mt-2 max-w-xl text-xs leading-6 text-neutral-500 dark:text-neutral-400">Discover the knowledge areas represented on QUIZARE. We are starting with pharmacy and intend to welcome more professional communities over time.</p></div><span className="text-[11px] text-neutral-500">{approvedCategories.length} available</span></div>
        <div className="mt-6 flex flex-wrap gap-2">{approvedCategories.slice(0, 12).map((category) => <button key={category.id} type="button" onClick={() => { navigate('discover'); const params = new URLSearchParams(window.location.search); params.set('category', category.id); window.history.replaceState(window.history.state, '', `${window.location.pathname}?${params.toString()}`); }} className="rounded-full border border-[#172D29]/15 bg-white px-4 py-2.5 text-xs font-bold transition hover:border-[#B7834B]/60 hover:bg-[#F3B76B]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B7834B] dark:border-white/10 dark:bg-[#111713] dark:hover:bg-white/10">{category.name}</button>)}</div>
      </section>

      <section className="bg-[#172D29] text-white">
        <div className="mx-auto grid max-w-[1240px] gap-8 px-5 py-14 sm:px-8 lg:grid-cols-[1fr_1fr] lg:px-10 lg:py-16">
          <div><p className="type-eyebrow text-[#F3B76B]">Recognition and achievement</p><h2 className="mt-2 type-section-title">Let your knowledge speak.</h2>{latestFinalizedQuiz && <p className="mt-2 text-[11px] font-semibold text-[#F3B76B]">{latestFinalizedQuiz.title}</p>}<p className="mt-3 max-w-sm text-xs leading-6 text-white/55">Verified results from finalized challenges recognise achievement and fair participation.</p><button type="button" onClick={() => navigate('results')} className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#F3B76B] px-4 py-2.5 text-xs font-bold text-[#172D29]">View rankings <ArrowRight className="h-4 w-4" /></button></div>
          <div className="space-y-2">
            {rankingRows.length ? rankingRows.map((row, index) => <div key={row.userId} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.05] px-4 py-3"><span className="grid h-9 w-9 place-items-center rounded-lg bg-[#F3B76B]/15 font-display text-sm font-bold text-[#F3B76B]">#{row.rank}</span><div className="min-w-0 flex-1"><p className="truncate text-xs font-bold">{row.userName}</p><p className="truncate text-[11px] text-white/45">{row.handle ? `@${row.handle}` : 'Verified player'}</p></div><span className="text-xs font-bold tabular-nums">{row.score} pts</span></div>) : <div className="flex min-h-32 items-center justify-center rounded-xl border border-dashed border-white/15 px-5 text-center text-xs text-white/45"><Users className="mr-2 h-4 w-4 shrink-0 text-[#F3B76B]" />Verified rankings will appear after results are finalized.</div>}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1240px] px-5 py-16 text-center sm:px-8 lg:px-10"><CheckCircle2 className="mx-auto h-7 w-7 text-[#B7834B]" /><h2 className="mt-4 type-section-title">Ready to take part?</h2><p className="mx-auto mt-3 max-w-md text-xs leading-6 text-neutral-500">Join a growing professional knowledge community. Your next challenge is a good place to start.</p><button type="button" onClick={() => navigate('discover')} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#172D29] px-6 py-3 text-xs font-bold text-white transition hover:bg-[#294A41] dark:bg-[#F3B76B] dark:text-[#172D29]">Explore challenges <ArrowRight className="h-4 w-4" /></button></section>
    </main>
  );
};
