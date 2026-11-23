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
    discussions,
    comments,
    registerForQuiz,
    addDiscussionComment,
    createDiscussionThread,
    navigate,
    showToast,
  } = useQuizare();

  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [checkoutOpen, setCheckoutOpen] = useState(false);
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
      setCheckoutOpen(false);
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
    <main className="mx-auto max-w-[1100px] px-4 py-8 sm:px-6 space-y-8">
      <button
        type="button"
        onClick={() => navigate('discover')}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to competitions
      </button>

      {/* Main Split Header */}
      <section className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
            <span className="font-medium text-neutral-800 dark:text-neutral-200">{quiz.categoryName}</span>
            <span aria-hidden="true">·</span>
            <span>{quiz.difficulty.charAt(0) + quiz.difficulty.slice(1).toLowerCase()}</span>
            <span aria-hidden="true">·</span>
            <span>{quiz.visibility === 'PRIVATE' ? 'Private Invitation' : 'Public Competition'}</span>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-emerald-700 dark:text-emerald-400">
              {quiz.reviewerApproved && quiz.moderatorApproved ? 'Reviewed & Moderated' : quiz.status.replace(/_/g, ' ')}
            </span>
          </div>

          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-950 dark:text-white text-balance">
            {quiz.title}
          </h1>

          <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
            {quiz.description}
          </p>

          {/* Governance & Rules Table */}
          <div className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#111318] space-y-4">
            <h2 className="font-display text-sm font-semibold text-neutral-950 dark:text-white">
              Competition Specification & Governance
            </h2>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <div className="flex items-start gap-2.5">
                <Calendar className="h-4 w-4 text-neutral-400 shrink-0 mt-0.5" />
                <div>
                  <dt className="text-neutral-500 dark:text-neutral-400">Scheduled Start</dt>
                  <dd className="font-medium text-neutral-900 dark:text-white tabular-nums">
                    {new Date(quiz.startTimeMs).toLocaleString()}
                  </dd>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Clock className="h-4 w-4 text-neutral-400 shrink-0 mt-0.5" />
                <div>
                  <dt className="text-neutral-500 dark:text-neutral-400">24h Registration Cutoff</dt>
                  <dd className="font-medium text-neutral-900 dark:text-white tabular-nums">
                    {new Date(quiz.registrationDeadlineMs).toLocaleString()}
                  </dd>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <dt className="text-neutral-500 dark:text-neutral-400">Independent Reviewer</dt>
                  <dd className="font-medium text-neutral-900 dark:text-white">
                    {quiz.reviewerName} ({quiz.reviewerApproved ? 'Approved' : 'Pending'})
                  </dd>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                <div>
                  <dt className="text-neutral-500 dark:text-neutral-400">Moderator</dt>
                  <dd className="font-medium text-neutral-900 dark:text-white">
                    {quiz.moderatorName} ({quiz.moderatorApproved ? 'Verified' : 'Pending'})
                  </dd>
                </div>
              </div>
            </dl>
            <div className="border-t border-neutral-100 pt-3 text-xs text-neutral-600 dark:border-neutral-800 dark:text-neutral-400 flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
              <span>Host: {quiz.creatorName}</span>
              <span>·</span>
              <span>{quiz.questionCount} questions</span>
              <span>·</span>
              <span>{quiz.questionTimerSeconds}s per question (no pause)</span>
              <span>·</span>
              <span>{quiz.scoringConfig.pointsPerCorrect} pts / correct</span>
              <span>·</span>
              <span>Tie-break: {quiz.scoringConfig.tieBreakerRule.replace(/_/g, ' ').toLowerCase()}</span>
            </div>
          </div>
        </div>

        {/* Registration & Transparent Prize Pool Panel */}
        <aside className="lg:col-span-5 space-y-5">
          <div className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#111318] space-y-5">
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

            {/* Prize Pool Breakdown */}
            <div className="space-y-2.5 text-xs tabular-nums">
              <div className="flex items-center justify-between font-medium text-neutral-900 dark:text-white">
                <span className="inline-flex items-center gap-1.5">
                  <Trophy className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  Current Net Prize Pool
                </span>
                <span>{formatMinorCurrency(netPoolMinor, quiz.currency)}</span>
              </div>
              <div className="grid grid-cols-1 gap-2 pt-1 text-center sm:grid-cols-3">
                <div className="rounded-lg border border-neutral-100 bg-neutral-50 p-2 dark:border-neutral-800 dark:bg-neutral-900">
                  <span className="block text-[11px] text-neutral-500">1st ({quiz.prizeSplit.firstPercent}%)</span>
                  <span className="font-semibold text-neutral-900 dark:text-white">
                    {formatMinorCurrency(firstPrize, quiz.currency)}
                  </span>
                </div>
                <div className="rounded-lg border border-neutral-100 bg-neutral-50 p-2 dark:border-neutral-800 dark:bg-neutral-900">
                  <span className="block text-[11px] text-neutral-500">2nd ({quiz.prizeSplit.secondPercent}%)</span>
                  <span className="font-semibold text-neutral-900 dark:text-white">
                    {formatMinorCurrency(secondPrize, quiz.currency)}
                  </span>
                </div>
                <div className="rounded-lg border border-neutral-100 bg-neutral-50 p-2 dark:border-neutral-800 dark:bg-neutral-900">
                  <span className="block text-[11px] text-neutral-500">3rd ({quiz.prizeSplit.thirdPercent}%)</span>
                  <span className="font-semibold text-neutral-900 dark:text-white">
                    {formatMinorCurrency(thirdPrize, quiz.currency)}
                  </span>
                </div>
              </div>
            </div>

            {/* Explicit Fee Transparency */}
            {quiz.entryFeeMinor > 0 && (
              <div className="space-y-1.5 border-t border-neutral-100 pt-3 text-xs text-neutral-600 dark:border-neutral-800 dark:text-neutral-400 tabular-nums">
                <div className="flex justify-between">
                  <span>Prize pool contribution (95%)</span>
                  <span>{formatMinorCurrency(fees.netPrizeContributionMinor, quiz.currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Platform fee (5% explicit)</span>
                  <span>{formatMinorCurrency(fees.platformFeeMinor, quiz.currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Gateway processing fee (1.5%)</span>
                  <span>{formatMinorCurrency(fees.processingFeeMinor, quiz.currency)}</span>
                </div>
                <div className="flex justify-between border-t border-neutral-100 pt-1.5 font-semibold text-neutral-950 dark:border-neutral-800 dark:text-white">
                  <span>Total checkout</span>
                  <span>{formatMinorCurrency(fees.totalParticipantPaysMinor, quiz.currency)}</span>
                </div>
              </div>
            )}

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
                  View Verified Leaderboard
                </button>
              ) : isRegistered ? (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    Registration confirmed
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('live-arena', quiz.id)}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
                  >
                    <Play className="h-4 w-4" />
                    Enter Live Competition Arena
                  </button>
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
                  <button
                    type="button"
                    onClick={() => navigate('live-arena', quiz.id)}
                    className="flex w-full items-center justify-center gap-2 rounded-lg border border-neutral-200 px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-900"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Preview Live Arena Prototype
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Sandbox Payment Checkout Modal Drawer */}
          {checkoutOpen && (
            <div className="rounded-xl border border-blue-200 bg-white p-5 dark:border-blue-900 dark:bg-[#111318] space-y-4">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                  SANDBOX PAYMENT ADAPTER (DEVELOPMENT ONLY)
                </p>
                <h3 className="font-display text-base font-semibold text-neutral-950 dark:text-white">
                  Confirm Sandbox Registration
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Production payments use Paystack / Flutterwave server-side webhook verification. No real money is charged here.
                </p>
              </div>
              <div className="flex items-center justify-between text-sm font-semibold text-neutral-950 dark:text-white tabular-nums border-t border-neutral-100 pt-3 dark:border-neutral-800">
                <span>Total Sandbox Charge</span>
                <span>{formatMinorCurrency(fees.totalParticipantPaysMinor, quiz.currency)}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleConfirmRegistration}
                  className="flex-1 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
                >
                  Simulate Verified Payment
                </button>
                <button
                  type="button"
                  onClick={() => setCheckoutOpen(false)}
                  className="rounded-lg border border-neutral-200 px-3 py-2 text-xs font-medium text-neutral-600 hover:bg-neutral-50 dark:border-neutral-800 dark:text-neutral-300"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </aside>
      </section>

      {/* Scoped Quiz Discussion Area */}
      <section className="border-t border-neutral-200 pt-8 dark:border-neutral-800 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-neutral-950 dark:text-white">
              Quiz Discussion & Announcements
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
    </main>
  );
};
