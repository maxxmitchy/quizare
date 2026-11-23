import React, { useState } from 'react';
import { TrustedResultsLeaderboardView } from './TrustedResultsLeaderboardView';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  BookOpen,
  CheckCircle2,
  ShieldAlert,
  Trophy,
} from 'lucide-react';
import { formatMinorCurrency } from '../config/brand';
import { useQuizare } from '../services/QuizareContext';

export const DemoResultsLeaderboardView: React.FC = () => {
  const {
    selectedQuizId,
    quizzes,
    questionsByQuiz,
    leaderboardsByQuiz,
    fairPlayCases,
    currentUser,
    getAnswerKeysForAuthorizedActor,
    submitFairPlayAppeal,
    navigate,
  } = useQuizare();

  const [appealNote, setAppealNote] = useState('');
  const quiz = quizzes.find((q) => q.id === selectedQuizId) || quizzes[0];
  if (!quiz) return null;

  const standings = leaderboardsByQuiz[quiz.id] ?? [];
  const questions = questionsByQuiz[quiz.id] ?? [];
  const answerKeys = getAnswerKeysForAuthorizedActor(quiz.id);
  const keyMap = new Map(answerKeys.map((k) => [k.questionId, k]));

  const userFairPlayCase = fairPlayCases.find(
    (c) => c.quizId === quiz.id && currentUser && c.userId === currentUser.uid
  );

  const podium = standings.slice(0, 3);

  return (
    <main className="mx-auto max-w-[1100px] px-4 py-8 sm:px-6 space-y-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => navigate('discover')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Discovery
        </button>

        <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
          {quiz.status === 'RESULTS_FINALIZED'
            ? 'Verified & Finalized Standings'
            : 'Provisional Standings — Subject to Moderator Finalization'}
        </span>
      </div>

      <section className="space-y-2">
        <p className="text-xs font-medium text-blue-600 dark:text-blue-400">{quiz.categoryName}</p>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-950 dark:text-white">
          {quiz.title} — Results & Leaderboard
        </h1>
        <p className="text-xs text-neutral-500 dark:text-neutral-400">
          Tie-break rule: {quiz.scoringConfig.tieBreakerRule.replace(/_/g, ' ').toLowerCase()} · Prize payout remains in sandbox/ledger mode until trusted server settlement.
        </p>
      </section>

      {/* Top 3 Podium */}
      {podium.length > 0 && (
        <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {podium.map((entry) => (
            <div
              key={entry.userId}
              className={`rounded-xl border p-5 space-y-3 ${
                entry.rank === 1
                  ? 'border-blue-300 bg-blue-50/40 dark:border-blue-800 dark:bg-blue-950/20'
                  : 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#111318]'
              }`}
            >
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-neutral-900 dark:text-white">
                  {entry.rank === 1 ? (
                    <Trophy className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  ) : (
                    <Award className="h-4 w-4 text-neutral-500" />
                  )}
                  {entry.rank === 1 ? '1st Place' : entry.rank === 2 ? '2nd Place' : '3rd Place'}
                </span>
                <span className="font-mono text-neutral-500 tabular-nums">
                  {entry.score} pts
                </span>
              </div>

              <div>
                <p className="font-display text-base font-semibold text-neutral-950 dark:text-white">
                  {entry.userName}
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">@{entry.handle}</p>
              </div>

              <div className="flex items-center justify-between border-t border-neutral-200/70 pt-3 text-xs dark:border-neutral-800 tabular-nums">
                <span className="text-neutral-500 dark:text-neutral-400">
                  {entry.correctCount}/{entry.totalQuestions} · {(entry.totalResponseMs / 1000).toFixed(2)}s
                </span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  {entry.prizeAllocationMinor > 0
                    ? formatMinorCurrency(entry.prizeAllocationMinor, quiz.currency)
                    : '—'}
                </span>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* FairPlay Appeal Card if user attempt flagged */}
      {userFairPlayCase && userFairPlayCase.status === 'FLAGGED_FOR_REVIEW' && (
        <section className="rounded-xl border border-amber-300 bg-amber-50/60 p-5 dark:border-amber-800 dark:bg-amber-950/20 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-300">
            <ShieldAlert className="h-4 w-4" />
            FairPlay Review Notice (No Automatic Disqualification)
          </div>
          <p className="text-xs text-amber-800 dark:text-amber-200">
            Your session recorded advisory signals ({userFairPlayCase.signals.join(' ')}). A human moderator reviews all flagged sessions before finalizing rewards.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={appealNote}
              onChange={(e) => setAppealNote(e.target.value)}
              placeholder="Add context or appeal statement for moderator..."
              className="flex-1 rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs text-neutral-900 dark:border-amber-800 dark:bg-neutral-950 dark:text-white"
            />
            <button
              type="button"
              onClick={() => {
                if (!appealNote.trim()) return;
                submitFairPlayAppeal(userFairPlayCase.attemptId, appealNote.trim());
                setAppealNote('');
              }}
              className="rounded-lg bg-amber-700 px-4 py-2 text-xs font-medium text-white hover:bg-amber-800"
            >
              Submit Appeal
            </button>
          </div>
        </section>
      )}

      {/* Full Standings Table */}
      <section className="rounded-xl border border-neutral-200 bg-white overflow-hidden dark:border-neutral-800 dark:bg-[#111318]">
        <div className="border-b border-neutral-200 px-5 py-4 dark:border-neutral-800 flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-neutral-950 dark:text-white">
            Full Competition Standings
          </h2>
          <span className="text-xs text-neutral-500 tabular-nums">{standings.length} participants</span>
        </div>

        {standings.length === 0 ? (
          <div className="p-8 text-center text-xs text-neutral-500">
            No completed attempts recorded yet. Launch the live arena to generate standings.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="border-b border-neutral-200 bg-neutral-50 text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900/60 dark:text-neutral-400">
                <tr>
                  <th className="px-5 py-3 font-medium">Pos</th>
                  <th className="px-5 py-3 font-medium">Competitor</th>
                  <th className="px-5 py-3 font-medium text-right">Accuracy</th>
                  <th className="px-5 py-3 font-medium text-right">Time</th>
                  <th className="px-5 py-3 font-medium text-right">Score</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium text-right">Prize Allocation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {standings.map((row) => (
                  <tr key={row.userId} className="hover:bg-neutral-50/70 dark:hover:bg-neutral-900/40">
                    <td className="px-5 py-3 font-mono font-semibold text-neutral-900 dark:text-white">
                      #{row.rank}
                    </td>
                    <td className="px-5 py-3">
                      <span className="font-medium text-neutral-900 dark:text-white">{row.userName}</span>
                      <span className="ml-1.5 text-neutral-500">@{row.handle}</span>
                    </td>
                    <td className="px-5 py-3 text-right text-neutral-700 dark:text-neutral-300">
                      {row.correctCount}/{row.totalQuestions}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-neutral-600 dark:text-neutral-400">
                      {(row.totalResponseMs / 1000).toFixed(2)}s
                    </td>
                    <td className="px-5 py-3 text-right font-mono font-semibold text-neutral-950 dark:text-white">
                      {row.score}
                    </td>
                    <td className="px-5 py-3">
                      {row.completionStatus === 'VERIFIED' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Verified
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium">
                          <AlertTriangle className="h-3.5 w-3.5" /> {row.completionStatus.replace(/_/g, ' ')}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right font-mono font-semibold text-neutral-950 dark:text-white">
                      {row.prizeAllocationMinor > 0
                        ? formatMinorCurrency(row.prizeAllocationMinor, quiz.currency)
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Post-Quiz Explanations & Citations */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          <h2 className="font-display text-lg font-semibold text-neutral-950 dark:text-white">
            Question Explanations & Verified Sources
          </h2>
        </div>

        {answerKeys.length === 0 ? (
          <div className="rounded-xl border border-neutral-200 bg-white p-5 text-xs text-neutral-500 dark:border-neutral-800 dark:bg-[#111318]">
            Answer keys remain sealed until the competition reaches finalized status or you hold Creator/Reviewer/Admin permissions.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {questions.map((q, idx) => {
              const key = keyMap.get(q.id);
              return (
                <div
                  key={q.id}
                  className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#111318] space-y-2.5"
                >
                  <p className="text-xs font-medium text-neutral-500">
                    Q{idx + 1} · {q.categoryTag}
                  </p>
                  <h3 className="font-display text-sm font-semibold text-neutral-950 dark:text-white">
                    {q.prompt}
                  </h3>
                  {key && (
                    <>
                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        Correct answer: {q.options[key.correctOptionIndex]}
                      </p>
                      <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                        {key.explanation}
                      </p>
                      <p className="text-[11px] text-neutral-500">Source: {key.sourceReference}</p>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
};


export const ResultsLeaderboardView: React.FC = () => {
  const { isFirebaseAuthenticated } = useQuizare();
  return isFirebaseAuthenticated ? <TrustedResultsLeaderboardView /> : <DemoResultsLeaderboardView />;
};
