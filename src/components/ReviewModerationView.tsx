import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Flag,
  Scale,
  XCircle,
} from 'lucide-react';
import { formatMinorCurrency } from '../config/brand';
import { useQuizare } from '../services/QuizareContext';
import { fetchResultReviewWorkspace, reviewParticipantResult, reviewRewardChallengeWinner, type ApiResultReviewWorkspace } from '../services/quizareApi';
import type { QuestionFlag } from '../types/domain';
import { canAccessPlatformOversight } from '../domain/view-access';

type FairPlayQueueItem = {
  quizId: string; attemptId: string; userName: string; riskScore: number;
  status: string; signals: string[]; appealNote?: string; moderatorDecisionNote?: string;
};

export const ReviewModerationView: React.FC = () => {
  const {
    currentUser,
    activeView,
    isFirebaseAuthenticated,
    authReady,
    quizzes,
    questionsByQuiz,
    refreshMyQuizWorkspace,
    getAnswerKeysForAuthorizedActor,
    submitReviewerAction,
    submitPlatformModerationAction,
    showToast,
  } = useQuizare();

  const [workspaceTab, setWorkspaceTab] = useState<'reviewer' | 'oversight' | 'fairplay'>('reviewer');
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [modNotes, setModNotes] = useState<Record<string, string>>({});
  const [flagReasons, setFlagReasons] = useState<Record<string, string>>({});
  const [flaggedItems, setFlaggedItems] = useState<Record<string, QuestionFlag[]>>({});
  const [trustedFairPlayCases, setTrustedFairPlayCases] = useState<FairPlayQueueItem[]>([]);
  const [fairPlayLoading, setFairPlayLoading] = useState(false);
  const [fairPlayError, setFairPlayError] = useState('');
  const [fairPlayDecisionNotes, setFairPlayDecisionNotes] = useState<Record<string, string>>({});
  const [fairPlayDecisionBusy, setFairPlayDecisionBusy] = useState<string | null>(null);
  const [rewardWorkspaces, setRewardWorkspaces] = useState<Record<string, ApiResultReviewWorkspace>>({});
  const [rewardReviewNotes, setRewardReviewNotes] = useState<Record<string, string>>({});
  const [rewardReviewBusy, setRewardReviewBusy] = useState<string | null>(null);
  const [rewardCandidateLoading, setRewardCandidateLoading] = useState<string | null>(null);
  const showToastRef = useRef(showToast);
  useEffect(() => { showToastRef.current = showToast; }, [showToast]);

  // Refresh the trusted workspace whenever the reviewer returns to this route.
  // A UID-only guard can leave a stale empty queue mounted after another actor
  // submits a new revision while this reviewer remains signed in.
  useEffect(() => {
    const uid = currentUser?.uid;
    if (activeView !== 'review' || !authReady || !isFirebaseAuthenticated || !uid) return;
    let active = true;
    void refreshMyQuizWorkspace().catch((error: unknown) => {
      if (active) showToastRef.current(error instanceof Error ? error.message : 'Your review workspace could not be loaded. Please refresh.', 'error');
    });
    return () => { active = false; };
  }, [activeView, authReady, isFirebaseAuthenticated, currentUser?.uid, refreshMyQuizWorkspace]);

  const isGlobalModerator = canAccessPlatformOversight(currentUser?.roles ?? []);
  const hasReviewerRole = currentUser?.roles.includes('REVIEWER') ?? false;
  const reviewQueue = quizzes.filter((q) =>
    q.reviewerId === currentUser?.uid && ['SUBMITTED_FOR_REVIEW', 'REVIEW_IN_PROGRESS'].includes(q.status)
  );

  // Platform moderators retain safety and integrity powers, but do not approve routine publication.
  const moderationQueue = quizzes.filter((q) =>
    isGlobalModerator && ['APPROVED', 'PUBLISHED', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'LIVE', 'COMPLETED'].includes(q.status)
  );
  const completedModerationQuizIds = moderationQueue
    .filter((quiz) => ['COMPLETED'].includes(quiz.status))
    .map((quiz) => quiz.id)
    .sort()
    .join(',');

  useEffect(() => {
    if (!isFirebaseAuthenticated) {
      setTrustedFairPlayCases([]);
      setFairPlayError('');
      setFairPlayLoading(false);
      return;
    }
    const quizIds = completedModerationQuizIds ? completedModerationQuizIds.split(',') : [];
    if (!quizIds.length) {
      setTrustedFairPlayCases([]);
      setFairPlayError('');
      setFairPlayLoading(false);
      return;
    }
    let active = true;
    setFairPlayLoading(true);
    setFairPlayError('');
    void Promise.all(quizIds.map(async (quizId) => {
      const workspace = await fetchResultReviewWorkspace(quizId);
      return workspace.fairPlayCases
        .filter((item) => ['FLAGGED_FOR_REVIEW', 'APPEAL_SUBMITTED'].includes(item.status))
        .map((item) => ({ ...item, quizId }));
    })).then((groups) => {
      if (active) setTrustedFairPlayCases(groups.flat());
    }).catch((error: unknown) => {
      if (active) setFairPlayError(error instanceof Error ? error.message : 'Unable to load trusted FairPlay evidence.');
    }).finally(() => {
      if (active) setFairPlayLoading(false);
    });
    return () => { active = false; };
  }, [isFirebaseAuthenticated, completedModerationQuizIds]);

  const fairPlayQueue = trustedFairPlayCases;

  const rewardModerationQuizIds = moderationQueue
    .filter((quiz) => quiz.challengeType === 'REWARD' && quiz.rewardChallenge)
    .map((quiz) => quiz.id)
    .sort()
    .join(',');

  useEffect(() => {
    if (!isFirebaseAuthenticated || !rewardModerationQuizIds) {
      setRewardWorkspaces({});
      return;
    }
    let active = true;
    const ids = rewardModerationQuizIds.split(',');
    void Promise.all(ids.map(async (quizId) => [quizId, await fetchResultReviewWorkspace(quizId)] as const))
      .then((entries) => {
        if (active) setRewardWorkspaces(Object.fromEntries(entries));
      })
      .catch((error: unknown) => {
        if (active) showToastRef.current(error instanceof Error ? error.message : 'Unable to load Reward Challenge winner review.', 'error');
      });
    return () => { active = false; };
  }, [isFirebaseAuthenticated, rewardModerationQuizIds]);

  const loadMoreRewardCandidates = async (quizId: string) => {
    const workspace = rewardWorkspaces[quizId];
    const cursor = workspace?.nextRewardCandidatesCursor;
    if (!workspace || !cursor || rewardCandidateLoading) return;
    setRewardCandidateLoading(quizId);
    try {
      const page = await fetchResultReviewWorkspace(quizId, null, null, cursor);
      setRewardWorkspaces((previous) => {
        const current = previous[quizId];
        if (!current) return previous;
        return {
          ...previous,
          [quizId]: {
            ...current,
            rewardCandidates: [
              ...current.rewardCandidates,
              ...page.rewardCandidates.filter((candidate) => !current.rewardCandidates.some((existing) => existing.attemptId === candidate.attemptId)),
            ],
            rewardCandidatesCount: page.rewardCandidatesCount,
            nextRewardCandidatesCursor: page.nextRewardCandidatesCursor,
            provisionalWinnerCandidate: page.provisionalWinnerCandidate ?? current.provisionalWinnerCandidate,
          },
        };
      });
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to load more Reward Challenge candidates.', 'error');
    } finally {
      setRewardCandidateLoading(null);
    }
  };

  const handleRewardWinnerDecision = async (quizId: string, decision: 'CONFIRM' | 'DISQUALIFIED') => {
    const note = (rewardReviewNotes[quizId] ?? '').trim();
    if (note.length < 8) {
      showToast('Record at least 8 characters explaining the winner decision.', 'error');
      return;
    }
    setRewardReviewBusy(quizId);
    try {
      const result = await reviewRewardChallengeWinner(quizId, decision, note);
      const workspace = await fetchResultReviewWorkspace(quizId);
      setRewardWorkspaces((previous) => ({ ...previous, [quizId]: workspace }));
      setRewardReviewNotes((previous) => ({ ...previous, [quizId]: '' }));
      showToast(result.message, 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to save the Reward Challenge winner decision.', 'error');
    } finally {
      setRewardReviewBusy(null);
    }
  };

  useEffect(() => {
    if (!isGlobalModerator) {
      setWorkspaceTab('reviewer');
      return;
    }
    if (moderationQueue.length > 0 && !hasReviewerRole && reviewQueue.length === 0) {
      setWorkspaceTab('oversight');
    }
  }, [currentUser?.uid, hasReviewerRole, isGlobalModerator, moderationQueue.length, reviewQueue.length]);

  const handleFairPlayDecision = async (
    item: FairPlayQueueItem,
    decision: 'CLEARED' | 'DISQUALIFIED',
    note: string,
  ) => {
    if (!isFirebaseAuthenticated) { showToast('Sign in with a moderator account to review FairPlay evidence.', 'error'); return; }
    const decisionNote = note.trim();
    if (decisionNote.length < 8) {
      showToast('Record at least 8 characters explaining the evidence and decision.', 'error');
      return;
    }
    setFairPlayDecisionBusy(item.attemptId);
    try {
      const result = await reviewParticipantResult(item.quizId, item.attemptId, decision, decisionNote);
      setTrustedFairPlayCases((previous) => previous.filter((entry) => entry.attemptId !== item.attemptId));
      setFairPlayDecisionNotes((previous) => ({ ...previous, [item.attemptId]: '' }));
      showToast(result.message, 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to save the trusted FairPlay decision.', 'error');
    } finally {
      setFairPlayDecisionBusy(null);
    }
  };

  const handleAddFlag = (quizId: string, questionId: string) => {
    const reason = (flagReasons[questionId] || '').trim();
    if (!reason) return;
    setFlaggedItems((prev) => {
      const existing = prev[quizId] ?? [];
      return {
        ...prev,
        [quizId]: [
          ...existing.filter((f) => f.questionId !== questionId),
          {
            questionId,
            flaggedBy: currentUser?.displayName || 'Reviewer',
            reason,
            resolved: false,
          },
        ],
      };
    });
    setFlagReasons((prev) => ({ ...prev, [questionId]: '' }));
    showToast('Question flagged for creator clarification.', 'neutral');
  };

  return (
    <main className="quizare-workspace mx-auto w-full max-w-[1100px] px-4 py-6 sm:px-6 sm:py-8 space-y-6 sm:space-y-8">
      <div className="flex flex-col gap-3 border-b border-neutral-200 pb-4 dark:border-neutral-800 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:pb-5">
        <div>
          <h1 className="type-page-title text-neutral-950 dark:text-white">
            Quality & Integrity Workbench
          </h1>
          <p className="mt-1 max-w-2xl text-[11px] leading-5 text-neutral-500 sm:text-xs dark:text-neutral-400">
            Independent question review opens publication. Platform oversight remains responsible for safety actions and evidence-based FairPlay decisions.
          </p>
        </div>

        <nav aria-label="Review workspace sections" className={`quizare-workspace-tabs grid w-full gap-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-1 shadow-sm ${isGlobalModerator ? 'grid-cols-3' : 'grid-cols-1'}`}>
          {[
            ...(hasReviewerRole || reviewQueue.length > 0 ? [{ id: 'reviewer' as const, label: `Assigned reviews (${reviewQueue.length})` }] : []),
            ...(isGlobalModerator ? [
              { id: 'oversight' as const, label: `Platform oversight (${moderationQueue.length})` },
              { id: 'fairplay' as const, label: `FairPlay (${fairPlayQueue.length})` },
            ] : []),
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setWorkspaceTab(t.id as typeof workspaceTab)}
              className={`min-w-0 rounded-lg px-2 py-2.5 text-center text-[10px] font-semibold leading-tight transition-colors sm:px-3 sm:text-xs ${
                workspaceTab === t.id
                  ? 'bg-[var(--quizare-brand-ink)] text-white shadow-sm dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </div>

      <section aria-label="Review workload overview" className="quizare-review-overview">
        <div className="quizare-review-overview-heading">
          <p className="type-eyebrow">Workload snapshot</p>
          <p className="text-xs ui-text-muted">Queues currently available to this workspace</p>
        </div>
        <div className="quizare-review-overview-grid">
          {(hasReviewerRole || reviewQueue.length > 0) && <div><span className="type-meta">Assigned reviews</span><strong>{reviewQueue.length}</strong></div>}
          {isGlobalModerator && <>
            <div><span className="type-meta">Oversight queue</span><strong>{moderationQueue.length}</strong></div>
            <div><span className="type-meta">FairPlay cases</span><strong>{fairPlayQueue.length}</strong></div>
          </>}
        </div>
      </section>

      {/* Reviewer Interface */}
      {workspaceTab === 'reviewer' && (
        <section className="space-y-3 sm:space-y-4">
          {reviewQueue.length === 0 ? (
            <div className="rounded-xl border border-neutral-200 bg-white p-8 text-center text-xs text-neutral-500 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
              No knowledge challenges are currently awaiting independent question review.
            </div>
          ) : (
            reviewQueue.map((quiz) => {
              const questions = questionsByQuiz[quiz.id] ?? [];
              const keys = getAnswerKeysForAuthorizedActor(quiz.id);
              const keyMap = new Map(keys.map((k) => [k.questionId, k]));
              const flags = flaggedItems[quiz.id] ?? quiz.questionFlags;
              const isCreator = currentUser?.uid === quiz.creatorId;

              return (
                <article
                  key={quiz.id}
                  className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)] space-y-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-neutral-100 pb-4 dark:border-neutral-800">
                    <div>
                      <p className="text-xs text-neutral-500">
                        {quiz.categoryName} · Contributor: {quiz.creatorName} · Assigned independent reviewer: {quiz.reviewerName}
                      </p>
                      <h2 className="mt-1 font-display text-lg font-semibold text-neutral-950 dark:text-white">
                        {quiz.title}
                      </h2>
                    </div>
                    <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                      {quiz.status.replace(/_/g, ' ')}
                    </span>
                  </div>

                  {isCreator && (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
                      Separation of duties: You contributed this challenge. Switch to the assigned independent reviewer account ({quiz.reviewerName}) to assess or flag its questions.
                    </p>
                  )}

                  <div className="space-y-3">
                    {questions.map((q, idx) => {
                      const key = keyMap.get(q.id);
                      const existingFlag = flags.find((f) => f.questionId === q.id);
                      return (
                        <div
                          key={q.id}
                          className="rounded-xl border border-neutral-200 p-3 dark:border-neutral-800 space-y-2 sm:p-4"
                        >
                          <div className="flex items-center justify-between text-xs text-neutral-500">
                            <span>
                              Q{idx + 1} · {q.difficulty} · {q.timerSeconds}s
                            </span>
                            {existingFlag && (
                              <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                                <Flag className="h-3 w-3" /> Flagged: {existingFlag.reason}
                              </span>
                            )}
                          </div>
                          <p className="text-[13px] font-medium leading-5 text-neutral-950 sm:text-sm dark:text-white">{q.prompt}</p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-neutral-600 dark:text-neutral-300">
                            {q.options.map((opt, oIdx) => (
                              <div
                                key={oIdx}
                                className={`rounded px-2.5 py-1.5 border ${
                                  key && key.correctOptionIndex === oIdx
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300'
                                    : 'border-neutral-100 dark:border-neutral-800'
                                }`}
                              >
                                {String.fromCharCode(65 + oIdx)}. {opt}
                              </div>
                            ))}
                          </div>
                          {key && (
                            <p className="text-xs text-neutral-500">
                              Source: {key.sourceReference}
                            </p>
                          )}

                          <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center">
                            <input
                              type="text"
                              aria-label={`Flag note for question ${idx + 1}`}
                              value={flagReasons[q.id] || ''}
                              onChange={(e) =>
                                setFlagReasons((prev) => ({ ...prev, [q.id]: e.target.value }))
                              }
                              placeholder="Flag ambiguity, factual issue, or weak source..."
                              className="min-h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs dark:border-neutral-800 dark:bg-neutral-950 dark:text-white sm:min-w-0 sm:flex-1"
                            />
                            <button
                              type="button"
                              onClick={() => handleAddFlag(quiz.id, q.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:text-neutral-300"
                            >
                              <Flag className="h-3 w-3" /> Flag
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="space-y-3 border-t border-neutral-100 pt-4 dark:border-neutral-800">
                    <input
                      type="text"
                      aria-label={`Reviewer summary note for ${quiz.title}`}
                      value={reviewNotes[quiz.id] || ''}
                      onChange={(e) =>
                        setReviewNotes((prev) => ({ ...prev, [quiz.id]: e.target.value }))
                      }
                      placeholder="Summarise accuracy, answer validity, source quality and fairness..."
                      className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await submitReviewerAction({
                            quizId: quiz.id,
                            decision: 'APPROVED',
                            note: reviewNotes[quiz.id] || 'All questions and citations verified.',
                            flags,
                          });
                          showToast(res.message, res.ok ? 'success' : 'error');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve question set
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await submitReviewerAction({
                            quizId: quiz.id,
                            decision: 'CHANGES_REQUESTED',
                            note: reviewNotes[quiz.id] || 'Please address flagged questions.',
                            flags,
                          });
                          showToast(res.message, res.ok ? 'neutral' : 'error');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 px-4 py-2 text-xs font-medium text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300"
                      >
                        Request Changes
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </section>
      )}

      {/* Moderator Interface */}
      {isGlobalModerator && workspaceTab === 'oversight' && (
        <section className="space-y-3 sm:space-y-4">
          {moderationQueue.length === 0 ? (
            <div className="rounded-xl border border-neutral-200 bg-white p-8 text-center text-xs text-neutral-500 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
              No active challenges currently require platform oversight. Publication is opened directly by independent reviewer approval.
            </div>
          ) : moderationQueue.map((quiz) => (
            <div
              key={quiz.id}
              className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)] space-y-3 sm:p-5 sm:space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-neutral-500">
                    Host: {quiz.creatorName} · Reviewer: {quiz.reviewerName}
                  </p>
                  <h2 className="mt-1 font-display text-base font-semibold text-neutral-950 dark:text-white">
                    {quiz.title}
                  </h2>
                  <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400 tabular-nums">
                    {quiz.challengeType === 'REWARD' && quiz.rewardChallenge
                      ? <>Reward: {formatMinorCurrency(quiz.rewardChallenge.amountMinor, quiz.rewardChallenge.currency)} · One winner · Funding: {quiz.rewardChallenge.fundingStatus.replace(/_/g, ' ')} · Closes: {new Date(quiz.rewardChallenge.endsAtMs).toLocaleString()}</>
                      : <>Entry: {formatMinorCurrency(quiz.entryFeeMinor, quiz.currency)} · Split: {quiz.prizeSplit.firstPercent}/{quiz.prizeSplit.secondPercent}/{quiz.prizeSplit.thirdPercent} · Cutoff: {new Date(quiz.registrationDeadlineMs).toLocaleString()}</>}
                  </p>
                </div>
                <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                  {quiz.challengeType === 'REWARD' && quiz.rewardChallenge
                    ? quiz.rewardChallenge.status.replace(/_/g, ' ')
                    : quiz.status.replace(/_/g, ' ')}
                </span>
              </div>

              {quiz.challengeType === 'REWARD' && quiz.rewardChallenge && (() => {
                const workspace = rewardWorkspaces[quiz.id];
                const claim = workspace?.rewardClaim;
                const candidates = workspace?.rewardCandidates ?? [];
                const currentCandidate = workspace?.provisionalWinnerCandidate ?? candidates.find((candidate) => candidate.attemptId === claim?.provisionalWinnerAttemptId);
                const busy = rewardReviewBusy === quiz.id;
                const note = rewardReviewNotes[quiz.id] ?? '';
                return (
                  <section className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/60 p-3 dark:border-amber-900/60 dark:bg-amber-950/20 sm:p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-amber-900 dark:text-amber-300">Reward Challenge · Single-winner review</p>
                        <p className="mt-0.5 text-xs text-amber-800 dark:text-amber-200">
                          {formatMinorCurrency(quiz.rewardChallenge.amountMinor, quiz.rewardChallenge.currency)} · First perfect score wins
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button type="button" onClick={async () => {
                          try {
                            const refreshed = await fetchResultReviewWorkspace(quiz.id);
                            setRewardWorkspaces((previous) => ({ ...previous, [quiz.id]: refreshed }));
                          } catch (error) {
                            showToast(error instanceof Error ? error.message : 'Unable to refresh winner review.', 'error');
                          }
                        }} className="rounded-md border border-amber-300 px-2.5 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:text-amber-300 dark:hover:bg-amber-950/40">
                          Refresh
                        </button>
                        <span className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                          {claim ? claim.status.replace(/_/g, ' ') : 'No qualifying claim'}
                        </span>
                      </div>
                    </div>
                    {!workspace ? (
                      <p className="text-xs text-neutral-500">Loading accepted perfect-score candidates…</p>
                    ) : (
                      <>
                        <p className="text-xs text-neutral-600 dark:text-neutral-300">
                          {candidates.length} of {workspace.rewardCandidatesCount} qualifying perfect-score candidate(s) loaded in server-accepted order.
                          {claim?.provisionalWinnerAttemptId ? ' The current provisional winner requires a human decision.' : ' No provisional winner is currently awaiting review.'}
                        </p>
                        {!workspace.rewardReviewReady && (
                          <p className="rounded-md border border-amber-200 bg-white/80 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-neutral-950/40 dark:text-amber-300">
                            Winner review is locked while final submissions finish scoring ({workspace.rewardScoringProgress.scored}/{workspace.rewardScoringProgress.accepted}). This ensures no earlier accepted perfect score is overlooked.
                          </p>
                        )}
                        {candidates.length > 0 && (
                          <ol className="space-y-1.5">
                            {candidates.map((candidate) => (
                              <li key={candidate.attemptId} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200/70 bg-white/80 px-3 py-2 text-xs dark:border-amber-900/50 dark:bg-neutral-950/40">
                                <span className="min-w-0 text-neutral-800 dark:text-neutral-200">
                                  <strong>#{candidate.acceptedOrdinal} {candidate.userName}</strong>
                                  <span className="ml-2 text-neutral-500">Accepted #{candidate.acceptedOrdinal}</span>
                                  {candidate.attemptId === claim?.provisionalWinnerAttemptId && <span className="ml-2 font-semibold text-amber-700 dark:text-amber-300">Provisional winner</span>}
                                </span>
                                <span className="text-neutral-500">{candidate.reviewStatus ?? candidate.completionStatus ?? 'Awaiting review'}</span>
                              </li>
                            ))}
                          </ol>
                        )}
                        {workspace.nextRewardCandidatesCursor && (
                          <div className="flex justify-center">
                            <button type="button" disabled={rewardCandidateLoading !== null} onClick={() => void loadMoreRewardCandidates(quiz.id)} className="rounded-lg border border-amber-300 px-3 py-2 text-xs font-semibold text-amber-800 disabled:opacity-50 dark:border-amber-800 dark:text-amber-300">
                              {rewardCandidateLoading === quiz.id ? 'Loading candidates…' : 'Load more candidates'}
                            </button>
                          </div>
                        )}
                        {claim?.status === 'RESERVED' && currentCandidate?.fairPlayCase && (
                          <div className="space-y-1 rounded-md border border-amber-200 bg-white/80 p-3 text-xs dark:border-amber-900/60 dark:bg-neutral-950/40">
                            <p className="font-semibold text-amber-800 dark:text-amber-300">
                              FairPlay evidence · {currentCandidate.fairPlayCase.status.replace(/_/g, ' ')} · Signal score {currentCandidate.fairPlayCase.riskScore}/100
                            </p>
                            <ul className="list-disc space-y-1 pl-4 text-neutral-600 dark:text-neutral-300">
                              {currentCandidate.fairPlayCase.signals.map((signal, index) => <li key={index}>{signal}</li>)}
                            </ul>
                            {currentCandidate.fairPlayCase.appealNote && (
                              <p className="text-neutral-700 dark:text-neutral-200"><strong>Participant appeal:</strong> {currentCandidate.fairPlayCase.appealNote}</p>
                            )}
                          </div>
                        )}
                        {claim?.status === 'RESERVED' && currentCandidate && (
                          <div className="space-y-2 border-t border-amber-200 pt-3 dark:border-amber-900/60">
                            <p className="text-xs text-neutral-700 dark:text-neutral-200">
                              Review <strong>{currentCandidate.userName}</strong> against the attempt record and any FairPlay evidence before deciding.
                            </p>
                            <textarea
                              aria-label={`Reward winner review note for ${quiz.title}`}
                              value={note}
                              onChange={(event) => setRewardReviewNotes((previous) => ({ ...previous, [quiz.id]: event.target.value }))}
                              rows={2}
                              maxLength={1000}
                              placeholder="Record the evidence reviewed and the reason for your decision…"
                              className="w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs text-neutral-900 dark:border-amber-900 dark:bg-neutral-950 dark:text-white"
                            />
                            <div className="flex flex-wrap gap-2">
                              <button type="button" disabled={busy || rewardReviewBusy !== null || note.trim().length < 8 || !workspace.rewardReviewReady} onClick={() => void handleRewardWinnerDecision(quiz.id, 'CONFIRM')} className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-40">
                                {busy ? 'Saving…' : 'Verify & confirm winner'}
                              </button>
                              <button type="button" disabled={busy || rewardReviewBusy !== null || note.trim().length < 8 || !workspace.rewardReviewReady} onClick={() => void handleRewardWinnerDecision(quiz.id, 'DISQUALIFIED')} className="rounded-lg border border-red-300 px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400 disabled:opacity-40">
                                Disqualify & promote next
                              </button>
                            </div>
                          </div>
                        )}
                        {claim?.status === 'CONFIRMED' && (
                          <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300">Winner verified. Payment remains pending payout integration.</p>
                        )}
                      </>
                    )}
                  </section>
                );
              })()}

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  aria-label={`Platform moderation note for ${quiz.title}`}
                  value={modNotes[quiz.id] || ''}
                  onChange={(e) =>
                    setModNotes((prev) => ({ ...prev, [quiz.id]: e.target.value }))
                  }
                  placeholder="Document a platform safety or integrity concern before taking action..."
                  className="flex-1 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                />
                {quiz.status === 'APPROVED' && quiz.challengeType === 'REWARD' && quiz.rewardChallenge?.fundingStatus !== 'VERIFIED' && (
                  <p className="self-center text-xs text-amber-700 dark:text-amber-300">Awaiting verified reward funding before registration can open.</p>
                )}

                {quiz.status !== 'SUSPENDED' && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await submitPlatformModerationAction({
                        quizId: quiz.id,
                        decision: 'SUSPENDED',
                        note: modNotes[quiz.id] || 'Suspended pending platform integrity review.',
                      });
                      showToast(res.message, res.ok ? 'neutral' : 'error');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400 whitespace-nowrap shrink-0"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Suspend
                  </button>
                )}
              </div>
            </div>
          ))}
        </section>
      )}

      {/* FairPlay Evidence & Appeal Queue */}
      {isGlobalModerator && workspaceTab === 'fairplay' && (
        <section className="space-y-4">
          <div className="rounded-xl border border-neutral-200 bg-white p-4 text-xs text-neutral-600 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)] dark:text-neutral-400 flex items-start gap-2.5">
            <Scale className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <span>
              FairPlay provides advisory signals only (such as timing clusters, duplicate sessions and focus-loss counts). A human moderator must review the underlying evidence and any participant appeal before making an eligibility decision.
            </span>
          </div>

          {fairPlayError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{fairPlayError}</p>}
          {fairPlayLoading && <p className="text-xs text-neutral-500">Loading trusted FairPlay evidence…</p>}
          {!fairPlayLoading && fairPlayQueue.length === 0 && !fairPlayError && (
            <div className="rounded-xl border border-neutral-200 bg-white p-8 text-center text-xs text-neutral-500 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
              No open FairPlay cases require a moderator decision.
            </div>
          )}
          {fairPlayQueue.map((fp) => {
            const note = fairPlayDecisionNotes[fp.attemptId] ?? '';
            const isBusy = fairPlayDecisionBusy === fp.attemptId;
            return (
              <div
                key={fp.attemptId}
                className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)] space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-semibold text-neutral-950 dark:text-white">
                      {fp.userName} · Attempt {fp.attemptId}
                    </h3>
                    <p className="text-xs text-neutral-500 tabular-nums">
                      Advisory signal score: {fp.riskScore}/100 · Status: {fp.status.replace(/_/g, ' ')}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="h-3.5 w-3.5" /> Human decision required
                  </span>
                </div>

                <ul className="list-disc pl-5 text-xs text-neutral-600 dark:text-neutral-300 space-y-1">
                  {fp.signals.map((sig, i) => (
                    <li key={i}>{sig}</li>
                  ))}
                </ul>

                {fp.appealNote && (
                  <p className="rounded-lg bg-neutral-50 p-3 text-xs text-neutral-700 dark:bg-neutral-900 dark:text-neutral-300">
                    <strong>Participant appeal:</strong> {fp.appealNote}
                  </p>
                )}

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-neutral-600 dark:text-neutral-300">Moderator evidence and decision note</span>
                  <textarea
                    aria-label={`Moderator FairPlay decision note for ${fp.userName}`}
                    value={note}
                    onChange={(event) => setFairPlayDecisionNotes((previous) => ({ ...previous, [fp.attemptId]: event.target.value }))}
                    rows={3}
                    maxLength={1000}
                    placeholder="Record the evidence reviewed, the participant's explanation and the reasons for a proportionate decision…"
                    className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-900 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                  />
                </label>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isBusy || fairPlayDecisionBusy !== null || note.trim().length < 8}
                    onClick={() => void handleFairPlayDecision(fp, 'CLEARED', note)}
                    className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {isBusy ? 'Saving…' : 'Clear & Reinstate'}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy || fairPlayDecisionBusy !== null || note.trim().length < 8}
                    onClick={() => void handleFairPlayDecision(fp, 'DISQUALIFIED', note)}
                    className="rounded-lg border border-red-300 px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-red-900 dark:text-red-400"
                  >
                    Disqualify Result
                  </button>
                </div>
              </div>
            );
          })}


        </section>
      )}
    </main>
  );
};
