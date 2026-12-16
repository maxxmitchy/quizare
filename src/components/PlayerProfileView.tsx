import React, { useEffect, useState } from "react";
import { Award, CalendarDays, Copy, Edit3, KeyRound, ShieldCheck, Trophy, UserRound } from "lucide-react";
import { useQuizare } from "../services/QuizareContext";
import { PageBreadcrumb } from "./PageBreadcrumb";
import { auth } from "../services/firebase";
import {
  fetchMyActivity, fetchMyProgression, fetchMyVerifiedResults, fetchRewardPayoutStatus, submitRewardPayoutBeneficiary,
  type ApiModerationResult, type ApiMyProgression, type ApiRewardPayoutStatus,
} from "../services/quizareApi";

export const PlayerProfileView: React.FC = () => {
  const { currentUser, quizzes, updateCurrentUserProfile, navigate, showToast } = useQuizare();
  const phoneRequired = Boolean(currentUser && !currentUser.phoneNumber);
  const [editing, setEditing] = useState(phoneRequired);
  const [displayName, setDisplayName] = useState(currentUser?.displayName ?? "");
  const [handle, setHandle] = useState(currentUser?.handle ?? "");
  const [bio, setBio] = useState(currentUser?.bio ?? "");
  const [phoneNumber, setPhoneNumber] = useState(currentUser?.phoneNumber ?? "");

  useEffect(() => {
    if (!currentUser) return;
    setDisplayName(currentUser.displayName);
    setHandle(currentUser.handle);
    setBio(currentUser.bio);
    setPhoneNumber(currentUser.phoneNumber ?? "");
    if (!currentUser.phoneNumber) setEditing(true);
  }, [currentUser?.uid, currentUser?.phoneNumber]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [progression, setProgression] = useState<ApiMyProgression | null>(null);
  const [progressionLoading, setProgressionLoading] = useState(false);
  const [progressionError, setProgressionError] = useState("");
  const [verifiedResults, setVerifiedResults] = useState<ApiModerationResult[]>([]);
  const [verifiedResultsCursor, setVerifiedResultsCursor] = useState<string | null>(null);
  const [verifiedResultsTotalCount, setVerifiedResultsTotalCount] = useState(0);
  const [resultsLoading, setResultsLoading] = useState(false);
  const [resultsMoreLoading, setResultsMoreLoading] = useState(false);
  const [resultsError, setResultsError] = useState("");
  const [activity, setActivity] = useState<Array<{ id: string; action: string; summary: string; createdAtMs: number }>>([]);
  const [activityCursor, setActivityCursor] = useState<string | null>(null);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState("");
  const [activityMoreLoading, setActivityMoreLoading] = useState(false);
  const [copyingToken, setCopyingToken] = useState(false);
  const [rewardPayouts, setRewardPayouts] = useState<Record<string, ApiRewardPayoutStatus>>({});
  const [payoutsLoading, setPayoutsLoading] = useState(false);
  const [payoutBankCodes, setPayoutBankCodes] = useState<Record<string, string>>({});
  const [payoutAccountNumbers, setPayoutAccountNumbers] = useState<Record<string, string>>({});
  const [payoutBusyQuizId, setPayoutBusyQuizId] = useState<string | null>(null);
  const [payoutErrors, setPayoutErrors] = useState<Record<string, string>>({});
  useEffect(() => {
    let active = true;
    if (!currentUser) { setProgression(null); return () => { active = false; }; }
    setProgressionLoading(true);
    setProgressionError("");
    void fetchMyProgression().then((value) => { if (active) setProgression(value); })
      .catch((reason: unknown) => { if (active) setProgressionError(reason instanceof Error ? reason.message : "Unable to load progress."); })
      .finally(() => { if (active) setProgressionLoading(false); });
    return () => { active = false; };
  }, [currentUser?.uid]);

  useEffect(() => {
    let active = true;
    setVerifiedResults([]);
    setVerifiedResultsCursor(null);
    setVerifiedResultsTotalCount(0);
    if (!currentUser) { setResultsLoading(false); return () => { active = false; }; }
    setResultsLoading(true);
    setResultsError("");
    void fetchMyVerifiedResults().then((page) => {
      if (!active) return;
      setVerifiedResults(page.results.filter((item) => item.finalized && item.completionStatus === "VERIFIED"));
      setVerifiedResultsCursor(page.nextCursor);
      setVerifiedResultsTotalCount(page.totalCount);
    }).catch((reason: unknown) => {
      if (active) setResultsError(reason instanceof Error ? reason.message : "Unable to load verified results.");
    }).finally(() => { if (active) setResultsLoading(false); });
    return () => { active = false; };
  }, [currentUser?.uid]);

  useEffect(() => {
    let active = true;
    if (!currentUser) {
      setActivity([]); setActivityCursor(null); setActivityLoading(false); setActivityError("");
      return () => { active = false; };
    }
    setActivityLoading(true); setActivityError("");
    void fetchMyActivity().then((page) => {
      if (!active) return;
      setActivity(page.entries);
      setActivityCursor(page.nextCursor);
    }).catch((reason: unknown) => {
      if (active) setActivityError(reason instanceof Error ? reason.message : "Unable to load account activity.");
    }).finally(() => { if (active) setActivityLoading(false); });
    return () => { active = false; };
  }, [currentUser?.uid]);

  const loadMoreVerifiedResults = async () => {
    if (!verifiedResultsCursor || resultsMoreLoading) return;
    setResultsMoreLoading(true); setResultsError("");
    try {
      const page = await fetchMyVerifiedResults(verifiedResultsCursor);
      setVerifiedResults((previous) => {
        const seen = new Set(previous.map((item) => item.attemptId));
        return [...previous, ...page.results.filter((item) => item.finalized && item.completionStatus === "VERIFIED" && !seen.has(item.attemptId))];
      });
      setVerifiedResultsCursor(page.nextCursor);
      setVerifiedResultsTotalCount(page.totalCount);
    } catch (reason) {
      setResultsError(reason instanceof Error ? reason.message : "Unable to load more verified results.");
    } finally { setResultsMoreLoading(false); }
  };

  const loadMoreActivity = async () => {
    if (!activityCursor || activityMoreLoading) return;
    setActivityMoreLoading(true); setActivityError("");
    try {
      const page = await fetchMyActivity(activityCursor);
      setActivity((previous) => {
        const seen = new Set(previous.map((item) => item.id));
        return [...previous, ...page.entries.filter((item) => !seen.has(item.id))];
      });
      setActivityCursor(page.nextCursor);
    } catch (reason) {
      setActivityError(reason instanceof Error ? reason.message : "Unable to load more account activity.");
    } finally { setActivityMoreLoading(false); }
  };

  const confirmedRewardQuizzes = quizzes.filter((quiz) =>
    quiz.challengeType === "REWARD" && quiz.rewardChallenge?.confirmedWinnerUserId === currentUser?.uid
  );
  const confirmedRewardQuizIds = confirmedRewardQuizzes.map((quiz) => quiz.id).sort().join(",");

  useEffect(() => {
    let active = true;
    if (!currentUser || !confirmedRewardQuizIds) {
      setRewardPayouts({});
      setPayoutsLoading(false);
      return () => { active = false; };
    }
    setPayoutsLoading(true);
    setPayoutErrors((previous) => ({ ...previous, _load: "" }));
    const ids = confirmedRewardQuizIds.split(",");
    void Promise.allSettled(ids.map(async (quizId) => [quizId, await fetchRewardPayoutStatus(quizId)] as const))
      .then((settled) => {
        if (!active) return;
        const loaded: Record<string, ApiRewardPayoutStatus> = {};
        const errors: Record<string, string> = {};
        settled.forEach((result, index) => {
          const quizId = ids[index];
          if (result.status === "fulfilled") loaded[result.value[0]] = result.value[1];
          else errors[quizId] = result.reason instanceof Error ? result.reason.message : "Unable to load this reward payout status.";
        });
        setRewardPayouts(loaded);
        setPayoutErrors(errors);
      })
      .finally(() => { if (active) setPayoutsLoading(false); });
    return () => { active = false; };
  }, [currentUser?.uid, confirmedRewardQuizIds]);

  const retryRewardPayoutStatus = async (quizId: string) => {
    setPayoutBusyQuizId(quizId);
    setPayoutErrors((previous) => ({ ...previous, [quizId]: "" }));
    try {
      const status = await fetchRewardPayoutStatus(quizId);
      setRewardPayouts((previous) => ({ ...previous, [quizId]: status }));
    } catch (reason) {
      setPayoutErrors((previous) => ({
        ...previous,
        [quizId]: reason instanceof Error ? reason.message : "Unable to load this reward payout status.",
      }));
    } finally {
      setPayoutBusyQuizId(null);
    }
  };

  const saveRewardBeneficiary = async (quizId: string) => {
    const bankCode = (payoutBankCodes[quizId] ?? "").trim();
    const accountNumber = (payoutAccountNumbers[quizId] ?? "").trim();
    if (!/^\d{6}$/.test(bankCode) || !/^\d{10}$/.test(accountNumber)) {
      setPayoutErrors((previous) => ({ ...previous, [quizId]: "Enter a six-digit bank code and a 10-digit account number." }));
      return;
    }
    setPayoutBusyQuizId(quizId);
    setPayoutErrors((previous) => ({ ...previous, [quizId]: "" }));
    try {
      await submitRewardPayoutBeneficiary(quizId, bankCode, accountNumber);
      const status = await fetchRewardPayoutStatus(quizId);
      setRewardPayouts((previous) => ({ ...previous, [quizId]: status }));
      setPayoutAccountNumbers((previous) => ({ ...previous, [quizId]: "" }));
      showToast("Bank account verified. The payout is awaiting administrator release.", "success");
    } catch (reason) {
      setPayoutErrors((previous) => ({ ...previous, [quizId]: reason instanceof Error ? reason.message : "Unable to verify the bank account." }));
    } finally {
      setPayoutBusyQuizId(null);
    }
  };

  if (!currentUser) return <main className="mx-auto max-w-3xl px-4 py-16 text-center"><h1 className="font-display text-2xl font-semibold text-neutral-950 dark:text-white">Sign in to view your profile</h1><button type="button" onClick={() => navigate("discover")} className="mt-5 rounded-xl bg-[var(--quizare-brand-ink)] px-5 py-3 text-sm font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Return to Discover</button></main>;

  const canUseDeveloperAccess = currentUser.roles.includes("ADMIN");

  const progressionMilestones = Array.isArray(progression?.milestones) ? progression.milestones : [];
  const progressionLedger = Array.isArray(progression?.ledger) ? progression.ledger : [];
  const milestoneProgress = progression?.milestoneProgress ?? progressionMilestones.map((item) => ({
    id: String(item.milestoneId ?? item.id), title: String(item.title ?? "Earned milestone"), description: String(item.description ?? "Official achievement"),
    event: item.event === "QUIZZES_WON" ? "QUIZZES_WON" as const : "QUIZZES_COMPLETED" as const,
    threshold: Number(item.threshold ?? 0), currentValue: Number(item.threshold ?? 0), progressPercent: 100, earned: true, earnedAtMs: null,
  }));

  const results = verifiedResults.map((item) => ({ item, quiz: quizzes.find((quiz) => quiz.id === item.quizId) }));
  const totalCorrect = verifiedResults.reduce((sum, item) => sum + item.correctCount, 0);
  const totalQuestions = verifiedResults.reduce((sum, item) => sum + item.totalQuestions, 0);
  const averageScore = verifiedResults.length
    ? Math.round(verifiedResults.reduce((sum, item) => sum + item.score, 0) / verifiedResults.length)
    : 0;
  const accuracyPercent = totalQuestions ? Math.round((totalCorrect / totalQuestions) * 100) : 0;
  const bestScore = verifiedResults.reduce((best, item) => Math.max(best, item.score), 0);

  const copyFreshIdToken = async () => {
    const firebaseUser = auth.currentUser;
    if (!firebaseUser || firebaseUser.uid !== currentUser.uid) {
      showToast("Your sign-in session is not ready. Please sign in again.", "error");
      return;
    }

    setCopyingToken(true);
    try {
      // Force refresh so the copied token is current and suitable for the
      // production smoke test. The token is never rendered, logged or stored.
      const token = await firebaseUser.getIdToken(true);
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard access is unavailable. Open QUIZARE over HTTPS in a supported browser.");
      }
      await navigator.clipboard.writeText(token);
      showToast("Fresh Firebase ID token copied. Paste it only into your local terminal.", "success");
    } catch (reason) {
      showToast(reason instanceof Error ? reason.message : "Unable to copy the sign-in token.", "error");
    } finally {
      setCopyingToken(false);
    }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    const result = await updateCurrentUserProfile({ displayName, handle, bio, phoneNumber });
    setSaving(false);
    if (result.ok) {
      setEditing(false);
      showToast("Profile updated.", "success");
    } else setError(result.message);
  };

  return (
    <main className="quizare-workspace mx-auto w-full max-w-[1050px] space-y-6 bg-[var(--quizare-canvas-warm)] px-4 py-6 dark:bg-transparent sm:space-y-8 sm:px-6 sm:py-9">
      {!phoneRequired && <PageBreadcrumb label="My activity" mobileLabel="Activity" onBack={() => navigate("dashboard")} />}
      {phoneRequired && <section className="rounded-xl border border-[var(--quizare-accent-ink)]/40 bg-[var(--quizare-accent-ink)]/10 px-4 py-3"><p className="text-sm font-semibold text-[var(--quizare-brand-ink)] dark:text-[var(--quizare-accent-ink)]">Complete your account setup</p><p className="mt-1 text-xs leading-5 text-neutral-700 dark:text-neutral-300">Add a Nigerian mobile number to continue. It is saved privately to your account and used for payment verification when Reward Challenges become available.</p></section>}
      <section className="overflow-hidden rounded-2xl border border-[var(--quizare-brand-ink)]/10 bg-[var(--quizare-brand-ink)] text-white dark:border-[var(--quizare-accent-ink)]/15 dark:bg-[var(--quizare-brand-deep)] sm:rounded-3xl">
        <div className="flex flex-col gap-6 px-6 py-8 sm:flex-row sm:items-end sm:justify-between sm:px-9 sm:py-10">
          <div className="flex items-center gap-4">
            <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-[var(--quizare-accent-ink)] font-display text-2xl font-bold text-[var(--quizare-brand-ink)]">{currentUser.displayName.trim().charAt(0).toUpperCase() || "Q"}</div>
            <div className="min-w-0"><p className="type-eyebrow text-[var(--quizare-accent-ink)]">PARTICIPANT PROFILE</p><h1 className="type-page-title mt-1 truncate">{currentUser.displayName}</h1><p className="mt-1 text-sm text-white/65">@{currentUser.handle}</p></div>
          </div>
          {!phoneRequired && <button type="button" onClick={() => { setDisplayName(currentUser.displayName); setHandle(currentUser.handle); setBio(currentUser.bio); setPhoneNumber(currentUser.phoneNumber ?? ""); setError(""); setEditing((value) => !value); }} className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/10"><Edit3 className="h-3.5 w-3.5" />{editing ? "Close editor" : "Edit profile"}</button>}
        </div>
        <div className="grid grid-cols-2 border-t border-white/10 sm:grid-cols-4">
          <div className="px-6 py-4"><p className="text-[11px] uppercase tracking-wider text-white/55">Challenges played</p><p className="mt-1 font-display text-2xl font-semibold tabular-nums">{currentUser.quizzesPlayed}</p></div>
          <div className="border-l border-white/10 px-6 py-4"><p className="text-[11px] uppercase tracking-wider text-white/55">Challenge wins</p><p className="mt-1 font-display text-2xl font-semibold tabular-nums">{currentUser.quizzesWon}</p></div>
          <div className="border-t border-white/10 px-6 py-4 sm:border-l sm:border-t-0"><p className="text-[11px] uppercase tracking-wider text-white/55">Verified results</p><p className="mt-1 font-display text-2xl font-semibold tabular-nums">{results.length}</p></div>
          <div className="border-l border-t border-white/10 px-6 py-4 sm:border-t-0"><p className="text-[11px] uppercase tracking-wider text-white/55">Milestones earned</p><p className="mt-1 font-display text-2xl font-semibold tabular-nums">{milestoneProgress.filter((item) => item.earned).length}</p></div>
        </div>
      </section>

      {confirmedRewardQuizzes.length > 0 && (
        <section className="space-y-3">
          <div>
            <p className="type-eyebrow text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">REWARD CHALLENGES</p>
            <h2 className="mt-1 font-display text-xl font-semibold text-neutral-950 dark:text-white">Your reward payouts</h2>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">Only your confirmed wins appear here. Bank details are verified securely and never displayed in full.</p>
          </div>
          {payoutsLoading && <p role="status" className="text-xs text-neutral-500">Loading your payout records…</p>}
          {payoutErrors._load && <p role="alert" className="text-xs text-red-600 dark:text-red-300">{payoutErrors._load}</p>}
          {confirmedRewardQuizzes.map((quiz) => {
            const payout = rewardPayouts[quiz.id];
            const transfer = payout?.payout;
            const beneficiary = payout?.beneficiary;
            return (
              <article key={quiz.id} className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)] sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0"><h3 className="font-semibold text-neutral-950 dark:text-white">{quiz.title}</h3><p className="mt-1 text-xs text-neutral-500">{quiz.rewardChallenge?.amountMinor ? (quiz.rewardChallenge.amountMinor / 100).toLocaleString(undefined, { style: "currency", currency: quiz.rewardChallenge.currency || "NGN" }) : "Reward"} · First perfect score</p></div>
                  <span className="rounded-full border border-[var(--quizare-accent-muted)]/50 bg-[var(--quizare-accent-ink)]/10 px-2.5 py-1 text-[10px] font-semibold text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">{transfer?.status?.replaceAll("_", " ") ?? "PAYOUT NOT RELEASED"}</span>
                </div>
                {payoutsLoading ? (
                  <p role="status" className="mt-4 text-xs text-neutral-500">Retrieving the existing payout and beneficiary record…</p>
                ) : payoutErrors[quiz.id] ? (
                  <div role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-200">
                    <p className="font-semibold">Payout status could not be confirmed.</p>
                    <p className="mt-1">{payoutErrors[quiz.id]}</p>
                    <p className="mt-1">Bank details are hidden until the existing payout record has been retrieved.</p>
                    <button type="button" disabled={payoutBusyQuizId === quiz.id} onClick={() => void retryRewardPayoutStatus(quiz.id)} className="mt-3 rounded-lg border border-current/25 px-3 py-2 font-semibold disabled:opacity-50">{payoutBusyQuizId === quiz.id ? "Checking status…" : "Retry status check"}</button>
                  </div>
                ) : !payoutsLoading && !payout ? (
                  <div role="status" className="mt-4 rounded-xl border border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300">
                    Payout status is not available yet. Refresh the status before submitting beneficiary details.
                    <button type="button" disabled={payoutBusyQuizId === quiz.id} onClick={() => void retryRewardPayoutStatus(quiz.id)} className="ml-2 underline underline-offset-2 disabled:opacity-50">Check status</button>
                  </div>
                ) : beneficiary?.verified ? (
                  <div className="mt-4 rounded-xl bg-neutral-50 p-3 text-xs dark:bg-neutral-900">
                    <p className="font-semibold text-neutral-900 dark:text-white"><ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-emerald-600" />Verified beneficiary</p>
                    <p className="mt-1 text-neutral-600 dark:text-neutral-300">{beneficiary.accountName} · Account ending {beneficiary.accountNumberLast4}</p>
                    <p className="mt-1 text-[11px] text-neutral-500">Bank code {beneficiary.bankCode}. Await administrator payout release.</p>
                  </div>
                ) : !transfer ? (
                  <div className="mt-4 space-y-3">
                    <p className="text-xs text-neutral-600 dark:text-neutral-300">Submit your Nigerian bank details. TransactPay will verify the account name before it can be used for your reward payout.</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <label className="text-[11px] font-medium text-neutral-500">Bank code<input inputMode="numeric" maxLength={6} value={payoutBankCodes[quiz.id] ?? ""} onChange={(event) => setPayoutBankCodes((previous) => ({ ...previous, [quiz.id]: event.target.value.replace(/\D/g, "").slice(0, 6) }))} placeholder="6-digit bank code" className="mt-1.5 w-full rounded-lg border border-neutral-200 bg-transparent px-3 py-2.5 text-xs text-neutral-900 dark:border-neutral-700 dark:text-white" /></label>
                      <label className="text-[11px] font-medium text-neutral-500">Account number<input inputMode="numeric" maxLength={10} value={payoutAccountNumbers[quiz.id] ?? ""} onChange={(event) => setPayoutAccountNumbers((previous) => ({ ...previous, [quiz.id]: event.target.value.replace(/\D/g, "").slice(0, 10) }))} placeholder="10-digit account number" className="mt-1.5 w-full rounded-lg border border-neutral-200 bg-transparent px-3 py-2.5 text-xs text-neutral-900 dark:border-neutral-700 dark:text-white" /></label>
                    </div>
                    {payoutErrors[quiz.id] && <p role="alert" className="text-xs text-red-600 dark:text-red-300">{payoutErrors[quiz.id]}</p>}
                    <button type="button" disabled={payoutBusyQuizId === quiz.id} onClick={() => void saveRewardBeneficiary(quiz.id)} className="rounded-lg bg-[var(--quizare-brand-ink)] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">{payoutBusyQuizId === quiz.id ? "Verifying account…" : "Verify bank account"}</button>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-neutral-600 dark:text-neutral-300">Your payout request has been created. Status: {transfer.status.replaceAll("_", " ")}. Contact support if the status requires reconciliation.</p>
                )}
                {transfer && <p className="mt-3 text-[11px] text-neutral-500">Payout amount: {(transfer.amountMinor / 100).toLocaleString(undefined, { style: "currency", currency: transfer.currency || "NGN" })}. Processing is not confirmation of credit; the status changes only after provider reconciliation.</p>}
              </article>
            );
          })}
        </section>
      )}

      {canUseDeveloperAccess && (
      <section className="flex flex-col gap-3 rounded-2xl border border-[var(--quizare-accent-muted)]/50 bg-[var(--quizare-accent-ink)]/10 p-4 dark:border-[var(--quizare-accent-ink)]/20 dark:bg-[var(--quizare-accent-ink)]/5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--quizare-accent-ink)]/25 text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]"><KeyRound className="h-4 w-4" /></span>
          <div>
            <h2 className="text-base font-semibold text-[var(--quizare-brand-ink)] dark:text-white">Developer access</h2>
            <p className="mt-1 max-w-xl text-xs leading-5 text-neutral-600 dark:text-neutral-400">Copy a fresh Firebase ID token for the production smoke test. It belongs to your signed-in account and expires automatically.</p>
            <p className="mt-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-500">Treat it like a password. Never share it or commit it to Git.</p>
          </div>
        </div>
        <button type="button" onClick={() => void copyFreshIdToken()} disabled={copyingToken} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[var(--quizare-brand-hover)] disabled:cursor-wait disabled:opacity-60 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)] dark:hover:bg-[var(--quizare-accent-hover)]">
          <Copy className="h-3.5 w-3.5" />{copyingToken ? "Copying…" : "Copy fresh ID token"}
        </button>
      </section>
      )}

      <section aria-labelledby="profile-performance-heading" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div><p className="type-eyebrow text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">Verified record</p><h2 id="profile-performance-heading" className="mt-1 font-display text-lg font-semibold text-neutral-950 dark:text-white">Performance snapshot</h2></div>
          <p className="text-[11px] text-neutral-500">{verifiedResultsCursor ? `Showing ${verifiedResults.length.toLocaleString()} of ${verifiedResultsTotalCount.toLocaleString()} verified finishes` : `Based on all ${verifiedResultsTotalCount.toLocaleString()} verified finishes`}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">Average score</p><p className="mt-1 font-display text-2xl font-bold tabular-nums text-neutral-950 dark:text-white">{verifiedResults.length ? averageScore : "—"}</p><p className="mt-1 text-[11px] text-neutral-500">Mean score per verified finish</p></div>
          <div className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">Answer accuracy</p><p className="mt-1 font-display text-2xl font-bold tabular-nums text-neutral-950 dark:text-white">{verifiedResults.length ? `${accuracyPercent}%` : "—"}</p><p className="mt-1 text-[11px] text-neutral-500">{totalCorrect} correct of {totalQuestions} questions</p></div>
          <div className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">Personal best</p><p className="mt-1 font-display text-2xl font-bold tabular-nums text-neutral-950 dark:text-white">{verifiedResults.length ? bestScore : "—"}</p><p className="mt-1 text-[11px] text-neutral-500">Highest verified challenge score</p></div>
        </div>
      </section>

      {editing && <form onSubmit={save} className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)] sm:p-6">
        <div><h2 className="font-display text-lg font-semibold text-neutral-950 dark:text-white">{phoneRequired ? "Add your phone number" : "Profile details"}</h2><p className="mt-1 text-xs text-neutral-500">{phoneRequired ? "A valid Nigerian mobile number is required to finish setting up your account." : "These details are saved to your trusted QUIZARE account profile."}</p></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-xs font-medium text-neutral-600 dark:text-neutral-300">Display name<input required minLength={2} maxLength={80} value={displayName} onChange={(event) => setDisplayName(event.target.value)} className="mt-1.5 w-full rounded-xl border border-neutral-200 bg-transparent px-3 py-2.5 text-sm text-neutral-950 dark:border-neutral-700 dark:text-white" /></label>
          <label className="text-xs font-medium text-neutral-600 dark:text-neutral-300">Username<input required minLength={3} maxLength={30} pattern="[A-Za-z0-9_]+" value={handle} onChange={(event) => setHandle(event.target.value)} className="mt-1.5 w-full rounded-xl border border-neutral-200 bg-transparent px-3 py-2.5 text-sm text-neutral-950 dark:border-neutral-700 dark:text-white" /></label>
          <label className="text-xs font-medium text-neutral-600 dark:text-neutral-300">Phone number<input required type="tel" inputMode="tel" autoComplete="tel" value={phoneNumber} onChange={(event) => setPhoneNumber(event.target.value)} placeholder="08012345678 or +2348012345678" className="mt-1.5 w-full rounded-xl border border-neutral-200 bg-transparent px-3 py-2.5 text-sm text-neutral-950 dark:border-neutral-700 dark:text-white" /><span className="mt-1 block text-[11px] text-neutral-500">Nigerian mobile number, saved in +234 format</span></label>
          <label className="text-xs font-medium text-neutral-600 dark:text-neutral-300 sm:col-span-2">Bio<textarea maxLength={280} rows={3} value={bio} onChange={(event) => setBio(event.target.value)} className="mt-1.5 w-full rounded-xl border border-neutral-200 bg-transparent px-3 py-2.5 text-sm text-neutral-950 dark:border-neutral-700 dark:text-white" /></label>
        </div>
        {error && <p role="alert" className="text-xs text-red-600 dark:text-red-300">{error}</p>}
        <div className="flex justify-end"><button type="submit" disabled={saving} className="rounded-xl bg-[var(--quizare-brand-ink)] px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">{saving ? "Saving…" : "Save profile"}</button></div>
      </form>}

      <p className="rounded-xl border border-neutral-200 bg-white px-4 py-3 text-xs leading-5 text-neutral-500 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)] dark:text-neutral-400">QUIZARE participation records and platform achievements reflect activity within the platform. They are not professional qualifications, licences, certifications or regulatory endorsements.</p>

      <section className="grid gap-4 sm:gap-5 lg:grid-cols-[1.3fr_0.7fr]">
        <div className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)] sm:p-6">
          <div className="flex items-center justify-between gap-3"><div><p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">Participation record</p><h2 className="mt-1 font-display text-lg font-semibold text-neutral-950 dark:text-white sm:text-xl">Verified challenge history</h2><p className="mt-1 text-[11px] text-neutral-500">{verifiedResults.length.toLocaleString()} of {verifiedResultsTotalCount.toLocaleString()} records loaded</p></div><Trophy className="h-5 w-5 text-[var(--quizare-accent-strong)]" /></div>
          {resultsLoading ? <p className="mt-5 text-xs text-neutral-500">Loading verified history…</p> : resultsError ? <p role="alert" className="mt-5 text-xs text-red-600 dark:text-red-300">{resultsError}</p> : results.length ? <div className="mt-5 divide-y divide-neutral-100 dark:divide-neutral-800">{results.map(({ item, quiz }) => <button key={item.attemptId} type="button" onClick={() => navigate("results", item.quizId)} className="flex w-full items-center gap-3 py-4 text-left first:pt-0 last:pb-0"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--quizare-accent-ink)]/20 font-display font-semibold text-[var(--quizare-brand-ink)] dark:text-[var(--quizare-accent-ink)]"><Trophy className="h-4 w-4" /></span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-neutral-950 dark:text-white">{quiz?.title ?? "Completed challenge"}</span><span className="mt-1 block text-xs text-neutral-500">{quiz?.categoryName ?? "QUIZARE"} · {item.correctCount}/{item.totalQuestions} correct · {new Date(item.completedAtMs).toLocaleDateString()}</span></span><span className="shrink-0 text-right"><span className="block font-display text-lg font-semibold tabular-nums text-neutral-950 dark:text-white">{item.score}<span className="ml-1 text-[11px] font-medium text-neutral-500">PTS</span></span><span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">Verified</span></span></button>)}</div> : <div className="mt-5 rounded-xl border border-dashed border-neutral-200 px-5 py-8 text-center dark:border-neutral-700"><Trophy className="mx-auto h-6 w-6 text-neutral-400" /><p className="mt-3 text-sm font-semibold text-neutral-800 dark:text-neutral-200">Your participation record starts here</p><p className="mt-1 text-xs text-neutral-500">Your verified challenge results will appear here after the results are finalized.</p><button type="button" onClick={() => navigate("discover")} className="mt-4 rounded-lg bg-[var(--quizare-brand-ink)] px-4 py-2 text-xs font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Explore knowledge challenges</button></div>}
          {verifiedResultsCursor && <div className="mt-4 flex justify-center"><button type="button" onClick={() => void loadMoreVerifiedResults()} disabled={resultsMoreLoading} className="min-h-10 rounded-xl border border-neutral-200 px-4 text-xs font-semibold text-[var(--quizare-brand-ink)] disabled:opacity-50 dark:border-neutral-700 dark:text-white">{resultsMoreLoading ? "Loading…" : "Load more results"}</button></div>}
          {resultsError && verifiedResults.length > 0 && <p role="alert" className="mt-3 text-xs text-red-600 dark:text-red-300">{resultsError}</p>}
        </div>
        <div className="space-y-5">
          <section className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)] sm:p-5">
            <div className="flex items-center gap-2"><UserRound className="h-4 w-4 text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]" /><h2 className="font-display text-base font-semibold text-neutral-950 dark:text-white">About me</h2></div>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-neutral-600 dark:text-neutral-300">{currentUser.bio || "Add a short introduction to your profile."}</p>
            <div className="mt-3 text-xs text-neutral-500 dark:text-neutral-400">Phone number: {currentUser.phoneNumber || "Not added yet"}</div>
            <div className="mt-4 flex items-center gap-2 border-t border-neutral-100 pt-3 text-xs text-neutral-500 dark:border-neutral-800"><ShieldCheck className="h-3.5 w-3.5" />{currentUser.emailVerified ? "Email verified" : "Email verification pending"}</div>
            <p className="mt-2 text-[11px] text-neutral-400">Account roles: {currentUser.roles.join(" · ")}</p>
          </section>
          <section className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
            <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-2"><Award className="h-4 w-4 text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]" /><h2 className="font-display text-base font-semibold text-neutral-950 dark:text-white">Platform achievements</h2></div>{progression?.enabled && <span className="text-[11px] font-semibold text-neutral-500">{milestoneProgress.filter((item) => item.earned).length}/{milestoneProgress.length} unlocked</span>}</div>
            {progressionLoading ? <p className="mt-3 text-xs text-neutral-500">Loading achievements…</p> : progressionError ? <p role="alert" className="mt-3 text-xs text-red-600 dark:text-red-300">{progressionError}</p> : progression?.enabled ? milestoneProgress.length ? <div className="mt-4 grid gap-3 sm:grid-cols-2">{milestoneProgress.map((item) => <div key={item.id} className={`rounded-xl border p-3 ${item.earned ? "border-[var(--quizare-accent-muted)] bg-[var(--quizare-accent-ink)]/10 dark:border-[var(--quizare-accent-deep)]" : "border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900/60"}`}><div className="flex items-start gap-2.5"><span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${item.earned ? "bg-[var(--quizare-accent-ink)] text-[var(--quizare-brand-ink)]" : "bg-neutral-200 text-neutral-500 dark:bg-neutral-800"}`}><Award className="h-4 w-4" /></span><div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-2"><p className="truncate text-xs font-bold text-neutral-900 dark:text-white">{item.title}</p><span className={`shrink-0 text-[11px] font-bold uppercase tracking-wide ${item.earned ? "text-emerald-700 dark:text-emerald-400" : "text-neutral-400"}`}>{item.earned ? "Unlocked" : "Locked"}</span></div><p className="mt-1 text-[11px] leading-4 text-neutral-500">{item.description}</p></div></div><div className="mt-3"><div className="mb-1 flex justify-between text-[11px] tabular-nums text-neutral-500"><span>{item.currentValue.toLocaleString()} / {item.threshold.toLocaleString()} {item.event === "QUIZZES_WON" ? "wins" : "completions"}</span><span>{item.progressPercent}%</span></div><div className="h-1.5 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800"><div className={`h-full rounded-full ${item.earned ? "bg-emerald-500" : "bg-[var(--quizare-accent-ink)]"}`} style={{ width: `${item.progressPercent}%` }} /></div>{item.earned && item.earnedAtMs && <p className="mt-2 text-[11px] text-emerald-700 dark:text-emerald-400">Unlocked {new Date(item.earnedAtMs).toLocaleDateString()}</p>}</div></div>)}</div> : <p className="mt-3 text-xs text-neutral-500">No achievement milestones are configured in the active ruleset.</p> : <p className="mt-3 text-xs leading-5 text-neutral-500">Achievement awards are not active. Your verified QUIZARE results remain your participation record, not a professional qualification.</p>}
          </section>
          <section className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
            <div className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]" /><h2 className="font-display text-base font-semibold text-neutral-950 dark:text-white">Participation progress</h2></div>
            {progressionLoading ? <p className="mt-3 text-xs text-neutral-500">Loading your progress…</p> : progressionError ? <p role="alert" className="mt-3 text-xs text-red-600 dark:text-red-300">{progressionError}</p> : progression?.enabled ? <div className="mt-4 space-y-4">
              <div className="flex items-end justify-between"><div><p className="text-[11px] uppercase tracking-wider text-neutral-500">Lifetime points</p><p className="mt-1 font-display text-3xl font-semibold tabular-nums text-neutral-950 dark:text-white">{progression.totalPoints.toLocaleString()}</p></div>{progression.level && <div className="text-right"><p className="text-[11px] uppercase tracking-wider text-neutral-500">Current level</p><p className="mt-1 text-sm font-semibold text-[var(--quizare-brand-ink)] dark:text-[var(--quizare-accent-ink)]">{progression.level.level} · {progression.level.title}</p></div>}</div>
              {progression.level && progression.level.nextLevel !== null && <div><div className="mb-1.5 flex justify-between text-[11px] text-neutral-500"><span>{progression.level.pointsIntoLevel.toLocaleString()} points into this level</span><span>{progression.level.pointsToNextLevel?.toLocaleString()} to next</span></div><div className="h-2 overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800"><div className="h-full rounded-full bg-[var(--quizare-accent-ink)]" style={{ width: `${progression.level.progressPercent}%` }} /></div></div>}
              <div className="grid grid-cols-2 gap-3"><div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-900"><p className="text-[11px] text-neutral-500">Challenges completed</p><p className="mt-1 text-lg font-semibold tabular-nums text-neutral-900 dark:text-white">{progression.quizzesCompleted}</p></div><div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-900"><p className="text-[11px] text-neutral-500">Challenge wins</p><p className="mt-1 text-lg font-semibold tabular-nums text-neutral-900 dark:text-white">{progression.quizzesWon}</p></div></div>
              {progressionLedger.length > 0 && <div><p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">Recent points activity</p><div className="mt-2 space-y-2">{progressionLedger.slice(0,5).map((item) => <div key={item.id} className="flex justify-between gap-3 text-xs"><span className="text-neutral-600 dark:text-neutral-300">{String(item.event ?? "Points update").replaceAll("_"," ").toLowerCase()}</span><strong className={Number(item.pointsDelta) >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-red-600"}>{Number(item.pointsDelta) > 0 ? "+" : ""}{Number(item.pointsDelta).toLocaleString()}</strong></div>)}</div></div>}
            </div> : <div className="mt-3 space-y-1.5 text-xs leading-5 text-neutral-500"><p className="font-semibold text-neutral-700 dark:text-neutral-200">Points and levels are not enabled in this environment.</p><p>No progression awards are being issued here yet. Your verified challenge results remain available and are not affected by this setting. Assessment-period standings will only appear after their scoring policy is approved.</p></div>}
          </section>
        </div>
      </section>

      <section className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)] sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div><p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">Account history</p><h2 className="mt-1 font-display text-lg font-semibold text-neutral-950 dark:text-white">Recent activity</h2><p className="mt-1 text-xs text-neutral-500">A private record of actions associated with your account.</p></div>
          <CalendarDays className="h-5 w-5 text-[var(--quizare-accent-strong)]"/>
        </div>
        {activityLoading ? <p role="status" className="mt-4 text-xs text-neutral-500">Loading account activity…</p> : activityError && !activity.length ? <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-300">{activityError}</div> : activity.length ? <div className="mt-4 divide-y divide-neutral-100 dark:divide-neutral-800">
          {activity.map((entry) => <article key={entry.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between sm:gap-5"><div className="min-w-0"><p className="text-xs font-semibold text-neutral-800 dark:text-neutral-100">{entry.summary || entry.action.replaceAll("_", " ").toLowerCase()}</p><p className="mt-1 text-[10px] uppercase tracking-wide text-neutral-400">{entry.action.replaceAll("_", " ")}</p></div><time className="shrink-0 text-[10px] tabular-nums text-neutral-500" dateTime={entry.createdAtMs ? new Date(entry.createdAtMs).toISOString() : undefined}>{entry.createdAtMs ? new Date(entry.createdAtMs).toLocaleString() : "Date unavailable"}</time></article>)}
        </div> : !activityLoading ? <p className="mt-4 rounded-xl border border-dashed border-neutral-200 px-4 py-6 text-center text-xs text-neutral-500 dark:border-neutral-700">Account activity will appear here as you use QUIZARE.</p> : null}
        {activityError && activity.length > 0 && <p role="alert" className="mt-3 text-xs text-red-600 dark:text-red-300">{activityError}</p>}
        {activityCursor && <div className="mt-4 flex justify-center"><button type="button" onClick={() => void loadMoreActivity()} disabled={activityMoreLoading} className="min-h-10 rounded-xl border border-neutral-200 px-4 text-xs font-semibold text-[var(--quizare-brand-ink)] disabled:opacity-50 dark:border-neutral-700 dark:text-white">{activityMoreLoading ? "Loading…" : "Load more activity"}</button></div>}
      </section>
    </main>
  );
};
