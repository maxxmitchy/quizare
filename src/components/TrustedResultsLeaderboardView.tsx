import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, Clock3, LoaderCircle, ShieldCheck, Trophy } from "lucide-react";
import { formatMinorCurrency } from "../config/brand";
import { PageBreadcrumb } from "./PageBreadcrumb";
import { useQuizare } from "../services/QuizareContext";
import type { InstantCompetitionWinner, QuizStatus } from "../types/domain";
import { canAccessPlatformOversight } from "../domain/view-access";
import {
  closeCompetitionForResults, fetchMyResults, fetchMyChallengeDisputes, fetchResultReviewWorkspace, submitFairPlayAppealThroughApi, submitChallengeDispute,
  fetchVerifiedLeaderboard, finalizeCompetitionResults, resolveCompetitionTie,
  reviewParticipantResult, submitFairPlayDisqualificationAppeal, fetchMyFairPlayDisqualificationAppeals,
  fetchFairPlayDisqualificationAppealsQueue, decideFairPlayDisqualificationAppeal,
  type ApiLeaderboardEntry, type ApiModerationResult,
  type ApiResultReviewWorkspace, type ApiDisputeType, type ApiMyChallengeDispute,
  type ApiFairPlayDisqualificationAppeal, type ApiFairPlayAppealOutcome,
} from "../services/quizareApi";

export const TrustedResultsLeaderboardView: React.FC = () => {
  const { selectedQuizId, quizzes, quizDiscoveryStatus, currentUser, navigate, showToast } = useQuizare();
  const quiz = quizzes.find((item) => item.id === selectedQuizId);
  // Result review is a platform-wide oversight capability. Legacy
  // per-challenge moderator assignments remain readable for old records but
  // must not grant access to result moderation or finalization.
  const isModerator = currentUser ? canAccessPlatformOversight(currentUser.roles) : false;
  const [workspace, setWorkspace] = useState<ApiResultReviewWorkspace | null>(null);
  const [remoteStatus, setRemoteStatus] = useState<QuizStatus | null>(null);
  const [leaderboard, setLeaderboard] = useState<ApiLeaderboardEntry[]>([]);
  const [leaderboardCursor, setLeaderboardCursor] = useState<string | null>(null);
  const [leaderboardCount, setLeaderboardCount] = useState(0);
  const [myPublishedEntry, setMyPublishedEntry] = useState<ApiLeaderboardEntry | null>(null);
  const [instantWinner, setInstantWinner] = useState<InstantCompetitionWinner | null>(null);
  const [endedWithoutWinner, setEndedWithoutWinner] = useState(false);
  const [loadingMoreLeaderboard, setLoadingMoreLeaderboard] = useState(false);
  const [myResults, setMyResults] = useState<ApiModerationResult[]>([]);
  const [myDisputes, setMyDisputes] = useState<ApiMyChallengeDispute[]>([]);
  const [myFairPlayAppeals, setMyFairPlayAppeals] = useState<ApiFairPlayDisqualificationAppeal[]>([]);
  const [moderatorAppeals, setModeratorAppeals] = useState<ApiFairPlayDisqualificationAppeal[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loadingMoreResults, setLoadingMoreResults] = useState(false);
  const [loadingMoreFairPlayCases, setLoadingMoreFairPlayCases] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [appealNotes, setAppealNotes] = useState<Record<string, string>>({});
  const [stage2Evidence, setStage2Evidence] = useState<Record<string, string>>({});
  const [appealDecisionNotes, setAppealDecisionNotes] = useState<Record<string, string>>({});
  const [disputeType, setDisputeType] = useState<ApiDisputeType>("RESULT");
  const [selectedDisputeAttemptId, setSelectedDisputeAttemptId] = useState("");
  const [disputeReason, setDisputeReason] = useState("");
  const [disputeEvidence, setDisputeEvidence] = useState("");
  const [tieNotes, setTieNotes] = useState<Record<number, string>>({});
  const [tieOrders, setTieOrders] = useState<Record<number, string[]>>({});

  const refresh = useCallback(async () => {
    if (!quiz) return;
    setLoading(true);
    setError(null);
    try {
      let status = quiz.status;
      if (isModerator) {
        setMyDisputes([]);
        setMyFairPlayAppeals([]);
        const [data, appealsQueue] = await Promise.all([
          fetchResultReviewWorkspace(quiz.id),
          fetchFairPlayDisqualificationAppealsQueue().catch(() => ({ appeals: [], nextCursor: null })),
        ]);
        setWorkspace(data);
        setModeratorAppeals(appealsQueue.appeals.filter((item) => item.quizId === quiz.id));
        status = data.quiz.status;
        setRemoteStatus(status);
        setTieOrders((previous) => {
          const next = { ...previous };
          const groups = new Map<number, ApiModerationResult[]>();
          for (const result of data.results.filter((item) => item.completionStatus === "VERIFIED")) {
            groups.set(result.score, [...(groups.get(result.score) ?? []), result]);
          }
          for (const [score, group] of groups) {
            if (group.length > 1) {
              const currentIds = group.map((item) => item.attemptId);
              const retained = (next[score] ?? []).filter((id) => currentIds.includes(id));
              next[score] = [...retained, ...currentIds.filter((id) => !retained.includes(id))];
            }
          }
          return next;
        });
      } else {
        setWorkspace(null);
        setModeratorAppeals([]);
        setRemoteStatus(status);
        const [results, disputes, appeals] = await Promise.all([
          fetchMyResults(quiz.id),
          fetchMyChallengeDisputes(quiz.id),
          fetchMyFairPlayDisqualificationAppeals(quiz.id).catch(() => []),
        ]);
        setMyResults(results);
        setMyDisputes(disputes);
        setMyFairPlayAppeals(appeals);
      }
      if (status === "RESULTS_FINALIZED") {
        const board = await fetchVerifiedLeaderboard(quiz.id);
        setLeaderboard(board.leaderboard);
        setLeaderboardCursor(board.nextCursor);
        setLeaderboardCount(board.participantCount);
        setMyPublishedEntry(board.myEntry);
        setInstantWinner(board.instantCompetitionWinner ?? quiz.instantCompetition?.winner ?? null);
        setEndedWithoutWinner(Boolean(board.endedWithoutWinner));
      } else {
        setLeaderboard([]);
        setLeaderboardCursor(null);
        setLeaderboardCount(0);
        setMyPublishedEntry(null);
        setInstantWinner(quiz.instantCompetition?.winner ?? null);
        setEndedWithoutWinner(false);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load challenge results.");
    } finally {
      setLoading(false);
    }
  }, [quiz?.id, quiz?.status, isModerator]);

  useEffect(() => { void refresh(); }, [refresh]);

  const effectiveStatus = workspace?.quiz.status ?? remoteStatus ?? quiz?.status ?? "DRAFT";
  const disputeEvidenceReferences = Array.from(new Set(disputeEvidence.split(",").map((value) => value.trim()).filter(Boolean)));
  const disputeRequiresAttempt = disputeType === "RESULT" || disputeType === "FAIRPLAY";
  const selectedDisputeAttempt = myResults.find((item) => item.attemptId === selectedDisputeAttemptId);
  const disputeAttemptId = myResults.length === 1 ? myResults[0]?.attemptId : selectedDisputeAttempt?.attemptId;
  const loadMoreLeaderboard = async () => {
    if (!quiz || !leaderboardCursor || loadingMoreLeaderboard) return;
    setLoadingMoreLeaderboard(true);
    setError(null);
    try {
      const page = await fetchVerifiedLeaderboard(quiz.id, leaderboardCursor);
      setLeaderboard((previous) => [
        ...previous,
        ...page.leaderboard.filter((entry) => !previous.some((existing) => existing.attemptId === entry.attemptId)),
      ]);
      setLeaderboardCursor(page.nextCursor);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Unable to load more verified standings.";
      setError(message);
      showToast(message, "error");
    } finally {
      setLoadingMoreLeaderboard(false);
    }
  };

  const unresolvedCount = workspace?.unresolvedResultsCount ?? 0;
  const tieGroups = useMemo(() => {
    if (!workspace || workspace.quiz.tieBreakerRule !== "MODERATOR_REVIEW") return [];
    const groups = new Map<number, ApiModerationResult[]>();
    for (const item of workspace.results.filter((result) => result.completionStatus === "VERIFIED")) {
      groups.set(item.score, [...(groups.get(item.score) ?? []), item]);
    }
    return [...groups.entries()].filter(([, group]) => group.length > 1 && group.some((item) => !Number.isInteger(item.moderatorRank)));
  }, [workspace]);

  const loadMoreFairPlayCases = async () => {
    const cursor = workspace?.nextFairPlayCursor;
    if (!quiz || !workspace || !cursor || loadingMoreFairPlayCases || busy) return;
    setLoadingMoreFairPlayCases(true);
    setError(null);
    try {
      const page = await fetchResultReviewWorkspace(quiz.id, null, cursor);
      setWorkspace((previous) => previous ? {
        ...previous,
        fairPlayCases: [
          ...previous.fairPlayCases,
          ...page.fairPlayCases.filter((item) => !previous.fairPlayCases.some((existing) => existing.id === item.id)),
        ],
        fairPlayCasesCount: page.fairPlayCasesCount,
        unresolvedFairPlayCasesCount: page.unresolvedFairPlayCasesCount,
        nextFairPlayCursor: page.nextFairPlayCursor,
      } : page);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Unable to load the next FairPlay review page.";
      setError(message);
      showToast(message, "error");
    } finally {
      setLoadingMoreFairPlayCases(false);
    }
  };

  const loadMoreResults = async () => {
    const cursor = workspace?.nextResultsCursor;
    if (!quiz || !workspace || !cursor || loadingMoreResults || busy) return;
    setLoadingMoreResults(true);
    setError(null);
    try {
      const page = await fetchResultReviewWorkspace(quiz.id, cursor);
      setWorkspace((previous) => previous ? {
        ...previous,
        results: [
          ...previous.results,
          ...page.results.filter((item) => !previous.results.some((existing) => existing.attemptId === item.attemptId)),
        ],
        nextResultsCursor: page.nextResultsCursor,
        unresolvedFairPlayCasesCount: page.unresolvedFairPlayCasesCount,
        canFinalize: page.canFinalize,
      } : page);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Unable to load the next participant page.";
      setError(message);
      showToast(message, "error");
    } finally {
      setLoadingMoreResults(false);
    }
  };

  const perform = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      showToast(success, "success");
      await refresh();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "The action could not be completed.";
      setError(message);
      showToast(message, "error");
    } finally {
      setBusy(false);
    }
  };

  if (!quiz) return (
    <main className="mx-auto flex min-h-[60vh] max-w-[720px] flex-col items-center justify-center px-5 py-16 text-center">
      <div className="grid h-12 w-12 place-items-center rounded-2xl border border-[var(--quizare-accent-ink)]/40 bg-[var(--quizare-accent-ink)]/15 text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]"><Trophy className="h-5 w-5" /></div>
      <p className="mt-5 type-eyebrow text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">Challenge results</p>
      <h1 className="mt-2 font-display text-xl font-semibold text-neutral-950 dark:text-white">
        {quizDiscoveryStatus === "loading" ? "Finding this challenge…" : quizDiscoveryStatus === "error" ? "Challenge data is unavailable" : "This challenge isn't available here"}
      </h1>
      <p className="mt-2 max-w-md text-sm leading-6 text-neutral-500 dark:text-neutral-400">
        {quizDiscoveryStatus === "loading"
          ? "We're checking the challenge catalogue. This should only take a moment."
          : quizDiscoveryStatus === "error"
            ? "QUIZARE couldn't load the challenge catalogue from this environment. Check the staging Firebase connection and Firestore rules, then reload."
            : "This link doesn't match a challenge in the current environment. Staging has its own data, separate from production, so a production challenge won't appear here unless it has been created in staging."}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={() => navigate("discover")} className="rounded-xl bg-[var(--quizare-brand-ink)] px-5 py-3 text-xs font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Browse challenges</button>
        <button type="button" onClick={() => window.location.reload()} className="rounded-xl border border-neutral-200 px-5 py-3 text-xs font-semibold text-neutral-700 dark:border-white/15 dark:text-neutral-200">Reload catalogue</button>
      </div>
    </main>
  );

  return (
    <main className="quizare-workspace mx-auto w-full max-w-[1100px] space-y-6 bg-[var(--quizare-page-surface-light)] px-4 py-6 dark:bg-transparent sm:space-y-7 sm:px-6 sm:py-8">
      <PageBreadcrumb
        label="Challenge details"
        mobileLabel="Challenge"
        onBack={() => navigate("quiz-details", quiz.id)}
        trailing={
          <span
            className="inline-flex max-w-[52vw] min-w-0 items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-2.5 py-1 text-[10px] font-semibold leading-3 text-neutral-600 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] dark:text-neutral-300 sm:max-w-none"
            aria-label={effectiveStatus === "RESULTS_FINALIZED" ? "Verified and published" : "Results awaiting verification"}
          >
            {effectiveStatus === "RESULTS_FINALIZED"
              ? <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              : <Clock3 aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />}
            <span className="truncate whitespace-nowrap">{effectiveStatus === "RESULTS_FINALIZED" ? "Verified and published" : "Awaiting verification"}</span>
          </span>
        }
      />

      <header className="overflow-hidden rounded-2xl border border-[var(--quizare-brand-ink)]/10 bg-[var(--quizare-brand-ink)] px-4 py-4 text-white dark:border-[var(--quizare-accent-ink)]/15 dark:bg-[var(--quizare-results-panel-dark)] sm:rounded-[24px] sm:px-7 sm:py-6">
        <div className="flex flex-wrap items-center gap-2 type-eyebrow text-[var(--quizare-accent-ink)]"><span>{quiz.categoryName}</span><span className="text-white/30">·</span><span>{effectiveStatus === "RESULTS_FINALIZED" ? "Verified results" : "Under review"}</span></div>
        <h1 className="mt-2 font-display text-xl font-semibold tracking-tight text-white sm:text-2xl">{quiz.title}</h1>
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">{error}</div>}

      {loading ? (
        <div className="flex min-h-56 items-center justify-center gap-3 text-sm text-neutral-500"><LoaderCircle className="h-5 w-5 animate-spin" />Loading verified challenge results…</div>
      ) : (
        <>
          {isModerator && workspace && effectiveStatus !== "RESULTS_FINALIZED" && (
            <section className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)] sm:space-y-5 sm:p-7">
              <div className="space-y-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-neutral-500">Moderator workspace</p><h2 className="mt-1 font-display text-lg font-semibold text-neutral-950 dark:text-white">Result verification</h2><p className="mt-1 text-xs text-neutral-500">Review submitted attempts, resolve exceptions and publish only after every required check is complete.</p></div>
                  <span className="rounded-full border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-600 dark:border-neutral-700 dark:text-neutral-300">{workspace.results.length} of {workspace.totalResultsCount} results loaded</span>
                </div>
                <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-xl bg-neutral-50 px-3 py-3 dark:bg-neutral-900/70"><dt className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">Awaiting review</dt><dd className="mt-1 font-display text-xl font-bold tabular-nums text-neutral-950 dark:text-white">{unresolvedCount}</dd></div>
                  <div className="rounded-xl bg-neutral-50 px-3 py-3 dark:bg-neutral-900/70"><dt className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">Registered</dt><dd className="mt-1 font-display text-xl font-bold tabular-nums text-neutral-950 dark:text-white">{workspace.registrationsCount.toLocaleString()}</dd></div>
                  <div className="rounded-xl bg-neutral-50 px-3 py-3 dark:bg-neutral-900/70"><dt className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">Active attempts</dt><dd className="mt-1 font-display text-xl font-bold tabular-nums text-neutral-950 dark:text-white">{workspace.activeAttemptsCount.toLocaleString()}</dd></div>
                  <div className="rounded-xl bg-neutral-50 px-3 py-3 dark:bg-neutral-900/70"><dt className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">FairPlay unresolved</dt><dd className="mt-1 font-display text-xl font-bold tabular-nums text-neutral-950 dark:text-white">{workspace.unresolvedFairPlayCasesCount.toLocaleString()}</dd></div>
                </dl>
              </div>
              {effectiveStatus === "LIVE" && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/60 dark:bg-amber-950/20">
                  <p className="text-sm font-semibold text-amber-950 dark:text-amber-200">Challenge is still live</p>
                  <p className="mt-1 text-xs leading-relaxed text-amber-800 dark:text-amber-300">Close the challenge after participants have finished. QUIZARE will prevent closure while any submitted attempt remains active.</p>
                  <button type="button" disabled={busy} onClick={() => void perform(() => closeCompetitionForResults(quiz.id), "Challenge closed for result verification.")} className="mt-3 rounded-lg bg-[var(--quizare-brand-ink)] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">{busy ? "Closing…" : "Close challenge"}</button>
                </div>
              )}

              {workspace.finalizationInProgress && (
                <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/20 dark:text-amber-200">
                  A resumable finalization job is active. Review, tie-break and reconciliation changes are temporarily locked. Continue using Finalize results to advance the saved job.
                </div>
              )}

              {(workspace.missingResultsCount > 0 || workspace.reviewCapacityExceeded) && (
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-900/60 dark:bg-red-950/20">
                  <p className="text-sm font-semibold text-red-900 dark:text-red-200">
                    {workspace.reviewCapacityExceeded ? "Result review capacity exceeded" : "Completed submissions need reconciliation"}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-red-800 dark:text-red-300">
                    {workspace.reviewCapacityExceeded
                      ? "This competition exceeds the safe result-review batch limit. Operations must reconcile the full participant set before publication."
                      : `${workspace.missingResultsCount} completed attempt(s) have no matching scored result record. Their submissions must be reconciled before standings can be published.`}
                  </p>
                </div>
              )}

              {workspace.fairPlayCases.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 dark:border-amber-900/60 dark:bg-amber-950/20">
                  <div className="flex items-center gap-2 text-sm font-semibold text-amber-950 dark:text-amber-200"><AlertTriangle className="h-4 w-4" />FairPlay review signals</div>
                  <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">These are advisory signals, not automatic findings of misconduct. Review the participant's explanation before deciding.</p>
                  <p className="mt-1 text-xs font-semibold text-amber-900 dark:text-amber-200">{workspace.unresolvedFairPlayCasesCount} unresolved FairPlay case(s) must be decided before standings can be finalized.</p>
                  <div className="mt-3 space-y-2">
                    {workspace.fairPlayCases.map((item) => <div key={item.id} className="rounded-lg border border-amber-200/80 bg-white p-3 dark:border-amber-900/50 dark:bg-[var(--quizare-surface-deep)]"><div className="flex flex-wrap justify-between gap-2"><span className="text-xs font-semibold text-neutral-900 dark:text-white">{item.userName}</span><span className="text-xs text-neutral-500">{item.status.replace(/_/g, " ")} · signal score {item.riskScore}</span></div><p className="mt-1 text-xs text-neutral-600 dark:text-neutral-300">{item.signals.join(" ")}</p>{item.appealNote && <p className="mt-2 rounded-md bg-neutral-50 p-2 text-xs text-neutral-700 dark:bg-neutral-900 dark:text-neutral-300"><strong>Participant appeal:</strong> {item.appealNote}</p>}</div>)}
                  </div>
                  {workspace.nextFairPlayCursor && <div className="mt-3 flex justify-center"><button type="button" onClick={() => void loadMoreFairPlayCases()} disabled={loadingMoreFairPlayCases || busy} className="inline-flex items-center gap-2 rounded-lg border border-amber-300 px-3 py-2 text-xs font-semibold text-amber-900 disabled:opacity-50 dark:border-amber-800 dark:text-amber-200">{loadingMoreFairPlayCases ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : null}{loadingMoreFairPlayCases ? "Loading FairPlay cases…" : `Load more FairPlay cases (${workspace.fairPlayCases.length} of ${workspace.fairPlayCasesCount})`}</button></div>}
                </div>
              )}

              {workspace.results.length === 0 ? <p className="rounded-xl border border-dashed border-neutral-300 p-6 text-center text-sm text-neutral-500 dark:border-neutral-700">No participant results have been submitted yet.</p> : (
                <div className="space-y-3">
                  {workspace.results.map((result) => (
                    <article key={result.attemptId} className="rounded-xl border border-neutral-200 p-3 dark:border-neutral-800 sm:p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0"><p className="text-sm font-semibold text-neutral-950 dark:text-white">{result.userName} <span className="font-normal text-neutral-500">@{result.handle}</span></p><p className="mt-1 text-xs text-neutral-500">{result.correctCount}/{result.totalQuestions} correct · {result.score} points · {(result.totalResponseMs / 1000).toFixed(2)}s total · {result.focusLossCount} focus-loss events</p></div>
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${result.completionStatus === "VERIFIED" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300" : result.completionStatus === "DISQUALIFIED" ? "bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-300" : "bg-amber-50 text-amber-800 dark:bg-amber-950/30 dark:text-amber-300"}`}>{result.completionStatus.replace(/_/g, " ")}</span>
                      </div>
                      {result.completionStatus !== "VERIFIED" && result.completionStatus !== "DISQUALIFIED" && effectiveStatus === "COMPLETED" && (
                        <div className="mt-4 space-y-2 border-t border-neutral-100 pt-3 dark:border-neutral-800">
                          <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-300">Moderator review note</label>
                          <textarea value={reviewNotes[result.attemptId] ?? ""} onChange={(event) => setReviewNotes((previous) => ({ ...previous, [result.attemptId]: event.target.value }))} rows={2} maxLength={1000} placeholder="Record the evidence and reason for your decision…" className="w-full resize-y rounded-lg border border-neutral-200 bg-transparent px-3 py-2 text-xs text-neutral-900 outline-none focus:border-[var(--quizare-brand-ink)] dark:border-neutral-700 dark:text-white dark:focus:border-[var(--quizare-accent-ink)]" />
                          <div className="flex flex-wrap gap-2">
                            <button type="button" disabled={busy || (reviewNotes[result.attemptId] ?? "").trim().length < 8} onClick={() => void perform(() => reviewParticipantResult(quiz.id, result.attemptId, "CLEARED", reviewNotes[result.attemptId] ?? ""), "Participant result verified.")} className="rounded-lg bg-[var(--quizare-brand-ink)] px-3 py-2 text-xs font-semibold text-white disabled:opacity-40 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Clear and verify</button>
                            <button type="button" disabled={busy || (reviewNotes[result.attemptId] ?? "").trim().length < 8} onClick={() => void perform(() => reviewParticipantResult(quiz.id, result.attemptId, "DISQUALIFIED", reviewNotes[result.attemptId] ?? ""), "Disqualification decision recorded.")} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 disabled:opacity-40 dark:border-red-900 dark:text-red-300">Disqualify attempt</button>
                          </div>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}

              {workspace.nextResultsCursor && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900/50">
                  <p className="text-xs text-neutral-600 dark:text-neutral-300">
                    Showing {workspace.results.length} of {workspace.totalResultsCount} participant results. Load the next page to continue reviewing.
                  </p>
                  <button
                    type="button"
                    disabled={busy || loadingMoreResults || workspace.finalizationInProgress}
                    onClick={() => void loadMoreResults()}
                    className="inline-flex items-center gap-2 rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold text-neutral-700 disabled:opacity-40 dark:border-neutral-700 dark:text-neutral-200"
                  >
                    {loadingMoreResults ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : null}
                    {loadingMoreResults ? "Loading participants…" : "Load more results"}
                  </button>
                </div>
              )}

              {tieGroups.map(([score, group]) => {
                const order = tieOrders[score] ?? group.map((item) => item.attemptId);
                const move = (index: number, direction: -1 | 1) => {
                  const target = index + direction;
                  if (target < 0 || target >= order.length) return;
                  const next = [...order];
                  [next[index], next[target]] = [next[target], next[index]];
                  setTieOrders((previous) => ({ ...previous, [score]: next }));
                };
                return (
                  <div key={score} className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 dark:border-amber-900/60 dark:bg-amber-950/20">
                    <h3 className="text-base font-semibold text-amber-950 dark:text-amber-200">Resolve tied score · {score} points</h3>
                    <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">This challenge requires moderator ordering for equal scores. Use the arrows to set the final order and record your rationale.</p>
                    <ol className="mt-3 space-y-2">
                      {order.map((attemptId, index) => {
                        const participant = group.find((item) => item.attemptId === attemptId);
                        return <li key={attemptId} className="flex items-center gap-3 rounded-lg border border-amber-200/80 bg-white px-3 py-2 dark:border-amber-900/50 dark:bg-[var(--quizare-surface-deep)]"><span className="w-5 font-mono text-xs text-neutral-500">{index + 1}.</span><span className="min-w-0 flex-1 text-xs font-medium text-neutral-900 dark:text-white">{participant?.userName ?? attemptId}</span><button type="button" aria-label="Move up" disabled={index === 0} onClick={() => move(index, -1)} className="rounded p-1 text-neutral-500 disabled:opacity-25"><ArrowUp className="h-4 w-4" /></button><button type="button" aria-label="Move down" disabled={index === order.length - 1} onClick={() => move(index, 1)} className="rounded p-1 text-neutral-500 disabled:opacity-25"><ArrowDown className="h-4 w-4" /></button></li>;
                      })}
                    </ol>
                    <textarea value={tieNotes[score] ?? ""} onChange={(event) => setTieNotes((previous) => ({ ...previous, [score]: event.target.value }))} rows={2} maxLength={1000} placeholder="Explain the tie-break decision…" className="mt-3 w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs text-neutral-900 dark:border-amber-900 dark:bg-[var(--quizare-surface-deep)] dark:text-white" />
                    <button type="button" disabled={busy || (tieNotes[score] ?? "").trim().length < 8} onClick={() => void perform(() => resolveCompetitionTie(quiz.id, score, order, tieNotes[score] ?? ""), "Tie-break order recorded.")} className="mt-3 rounded-lg bg-[var(--quizare-brand-ink)] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-40 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Save tie-break order</button>
                  </div>
                );
              })}

              {effectiveStatus === "COMPLETED" && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 pt-4 dark:border-neutral-800">
                  <div><p className="text-sm font-semibold text-neutral-950 dark:text-white">Publish verified standings</p><p className="mt-1 text-xs text-neutral-500">Requires every submitted result to be reviewed, every result page loaded and all configured ties resolved.</p></div>
                  <button type="button" disabled={busy || tieGroups.length > 0 || (!workspace.canFinalize && !workspace.finalizationInProgress)} onClick={() => void perform(() => finalizeCompetitionResults(quiz.id), "Verified leaderboard published.")} className="inline-flex items-center gap-2 rounded-lg bg-[var(--quizare-brand-ink)] px-4 py-2.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"><ShieldCheck className="h-4 w-4" />{workspace.finalizationInProgress ? "Continue finalization" : busy ? "Publishing…" : "Finalize results"}</button>
                </div>
              )}
            </section>
          )}

          {effectiveStatus === "RESULTS_FINALIZED" && (
            <section className="space-y-4 sm:space-y-5">
              <div className="flex items-center justify-between"><div><p className="type-eyebrow text-[var(--quizare-arena-accent-deep)] dark:text-[var(--quizare-accent-ink)]">RESULTS & RECOGNITION</p><h2 className="mt-1 font-display text-xl font-semibold text-neutral-950 dark:text-white">Final standings</h2></div><span className="rounded-full bg-neutral-100 px-3 py-1.5 text-[11px] font-bold text-neutral-500 dark:bg-neutral-900">{leaderboardCount.toLocaleString()} verified participants</span></div>
              {instantWinner && (
                <section data-testid="results-instant-winner-card" aria-label="Confirmed instant competition winner" className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-5 dark:border-emerald-800/60 dark:bg-emerald-950/25">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-600 text-white"><Trophy className="h-5 w-5" /></div>
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">Confirmed Winner · First Perfect Completion</p>
                        <h3 className="mt-1 font-display text-xl font-bold text-neutral-950 dark:text-white">{instantWinner.userName} <span className="text-sm font-normal text-neutral-600 dark:text-neutral-300">@{instantWinner.handle}</span></h3>
                        <p className="mt-1 text-xs text-neutral-700 dark:text-neutral-200">{instantWinner.correctCount}/{instantWinner.totalQuestions} correct (100%) · {instantWinner.score} points · Confirmed {new Date(instantWinner.confirmedAtMs).toLocaleString()}</p>
                      </div>
                    </div>
                  </div>
                </section>
              )}
              {leaderboard.length === 0 ? (
                <p data-testid={endedWithoutWinner ? "results-no-winner-notice" : undefined} className="rounded-xl border border-dashed border-neutral-300 p-8 text-center text-sm text-neutral-500 dark:border-neutral-700">
                  {endedWithoutWinner
                    ? "Competition closed — no participant achieved a 100% perfect score."
                    : "No published standings are available."}
                </p>
              ) : (
                <div className="rounded-[24px] border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)] sm:p-6">
                  <div className="grid grid-cols-3 items-end gap-2 sm:gap-4">
                    {[leaderboard.find((entry) => entry.rank === 2), leaderboard.find((entry) => entry.rank === 1), leaderboard.find((entry) => entry.rank === 3)].map((entry, index) => entry ? (
                      <div key={entry.attemptId} className="flex min-w-0 flex-col items-center text-center">
                        <div className={"mb-2 grid h-11 w-11 place-items-center rounded-full font-display text-lg font-bold " + (entry.rank === 1 ? "bg-[var(--quizare-accent-ink)] text-[var(--quizare-brand-ink)]" : entry.rank === 2 ? "bg-neutral-200 text-neutral-700 dark:bg-neutral-700 dark:text-white" : "bg-[var(--quizare-results-accent)]/15 text-[var(--quizare-arena-accent-deep)] dark:text-[var(--quizare-accent-ink)]")}>{entry.userName.trim().charAt(0).toUpperCase()}</div>
                        <p className="w-full truncate text-xs font-bold text-neutral-900 dark:text-white sm:text-sm">{entry.userName}</p>
                        {entry.userId === currentUser?.uid && <span className="mt-1 rounded-full bg-[var(--quizare-brand-ink)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">You</span>}
                        <p className="mt-0.5 text-[11px] text-neutral-500">@{entry.handle}</p>
                        <p className="mt-1 font-display text-lg font-bold tabular-nums text-[var(--quizare-brand-ink)] dark:text-[var(--quizare-accent-ink)] sm:text-2xl">{entry.score}</p>
                        <div className={"mt-2 flex w-full items-center justify-center rounded-t-xl text-xs font-bold " + (entry.rank === 1 ? "h-24 bg-[var(--quizare-accent-ink)] text-[var(--quizare-brand-ink)] sm:h-32" : entry.rank === 2 ? "h-16 bg-neutral-200 text-neutral-700 dark:bg-neutral-700 dark:text-white sm:h-24" : "h-12 bg-[var(--quizare-results-bronze-light)]/45 text-[var(--quizare-results-bronze-dark)] dark:bg-[var(--quizare-accent-deep)]/30 dark:text-[var(--quizare-accent-ink)] sm:h-20")}>#{entry.rank}</div>
                      </div>
                    ) : <div key={"empty-" + index} />)}
                  </div>
                  <div className="mt-4 flex flex-wrap justify-center gap-x-5 gap-y-1 text-[11px] text-neutral-500"><span>Verified results</span><span>·</span><span>Challenge placement</span>{leaderboard[0]?.prizeAllocationMinor ? <><span>·</span><span>{formatMinorCurrency(leaderboard[0].prizeAllocationMinor, quiz.currency)} top prize</span></> : null}</div>
                </div>
              )}
              {myPublishedEntry && <section aria-label="Your challenge placement" className="rounded-2xl border border-[var(--quizare-accent-muted)] bg-[var(--quizare-accent-ink)]/10 p-4 dark:border-[var(--quizare-results-accent-deep)] sm:p-5"><p className="type-eyebrow text-[var(--quizare-results-accent-strong)] dark:text-[var(--quizare-accent-ink)]">Your challenge placement</p><div className="mt-2 flex flex-wrap items-end justify-between gap-4"><div><p className="font-display text-3xl font-bold tabular-nums text-[var(--quizare-brand-ink)] dark:text-white">#{myPublishedEntry.rank}</p><p className="mt-1 text-xs text-neutral-600 dark:text-neutral-300">{myPublishedEntry.score} points · {myPublishedEntry.correctCount}/{myPublishedEntry.totalQuestions} correct</p></div><div className="text-right"><p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">Verified field</p><p className="mt-1 text-sm font-semibold text-neutral-900 dark:text-white">{leaderboardCount.toLocaleString()} participants</p></div></div></section>}
              {leaderboard.length > 3 && <section className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><div className="border-b border-neutral-100 px-4 py-3 text-xs font-semibold text-neutral-700 dark:border-neutral-800 dark:text-neutral-300">All participants</div>{leaderboard.slice(3).map((entry) => <div key={entry.attemptId} className={`flex items-center gap-3 border-b px-4 py-3 text-xs last:border-0 dark:border-neutral-800 ${entry.userId === currentUser?.uid ? "bg-[var(--quizare-accent-ink)]/15 dark:bg-[var(--quizare-accent-ink)]/10" : "border-neutral-100"}`}><span className="w-8 font-mono text-neutral-500">#{entry.rank}</span><span className="min-w-0 flex-1 truncate font-medium text-neutral-900 dark:text-white">{entry.userName}{entry.userId === currentUser?.uid ? " · You" : ""}</span><span className="font-mono text-neutral-600 dark:text-neutral-300">{entry.score} pts</span></div>)}</section>}
              {leaderboardCursor && <div className="flex justify-center"><button type="button" onClick={() => void loadMoreLeaderboard()} disabled={loadingMoreLeaderboard} className="inline-flex items-center gap-2 rounded-lg border border-neutral-300 px-4 py-2.5 text-xs font-semibold text-neutral-700 disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-200">{loadingMoreLeaderboard ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : null}{loadingMoreLeaderboard ? "Loading standings…" : "Load more participants"}</button></div>}
            </section>
          )}

          {isModerator && moderatorAppeals.length > 0 && (
            <section data-testid="moderator-stage2-appeals" className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)] sm:p-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-neutral-500">Independent Appeal Review</p>
                <h2 className="mt-1 font-display text-lg font-semibold text-neutral-950 dark:text-white">Second-stage FairPlay disqualification appeals</h2>
                <p className="mt-1 text-xs leading-5 text-neutral-500">Appeals must be decided by a moderator independent of the original disqualification, creator, reviewer, and participant. Decisions are immutable and never silently alter finalized standings or financial ledgers.</p>
              </div>
              <div className="space-y-3">
                {moderatorAppeals.map((appeal) => {
                  const note = appealDecisionNotes[appeal.id] ?? "";
                  const decide = (outcome: ApiFairPlayAppealOutcome) =>
                    void perform(
                      () => decideFairPlayDisqualificationAppeal(appeal.id, outcome, note),
                      outcome === "OVERTURNED_CORRECTION_REQUIRED"
                        ? "Appeal overturned. Follow the explicit manual correction procedure."
                        : "Independent FairPlay appeal decision recorded.",
                    );
                  return (
                    <article key={appeal.id} className="rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-neutral-950 dark:text-white">{appeal.participantName} · Attempt {appeal.attemptId}</p>
                        <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">{appeal.status.replace(/_/g, " ")}</span>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-neutral-700 dark:text-neutral-300">{appeal.reason}</p>
                      {appeal.evidenceReferences.length > 0 && (
                        <p className="mt-2 text-[11px] font-mono text-neutral-500">Evidence refs: {appeal.evidenceReferences.join(", ")}</p>
                      )}
                      {appeal.decision ? (
                        <div className="mt-3 rounded-lg bg-neutral-50 p-3 text-xs dark:bg-neutral-900">
                          <p className="font-semibold text-neutral-900 dark:text-white">{appeal.decision.outcome.replace(/_/g, " ")} · {appeal.decision.reviewedByName}</p>
                          <p className="mt-1 text-neutral-600 dark:text-neutral-300">{appeal.decision.reason}</p>
                          <p className="mt-1 text-[11px] text-neutral-500">{appeal.decision.correctionProcedure.guidance}</p>
                        </div>
                      ) : appeal.canCurrentActorDecide ? (
                        <div className="mt-3 space-y-2 border-t border-neutral-100 pt-3 dark:border-neutral-800">
                          <textarea
                            value={note}
                            onChange={(event) => setAppealDecisionNotes((prev) => ({ ...prev, [appeal.id]: event.target.value }))}
                            rows={2}
                            maxLength={1000}
                            placeholder="Record the independent rationale for your decision (minimum 12 characters)…"
                            className="w-full rounded-lg border border-neutral-200 bg-transparent px-3 py-2 text-xs text-neutral-900 dark:border-neutral-700 dark:text-white"
                          />
                          <div className="flex flex-wrap gap-2">
                            <button type="button" disabled={busy || note.trim().length < 12} onClick={() => decide("UPHELD")} className="min-h-10 rounded-lg bg-[var(--quizare-brand-ink)] px-3 py-2 text-xs font-semibold text-white disabled:opacity-40 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Uphold disqualification</button>
                            <button type="button" disabled={busy || note.trim().length < 12} onClick={() => decide("OVERTURNED_CORRECTION_REQUIRED")} className="min-h-10 rounded-lg border border-emerald-300 px-3 py-2 text-xs font-semibold text-emerald-800 disabled:opacity-40 dark:border-emerald-800 dark:text-emerald-300">Overturn (log manual correction)</button>
                            <button type="button" disabled={busy || note.trim().length < 12} onClick={() => decide("DISMISSED")} className="min-h-10 rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold text-neutral-700 disabled:opacity-40 dark:border-neutral-700 dark:text-neutral-200">Dismiss appeal</button>
                          </div>
                        </div>
                      ) : (
                        <p className="mt-3 text-xs text-amber-700 dark:text-amber-300">Conflict-of-interest safeguard: an independent moderator not involved in the original decision must decide this appeal.</p>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {!isModerator && (effectiveStatus !== "RESULTS_FINALIZED" || myResults.some((item) => item.completionStatus === "DISQUALIFIED")) && (
            <section className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)] sm:p-6">
              <h2 className="font-display text-lg font-semibold text-neutral-950 dark:text-white">Your challenge result & FairPlay status</h2>
              {myResults.length === 0 ? <p className="mt-2 text-sm text-neutral-500">No submitted result is available for this challenge yet.</p> : myResults.map((item) => {
                const existingStage2 = myFairPlayAppeals.find((appeal) => appeal.attemptId === item.attemptId);
                const stage2Reason = appealNotes[`stage2:${item.attemptId}`] ?? "";
                const stage2Refs = Array.from(new Set((stage2Evidence[item.attemptId] ?? "").split(",").map((value) => value.trim()).filter(Boolean)));
                return (
                  <div key={item.attemptId} className="mt-4 space-y-3">
                    <div>
                      <p className="text-sm font-semibold tabular-nums text-neutral-900 dark:text-white">{item.score} points · {item.correctCount}/{item.totalQuestions} correct</p>
                      <p className="mt-1 text-xs text-neutral-500">Status: {item.completionStatus.replace(/_/g, " ").toLowerCase()}. FairPlay signals are advisory only; every disqualification is reviewed and decided by a human moderator.</p>
                    </div>
                    {item.completionStatus === "UNDER_REVIEW" && !item.finalized && !item.appealNote && (
                      <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/60 p-4 dark:border-amber-900/60 dark:bg-amber-950/20">
                        <p className="text-xs font-semibold text-amber-950 dark:text-amber-200">Stage 1: Pre-decision FairPlay explanation</p>
                        <p className="text-xs text-amber-800 dark:text-amber-300">Automated FairPlay signals are advisory only and never trigger automatic disqualification. Provide context before a human moderator decides.</p>
                        <textarea value={appealNotes[item.attemptId] ?? ""} onChange={(event) => setAppealNotes((previous) => ({ ...previous, [item.attemptId]: event.target.value }))} rows={3} maxLength={1000} placeholder="Explain any circumstances the moderator should consider…" className="w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs text-neutral-900 dark:border-amber-900 dark:bg-[var(--quizare-surface-deep)] dark:text-white" />
                        <button type="button" disabled={busy || (appealNotes[item.attemptId] ?? "").trim().length < 12} onClick={() => void perform(() => submitFairPlayAppealThroughApi(item.attemptId, appealNotes[item.attemptId] ?? ""), "Your explanation has been submitted.")} className="min-h-10 rounded-lg bg-[var(--quizare-brand-ink)] px-3 py-2 text-xs font-semibold text-white disabled:opacity-40 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Submit explanation</button>
                      </div>
                    )}
                    {item.appealNote && item.completionStatus === "UNDER_REVIEW" && (
                      <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">Your pre-decision explanation has been submitted for moderator consideration.</p>
                    )}
                    {item.completionStatus === "DISQUALIFIED" && !existingStage2 && (
                      <div data-testid="stage2-disqualification-appeal-form" className="space-y-2.5 rounded-xl border border-red-200 bg-red-50/60 p-4 dark:border-red-900/60 dark:bg-red-950/20">
                        <p className="text-xs font-semibold text-red-900 dark:text-red-200">Stage 2: Independent post-disqualification appeal (7-day window)</p>
                        <p className="text-xs leading-5 text-red-800 dark:text-red-300">You may request a one-time independent second-stage review within 7 days of disqualification. A moderator independent of the original decision reviews your appeal. Finalized standings and financial records are never altered silently; an overturned appeal initiates a separate audited correction procedure.</p>
                        <textarea
                          value={stage2Reason}
                          onChange={(event) => setAppealNotes((previous) => ({ ...previous, [`stage2:${item.attemptId}`]: event.target.value }))}
                          rows={3}
                          maxLength={2000}
                          placeholder="Explain why the disqualification should be independently reviewed (minimum 20 characters)…"
                          className="w-full rounded-lg border border-red-200 bg-white px-3 py-2 text-xs text-neutral-900 dark:border-red-900 dark:bg-[var(--quizare-surface-deep)] dark:text-white"
                        />
                        <input
                          value={stage2Evidence[item.attemptId] ?? ""}
                          onChange={(event) => setStage2Evidence((previous) => ({ ...previous, [item.attemptId]: event.target.value }))}
                          placeholder="Optional opaque evidence references, comma-separated (max 5; no URLs or files)"
                          className="w-full rounded-lg border border-red-200 bg-white px-3 py-2 text-xs text-neutral-900 dark:border-red-900 dark:bg-[var(--quizare-surface-deep)] dark:text-white"
                        />
                        <button
                          type="button"
                          disabled={busy || stage2Reason.trim().length < 20 || stage2Refs.length > 5}
                          onClick={() => void perform(async () => {
                            await submitFairPlayDisqualificationAppeal(item.attemptId, stage2Reason.trim(), stage2Refs);
                            setAppealNotes((prev) => ({ ...prev, [`stage2:${item.attemptId}`]: "" }));
                            setStage2Evidence((prev) => ({ ...prev, [item.attemptId]: "" }));
                          }, "Your second-stage FairPlay appeal has been logged for independent review.")}
                          className="min-h-10 rounded-lg bg-[var(--quizare-brand-ink)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"
                        >
                          Submit independent appeal
                        </button>
                      </div>
                    )}
                    {existingStage2 && (
                      <div data-testid="stage2-disqualification-appeal-status" className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 text-xs dark:border-neutral-800 dark:bg-neutral-900">
                        <p className="font-semibold text-neutral-900 dark:text-white">Second-stage FairPlay appeal · {existingStage2.status.replace(/_/g, " ")}</p>
                        <p className="mt-1 text-neutral-600 dark:text-neutral-300">{existingStage2.reason}</p>
                        {existingStage2.decision ? (
                          <div className="mt-2 border-t border-neutral-200 pt-2 dark:border-neutral-700">
                            <p className="font-semibold text-neutral-900 dark:text-white">Independent decision ({existingStage2.decision.reviewedByName}): {existingStage2.decision.outcome.replace(/_/g, " ")}</p>
                            <p className="mt-1 text-neutral-600 dark:text-neutral-300">{existingStage2.decision.reason}</p>
                            <p className="mt-1 text-[11px] text-neutral-500">{existingStage2.decision.correctionProcedure.guidance}</p>
                          </div>
                        ) : (
                          <p className="mt-2 text-neutral-500">Awaiting independent moderator decision. Deadline window verified through {new Date(existingStage2.deadlineAtMs).toLocaleDateString()}.</p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          )}
          {!isModerator && (myResults.length > 0 || quiz.creatorId === currentUser?.uid) && (
            <section className="rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
              <h2 className="font-display text-lg font-semibold text-neutral-950 dark:text-white">Raise a formal challenge dispute</h2>
              <p className="mt-1 text-xs leading-5 text-neutral-500">Use this for a result, FairPlay, winner, payout or refund concern. A separate administrator must review it. Add evidence references only; do not paste private URLs, bank details or sensitive documents here.</p>
              <div className="mt-4 space-y-3">
                <select value={disputeType} onChange={(event) => setDisputeType(event.target.value as ApiDisputeType)} className="w-full rounded-lg border border-neutral-200 bg-transparent px-3 py-2.5 text-xs dark:border-neutral-700">
                  <option value="RESULT">Challenge result</option>
                  <option value="FAIRPLAY">FairPlay review</option>
                  {quiz?.challengeType === "REWARD" && <><option value="REWARD_WINNER">Winner selection</option><option value="PAYOUT">Reward payout</option><option value="REFUND">Reward refund</option></>}
                  {quiz?.creatorId === currentUser?.uid && <option value="CAMPAIGN">Campaign governance</option>}
                </select>
                {(disputeType === "RESULT" || disputeType === "FAIRPLAY") && myResults.length > 0 && (
                  <label className="block space-y-1.5 text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                    <span>Related attempt {myResults.length > 1 ? "(choose the attempt)" : ""}</span>
                    <select value={selectedDisputeAttemptId} onChange={(event) => setSelectedDisputeAttemptId(event.target.value)} className="w-full rounded-lg border border-neutral-200 bg-transparent px-3 py-2.5 text-xs dark:border-neutral-700">
                      {myResults.length > 1 && <option value="">Select the attempt this dispute concerns</option>}
                      {myResults.map((result) => <option key={result.attemptId} value={result.attemptId}>{new Date(result.completedAtMs).toLocaleString()} · {result.score} points · {result.completionStatus.replaceAll("_", " ")}</option>)}
                    </select>
                  </label>
                )}
                <textarea value={disputeReason} onChange={(event) => setDisputeReason(event.target.value)} rows={4} maxLength={2000} placeholder="Explain what you are disputing and what outcome you are requesting (minimum 20 characters)." className="w-full rounded-lg border border-neutral-200 bg-transparent px-3 py-2.5 text-xs dark:border-neutral-700" />
                <div>
                  <input value={disputeEvidence} onChange={(event) => setDisputeEvidence(event.target.value)} placeholder="Evidence references, comma-separated (optional; maximum 5)" aria-describedby="dispute-evidence-count" className="w-full rounded-lg border border-neutral-200 bg-transparent px-3 py-2.5 text-xs dark:border-neutral-700" />
                  <p id="dispute-evidence-count" className={"mt-1 text-[10px] " + (disputeEvidenceReferences.length > 5 ? "text-red-600 dark:text-red-300" : "text-neutral-500")}>{disputeEvidenceReferences.length}/5 evidence references{disputeEvidenceReferences.length > 5 ? " · Remove the extras to submit." : ""}</p>
                </div>
                <div className="flex justify-end"><button type="button" disabled={busy || disputeReason.trim().length < 20 || disputeEvidenceReferences.length > 5 || (disputeRequiresAttempt && !disputeAttemptId)} onClick={() => void perform(async () => {
                  await submitChallengeDispute({
                    quizId: quiz!.id, type: disputeType, reason: disputeReason.trim(),
                    ...(disputeRequiresAttempt && disputeAttemptId ? { attemptId: disputeAttemptId } : {}),
                    evidenceReferences: disputeEvidenceReferences,
                  });
                  setDisputeReason(""); setDisputeEvidence(""); setSelectedDisputeAttemptId("");
                }, "Your dispute has been recorded for independent review.")} className="rounded-lg bg-[var(--quizare-brand-ink)] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-40 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Submit dispute</button></div>
              </div>
            </section>
          )}
          {!isModerator && myDisputes.length > 0 && (
            <section className="rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
              <h2 className="font-display text-lg font-semibold text-neutral-950 dark:text-white">Your disputes and appeal history</h2>
              <div className="mt-3 space-y-3">
                {myDisputes.map((item) => <article key={item.id} className="rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
                  <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold text-neutral-900 dark:text-white">{item.type.replaceAll("_", " ")} · {item.status.replaceAll("_", " ")}</p><span className="text-[10px] text-neutral-500">{new Date(item.createdAtMs).toLocaleDateString()}</span></div>
                  <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-neutral-600 dark:text-neutral-300">{item.reason}</p>
                  {item.decision && <div className="mt-3 rounded-lg bg-neutral-50 p-3 text-xs dark:bg-neutral-900"><p className="font-semibold">{item.decision.outcome}</p><p className="mt-1 text-neutral-600 dark:text-neutral-300">{item.decision.note}</p></div>}
                  {item.appealOf && <p className="mt-2 text-[11px] text-neutral-500">Appeal submitted against case {item.appealOf}.</p>}
                  {item.status === "DECIDED" && !item.appealSubmittedAtMs && !item.appealOf && <div className="mt-3 space-y-2"><textarea value={appealNotes[`dispute:${item.id}`] ?? ""} onChange={(event) => setAppealNotes((previous) => ({ ...previous, [`dispute:${item.id}`]: event.target.value }))} rows={2} maxLength={2000} placeholder="Explain why you are appealing this decision (minimum 20 characters)." className="w-full rounded-lg border border-neutral-200 bg-transparent px-3 py-2 text-xs dark:border-neutral-700" /><button type="button" disabled={busy || (appealNotes[`dispute:${item.id}`] ?? "").trim().length < 20} onClick={() => void perform(() => submitChallengeDispute({ quizId: quiz!.id, type: item.type, reason: appealNotes[`dispute:${item.id}`] ?? "", appealOf: item.id }), "Your appeal has been submitted for independent review.")} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold disabled:opacity-40 dark:border-neutral-700">Appeal this decision</button></div>}
                </article>)}
              </div>
            </section>
          )}
        </>
      )}

      <div className="flex justify-center"><button type="button" onClick={() => void refresh()} disabled={loading || busy} className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-medium text-neutral-600 hover:bg-neutral-50 disabled:opacity-40 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-900">Refresh results</button></div>
    </main>
  );
};
