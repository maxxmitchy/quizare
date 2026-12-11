import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  Calendar,
  Trophy,
  User,
  Shield,
} from 'lucide-react';
import { formatMinorCurrency } from '../config/brand';
import { useQuizare } from '../services/QuizareContext';
import { fetchMyProgression, type ApiMyProgression } from '../services/quizareApi';

export const DashboardView: React.FC = () => {
  const {
    currentUser,
    isFirebaseAuthenticated,
    quizzes,
    registrations,
    refreshMyRegistrations,
    leaderboardsByQuiz,
    setAuthModalOpen,
    navigate,
  } = useQuizare();

  const [progression, setProgression] = useState<ApiMyProgression | null>(null);
  const [progressionLoading, setProgressionLoading] = useState(false);
  const [progressionError, setProgressionError] = useState('');
  const [registrationsLoading, setRegistrationsLoading] = useState(false);
  const [registrationsError, setRegistrationsError] = useState('');
  const [registrationsLoading, setRegistrationsLoading] = useState(false);
  const [registrationsError, setRegistrationsError] = useState('');

  useEffect(() => {
    let active = true;
    if (!currentUser || !isFirebaseAuthenticated) {
      setRegistrationsLoading(false);
      setRegistrationsError('');
      return () => { active = false; };
    }
    setRegistrationsLoading(true);
    setRegistrationsError('');
    void refreshMyRegistrations().catch((error: unknown) => {
      if (active) setRegistrationsError(error instanceof Error ? error.message : 'Unable to refresh your registrations.');
    }).finally(() => {
      if (active) setRegistrationsLoading(false);
    });
    return () => { active = false; };
  }, [currentUser?.uid, isFirebaseAuthenticated, refreshMyRegistrations]);

  useEffect(() => {
    let active = true;
    if (!currentUser || !isFirebaseAuthenticated) {
      setRegistrationsLoading(false);
      setRegistrationsError('');
      return () => { active = false; };
    }
    setRegistrationsLoading(true);
    setRegistrationsError('');
    void refreshMyRegistrations().catch((error: unknown) => {
      if (active) setRegistrationsError(error instanceof Error ? error.message : 'Unable to refresh your registrations.');
    }).finally(() => {
      if (active) setRegistrationsLoading(false);
    });
    return () => { active = false; };
  }, [currentUser?.uid, isFirebaseAuthenticated, refreshMyRegistrations]);

  useEffect(() => {
    let active = true;
    if (!currentUser || !isFirebaseAuthenticated) {
      setProgression(null);
      setProgressionLoading(false);
      setProgressionError('');
      return () => { active = false; };
    }
    setProgressionLoading(true);
    setProgressionError('');
    void fetchMyProgression().then((value) => {
      if (active) setProgression(value);
    }).catch((error: unknown) => {
      if (active) setProgressionError(error instanceof Error ? error.message : 'Unable to load progression.');
    }).finally(() => {
      if (active) setProgressionLoading(false);
    });
    return () => { active = false; };
  }, [currentUser?.uid, isFirebaseAuthenticated]);

  if (!currentUser) {
    return (
      <main className="mx-auto max-w-[900px] px-4 py-16 sm:px-6 text-center space-y-4">
        <h1 className="font-display text-xl font-semibold text-neutral-950 dark:text-white">
          Sign in to view your QUIZARE Dashboard
        </h1>
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          Follow your knowledge challenges, participation, verified results and achievements.
        </p>
        <button
          type="button"
          onClick={() => setAuthModalOpen(true)}
          className="rounded-lg bg-neutral-950 px-5 py-2.5 text-sm font-medium text-white dark:bg-white dark:text-neutral-950"
        >
          Sign in to continue
        </button>
      </main>
    );
  }

  const myRegistrations = registrations.filter((r) => r.userId === currentUser.uid);
  const registeredQuizzes = quizzes.filter((q) =>
    myRegistrations.some((r) => r.quizId === q.id)
  );
  const nextQuiz =
    registeredQuizzes.find((q) => q.status === 'REGISTRATION_OPEN') ||
    quizzes.find((q) => q.status === 'REGISTRATION_OPEN');


  const milestoneProgress = progression?.milestoneProgress ?? [];

  const completedEntries = Object.entries(leaderboardsByQuiz)
    .map(([quizId, rows]) => {
      const myRow = rows.find((r) => r.userId === currentUser.uid);
      const quiz = quizzes.find((q) => q.id === quizId);
      return myRow && quiz ? { quiz, row: myRow } : null;
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  return (
    <main className="mx-auto max-w-[1100px] space-y-5 bg-[#FBFAF6] px-4 py-5 dark:bg-transparent sm:px-6 sm:py-7">
      {/* Header & Admin Entry */}
      <div className="flex flex-col gap-5 overflow-hidden rounded-[26px] border border-[#172D29]/10 bg-[#172D29] px-5 py-5 text-white dark:border-[#F3B76B]/15 dark:bg-[#13241F] sm:flex-row sm:items-center sm:justify-between sm:px-7 sm:py-6">
        <div>
          <p className="type-eyebrow text-[#F3B76B]">YOUR QUIZARE ACTIVITY</p>
          <h1 className="mt-1.5 font-display text-xl font-semibold tracking-tight text-white sm:text-2xl">
            Welcome back, {currentUser.displayName}
          </h1>
          <p className="mt-1 text-xs text-white/60">@{currentUser.handle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => navigate('profile')} className="inline-flex items-center gap-1.5 rounded-xl bg-[#F3B76B] px-3.5 py-2.5 text-xs font-semibold text-[#172D29] hover:bg-[#f7c987]">
            <User className="h-3.5 w-3.5" />My Profile
          </button>

          {isFirebaseAuthenticated && (currentUser.roles.includes('ADMIN') || currentUser.roles.includes('MODERATOR')) && (
            <button
              type="button"
              onClick={() => navigate('admin')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-white/10"
            >
              <Shield className="h-3.5 w-3.5" />
              {currentUser.roles.includes('ADMIN') ? 'Admin Console' : 'Moderator Workspace'}
            </button>
          )}
        </div>
      </div>

      {registrationsLoading && <p role="status" className="text-xs text-neutral-500">Refreshing your registered challenges…</p>}
      {registrationsError && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-300"><span>Your registration list may be out of date. {registrationsError}</span><button type="button" onClick={() => { setRegistrationsError(''); setRegistrationsLoading(true); void refreshMyRegistrations().catch((error: unknown) => setRegistrationsError(error instanceof Error ? error.message : 'Unable to refresh registrations.')).finally(() => setRegistrationsLoading(false)); }} className="font-semibold underline">Retry</button></div>}

      {registrationsLoading && <p role="status" className="text-xs text-neutral-500">Refreshing your registered challenges…</p>}
      {registrationsError && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-300"><span>Your registration list may be out of date. {registrationsError}</span><button type="button" onClick={() => { setRegistrationsError(''); setRegistrationsLoading(true); void refreshMyRegistrations().catch((error: unknown) => setRegistrationsError(error instanceof Error ? error.message : 'Unable to refresh registrations.')).finally(() => setRegistrationsLoading(false)); }} className="font-semibold underline">Retry</button></div>}

      {/* Next Recommended Action */}
      {nextQuiz && (
        <section className="flex flex-col gap-4 rounded-2xl border border-[#F3B76B]/40 bg-[#F3B76B]/10 p-5 dark:border-[#F3B76B]/20 dark:bg-[#F3B76B]/[0.06] sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="space-y-1">
            <p className="type-eyebrow text-[#9A672B] dark:text-[#F3B76B]">
              {registeredQuizzes.some((r) => r.id === nextQuiz.id)
                ? 'Next Registered Challenge'
                : 'Suggested Next Step'}
            </p>
            <h2 className="font-display text-lg font-semibold text-neutral-950 dark:text-white">
              {nextQuiz.title}
            </h2>
            <p className="text-xs text-neutral-600 dark:text-neutral-300 tabular-nums">
              Starts {new Date(nextQuiz.startTimeMs).toLocaleString()} · {nextQuiz.questionCount} questions · {nextQuiz.questionTimerSeconds}s timer
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate('quiz-details', nextQuiz.id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-950 px-4 py-2.5 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
            >
              View Challenge
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>
      )}

      {isFirebaseAuthenticated && (
        <section className="rounded-2xl border border-neutral-200 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-[#111318] sm:px-5">
          {progressionLoading ? <p className="text-xs text-neutral-500">Loading progress…</p> : progressionError ? <p role="status" className="text-xs text-amber-700 dark:text-amber-300">Progress temporarily unavailable.</p> : progression?.enabled ? (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <div><span className="text-[11px] uppercase tracking-wider text-neutral-500">Level</span><strong className="ml-2 text-sm text-[#172D29] dark:text-[#F3B76B]">{progression.level ? String(progression.level.level) + ' · ' + progression.level.title : '—'}</strong></div>
              <div><span className="text-[11px] uppercase tracking-wider text-neutral-500">Points</span><strong className="ml-2 font-display text-lg tabular-nums text-neutral-950 dark:text-white">{progression.totalPoints.toLocaleString()}</strong></div>
              <div className="min-w-[130px] flex-1"><div className="mb-1 flex justify-between text-[11px] text-neutral-400"><span>Next level</span><span>{progression.level?.pointsToNextLevel?.toLocaleString() ?? '—'} to go</span></div><div className="h-1.5 overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800"><div className="h-full rounded-full bg-[#F3B76B]" style={{ width: (progression.level?.progressPercent ?? 0) + '%' }} /></div></div>
              {milestoneProgress.some((item) => !item.earned) && (() => { const next = [...milestoneProgress].filter((item) => !item.earned).sort((a, b) => b.progressPercent - a.progressPercent)[0]; return next ? <div className="min-w-[145px]"><div className="mb-1 flex justify-between gap-2 text-[11px] text-neutral-400"><span className="truncate">{next.title}</span><span>{next.progressPercent}%</span></div><div className="h-1.5 overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800"><div className="h-full rounded-full bg-emerald-500" style={{ width: next.progressPercent + '%' }} /></div></div> : null; })()}
              {progression.ledger[0] && <div className="text-[11px] text-neutral-500"><span className="block uppercase tracking-wider">Latest points</span><strong className={Number(progression.ledger[0].pointsDelta) >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-red-600"}>{Number(progression.ledger[0].pointsDelta) > 0 ? "+" : ""}{Number(progression.ledger[0].pointsDelta).toLocaleString()} pts</strong></div>}
              <button type="button" onClick={() => navigate('profile')} className="text-[11px] font-semibold text-[#8A592A] hover:underline dark:text-[#F3B76B]">Participation record <ArrowRight className="ml-1 inline h-3 w-3" /></button>
            </div>
          ) : <div className="space-y-1.5"><p className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">Points and levels are not enabled in this environment.</p><p className="max-w-2xl text-xs leading-5 text-neutral-500 dark:text-neutral-400">No progression awards are being issued here yet. You can still take part in challenges and keep your verified participation history; this setting does not affect challenge results.</p></div>}
        </section>
      )}

      {/* Two-Column Activity */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#111318] space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-neutral-950 dark:text-white">
              Your participation
            </h2>
            <Calendar className="h-4 w-4 text-neutral-400" />
          </div>
          {registeredQuizzes.length === 0 ? (
            <p className="text-xs text-neutral-500">
              You haven't joined a challenge yet. Discover a subject and take part.
            </p>
          ) : (
            <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {registeredQuizzes.map((q) => (
                <div key={q.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-neutral-900 dark:text-white">
                      {q.title}
                    </p>
                    <p className="text-xs text-neutral-500 tabular-nums">
                      {new Date(q.startTimeMs).toLocaleString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(q.status === 'LIVE' ? 'live-arena' : q.status === 'COMPLETED' || q.status === 'RESULTS_FINALIZED' ? 'results' : 'quiz-details', q.id)}
                    className="rounded-md border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 shrink-0"
                  >
                    {q.status === 'LIVE' ? 'Start Challenge' : q.status === 'COMPLETED' || q.status === 'RESULTS_FINALIZED' ? 'View Results' : 'View Details'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#111318] space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-neutral-950 dark:text-white">
              Results & recognition
            </h2>
            <Trophy className="h-4 w-4 text-neutral-400" />
          </div>
          {completedEntries.length === 0 && (!progression?.enabled || progression.milestones.length === 0) ? (
            <p className="text-xs text-neutral-500">
              Your verified results and earned achievements will appear here.
            </p>
          ) : (
            <div className="space-y-3">
              {completedEntries.map(({ quiz, row }) => (
                <button
                  key={quiz.id}
                  type="button"
                  onClick={() => navigate('results', quiz.id)}
                  className="w-full rounded-lg border border-neutral-100 p-3 text-left hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900 flex items-center justify-between"
                >
                  <div>
                    <p className="text-xs font-semibold text-neutral-900 dark:text-white">{quiz.title}</p>
                    <p className="text-xs text-neutral-500 tabular-nums">
                      Rank #{row.rank} · Score {row.score} · {row.correctCount}/{row.totalQuestions}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {row.prizeAllocationMinor > 0
                      ? formatMinorCurrency(row.prizeAllocationMinor, quiz.currency)
                      : 'Verified'}
                  </span>
                </button>
              ))}

              {progression?.enabled && progression.milestones.map((milestone) => (
                <div key={milestone.id} className="flex items-center gap-2.5 text-xs text-neutral-700 dark:text-neutral-300">
                  <Award className="h-4 w-4 text-[#C58B3A] shrink-0" />
                  <span><strong>{milestone.title ?? 'Earned milestone'}</strong>{milestone.description ? ` — ${milestone.description}` : ''}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

    </main>
  );
};
