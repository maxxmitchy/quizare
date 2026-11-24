import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  Calendar,
  CheckCircle2,
  Shield,
  Trophy,
  User,
  Sparkles,
} from 'lucide-react';
import { formatMinorCurrency } from '../config/brand';
import { useQuizare } from '../services/QuizareContext';
import type { AuditLogEntry } from '../types/domain';
import { fetchMyActivity, fetchMyProgression, type ApiMyProgression } from '../services/quizareApi';

export const DashboardView: React.FC = () => {
  const {
    currentUser,
    isFirebaseAuthenticated,
    quizzes,
    registrations,
    transactions,
    leaderboardsByQuiz,
    setAuthModalOpen,
    updateCurrentUserProfile,
    navigate,
  } = useQuizare();

  const [editingProfile, setEditingProfile] = useState(false);
  const [nameInput, setNameInput] = useState(currentUser?.displayName || '');
  const [bioInput, setBioInput] = useState(currentUser?.bio || '');
  const [handleInput, setHandleInput] = useState(currentUser?.handle || '');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [activity, setActivity] = useState<AuditLogEntry[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState('');
  const [progression, setProgression] = useState<ApiMyProgression | null>(null);
  const [progressionLoading, setProgressionLoading] = useState(false);
  const [progressionError, setProgressionError] = useState('');

  useEffect(() => {
    let active = true;
    if (!currentUser || !isFirebaseAuthenticated) {
      setActivity([]);
      setActivityLoading(false);
      return () => { active = false; };
    }
    setActivityLoading(true);
    setActivityError('');
    void fetchMyActivity().then((entries) => {
      if (active) setActivity(entries);
    }).catch((error: unknown) => {
      if (active) setActivityError(error instanceof Error ? error.message : 'Unable to load account activity.');
    }).finally(() => {
      if (active) setActivityLoading(false);
    });
    return () => { active = false; };
  }, [currentUser?.uid, isFirebaseAuthenticated]);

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
        <h1 className="font-display text-2xl font-semibold text-neutral-950 dark:text-white">
          Sign in to view your QUIZARE Dashboard
        </h1>
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          Track registered competitions, private invitations, leaderboard placements, and prize ledger activity.
        </p>
        <button
          type="button"
          onClick={() => setAuthModalOpen(true)}
          className="rounded-lg bg-neutral-950 px-5 py-2.5 text-sm font-medium text-white dark:bg-white dark:text-neutral-950"
        >
          Sign in or Select Sandbox Persona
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

  const myCreated = quizzes.filter((q) => q.creatorId === currentUser.uid);
  const myTransactions = transactions.filter((t) => t.userId === currentUser.uid);

  const completedEntries = Object.entries(leaderboardsByQuiz)
    .map(([quizId, rows]) => {
      const myRow = rows.find((r) => r.userId === currentUser.uid);
      const quiz = quizzes.find((q) => q.id === quizId);
      return myRow && quiz ? { quiz, row: myRow } : null;
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  return (
    <main className="mx-auto max-w-[1100px] space-y-7 bg-[#FBFAF6] px-4 py-7 dark:bg-transparent sm:px-6 sm:py-9">
      {/* Header & Admin Entry */}
      <div className="flex flex-col gap-5 overflow-hidden rounded-3xl border border-[#172D29]/10 bg-[#172D29] px-6 py-7 text-white dark:border-[#F3B76B]/15 dark:bg-[#13241F] sm:flex-row sm:items-end sm:justify-between sm:px-9 sm:py-9">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#F3B76B]">MY DASHBOARD</p>
          <h1 className="mt-2 font-display text-2xl font-semibold tracking-tight text-white sm:text-3xl">
            Welcome back, {currentUser.displayName}
          </h1>
          <p className="mt-1 text-xs text-white/65">
            @{currentUser.handle} · Your quiz activity and verified record
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setNameInput(currentUser.displayName);
              setBioInput(currentUser.bio);
              setHandleInput(currentUser.handle);
              setProfileError(null);
              setEditingProfile((e) => !e);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-white/10"
          >
            <User className="h-3.5 w-3.5" />
            Edit Profile
          </button>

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

      {editingProfile && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setProfileSaving(true);
            setProfileError(null);
            const result = await updateCurrentUserProfile({ displayName: nameInput, handle: handleInput, bio: bioInput });
            setProfileSaving(false);
            if (result.ok) setEditingProfile(false);
            else setProfileError(result.message);
          }}
          className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#111318] space-y-3"
        >
          <h2 className="font-display text-sm font-semibold text-neutral-950 dark:text-white">
            Profile Details
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="profile-name" className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Display Name
              </label>
              <input
                id="profile-name"
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
              />
            </div>
            <div>
              <label htmlFor="profile-handle" className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Username
              </label>
              <div className="mt-1 flex items-center rounded-lg border border-neutral-200 bg-white px-3 dark:border-neutral-800 dark:bg-neutral-950">
                <span className="text-xs text-neutral-400">@</span>
                <input
                  id="profile-handle"
                  type="text"
                  required
                  minLength={3}
                  maxLength={30}
                  pattern="[A-Za-z0-9_]+"
                  value={handleInput}
                  onChange={(e) => setHandleInput(e.target.value)}
                  className="w-full min-w-0 bg-transparent px-2 py-2 text-xs text-neutral-950 outline-none dark:text-white"
                  aria-describedby="profile-handle-help"
                />
              </div>
              <p id="profile-handle-help" className="mt-1 text-[11px] text-neutral-500">3–30 letters, numbers or underscores. Usernames are unique.</p>
            </div>
            <div>
              <label htmlFor="profile-bio" className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Bio
              </label>
              <input
                id="profile-bio"
                type="text"
                maxLength={280}
                value={bioInput}
                onChange={(e) => setBioInput(e.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
              />
            </div>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[11px] text-neutral-500">
              {currentUser.email} · {currentUser.emailVerified ? 'Email verified' : 'Email not verified'}
            </p>
            <button
              type="submit"
              disabled={profileSaving}
              className="rounded-lg bg-[#172D29] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#23443D] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#F3B76B] dark:text-[#172D29]"
            >
              {profileSaving ? 'Saving…' : 'Save Profile'}
            </button>
          </div>
          {profileError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">{profileError}</p>}
        </form>
      )}

      {/* Next Recommended Action */}
      {nextQuiz && (
        <section className="flex flex-col gap-4 rounded-2xl border border-[#F3B76B]/40 bg-[#F3B76B]/10 p-5 dark:border-[#F3B76B]/20 dark:bg-[#F3B76B]/[0.06] sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#9A672B] dark:text-[#F3B76B]">
              {registeredQuizzes.some((r) => r.id === nextQuiz.id)
                ? 'Next Registered Competition'
                : 'Recommended Next Action'}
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
              Open Competition
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>
      )}

      {/* Trusted progression snapshot: never infer awards from local UI state. */}
      <section className="overflow-hidden rounded-2xl border border-[#172D29]/10 bg-white dark:border-neutral-800 dark:bg-[#111318]">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#F3B76B]/20 text-[#8A592A] dark:text-[#F3B76B]">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#9A672B] dark:text-[#F3B76B]">Your progression</p>
              <h2 className="mt-0.5 font-display text-lg font-semibold text-neutral-950 dark:text-white">Every verified finish builds your record</h2>
            </div>
          </div>
          <button type="button" onClick={() => navigate('profile')} className="inline-flex items-center gap-1.5 self-start rounded-lg border border-neutral-200 px-3 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-900 sm:self-auto">
            View profile <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="border-t border-neutral-100 px-5 py-4 dark:border-neutral-800 sm:px-6">
          {progressionLoading ? (
            <p className="text-xs text-neutral-500">Syncing your verified progress…</p>
          ) : progressionError ? (
            <p role="status" className="text-xs text-amber-700 dark:text-amber-300">{progressionError} Your official quiz results remain available below.</p>
          ) : !isFirebaseAuthenticated ? (
            <p className="text-xs leading-5 text-neutral-500">Sign in with your verified QUIZARE account to sync persistent points, levels and milestones. Your quiz results remain separate from progression.</p>
          ) : !progression?.enabled ? (
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs leading-5 text-neutral-500">Progression awards are not active yet. No points or levels are being invented; verified quiz results remain your competitive record.</p>
              <span className="inline-flex w-fit items-center rounded-full border border-neutral-200 px-2.5 py-1 text-[10px] font-semibold text-neutral-500 dark:border-neutral-700">Not active</span>
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-[0.8fr_1.2fr] sm:items-center">
              <div className="flex items-end gap-6">
                <div><p className="text-[10px] uppercase tracking-wider text-neutral-500">Lifetime points</p><p className="mt-1 font-display text-3xl font-semibold tabular-nums text-neutral-950 dark:text-white">{progression.totalPoints.toLocaleString()}</p></div>
                {progression.level && <div className="pb-1"><p className="text-[10px] uppercase tracking-wider text-neutral-500">Current level</p><p className="mt-1 text-sm font-semibold text-[#172D29] dark:text-[#F3B76B]">{progression.level.level} · {progression.level.title}</p></div>}
              </div>
              <div>
                {progression.level && progression.level.nextLevel !== null ? <>
                  <div className="mb-1.5 flex justify-between gap-3 text-[10px] text-neutral-500"><span>{progression.level.pointsIntoLevel.toLocaleString()} points in this level</span><span>{progression.level.pointsToNextLevel?.toLocaleString()} to next</span></div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800"><div className="h-full rounded-full bg-[#F3B76B] transition-[width] duration-700 motion-reduce:transition-none" style={{ width: `${progression.level.progressPercent}%` }} /></div>
                </> : <p className="text-xs text-neutral-500">{progression.level ? 'You have reached the highest configured level.' : 'Points are recorded; level thresholds are not configured.'}</p>}
                <div className="mt-3 flex flex-wrap gap-2 text-[10px] text-neutral-500"><span className="rounded-full bg-neutral-100 px-2.5 py-1 dark:bg-neutral-900">{progression.quizzesCompleted} verified finishes</span><span className="rounded-full bg-neutral-100 px-2.5 py-1 dark:bg-neutral-900">{progression.quizzesWon} wins</span><span className="rounded-full bg-neutral-100 px-2.5 py-1 dark:bg-neutral-900">{progression.milestones.length} milestones</span></div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Compact Summary Row (Tabular) */}
      <section className="grid grid-cols-2 gap-4 sm:grid-cols-4 tabular-nums">
        <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#111318]">
          <span className="text-xs text-neutral-500">Registered</span>
          <p className="mt-1 font-display text-2xl font-semibold text-neutral-950 dark:text-white">
            {registeredQuizzes.length}
          </p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#111318]">
          <span className="text-xs text-neutral-500">Quizzes Hosted</span>
          <p className="mt-1 font-display text-2xl font-semibold text-neutral-950 dark:text-white">
            {myCreated.length}
          </p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#111318]">
          <span className="text-xs text-neutral-500">Competitions Won</span>
          <p className="mt-1 font-display text-2xl font-semibold text-neutral-950 dark:text-white">
            {currentUser.quizzesWon}
          </p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#111318]">
          <span className="text-xs text-neutral-500">Ledger Rewards</span>
          <p className="mt-1 font-display text-2xl font-semibold text-emerald-700 dark:text-emerald-400">
            {formatMinorCurrency(currentUser.totalEarningsMinor)}
          </p>
        </div>
      </section>

      {/* Two-Column Activity */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#111318] space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-neutral-950 dark:text-white">
              Registered & Upcoming Competitions
            </h2>
            <Calendar className="h-4 w-4 text-neutral-400" />
          </div>
          {registeredQuizzes.length === 0 ? (
            <p className="text-xs text-neutral-500">
              No active registrations yet. Explore quizzes to join a verified quiz before its 24-hour cutoff.
            </p>
          ) : (
            <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {registeredQuizzes.map((q) => (
                <div key={q.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-neutral-900 dark:text-white">
                      {q.title}
                    </p>
                    <p className="text-[11px] text-neutral-500 tabular-nums">
                      {new Date(q.startTimeMs).toLocaleString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(q.status === 'LIVE' ? 'live-arena' : q.status === 'COMPLETED' || q.status === 'RESULTS_FINALIZED' ? 'results' : 'quiz-details', q.id)}
                    className="rounded-md border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 shrink-0"
                  >
                    {q.status === 'LIVE' ? 'Start Quiz' : q.status === 'COMPLETED' || q.status === 'RESULTS_FINALIZED' ? 'View Results' : 'View Details'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#111318] space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-neutral-950 dark:text-white">
              Recent Results & Milestones
            </h2>
            <Trophy className="h-4 w-4 text-neutral-400" />
          </div>
          {completedEntries.length === 0 && progression?.milestones.length !== undefined && progression.milestones.length === 0 ? (
            <p className="text-xs text-neutral-500">
              Complete a live competition to record verified leaderboard rankings and achievements.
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
                    <p className="text-[11px] text-neutral-500 tabular-nums">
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

      {/* Transaction History */}
      <section className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#111318] space-y-3">
        <h2 className="font-display text-sm font-semibold text-neutral-950 dark:text-white">
          Registration & Payment Ledger
        </h2>
        {isFirebaseAuthenticated ? (
          <p className="text-xs text-neutral-500">Trusted payment history will appear here when payment settlement is enabled. Local sandbox records are not presented as account transactions.</p>
        ) : myTransactions.length === 0 ? (
          <p className="text-xs text-neutral-500">No sandbox transactions recorded for this account.</p>
        ) : (
          <div className="divide-y divide-neutral-100 dark:divide-neutral-800 text-xs tabular-nums">
            {myTransactions.map((tx) => (
              <div key={tx.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono font-medium text-neutral-900 dark:text-white">{tx.reference}</span>
                  <span className="mx-1.5 text-neutral-400">·</span>
                  <span className="text-neutral-600 dark:text-neutral-400">
                    {tx.provider} ({tx.status.replace(/_/g, ' ')})
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 font-semibold text-neutral-900 dark:text-white">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  {formatMinorCurrency(tx.totalChargedMinor, tx.currency)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {isFirebaseAuthenticated && (
        <section className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#111318] space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-neutral-950 dark:text-white">Account activity</h2>
              <p className="mt-1 text-[11px] text-neutral-500">Recent actions recorded by QUIZARE's trusted services.</p>
            </div>
            <Shield className="h-4 w-4 text-neutral-400" />
          </div>
          {activityError && <p role="alert" className="text-xs text-red-600 dark:text-red-300">{activityError}</p>}
          {activityLoading ? <p className="text-xs text-neutral-500">Loading activity…</p> : activity.length ? (
            <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {activity.map((entry) => (
                <article key={entry.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-neutral-900 dark:text-white">{entry.action.replace(/_/g, ' ')}</p>
                    <p className="mt-1 text-xs leading-relaxed text-neutral-500">{entry.summary}</p>
                  </div>
                  <time className="shrink-0 text-[10px] text-neutral-400">{entry.createdAtMs ? new Date(entry.createdAtMs).toLocaleString() : 'Recently recorded'}</time>
                </article>
              ))}
            </div>
          ) : !activityError ? <p className="text-xs text-neutral-500">No trusted account activity has been recorded yet.</p> : null}
        </section>
      )}
    </main>
  );
};
