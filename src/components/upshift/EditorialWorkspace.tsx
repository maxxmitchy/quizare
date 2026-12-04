import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, BookOpen, CheckCircle2, ClipboardCheck, FilePlus2, LoaderCircle, Plus, Send, ShieldCheck, X } from "lucide-react";
import { useQuizare } from "../../services/QuizareContext";
import {
  createEditorialDraft,
  fetchEditorialFeedbackReport,
  fetchEditorialWorkflow,
  fetchEditorialWorkflows,
  publishEditorialDraft,
  reviewEditorialDraft,
  saveEditorialDraft,
  submitEditorialDraft,
  startEditorialRevision,
  type EditorialCourseInput,
  type EditorialFeedbackAggregate,
  type EditorialLessonInput,
  type EditorialWorkflowSummary,
  type EditorialVersionSummary,
} from "../../services/upshiftApi";
import { EDITORIAL_COURSE_TEMPLATES } from "./editorial-course-templates";

type Queue = "mine" | "review" | "publish" | "feedback";

const blankLesson = (id: string): EditorialLessonInput => ({
  id, title: "", summary: "", estimatedMinutes: 10, objective: "",
  sections: [{ heading: "", body: "", takeaways: [] }],
  exercise: { prompt: "", deliverable: "" },
  sources: [{ title: "", publisher: "", url: "", accessedAt: new Date().toISOString().slice(0, 10) }],
});

const blankCourse = (): EditorialCourseInput => ({
  id: "", title: "", summary: "", audience: "", outcomes: [],
  level: "introductory", estimatedMinutes: 20, topicIds: [], skillIds: [],
  prerequisiteCourseIds: [], relatedCourseIds: [],
  modules: [{ id: "module-1", title: "Core learning", purpose: "Build the course outcomes step by step.", lessonIds: ["lesson-1"] }],
  lessons: [blankLesson("lesson-1")],
});

const slug = (value: string) => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 90);
const lines = (value: string) => value.split("\n").map((item) => item.trim()).filter(Boolean);
const commaList = (value: string) => value.split(",").map((item) => item.trim()).filter(Boolean);

const fieldClass = "mt-1 block min-h-10 w-full min-w-0 rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-sm text-neutral-900 outline-none transition placeholder:text-neutral-400 focus:border-[#B77A3E] focus:ring-2 focus:ring-[#B77A3E]/15 dark:border-white/10 dark:bg-[#0D130F] dark:text-white";
const labelClass = "block min-w-0 text-xs font-semibold text-neutral-700 dark:text-neutral-200";

export const EditorialWorkspace: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { currentUser } = useQuizare();
  const roles = currentUser?.roles ?? [];
  const canReview = roles.includes("REVIEWER") || roles.includes("ADMIN");
  const canPublish = roles.includes("ADMIN");
  const [queue, setQueue] = useState<Queue>("mine");
  const [mine, setMine] = useState<EditorialWorkflowSummary[]>([]);
  const [reviewQueue, setReviewQueue] = useState<EditorialWorkflowSummary[]>([]);
  const [publishQueue, setPublishQueue] = useState<EditorialWorkflowSummary[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [workflow, setWorkflow] = useState<EditorialWorkflowSummary | null>(null);
  const [draft, setDraft] = useState<EditorialCourseInput>(blankCourse);
  const [reviewVersion, setReviewVersion] = useState<EditorialCourseInput | null>(null);
  const [versionHistory, setVersionHistory] = useState<EditorialVersionSummary[]>([]);
  const [reviewNote, setReviewNote] = useState("");
  const [report, setReport] = useState<EditorialFeedbackAggregate[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const refreshQueues = useCallback(async () => {
    const [mineResult, reviewResult, publishResult] = await Promise.all([
      fetchEditorialWorkflows("mine"),
      canReview ? fetchEditorialWorkflows("review") : Promise.resolve([]),
      canPublish ? fetchEditorialWorkflows("publish") : Promise.resolve([]),
    ]);
    setMine(mineResult);
    setReviewQueue(reviewResult);
    setPublishQueue(publishResult);
  }, [canReview, canPublish]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void refreshQueues().then(() => {
      if (active) setError("");
    }).catch((err) => {
      if (active) setError(err instanceof Error ? err.message : "Editorial workspace could not be loaded.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refreshQueues]);

  useEffect(() => {
    if (queue !== "feedback" || !canReview) return;
    let active = true;
    setBusy(true);
    void fetchEditorialFeedbackReport().then((result) => {
      if (active) setReport(result.aggregates);
    }).catch((err) => {
      if (active) setError(err instanceof Error ? err.message : "Feedback reporting is unavailable.");
    }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [queue, canReview]);

  const selectWorkflow = async (id: string, selectedQueue: Queue) => {
    setSelectedId(id);
    setError("");
    setMessage("");
    setBusy(true);
    setWorkflow(null);
    setReviewVersion(null);
    setVersionHistory([]);
    try {
      const result = await fetchEditorialWorkflow(id);
      setWorkflow(result.workflow);
      setVersionHistory(result.versions ?? []);
      if (selectedQueue === "review" || selectedQueue === "publish") {
        setReviewVersion(result.version?.content ?? null);
        setReviewNote("");
      } else if (result.workflow.currentDraft) {
        setDraft(result.workflow.currentDraft);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "This editorial record could not be opened.");
    } finally {
      setBusy(false);
    }
  };

  const startNew = () => {
    setSelectedId("");
    setWorkflow(null);
    setReviewVersion(null);
    setVersionHistory([]);
    setDraft(blankCourse());
    setQueue("mine");
    setMessage("");
    setError("");
  };

  const updateCourse = (patch: Partial<EditorialCourseInput>) => setDraft((current) => ({ ...current, ...patch }));
  const updateLesson = (index: number, patch: Partial<EditorialLessonInput>) => setDraft((current) => ({
    ...current,
    lessons: current.lessons.map((lesson, lessonIndex) => lessonIndex === index ? { ...lesson, ...patch } : lesson),
  }));
  const updateSection = (lessonIndex: number, sectionIndex: number, patch: Partial<EditorialLessonInput["sections"][number]>) => setDraft((current) => ({
    ...current,
    lessons: current.lessons.map((lesson, index) => index !== lessonIndex ? lesson : ({
      ...lesson,
      sections: lesson.sections.map((section, index2) => index2 === sectionIndex ? { ...section, ...patch } : section),
    })),
  }));
  const updateSource = (lessonIndex: number, sourceIndex: number, patch: Partial<EditorialLessonInput["sources"][number]>) => setDraft((current) => ({
    ...current,
    lessons: current.lessons.map((lesson, index) => index !== lessonIndex ? lesson : ({
      ...lesson,
      sources: lesson.sources.map((source, index2) => index2 === sourceIndex ? { ...source, ...patch } : source),
    })),
  }));

  const addLesson = () => setDraft((current) => {
    let nextNumber = current.lessons.length + 1;
    while (current.lessons.some((lesson) => lesson.id === "lesson-" + nextNumber)) nextNumber += 1;
    const id = "lesson-" + nextNumber;
    const lesson = blankLesson(id);
    const modules = current.modules.length ? current.modules.map((module, index) =>
      index === 0 ? { ...module, lessonIds: [...module.lessonIds, id] } : module) :
      [{ id: "module-1", title: "Core learning", purpose: "Build the course outcomes step by step.", lessonIds: [id] }];
    return { ...current, lessons: [...current.lessons, lesson], modules };
  });

  const addModule = () => setDraft((current) => {
    let lessonNumber = current.lessons.length + 1;
    while (current.lessons.some((lesson) => lesson.id === "lesson-" + lessonNumber)) lessonNumber += 1;
    let moduleNumber = current.modules.length + 1;
    while (current.modules.some((module) => module.id === "module-" + moduleNumber)) moduleNumber += 1;
    const lessonId = "lesson-" + lessonNumber;
    const moduleId = "module-" + moduleNumber;
    return {
      ...current,
      lessons: [...current.lessons, blankLesson(lessonId)],
      modules: [...current.modules, { id: moduleId, title: "New module", purpose: "", lessonIds: [lessonId] }],
    };
  });

  const updateModule = (index: number, patch: Partial<EditorialCourseInput["modules"][number]>) => setDraft((current) => ({
    ...current,
    modules: current.modules.map((module, moduleIndex) => moduleIndex === index ? { ...module, ...patch } : module),
  }));

  const moveLesson = (lessonId: string, moduleId: string) => setDraft((current) => ({
    ...current,
    modules: current.modules
      .map((module) => ({
        ...module,
        lessonIds: module.id === moduleId
          ? [...module.lessonIds.filter((id) => id !== lessonId), lessonId]
          : module.lessonIds.filter((id) => id !== lessonId),
      }))
      .filter((module) => module.lessonIds.length > 0),
  }));

  const removeLesson = (index: number) => setDraft((current) => {
    if (current.lessons.length <= 1) return current;
    const removedId = current.lessons[index]?.id;
    const lessons = current.lessons.filter((_, itemIndex) => itemIndex !== index);
    return {
      ...current,
      lessons,
      modules: current.modules.map((module) => ({ ...module, lessonIds: module.lessonIds.filter((id) => id !== removedId) })).filter((module) => module.lessonIds.length > 0),
    };
  });

  const addSection = (lessonIndex: number) => {
    const lesson = draft.lessons[lessonIndex];
    if (lesson) updateLesson(lessonIndex, { sections: [...lesson.sections, { heading: "", body: "", takeaways: [] }] });
  };

  const addSource = (lessonIndex: number) => {
    const lesson = draft.lessons[lessonIndex];
    if (lesson) updateLesson(lessonIndex, { sources: [...lesson.sources, { title: "", publisher: "", url: "", accessedAt: new Date().toISOString().slice(0, 10) }] });
  };

  const runSave = async (submit: boolean) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const normalized = {
        ...draft,
        id: draft.id.trim() || slug(draft.title),
        outcomes: lines(Array.isArray(draft.outcomes) ? draft.outcomes.join("\n") : ""),
        topicIds: commaList(draft.topicIds.join(",")),
        skillIds: commaList(draft.skillIds.join(",")),
      };
      const saved = workflow
        ? await saveEditorialDraft(workflow.courseId, normalized)
        : await createEditorialDraft(normalized);
      setWorkflow(saved);
      setSelectedId(saved.courseId);
      setDraft(normalized);
      if (submit) {
        await submitEditorialDraft(saved.courseId);
        setMessage("Version submitted for independent review. This snapshot is now locked.");
      } else {
        setMessage("Draft saved. It remains private until independently reviewed and published.");
      }
      await refreshQueues();
      if (submit) {
        const updated = await fetchEditorialWorkflow(saved.courseId);
        setWorkflow(updated.workflow);
        setVersionHistory(updated.versions ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "The editorial draft could not be saved.");
    } finally {
      setBusy(false);
    }
  };

  const runReview = async (decision: "approve" | "request_changes") => {
    if (!selectedId) return;
    setBusy(true);
    setError("");
    try {
      await reviewEditorialDraft(selectedId, decision, reviewNote);
      setMessage(decision === "approve" ? "Version approved. It is awaiting a separate publisher." : "Changes requested. The author can revise and submit a new version.");
      await refreshQueues();
      setSelectedId("");
      setWorkflow(null);
      setReviewVersion(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The review decision could not be saved.");
    } finally {
      setBusy(false);
    }
  };

  const runPublish = async () => {
    if (!selectedId) return;
    setBusy(true);
    setError("");
    try {
      await publishEditorialDraft(selectedId);
      setMessage("Approved version published. It is now available in the Learning Library for new learners; learners already in progress remain pinned to their original version.");
      await refreshQueues();
      setSelectedId("");
      setWorkflow(null);
      setReviewVersion(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The course could not be published.");
    } finally {
      setBusy(false);
    }
  };

  const activeList = useMemo(() => queue === "review" ? reviewQueue : queue === "publish" ? publishQueue : mine, [queue, reviewQueue, publishQueue]);
  const isEditable = !workflow || workflow.status === "draft" || workflow.status === "changes_requested";

  const tabs: Array<{ id: Queue; label: string }> = [
    { id: "mine", label: "My courses" },
    ...(canReview ? [{ id: "review" as const, label: "Review queue" }] : []),
    ...(canPublish ? [{ id: "publish" as const, label: "Publish queue" }] : []),
    ...(canReview ? [{ id: "feedback" as const, label: "Feedback insights" }] : []),
  ];

  return (
    <main className="mx-auto w-full max-w-[1280px] px-4 pb-16 pt-6 sm:px-6 sm:pt-9">
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <button type="button" onClick={onBack} className="mb-4 inline-flex items-center gap-2 text-xs font-semibold text-neutral-500 hover:text-[#172D29] dark:hover:text-white">
            <ArrowLeft className="h-4 w-4" /> Learning library
          </button>
          <p className="type-eyebrow text-[#9A672F] dark:text-[#F3B76B]">UPSHIFT · EDITORIAL</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#172D29] dark:text-white sm:text-3xl">Learning content studio</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-500 dark:text-neutral-400">Create sourced lessons, submit immutable versions for independent review and publish only approved content.</p>
        </div>
        {queue === "mine" && (
          <button type="button" onClick={startNew} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#172D29] px-4 py-2.5 text-sm font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">
            <FilePlus2 className="h-4 w-4" /> New course
          </button>
        )}
      </header>

      <div className="mb-5 flex flex-wrap gap-2 border-b border-neutral-200 pb-3 dark:border-white/10">
        {tabs.map((tab) => (
          <button key={tab.id} type="button" onClick={() => { setQueue(tab.id); setSelectedId(""); setWorkflow(null); setReviewVersion(null); setVersionHistory([]); setBusy(false); setError(""); setMessage(""); }} className={"min-h-10 rounded-full px-4 py-2 text-xs font-semibold transition " + (queue === tab.id ? "bg-[#172D29] text-white dark:bg-[#F3B76B] dark:text-[#172D29]" : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200 dark:bg-white/5 dark:text-neutral-300 dark:hover:bg-white/10")}>
            {tab.label}
          </button>
        ))}
      </div>

      {error && <div role="alert" className="mb-4 rounded-xl border border-rose-300/60 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-400/20 dark:bg-rose-950/20 dark:text-rose-200">{error}</div>}
      {message && <div role="status" className="mb-4 rounded-xl border border-emerald-300/50 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-950/20 dark:text-emerald-200">{message}</div>}

      {queue === "feedback" ? (
        <section className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713] sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h2 className="text-base font-semibold text-[#172D29] dark:text-white">Editorial feedback insights</h2><p className="mt-1 text-xs leading-5 text-neutral-500 dark:text-neutral-400">Only lesson-level aggregates are shown. Cohorts below ten are suppressed; free-text comments and learner identities are never exposed.</p></div>
            <button type="button" onClick={() => void fetchEditorialFeedbackReport().then((result) => setReport(result.aggregates)).catch((err) => setError(err.message))} className="min-h-9 rounded-lg border border-neutral-200 px-3 text-xs font-semibold dark:border-white/10">Refresh report</button>
          </div>
          {busy ? <p className="mt-6 text-sm text-neutral-500">Loading aggregate feedback…</p> : (
            <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {report.map((item) => (
                <article key={item.lessonId} className="min-w-0 rounded-xl border border-neutral-200 p-4 dark:border-white/10">
                  <p className="break-words text-sm font-semibold text-[#172D29] dark:text-white">{item.lessonId.replace(/-/g, " ")}</p>
                  {item.suppressed ? <p className="mt-3 text-xs text-neutral-500">Insufficient responses · {item.responsesLabel}</p> : (
                    <div className="mt-3 grid grid-cols-2 gap-3">
                      <div><p className="text-[10px] uppercase tracking-wide text-neutral-500">Responses</p><p className="mt-1 text-xl font-semibold tabular-nums">{item.responses}</p></div>
                      <div><p className="text-[10px] uppercase tracking-wide text-neutral-500">Average rating</p><p className="mt-1 text-xl font-semibold tabular-nums">{item.averageRating}/5</p></div>
                      <div><p className="text-[10px] uppercase tracking-wide text-neutral-500">Useful</p><p className="mt-1 text-base font-semibold tabular-nums">{item.usefulnessRate}%</p></div>
                      <div><p className="text-[10px] uppercase tracking-wide text-neutral-500">More confident</p><p className="mt-1 text-base font-semibold tabular-nums">{item.confidenceImprovedRate}%</p></div>
                    </div>
                  )}
                </article>
              ))}
              {!report.length && <p className="text-sm text-neutral-500">No eligible lesson feedback has been recorded yet.</p>}
            </div>
          )}
        </section>
      ) : (
        <div className="grid min-w-0 gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="min-w-0 rounded-2xl border border-neutral-200 bg-white p-3 dark:border-white/10 dark:bg-[#111713]">
            <div className="flex items-center justify-between gap-2 px-2 py-2"><h2 className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">{queue === "review" ? "Awaiting review" : queue === "publish" ? "Awaiting publication" : "Your editorial work"}</h2><span className="text-[10px] tabular-nums text-neutral-400">{activeList.length}</span></div>
            {loading ? <div className="p-4 text-xs text-neutral-500">Loading workflows…</div> : activeList.length ? (
              <div className="mt-2 space-y-1">
                {activeList.map((item) => (
                  <button key={item.courseId} type="button" onClick={() => void selectWorkflow(item.courseId, queue)} className={"w-full min-w-0 rounded-xl p-3 text-left transition " + (selectedId === item.courseId ? "bg-[#F5F0E8] dark:bg-[#F3B76B]/10" : "hover:bg-neutral-50 dark:hover:bg-white/5")}>
                    <span className="block break-words text-sm font-semibold text-[#172D29] dark:text-white">{item.currentDraft?.title ?? item.courseId}</span>
                    <span className="mt-1 block text-[10px] uppercase tracking-wide text-neutral-500">{item.status.replace(/_/g, " ")} · v{item.currentVersion}</span>
                  </button>
                ))}
              </div>
            ) : <p className="px-3 py-5 text-xs leading-5 text-neutral-500">{queue === "review" ? "No courses are awaiting review." : queue === "publish" ? "No approved courses are awaiting publication." : "Create your first course draft to begin."}</p>}
          </aside>

          <section className="min-w-0 space-y-4">
            {queue === "mine" ? (
              <>
                {!workflow && !draft.title && (
                  <section className="mb-4 rounded-2xl border border-[#D69B52]/30 bg-[#FBF8F3] p-4 dark:border-[#F3B76B]/20 dark:bg-[#1A211C]">
                    <div className="flex items-start gap-3">
                      <BookOpen className="mt-0.5 h-5 w-5 shrink-0 text-[#9A672F] dark:text-[#F3B76B]" />
                      <div className="min-w-0">
                        <h2 className="text-sm font-semibold text-[#172D29] dark:text-white">Source-backed starter templates</h2>
                        <p className="mt-1 text-xs leading-5 text-neutral-600 dark:text-neutral-300">These are original draft templates with official reference links. They are not approved courses and must pass independent review before publication.</p>
                      </div>
                    </div>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {EDITORIAL_COURSE_TEMPLATES.map((template) => (
                        <button key={template.id} type="button" onClick={() => { setDraft(template); setMessage("Template loaded. Review the content and sources, then save and submit it for independent review."); }} className="min-w-0 rounded-xl border border-neutral-200 bg-white p-3 text-left transition hover:border-[#B77A3E] dark:border-white/10 dark:bg-[#111713]">
                          <span className="block break-words text-xs font-semibold text-[#172D29] dark:text-white">{template.title}</span>
                          <span className="mt-1 block text-[11px] leading-5 text-neutral-500">{template.lessons.length} lessons · {template.estimatedMinutes} min · {template.lessons.reduce((sum, lesson) => sum + lesson.sources.length, 0)} sources</span>
                          <span className="mt-2 block text-[10px] font-bold uppercase tracking-wide text-[#9A672F] dark:text-[#F3B76B]">Use template</span>
                        </button>
                      ))}
                    </div>
                  </section>
                )}
                <div className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713] sm:p-6">
                  <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                    <div><p className="text-[10px] font-bold uppercase tracking-[0.13em] text-[#9A672F] dark:text-[#F3B76B]">Course design</p><h2 className="mt-1 text-base font-semibold text-[#172D29] dark:text-white">{workflow ? "Edit course draft" : "Create a new course"}</h2><p className="mt-1 text-xs leading-5 text-neutral-500">Every lesson needs a practical exercise and at least one dated HTTPS source.</p></div>
                    <div className="flex flex-wrap items-center gap-2">
                      {workflow && <span className="rounded-full bg-neutral-100 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-neutral-600 dark:bg-white/5 dark:text-neutral-300">{workflow.status.replace(/_/g, " ")}</span>}
                      {workflow?.status === "published" && (
                        <button type="button" disabled={busy} onClick={() => {
                          setBusy(true);
                          void startEditorialRevision(workflow.courseId).then((updated) => {
                            setWorkflow(updated);
                            if (updated.currentDraft) setDraft(updated.currentDraft);
                            setMessage("A new draft revision is ready. The currently published version remains live until this revision is approved and published.");
                          }).catch((err) => setError(err instanceof Error ? err.message : "A new revision could not be started.")).finally(() => setBusy(false));
                        }} className="min-h-9 rounded-lg border border-neutral-200 px-3 text-[11px] font-semibold dark:border-white/10">Create new revision</button>
                      )}
                    </div>
                  </div>
                  <fieldset disabled={busy || !isEditable} className="min-w-0 space-y-4 disabled:opacity-70">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className={labelClass}>Course ID<input className={fieldClass} value={draft.id} onChange={(event) => updateCourse({ id: event.target.value })} placeholder="e.g. safe-professional-practice" disabled={Boolean(workflow)} /></label>
                      <label className={labelClass}>Course title<input className={fieldClass} value={draft.title} onChange={(event) => updateCourse({ title: event.target.value, id: workflow ? draft.id : slug(event.target.value) })} placeholder="A clear, outcome-led title" /></label>
                    </div>
                    <label className={labelClass}>Course summary<textarea rows={2} className={fieldClass} value={draft.summary} onChange={(event) => updateCourse({ summary: event.target.value })} placeholder="What will the learner be able to do?" /></label>
                    <label className={labelClass}>Intended audience<input className={fieldClass} value={draft.audience} onChange={(event) => updateCourse({ audience: event.target.value })} placeholder="Who should take this course?" /></label>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <label className={labelClass}>Level<select className={fieldClass} value={draft.level} onChange={(event) => updateCourse({ level: event.target.value as EditorialCourseInput["level"] })}><option value="introductory">Introductory</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></label>
                      <label className={labelClass}>Estimated minutes<input className={fieldClass} type="number" min={1} max={10000} value={draft.estimatedMinutes} onChange={(event) => updateCourse({ estimatedMinutes: Number(event.target.value) })} /></label>
                      <label className={labelClass}>Topics (comma separated)<input className={fieldClass} value={draft.topicIds.join(", ")} onChange={(event) => updateCourse({ topicIds: commaList(event.target.value) })} placeholder="research, ethics" /></label>
                    </div>
                    <label className={labelClass}>Learning outcomes<textarea rows={3} className={fieldClass} value={draft.outcomes.join("\n")} onChange={(event) => updateCourse({ outcomes: lines(event.target.value) })} placeholder="One observable outcome per line" /></label>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className={labelClass}>Skills (comma separated)<input className={fieldClass} value={draft.skillIds.join(", ")} onChange={(event) => updateCourse({ skillIds: commaList(event.target.value) })} /></label>
                      <label className={labelClass}>Prerequisite course IDs<input className={fieldClass} value={draft.prerequisiteCourseIds.join(", ")} onChange={(event) => updateCourse({ prerequisiteCourseIds: commaList(event.target.value) })} /></label>
                    </div>
                  </fieldset>
                </div>

                <section className="mb-4 rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713] sm:p-6">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <div><h3 className="text-sm font-semibold text-[#172D29] dark:text-white">Course modules</h3><p className="mt-1 text-xs text-neutral-500">Group lessons into a deliberate learning sequence.</p></div>
                    <button type="button" disabled={busy || !isEditable} onClick={addModule} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-neutral-200 px-3 text-xs font-semibold disabled:opacity-50 dark:border-white/10"><Plus className="h-3.5 w-3.5" /> Add module</button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {draft.modules.map((module, moduleIndex) => (
                      <div key={module.id} className="min-w-0 rounded-xl border border-neutral-200 p-3 dark:border-white/10">
                        <p className="mb-2 text-[10px] font-bold uppercase tracking-wide text-neutral-500">Module {moduleIndex + 1} · {module.lessonIds.length} lessons</p>
                        <label className={labelClass}>Module title<input className={fieldClass} disabled={busy || !isEditable} value={module.title} onChange={(event) => updateModule(moduleIndex, { title: event.target.value })} /></label>
                        <label className={labelClass + " mt-3"}>Module purpose<textarea rows={2} className={fieldClass} disabled={busy || !isEditable} value={module.purpose} onChange={(event) => updateModule(moduleIndex, { purpose: event.target.value })} /></label>
                      </div>
                    ))}
                  </div>
                </section>

                {draft.lessons.map((lesson, lessonIndex) => (
                  <article key={lesson.id} className="min-w-0 rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713] sm:p-6">
                    <div className="mb-4 flex items-start justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-wide text-[#9A672F] dark:text-[#F3B76B]">Lesson {lessonIndex + 1}</p><h3 className="mt-1 text-sm font-semibold text-[#172D29] dark:text-white">Lesson content</h3></div>{draft.lessons.length > 1 && isEditable && <button type="button" onClick={() => removeLesson(lessonIndex)} className="rounded-lg p-2 text-neutral-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove lesson"><X className="h-4 w-4" /></button>}</div>
                    <fieldset disabled={busy || !isEditable} className="space-y-3 disabled:opacity-70">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className={labelClass}>Module<select className={fieldClass} value={draft.modules.find((module) => module.lessonIds.includes(lesson.id))?.id ?? ""} onChange={(event) => moveLesson(lesson.id, event.target.value)}>{draft.modules.map((module) => <option key={module.id} value={module.id}>{module.title || module.id}</option>)}</select></label>
                        <label className={labelClass}>Lesson ID<input className={fieldClass} value={lesson.id} onChange={(event) => {
                          const nextId = slug(event.target.value);
                          updateLesson(lessonIndex, { id: nextId });
                          setDraft((current) => ({ ...current, modules: current.modules.map((module) => ({ ...module, lessonIds: module.lessonIds.map((id) => id === lesson.id ? nextId : id) })) }));
                        }} /></label>
                        <label className={labelClass}>Lesson title<input className={fieldClass} value={lesson.title} onChange={(event) => updateLesson(lessonIndex, { title: event.target.value })} /></label>
                      </div>
                      <label className={labelClass}>Lesson summary<textarea rows={2} className={fieldClass} value={lesson.summary} onChange={(event) => updateLesson(lessonIndex, { summary: event.target.value })} /></label>
                      <label className={labelClass}>Learning objective<textarea rows={2} className={fieldClass} value={lesson.objective} onChange={(event) => updateLesson(lessonIndex, { objective: event.target.value })} /></label>
                      <label className={labelClass}>Estimated minutes<input type="number" min={1} max={600} className={fieldClass} value={lesson.estimatedMinutes} onChange={(event) => updateLesson(lessonIndex, { estimatedMinutes: Number(event.target.value) })} /></label>
                      {lesson.sections.map((section, sectionIndex) => (
                        <div key={sectionIndex} className="rounded-xl border border-neutral-200 p-3 dark:border-white/10">
                          <p className="mb-3 text-[10px] font-bold uppercase tracking-wide text-neutral-500">Content section {sectionIndex + 1}</p>
                          <label className={labelClass}>Heading<input className={fieldClass} value={section.heading} onChange={(event) => updateSection(lessonIndex, sectionIndex, { heading: event.target.value })} /></label>
                          <label className={labelClass + " mt-3"}>Teaching content<textarea rows={5} className={fieldClass} value={section.body} onChange={(event) => updateSection(lessonIndex, sectionIndex, { body: event.target.value })} /></label>
                          <label className={labelClass + " mt-3"}>Key takeaways (one per line)<textarea rows={2} className={fieldClass} value={section.takeaways.join("\n")} onChange={(event) => updateSection(lessonIndex, sectionIndex, { takeaways: lines(event.target.value) })} /></label>
                        </div>
                      ))}
                      <button type="button" onClick={() => addSection(lessonIndex)} className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-[#8A592A] dark:text-[#F3B76B]"><Plus className="h-3.5 w-3.5" /> Add content section</button>
                      <div className="rounded-xl bg-[#F7F8F6] p-3 dark:bg-white/5">
                        <p className="mb-3 text-[10px] font-bold uppercase tracking-wide text-neutral-500">Practical exercise</p>
                        <label className={labelClass}>Prompt<textarea rows={2} className={fieldClass} value={lesson.exercise.prompt} onChange={(event) => updateLesson(lessonIndex, { exercise: { ...lesson.exercise, prompt: event.target.value } })} /></label>
                        <label className={labelClass + " mt-3"}>Expected deliverable<input className={fieldClass} value={lesson.exercise.deliverable} onChange={(event) => updateLesson(lessonIndex, { exercise: { ...lesson.exercise, deliverable: event.target.value } })} /></label>
                      </div>
                      <div className="space-y-3">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-neutral-500">Evidence and sources</p>
                        {lesson.sources.map((source, sourceIndex) => (
                          <div key={sourceIndex} className="grid min-w-0 gap-3 rounded-xl border border-neutral-200 p-3 dark:border-white/10 sm:grid-cols-2">
                            <label className={labelClass}>Source title<input className={fieldClass} value={source.title} onChange={(event) => updateSource(lessonIndex, sourceIndex, { title: event.target.value })} /></label>
                            <label className={labelClass}>Publisher<input className={fieldClass} value={source.publisher} onChange={(event) => updateSource(lessonIndex, sourceIndex, { publisher: event.target.value })} /></label>
                            <label className={labelClass + " sm:col-span-2"}>HTTPS source URL<input type="url" className={fieldClass} value={source.url} onChange={(event) => updateSource(lessonIndex, sourceIndex, { url: event.target.value })} placeholder="https://…" /></label>
                            <label className={labelClass}>Accessed date<input type="date" className={fieldClass} value={source.accessedAt} onChange={(event) => updateSource(lessonIndex, sourceIndex, { accessedAt: event.target.value })} /></label>
                          </div>
                        ))}
                        <button type="button" onClick={() => addSource(lessonIndex)} className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-[#8A592A] dark:text-[#F3B76B]"><Plus className="h-3.5 w-3.5" /> Add source</button>
                      </div>
                    </fieldset>
                  </article>
                ))}

                {versionHistory.length > 0 && (
                  <section className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713] sm:p-5">
                    <h3 className="text-sm font-semibold text-[#172D29] dark:text-white">Immutable version history</h3>
                    <div className="mt-3 space-y-2">
                      {versionHistory.map((version) => (
                        <article key={version.id} className="min-w-0 rounded-xl border border-neutral-100 p-3 dark:border-white/10">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-semibold">Version {version.version}</p>
                            <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-[9px] font-bold uppercase tracking-wide text-neutral-600 dark:bg-white/5 dark:text-neutral-300">{version.status.replace(/_/g, " ")}</span>
                          </div>
                          <p className="mt-1 break-all font-mono text-[10px] text-neutral-400">SHA-256 · {version.contentHash}</p>
                          <p className="mt-1 text-[10px] text-neutral-500">{new Date(version.createdAtMs).toLocaleDateString()}</p>
                          {version.reviewNote && <p className="mt-2 whitespace-pre-wrap break-words border-l-2 border-[#B77A3E] pl-3 text-xs leading-5 text-neutral-600 dark:text-neutral-300">Reviewer note: {version.reviewNote}</p>}
                        </article>
                      ))}
                    </div>
                  </section>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button type="button" disabled={busy || !isEditable} onClick={addLesson} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-neutral-200 px-4 text-xs font-semibold text-neutral-700 disabled:opacity-50 dark:border-white/10 dark:text-neutral-200"><Plus className="h-4 w-4" /> Add lesson</button>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={busy || !isEditable} onClick={() => void runSave(false)} className="min-h-10 rounded-xl border border-neutral-200 px-4 text-xs font-semibold text-neutral-700 disabled:opacity-50 dark:border-white/10 dark:text-neutral-200">{busy ? "Saving…" : "Save draft"}</button>
                    <button type="button" disabled={busy || !isEditable} onClick={() => void runSave(true)} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#172D29] px-4 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[#F3B76B] dark:text-[#172D29]"><Send className="h-3.5 w-3.5" /> Submit for review</button>
                  </div>
                </div>
                {workflow && !isEditable && <p className="text-xs leading-5 text-neutral-500">This version is locked while it is under review or after approval. A requested revision must be saved as a new draft before resubmission.</p>}
              </>
            ) : (
              <div className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713] sm:p-6">
                {busy || !workflow || !reviewVersion ? <p className="text-sm text-neutral-500">Select a course to inspect its submitted version.</p> : (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-wide text-[#9A672F] dark:text-[#F3B76B]">Immutable version · v{workflow.currentVersion}</p><h2 className="mt-1 text-xl font-semibold text-[#172D29] dark:text-white">{reviewVersion.title}</h2><p className="mt-2 text-sm leading-6 text-neutral-500">{reviewVersion.summary}</p></div><span className="rounded-full bg-neutral-100 px-3 py-1.5 text-[10px] font-semibold uppercase text-neutral-600 dark:bg-white/5 dark:text-neutral-300">{workflow.status.replace(/_/g, " ")}</span></div>
                    <p className="mt-4 text-xs leading-5 text-neutral-600 dark:text-neutral-300">Audience: {reviewVersion.audience} · {reviewVersion.level} · {reviewVersion.estimatedMinutes} minutes</p>
                    <section className="mt-4 rounded-xl bg-[#F7F8F6] p-4 dark:bg-white/5">
                      <h3 className="text-xs font-semibold text-[#172D29] dark:text-white">Learning outcomes</h3>
                      <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-5 text-neutral-600 dark:text-neutral-300">{reviewVersion.outcomes.map((outcome) => <li key={outcome}>{outcome}</li>)}</ul>
                    </section>
                    <div className="mt-5 space-y-3">
                      {reviewVersion.lessons.map((lesson) => (
                        <article key={lesson.id} className="rounded-xl border border-neutral-200 p-4 dark:border-white/10">
                          <h3 className="text-sm font-semibold text-[#172D29] dark:text-white">{lesson.title}</h3>
                          <p className="mt-1 text-xs leading-5 text-neutral-500">{lesson.summary}</p>
                          <p className="mt-3 text-xs leading-5 text-neutral-700 dark:text-neutral-300">{lesson.objective}</p>
                          {lesson.sections.map((section, index) => <div key={index} className="mt-3 border-t border-neutral-100 pt-3 dark:border-white/10"><h4 className="text-xs font-semibold">{section.heading}</h4><p className="mt-1 whitespace-pre-wrap break-words text-xs leading-6 text-neutral-600 dark:text-neutral-300">{section.body}</p></div>)}
                          <div className="mt-3 space-y-1.5">{lesson.sources.map((source) => <a key={source.url} href={source.url} target="_blank" rel="noreferrer" className="block break-words text-[11px] font-medium text-[#8A592A] underline decoration-[#B77A3E]/40 underline-offset-2 dark:text-[#F3B76B]">{source.title} · {source.publisher}</a>)}</div>
                        </article>
                      ))}
                    </div>
                    <section className="mt-5 border-t border-neutral-200 pt-5 dark:border-white/10">
                      <h3 className="text-xs font-semibold text-[#172D29] dark:text-white">Module structure</h3>
                      <div className="mt-2 space-y-2">{reviewVersion.modules.map((module) => (
                        <div key={module.id} className="rounded-lg border border-neutral-100 p-3 dark:border-white/10">
                          <p className="text-xs font-semibold">{module.title}</p>
                          <p className="mt-1 text-[11px] leading-5 text-neutral-500">{module.purpose}</p>
                        </div>
                      ))}</div>
                    </section>
                    {queue === "review" && (
                      <div className="mt-5 border-t border-neutral-200 pt-5 dark:border-white/10">
                        <label className={labelClass}>Reviewer assessment<textarea rows={4} className={fieldClass} value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} placeholder="Assess accuracy, source quality, learning outcomes, clarity and professional safety." /></label>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button type="button" disabled={busy || reviewNote.trim().length < 10} onClick={() => void runReview("request_changes")} className="min-h-10 rounded-xl border border-neutral-200 px-4 text-xs font-semibold dark:border-white/10">Request changes</button>
                          <button type="button" disabled={busy || reviewNote.trim().length < 10} onClick={() => void runReview("approve")} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#172D29] px-4 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[#F3B76B] dark:text-[#172D29]"><ShieldCheck className="h-4 w-4" /> Approve version</button>
                        </div>
                      </div>
                    )}
                    {queue === "publish" && (
                      <div className="mt-5 border-t border-neutral-200 pt-5 dark:border-white/10">
                        <p className="text-xs leading-5 text-neutral-500">The version has an independent approval. Publishing records the exact approved version and content hash.</p>
                        <button type="button" disabled={busy} onClick={() => void runPublish()} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#172D29] px-4 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[#F3B76B] dark:text-[#172D29]"><CheckCircle2 className="h-4 w-4" /> Publish approved version</button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
};
