import React, { useEffect, useState } from "react";
import { Award, CalendarDays, Copy, Edit3, KeyRound, ShieldCheck, Trophy, UserRound } from "lucide-react";
import { useQuizare } from "../services/QuizareContext";
import { PageBreadcrumb } from "./PageBreadcrumb";
import { auth } from "../services/firebase";
import type { AuditLogEntry } from "../types/domain";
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
  const [resultsLoading, setResultsLoading] = useState(false);
  const [resultsError, setResultsError] = useState("");
  const [copyingToken, setCopyingToken] = useState(false);
  const [rewardPayouts, setRewardPayouts] = useState<Record<string, ApiRewardPayoutStatus>>({});
  const [payoutsLoading, setPayoutsLoading] = useState(false);
  const [payoutBankCodes, setPayoutBankCodes] = useState<Record<string, string>>({});
  const [payoutAccountNumbers, setPayoutAccountNumbers] = useState<Record<string, string>>({});
  const [payoutBusyQuizId, setPayoutBusyQuizId] = useState<string | null>(null);
  const [payoutErrors, setPayoutErrors] = useState<Record<string, string>>({});
  const [activity, setActivity] = useState<AuditLogEntry[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityLoadingMore, setActivityLoadingMore] = useState(false);
  const [activityCursor, setActivityCursor] = useState<string | null>(null);
  const [activityError, setActivityError] = useState("");

  useEffect(() => {
    let active = true;
    if (!currentUser) { setActivity([]); return () => { active = false; }; }
    setActivityLoading(true);
    setActivityError("");
    void fetchMyActivity().then((page) => {
      if (active) {
        setActivity(page.entries);
        setActivityCursor(page.nextCursor);
      }
    }).catch((reason: unknown) => {
      if (active) setActivityError(reason instanceof Error ? reason.message : "Unable to load account activity.");
    }).finally(() => { if (active) setActivityLoading(false); });
    return () => { active = false; };
  }, [currentUser?.uid]);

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
    if (!currentUser) { setVerifiedResults([]); return () => { active = false; }; }
    setResultsLoading(true);
    setResultsError("");
    void fetchMyVerifiedResults().then((items) => {
      if (active) setVerifiedResults(items
        .filter((item) => item.finalized && item.completionStatus === "VERIFIED")
        .sort((a, b) => b.completedAtMs - a.completedAtMs));
    }).catch((reason: unknown) => {
      if (active) setResultsError(reason instanceof Error ? reason.message : "Unable to load verified results.");
    }).finally(() => { if (active) setResultsLoading(false); });
    return () => { active = false; };
  }, [currentUser?.uid]);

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
    void Promise.all(ids.map(async (quizId) => [quizId, await fetchRewardPayoutStatus(quizId)] as const))
      .then((entries) => { if (active) setRewardPayouts(Object.fromEntries(entries)); })
      .catch((reason: unknown) => {
        if (active) setPayoutErrors((previous) => ({ ...previous, _load: reason instanceof Error ? reason.message : "Unable to load reward payout status." }));
      })
      .finally(() => { if (active) setPayoutsLoading(false); });
    return () => { active = false; };
  }, [currentUser?.uid, confirmedRewardQuizIds]);

  const loadMoreActivity = async () => {
    if (!activityCursor || activityLoadingMore || activityLoading) return;
    setActivityLoadingMore(true);
    setActivityError("");
    try {
      const page = await fetchMyActivity(activityCursor);
      setActivity((previous) => {
        const seen = new Set(previous.map((item) => item.id));
        return [...previous, ...page.entries.filter((item) => !seen.has(item.id))];
      });
      setActivityCursor(page.nextCursor);
    } catch (reason) {
      setActivityError(reason instanceof Error ? reason.message : "Unable to load more account activity.");
    } finally {
      setActivityLoadingMore(false);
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

  if (!currentUser) return <main className="mx-auto max-w-3xl px-4 py-16 text-center"><h1 className="font-display text-2xl font-semibold text-neutral-950 dark:text-white">Sign in to view your profile</h1><button type="button" onClick={() => navigate("discover")} className="mt-5 rounded-xl bg-[#172D29] px-5 py-3 text-sm font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Return to Discover</button></main>;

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
    <main className="mx-auto max-w-[1050px] space-y-5 bg-[#FBFAF6] px-3 py-5 dark:bg-transparent sm:space-y-7 sm:px-6 sm:py-8">
      {!phoneRequired && <PageBreadcrumb label="My activity" mobileLabel="Activity" onBack={() => navigate("dashboard")} />}
      {phoneRequired && <section className="rounded-xl border border-[#F3B76B]/40 bg-[#F3B76B]/10 px-4 py-3"><p className="text-sm font-semibold text-[#172D29] dark:text-[#F3B76B]">Complete your account setup</p><p className="mt-1 text-xs leading-5 text-neutral-700 dark:text-neutral-300">Add a Nigerian mobile number to continue. It is saved privately to your account and used for payment verification when Reward Challenges become available.</p></section>}
      <section className="overflow-hidden rounded-2xl border border-[#172D29]/10 bg-[#172D29] text-white dark:border-[#F3B76B]/15 dark:bg-[#13241F] sm:rounded-3xl">
        <div className="flex flex-col gap-6 px-6 py-8 sm:flex-row sm:items-end sm:justify-between sm:px-9 sm:py-10">
          <div className="flex items-center gap-4">
            <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-[#F3B76B] font-display text-2xl font-bold text-[#172D29]">{currentUser.displayName.trim().charAt(0).toUpperCase() || "Q"}</div>
            <div className="min-w-0"><p className="type-eyebrow text-[#F3B76B]">PARTICIPANT PROFILE</p><h1 className="type-page-title mt-1 truncate">{currentUser.displayName}</h1><p className="mt-1 text-sm text-white/65">@{currentUser.handle}</p></div>
          </div>
          {!phoneRequired && <button type="button" onClick={() => { setDisplayName(currentUser.displayName); setHandle(currentUser.handle); setBio(currentUser.bio); setPhoneNumber(currentUser.phoneNumber ?? ""); setError(""); setEditing((value) => !value); }} className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/10"><Edit3 className="h-3.5 w-3.5" />{editing ? "Close editor" : "Edit profile"}</button>}
        </div>
        <div className="grid grid-cols-2 border-t border-white/10 sm:grid-cols-4">
          <div className="px-6 py-4"><p className="text-[11px] uppercase tracking-wider text-white/55">Challenges played</p><p className="mt-1 font-display text-2xl font-semibold tabular-nums">{currentUser.quizzesPlayed}</p></div>
          <div className="border-l border-white/10 px-6 py-4"><p className="text-[11px] uppercase tracking-wider text-white/55">Challenge wins</p><p className="mt-1 font-display text-2xl font-semibold tabular-nums">{currentUser.quizzesWon}</p></div>
          <div className="border-t border-white/10 px-6 py-4 sm:border-l sm:border-t-0"><p className="text-[11px] uppercase tracking-wider text-white/55">Verified results</p><p className="mt-1 font-display text-2xl font-semibold tabular-nums">{results.length}</p></div>
          <div className="border-l border-t border-white/10 px-6 py-4 sm:border-t-0"><p className="text-[11px] uppercase tracking-wider text-white/55">Platform milestones</p><p className="mt-1 font-display text-2xl font-semibold tabular-nums">{progressionMilestones.length}</p></div>
        </div>
      </section>

      {confirmedRewardQuizzes.length > 0 && (
        <section className="space-y-3">
          <div>
            <p className="type-eyebrow text-[#8A592A] dark:text-[#F3B76B]">REWARD CHALLENGES</p>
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
              <article key={quiz.id} className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#111318] sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0"><h3 className="font-semibold text-neutral-950 dark:text-white">{quiz.title}</h3><p className="mt-1 text-xs text-neutral-500">{quiz.rewardChallenge?.amountMinor ? (quiz.rewardChallenge.amountMinor / 100).toLocaleString(undefined, { style: "currency", currency: quiz.rewardChallenge.currency || "NGN" }) : "Reward"} · First perfect score</p></div>
                  <span className="rounded-full border border-[#D7B477]/50 bg-[#F3B76B]/10 px-2.5 py-1 text-[10px] font-semibold text-[#8A592A] dark:text-[#F3B76B]">{transfer?.status?.replaceAll("_", " ") ?? "PAYOUT NOT RELEASED"}</span>
                </div>
                {beneficiary?.verified ? (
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
                    <button type="button" disabled={payoutBusyQuizId === quiz.id} onClick={() => void saveRewardBeneficiary(quiz.id)} className="rounded-lg bg-[#172D29] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[#F3B76B] dark:text-[#172D29]">{payoutBusyQuizId === quiz.id ? "Verifying account…" : "Verify bank account"}</button>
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

      <section className="flex flex-col gap-3 rounded-2xl border border-[#D7B477]/50 bg-[#F3B76B]/10 p-4 dark:border-[#F3B76B]/20 dark:bg-[#F3B76B]/5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#F3B76B]/25 text-[#8A592A] dark:text-[#F3B76B]"><KeyRound className="h-4 w-4" /></span>
          <div>
            <h2 className="text-base font-semibold text-[#172D29] dark:text-white">Developer access</h2>
            <p className="mt-1 max-w-xl text-xs leading-5 text-neutral-600 dark:text-neutral-400">Copy a fresh Firebase ID token for the production smoke test. It belongs to your signed-in account and expires automatically.</p>
            <p className="mt-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-500">Treat it like a password. Never share it or commit it to Git.</p>
          </div>
        </div>
        <button type="button" onClick={() => void copyFreshIdToken()} disabled={copyingToken} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#172D29] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#24443D] disabled:cursor-wait disabled:opacity-60 dark:bg-[#F3B76B] dark:text-[#172D29] dark:hover:bg-[#f6c782]">
          <Copy className="h-3.5 w-3.5" />{copyingToken ? "Copying…" : "Copy fresh ID token"}
        </button>
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#111318]"><p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">Average score</p><p className="mt-1 font-display text-2xl font-bold tabular-nums text-neutral-950 dark:text-white">{verifiedResults.length ? averageScore : "—"}</p><p className="mt-1 text-[11px] text-neutral-500">Across your latest 100 verified finishes</p></div>
        <div className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#111318]"><p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">Answer accuracy</p><p className="mt-1 font-display text-2xl font-bold tabular-nums text-neutral-950 dark:text-white">{verifiedResults.length ? `${accuracyPercent}%` : "—"}</p><p className="mt-1 text-[11px] text-neutral-500">{totalCorrect} correct of {totalQuestions} questions</p></div>
        <div className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#111318]"><p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">Personal best</p><p className="mt-1 font-display text-2xl font-bold tabular-nums text-neutral-950 dark:text-white">{verifiedResults.length ? bestScore : "—"}</p><p className="mt-1 text-[11px] text-neutral-500">Highest score across your latest 100 verified challenge results</p></div>
      </section>

      {editing && <form onSubmit={save} className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#111318] sm:p-6">
        <div><h2 className="font-display text-lg font-semibold text-neutral-950 dark:text-white">{phoneRequired ? "Add your phone number" : "Profile details"}</h2><p className="mt-1 text-xs text-neutral-500">{phoneRequired ? "A valid Nigerian mobile number is required to finish setting up your account." : "These details are saved to your trusted QUIZARE account profile."}</p></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-xs font-medium text-neutral-600 dark:text-neutral-300">Display name<input required minLength={2} maxLength={80} value={displayName} onChange={(event) => setDisplayName(event.target.value)} className="mt-1.5 w-full rounded-xl border border-neutral-200 bg-transparent px-3 py-2.5 text-sm text-neutral-950 dark:border-neutral-700 dark:text-white" /></label>
          <label className="text-xs font-medium text-neutral-600 dark:text-neutral-300">Username<input required minLength={3} maxLength={30} pattern="[A-Za-z0-9_]+" value={handle} onChange={(event) => setHandle(event.target.value)} className="mt-1.5 w-full rounded-xl border border-neutral-200 bg-transparent px-3 py-2.5 text-sm text-neutral-950 dark:border-neutral-700 dark:text-white" /></label>
          <label className="text-xs font-medium text-neutral-600 dark:text-neutral-300">Phone number<input required type="tel" inputMode="tel" autoComplete="tel" value={phoneNumber} onChange={(event) => setPhoneNumber(event.target.value)} placeholder="08012345678 or +2348012345678" className="mt-1.5 w-full rounded-xl border border-neutral-200 bg-transparent px-3 py-2.5 text-sm text-neutral-950 dark:border-neutral-700 dark:text-white" /><span className="mt-1 block text-[11px] text-neutral-500">Nigerian mobile number, saved in +234 format</span></label>
          <label className="text-xs font-medium text-neutral-600 dark:text-neutral-300 sm:col-span-2">Bio<textarea maxLength={280} rows={3} value={bio} onChange={(event) => setBio(event.target.value)} className="mt-1.5 w-full rounded-xl border border-neutral-200 bg-transparent px-3 py-2.5 text-sm text-neutral-950 dark:border-neutral-700 dark:text-white" /></label>
        </div>
        {error && <p role="alert" className="text-xs text-red-600 dark:text-red-300">{error}</p>}
        <div className="flex justify-end"><button type="submit" disabled={saving} className="rounded-xl bg-[#172D29] px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[#F3B76B] dark:text-[#172D29]">{saving ? "Saving…" : "Save profile"}</button></div>
      </form>}

      <section className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#111318] sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div><p className="type-eyebrow text-[#9A672B] dark:text-[#F3B76B]">Account activity</p><h2 className="mt-1 font-display text-lg font-semibold text-neutral-950 dark:text-white">Recent activity</h2></div>
          <CalendarDays className="h-5 w-5 text-neutral-400" />
        </div>
        {activityLoading ? <p role="status" className="mt-4 text-xs text-neutral-500">Loading account activity…</p> : activityError && activity.length === 0 ? <div className="mt-4 flex flex-wrap items-center justify-between gap-2"><p role="alert" className="text-xs text-red-600 dark:text-red-300">{activityError}</p><button type="button" onClick={() => { setActivityLoading(true); setActivityError(""); void fetchMyActivity().then((page) => { setActivity(page.entries); setActivityCursor(page.nextCursor); }).catch((reason: unknown) => setActivityError(reason instanceof Error ? reason.message : "Unable to load account activity.")).finally(() => setActivityLoading(false)); }} className="text-xs font-semibold underline">Retry</button></div> : activity.length ? <>
          <ol className="mt-4 divide-y divide-neutral-100 dark:divide-neutral-800">{activity.map((item) => <li key={item.id} className="py-3 first:pt-0 last:pb-0"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-xs font-semibold text-neutral-900 dark:text-white">{item.action.replaceAll("_", " ").toLowerCase()}</p><p className="mt-1 text-xs leading-5 text-neutral-600 dark:text-neutral-300">{item.summary}</p></div><time className="shrink-0 text-[10px] text-neutral-400" dateTime={new Date(item.createdAtMs).toISOString()}>{new Date(item.createdAtMs).toLocaleDateString()}</time></div></li>)}</ol>
          {activityError && <p role="alert" className="mt-3 text-xs text-red-600 dark:text-red-300">{activityError}</p>}
          {activityCursor && <div className="mt-3 flex justify-end"><button type="button" disabled={activityLoadingMore} onClick={() => void loadMoreActivity()} className="inline-flex items-center gap-2 rounded-lg border border-neutral-200 px-3 py-2 text-xs font-semibold text-neutral-600 disabled:opacity-40 dark:border-neutral-700 dark:text-neutral-300">{activityLoadingMore ? "Loading…" : "Load more activity"}</button></div>}
        </> : <p className="mt-4 text-xs text-neutral-500">Your account activity will appear here as actions are recorded.</p>}
      </section>

      <p className="rounded-xl border border-neutral-200 bg-white px-4 py-3 text-xs leading-5 text-neutral-500 dark:border-neutral-800 dark:bg-[#111318] dark:text-neutral-400">QUIZARE participation records and platform achievements reflect activity within the platform. They are not professional qualifications, licences, certifications or regulatory endorsements.</p>

      <section className="grid gap-4 sm:gap-5 lg:grid-cols-[1.3fr_0.7fr]">
        <div className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#111318] sm:p-6">
          <div className="flex items-center justify-between gap-3"><div><p className="type-eyebrow text-[#9A672B] dark:text-[#F3B76B]">Participation record</p><h2 className="mt-1 font-display text-lg font-semibold text-neutral-950 dark:text-white sm:text-xl">Verified challenge history</h2></div><Trophy className="h-5 w-5 text-[#C58B3A]" /></div>
          {resultsLoading ? <p className="mt-5 text-xs text-neutral-500">Loading verified history…</p> : resultsError ? <p role="alert" className="mt-5 text-xs text-red-600 dark:text-red-300">{resultsError}</p> : results.length ? <div className="mt-5 divide-y divide-neutral-100 dark:divide-neutral-800">{results.map(({ item, quiz }) => <button key={item.attemptId} type="button" onClick={() => navigate("results", item.quizId)} className="flex w-full items-center gap-3 py-4 text-left first:pt-0 last:pb-0"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#F3B76B]/20 font-display font-semibold text-[#172D29] dark:text-[#F3B76B]"><Trophy className="h-4 w-4" /></span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-neutral-950 dark:text-white">{quiz?.title ?? "Completed challenge"}</span><span className="mt-1 block text-xs text-neutral-500">{quiz?.categoryName ?? "QUIZARE"} · {item.correctCount}/{item.totalQuestions} correct · {new Date(item.completedAtMs).toLocaleDateString()}</span></span><span className="shrink-0 text-right"><span className="block font-display text-lg font-semibold tabular-nums text-neutral-950 dark:text-white">{item.score}<span className="ml-1 text-[11px] font-medium text-neutral-500">PTS</span></span><span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">Verified</span></span></button>)}</div> : <div className="mt-5 rounded-xl border border-dashed border-neutral-200 px-5 py-8 text-center dark:border-neutral-700"><Trophy className="mx-auto h-6 w-6 text-neutral-400" /><p className="mt-3 text-sm font-semibold text-neutral-800 dark:text-neutral-200">Your participation record starts here</p><p className="mt-1 text-xs text-neutral-500">Your verified challenge results will appear here after the results are finalized.</p><button type="button" onClick={() => navigate("discover")} className="mt-4 rounded-lg bg-[#172D29] px-4 py-2 text-xs font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Explore knowledge challenges</button></div>}
        </div>
        <div className="space-y-5">
          <section className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#111318] sm:p-5">
            <div className="flex items-center gap-2"><UserRound className="h-4 w-4 text-[#9A672B] dark:text-[#F3B76B]" /><h2 className="font-display text-base font-semibold text-neutral-950 dark:text-white">About me</h2></div>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-neutral-600 dark:text-neutral-300">{currentUser.bio || "Add a short introduction to your profile."}</p>
            <div className="mt-3 text-xs text-neutral-500 dark:text-neutral-400">Phone number: {currentUser.phoneNumber || "Not added yet"}</div>
            <div className="mt-4 flex items-center gap-2 border-t border-neutral-100 pt-3 text-xs text-neutral-500 dark:border-neutral-800"><ShieldCheck className="h-3.5 w-3.5" />{currentUser.emailVerified ? "Email verified" : "Email verification pending"}</div>
            <p className="mt-2 text-[11px] text-neutral-400">Account roles: {currentUser.roles.join(" · ")}</p>
          </section>
          <section className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#111318]">
            <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-2"><Award className="h-4 w-4 text-[#9A672B] dark:text-[#F3B76B]" /><h2 className="font-display text-base font-semibold text-neutral-950 dark:text-white">Platform achievements</h2></div>{progression?.enabled && <span className="text-[11px] font-semibold text-neutral-500">{milestoneProgress.filter((item) => item.earned).length}/{milestoneProgress.length} unlocked</span>}</div>
            {progressionLoading ? <p className="mt-3 text-xs text-neutral-500">Loading achievements…</p> : progressionError ? <p role="alert" className="mt-3 text-xs text-red-600 dark:text-red-300">{progressionError}</p> : progression?.enabled ? milestoneProgress.length ? <div className="mt-4 grid gap-3 sm:grid-cols-2">{milestoneProgress.map((item) => <div key={item.id} className={`rounded-xl border p-3 ${item.earned ? "border-[#D7B477] bg-[#F3B76B]/10 dark:border-[#8D6A39]" : "border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900/60"}`}><div className="flex items-start gap-2.5"><span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${item.earned ? "bg-[#F3B76B] text-[#172D29]" : "bg-neutral-200 text-neutral-500 dark:bg-neutral-800"}`}><Award className="h-4 w-4" /></span><div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-2"><p className="truncate text-xs font-bold text-neutral-900 dark:text-white">{item.title}</p><span className={`shrink-0 text-[11px] font-bold uppercase tracking-wide ${item.earned ? "text-emerald-700 dark:text-emerald-400" : "text-neutral-400"}`}>{item.earned ? "Unlocked" : "Locked"}</span></div><p className="mt-1 text-[11px] leading-4 text-neutral-500">{item.description}</p></div></div><div className="mt-3"><div className="mb-1 flex justify-between text-[11px] tabular-nums text-neutral-500"><span>{item.currentValue.toLocaleString()} / {item.threshold.toLocaleString()} {item.event === "QUIZZES_WON" ? "wins" : "completions"}</span><span>{item.progressPercent}%</span></div><div className="h-1.5 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800"><div className={`h-full rounded-full ${item.earned ? "bg-emerald-500" : "bg-[#F3B76B]"}`} style={{ width: `${item.progressPercent}%` }} /></div>{item.earned && item.earnedAtMs && <p className="mt-2 text-[11px] text-emerald-700 dark:text-emerald-400">Unlocked {new Date(item.earnedAtMs).toLocaleDateString()}</p>}</div></div>)}</div> : <p className="mt-3 text-xs text-neutral-500">No achievement milestones are configured in the active ruleset.</p> : <p className="mt-3 text-xs leading-5 text-neutral-500">Achievement awards are not active. Your verified QUIZARE results remain your participation record, not a professional qualification.</p>}
          </section>
          <section className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#111318]">
            <div className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-[#9A672B] dark:text-[#F3B76B]" /><h2 className="font-display text-base font-semibold text-neutral-950 dark:text-white">Participation progress</h2></div>
            {progressionLoading ? <p className="mt-3 text-xs text-neutral-500">Loading your progress…</p> : progressionError ? <p role="alert" className="mt-3 text-xs text-red-600 dark:text-red-300">{progressionError}</p> : progression?.enabled ? <div className="mt-4 space-y-4">
              <div className="flex items-end justify-between"><div><p className="text-[11px] uppercase tracking-wider text-neutral-500">Lifetime points</p><p className="mt-1 font-display text-3xl font-semibold tabular-nums text-neutral-950 dark:text-white">{progression.totalPoints.toLocaleString()}</p></div>{progression.level && <div className="text-right"><p className="text-[11px] uppercase tracking-wider text-neutral-500">Current level</p><p className="mt-1 text-sm font-semibold text-[#172D29] dark:text-[#F3B76B]">{progression.level.level} · {progression.level.title}</p></div>}</div>
              {progression.level && progression.level.nextLevel !== null && <div><div className="mb-1.5 flex justify-between text-[11px] text-neutral-500"><span>{progression.level.pointsIntoLevel.toLocaleString()} points into this level</span><span>{progression.level.pointsToNextLevel?.toLocaleString()} to next</span></div><div className="h-2 overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800"><div className="h-full rounded-full bg-[#F3B76B]" style={{ width: `${progression.level.progressPercent}%` }} /></div></div>}
              <div className="grid grid-cols-2 gap-3"><div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-900"><p className="text-[11px] text-neutral-500">Challenges completed</p><p className="mt-1 text-lg font-semibold tabular-nums text-neutral-900 dark:text-white">{progression.quizzesCompleted}</p></div><div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-900"><p className="text-[11px] text-neutral-500">Challenge wins</p><p className="mt-1 text-lg font-semibold tabular-nums text-neutral-900 dark:text-white">{progression.quizzesWon}</p></div></div>
              {progressionLedger.length > 0 && <div><p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">Recent points activity</p><div className="mt-2 space-y-2">{progressionLedger.slice(0,5).map((item) => <div key={item.id} className="flex justify-between gap-3 text-xs"><span className="text-neutral-600 dark:text-neutral-300">{String(item.event ?? "Points update").replaceAll("_"," ").toLowerCase()}</span><strong className={Number(item.pointsDelta) >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-red-600"}>{Number(item.pointsDelta) > 0 ? "+" : ""}{Number(item.pointsDelta).toLocaleString()}</strong></div>)}</div></div>}
            </div> : <div className="mt-3 space-y-1.5 text-xs leading-5 text-neutral-500"><p className="font-semibold text-neutral-700 dark:text-neutral-200">Points and levels are not enabled in this environment.</p><p>No progression awards are being issued here yet. Your verified challenge results remain available and are not affected by this setting. Assessment-period standings will only appear after their scoring policy is approved.</p></div>}
          </section>
        </div>
      </section>
    </main>
  );
};
