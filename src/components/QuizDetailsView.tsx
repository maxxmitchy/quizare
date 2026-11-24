import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Lock,
  MessageSquare,
  Play,
  ShieldCheck,
  Trophy,
  Users,
} from 'lucide-react';
import { formatMinorCurrency } from '../config/brand';
import { calculateFeeBreakdown } from '../domain/payments';
import { checkRegistrationEligibility } from '../domain/registration';
import { allocateTopThreePrizesMinor } from '../domain/scoring';
import { useQuizare } from '../services/QuizareContext';

export const QuizDetailsView: React.FC = () => {
  const {
    selectedQuizId,
    quizzes,
    registrations,
    currentUser,
    isFirebaseAuthenticated,
    discussions,
    comments,
    registerForQuiz,
    addDiscussionComment,
    createDiscussionThread,
    navigate,
    showToast,
  } = useQuizare();

  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [registrationSubmitting, setRegistrationSubmitting] = useState(false);
  const [newThreadTitle, setNewThreadTitle] = useState('');
  const [newThreadBody, setNewThreadBody] = useState('');
  const [replyByThread, setReplyByThread] = useState<Record<string, string>>({});

  const quiz = quizzes.find((q) => q.id === selectedQuizId) || quizzes[0];
  if (!quiz) return null;

  const fees = calculateFeeBreakdown(quiz.entryFeeMinor, quiz.currency);
  const netPoolMinor = fees.netPrizeContributionMinor * quiz.registeredCount;
  const [firstPrize, secondPrize, thirdPrize] = allocateTopThreePrizesMinor(
    netPoolMinor,
    quiz.prizeSplit,
    Math.max(3, quiz.registeredCount)
  );

  const isRegistered = Boolean(
    currentUser &&
      registrations.some(
        (r) => r.quizId === quiz.id && r.userId === currentUser.uid && r.paymentStatus !== 'REFUNDED'
      )
  );

  const eligibility = checkRegistrationEligibility(
    quiz,
    currentUser?.uid ?? null,
    registrations,
    Date.now(),
    inviteCodeInput
  );

  const quizThreads = discussions.filter((d) => d.quizId === quiz.id);

  const handleConfirmRegistration = async () => {
    if (registrationSubmitting) return;
    setRegistrationSubmitting(true);
    const res = await registerForQuiz(quiz.id, inviteCodeInput);
    setRegistrationSubmitting(false);
    if (res.ok) {
      showToast(res.message, 'success');
    } else {
      showToast(res.message, 'error');
    }
  };

  const handlePostThread = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newThreadTitle.trim() || !newThreadBody.trim()) return;
    createDiscussionThread({
      scope: 'QUIZ',
      quizId: quiz.id,
      categoryId: quiz.categoryId,
      title: newThreadTitle,
      body: newThreadBody,
    });
    setNewThreadTitle('');
    setNewThreadBody('');
  };

  return (
    <main className="mx-auto max-w-[1100px] space-y-5 bg-[#FBFAF6] px-4 py-5 dark:bg-transparent sm:px-6 sm:py-7">
      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={() => navigate('discover')} className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-500 hover:text-[#172D29] dark:hover:text-white"><ArrowLeft className="h-3.5 w-3.5" />Challenges</button>
        <span className="rounded-full bg-[#E6EDE7] px-3 py-1.5 text-[9px] font-black uppercase tracking-wider text-[#31584D] dark:bg-[#F3B76B]/15 dark:text-[#F3B76B]">{quiz.status === 'LIVE' ? 'Live now' : quiz.status === 'REGISTRATION_OPEN' ? 'Registration open' : quiz.status.replace(/_/g, ' ').toLowerCase()}</span>
      </div>

      <section className="grid gap-5 lg:grid-cols-[1fr_320px] lg:items-start">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#9A672F] dark:text-[#F3B76B]">{quiz.categoryName} · {quiz.difficulty.toLowerCase()}</p>
          <h1 className="mt-2 font-display text-3xl font-bold leading-tight tracking-tight text-[#172D29] dark:text-white sm:text-4xl">{quiz.title}</h1>
          <p className="mt-3 max-w-2xl line-clamp-2 text-sm leading-6 text-neutral-500 dark:text-neutral-400">{quiz.description}</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <span className="rounded-xl bg-white px-3 py-2 text-[11px] font-semibold text-neutral-700 dark:bg-[#111713] dark:text-neutral-200">{quiz.questionCount} questions</span>
            <span className="rounded-xl bg-white px-3 py-2 text-[11px] font-semibold text-neutral-700 dark:bg-[#111713] dark:text-neutral-200">{quiz.questionTimerSeconds}s each</span>
            <span className="rounded-xl bg-white px-3 py-2 text-[11px] font-semibold text-neutral-700 dark:bg-[#111713] dark:text-neutral-200">{quiz.scoringConfig.pointsPerCorrect} pts / correct</span>
            {quiz.reviewerApproved && quiz.moderatorApproved && <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 px-3 py-2 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300"><ShieldCheck className="h-3.5 w-3.5" />Verified</span>}
          </div>
        </div>
        <div className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#111713]">
          <div className="grid grid-cols-2 gap-3">
            <div><p className="text-[9px] font-bold uppercase tracking-wider text-neutral-400">Starts</p><p className="mt-1 text-xs font-semibold text-neutral-900 dark:text-white">{new Date(quiz.startTimeMs).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })}</p><p className="text-[10px] text-neutral-500">{new Date(quiz.startTimeMs).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' })}</p></div>
            <div><p className="text-[9px] font-bold uppercase tracking-wider text-neutral-400">Players</p><p className="mt-1 font-display text-xl font-bold tabular-nums text-neutral-900 dark:text-white">{quiz.registeredCount.toLocaleString()}</p></div>
          </div>
          <details className="mt-3 border-t border-neutral-100 pt-3 dark:border-neutral-800">
            <summary className="cursor-pointer text-[11px] font-bold text-[#8A592A] dark:text-[#F3B76B]">Rules & verification</summary>
            <dl className="mt-3 grid gap-2 text-[11px]">
              <div><dt className="text-neutral-400">Registration closes</dt><dd className="font-medium text-neutral-700 dark:text-neutral-200">{new Date(quiz.registrationDeadlineMs).toLocaleString()}</dd></div>
              <div><dt className="text-neutral-400">Host</dt><dd className="font-medium text-neutral-700 dark:text-neutral-200">{quiz.creatorName}</dd></div>
              <div><dt className="text-neutral-400">Independent reviewer</dt><dd className="font-medium text-neutral-700 dark:text-neutral-200">{quiz.reviewerName} · {quiz.reviewerApproved ? 'Approved' : 'Pending'}</dd></div>
              <div><dt className="text-neutral-400">Moderator</dt><dd className="font-medium text-neutral-700 dark:text-neutral-200">{quiz.moderatorName} · {quiz.moderatorApproved ? 'Approved' : 'Pending'}</dd></div>
              <div><dt className="text-neutral-400">Tie-break</dt><dd className="font-medium text-neutral-700 dark:text-neutral-200">{quiz.scoringConfig.tieBreakerRule.replace(/_/g, ' ').toLowerCase()}</dd></div>
            </dl>
          </details>
        </div>
      </section>

        {/* Registration & Transparent Prize Pool Panel */}
        <aside className="min-w-0 space-y-5 lg:col-span-5">
          <div className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-[#111318] sm:p-5 space-y-4">
            <div className="flex items-baseline justify-between border-b border-neutral-100 pb-4 dark:border-neutral-800">
              <div>
                <span className="text-xs text-neutral-500 dark:text-neutral-400">Entry fee</span>
                <p className="font-display text-2xl font-semibold text-neutral-950 dark:text-white tabular-nums">
                  {quiz.entryFeeMinor === 0
                    ? 'Free Entry'
                    : formatMinorCurrency(quiz.entryFeeMinor, quiz.currency)}
                </p>
              </div>
              <div className="text-right tabular-nums">
                <span className="text-xs text-neutral-500 dark:text-neutral-400">Participants</span>
                <p className="inline-flex items-center justify-end gap-1.5 font-display text-lg font-semibold text-neutral-950 dark:text-white w-full">
                  <Users className="h-4 w-4 text-neutral-400" />
                  {quiz.registeredCount}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl bg-[#F3B76B]/15 px-3 py-2.5 dark:bg-[#F3B76B]/10">
              <span className="text-[11px] font-semibold text-[#68451F] dark:text-[#F3B76B]">Prize pool</span>
              <strong className="font-display text-lg text-[#172D29] dark:text-white">{formatMinorCurrency(netPoolMinor, quiz.currency)}</strong>
            </div>
            {quiz.entryFeeMinor > 0 && <p className="text-[10px] leading-4 text-amber-700 dark:text-amber-400">Illustrative only. Paid entry is not enabled; no payments are collected.</p>}
            <details className="border-t border-neutral-100 pt-3 dark:border-neutral-800">
              <summary className="cursor-pointer text-[11px] font-bold text-neutral-500">Prize split & fee details</summary>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[10px]">
                <div className="rounded-lg bg-neutral-50 p-2 dark:bg-neutral-900"><span className="block text-neutral-400">1st</span><strong>{formatMinorCurrency(firstPrize, quiz.currency)}</strong></div>
                <div className="rounded-lg bg-neutral-50 p-2 dark:bg-neutral-900"><span className="block text-neutral-400">2nd</span><strong>{formatMinorCurrency(secondPrize, quiz.currency)}</strong></div>
                <div className="rounded-lg bg-neutral-50 p-2 dark:bg-neutral-900"><span className="block text-neutral-400">3rd</span><strong>{formatMinorCurrency(thirdPrize, quiz.currency)}</strong></div>
              </div>
              {quiz.entryFeeMinor > 0 && <div className="mt-3 space-y-1.5 text-[10px] text-neutral-500"><div className="flex justify-between"><span>Prize contribution</span><span>{formatMinorCurrency(fees.netPrizeContributionMinor, quiz.currency)}</span></div><div className="flex justify-between"><span>Platform fee</span><span>{formatMinorCurrency(fees.platformFeeMinor, quiz.currency)}</span></div><div className="flex justify-between"><span>Processing fee</span><span>{formatMinorCurrency(fees.processingFeeMinor, quiz.currency)}</span></div><div className="flex justify-between border-t border-neutral-100 pt-1.5 font-bold text-neutral-800 dark:border-neutral-800 dark:text-neutral-100"><span>Total</span><span>{formatMinorCurrency(fees.totalParticipantPaysMinor, quiz.currency)}</span></div></div>}
            </details>

            {/* Private invite code field if needed */}
            {quiz.visibility === 'PRIVATE' && !isRegistered && (
              <div>
                <label htmlFor="invite-code-input" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Private Invitation Code
                </label>
                <div className="mt-1 flex items-center gap-2">
                  <Lock className="h-4 w-4 text-neutral-400 shrink-0" />
                  <input
                    id="invite-code-input"
                    type="text"
                    value={inviteCodeInput}
                    onChange={(e) => setInviteCodeInput(e.target.value)}
                    placeholder="Enter invite code"
                    className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 uppercase focus:border-blue-600 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                  />
                </div>
              </div>
            )}

            {/* Primary Actions */}
            <div className="space-y-2.5 pt-1">
              {quiz.status === 'RESULTS_FINALIZED' ? (
                <button
                  type="button"
                  onClick={() => navigate('results', quiz.id)}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-neutral-950 px-4 py-2.5 text-sm font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200"
                >
                  <Trophy className="h-4 w-4" />
                  View Verified Rankings
                </button>
              ) : isRegistered ? (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    Registration confirmed
                  </div>
                  {quiz.status === 'COMPLETED' ? (
                    <button
                      type="button"
                      onClick={() => navigate('results', quiz.id)}
                      className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#172D29] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#23443D] dark:bg-[#F3B76B] dark:text-[#172D29]"
                    >
                      <Trophy className="h-4 w-4" />
                      View Your Submitted Result
                    </button>
                  ) : quiz.status === 'LIVE' ? (
                    <button
                      type="button"
                      onClick={() => navigate('live-arena', quiz.id)}
                      className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#172D29] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#23443D] dark:bg-[#F3B76B] dark:text-[#172D29]"
                    >
                      <Play className="h-4 w-4" />
                      Start Live Quiz
                    </button>
                  ) : (
                    <div className="rounded-lg border border-neutral-200 px-4 py-3 text-center text-xs text-neutral-500 dark:border-neutral-800">
                      Your place is reserved. The competition has not started yet.
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {(() => {
                    const isHostOwnQuiz = Boolean(currentUser && quiz.creatorId === currentUser.uid);
                    return (
                      <button
                        type="button"
                        disabled={isHostOwnQuiz || registrationSubmitting || quiz.entryFeeMinor > 0}
                        onClick={() => {
                          if (!eligibility.allowed) {
                            showToast(eligibility.reason || 'Registration unavailable.', 'error');
                            return;
                          }
                          if (quiz.entryFeeMinor === 0) {
                            void handleConfirmRegistration();
                          }
                        }}
                        className={`flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors ${
                          isHostOwnQuiz
                            ? 'cursor-not-allowed border border-neutral-200 bg-neutral-100 text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400'
                            : 'bg-neutral-950 text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200'
                        }`}
                      >
                        {isHostOwnQuiz
                          ? 'Host Cannot Register in Own Quiz'
                          : quiz.entryFeeMinor === 0
                            ? (registrationSubmitting ? 'Confirming Registration…' : 'Register for Free')
                            : 'Paid Entry Coming Soon'}
                      </button>
                    );
                  })()}
                  {!eligibility.allowed && eligibility.reason && (
                    <p className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      {eligibility.reason}
                    </p>
                  )}
                  {!isFirebaseAuthenticated && (
                    <button
                      type="button"
                      onClick={() => navigate('live-arena', quiz.id)}
                      className="flex w-full items-center justify-center gap-2 rounded-lg border border-neutral-200 px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-900"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Preview Quiz
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

        </aside>
      </section>

      {/* Scoped Quiz Discussion Area */}
      <details className="rounded-2xl border border-neutral-200 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-[#111713]">
        <summary className="cursor-pointer text-xs font-bold text-neutral-700 dark:text-neutral-200">Discussion · {quizThreads.length{"}"} threads</summary>
      <section className="space-y-6 border-t border-neutral-200 pt-8 dark:border-neutral-800">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-neutral-950 dark:text-white">
              Quiz discussion & announcements
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Answer keys are never exposed in discussion threads.
            </p>
          </div>
          <MessageSquare className="h-4 w-4 text-neutral-400" />
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-4">
            {quizThreads.length === 0 ? (
              <div className="rounded-xl border border-neutral-200 bg-white p-6 text-xs text-neutral-500 dark:border-neutral-800 dark:bg-[#111318]">
                No discussions posted for this quiz yet. Start a syllabus or logistics thread.
              </div>
            ) : (
              quizThreads.map((thread) => {
                const threadComments = comments.filter((c) => c.discussionId === thread.id);
                return (
                  <div
                    key={thread.id}
                    className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#111318] space-y-3"
                  >
                    <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400">
                      <span>
                        {thread.authorName} {thread.isPinned ? '· Pinned' : ''}
                      </span>
                      <span>{new Date(thread.createdAtMs).toLocaleDateString()}</span>
                    </div>
                    <h3 className="font-display text-sm font-semibold text-neutral-950 dark:text-white">
                      {thread.title}
                    </h3>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                      {thread.body}
                    </p>

                    {threadComments.length > 0 && (
                      <div className="space-y-2 border-t border-neutral-100 pt-3 dark:border-neutral-800">
                        {threadComments.map((c) => (
                          <div key={c.id} className="text-xs">
                            <span className="font-semibold text-neutral-900 dark:text-white">
                              {c.authorName}
                            </span>
                            {c.authorRole && (
                              <span className="ml-1.5 text-[11px] text-blue-600 dark:text-blue-400">
                                ({c.authorRole})
                              </span>
                            )}
                            <span className="ml-2 text-neutral-600 dark:text-neutral-400">{c.body}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center gap-2 pt-2">
                      <input
                        type="text"
                        aria-label={`Reply to ${thread.title}`}
                        value={replyByThread[thread.id] || ''}
                        onChange={(e) =>
                          setReplyByThread((prev) => ({ ...prev, [thread.id]: e.target.value }))
                        }
                        placeholder="Write a comment..."
                        className="flex-1 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const body = replyByThread[thread.id] || '';
                          if (!body.trim()) return;
                          addDiscussionComment(thread.id, body);
                          setReplyByThread((prev) => ({ ...prev, [thread.id]: '' }));
                        }}
                        className="rounded-lg bg-neutral-950 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
                      >
                        Reply
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <form
            onSubmit={handlePostThread}
            className="lg:col-span-5 rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#111318] space-y-3 h-fit"
          >
            <h3 className="font-display text-sm font-semibold text-neutral-950 dark:text-white">
              Start a Quiz Thread
            </h3>
            <div>
              <label htmlFor="quiz-thread-title" className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Topic Title
              </label>
              <input
                id="quiz-thread-title"
                type="text"
                required
                minLength={4}
                value={newThreadTitle}
                onChange={(e) => setNewThreadTitle(e.target.value)}
                placeholder="Ask about syllabus scope or rules..."
                className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-900 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
              />
            </div>
            <div>
              <label htmlFor="quiz-thread-body" className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                Message
              </label>
              <textarea
                id="quiz-thread-body"
                required
                rows={3}
                value={newThreadBody}
                onChange={(e) => setNewThreadBody(e.target.value)}
                placeholder="Share a clear question or note for participants..."
                className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-900 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-neutral-950 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
            >
              Post Thread
            </button>
          </form>
        </div>
      </section>
      </details>
    </main>
  );
};
