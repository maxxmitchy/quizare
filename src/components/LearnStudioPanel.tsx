import React, { useEffect, useMemo, useState } from "react";
import { BookOpen, Layers3, Plus, Save, Send, Archive, Trash2, ArrowUp, ArrowDown, Link2, ImagePlus, X } from "lucide-react";
import {
  archiveStudioContent, createStudioCourse, createStudioLesson, fetchLearnStudioContent, publishStudioCourse, publishStudioLesson, importLegacyLearnContent, duplicateStudioContent,
  updateStudioCourse, updateStudioLesson, type StudioCourse, type StudioLesson, type StudioSlide, type StudioModule, type StudioLink,
} from "../services/learnStudioApi";
import { uploadLearnSlideImage } from "../services/learnAssetStorage";
import { softDeleteAdminContent } from "../services/quizareApi";

type Mode = "courses" | "lessons";
const blankSlide = (): StudioSlide => ({ heading: "", body: "", takeaways: [], images: [], links: [] });
const blankLesson = () => ({ title: "", summary: "", objective: "", estimatedMinutes: 8, slides: [blankSlide()], exercise: { prompt: "", deliverable: "" } });
type CourseForm = { title: string; summary: string; audience: string; level: "introductory" | "intermediate" | "advanced"; estimatedMinutes: number; outcomes: string[]; topicIds: string[]; skillIds: string[]; modules: StudioModule[] };
const blankCourse = (): CourseForm => ({ title: "", summary: "", audience: "", level: "introductory", estimatedMinutes: 30, outcomes: [""], topicIds: [] as string[], skillIds: [] as string[], modules: [] as StudioModule[] });
const field = "w-full rounded-lg border border-neutral-200 bg-transparent px-3 py-2.5 text-xs text-neutral-900 outline-none focus:border-[var(--quizare-accent-strong)] dark:border-neutral-700 dark:text-white";
const label = "mb-1.5 block text-[11px] font-medium text-neutral-600 dark:text-neutral-300";

export const LearnStudioPanel: React.FC = () => {
  const [mode, setMode] = useState<Mode>("courses");
  const [courses, setCourses] = useState<StudioCourse[]>([]);
  const [lessons, setLessons] = useState<StudioLesson[]>([]);
  const [courseCursor, setCourseCursor] = useState<string | null>(null);
  const [lessonCursor, setLessonCursor] = useState<string | null>(null);
  const [hasMoreCourses, setHasMoreCourses] = useState(false);
  const [hasMoreLessons, setHasMoreLessons] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState<string>("");
  const [selectedLesson, setSelectedLesson] = useState<string>("");
  const [courseForm, setCourseForm] = useState<CourseForm>(blankCourse());
  const [lessonForm, setLessonForm] = useState(blankLesson());
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [courseVersion, setCourseVersion] = useState<number | null>(null);
  const [lessonVersion, setLessonVersion] = useState<number | null>(null);
  const [uploadingSlideIndex, setUploadingSlideIndex] = useState<number | null>(null);
  const [returnToCourseModuleId, setReturnToCourseModuleId] = useState<string | null>(null);

  const refresh = async () => {
    setLoading(true); setError("");
    try {
      const [coursePage, lessonPage] = await Promise.all([
        fetchLearnStudioContent("courses"),
        fetchLearnStudioContent("lessons"),
      ]);
      setCourses(coursePage.items as StudioCourse[]);
      setLessons(lessonPage.items as StudioLesson[]);
      setCourseCursor(coursePage.nextCursor);
      setLessonCursor(lessonPage.nextCursor);
      setHasMoreCourses(coursePage.hasMore);
      setHasMoreLessons(lessonPage.hasMore);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load Learn content."); }
    finally { setLoading(false); }
  };
  const loadMore = async () => {
    if (loadingMore) return;
    const kind = mode;
    const cursor = kind === "courses" ? courseCursor : lessonCursor;
    if (!cursor) return;
    setLoadingMore(true); setError("");
    try {
      const page = await fetchLearnStudioContent(kind, cursor);
      if (kind === "courses") {
        setCourses((previous) => [...previous, ...(page.items as StudioCourse[])].filter((item, index, all) => all.findIndex((candidate) => candidate.id === item.id) === index));
        setCourseCursor(page.nextCursor);
        setHasMoreCourses(page.hasMore);
      } else {
        setLessons((previous) => [...previous, ...(page.items as StudioLesson[])].filter((item, index, all) => all.findIndex((candidate) => candidate.id === item.id) === index));
        setLessonCursor(page.nextCursor);
        setHasMoreLessons(page.hasMore);
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load more Learn content."); }
    finally { setLoadingMore(false); }
  };
  useEffect(() => { void refresh(); }, []);
  const selectedCourseDoc = courses.find((item) => item.id === selectedCourse) ?? null;
  const selectedLessonDoc = lessons.find((item) => item.id === selectedLesson) ?? null;
  const allCourseLessons = useMemo(() => new Set(courses.flatMap((c) => c.modules.flatMap((m) => m.lessonIds))), [courses]);

  const editCourse = (item: StudioCourse) => {
    setSelectedCourse(item.id); setCourseVersion(item.version);
    setCourseForm({ title: item.title, summary: item.summary, audience: item.audience, level: item.level, estimatedMinutes: item.estimatedMinutes, outcomes: item.outcomes, topicIds: item.topicIds, skillIds: item.skillIds, modules: item.modules });
    setMode("courses"); setMessage(""); setError("");
  };
  const editLesson = (item: StudioLesson) => {
    setSelectedLesson(item.id); setLessonVersion(item.version);
    setLessonForm({ title: item.title, summary: item.summary, objective: item.objective, estimatedMinutes: item.estimatedMinutes, slides: item.slides, exercise: item.exercise });
    setMode("lessons"); setMessage(""); setError("");
  };
  const resetCourse = () => { setSelectedCourse(""); setCourseVersion(null); setCourseForm(blankCourse()); };
  const resetLesson = () => { setSelectedLesson(""); setLessonVersion(null); setLessonForm(blankLesson()); };

  const coursePayload = () => ({ ...courseForm, outcomes: courseForm.outcomes.map((x) => x.trim()).filter(Boolean), modules: courseForm.modules.map((module) => ({ ...module, title: module.title.trim(), purpose: module.purpose.trim(), lessonIds: [...new Set(module.lessonIds)] })) });
  const lessonPayload = () => ({ ...lessonForm, slides: lessonForm.slides.map((slide) => ({ ...slide, heading: slide.heading.trim(), body: slide.body.trim(), takeaways: slide.takeaways.map((x) => x.trim()).filter(Boolean) })) });
  const persistCourseDraft = async () => {
    const data = coursePayload();
    if (selectedCourse && courseVersion !== null) {
      const result = await updateStudioCourse(selectedCourse, courseVersion, data);
      setCourseVersion(result.content.version);
      return { id: selectedCourse, version: result.content.version };
    }
    const result = await createStudioCourse(data);
    setSelectedCourse(result.course.id); setCourseVersion(result.course.version);
    return { id: result.course.id, version: result.course.version };
  };
  const persistLessonDraft = async () => {
    const data = lessonPayload();
    if (selectedLesson && lessonVersion !== null) {
      const result = await updateStudioLesson(selectedLesson, lessonVersion, data);
      setLessonVersion(result.content.version);
      return { id: selectedLesson, version: result.content.version };
    }
    const result = await createStudioLesson(data);
    setSelectedLesson(result.lesson.id); setLessonVersion(result.lesson.version);
    return { id: result.lesson.id, version: result.lesson.version };
  };
  const lessonReady = Boolean(lessonForm.title.trim() && lessonForm.summary.trim() && lessonForm.objective.trim() && lessonForm.slides.length && lessonForm.slides.every((slide) => slide.heading.trim() && (slide.body.trim() || slide.images.length) && slide.images.every((image) => image.alt.trim())) && lessonForm.exercise.prompt.trim() && lessonForm.exercise.deliverable.trim());
  const selectedModuleLessons = courseForm.modules.flatMap((module) => module.lessonIds).map((id) => lessons.find((lesson) => lesson.id === id)).filter((lesson): lesson is StudioLesson => Boolean(lesson));
  const courseHasLessons = courseForm.modules.some((module) => module.lessonIds.length > 0);
  const courseDetailsReady = Boolean(courseForm.title.trim() && courseForm.summary.trim() && courseForm.audience.trim() && courseForm.outcomes.some((outcome) => outcome.trim()));
  const courseModulesReady = Boolean(courseForm.modules.length && courseForm.modules.every((module) => module.title.trim() && module.purpose.trim() && module.lessonIds.length));
  const courseLessonsPublished = courseHasLessons && selectedModuleLessons.length === courseForm.modules.reduce((total, module) => total + module.lessonIds.length, 0) && selectedModuleLessons.every((lesson) => lesson.status === "PUBLISHED");
  const courseReady = courseDetailsReady && courseModulesReady;
  const saveCourse = async () => {
    setBusy(true); setError(""); setMessage("");
    try { await persistCourseDraft(); setMessage("Course draft saved."); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to save course."); }
    finally { setBusy(false); }
  };
  const saveLesson = async () => {
    setBusy(true); setError(""); setMessage("");
    try { await persistLessonDraft(); setMessage("Lesson draft saved."); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to save lesson."); }
    finally { setBusy(false); }
  };
  const publishLesson = async () => {
    if (!lessonReady || (selectedLessonDoc && selectedLessonDoc.status !== "DRAFT")) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const draft = await persistLessonDraft();
      await publishStudioLesson(draft.id, draft.version);
      if (returnToCourseModuleId) {
        const moduleId = returnToCourseModuleId;
        setCourseForm((previous) => ({
          ...previous,
          modules: previous.modules.map((module) => module.id === moduleId
            ? { ...module, lessonIds: [...new Set([...module.lessonIds, draft.id])] }
            : module),
        }));
        setReturnToCourseModuleId(null);
        setMode("courses");
        setMessage("Lesson published and added to your course module. Save the course draft to keep the updated structure.");
      } else {
        setMessage("Lesson published successfully. It is now available to add to courses and quizzes.");
      }
      resetLesson(); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to publish lesson."); }
    finally { setBusy(false); }
  };
  const publishCourse = async () => {
    if (!courseReady || !courseLessonsPublished || (selectedCourseDoc && selectedCourseDoc.status !== "DRAFT")) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const draft = await persistCourseDraft();
      await publishStudioCourse(draft.id, draft.version);
      setMessage("Course published successfully.");
      resetCourse(); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to publish course."); }
    finally { setBusy(false); }
  };
  const archive = async (kind: "courses" | "lessons", id: string) => {
    if (!window.confirm("Archive this item? It will no longer be offered as published learning content.")) return;
    setBusy(true); setError("");
    try {
      const item = kind === "courses" ? courses.find((course) => course.id === id) : lessons.find((lesson) => lesson.id === id);
      if (!item) throw new Error("Content changed. Refresh before archiving.");
      await archiveStudioContent(kind, id, item.version);
      setMessage("Content archived."); if (kind === "courses") resetCourse(); else resetLesson(); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to archive content."); }
    finally { setBusy(false); }
  };

  const duplicateSelected = async (kind: "courses" | "lessons") => {
    const id = kind === "courses" ? selectedCourse : selectedLesson;
    if (!id) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await duplicateStudioContent(kind, id);
      if (kind === "courses" && result.course) {
        const item = result.course; setSelectedCourse(item.id); setCourseVersion(item.version);
        setCourseForm({ title: item.title, summary: item.summary, audience: item.audience, level: item.level, estimatedMinutes: item.estimatedMinutes, outcomes: item.outcomes, topicIds: item.topicIds, skillIds: item.skillIds, modules: item.modules });
      } else if (kind === "lessons" && result.lesson) {
        const item = result.lesson; setSelectedLesson(item.id); setLessonVersion(item.version);
        setLessonForm({ title: item.title, summary: item.summary, objective: item.objective, estimatedMinutes: item.estimatedMinutes, slides: item.slides, exercise: item.exercise });
      }
      setMessage("A new editable draft copy has been created. The published original remains unchanged.");
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to duplicate content."); }
    finally { setBusy(false); }
  };
  const uploadSlideImage = async (index: number, file?: File) => {
    if (!file) return;
    setUploadingSlideIndex(index); setError(""); setMessage("");
    try {
      const image = await uploadLearnSlideImage(file);
      updateSlide(index, { images: [{ ...image, alt: lessonForm.slides[index]?.images[0]?.alt ?? "", caption: lessonForm.slides[index]?.images[0]?.caption ?? "" }] });
      setMessage("Slide image uploaded.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to upload slide image.");
    } finally { setUploadingSlideIndex(null); }
  };
  const removeSlideImage = (index: number) => {
    // Detaching an image from a draft must not destroy an asset that may be reused by another lesson.
    updateSlide(index, { images: [] });
  };
  const addSlide = () => setLessonForm((p) => ({ ...p, slides: [...p.slides, blankSlide()] }));
  const updateSlide = (index: number, patch: Partial<StudioSlide>) => setLessonForm((p) => ({ ...p, slides: p.slides.map((s, i) => i === index ? { ...s, ...patch } : s) }));
  const moveSlide = (index: number, direction: -1 | 1) => setLessonForm((p) => { const next = [...p.slides], target = index + direction; if (target < 0 || target >= next.length) return p; [next[index], next[target]] = [next[target], next[index]]; return { ...p, slides: next }; });
  const addLink = (index: number) => updateSlide(index, { links: [...lessonForm.slides[index].links, { label: "", targetType: "lesson" }] });
  const updateLink = (slideIndex: number, linkIndex: number, patch: Partial<StudioLink>) => updateSlide(slideIndex, { links: lessonForm.slides[slideIndex].links.map((link, i) => i === linkIndex ? { ...link, ...patch } as StudioLink : link) });

  return <section className="quizare-learn-studio space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">CONTENT MANAGEMENT</p><h2 className="mt-1 font-display text-xl font-semibold text-neutral-950 dark:text-white">Learn Studio</h2><p className="mt-1 max-w-2xl text-xs leading-5 text-neutral-500">Create reusable courses, standalone lessons and slide-based learning content. Drafts are private; published content becomes available to learners.</p></div><button type="button" disabled={busy} onClick={async () => { setBusy(true); setError(""); setMessage(""); try { const result = await importLegacyLearnContent(); setMessage(result.message); await refresh(); } catch (e) { setError(e instanceof Error ? e.message : "Unable to import existing Learn content."); } finally { setBusy(false); } }} className="rounded-lg border border-[var(--quizare-accent-strong)]/40 px-3 py-2 text-xs font-semibold text-[var(--quizare-accent-deep)] disabled:opacity-40 dark:text-[var(--quizare-accent-ink)]">Import existing Learn library</button><button type="button" onClick={() => void refresh()} className="rounded-lg border border-neutral-200 px-3 py-2 text-xs font-semibold dark:border-neutral-700">Refresh</button></div>
    <div className="grid gap-3 sm:grid-cols-3"><div className="rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><p className="text-[11px] text-neutral-500">Courses</p><p className="mt-1 text-xl font-semibold">{courses.length}</p></div><div className="rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><p className="text-[11px] text-neutral-500">Lessons</p><p className="mt-1 text-xl font-semibold">{lessons.length}</p></div><div className="rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]"><p className="text-[11px] text-neutral-500">Standalone lessons</p><p className="mt-1 text-xl font-semibold">{lessons.filter((l) => !allCourseLessons.has(l.id)).length}</p></div></div>
    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</p>}
    {message && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">{message}</p>}
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="space-y-3 rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]">
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-900"><button type="button" onClick={() => setMode("courses")} className={`rounded-md px-2 py-2 text-xs font-semibold ${mode === "courses" ? "bg-white shadow-sm dark:bg-neutral-800" : "text-neutral-500"}`}>Courses</button><button type="button" onClick={() => setMode("lessons")} className={`rounded-md px-2 py-2 text-xs font-semibold ${mode === "lessons" ? "bg-white shadow-sm dark:bg-neutral-800" : "text-neutral-500"}`}>Lessons</button></div>
        <button type="button" onClick={() => mode === "courses" ? resetCourse() : resetLesson()} className="flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--quizare-brand-ink)] px-3 py-2.5 text-xs font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"><Plus className="h-3.5 w-3.5"/>New {mode === "courses" ? "course" : "lesson"}</button>
        {loading ? <p className="p-3 text-xs text-neutral-500">Loading content…</p> : <div className="max-h-[520px] space-y-1 overflow-y-auto">{(mode === "courses" ? courses : lessons).map((item) => <button key={item.id} type="button" onClick={() => mode === "courses" ? editCourse(item as StudioCourse) : editLesson(item as StudioLesson)} className={`w-full rounded-lg border p-3 text-left ${(mode === "courses" ? selectedCourse : selectedLesson) === item.id ? "border-[var(--quizare-accent-strong)] bg-[var(--quizare-accent-ink)]/10" : "border-transparent hover:bg-neutral-50 dark:hover:bg-neutral-900"}`}><span className="block truncate text-xs font-semibold text-neutral-900 dark:text-white">{item.title}</span><span className="mt-1 block text-[10px] text-neutral-500">{item.status} · v{item.version}</span></button>)}{(mode === "courses" ? hasMoreCourses : hasMoreLessons) && <button type="button" disabled={loadingMore} onClick={() => void loadMore()} className="w-full rounded-lg border border-dashed border-neutral-300 px-3 py-2.5 text-[11px] font-semibold text-neutral-600 disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-300">{loadingMore ? "Loading…" : `Load more ${mode}`}</button>}</div>}
      </aside>
      {mode === "courses" ? <div className="space-y-4 rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)] sm:p-5">
        <div className="flex items-center gap-2"><BookOpen className="h-4 w-4 text-[var(--quizare-accent-strong)]"/><h3 className="text-sm font-semibold">{selectedCourseDoc ? "Edit course draft" : "Create a course"}</h3></div>
        {selectedCourseDoc?.status !== "DRAFT" && selectedCourseDoc && <p className="text-xs text-amber-700">Published or archived courses are immutable. Duplicate/version editing can be added without changing the published version.</p>}
        <div className="grid gap-3 sm:grid-cols-2"><label><span className={label}>Course title</span><input className={field} value={courseForm.title} onChange={(e) => setCourseForm((p) => ({...p,title:e.target.value}))}/></label><label><span className={label}>Audience</span><input className={field} value={courseForm.audience} onChange={(e) => setCourseForm((p) => ({...p,audience:e.target.value}))}/></label><label className="sm:col-span-2"><span className={label}>Summary</span><textarea rows={2} className={field} value={courseForm.summary} onChange={(e) => setCourseForm((p) => ({...p,summary:e.target.value}))}/></label><label><span className={label}>Level</span><select className={field} value={courseForm.level} onChange={(e) => setCourseForm((p) => ({...p,level:e.target.value as typeof p.level}))}><option value="introductory">Introductory</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></label><label><span className={label}>Estimated minutes</span><input type="number" min={1} max={2000} className={field} value={courseForm.estimatedMinutes} onChange={(e) => setCourseForm((p) => ({...p,estimatedMinutes:Number(e.target.value)}))}/></label><label className="sm:col-span-2"><span className={label}>Learning outcomes (one per line)</span><textarea rows={3} className={field} value={courseForm.outcomes.join("\n")} onChange={(e) => setCourseForm((p) => ({...p,outcomes:e.target.value.split("\n")}))}/></label></div>
        <div className="rounded-lg border border-neutral-200 p-3 dark:border-neutral-700"><div className="flex items-center justify-between gap-2"><div><p className="text-xs font-semibold">Course structure</p><p className="mt-1 text-[10px] text-neutral-500">Lessons are reusable: a lesson can belong to multiple courses or remain standalone.</p></div><button type="button" onClick={() => setCourseForm((p) => ({...p,modules:[...p.modules,{id:crypto.randomUUID(),title:"New module",purpose:"",lessonIds:[]}]}))} className="rounded-lg border px-2.5 py-1.5 text-[10px] font-semibold dark:border-neutral-700">Add module</button></div>
          {courseForm.modules.map((module, mi) => <div key={module.id ?? mi} className="mt-3 rounded-lg bg-neutral-50 p-3 dark:bg-neutral-900"><div className="mb-2 flex items-center justify-between gap-2"><span className="text-[10px] font-semibold uppercase tracking-wide text-neutral-500">Module {mi + 1}</span><div className="flex items-center gap-1"><button type="button" aria-label={`Move module ${mi + 1} up`} disabled={mi === 0} onClick={() => setCourseForm((p) => { const modules = [...p.modules]; [modules[mi - 1], modules[mi]] = [modules[mi], modules[mi - 1]]; return { ...p, modules }; })} className="rounded border p-1.5 disabled:opacity-30 dark:border-neutral-700"><ArrowUp className="h-3 w-3"/></button><button type="button" aria-label={`Move module ${mi + 1} down`} disabled={mi === courseForm.modules.length - 1} onClick={() => setCourseForm((p) => { const modules = [...p.modules]; [modules[mi], modules[mi + 1]] = [modules[mi + 1], modules[mi]]; return { ...p, modules }; })} className="rounded border p-1.5 disabled:opacity-30 dark:border-neutral-700"><ArrowDown className="h-3 w-3"/></button></div></div><input className={field} value={module.title} placeholder="Module title" onChange={(e) => setCourseForm((p) => ({...p,modules:p.modules.map((m,i)=>i===mi?{...m,title:e.target.value}:m)}))}/><input className={field+" mt-2"} value={module.purpose} placeholder="What this module covers" onChange={(e) => setCourseForm((p) => ({...p,modules:p.modules.map((m,i)=>i===mi?{...m,purpose:e.target.value}:m)}))}/><div className="mt-2 rounded-lg border border-dashed border-neutral-200 p-2 dark:border-neutral-700"><p className="mb-2 text-[10px] font-semibold text-neutral-600 dark:text-neutral-300">{module.lessonIds.length} lesson{module.lessonIds.length===1?"":"s"} selected in this module</p>{module.lessonIds.length===0 && <p className="mb-2 text-[10px] leading-4 text-amber-700 dark:text-amber-300">No lesson has been added to this module yet. Select an existing lesson below, or create one from the Lessons tab.</p>}{lessons.filter((l)=>l.status==="PUBLISHED"||l.status==="DRAFT").length ? <div className="grid gap-1 sm:grid-cols-2">{lessons.filter((l)=>l.status==="PUBLISHED"||l.status==="DRAFT").map((lesson)=><label key={lesson.id} className="flex min-w-0 items-start gap-2 rounded-md p-1.5 text-[10px]"><input type="checkbox" checked={module.lessonIds.includes(lesson.id)} onChange={(e)=>setCourseForm((p)=>({...p,modules:p.modules.map((m,i)=>i===mi?{...m,lessonIds:e.target.checked?[...new Set([...m.lessonIds,lesson.id])]:m.lessonIds.filter((id)=>id!==lesson.id)}:m)}))}/><span className="min-w-0">{lesson.title} <span className="text-neutral-400">({lesson.status})</span></span></label>)}</div> : <div className="text-[10px] leading-4 text-neutral-500">No lessons have been created yet. This module needs at least one published lesson before its course can be published. <button type="button" onClick={()=>{resetLesson();setMode("lessons");}} className="ml-1 font-semibold text-[var(--quizare-accent-deep)] underline dark:text-[var(--quizare-accent-ink)]">Create your first lesson</button></div>}{module.lessonIds.length > 0 && <ol aria-label={`Lesson order for module ${mi + 1}`} className="mt-2 space-y-1">{module.lessonIds.map((lessonId, lessonIndex) => { const orderedLesson = lessons.find((item) => item.id === lessonId); return <li key={lessonId} className="flex items-center gap-2 rounded-md border border-neutral-200 bg-white px-2 py-1.5 text-[10px] dark:border-neutral-700 dark:bg-neutral-950"><span className="min-w-0 flex-1 truncate">{lessonIndex + 1}. {orderedLesson?.title ?? "Unavailable lesson"}</span><button type="button" aria-label={`Move lesson ${lessonIndex + 1} up in module ${mi + 1}`} disabled={lessonIndex === 0} onClick={() => setCourseForm((p) => ({ ...p, modules: p.modules.map((current, moduleIndex) => { if (moduleIndex !== mi) return current; const lessonIds = [...current.lessonIds]; [lessonIds[lessonIndex - 1], lessonIds[lessonIndex]] = [lessonIds[lessonIndex], lessonIds[lessonIndex - 1]]; return { ...current, lessonIds }; }) }))} className="rounded border p-1 disabled:opacity-30 dark:border-neutral-700"><ArrowUp className="h-3 w-3"/></button><button type="button" aria-label={`Move lesson ${lessonIndex + 1} down in module ${mi + 1}`} disabled={lessonIndex === module.lessonIds.length - 1} onClick={() => setCourseForm((p) => ({ ...p, modules: p.modules.map((current, moduleIndex) => { if (moduleIndex !== mi) return current; const lessonIds = [...current.lessonIds]; [lessonIds[lessonIndex], lessonIds[lessonIndex + 1]] = [lessonIds[lessonIndex + 1], lessonIds[lessonIndex]]; return { ...current, lessonIds }; }) }))} className="rounded border p-1 disabled:opacity-30 dark:border-neutral-700"><ArrowDown className="h-3 w-3"/></button></li>; })}</ol>}{module.lessonIds.length>0 && selectedModuleLessons.some((lesson)=>lesson.status!=="PUBLISHED") && <p className="mt-2 text-[10px] text-amber-700">Publish the selected draft lesson{selectedModuleLessons.filter((lesson)=>lesson.status!=="PUBLISHED").length===1?"":"s"} before publishing this course.</p>}</div><button type="button" onClick={() => { setReturnToCourseModuleId(module.id ?? null); resetLesson(); setMode("lessons"); }} className="mt-2 rounded-lg border border-dashed border-[var(--quizare-accent-strong)]/50 px-2.5 py-2 text-[10px] font-semibold text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">+ Create lesson for this module</button><button type="button" onClick={()=>setCourseForm((p)=>({...p,modules:p.modules.filter((_,i)=>i!==mi)}))} className="mt-2 text-[10px] text-red-600">Remove module</button></div>)}
          {!courseForm.modules.length && <p className="mt-3 text-[11px] text-neutral-500">No modules yet. You can save the course as a draft, then add modules after creating lessons.</p>}
        </div>
        <p className="text-[10px] leading-4 text-neutral-500">{!courseDetailsReady ? "Complete the course title, summary, audience and at least one learning outcome." : !courseForm.modules.length ? "Add a module, then select at least one lesson inside it." : !courseModulesReady ? "Every module needs a title, a purpose and at least one selected lesson." : !courseLessonsPublished ? "Every selected lesson must already be published. Open draft lessons in the Lessons tab and publish them first." : "Everything is ready. Publishing will save your latest course structure automatically."}</p><div className="flex flex-wrap justify-between gap-2"><button type="button" disabled={!selectedCourse || busy} onClick={()=>void archive("courses",selectedCourse)} className="rounded-lg border border-neutral-200 px-3 py-2 text-xs text-neutral-600 disabled:opacity-40"><Archive className="mr-1 inline h-3 w-3"/>Archive</button>{selectedCourseDoc && <button type="button" disabled={busy} onClick={async()=>{const reason=window.prompt("Why are you deleting this course? (minimum 8 characters)");if(!reason||reason.trim().length<8)return;try{await softDeleteAdminContent("courses",selectedCourse,reason.trim());setMessage("Course moved to Recently Deleted.");resetCourse();await refresh();}catch(e){setError(e instanceof Error?e.message:"Unable to delete course.");}}} className="rounded-lg border border-red-200 px-3 py-2 text-xs text-red-700 disabled:opacity-40"><Trash2 className="mr-1 inline h-3 w-3"/>Delete</button>}<div className="flex gap-2">{selectedCourseDoc && selectedCourseDoc.status !== "DRAFT" && <button type="button" disabled={busy} onClick={()=>void duplicateSelected("courses")} className="rounded-lg border px-3 py-2 text-xs font-semibold dark:border-neutral-700">Create draft copy</button>}<button type="button" disabled={busy || Boolean(selectedCourseDoc && selectedCourseDoc.status !== "DRAFT")} onClick={()=>void saveCourse()} className="rounded-lg border px-4 py-2 text-xs font-semibold dark:border-neutral-700"><Save className="mr-1 inline h-3 w-3"/>{busy?"Saving…":"Save draft"}</button><button type="button" disabled={busy||!courseReady||!courseLessonsPublished||Boolean(selectedCourseDoc && selectedCourseDoc.status!=="DRAFT")} onClick={()=>void publishCourse()} className="rounded-lg bg-[var(--quizare-brand-ink)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"><Send className="mr-1 inline h-3 w-3"/>Publish</button></div></div>
      </div> : <div className="space-y-4 rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)] sm:p-5">
        <div className="flex items-center gap-2"><Layers3 className="h-4 w-4 text-[var(--quizare-accent-strong)]"/><h3 className="text-sm font-semibold">{selectedLessonDoc ? "Edit lesson draft" : "Create a lesson"}</h3></div>
        <p className="text-[11px] leading-5 text-neutral-500">Lessons are independent content units. They can stand alone, appear in several courses, or be linked to quizzes without being assigned to a course.</p>
        <div className="grid gap-3 sm:grid-cols-2"><label><span className={label}>Lesson title</span><input className={field} value={lessonForm.title} onChange={(e)=>setLessonForm((p)=>({...p,title:e.target.value}))}/></label><label><span className={label}>Estimated minutes</span><input type="number" min={1} max={600} className={field} value={lessonForm.estimatedMinutes} onChange={(e)=>setLessonForm((p)=>({...p,estimatedMinutes:Number(e.target.value)}))}/></label><label className="sm:col-span-2"><span className={label}>Summary</span><textarea rows={2} className={field} value={lessonForm.summary} onChange={(e)=>setLessonForm((p)=>({...p,summary:e.target.value}))}/></label><label className="sm:col-span-2"><span className={label}>Learning objective</span><input className={field} value={lessonForm.objective} onChange={(e)=>setLessonForm((p)=>({...p,objective:e.target.value}))}/></label></div>
        <div className="space-y-3"><div className="flex items-center justify-between"><h4 className="text-xs font-semibold">Slides ({lessonForm.slides.length})</h4><button type="button" onClick={addSlide} className="rounded-lg border px-3 py-1.5 text-[10px] font-semibold dark:border-neutral-700"><Plus className="mr-1 inline h-3 w-3"/>Add slide</button></div>
          {lessonForm.slides.map((slide, index)=><article key={slide.id ?? index} className="space-y-3 rounded-xl border border-neutral-200 p-3 dark:border-neutral-700"><div className="flex items-center justify-between"><p className="text-[11px] font-semibold">Slide {index+1}</p><div className="flex gap-1"><button type="button" onClick={()=>moveSlide(index,-1)} disabled={!index} className="rounded border p-1 disabled:opacity-30 dark:border-neutral-700"><ArrowUp className="h-3 w-3"/></button><button type="button" onClick={()=>moveSlide(index,1)} disabled={index===lessonForm.slides.length-1} className="rounded border p-1 disabled:opacity-30 dark:border-neutral-700"><ArrowDown className="h-3 w-3"/></button><button type="button" onClick={()=>setLessonForm((p)=>({...p,slides:p.slides.filter((_,i)=>i!==index)}))} disabled={lessonForm.slides.length===1} className="rounded border p-1 text-red-600 disabled:opacity-30 dark:border-neutral-700"><Trash2 className="h-3 w-3"/></button></div></div>
            <label><span className={label}>Slide heading</span><input className={field} value={slide.heading} onChange={(e)=>updateSlide(index,{heading:e.target.value})}/></label><label><span className={label}>Slide content</span><textarea rows={5} className={field} value={slide.body} onChange={(e)=>updateSlide(index,{body:e.target.value})}/></label><label><span className={label}>Key takeaways (one per line)</span><textarea rows={2} className={field} value={slide.takeaways.join("\n")} onChange={(e)=>updateSlide(index,{takeaways:e.target.value.split("\n")})}/></label>
            <div className="space-y-2 rounded-lg border border-neutral-200 p-3 dark:border-neutral-700">
              <div className="flex items-center justify-between gap-2"><span className={label + " mb-0"}>Slide image</span><span className="text-[10px] text-neutral-500">JPEG · PNG · WebP · GIF · up to 10 MB</span></div>
              {slide.images[0]?.url ? <div className="flex items-center gap-3"><img src={slide.images[0].url} alt={slide.images[0].alt || "Slide image preview"} className="h-20 w-28 rounded-lg border border-neutral-200 object-cover dark:border-neutral-700"/><div className="min-w-0 flex-1"><p className="truncate text-[11px] font-semibold">{slide.images[0].storagePath?.split("/").pop() || "Uploaded image"}</p><p className="text-[10px] text-emerald-700 dark:text-emerald-400">Uploaded to QUIZARE storage</p></div><button type="button" onClick={()=>void removeSlideImage(index)} className="rounded-lg border p-2 text-red-600 dark:border-neutral-700" aria-label="Remove slide image"><X className="h-3.5 w-3.5"/></button></div> : <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-neutral-300 px-3 py-5 text-xs font-semibold text-neutral-600 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-900"><ImagePlus className="h-4 w-4"/>{uploadingSlideIndex === index ? "Uploading image…" : "Choose image from device"}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only" disabled={busy || uploadingSlideIndex !== null} onChange={(e)=>{const file=e.target.files?.[0];void uploadSlideImage(index,file);e.currentTarget.value="";}}/></label>}
              <label><span className={label}>Image alt text</span><input className={field} value={slide.images[0]?.alt??""} onChange={(e)=>updateSlide(index,{images:slide.images.length?[{...slide.images[0],alt:e.target.value}]:[]})}/></label>
            </div>
            <div className="rounded-lg bg-neutral-50 p-3 dark:bg-neutral-900"><div className="flex items-center justify-between"><p className="text-[11px] font-semibold"><Link2 className="mr-1 inline h-3 w-3"/>Slide links / teleport destinations</p><button type="button" onClick={()=>addLink(index)} className="text-[10px] font-semibold text-[var(--quizare-accent-text)]">Add link</button></div>
              {slide.links.map((link, li)=><div key={link.id??li} className="mt-2 grid gap-2 sm:grid-cols-2"><input className={field} placeholder="Link label" value={link.label} onChange={(e)=>updateLink(index,li,{label:e.target.value})}/><select className={field} value={link.targetType} onChange={(e)=>updateLink(index,li,{targetType:e.target.value as StudioLink["targetType"],courseId:undefined,lessonId:undefined,slideId:undefined,url:undefined})}><option value="course">Open course</option><option value="lesson">Open lesson</option><option value="slide">Open slide</option><option value="external">External HTTPS resource</option></select>
                {link.targetType==="course"&&<select className={field+" sm:col-span-2"} value={link.courseId??""} onChange={(e)=>updateLink(index,li,{courseId:e.target.value})}><option value="">Choose a course</option>{courses.filter(c=>c.status==="PUBLISHED").map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select>}
                {(link.targetType==="lesson"||link.targetType==="slide")&&<select className={field+" sm:col-span-2"} value={link.lessonId??""} onChange={(e)=>updateLink(index,li,{lessonId:e.target.value,slideId:undefined})}><option value="">Choose a lesson</option>{lessons.filter(l=>l.status==="PUBLISHED").map(l=><option key={l.id} value={l.id}>{l.title}</option>)}</select>}
                {link.targetType==="slide"&&<select className={field+" sm:col-span-2"} value={link.slideId??""} onChange={(e)=>updateLink(index,li,{slideId:e.target.value})}><option value="">Choose a slide</option>{lessons.find(l=>l.id===link.lessonId)?.slides.map((s,i)=><option key={s.id} value={s.id}>Slide {i+1}: {s.heading}</option>)}</select>}
                {link.targetType==="external"&&<input className={field+" sm:col-span-2"} placeholder="https://…" value={link.url??""} onChange={(e)=>updateLink(index,li,{url:e.target.value})}/>}
                <button type="button" onClick={()=>updateSlide(index,{links:slide.links.filter((_,i)=>i!==li)})} className="text-left text-[10px] text-red-600">Remove link</button>
              </div>)}
              <p className="mt-2 text-[10px] leading-4 text-neutral-500">Internal links can point to unrelated published content. The learner's return position is preserved when teleport navigation is opened.</p>
            </div>
          </article>)}
        </div>
        <div className="grid gap-3 sm:grid-cols-2"><label><span className={label}>Lesson exercise / prompt</span><textarea rows={3} className={field} value={lessonForm.exercise.prompt} onChange={(e)=>setLessonForm((p)=>({...p,exercise:{...p.exercise,prompt:e.target.value}}))}/></label><label><span className={label}>Expected deliverable</span><textarea rows={3} className={field} value={lessonForm.exercise.deliverable} onChange={(e)=>setLessonForm((p)=>({...p,exercise:{...p.exercise,deliverable:e.target.value}}))}/></label></div>
        <p className="text-[10px] leading-4 text-neutral-500">{!lessonReady ? "Complete the lesson title, summary, objective, slide heading and content, plus the exercise prompt and expected deliverable. You can publish directly; a separate Save draft step is not required." : "Lesson is ready to publish. Publishing will save your latest edits automatically."}</p><div className="flex flex-wrap justify-between gap-2"><button type="button" disabled={!selectedLesson||busy} onClick={()=>void archive("lessons",selectedLesson)} className="rounded-lg border border-neutral-200 px-3 py-2 text-xs text-neutral-600 disabled:opacity-40"><Archive className="mr-1 inline h-3 w-3"/>Archive</button>{selectedLessonDoc && <button type="button" disabled={busy} onClick={async()=>{const reason=window.prompt("Why are you deleting this lesson? (minimum 8 characters)");if(!reason||reason.trim().length<8)return;try{await softDeleteAdminContent("lessons",selectedLesson,reason.trim());setMessage("Lesson moved to Recently Deleted.");resetLesson();await refresh();}catch(e){setError(e instanceof Error?e.message:"Unable to delete lesson.");}}} className="rounded-lg border border-red-200 px-3 py-2 text-xs text-red-700 disabled:opacity-40"><Trash2 className="mr-1 inline h-3 w-3"/>Delete</button>}<div className="flex gap-2">{selectedLessonDoc && selectedLessonDoc.status !== "DRAFT" && <button type="button" disabled={busy} onClick={()=>void duplicateSelected("lessons")} className="rounded-lg border px-3 py-2 text-xs font-semibold dark:border-neutral-700">Create draft copy</button>}<button type="button" disabled={busy || Boolean(selectedLessonDoc && selectedLessonDoc.status !== "DRAFT")} onClick={()=>void saveLesson()} className="rounded-lg border px-4 py-2 text-xs font-semibold dark:border-neutral-700"><Save className="mr-1 inline h-3 w-3"/>{busy?"Saving…":"Save draft"}</button><button type="button" disabled={busy||!lessonReady||Boolean(selectedLessonDoc && selectedLessonDoc.status!=="DRAFT")} onClick={()=>void publishLesson()} className="rounded-lg bg-[var(--quizare-brand-ink)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"><Send className="mr-1 inline h-3 w-3"/>Publish</button></div></div>
      </div>}
    </div>
  </section>;
};
