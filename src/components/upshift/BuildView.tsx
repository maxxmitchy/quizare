import React, { useCallback, useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, ClipboardList, LoaderCircle, LockKeyhole, ShieldCheck } from "lucide-react";
import { useQuizare } from "../../services/QuizareContext";
import { OpportunityWorkspace } from "./OpportunityWorkspace";
import { ProfessionalProfileSharingPanel } from "./ProfessionalProfileSharing";
import {
  activateAdvancementGoal,
  approveAdvancementPlan,
  createAdvancementAction,
  createAdvancementGoal,
  createAdvancementPlan,
  fetchAdvancementPlans,
  fetchProfessionalPortfolio,
  fetchAdvancementToday,
  patchAdvancementGoal,
  saveAdvancementProfile,
  type AdvancementPlan,
  type AdvancementToday,
  type ProfessionalPortfolio,
} from "../../services/upshiftApi";

const splitList = (value: string) => value.split(",").map((item) => item.trim()).filter(Boolean);
const fieldClass = "mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm text-neutral-900 outline-none transition focus:border-[#9A672F] focus:ring-2 focus:ring-[#9A672F]/15 dark:border-white/15 dark:bg-[#0B100D] dark:text-white";
const labelClass = "block text-xs font-medium text-neutral-700 dark:text-neutral-300";

export const BuildView: React.FC = () => {
  const { currentUser, setAuthModalOpen, navigate } = useQuizare();
  const [today, setToday] = useState<AdvancementToday | null>(null);
  const [plans, setPlans] = useState<AdvancementPlan[]>([]);
  const [portfolio, setPortfolio] = useState<ProfessionalPortfolio | null>(null);
  const [portfolioLoading, setPortfolioLoading] = useState(false);
  const [portfolioError, setPortfolioError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [draftPlan, setDraftPlan] = useState<AdvancementPlan | null>(null);
  const [profileEditing, setProfileEditing] = useState(false);
  const [goalEditing, setGoalEditing] = useState(false);
  const [setupStep, setSetupStep] = useState<1 | 2>(1);
  const [activePanel, setActivePanel] = useState<"work" | "portfolio" | "sharing" | "opportunities">("work");

  const [profession, setProfession] = useState("");
  const [role, setRole] = useState("");
  const [industry, setIndustry] = useState("");
  const [experienceLevel, setExperienceLevel] = useState("");
  const [skills, setSkills] = useState("");
  const [interests, setInterests] = useState("");
  const [ambitions, setAmbitions] = useState("");
  const [availableTime, setAvailableTime] = useState("");
  const [constraints, setConstraints] = useState("");
  const [workingStyle, setWorkingStyle] = useState("Independent work with periodic check-ins");

  const [goalTitle, setGoalTitle] = useState("");
  const [goalDescription, setGoalDescription] = useState("");
  const [goalCategory, setGoalCategory] = useState("Professional opportunity");
  const [desiredOutcome, setDesiredOutcome] = useState("");
  const [baseline, setBaseline] = useState("");
  const [target, setTarget] = useState("");
  const [measurementMethod, setMeasurementMethod] = useState("");
  const [targetDate, setTargetDate] = useState("");

  const [strategy, setStrategy] = useState("");
  const [assumptions, setAssumptions] = useState("");
  const [milestoneTitle, setMilestoneTitle] = useState("");
  const [milestoneCriteria, setMilestoneCriteria] = useState("");
  const [weeklyFocus, setWeeklyFocus] = useState("");

  const [actionTitle, setActionTitle] = useState("");
  const [actionDescription, setActionDescription] = useState("");
  const [actionType, setActionType] = useState<"learn" | "practise" | "build" | "challenge" | "publish" | "research" | "outreach" | "review">("research");

  const loadPortfolio = useCallback(async () => {
    if (!currentUser) { setPortfolio(null); return; }
    setPortfolioLoading(true);
    setPortfolioError("");
    try { setPortfolio(await fetchProfessionalPortfolio()); }
    catch (err) { setPortfolioError(err instanceof Error ? err.message : "Your private portfolio could not be loaded."); }
    finally { setPortfolioLoading(false); }
  }, [currentUser]);

  useEffect(() => { void loadPortfolio(); }, [loadPortfolio]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await fetchAdvancementToday();
      setToday(result);
      if (result.profile) {
        setProfession(result.profile.professionalIdentity.profession || "");
        setRole(result.profile.professionalIdentity.role || "");
        setIndustry(result.profile.professionalIdentity.industry || "");
        setExperienceLevel(result.profile.professionalIdentity.experienceLevel || "");
        setSkills(result.profile.selfReportedSkills.join(", "));
        setInterests(result.profile.interests.join(", "));
        setAmbitions(result.profile.ambitions.join(", "));
        setAvailableTime(result.profile.availableTime || "");
        setConstraints(result.profile.resourceConstraints.join(", "));
        setWorkingStyle(result.profile.preferredWorkingStyle || "");
      }
      if (result.primaryGoal) {
        setGoalTitle(result.primaryGoal.title);
        setGoalDescription(result.primaryGoal.description);
        setGoalCategory(result.primaryGoal.category);
        setDesiredOutcome(result.primaryGoal.desiredOutcome);
        setBaseline(result.primaryGoal.baseline || "");
        setTarget(result.primaryGoal.target || "");
        setMeasurementMethod(result.primaryGoal.measurementMethod || "");
        setTargetDate(result.primaryGoal.targetDate || "");
        const goalPlans = await fetchAdvancementPlans(result.primaryGoal.id);
        setPlans(goalPlans);
        const savedDraft = goalPlans.find((plan) => plan.approvalStatus === "draft");
        setDraftPlan(savedDraft || null);
        if (result.approvedPlan) {
          setStrategy(result.approvedPlan.strategySummary);
          setAssumptions(result.approvedPlan.assumptions.join(", "));
          setWeeklyFocus(result.approvedPlan.weeklyFocus.join(", "));
        } else if (savedDraft) {
          setStrategy(savedDraft.strategySummary);
          setAssumptions(savedDraft.assumptions.join(", "));
          setWeeklyFocus(savedDraft.weeklyFocus.join(", "));
          setMilestoneTitle(savedDraft.milestones[0]?.title || "");
          setMilestoneCriteria(savedDraft.milestones[0]?.successCriteria || "");
        }
      } else {
        setPlans([]);
        setDraftPlan(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Your Build workspace could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (currentUser) void load(); else setLoading(false); }, [currentUser, load]);

  const saveProfileAndGoal = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await saveAdvancementProfile({
        professionalIdentity: {
          ...(profession.trim() ? { profession: profession.trim() } : {}),
          ...(role.trim() ? { role: role.trim() } : {}),
          ...(industry.trim() ? { industry: industry.trim() } : {}),
          ...(experienceLevel.trim() ? { experienceLevel: experienceLevel.trim() } : {}),
        },
        selfReportedSkills: splitList(skills),
        interests: splitList(interests),
        ambitions: splitList(ambitions),
        ...(availableTime.trim() ? { availableTime: availableTime.trim() } : {}),
        resourceConstraints: splitList(constraints),
        ...(workingStyle.trim() ? { preferredWorkingStyle: workingStyle.trim() } : {}),
        communicationPreferences: [],
      });
      const goal = await createAdvancementGoal({
        title: goalTitle.trim(),
        description: goalDescription.trim(),
        category: goalCategory.trim(),
        desiredOutcome: desiredOutcome.trim(),
        ...(baseline.trim() ? { baseline: baseline.trim() } : {}),
        ...(target.trim() ? { target: target.trim() } : {}),
        ...(measurementMethod.trim() ? { measurementMethod: measurementMethod.trim() } : {}),
        ...(targetDate ? { targetDate } : {}),
        constraints: splitList(constraints),
        priority: "normal",
      });
      await activateAdvancementGoal(goal.id);
      setNotice("Your profile and primary goal have been saved. Next, create a plan you can review and approve.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "We could not save your profile and goal.");
      await load();
    } finally {
      setSaving(false);
    }
  };

  const saveProfileEdits = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setSaving(true); setError(""); setNotice("");
    try {
      await saveAdvancementProfile({
        professionalIdentity: {
          ...(profession.trim() ? { profession: profession.trim() } : {}),
          ...(role.trim() ? { role: role.trim() } : {}),
          ...(industry.trim() ? { industry: industry.trim() } : {}),
          ...(experienceLevel.trim() ? { experienceLevel: experienceLevel.trim() } : {}),
        },
        selfReportedSkills: splitList(skills), interests: splitList(interests), ambitions: splitList(ambitions),
        ...(availableTime.trim() ? { availableTime: availableTime.trim() } : {}),
        resourceConstraints: splitList(constraints),
        ...(workingStyle.trim() ? { preferredWorkingStyle: workingStyle.trim() } : {}),
        communicationPreferences: today?.profile?.communicationPreferences ?? [],
      });
      setProfileEditing(false); setNotice("Your professional context has been updated."); await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Your professional context could not be updated."); }
    finally { setSaving(false); }
  };

  const saveGoalEdits = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!today?.primaryGoal) return;
    setSaving(true); setError(""); setNotice("");
    try {
      await patchAdvancementGoal(today.primaryGoal.id, {
        title: goalTitle.trim(), description: goalDescription.trim(), category: goalCategory.trim(), desiredOutcome: desiredOutcome.trim(),
        ...(baseline.trim() ? { baseline: baseline.trim() } : {}),
        ...(target.trim() ? { target: target.trim() } : {}),
        ...(measurementMethod.trim() ? { measurementMethod: measurementMethod.trim() } : {}),
        targetDate: targetDate || null, constraints: splitList(constraints),
      });
      setGoalEditing(false); setNotice("Your primary goal has been updated."); await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Your primary goal could not be updated."); }
    finally { setSaving(false); }
  };
  const savePlanDraft = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!today?.primaryGoal) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const plan = await createAdvancementPlan(today.primaryGoal.id, {
        strategySummary: strategy.trim(),
        assumptions: splitList(assumptions),
        milestones: [{ title: milestoneTitle.trim(), successCriteria: milestoneCriteria.trim() }],
        weeklyFocus: splitList(weeklyFocus),
        recommendedLearningRefs: [],
        recommendedProjectRefs: [],
        recommendedChallengeRefs: [],
      });
      setDraftPlan(plan);
      setPlans((previous) => [plan, ...previous.filter((item) => item.id !== plan.id)]);
      setNotice("Plan draft saved. Review the strategy and milestone below before approving it.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The plan draft could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const approvePlan = async () => {
    if (!draftPlan) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await approveAdvancementPlan(draftPlan.id);
      setDraftPlan(null);
      setNotice("Your plan is approved. Add the first concrete action to make it available on Today.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The plan could not be approved.");
    } finally {
      setSaving(false);
    }
  };

  const saveFirstAction = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!today?.primaryGoal || !today.approvedPlan) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await createAdvancementAction({
        goalId: today.primaryGoal.id,
        planId: today.approvedPlan.id,
        title: actionTitle.trim(),
        description: actionDescription.trim(),
        actionType,
      });
      setActionTitle("");
      setActionDescription("");
      setNotice("Your first action has been added. Open Today to review and accept it.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The action could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  if (!currentUser) {
    return (
      <main className="mx-auto w-full max-w-[920px] px-4 py-10 sm:px-6">
        <section className="rounded-2xl border border-neutral-200 bg-white p-6 dark:border-white/10 dark:bg-[#111713]">
          <LockKeyhole className="h-5 w-5 text-[#9A672F] dark:text-[#F3B76B]" />
          <h1 className="mt-3 text-lg font-semibold text-[#172D29] dark:text-white">Sign in to create your workspace</h1>
          <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Your professional context, goals and plans are private to your account.</p>
          <button type="button" onClick={() => setAuthModalOpen(true)} className="mt-5 min-h-10 rounded-lg bg-[#172D29] px-4 py-2.5 text-sm font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Sign in</button>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-[1040px] px-4 py-7 sm:px-6 sm:py-9">
      <header className="mb-5">
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8A592A] dark:text-[#F3B76B]">UPSHIFT · BUILD</p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-[#172D29] dark:text-white">Your professional workspace</h1>
        <p className="mt-1 text-xs leading-5 text-neutral-500 dark:text-neutral-400">Choose what you want to work on. Your evidence and projects stay connected.</p>
      </header>
      <nav aria-label="Build workspace sections" className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {([
          ["work", "My work"],
          ["portfolio", "Portfolio"],
          ["sharing", "Profile sharing"],
          ["opportunities", "Opportunities"],
        ] as const).map(([panel, label]) => (
          <button key={panel} type="button" onClick={() => setActivePanel(panel)} aria-pressed={activePanel === panel}
            className={"min-h-10 rounded-xl border px-3 py-2 text-xs font-semibold transition " + (activePanel === panel
              ? "border-[#172D29] bg-[#172D29] text-white dark:border-[#F3B76B] dark:bg-[#F3B76B] dark:text-[#172D29]"
              : "border-neutral-200 bg-white text-neutral-600 hover:border-[#B7834B]/50 dark:border-white/10 dark:bg-[#111713] dark:text-neutral-300")}>
            {label}
          </button>
        ))}
      </nav>
      {activePanel === "portfolio" && (
      <section className="mb-7 rounded-2xl border border-[#172D29]/10 bg-white p-5 dark:border-white/10 dark:bg-[#111713] sm:p-6" aria-labelledby="private-portfolio-title">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8A592A] dark:text-[#F3B76B]">Your work, brought together</p><h2 id="private-portfolio-title" className="mt-1.5 text-lg font-semibold text-[#172D29] dark:text-white">Professional portfolio</h2><p className="mt-1 max-w-2xl text-xs leading-5 text-neutral-600 dark:text-neutral-400">A private record of completed learning, governed challenge results and work created in Build. Evidence keeps its original verification status.</p></div>
          <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-[10px] font-medium text-neutral-600 dark:bg-white/10 dark:text-neutral-300">{portfolio?.sharing.enabled ? "Selected sections public" : "Private to you"}</span>
        </div>
        {portfolioError && <p role="alert" className="mt-3 text-xs text-red-700 dark:text-red-300">{portfolioError} <button type="button" onClick={() => void loadPortfolio()} className="font-semibold underline">Retry</button></p>}
        {portfolioLoading && <p role="status" className="mt-4 text-xs text-neutral-500">Assembling your saved work…</p>}
        {portfolio && <>
          <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {[
              ["Completed actions", portfolio.summary.completedActions], ["Lessons", portfolio.summary.completedLessons],
              ["Verified results", portfolio.summary.verifiedCompetitionResults], ["Independent reviews", portfolio.summary.independentReviews],
              ["Opportunities", portfolio.summary.opportunities], ["Evidence items", portfolio.summary.totalEvidence],
            ].map(([label, value]) => <div key={label} className="rounded-xl bg-[#F7F8F6] p-3 dark:bg-white/[0.04]"><strong className="block text-xl font-semibold tabular-nums text-[#172D29] dark:text-white">{value}</strong><span className="mt-1 block text-[10px] text-neutral-500 dark:text-neutral-400">{label}</span></div>)}
          </div>
          <div className="mt-5"><h3 className="text-xs font-semibold text-[#172D29] dark:text-white">Recent evidence</h3>
            {portfolio.evidence.length ? <ul className="mt-2 divide-y divide-neutral-100 dark:divide-white/10">
              {portfolio.evidence.slice(0, 8).map((item) => <li key={item.sourceSystem + item.resourceType + item.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5"><div className="min-w-0"><p className="truncate text-xs font-medium text-neutral-800 dark:text-neutral-200">{item.label}</p><p className="mt-0.5 text-[10px] text-neutral-500">{item.sourceSystem} · {item.resourceType.replaceAll("_", " ")}</p></div><span className="shrink-0 rounded-full bg-neutral-100 px-2 py-1 text-[9px] text-neutral-600 dark:bg-white/10 dark:text-neutral-300">{item.provenance.replaceAll("_", " ")}</span></li>)}
            </ul> : <p className="mt-2 text-xs text-neutral-500">Complete lessons, challenges and project work to build your evidence record.</p>}
          </div>
          {portfolio.peerReviews.length > 0 && <div className="mt-5 border-t border-neutral-100 pt-4 dark:border-white/10">
            <h3 className="text-xs font-semibold text-[#172D29] dark:text-white">Independent artifact reviews</h3>
            <div className="mt-2 space-y-2">
              {portfolio.peerReviews.slice(0, 5).map((item) => <article key={item.id} className="rounded-lg border border-[#D9C5A8] p-3 dark:border-[#7A5B37]/50">
                <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold capitalize text-neutral-800 dark:text-neutral-100">{item.decision.replaceAll("_", " ")}</p><span className="text-[10px] font-medium text-[#8A592A] dark:text-[#F3B76B]">Independent reviewer</span></div>
                <p className="mt-1 text-xs leading-5 text-neutral-600 dark:text-neutral-400">{item.summary}</p>
                <p className="mt-1 text-[10px] text-neutral-500">{new Date(item.submittedAtMs).toLocaleDateString()} · Assessment evidence, not a professional qualification</p>
                {item.unsupportedClaims.length > 0 && <p className="mt-2 text-[10px] text-neutral-500">Claims flagged: {item.unsupportedClaims.join(" · ")}</p>}
              </article>)}
            </div>
          </div>}
          <p className="mt-3 text-[10px] leading-4 text-neutral-500">{portfolio.sharing.reason}</p>
        </>}
      </section>
      )}

      {activePanel === "sharing" && <ProfessionalProfileSharingPanel />}
      {activePanel === "opportunities" && <OpportunityWorkspace />}

      {activePanel === "work" && (
      <>
      {error && <div role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">{error}</div>}
      {notice && <div role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">{notice}</div>}

      {loading ? (
        <div role="status" className="mt-10 flex min-h-48 items-center justify-center gap-3 text-sm text-neutral-500"><LoaderCircle className="h-4 w-4 animate-spin" /> Loading your saved work…</div>
      ) : !today?.primaryGoal ? (
        <div className="mt-8 space-y-5">
          <section className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713] sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <div><p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8A592A] dark:text-[#F3B76B]">Your starting point</p><p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">Two short steps. You can come back and edit these details later.</p></div>
              <span className="shrink-0 text-xs font-semibold tabular-nums text-neutral-500">0{setupStep} / 02</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2" aria-label="Setup progress">
              <div className={"h-1.5 rounded-full " + (setupStep >= 1 ? "bg-[#D69B52]" : "bg-neutral-200 dark:bg-white/10")} />
              <div className={"h-1.5 rounded-full " + (setupStep >= 2 ? "bg-[#D69B52]" : "bg-neutral-200 dark:bg-white/10")} />
            </div>
            <div className="mt-3 flex items-center gap-2 text-xs font-medium text-neutral-600 dark:text-neutral-300"><span className={"flex h-6 w-6 items-center justify-center rounded-full text-[11px] " + (setupStep === 1 ? "bg-[#172D29] text-white dark:bg-[#F3B76B] dark:text-[#172D29]" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200")}>{setupStep === 1 ? "1" : "✓"}</span><span className={setupStep === 1 ? "text-[#172D29] dark:text-white" : ""}>Your experience</span><span className="mx-1 text-neutral-300">›</span><span className={"flex h-6 w-6 items-center justify-center rounded-full text-[11px] " + (setupStep === 2 ? "bg-[#172D29] text-white dark:bg-[#F3B76B] dark:text-[#172D29]" : "bg-neutral-100 text-neutral-500 dark:bg-white/10")}>2</span><span className={setupStep === 2 ? "text-[#172D29] dark:text-white" : ""}>Your goal</span></div>
          </section>
          {setupStep === 1 && <form onSubmit={(event) => { event.preventDefault(); setSetupStep(2); }} className="space-y-5">
          <section className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-[#111713] sm:p-7">
            <div className="flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F3B76B]/20 text-xs font-bold text-[#8A592A]">1</span><h2 className="text-base font-semibold text-[#172D29] dark:text-white">A little about your experience</h2></div>
            <p className="mt-2 text-xs leading-5 text-neutral-500 dark:text-neutral-400">Only share what you want UPSHIFT to use. Skills and experience are self-reported; they are not independently verified.</p>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className={labelClass}>Profession<input required value={profession} onChange={(e) => setProfession(e.target.value)} maxLength={100} placeholder="e.g. Pharmacist" className={fieldClass} /></label>
              <label className={labelClass}>Current role (optional)<input value={role} onChange={(e) => setRole(e.target.value)} maxLength={100} placeholder="e.g. Community pharmacist" className={fieldClass} /></label>
              <label className={labelClass}>Industry<input required value={industry} onChange={(e) => setIndustry(e.target.value)} maxLength={100} placeholder="e.g. Healthcare" className={fieldClass} /></label>
              <label className={labelClass}>Experience level (optional)<input value={experienceLevel} onChange={(e) => setExperienceLevel(e.target.value)} maxLength={100} placeholder="e.g. Experienced professional" className={fieldClass} /></label>
              <label className={`${labelClass} sm:col-span-2`}>Skills you choose to identify<input required value={skills} onChange={(e) => setSkills(e.target.value)} placeholder="Separate with commas: stock management, analysis, training" className={fieldClass} /></label>
              <label className={`${labelClass} sm:col-span-2`}>Interests<input required value={interests} onChange={(e) => setInterests(e.target.value)} placeholder="Separate with commas" className={fieldClass} /></label>
              <label className={`${labelClass} sm:col-span-2`}>What would you like to achieve?<textarea required rows={2} value={ambitions} onChange={(e) => setAmbitions(e.target.value)} placeholder="Separate ambitions with commas" className={fieldClass} /></label>
              <label className={labelClass}>Time available<input value={availableTime} onChange={(e) => setAvailableTime(e.target.value)} placeholder="e.g. 5 hours per week" className={fieldClass} /></label>
              <label className={labelClass}>Working style<input value={workingStyle} onChange={(e) => setWorkingStyle(e.target.value)} className={fieldClass} /></label>
              <label className={`${labelClass} sm:col-span-2`}>Constraints or limited resources (optional)<input value={constraints} onChange={(e) => setConstraints(e.target.value)} placeholder="Separate with commas" className={fieldClass} /></label>
            </div>
          </section>
          <div className="flex justify-end"><button type="submit" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#172D29] px-5 py-3 text-sm font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Continue to your goal <ArrowRight className="h-4 w-4" /></button></div>
          </form>}

          {setupStep === 2 && <form onSubmit={(event) => void saveProfileAndGoal(event)} className="space-y-5">
          <section className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-[#111713] sm:p-7">
            <div className="flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F3B76B]/20 text-xs font-bold text-[#8A592A]">2</span><h2 className="text-base font-semibold text-[#172D29] dark:text-white">Choose one meaningful goal</h2></div>
            <p className="mt-2 text-xs leading-5 text-neutral-500 dark:text-neutral-400">Be specific about the outcome. You can refine these details later; no market demand or income is assumed.</p>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className={`${labelClass} sm:col-span-2`}>Goal title<input required minLength={3} maxLength={120} value={goalTitle} onChange={(e) => setGoalTitle(e.target.value)} placeholder="e.g. Develop and test a productised professional service" className={fieldClass} /></label>
              <label className={`${labelClass} sm:col-span-2`}>What is this goal about?<textarea required rows={3} maxLength={2000} value={goalDescription} onChange={(e) => setGoalDescription(e.target.value)} placeholder="Describe the problem or opportunity you want to work on." className={fieldClass} /></label>
              <label className={labelClass}>Category<input required value={goalCategory} onChange={(e) => setGoalCategory(e.target.value)} maxLength={60} className={fieldClass} /></label>
              <label className={labelClass}>Target date (optional)<input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} className={fieldClass} /></label>
              <label className={`${labelClass} sm:col-span-2`}>Desired outcome<textarea required rows={2} maxLength={1000} value={desiredOutcome} onChange={(e) => setDesiredOutcome(e.target.value)} placeholder="What will be observably different when you achieve this?" className={fieldClass} /></label>
              <label className={labelClass}>Current baseline (optional)<input value={baseline} onChange={(e) => setBaseline(e.target.value)} maxLength={500} placeholder="What is true today?" className={fieldClass} /></label>
              <label className={labelClass}>Target (optional)<input value={target} onChange={(e) => setTarget(e.target.value)} maxLength={500} placeholder="What are you aiming to reach?" className={fieldClass} /></label>
              <label className={`${labelClass} sm:col-span-2`}>How will you measure it? (optional)<input value={measurementMethod} onChange={(e) => setMeasurementMethod(e.target.value)} maxLength={500} placeholder="What evidence would demonstrate progress?" className={fieldClass} /></label>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button type="button" onClick={() => setSetupStep(1)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-neutral-300 px-4 py-3 text-sm font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-white/15 dark:text-neutral-200 dark:hover:bg-white/5"><ArrowRight className="h-4 w-4 rotate-180" /> Back</button>
            <div className="flex flex-col items-end gap-2"><p className="flex items-center gap-2 text-[11px] text-neutral-500"><ShieldCheck className="h-3.5 w-3.5" /> Private to your account</p><button type="submit" disabled={saving} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#172D29] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50 dark:bg-[#F3B76B] dark:text-[#172D29]">{saving ? "Saving…" : "Save and activate goal"} <ArrowRight className="h-4 w-4" /></button></div>
          </div>
        </form>}
        </div>
      ) : (
        <div className="mt-7 space-y-5">
          <section className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-[#111713] sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8A592A] dark:text-[#F3B76B]">Active primary goal</p>
                <h2 className="mt-2 text-lg font-semibold text-[#172D29] dark:text-white">{today.primaryGoal.title}</h2>
                <p className="mt-2 text-sm leading-6 text-neutral-600 dark:text-neutral-400">{today.primaryGoal.desiredOutcome}</p></div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => { setProfileEditing((value) => !value); setGoalEditing(false); }} className="min-h-9 rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-white/15 dark:text-neutral-200 dark:hover:bg-white/5">{profileEditing ? "Close profile editor" : "Edit professional context"}</button>
                <button type="button" onClick={() => { setGoalEditing((value) => !value); setProfileEditing(false); }} className="min-h-9 rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-white/15 dark:text-neutral-200 dark:hover:bg-white/5">{goalEditing ? "Close goal editor" : "Edit goal details"}</button>
              </div>
            </div>
          </section>

          {profileEditing && (
            <form onSubmit={(event) => void saveProfileEdits(event)} className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-[#111713] sm:p-6">
              <h2 className="text-base font-semibold text-[#172D29] dark:text-white">Professional context</h2>
              <p className="mt-1 text-xs leading-5 text-neutral-500 dark:text-neutral-400">These details are self-reported and can be changed whenever your experience or priorities change.</p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <label className={labelClass}>Profession<input value={profession} onChange={(e) => setProfession(e.target.value)} maxLength={100} className={fieldClass} /></label>
                <label className={labelClass}>Current role<input value={role} onChange={(e) => setRole(e.target.value)} maxLength={100} className={fieldClass} /></label>
                <label className={labelClass}>Industry<input value={industry} onChange={(e) => setIndustry(e.target.value)} maxLength={100} className={fieldClass} /></label>
                <label className={labelClass}>Experience level<input value={experienceLevel} onChange={(e) => setExperienceLevel(e.target.value)} maxLength={100} className={fieldClass} /></label>
                <label className={`${labelClass} sm:col-span-2`}>Skills you choose to identify<input value={skills} onChange={(e) => setSkills(e.target.value)} className={fieldClass} /></label>
                <label className={`${labelClass} sm:col-span-2`}>Interests<input value={interests} onChange={(e) => setInterests(e.target.value)} className={fieldClass} /></label>
                <label className={`${labelClass} sm:col-span-2`}>What would you like to achieve?<textarea rows={2} value={ambitions} onChange={(e) => setAmbitions(e.target.value)} className={fieldClass} /></label>
                <label className={labelClass}>Time available<input value={availableTime} onChange={(e) => setAvailableTime(e.target.value)} className={fieldClass} /></label>
                <label className={labelClass}>Working style<input value={workingStyle} onChange={(e) => setWorkingStyle(e.target.value)} className={fieldClass} /></label>
                <label className={`${labelClass} sm:col-span-2`}>Constraints or limited resources<input value={constraints} onChange={(e) => setConstraints(e.target.value)} className={fieldClass} /></label>
              </div>
              <div className="mt-5 flex justify-end"><button type="submit" disabled={saving} className="min-h-10 rounded-lg bg-[#172D29] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[#F3B76B] dark:text-[#172D29]">{saving ? "Saving…" : "Save professional context"}</button></div>
            </form>
          )}

          {goalEditing && (
            <form onSubmit={(event) => void saveGoalEdits(event)} className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-[#111713] sm:p-6">
              <h2 className="text-base font-semibold text-[#172D29] dark:text-white">Edit your primary goal</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <label className={`${labelClass} sm:col-span-2`}>Goal title<input required minLength={3} maxLength={120} value={goalTitle} onChange={(e) => setGoalTitle(e.target.value)} className={fieldClass} /></label>
                <label className={`${labelClass} sm:col-span-2`}>What is this goal about?<textarea required rows={3} maxLength={2000} value={goalDescription} onChange={(e) => setGoalDescription(e.target.value)} className={fieldClass} /></label>
                <label className={labelClass}>Category<input required value={goalCategory} onChange={(e) => setGoalCategory(e.target.value)} maxLength={60} className={fieldClass} /></label>
                <label className={labelClass}>Target date (optional)<input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} className={fieldClass} /></label>
                <label className={`${labelClass} sm:col-span-2`}>Desired outcome<textarea required rows={2} maxLength={1000} value={desiredOutcome} onChange={(e) => setDesiredOutcome(e.target.value)} className={fieldClass} /></label>
                <label className={labelClass}>Current baseline<input value={baseline} onChange={(e) => setBaseline(e.target.value)} maxLength={500} className={fieldClass} /></label>
                <label className={labelClass}>Target<input value={target} onChange={(e) => setTarget(e.target.value)} maxLength={500} className={fieldClass} /></label>
                <label className={`${labelClass} sm:col-span-2`}>How will you measure it?<input value={measurementMethod} onChange={(e) => setMeasurementMethod(e.target.value)} maxLength={500} className={fieldClass} /></label>
              </div>
              <div className="mt-5 flex justify-end"><button type="submit" disabled={saving} className="min-h-10 rounded-lg bg-[#172D29] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[#F3B76B] dark:text-[#172D29]">{saving ? "Saving…" : "Save goal details"}</button></div>
            </form>
          )}

          {!today.approvedPlan && (
            <section className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-[#111713] sm:p-7">
              <div className="flex items-center gap-2"><ClipboardList className="h-5 w-5 text-[#9A672F] dark:text-[#F3B76B]" /><h2 className="text-base font-semibold text-[#172D29] dark:text-white">Create a plan you can stand behind</h2></div>
              <p className="mt-2 text-xs leading-5 text-neutral-500 dark:text-neutral-400">This is a user-authored plan draft, not an AI recommendation. Include assumptions and one observable milestone. Nothing becomes active until you approve it.</p>
              {!draftPlan ? (
                <form onSubmit={(event) => void savePlanDraft(event)} className="mt-5 space-y-4">
                  <label className={labelClass}>Strategy summary<textarea required minLength={10} maxLength={4000} rows={3} value={strategy} onChange={(e) => setStrategy(e.target.value)} placeholder="Describe the approach you intend to take." className={fieldClass} /></label>
                  <label className={labelClass}>Assumptions to test<input value={assumptions} onChange={(e) => setAssumptions(e.target.value)} placeholder="Separate with commas" className={fieldClass} /></label>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className={labelClass}>First milestone<input required minLength={3} maxLength={120} value={milestoneTitle} onChange={(e) => setMilestoneTitle(e.target.value)} placeholder="e.g. Complete 5 buyer discovery conversations" className={fieldClass} /></label>
                    <label className={labelClass}>Success criteria<input required minLength={5} maxLength={500} value={milestoneCriteria} onChange={(e) => setMilestoneCriteria(e.target.value)} placeholder="What evidence will show this is done?" className={fieldClass} /></label>
                  </div>
                  <label className={labelClass}>This week's focus (comma-separated)<input value={weeklyFocus} onChange={(e) => setWeeklyFocus(e.target.value)} placeholder="e.g. Prepare interview guide, identify participants" className={fieldClass} /></label>
                  <button type="submit" disabled={saving} className="min-h-10 rounded-lg bg-[#172D29] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[#F3B76B] dark:text-[#172D29]">{saving ? "Saving draft…" : "Save plan draft"}</button>
                </form>
              ) : (
                <div className="mt-5 rounded-xl border border-[#9A672F]/25 bg-[#FAF8F4] p-4 dark:bg-white/[0.03]">
                  <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold text-[#172D29] dark:text-white">Plan draft · version {draftPlan.version}</h3><span className="rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-semibold text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">Awaiting your approval</span></div>
                  <p className="mt-3 text-sm leading-6 text-neutral-700 dark:text-neutral-300">{draftPlan.strategySummary}</p>
                  <p className="mt-3 text-xs font-semibold text-neutral-700 dark:text-neutral-300">{draftPlan.milestones[0]?.title}</p>
                  <p className="mt-1 text-xs leading-5 text-neutral-500 dark:text-neutral-400">{draftPlan.milestones[0]?.successCriteria}</p>
                  {draftPlan.assumptions.length > 0 && <p className="mt-3 text-xs leading-5 text-neutral-500 dark:text-neutral-400">Assumptions: {draftPlan.assumptions.join(" · ")}</p>}
                  <div className="mt-5 flex flex-wrap gap-2">
                    <button type="button" onClick={() => setDraftPlan(null)} className="min-h-10 rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold text-neutral-700 dark:border-white/15 dark:text-neutral-200">Revise draft</button>
                    <button type="button" onClick={() => void approvePlan()} disabled={saving} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#172D29] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[#F3B76B] dark:text-[#172D29]">{saving ? "Approving…" : "Approve this plan"} <CheckCircle2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              )}
            </section>
          )}

          {today.approvedPlan && (
            <section className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-[#111713] sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8A592A] dark:text-[#F3B76B]">Approved plan · v{today.approvedPlan.version}</p><h2 className="mt-2 text-base font-semibold text-[#172D29] dark:text-white">Add your first action</h2></div><span className="rounded-full bg-emerald-50 px-3 py-1.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">Approved by you</span></div>
              <p className="mt-2 text-sm leading-6 text-neutral-600 dark:text-neutral-400">{today.approvedPlan.strategySummary}</p>
              {!today.nextAction && (
                <form onSubmit={(event) => void saveFirstAction(event)} className="mt-5 grid gap-4 sm:grid-cols-2">
                  <label className={`${labelClass} sm:col-span-2`}>Action title<input required minLength={3} maxLength={160} value={actionTitle} onChange={(e) => setActionTitle(e.target.value)} placeholder="e.g. Draft the questions for buyer discovery" className={fieldClass} /></label>
                  <label className={`${labelClass} sm:col-span-2`}>What needs to be done?<textarea required rows={2} maxLength={1500} value={actionDescription} onChange={(e) => setActionDescription(e.target.value)} placeholder="Describe the concrete work involved." className={fieldClass} /></label>
                  <label className={labelClass}>Action type<select value={actionType} onChange={(e) => setActionType(e.target.value as typeof actionType)} className={fieldClass}><option value="research">Research</option><option value="build">Build</option><option value="learn">Learn</option><option value="practise">Practise</option><option value="review">Review</option><option value="outreach">Outreach</option><option value="publish">Publish</option><option value="challenge">Challenge</option></select></label>
                  <div className="flex items-end"><button type="submit" disabled={saving} className="min-h-10 rounded-lg bg-[#172D29] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[#F3B76B] dark:text-[#172D29]">{saving ? "Adding…" : "Add first action"}</button></div>
                </form>
              )}
              {today.nextAction && <p className="mt-4 text-sm text-neutral-600 dark:text-neutral-400">Your next action is already on Today: <strong className="text-neutral-900 dark:text-white">{today.nextAction.title}</strong></p>}
            </section>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-neutral-500">Profile and plan records are saved privately to your account.</p>
            <button type="button" onClick={() => navigate("home")} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-white/15 dark:text-neutral-200 dark:hover:bg-white/5">Back to Today <ArrowRight className="h-3.5 w-3.5" /></button>
          </div>
        </div>
      )}
      </>
      )}
    </main>
  );
};
