import React, { Component, useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Lock,
  Play,
  ShieldCheck,
  Share2,
  Trophy,
  Users,
} from 'lucide-react';
import { formatMinorCurrency } from '../config/brand';
import { calculateFeeBreakdown } from '../domain/payments';
import { checkRegistrationEligibility } from '../domain/registration';
import { allocateTopThreePrizesMinor } from '../domain/scoring';
import { useQuizare } from '../services/QuizareContext';
import { PageBreadcrumb } from './PageBreadcrumb';
import { LearnView } from './upshift/LearnView';
import { QuizDetailsSkeleton } from './QuizDetailsSkeleton';

class LearnSectionErrorBoundary extends Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) { console.error("Quiz preparation content failed to render:", error); }
  render() {
    if (this.state.failed) return (
      <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-4 text-amber-900 dark:border-amber-400/20 dark:bg-amber-950/20 dark:text-amber-200">
        Preparation content is temporarily unavailable. The challenge details and registration remain available.
      </div>
    );
    return this.props.children;
  }
}

export const QuizDetailsView: React.FC = () => {
  const {
    activeView,
    selectedQuizId,
    quizzes,
    quizDiscoveryStatus,
    loadPublicChallenge,
    loadPrivateChallenge,
    registrations,
    currentUser,
    isFirebaseAuthenticated,
    registerForQuiz,
    navigate,
    showToast,
    setAuthModalOpen,
  } = useQuizare();

  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [registrationSubmitting, setRegistrationSubmitting] = useState(false);
  const [detailLookupStatus, setDetailLookupStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [privatePreviewError, setPrivatePreviewError] = useState('');

  const quiz = selectedQuizId ? quizzes.find((q) => q.id === selectedQuizId) : quizzes[0];
  useEffect(() => {
    if (activeView !== 'quiz-details' || !selectedQuizId || quiz?.visibility === 'PRIVATE') return;
    let active = true;
    // Discovery is intentionally paginated and not realtime. Revalidate a
    // cached detail record whenever the member opens the detail screen so
    // scheduled transitions (for example REGISTRATION_OPEN -> LIVE) are
    // reflected without requiring a full catalogue reload.
    if (!quiz) setDetailLookupStatus('loading');
    void loadPublicChallenge(selectedQuizId)
      .then(() => { if (active) setDetailLookupStatus('idle'); })
      .catch(() => {
        // Keep an already-loaded snapshot usable when revalidation is offline.
        if (active && !quiz) setDetailLookupStatus('error');
      });
    return () => { active = false; };
  }, [activeView, selectedQuizId, loadPublicChallenge]);

  const handlePrivateChallengePreview = async () => {
    if (!selectedQuizId || !inviteCodeInput.trim() || !isFirebaseAuthenticated) {
      if (!isFirebaseAuthenticated) setAuthModalOpen(true);
      return;
    }
    setDetailLookupStatus('loading');
    setPrivatePreviewError('');
    try {
      await loadPrivateChallenge(selectedQuizId, inviteCodeInput);
      setDetailLookupStatus('idle');
    } catch (error) {
      setDetailLookupStatus('error');
      setPrivatePreviewError(error instanceof Error ? error.message : 'The invitation could not be verified.');
    }
  };

  if (!quiz && (quizDiscoveryStatus === 'loading' || detailLookupStatus === 'loading')) return <QuizDetailsSkeleton />;

  if (!quiz) return (
    <main className="mx-auto flex min-h-[60vh] max-w-[720px] flex-col items-center justify-center px-5 py-16 text-center">
      <div className="grid h-12 w-12 place-items-center rounded-2xl border border-[#F3B76B]/40 bg-[#F3B76B]/15 text-[#8A592A] dark:text-[#F3B76B]"><AlertCircle className="h-5 w-5" /></div>
      <p className="mt-5 type-eyebrow text-[#8A592A] dark:text-[#F3B76B]">Challenge details</p>
      <h1 className="mt-2 font-display text-xl font-semibold text-neutral-950 dark:text-white">
        {quizDiscoveryStatus === 'error' || detailLookupStatus === 'error' ? 'Challenge data is unavailable' : 'This challenge could not be found'}
      </h1>
      <p className="mt-2 max-w-md text-sm leading-6 text-neutral-500 dark:text-neutral-400">
        {quizDiscoveryStatus === 'error' || detailLookupStatus === 'error'
          ? 'The challenge catalogue could not be loaded. Check your connection and try again.'
          : 'This link does not match a challenge available in the current environment. It may have been removed or may belong to another environment.'}
      </p>
      {selectedQuizId && (
        <div className="mt-6 w-full max-w-sm rounded-2xl border border-neutral-200 bg-white p-4 text-left dark:border-white/10 dark:bg-[#111713]">
          <p className="text-xs font-semibold text-[#172D29] dark:text-white">Have a private invitation?</p>
          <p className="mt-1 text-[11px] leading-5 text-neutral-500 dark:text-neutral-400">Sign in and enter the invitation code to securely preview this challenge.</p>
          {isFirebaseAuthenticated ? (
            <form onSubmit={(event) => { event.preventDefault(); void handlePrivateChallengePreview(); }} className="mt-3 space-y-2">
              <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300" htmlFor="private-challenge-invite-code">Invitation code</label>
              <input id="private-challenge-invite-code" value={inviteCodeInput} onChange={(event) => { setInviteCodeInput(event.target.value.toUpperCase()); setPrivatePreviewError(''); }} autoComplete="off" className="h-11 w-full rounded-xl border border-neutral-200 bg-transparent px-3 text-xs outline-none focus:border-[#B7834B] dark:border-white/15" placeholder="Enter your invitation code" />
              {privatePreviewError && <p role="alert" className="text-[11px] text-red-600 dark:text-red-400">{privatePreviewError}</p>}
              <button type="submit" disabled={!inviteCodeInput.trim() || detailLookupStatus === 'loading'} className="inline-flex h-10 w-full items-center justify-center rounded-xl bg-[#172D29] px-4 text-xs font-bold text-white disabled:opacity-50 dark:bg-[#F3B76B] dark:text-[#172D29]">{detailLookupStatus === 'loading' ? 'Verifying invitation…' : 'Preview private challenge'}</button>
            </form>
          ) : (
            <button type="button" onClick={() => setAuthModalOpen(true)} className="mt-3 h-10 w-full rounded-xl bg-[#172D29] px-4 text-xs font-bold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Sign in to continue</button>
          )}
        </div>
      )}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={() => navigate('discover')} className="rounded-xl bg-[#172D29] px-5 py-3 text-xs font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Browse challenges</button>
        <button type="button" onClick={() => window.location.reload()} className="rounded-xl border border-neutral-200 px-5 py-3 text-xs font-semibold text-neutral-700 dark:border-white/15 dark:text-neutral-200">Reload catalogue</button>
      </div>
    </main>
  );

  const isHostOwnQuiz = Boolean(currentUser && quiz.creatorId === currentUser.uid);
  const isRewardChallenge = quiz.challengeType === 'REWARD' && Boolean(quiz.rewardChallenge);
  const rewardFundingPending = isRewardChallenge && !['VERIFIED', 'REFUND_PENDING', 'REFUNDED'].includes(String(quiz.rewardChallenge?.fundingStatus ?? ''));
  const rewardRegistrationUnavailable = isRewardChallenge && (rewardFundingPending || quiz.status !== 'REGISTRATION_OPEN');
  const shareChallenge = async () => {
    const shareData = { title: quiz.title, text: `Explore this QUIZARE knowledge challenge: ${quiz.title}`, url: window.location.href };
    try {
      if (navigator.share) await navigator.share(shareData);
      else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareData.url);
        showToast('Challenge link copied.', 'success');
      } else showToast('Sharing is not available in this browser.', 'error');
    } catch (error) {
      if (error instanceof Error && error.name !== 'AbortError') showToast('Unable to share this challenge. Please copy its address from your browser.', 'error');
    }
  };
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


  const handleConfirmRegistration = async () => {
    if (registrationSubmitting) return;
    setRegistrationSubmitting(true);
    try {
      const res = await registerForQuiz(quiz.id, inviteCodeInput);
      showToast(res.message, res.ok ? 'success' : 'error');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to confirm your registration.', 'error');
    } finally {
      setRegistrationSubmitting(false);
    }
  };

  const breadcrumbStatusLabel = rewardFundingPending
    ? (['FAILED', 'RECONCILIATION_REQUIRED'].includes(String(quiz.rewardChallenge?.fundingStatus)) ? 'Funding needs attention' : 'Awaiting funding')
    : quiz.rewardChallenge?.status === 'WINNER_PENDING_VERIFICATION' ? 'Winner verification'
      : quiz.rewardChallenge?.status === 'EXPIRED' ? 'Expired — no winner'
        : quiz.rewardChallenge?.status === 'REFUND_PENDING' ? 'Refund pending'
          : quiz.rewardChallenge?.status === 'REFUNDED' ? 'Reward refunded'
            : quiz.rewardChallenge?.status === 'AWARDED' ? 'Winner verified · payout unavailable'
              : quiz.rewardChallenge?.status === 'PAID' ? 'Payout record · disbursement inactive'
                : isRewardChallenge && quiz.status !== 'SUSPENDED' && quiz.rewardChallenge?.status === 'LIVE' && Date.now() > Number(quiz.rewardChallenge?.endsAtMs ?? 0) ? 'Window closed · expiry review'
                  : isRewardChallenge && quiz.status === 'APPROVED' ? 'Awaiting activation'
                    : quiz.status === 'LIVE' ? 'Live now'
                      : quiz.status === 'REGISTRATION_OPEN' ? 'Registration open'
                        : quiz.status.replace(/_/g, ' ').toLowerCase();

  return (
    <main className="mx-auto max-w-[1100px] space-y-5 bg-[#FBFAF6] px-4 py-5 dark:bg-transparent sm:px-6 sm:py-7">
      <PageBreadcrumb
        label="Knowledge challenges"
        mobileLabel="Challenges"
        onBack={() => navigate('discover')}
        trailing={
          <>
            <span
              title={breadcrumbStatusLabel}
              aria-label={`Challenge status: ${breadcrumbStatusLabel}`}
              className="status-pill max-w-[42vw] min-w-0 overflow-hidden border border-[#31584D]/10 bg-[#E6EDE7] text-[#31584D] dark:border-[#F3B76B]/20 dark:bg-[#F3B76B]/10 dark:text-[#F3B76B] sm:max-w-none"
            >
              <span className="truncate whitespace-nowrap">{breadcrumbStatusLabel}</span>
            </span>
            <button
              type="button"
              onClick={() => void shareChallenge()}
              aria-label="Share challenge"
              title="Share challenge"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-600 transition hover:border-[#B7834B]/50 hover:text-[#172D29] dark:border-white/10 dark:bg-[#111713] dark:text-neutral-300 dark:hover:text-white sm:h-8 sm:w-auto sm:gap-1.5 sm:rounded-lg sm:px-2.5"
            >
              <Share2 aria-hidden="true" className="h-3.5 w-3.5" />
              <span className="hidden text-[10px] font-semibold sm:inline">Share</span>
            </button>
          </>
        }
      />

      <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <div className="space-y-5">
        <div className="min-w-0 space-y-5">
          <div className="flex flex-wrap items-center gap-2"><p className="type-eyebrow text-[#9A672F] dark:text-[#F3B76B]">{quiz.categoryName} · {quiz.difficulty.toLowerCase()}</p>{isRewardChallenge && <span className="rounded-full bg-[#F3B76B]/20 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#704A27] dark:text-[#F3B76B]">Reward Challenge</span>}</div>
          <h1 className="mt-2 type-page-title text-[#172D29] dark:text-white">{quiz.title}</h1>
          <p className="mt-3 max-w-2xl line-clamp-2 text-sm leading-6 text-neutral-500 dark:text-neutral-400">{quiz.description}</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <span className="rounded-xl bg-white px-3 py-2 text-xs font-semibold text-neutral-700 dark:bg-[#111713] dark:text-neutral-200">{quiz.questionCount} questions</span>
            <span className="rounded-xl bg-white px-3 py-2 text-xs font-semibold text-neutral-700 dark:bg-[#111713] dark:text-neutral-200">{quiz.questionTimerSeconds}s each</span>
            <span className="rounded-xl bg-white px-3 py-2 text-xs font-semibold text-neutral-700 dark:bg-[#111713] dark:text-neutral-200">{quiz.scoringConfig.pointsPerCorrect} pts / correct</span>
            {quiz.reviewerApproved && <span className="status-pill gap-1 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300"><ShieldCheck className="h-3.5 w-3.5" />Reviewed & approved</span>}
          </div>
        </div>
        <div className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#111713]">
          <div className="grid grid-cols-2 gap-3">
            <div><p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">Starts</p><p className="mt-1 text-xs font-semibold text-neutral-900 dark:text-white">{new Date(quiz.startTimeMs).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })}</p><p className="text-[11px] text-neutral-500">{new Date(quiz.startTimeMs).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' })}</p></div>
            <div><p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">Hosted by</p><p className="mt-1 text-xs font-semibold text-neutral-900 dark:text-white">{quiz.creatorName}</p></div>
          </div>
          <details className="mt-3 border-t border-neutral-100 pt-3 dark:border-neutral-800">
            <summary className="cursor-pointer text-xs font-bold text-[#8A592A] dark:text-[#F3B76B]">Review & participation details</summary>
            <dl className="mt-3 grid gap-2 text-xs">
              <div><dt className="text-neutral-400">Registration closes</dt><dd className="font-medium text-neutral-700 dark:text-neutral-200">{new Date(quiz.registrationDeadlineMs).toLocaleString()}</dd></div>
              <div><dt className="text-neutral-400">Host</dt><dd className="font-medium text-neutral-700 dark:text-neutral-200">{quiz.creatorName}</dd></div>
              <div><dt className="text-neutral-400">Independent question reviewer</dt><dd className="font-medium text-neutral-700 dark:text-neutral-200">{quiz.reviewerName} · {quiz.reviewerApproved ? 'Approved' : 'Pending'}</dd></div>
              <div><dt className="text-neutral-400">Independent reviewer</dt><dd className="font-medium text-neutral-700 dark:text-neutral-200">{quiz.reviewerName} · {quiz.reviewerApproved ? 'Approved' : 'Pending'}</dd></div>
              <div><dt className="text-neutral-400">Tie-break</dt><dd className="font-medium text-neutral-700 dark:text-neutral-200">{quiz.scoringConfig.tieBreakerRule.replace(/_/g, ' ').toLowerCase()}</dd></div>
            </dl>
          </details>
        </div>
      </div>


        {/* Registration & Transparent Prize Pool Panel */}
        <aside className="min-w-0 space-y-5">
          <div className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-[#111318] sm:p-5 space-y-3">
            <div className="flex items-start justify-between gap-3 border-b border-neutral-100 pb-3 dark:border-neutral-800">
              <div>
                <span className="text-[9px] font-bold uppercase tracking-[0.12em] text-neutral-500 dark:text-neutral-400 sm:text-[10px]">Entry fee</span>
                <p className="mt-1 font-display text-xl font-bold leading-tight tracking-[-0.04em] text-neutral-950 dark:text-white tabular-nums sm:text-2xl">
                  {quiz.entryFeeMinor === 0
                    ? 'Free Entry'
                    : formatMinorCurrency(quiz.entryFeeMinor, quiz.currency)}
                </p>
              </div>
              <div className="text-right tabular-nums">
                <span className="text-[9px] font-bold uppercase tracking-[0.12em] text-neutral-500 dark:text-neutral-400 sm:text-[10px]">Participants</span>
                <p className="mt-1 inline-flex w-full items-center justify-end gap-1.5 font-display text-lg font-bold leading-tight tracking-[-0.035em] text-neutral-950 dark:text-white tabular-nums sm:text-xl">
                  <Users className="h-4 w-4 text-neutral-400" />
                  {quiz.registeredCount}
                </p>
              </div>
            </div>

            {isRewardChallenge && quiz.rewardChallenge ? <>
              <div className="rounded-xl bg-[#F3B76B]/15 px-3 py-2.5 dark:bg-[#F3B76B]/10">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#68451F] dark:text-[#F3B76B] sm:text-[11px]">Configured reward · illustrative</p>
                <strong className="mt-1 block font-display text-lg font-bold leading-tight tracking-[-0.03em] text-[#172D29] dark:text-white sm:text-xl">{formatMinorCurrency(quiz.rewardChallenge.amountMinor, quiz.rewardChallenge.currency)}</strong>
                <p className="mt-1 text-[11px] text-neutral-600 dark:text-neutral-300">Displayed amount is illustrative. Real payments and prize disbursement are not active.</p>
              </div>
              <div className="rounded-xl border border-neutral-200 px-3 py-3 dark:border-neutral-800">
                <div className="flex items-center justify-between gap-2"><span className="text-xs text-neutral-500">Reward funding</span><strong className="text-xs">{quiz.rewardChallenge.fundingStatus === 'VERIFIED' ? (quiz.rewardChallenge.status === 'EXPIRED' ? 'Verified · awaiting refund review' : 'Verified') : quiz.rewardChallenge.fundingStatus === 'REFUND_PENDING' ? 'Refund pending' : quiz.rewardChallenge.fundingStatus === 'REFUNDED' ? 'Refunded' : ['FAILED', 'RECONCILIATION_REQUIRED'].includes(quiz.rewardChallenge.fundingStatus) ? 'Needs attention' : 'Pending verification'}</strong></div>
                <div className="mt-2 flex items-center justify-between gap-2"><span className="text-xs text-neutral-500">Challenge closes</span><strong className="text-xs">{new Date(quiz.rewardChallenge.endsAtMs).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })}</strong></div>
              </div>
              {rewardFundingPending && <p className="rounded-lg border border-[#D9C6AB] bg-[#FBF5EC] px-3 py-2.5 text-[11px] leading-5 text-[#704A27] dark:border-[#F3B76B]/20 dark:bg-[#F3B76B]/10 dark:text-[#F3B76B]">{quiz.rewardChallenge?.fundingStatus === 'FAILED' ? 'Reward funding has not been verified. Registration and participation remain unavailable until the funding issue is resolved.' : 'This challenge is awaiting verified funding. Registration and participation are not yet available.'}</p>}
            </> : <>
              <div className="flex items-center justify-between rounded-xl bg-[#F3B76B]/15 px-3 py-2.5 dark:bg-[#F3B76B]/10">
                <span className="text-[11px] font-semibold text-[#68451F] dark:text-[#F3B76B] sm:text-xs">Prize pool</span>
                <strong className="font-display text-base font-bold leading-tight tracking-[-0.02em] text-[#172D29] dark:text-white sm:text-lg">{formatMinorCurrency(netPoolMinor, quiz.currency)}</strong>
              </div>
              {quiz.entryFeeMinor > 0 && <p className="text-[11px] leading-4 text-amber-700 dark:text-amber-400">Illustrative only. Paid entry is not enabled; no payments are collected.</p>}
              <details className="border-t border-neutral-100 pt-3 dark:border-neutral-800">
                <summary className="cursor-pointer text-[11px] font-semibold text-neutral-500 sm:text-xs">Prize split &amp; fee details</summary>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px]">
                  <div className="rounded-lg bg-neutral-50 p-2 dark:bg-neutral-900"><span className="block text-neutral-400">1st</span><strong>{formatMinorCurrency(firstPrize, quiz.currency)}</strong></div>
                  <div className="rounded-lg bg-neutral-50 p-2 dark:bg-neutral-900"><span className="block text-neutral-400">2nd</span><strong>{formatMinorCurrency(secondPrize, quiz.currency)}</strong></div>
                  <div className="rounded-lg bg-neutral-50 p-2 dark:bg-neutral-900"><span className="block text-neutral-400">3rd</span><strong>{formatMinorCurrency(thirdPrize, quiz.currency)}</strong></div>
                </div>
                {quiz.entryFeeMinor > 0 && <div className="mt-3 space-y-1.5 text-[11px] text-neutral-500"><div className="flex justify-between"><span>Prize contribution</span><span>{formatMinorCurrency(fees.netPrizeContributionMinor, quiz.currency)}</span></div><div className="flex justify-between"><span>Platform fee</span><span>{formatMinorCurrency(fees.platformFeeMinor, quiz.currency)}</span></div><div className="flex justify-between"><span>Processing fee</span><span>{formatMinorCurrency(fees.processingFeeMinor, quiz.currency)}</span></div><div className="flex justify-between border-t border-neutral-100 pt-1.5 font-bold text-neutral-800 dark:border-neutral-800 dark:text-neutral-100"><span>Total</span><span>{formatMinorCurrency(fees.totalParticipantPaysMinor, quiz.currency)}</span></div></div>}
              </details>
            </>}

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
            <div className="space-y-3 pt-1">
              {currentUser?.roles.includes('ADMIN') && (
                <div className="flex items-end justify-between gap-3 px-0.5">
                  <h2 className="text-sm font-bold tracking-[-0.01em] text-[#172D29] dark:text-white">Your controls</h2>
                  <span className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#87938E]">Host &amp; admin</span>
                </div>
              )}

              {currentUser?.roles.includes('ADMIN') && (
                <section aria-label="Preview as participant" className="rounded-[17px] border border-[#D9D9FA] bg-white p-4 dark:border-[#45467E] dark:bg-[#151624]">
                  <div className="flex items-start gap-3">
                    <div className="grid h-[35px] w-[35px] shrink-0 place-items-center rounded-[10px] bg-[#F2F2FF] text-[#5556C9] dark:bg-[#292A4A] dark:text-[#A8A9FF]">
                      <Play className="h-[17px] w-[17px]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-[#6869BD] dark:text-[#A8A9FF]">Admin test mode</p>
                      <h3 className="mt-1 text-sm font-bold leading-tight tracking-[-0.025em] text-[#172D29] dark:text-white">Preview as participant</h3>
                      <p className="mt-1.5 text-[10.5px] leading-[1.55] text-[#77818D] dark:text-[#B4B5C8]">Run a practice session to check the participant experience before the challenge opens.</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('live-arena', quiz.id)}
                    className="mt-3.5 flex min-h-[39px] w-full items-center justify-center gap-2 rounded-[9px] border border-[#BDBEF0] bg-[#F7F7FF] px-3 py-2 text-[11px] font-extrabold text-[#4D4FBC] transition hover:-translate-y-px hover:border-[#9B9CE8] hover:bg-[#EEEEFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8586DD] focus-visible:ring-offset-2 dark:border-[#55568F] dark:bg-[#242541] dark:text-[#B9BAFF] dark:hover:border-[#7778C1] dark:hover:bg-[#2C2D50] dark:focus-visible:ring-offset-[#151624]"
                  >
                    <Play className="h-3.5 w-3.5" /> Preview as participant
                  </button>
                  <p className="mt-2 flex items-start gap-1.5 text-[9.5px] leading-[1.55] text-[#89919C] dark:text-[#A5A7BC]">
                    <Lock className="mt-px h-3 w-3 shrink-0" />
                    Admin-only simulation. It does not create an official attempt, score, ranking or challenge statistics.
                  </p>
                </section>
              )}
              {quiz.status === 'RESULTS_FINALIZED' ? (
                <button
                  type="button"
                  onClick={() => navigate('results', quiz.id)}
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#172D29] px-4 py-3 text-xs font-bold text-white transition-colors hover:bg-[#23443D] dark:bg-[#F3B76B] dark:text-[#172D29] dark:hover:bg-[#F6C98F]"
                >
                  <Trophy className="h-4 w-4" />
                  View verified results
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
                      View your submitted result
                    </button>
                  ) : quiz.status === 'LIVE' ? (
                    <button
                      type="button"
                      onClick={() => navigate('live-arena', quiz.id)}
                      className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#172D29] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#23443D] dark:bg-[#F3B76B] dark:text-[#172D29]"
                    >
                      <Play className="h-4 w-4" />
                      Start live challenge
                    </button>
                  ) : (
                    <div className="rounded-lg border border-neutral-200 px-4 py-3 text-center text-xs text-neutral-500 dark:border-neutral-800">
                      Your place is reserved. The challenge has not started yet.
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {(() => {
                    const isHostOwnQuiz = Boolean(currentUser && quiz.creatorId === currentUser.uid);
                    const registrationIsOpen = quiz.status === 'REGISTRATION_OPEN'
                      && eligibility.msRemaining > 0
                      && !rewardFundingPending
                      && !rewardRegistrationUnavailable
                      && !isHostOwnQuiz;
                    // Do not render a registration CTA after the server-enforced
                    // 24-hour cutoff or once the competition leaves the open state.
                    // The eligibility message below remains visible to explain why.
                    if (!isHostOwnQuiz && eligibility.msRemaining <= 0) {
                      return null;
                    }
                    if (!registrationIsOpen && !isHostOwnQuiz && !rewardFundingPending) {
                      return null;
                    }
                    // A signed-out visitor cannot register yet. Make sign-in the
                    // single primary action rather than showing a disabled
                    // registration action alongside a second sign-in button.
                    if (!isFirebaseAuthenticated && registrationIsOpen && quiz.entryFeeMinor === 0) {
                      return (
                        <>
                          <button
                            type="button"
                            onClick={() => setAuthModalOpen(true)}
                            className="flex w-full items-center justify-center gap-2 rounded-lg bg-neutral-950 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200"
                          >
                            Sign in to register
                          </button>
                          <p className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            Sign in with a verified account to register.
                          </p>
                        </>
                      );
                    }
                    return (
                      <button
                        type="button"
                        disabled={isHostOwnQuiz || registrationSubmitting || quiz.entryFeeMinor > 0 || rewardRegistrationUnavailable}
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
                          ? 'Quiz host cannot participate'
                          : rewardFundingPending
                            ? 'Awaiting verified reward funding'
                            : rewardRegistrationUnavailable
                              ? 'Registration not open yet'
                              : quiz.entryFeeMinor === 0
                                ? (registrationSubmitting ? 'Confirming Registration…' : 'Register for Free')
                                : 'Paid Entry Coming Soon'}
                      </button>
                    );
                  })()}
                  {rewardFundingPending && <p className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400"><AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{quiz.rewardChallenge?.fundingStatus === 'FAILED' ? 'Registration remains closed until the funding issue is resolved.' : 'Registration will open only after the reward is fully funded and verified.'}</p>}
                  {!rewardFundingPending && rewardRegistrationUnavailable && <p className="flex items-start gap-1.5 text-xs text-neutral-500"><AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />This Reward Challenge is not yet open for registration.</p>}
                  {!isHostOwnQuiz && !rewardRegistrationUnavailable && !eligibility.allowed && eligibility.reason && !(
                    !isFirebaseAuthenticated && eligibility.reason === 'Sign in with a verified account to register.'
                  ) && (
                    <p className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      {eligibility.reason}
                    </p>
                  )}
                </>
              )}
            </div>
          </div>

        </aside>
      <section aria-label="Preparation for this challenge" className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#111713] sm:p-5">
        {((Array.isArray(quiz.learningCourseIds) && quiz.learningCourseIds.length > 0) || (Array.isArray(quiz.learningLessonIds) && quiz.learningLessonIds.length > 0)) ? (
          <LearnSectionErrorBoundary key={quiz.id}>
            <LearnView courseIds={quiz.learningCourseIds} lessonIds={quiz.learningLessonIds} title={`Prepare for ${quiz.title}`} description="Courses and lessons selected for this challenge." embedded />
          </LearnSectionErrorBoundary>
        ) : (
          <div className="flex items-start gap-3">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#F3B76B]/15 text-[#8A592A] dark:text-[#F3B76B]"><BookOpen className="h-4 w-4" /></div>
            <div><h2 className="text-sm font-semibold text-[#172D29] dark:text-white">Prepare for this challenge</h2><p className="mt-1 text-xs leading-5 text-neutral-500 dark:text-neutral-400">Preparation lessons are being curated for this challenge. Check back before quiz day.</p></div>
          </div>
        )}
      </section>
      </section>



    </main>
  );
};
