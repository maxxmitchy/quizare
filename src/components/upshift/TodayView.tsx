import React, { useCallback, useEffect, useState } from "react";
import { ArrowRight, BookOpen, CheckCircle2, Circle, Compass, LoaderCircle, Trophy } from "lucide-react";
import { useQuizare } from "../../services/QuizareContext";
import {
  fetchAdvancementMilestones,
  fetchAdvancementToday,
  fetchLearningPath,
  linkCompletedLearningLesson,
  linkFinalizedCompetitionResult,
  fetchMyVerifiedCompetitionResults,
  transitionAdvancementAction,
  type AdvancementMilestone,
  type AdvancementToday,
  type LearningLesson,
  type VerifiedCompetitionResult,
} from "../../services/upshiftApi";

const statusLabel: Record<string, string> = {
  suggested: "Suggested",
  accepted: "Accepted",
  in_progress: "In progress",
  completed: "Completed",
  skipped: "Skipped",
  blocked: "Blocked",
};

export const TodayView: React.FC = () => {
  const { currentUser, navigate, setAuthModalOpen } = useQuizare();
  const [today, setToday] = useState<AdvancementToday | null>(null);
  const [milestones, setMilestones] = useState<AdvancementMilestone[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [evidenceLabel, setEvidenceLabel] = useState("");
  const [evidenceReference, setEvidenceReference] = useState("");
  const [completedLessons, setCompletedLessons] = useState<LearningLesson[]>([]);
  const [selectedLessonId, setSelectedLessonId] = useState("");
  const [verifiedResults, setVerifiedResults] = useState<VerifiedCompetitionResult[]>([]);
  const [selectedCompetitionId, setSelectedCompetitionId] = useState("");
  const firstName = currentUser?.displayName.trim().split(/\s+/)[0] || "there";

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError("");
    try {
      const result = await fetchAdvancementToday();
      setToday(result);
      if (result.nextAction?.actionType === "learn" && result.nextAction.status === "in_progress") {
        const path = await fetchLearningPath();
        const completed = path.lessons.filter((lesson) => lesson.progress === "completed");
        setCompletedLessons(completed);
        setSelectedLessonId((current) => completed.some((lesson) => lesson.id === current) ? current : completed[0]?.id ?? "");
      } else {
        setCompletedLessons([]);
        setSelectedLessonId("");
      }
      if (result.nextAction?.actionType === "challenge" && result.nextAction.status === "in_progress") {
        const verified = await fetchMyVerifiedCompetitionResults();
        setVerifiedResults(verified);
        setSelectedCompetitionId((current) => verified.some((item) => item.quizId === current) ? current : verified[0]?.quizId ?? "");
      } else {
        setVerifiedResults([]);
        setSelectedCompetitionId("");
      }
      if (result.primaryGoal && result.approvedPlan) {
        const rows = await fetchAdvancementMilestones(result.primaryGoal.id);
        setMilestones(rows.filter((item) => item.planId === result.approvedPlan?.id && item.status !== "superseded"));
      } else {
        setMilestones([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Your advancement workspace could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!currentUser) {
      setToday(null);
      setMilestones([]);
      setError("");
      setLoading(false);
      return;
    }
    void load();
  }, [currentUser, load]);

  const runAction = async (transition: "accept" | "start" | "complete") => {
    const action = today?.nextAction;
    if (!action) return;
    if (transition === "complete" && (!evidenceLabel.trim() || !evidenceReference.trim())) {
      setError("Add a short description and reference for the work you completed before recording it.");
      return;
    }
    setActionBusy(true);
    setError("");
    try {
      await transitionAdvancementAction(action.id, transition, transition === "complete" ? [{
        sourceSystem: "user_reported",
        resourceType: "evidence_reference",
        resourceId: evidenceReference.trim(),
        label: evidenceLabel.trim(),
      }] : undefined);
      setEvidenceLabel("");
      setEvidenceReference("");
      await load(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That action could not be updated.");
    } finally {
      setActionBusy(false);
    }
  };

  const linkLessonEvidence = async () => {
    const action = today?.nextAction;
    if (!action || action.actionType !== "learn" || !selectedLessonId) return;
    setActionBusy(true);
    setError("");
    try {
      await linkCompletedLearningLesson(action.id, selectedLessonId);
      await load(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The completed lesson could not be linked.");
    } finally {
      setActionBusy(false);
    }
  };

  const linkCompetitionEvidence = async () => {
    const action = today?.nextAction;
    if (!action || action.actionType !== "challenge" || !selectedCompetitionId) return;
    setActionBusy(true);
    setError("");
    try {
      await linkFinalizedCompetitionResult(action.id, selectedCompetitionId);
      await load(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The finalized competition result could not be linked.");
    } finally {
      setActionBusy(false);
    }
  };

  const goal = today?.primaryGoal;
  const action = today?.nextAction;
  const milestoneCount = milestones.length;
  const achievedCount = milestones.filter((item) => item.status === "achieved").length;

  return (
    <main className="mx-auto w-full max-w-[1180px] px-4 py-7 sm:px-6 sm:py-9">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-3xl">
          <p className="type-eyebrow text-[#9A672F] dark:text-[#F3B76B]">UPSHIFT · TODAY</p>
          <h1 className="mt-2 text-2xl font-semibold leading-tight tracking-tight text-[#172D29] dark:text-white sm:text-[28px]">
            Good to have you here, {firstName}.
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-600 dark:text-neutral-400">
            One useful next step, grounded in the goal and work you have actually recorded.
          </p>
        </div>
      </header>

      {error && (
        <div role="alert" className="mt-5 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
          <span>{error}</span>
          <button type="button" onClick={() => void load()} className="shrink-0 text-xs font-semibold underline">Try again</button>
        </div>
      )}

      {loading ? (
        <div role="status" className="mt-8 flex min-h-64 items-center justify-center gap-3 text-sm text-neutral-500">
          <LoaderCircle className="h-4 w-4 animate-spin" /> Loading your advancement record…
        </div>
      ) : !currentUser ? (
        <section className="mt-8 max-w-2xl rounded-2xl border border-neutral-200 bg-white p-6 dark:border-white/10 dark:bg-[#111713] sm:p-8">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8A592A] dark:text-[#F3B76B]">Your private workspace</p>
          <h2 className="mt-3 text-xl font-semibold text-[#172D29] dark:text-white">Sign in to see your Today.</h2>
          <p className="mt-2 text-sm leading-6 text-neutral-600 dark:text-neutral-400">Your goals, plans and progress are private. Sign in to continue where you left off.</p>
          <button type="button" onClick={() => setAuthModalOpen(true)} className="mt-5 min-h-11 rounded-lg bg-[#172D29] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#294A41] dark:bg-[#F3B76B] dark:text-[#172D29]">Sign in / Register</button>
        </section>
      ) : !today ? (
        <section className="mt-8 rounded-2xl border border-neutral-200 bg-white p-6 dark:border-white/10 dark:bg-[#111713]">
          <h2 className="text-base font-semibold text-[#172D29] dark:text-white">We could not load Today.</h2>
          <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Your saved work has not been changed. Try loading it again.</p>
          <button type="button" onClick={() => void load()} className="mt-4 rounded-lg bg-[#172D29] px-4 py-2.5 text-sm font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Retry</button>
        </section>
      ) : !goal ? (
        <section className="mt-7 rounded-2xl border border-[#172D29]/10 bg-white p-4 dark:border-white/10 dark:bg-[#111713] sm:p-5" aria-labelledby="today-start-title">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8A592A] dark:text-[#F3B76B]"><Compass className="h-3.5 w-3.5" /> A useful place to begin</p>
              <h2 id="today-start-title" className="mt-2 text-lg font-semibold leading-snug text-[#172D29] dark:text-white">You don't need a complete plan to make a start.</h2>
              <p className="mt-1.5 max-w-2xl text-xs leading-5 text-neutral-600 dark:text-neutral-400">Choose one small step. Your progress will become more personal as you tell UPSHIFT what you're working towards.</p>
            </div>
            {today.profile && <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-[10px] font-medium text-neutral-500 dark:bg-white/5 dark:text-neutral-400">Context {today.profile.profileCompleteness}% complete</span>}
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            <button type="button" onClick={() => navigate("build")} className="group flex min-h-[72px] items-center gap-3 rounded-xl bg-[#F3B76B] px-3.5 py-2.5 text-left text-[#172D29] transition hover:bg-[#F8C987]">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#172D29]/[0.08]"><Compass className="h-4 w-4" /></span>
              <span className="min-w-0 flex-1"><span className="block text-xs font-bold">Set a direction</span><span className="mt-0.5 block text-[11px] leading-4 text-[#172D29]/75">Choose a goal worth working on</span></span>
              <ArrowRight className="h-4 w-4 shrink-0 transition group-hover:translate-x-0.5" />
            </button>
            <button type="button" onClick={() => navigate("learn")} className="group flex min-h-[72px] items-center gap-3 rounded-xl border border-neutral-200 px-3.5 py-2.5 text-left transition hover:border-[#B7834B]/50 hover:bg-[#FAF8F4] dark:border-white/10 dark:hover:bg-white/[0.04]">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#9A672F]/10 text-[#9A672F] dark:text-[#F3B76B]"><BookOpen className="h-4 w-4" /></span>
              <span className="min-w-0 flex-1"><span className="block text-xs font-bold text-[#172D29] dark:text-white">Learn something useful</span><span className="mt-0.5 block text-[11px] leading-4 text-neutral-500 dark:text-neutral-400">Build knowledge at your own pace</span></span>
              <ArrowRight className="h-4 w-4 shrink-0 text-neutral-400 transition group-hover:translate-x-0.5" />
            </button>
            <button type="button" onClick={() => navigate("discover")} className="group flex min-h-[72px] items-center gap-3 rounded-xl border border-neutral-200 px-3.5 py-2.5 text-left transition hover:border-[#B7834B]/50 hover:bg-[#FAF8F4] dark:border-white/10 dark:hover:bg-white/[0.04]">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#9A672F]/10 text-[#9A672F] dark:text-[#F3B76B]"><Trophy className="h-4 w-4" /></span>
              <span className="min-w-0 flex-1"><span className="block text-xs font-bold text-[#172D29] dark:text-white">Test your knowledge</span><span className="mt-0.5 block text-[11px] leading-4 text-neutral-500 dark:text-neutral-400">Explore an available challenge</span></span>
              <ArrowRight className="h-4 w-4 shrink-0 text-neutral-400 transition group-hover:translate-x-0.5" />
            </button>
          </div>
          <p className="mt-3 text-[10px] leading-4 text-neutral-500 dark:text-neutral-400">Your work stays yours. Nothing is saved or activated until you choose to provide or approve it.</p>
        </section>
      ) : (
        <>
          <section className="mt-7 rounded-2xl border border-[#172D29]/10 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#111713] sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8A592A] dark:text-[#F3B76B]">Your primary goal</p>
                <h2 className="mt-2 text-xl font-semibold text-[#172D29] dark:text-white">{goal.title}</h2>
              </div>
              <span className="rounded-full bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold capitalize text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">{goal.status}</span>
            </div>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-neutral-600 dark:text-neutral-400">{goal.desiredOutcome}</p>
            {goal.targetDate && <p className="mt-3 text-xs text-neutral-500">Target date · {new Date(`${goal.targetDate}T00:00:00`).toLocaleDateString()}</p>}
          </section>

          <section className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(260px,0.75fr)]">
            <div className="rounded-2xl border border-[#172D29]/10 bg-white p-5 dark:border-white/10 dark:bg-[#111713] sm:p-7">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#8A592A] dark:text-[#F3B76B]">The next useful action</p>
                {action && <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-[10px] font-semibold text-neutral-600 dark:bg-white/10 dark:text-neutral-300">{statusLabel[action.status]}</span>}
              </div>
              {action ? (
                <>
                  <h2 className="mt-3 text-lg font-semibold text-[#172D29] dark:text-white">{action.title}</h2>
                  <p className="mt-2 text-sm leading-6 text-neutral-600 dark:text-neutral-400">{action.description}</p>
                  <p className="mt-3 text-xs leading-5 text-neutral-500 dark:text-neutral-400">{action.reason}</p>
                  {action.status === "suggested" && <button type="button" disabled={actionBusy} onClick={() => void runAction("accept")} className="mt-5 min-h-10 rounded-lg bg-[#172D29] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[#F3B76B] dark:text-[#172D29]">{actionBusy ? "Saving…" : "Accept this action"}</button>}
                  {action.status === "accepted" && <button type="button" disabled={actionBusy} onClick={() => void runAction("start")} className="mt-5 min-h-10 rounded-lg bg-[#172D29] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[#F3B76B] dark:text-[#172D29]">{actionBusy ? "Saving…" : "Start working"}</button>}
                  {action.status === "in_progress" && action.actionType === "challenge" ? (
                    <div className="mt-5 space-y-3">
                      <div>
                        <label htmlFor="verified-competition-result" className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">Your finalized competition result</label>
                        <select id="verified-competition-result" value={selectedCompetitionId} onChange={(event) => setSelectedCompetitionId(event.target.value)} className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm text-neutral-900 outline-none focus:border-[#9A672F] dark:border-white/15 dark:bg-[#0B100D] dark:text-white">
                          <option value="">Choose a verified result</option>
                          {verifiedResults.map((result) => <option key={result.quizId} value={result.quizId}>{result.quizTitle || result.quizId} · Score {result.score}</option>)}
                        </select>
                      </div>
                      <p className="text-[11px] leading-5 text-neutral-500">Only your own moderator-finalized results appear here. Reward Challenges use a separate verification process and are not linked through this flow.</p>
                      <button type="button" disabled={actionBusy || !selectedCompetitionId} onClick={() => void linkCompetitionEvidence()} className="min-h-10 rounded-lg bg-[#172D29] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[#F3B76B] dark:text-[#172D29]">{actionBusy ? "Linking…" : "Link finalized result"}</button>
                      {verifiedResults.length === 0 && <p className="text-xs text-neutral-500">A finalized verified result will appear here after moderator review and publication.</p>}
                    </div>
                  ) : action.status === "in_progress" && action.actionType === "learn" ? (
                    <div className="mt-5 space-y-3">
                      <div>
                        <label htmlFor="completed-learning-lesson" className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">Completed UPSHIFT lesson</label>
                        <select id="completed-learning-lesson" value={selectedLessonId} onChange={(event) => setSelectedLessonId(event.target.value)} className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm text-neutral-900 outline-none focus:border-[#9A672F] dark:border-white/15 dark:bg-[#0B100D] dark:text-white">
                          <option value="">Choose a completed lesson</option>
                          {completedLessons.map((lesson) => <option key={lesson.id} value={lesson.id}>{lesson.title}</option>)}
                        </select>
                      </div>
                      <p className="text-[11px] leading-5 text-neutral-500">Only lessons completed in your account appear here. UPSHIFT verifies the saved completion record before linking it as system-recorded evidence.</p>
                      <button type="button" disabled={actionBusy || !selectedLessonId} onClick={() => void linkLessonEvidence()} className="min-h-10 rounded-lg bg-[#172D29] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[#F3B76B] dark:text-[#172D29]">{actionBusy ? "Linking…" : "Link completed lesson"}</button>
                      {completedLessons.length === 0 && <p className="text-xs text-neutral-500">Complete a lesson in Learn first, then return here to link it.</p>}
                    </div>
                  ) : action.status === "in_progress" && (
                    <div className="mt-5 space-y-3">
                      <div><label htmlFor="evidence-label" className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">What did you complete?</label><input id="evidence-label" value={evidenceLabel} onChange={(event) => setEvidenceLabel(event.target.value)} maxLength={120} placeholder="e.g. Interview notes from two pharmacy owners" className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm text-neutral-900 outline-none focus:border-[#9A672F] dark:border-white/15 dark:bg-[#0B100D] dark:text-white" /></div>
                      <div><label htmlFor="evidence-reference" className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">Evidence reference</label><input id="evidence-reference" value={evidenceReference} onChange={(event) => setEvidenceReference(event.target.value)} maxLength={160} placeholder="A document ID, URL or your own reference" className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm text-neutral-900 outline-none focus:border-[#9A672F] dark:border-white/15 dark:bg-[#0B100D] dark:text-white" /></div>
                      <p className="text-[11px] leading-5 text-neutral-500">This will be recorded as user-reported evidence, not independently verified.</p>
                      <button type="button" disabled={actionBusy || !evidenceLabel.trim() || !evidenceReference.trim()} onClick={() => void runAction("complete")} className="min-h-10 rounded-lg bg-[#172D29] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[#F3B76B] dark:text-[#172D29]">{actionBusy ? "Saving…" : "Record completion"}</button>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <h2 className="mt-3 text-lg font-semibold text-[#172D29] dark:text-white">{today.recommendation?.title || "Your plan is ready for its next step."}</h2>
                  <p className="mt-2 text-sm leading-6 text-neutral-600 dark:text-neutral-400">{today.recommendation?.reason || "Add one concrete action to your approved plan."}</p>
                  <button type="button" onClick={() => navigate("build")} className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-white/15 dark:text-neutral-200 dark:hover:bg-white/5">Open Build <ArrowRight className="h-3.5 w-3.5" /></button>
                </>
              )}
            </div>

            <aside className="rounded-2xl border border-neutral-200 bg-[#F7F8F6] p-5 dark:border-white/10 dark:bg-[#101411] sm:p-6">
              <p className="text-xs font-semibold uppercase tracking-[0.1em] text-neutral-500 dark:text-neutral-400">Plan progress</p>
              {today.approvedPlan ? (
                <>
                  <h3 className="mt-2 text-sm font-semibold text-[#172D29] dark:text-white">Approved plan · v{today.approvedPlan.version}</h3>
                  <p className="mt-2 text-xs leading-5 text-neutral-600 dark:text-neutral-400">{today.approvedPlan.strategySummary}</p>
                  <div className="mt-5 flex items-center justify-between text-xs text-neutral-600 dark:text-neutral-300"><span>Milestones achieved</span><strong>{achievedCount} of {milestoneCount}</strong></div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-neutral-200 dark:bg-white/10"><div className="h-full rounded-full bg-[#9A672F] dark:bg-[#F3B76B]" style={{ width: milestoneCount ? `${(achievedCount / milestoneCount) * 100}%` : "0%" }} /></div>
                  <ul className="mt-4 space-y-3">
                    {milestones.map((milestone) => <li key={milestone.id} className="flex items-start gap-2 text-xs leading-5 text-neutral-700 dark:text-neutral-300">{milestone.status === "achieved" ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" />}<span>{milestone.title}<span className="ml-2 text-[10px] capitalize text-neutral-500">{milestone.status.replace("_", " ")}</span></span></li>)}
                  </ul>
                  {milestoneCount === 0 && <p className="mt-3 text-xs text-neutral-500">No milestones were defined in this plan.</p>}
                </>
              ) : (
                <><h3 className="mt-2 text-sm font-semibold text-[#172D29] dark:text-white">A plan has not been approved yet.</h3><p className="mt-2 text-xs leading-5 text-neutral-600 dark:text-neutral-400">Your goal is saved. Review and approve a plan in Build before starting its actions.</p><button type="button" onClick={() => navigate("build")} className="mt-4 text-xs font-semibold text-[#8A592A] underline dark:text-[#F3B76B]">Continue in Build</button></>
              )}
            </aside>
          </section>
        </>
      )}
    </main>
  );
};
