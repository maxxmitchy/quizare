import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Lock,
  Play,
  Share2,
  Trophy,
  Users,
} from 'lucide-react';
import { formatMinorCurrency } from '../config/brand';
import { calculateFeeBreakdown } from '../domain/payments';
import { checkRegistrationEligibility } from '../domain/registration';
import { useQuizare } from '../services/QuizareContext';
import { PageBreadcrumb } from './PageBreadcrumb';
import { QuizDetailsSkeleton } from './QuizDetailsSkeleton';
import { fetchQuizQuestionSet } from '../services/quizareApi';
import { canAdminPreviewQuiz, hasAdminRole } from '../domain/auth-claims';
import {
  formatSittingDuration,
  getChallengeTimingSummary,
  isChallengeLiveNow,
} from '../domain/challenge-presentation';
import type { Quiz } from '../types/domain';

export const QuizDetailsView: React.FC = () => {
  const {
    activeView,
    selectedQuizId,
    quizzes,
    quizDiscoveryStatus,
    authReady,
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
  const [ownedQuiz, setOwnedQuiz] = useState<Quiz | null>(null);
  const [failedSponsorLogos, setFailedSponsorLogos] = useState<Record<string, boolean>>({});

  const cachedQuiz = selectedQuizId ? quizzes.find((q) => q.id === selectedQuizId) : quizzes[0];
  const quiz = cachedQuiz ?? (ownedQuiz?.id === selectedQuizId ? ownedQuiz : null);
  useEffect(() => {
    if (activeView !== 'quiz-details' || !selectedQuizId || cachedQuiz?.visibility === 'PRIVATE') return;
    let active = true;
    setOwnedQuiz(null);
    if (!cachedQuiz) setDetailLookupStatus('loading');
    // Public discovery deliberately excludes drafts and other non-public
    // lifecycle states. If the requested challenge is not public, fall back
    // to the authenticated question-set endpoint and expose it only to its
    // creator. This also makes direct links to a creator's own challenge work
    // after a reload, rather than depending on the in-memory workspace cache.
    const lookupTimeout = window.setTimeout(() => {
      if (active && !cachedQuiz) setDetailLookupStatus('error');
    }, 15_000);
    void loadPublicChallenge(selectedQuizId)
      .then(() => { if (active) setDetailLookupStatus('idle'); })
      .catch(async () => {
        if (!active) return;
        // Firebase restores the persisted session asynchronously. Do not
        // convert a temporary unauthenticated state into a terminal lookup
        // failure before the creator identity is available.
        if (!authReady) return;
        if (!currentUser) {
          if (!cachedQuiz) setDetailLookupStatus('error');
          return;
        }
        try {
          const questionSet = await fetchQuizQuestionSet(selectedQuizId);
          if (!active) return;
          if (questionSet.quiz.creatorId !== currentUser.uid && !hasAdminRole(currentUser.roles)) {
            throw new Error('This challenge is not available to this account.');
          }
          setOwnedQuiz(questionSet.quiz);
          setDetailLookupStatus('idle');
        } catch {
          if (active && !cachedQuiz) setDetailLookupStatus('error');
        }
      });
    return () => { active = false; window.clearTimeout(lookupTimeout); };
  }, [activeView, selectedQuizId, loadPublicChallenge, currentUser?.uid, currentUser?.roles, authReady, cachedQuiz?.visibility]);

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

  if (!quiz && detailLookupStatus === 'loading') return <QuizDetailsSkeleton />;

  if (!quiz) return (
    <main className="mx-auto flex min-h-[60vh] max-w-[720px] flex-col items-center justify-center px-5 py-16 text-center">
      <div className="grid h-12 w-12 place-items-center rounded-2xl border border-[var(--quizare-accent-ink)]/40 bg-[var(--quizare-accent-ink)]/15 text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]"><AlertCircle className="h-5 w-5" /></div>
      <p className="mt-5 type-eyebrow text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">Challenge details</p>
      <h1 className="mt-2 font-display text-xl font-semibold text-neutral-950 dark:text-white">
        {quizDiscoveryStatus === 'error' || detailLookupStatus === 'error' ? 'Challenge data is unavailable' : 'This challenge could not be found'}
      </h1>
      <p className="mt-2 max-w-md text-sm leading-6 text-neutral-500 dark:text-neutral-400">
        {quizDiscoveryStatus === 'error' || detailLookupStatus === 'error'
          ? 'The challenge catalogue could not be loaded. Check your connection and try again.'
          : 'This link does not match a challenge available in the current environment. It may have been removed or may belong to another environment.'}
      </p>
      {selectedQuizId && (
        <div className="mt-6 w-full max-w-sm rounded-2xl border border-neutral-200 bg-white p-4 text-left dark:border-white/10 dark:bg-[var(--quizare-surface-ink)]">
          <p className="text-xs font-semibold text-[var(--quizare-brand-ink)] dark:text-white">Have a private invitation?</p>
          <p className="mt-1 text-[11px] leading-5 text-neutral-500 dark:text-neutral-400">Sign in and enter the invitation code to securely preview this challenge.</p>
          {isFirebaseAuthenticated ? (
            <form onSubmit={(event) => { event.preventDefault(); void handlePrivateChallengePreview(); }} className="mt-3 space-y-2">
              <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300" htmlFor="private-challenge-invite-code">Invitation code</label>
              <input id="private-challenge-invite-code" value={inviteCodeInput} onChange={(event) => { setInviteCodeInput(event.target.value.toUpperCase()); setPrivatePreviewError(''); }} autoComplete="off" className="h-11 w-full rounded-xl border border-neutral-200 bg-transparent px-3 text-xs outline-none focus:border-[var(--quizare-accent-strong)] dark:border-white/15" placeholder="Enter your invitation code" />
              {privatePreviewError && <p role="alert" className="text-[11px] text-red-600 dark:text-red-400">{privatePreviewError}</p>}
              <button type="submit" disabled={!inviteCodeInput.trim() || detailLookupStatus === 'loading'} className="inline-flex h-10 w-full items-center justify-center rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-xs font-bold text-white disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">{detailLookupStatus === 'loading' ? 'Verifying invitation…' : 'Preview private challenge'}</button>
            </form>
          ) : (
            <button type="button" onClick={() => setAuthModalOpen(true)} className="mt-3 h-10 w-full rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-xs font-bold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Sign in to continue</button>
          )}
        </div>
      )}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={() => navigate('discover')} className="rounded-xl bg-[var(--quizare-brand-ink)] px-5 py-3 text-xs font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Browse challenges</button>
        <button type="button" onClick={() => window.location.reload()} className="rounded-xl border border-neutral-200 px-5 py-3 text-xs font-semibold text-neutral-700 dark:border-white/15 dark:text-neutral-200">Reload catalogue</button>
      </div>
    </main>
  );

  const isHostOwnQuiz = Boolean(currentUser && quiz.creatorId === currentUser.uid);
  const isInstantCompetition = quiz.competitionMode === 'ADMIN_INSTANT_COMPETITION';
  const instantWinner = quiz.instantCompetition?.winner ?? null;
  const isCancelled = quiz.status === 'CANCELLED';
  const instantClosingTimeMs = Number.isFinite(Number(quiz.instantCompetition?.closingTimeMs))
    ? Number(quiz.instantCompetition?.closingTimeMs)
    : quiz.registrationDeadlineMs;
  const instantEndedWithoutWinner = isInstantCompetition
    && quiz.status === 'RESULTS_FINALIZED'
    && !instantWinner;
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

  const isRegistered = Boolean(
    currentUser &&
      registrations.some(
        (r) => r.quizId === quiz.id && r.userId === currentUser.uid && r.paymentStatus !== 'REFUNDED'
      )
  );

  const now = Date.now();
  const isLiveNow = isChallengeLiveNow(quiz, now);
  const sittingDuration = formatSittingDuration(
    quiz.questionCount,
    quiz.questionTimerSeconds,
    quiz.durationSeconds,
  );
  const timingSummary = getChallengeTimingSummary(quiz, now);
  const linkedCourseCount = Array.isArray(quiz.learningCourseIds) ? quiz.learningCourseIds.length : 0;
  const linkedLessonCount = Array.isArray(quiz.learningLessonIds) ? quiz.learningLessonIds.length : 0;
  const linkedTopicCount = Array.isArray(quiz.learningTopicIds) ? quiz.learningTopicIds.length : 0;
  const hasLinkedLearning = linkedCourseCount > 0 || linkedLessonCount > 0 || linkedTopicCount > 0;
  const learningSummary = [
    linkedCourseCount > 0 ? `${linkedCourseCount} ${linkedCourseCount === 1 ? 'course' : 'courses'}` : null,
    linkedLessonCount > 0 ? `${linkedLessonCount} ${linkedLessonCount === 1 ? 'lesson' : 'lessons'}` : null,
    linkedTopicCount > 0 ? `${linkedTopicCount} ${linkedTopicCount === 1 ? 'topic' : 'topics'}` : null,
  ].filter(Boolean).join(' · ');

  const eligibility = checkRegistrationEligibility(
    quiz,
    currentUser?.uid ?? null,
    registrations,
    now,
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

  const breadcrumbStatusLabel = isCancelled
    ? 'Cancelled'
    : isInstantCompetition && instantWinner
      ? 'Winner confirmed'
      : instantEndedWithoutWinner
        ? 'Closed — no winner'
        : rewardFundingPending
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
                            : quiz.status === 'REGISTRATION_OPEN' ? (isInstantCompetition ? 'Scheduled' : 'Registration open')
                              : quiz.status.replace(/_/g, ' ').toLowerCase();

  return (
    <main className="quizare-workspace mx-auto w-full max-w-[1100px] space-y-6 bg-[var(--quizare-canvas-warm)] px-4 py-6 dark:bg-transparent sm:px-6 sm:py-8">
      <PageBreadcrumb
        label="Knowledge challenges"
        mobileLabel="Challenges"
        onBack={() => navigate('discover')}
        trailing={
          <>
            <button
              type="button"
              onClick={() => void shareChallenge()}
              aria-label="Share challenge"
              title="Share challenge"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-600 transition hover:border-[var(--quizare-accent-strong)]/50 hover:text-[var(--quizare-brand-ink)] dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] dark:text-neutral-300 dark:hover:text-white sm:h-8 sm:w-auto sm:gap-1.5 sm:rounded-lg sm:px-2.5"
            >
              <Share2 aria-hidden="true" className="h-3.5 w-3.5" />
              <span className="hidden text-[10px] font-semibold sm:inline">Share</span>
            </button>
          </>
        }
      />

      <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <div className="min-w-0 space-y-5">
          <div className="min-w-0 space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">{quiz.categoryName} · {quiz.difficulty.toLowerCase()}</p>
            {isRewardChallenge && <span className="rounded-full bg-[var(--quizare-accent-ink)]/20 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">Reward Challenge</span>}
            {isInstantCompetition && <span className="rounded-full bg-[var(--quizare-brand-soft)] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--quizare-brand-ink)] dark:bg-[var(--quizare-accent-ink)]/20 dark:text-[var(--quizare-accent-ink)]">First Perfect Score Wins</span>}
          </div>
          <h1 className="mt-2 type-page-title text-[var(--quizare-brand-ink)] dark:text-white">{quiz.title}</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-neutral-600 dark:text-neutral-300">{quiz.description}</p>
          {Array.isArray(quiz.sponsors) && quiz.sponsors.filter((s) => /^https:\/\//i.test(s.websiteUrl) && s.name.trim().length >= 2).length > 0 && (
            <section data-testid="public-challenge-sponsors" aria-labelledby="challenge-sponsors-heading" className="mt-4 flex min-h-9 flex-wrap items-center gap-x-3 gap-y-2 border-y border-neutral-200/80 py-2.5 dark:border-white/10">
              <h2 id="challenge-sponsors-heading" className="shrink-0 text-[10px] font-bold uppercase tracking-[0.08em] text-neutral-500 dark:text-neutral-400">Supported by</h2>
              <ul className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
                {quiz.sponsors
                  .filter((s) => /^https:\/\//i.test(s.websiteUrl) && s.name.trim().length >= 2)
                  .slice(0, 10)
                  .map((sponsor) => {
                  const sponsorKey = sponsor.id || sponsor.websiteUrl;
                  const showLogo = Boolean(sponsor.logoUrl && /^https:\/\//i.test(sponsor.logoUrl) && !failedSponsorLogos[sponsorKey]);
                  return (
                  <li key={sponsorKey} className="min-w-0 max-w-full">
                    <a
                      href={sponsor.websiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${sponsor.name} (opens in a new tab)`}
                      className="inline-flex max-w-[220px] items-center gap-1.5 rounded-sm text-xs font-semibold text-neutral-700 underline-offset-2 transition hover:text-[var(--quizare-accent-text)] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--quizare-accent-strong)] dark:text-neutral-200 dark:hover:text-white"
                    >
                      {showLogo ? (
                        <img
                          src={sponsor.logoUrl}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          onError={() => {
                            setFailedSponsorLogos((prev) => ({ ...prev, [sponsorKey]: true }));
                          }}
                          className="h-5 w-5 shrink-0 rounded-full border border-neutral-200 bg-white object-contain p-0.5 dark:border-white/10"
                        />
                      ) : null}
                      <span className="truncate">{sponsor.name}</span>
                    </a>
                  </li>
                  );
                })}
              </ul>
            </section>
          )}
          <dl className="mt-5 grid grid-cols-2 gap-4 border-y border-neutral-200/80 py-3.5 dark:border-white/10 sm:grid-cols-4">
            <div>
              <dt className="text-[10px] font-bold uppercase tracking-[0.12em] text-neutral-500 dark:text-neutral-400">Questions</dt>
              <dd className="mt-1 text-sm font-bold tabular-nums text-[var(--quizare-brand-ink)] dark:text-white">{quiz.questionCount}</dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold uppercase tracking-[0.12em] text-neutral-500 dark:text-neutral-400">Per question</dt>
              <dd className="mt-1 text-sm font-bold tabular-nums text-[var(--quizare-brand-ink)] dark:text-white">{quiz.questionTimerSeconds}s</dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold uppercase tracking-[0.12em] text-neutral-500 dark:text-neutral-400">Est. sitting</dt>
              <dd className="mt-1 text-sm font-bold tabular-nums text-[var(--quizare-brand-ink)] dark:text-white">{sittingDuration}</dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold uppercase tracking-[0.12em] text-neutral-500 dark:text-neutral-400">Scoring</dt>
              <dd className="mt-1 text-sm font-bold tabular-nums text-[var(--quizare-brand-ink)] dark:text-white">{quiz.scoringConfig.pointsPerCorrect} pts / correct</dd>
            </div>
          </dl>
        </div>
        {isCancelled && (
          <div data-testid="instant-competition-cancelled-banner" role="status" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
            <p className="font-semibold">This competition has been cancelled by an administrator.</p>
            {quiz.instantCompetition?.cancelReason && <p className="mt-1 leading-5">{quiz.instantCompetition.cancelReason}</p>}
          </div>
        )}
        {instantWinner && (
          <div data-testid="instant-competition-winner-card" className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 dark:border-emerald-800/60 dark:bg-emerald-950/25 sm:p-5">
            <div className="flex items-start gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-600 text-white"><Trophy className="h-5 w-5" /></div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">Confirmed Winner · First Perfect Score</p>
                <p className="mt-1 font-display text-lg font-bold text-neutral-950 dark:text-white">{instantWinner.userName} <span className="text-xs font-normal text-neutral-600 dark:text-neutral-300">@{instantWinner.handle}</span></p>
                <p className="mt-1 text-xs text-neutral-700 dark:text-neutral-200">
                  {instantWinner.correctCount}/{instantWinner.totalQuestions} correct (100%) · {instantWinner.score} points · Confirmed {new Date(instantWinner.confirmedAtMs).toLocaleString()}
                </p>
              </div>
            </div>
          </div>
        )}
        {instantEndedWithoutWinner && (
          <div data-testid="instant-competition-no-winner-banner" role="status" className="rounded-2xl border border-neutral-200 bg-white p-4 text-xs text-neutral-700 dark:border-neutral-800 dark:bg-[var(--quizare-surface-ink)] dark:text-neutral-200">
            <p className="font-semibold text-neutral-950 dark:text-white">Competition closed — no winner</p>
            <p className="mt-1 leading-5 text-neutral-600 dark:text-neutral-400">The scheduled competition window ended without a 100% perfect score.</p>
          </div>
        )}
        <div className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-ink)]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-2.5 dark:border-white/[0.08]">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-neutral-500 dark:text-neutral-400">Schedule</p>
            <p className="text-xs font-semibold text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">{timingSummary}</p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">Starts (your local time)</p>
              <p className="mt-1 text-xs font-semibold tabular-nums text-neutral-900 dark:text-white">{new Date(quiz.startTimeMs).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</p>
              <p className="text-[11px] tabular-nums text-neutral-500">{new Date(quiz.startTimeMs).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</p>
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">{isInstantCompetition ? 'Competition closes' : 'Registration closes'}</p>
              <p className="mt-1 text-xs font-semibold tabular-nums text-neutral-900 dark:text-white">{new Date(isInstantCompetition ? instantClosingTimeMs : quiz.registrationDeadlineMs).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</p>
            </div>
          </div>
        </div>
        {hasLinkedLearning && (
          <section
            aria-label="Preparation for this challenge"
            data-testid="challenge-preparation-card"
            className="flex flex-col justify-between gap-4 rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-ink)] sm:flex-row sm:items-center sm:p-5"
          >
            <div className="flex min-w-0 items-start gap-3.5">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--quizare-brand-soft)] text-[var(--quizare-brand-ink)] dark:bg-[var(--quizare-accent-ink)]/15 dark:text-[var(--quizare-accent-ink)]">
                <BookOpen className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">
                  Challenge preparation
                </p>
                <h2 className="mt-1 font-display text-base font-semibold text-[var(--quizare-brand-ink)] dark:text-white">
                  Study linked learning materials
                </h2>
                <p className="mt-1 text-xs leading-5 text-neutral-600 dark:text-neutral-300">
                  Open this challenge&apos;s study pathway ({learningSummary}) on its own focused page.
                </p>
              </div>
            </div>
            <button
              type="button"
              data-testid="open-challenge-preparation-button"
              onClick={() => navigate('quiz-learn', quiz.id)}
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[var(--quizare-brand-ink)] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[var(--quizare-brand-soft-ink)] dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)] dark:hover:bg-[var(--quizare-accent-hover)]"
            >
              Open preparation
              <ArrowRight className="h-4 w-4" />
            </button>
          </section>
        )}
        </div>

        {/* Registration & Transparent Prize Pool Panel */}
        <aside className="min-w-0 space-y-5">
          <div className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)] sm:p-5 space-y-3">
            <div className="flex justify-end"><span className="status-pill border border-[var(--quizare-brand-hover)]/10 bg-[var(--quizare-brand-soft)] text-[var(--quizare-brand-hover)] dark:border-[var(--quizare-accent-ink)]/20 dark:bg-[var(--quizare-accent-ink)]/10 dark:text-[var(--quizare-accent-ink)]">{breadcrumbStatusLabel}</span></div>
            <div className="flex items-start justify-between gap-3 border-b border-neutral-100 pb-3 dark:border-neutral-800">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-neutral-500 dark:text-neutral-400 sm:text-[10px]">Entry fee</span>
                <p className="mt-1 font-display text-xl font-bold leading-tight tracking-[-0.04em] text-neutral-950 dark:text-white tabular-nums sm:text-2xl">
                  {quiz.entryFeeMinor === 0
                    ? 'Free Entry'
                    : formatMinorCurrency(quiz.entryFeeMinor, quiz.currency)}
                </p>
              </div>
              <div className="text-right tabular-nums">
                <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-neutral-500 dark:text-neutral-400 sm:text-[10px]">Participants</span>
                <p className="mt-1 inline-flex w-full items-center justify-end gap-1.5 font-display text-lg font-bold leading-tight tracking-[-0.035em] text-neutral-950 dark:text-white tabular-nums sm:text-xl">
                  <Users className="h-4 w-4 text-neutral-400" />
                  {quiz.registeredCount}
                </p>
              </div>
            </div>

            {isInstantCompetition ? (
              <div className="rounded-xl border border-[var(--quizare-accent-strong)]/25 bg-[var(--quizare-accent-ink)]/10 px-3 py-3 dark:border-[var(--quizare-accent-ink)]/20">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">First Perfect Completion Wins</p>
                <p className="mt-1 text-[11px] leading-5 text-neutral-700 dark:text-neutral-200">
                  Complete every question in one sitting with 100% accuracy once the competition opens. The first verified perfect completion wins immediately.
                </p>
                <p className="mt-1.5 text-[10px] text-neutral-500 dark:text-neutral-400">Published directly by an administrator without moderator review. Real-money payouts are not enabled.</p>
              </div>
            ) : isRewardChallenge && quiz.rewardChallenge ? <>
              <div className="rounded-xl bg-[var(--quizare-accent-ink)]/15 px-3 py-2.5 dark:bg-[var(--quizare-accent-ink)]/10">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)] sm:text-[11px]">Configured reward · illustrative</p>
                <strong className="mt-1 block font-display text-lg font-bold leading-tight tracking-[-0.03em] text-[var(--quizare-brand-ink)] dark:text-white sm:text-xl">{formatMinorCurrency(quiz.rewardChallenge.amountMinor, quiz.rewardChallenge.currency)}</strong>
                <p className="mt-1 text-[11px] text-neutral-600 dark:text-neutral-300">Displayed amount is illustrative. Real payments and prize disbursement are not active.</p>
              </div>
              <div className="rounded-xl border border-neutral-200 px-3 py-3 dark:border-neutral-800">
                <div className="flex items-center justify-between gap-2"><span className="text-xs text-neutral-500">Reward funding</span><strong className="text-xs">{quiz.rewardChallenge.fundingStatus === 'VERIFIED' ? (quiz.rewardChallenge.status === 'EXPIRED' ? 'Verified · awaiting refund review' : 'Verified') : quiz.rewardChallenge.fundingStatus === 'REFUND_PENDING' ? 'Refund pending' : quiz.rewardChallenge.fundingStatus === 'REFUNDED' ? 'Refunded' : ['FAILED', 'RECONCILIATION_REQUIRED'].includes(quiz.rewardChallenge.fundingStatus) ? 'Needs attention' : 'Pending verification'}</strong></div>
                <div className="mt-2 flex items-center justify-between gap-2"><span className="text-xs text-neutral-500">Challenge closes</span><strong className="text-xs">{new Date(quiz.rewardChallenge.endsAtMs).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })}</strong></div>
              </div>
              {rewardFundingPending && <p className="rounded-lg border border-[var(--quizare-warning-border)] bg-[var(--quizare-warning-surface)] px-3 py-2.5 text-[11px] leading-5 text-[var(--quizare-accent-deep)] dark:border-[var(--quizare-accent-ink)]/20 dark:bg-[var(--quizare-accent-ink)]/10 dark:text-[var(--quizare-accent-ink)]">{quiz.rewardChallenge?.fundingStatus === 'FAILED' ? 'Reward funding has not been verified. Registration and participation remain unavailable until the funding issue is resolved.' : 'This challenge is awaiting verified funding. Registration and participation are not yet available.'}</p>}
            </> : <>
              <div className="flex items-center justify-between rounded-xl bg-[var(--quizare-accent-ink)]/15 px-3 py-2.5 dark:bg-[var(--quizare-accent-ink)]/10">
                <span className="text-[11px] font-semibold text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)] sm:text-xs">Prize pool</span>
                <strong className="font-display text-base font-bold leading-tight tracking-[-0.02em] text-[var(--quizare-brand-ink)] dark:text-white sm:text-lg">{formatMinorCurrency(netPoolMinor, quiz.currency)}</strong>
              </div>
              {quiz.entryFeeMinor > 0 && <p className="text-[11px] leading-4 text-amber-700 dark:text-amber-400">Illustrative only. Paid entry is not enabled; no payments are collected.</p>}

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
              {canAdminPreviewQuiz(quiz, currentUser?.roles) && (
                <button
                  type="button"
                  data-testid="admin-preview-button"
                  onClick={() => navigate('live-arena', quiz.id)}
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[var(--quizare-accent-strong)]/40 bg-[var(--quizare-accent-ink)]/15 px-4 py-3 text-xs font-bold text-[var(--quizare-brand-ink)] transition-colors hover:bg-[var(--quizare-accent-ink)]/25 dark:text-[var(--quizare-accent-ink)]"
                >
                  <Play className="h-4 w-4" />
                  Preview as participant
                </button>
              )}
              {isCancelled ? (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-center text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                  Registration and participation are closed because this competition was cancelled.
                </div>
              ) : quiz.status === 'RESULTS_FINALIZED' ? (
                <button
                  type="button"
                  onClick={() => navigate('results', quiz.id)}
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 py-3 text-xs font-bold text-white transition-colors hover:bg-[var(--quizare-brand-hover)] dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)] dark:hover:bg-[var(--quizare-accent-hover)]"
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
                      className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[var(--quizare-brand-hover)] dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"
                    >
                      <Trophy className="h-4 w-4" />
                      View your submitted result
                    </button>
                  ) : isLiveNow ? (
                    <button
                      type="button"
                      data-testid="start-live-challenge-button"
                      onClick={() => navigate('live-arena', quiz.id)}
                      className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[var(--quizare-brand-hover)] dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"
                    >
                      <Play className="h-4 w-4" />
                      Start live challenge
                    </button>
                  ) : (
                    <div data-testid="scheduled-waiting-notice" className="rounded-lg border border-neutral-200 px-4 py-3 text-center text-xs text-neutral-600 dark:border-neutral-800 dark:text-neutral-300">
                      Your place is reserved. The challenge opens at {new Date(quiz.startTimeMs).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}.
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {(() => {
                    const isHostOwnQuiz = Boolean(currentUser && quiz.creatorId === currentUser.uid);
                    const openForInstant = isInstantCompetition
                      && (quiz.status === 'REGISTRATION_OPEN' || quiz.status === 'LIVE')
                      && !instantWinner;
                    const registrationIsOpen = (quiz.status === 'REGISTRATION_OPEN' || openForInstant)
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
                            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-neutral-950 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200"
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
                        className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors ${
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
      </section>


    </main>
  );
};
