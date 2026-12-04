import React, { useCallback, useEffect, useMemo, useState } from "react";
import { EditorialWorkspace } from "./EditorialWorkspace";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  GraduationCap,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
} from "lucide-react";
import { useQuizare } from "../../services/QuizareContext";
import {
  completeLearningLesson,
  fetchLearningLessonFeedback,
  fetchLearningRecommendations,
  fetchLearningCatalog,
  fetchLearningCourse,
  saveLearningLessonSlide,
  startLearningLesson,
  submitLearningLessonFeedback,
  type LearningFeedbackInput,
  type LearningRecommendation,
  type LearningCatalog,
  type LearningCourseDetail,
  type LearningCourseModule,
  type LearningLesson,
} from "../../services/upshiftApi";

type CourseResponse = {
  schemaVersion: number;
  course: LearningCourseDetail;
  modules: LearningCourseModule[];
};
type Screen = "library" | "course" | "reader" | "editorial";
type LessonSlide =
  | { kind: "content"; heading: string; body: string; takeaways: string[] }
  | { kind: "practice"; heading: string; body: string; deliverable: string };

const statusLabel = (status: LearningLesson["progress"]) => {
  if (status === "completed") return "Completed";
  if (status === "in_progress") return "In progress";
  return "Not started";
};

const progressForModules = (modules: LearningCourseModule[]) => {
  const lessons = modules.flatMap((module) => module.lessons);
  const completedLessons = lessons.filter((lesson) => lesson.progress === "completed").length;
  const inProgressLessons = lessons.filter((lesson) => lesson.progress === "in_progress").length;
  return {
    totalLessons: lessons.length,
    completedLessons,
    inProgressLessons,
    percentComplete: lessons.length ? Math.round((completedLessons / lessons.length) * 100) : 0,
    nextLessonId: lessons.find((lesson) => lesson.progress !== "completed")?.id ?? null,
  };
};

export const LearnView: React.FC = () => {
  const { currentUser, authReady, setAuthModalOpen } = useQuizare();
  const [catalog, setCatalog] = useState<LearningCatalog | null>(null);
  const [recommendations, setRecommendations] = useState<LearningRecommendation[]>([]);
  const [courseResponse, setCourseResponse] = useState<CourseResponse | null>(null);
  const [screen, setScreen] = useState<Screen>("library");
  const [activeCourseId, setActiveCourseId] = useState("");
  const [activeLessonId, setActiveLessonId] = useState("");
  const [slideIndex, setSlideIndex] = useState(0);
  const [lessonIntroOpen, setLessonIntroOpen] = useState(false);
  const [feedbackLessonId, setFeedbackLessonId] = useState("");
  const [feedbackRating, setFeedbackRating] = useState<1 | 2 | 3 | 4 | 5>(5);
  const [feedbackUsefulness, setFeedbackUsefulness] = useState<LearningFeedbackInput["usefulness"]>("very_useful");
  const [feedbackConfidence, setFeedbackConfidence] = useState<LearningFeedbackInput["confidenceChange"]>("more_confident");
  const [feedbackNextNeed, setFeedbackNextNeed] = useState<LearningFeedbackInput["nextNeed"]>("no_follow_up");
  const [feedbackComment, setFeedbackComment] = useState("");
  const [feedbackSaving, setFeedbackSaving] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [courseLoading, setCourseLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const nextCatalog = await fetchLearningCatalog();
      const nextRecommendations = await fetchLearningRecommendations().catch(() => []);
      setCatalog(nextCatalog);
      setRecommendations(nextRecommendations);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Your learning library could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setCatalog(null);
    setRecommendations([]);
    setCourseResponse(null);
    setScreen("library");
    if (currentUser) void loadCatalog();
    else setLoading(false);
  }, [currentUser, loadCatalog]);

  // Keep the lesson introduction genuinely modal for keyboard and assistive-
  // technology users. The learner must explicitly choose Start lesson.
  useEffect(() => {
    if (!lessonIntroOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        // Do not silently abandon the required lesson-start confirmation.
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      if (event.key !== "Tab") return;
      const dialog = document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
      if (!dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )).filter((element) => element.getAttribute("aria-hidden") !== "true");
      if (!focusable.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("keydown", handleKeyDown, true);
      document.body.style.overflow = previousOverflow;
    };
  }, [lessonIntroOpen]);

  const courseLessons = useMemo(
    () => courseResponse?.modules.flatMap((module) => module.lessons) ?? [],
    [courseResponse],
  );

  const activeLesson = useMemo(
    () => courseLessons.find((lesson) => lesson.id === activeLessonId) ?? null,
    [courseLessons, activeLessonId],
  );

  const slides = useMemo<LessonSlide[]>(() => {
    if (!activeLesson) return [];
    return [
      ...activeLesson.sections.map((section) => ({
        kind: "content" as const,
        heading: section.heading,
        body: section.body,
        takeaways: section.takeaways,
      })),
      {
        kind: "practice" as const,
        heading: "Put it into practice",
        body: activeLesson.exercise.prompt,
        deliverable: activeLesson.exercise.deliverable,
      },
    ];
  }, [activeLesson]);

  const activeSlide = slides[slideIndex];
  const activeLessonNumber = Math.max(1, courseLessons.findIndex((lesson) => lesson.id === activeLessonId) + 1);

  const applyLessonUpdate = (updated: LearningLesson) => {
    setCourseResponse((previous) => {
      if (!previous) return previous;
      const modules = previous.modules.map((module) => ({
        ...module,
        lessons: module.lessons.map((lesson) => lesson.id === updated.id ? updated : lesson),
      }));
      return {
        ...previous,
        modules,
        course: { ...previous.course, progress: progressForModules(modules) },
      };
    });
    setCatalog((previous) => {
      if (!previous) return previous;
      const allLessons = courseResponse?.modules.flatMap((module) => module.lessons) ?? [];
      const lessons = allLessons.map((lesson) => lesson.id === updated.id ? updated : lesson);
      const completedLessons = lessons.filter((lesson) => lesson.progress === "completed").length;
      const inProgressLessons = lessons.filter((lesson) => lesson.progress === "in_progress").length;
      const totalLessons = lessons.length;
      return {
        ...previous,
        courses: previous.courses.map((course) => course.id !== activeCourseId ? course : ({
          ...course,
          progress: {
            totalLessons,
            completedLessons,
            inProgressLessons,
            percentComplete: totalLessons ? Math.round((completedLessons / totalLessons) * 100) : 0,
            nextLessonId: lessons.find((lesson) => lesson.progress !== "completed")?.id ?? null,
          },
        })),
        summary: {
          ...previous.summary,
          completedLessons: previous.courses.reduce((count, course) => count + (
            course.id === activeCourseId ? completedLessons : course.progress.completedLessons
          ), 0),
        },
      };
    });
  };

  const openCourse = async (courseId: string) => {
    setActiveCourseId(courseId);
    setCourseLoading(true);
    setCourseResponse(null);
    setError("");
    setScreen("course");
    window.scrollTo({ top: 0, behavior: "instant" });
    try {
      setCourseResponse(await fetchLearningCourse(courseId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "This course could not be opened.");
      setScreen("library");
    } finally {
      setCourseLoading(false);
    }
  };

  const openLesson = async (lesson: LearningLesson) => {
    setSaving(true);
    setError("");
    try {
      const readyLesson = lesson.progress === "not_started"
        ? await startLearningLesson(lesson.id)
        : lesson;
      if (readyLesson !== lesson) applyLessonUpdate(readyLesson);
      setActiveLessonId(lesson.id);
      setSlideIndex(readyLesson.currentSlideIndex ?? 0);
      setLessonIntroOpen(true);
      setScreen("reader");
      window.scrollTo({ top: 0, behavior: "instant" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "The lesson could not be opened.");
    } finally {
      setSaving(false);
    }
  };

  const changeSlide = async (nextIndex: number) => {
    if (!activeLesson || saving || nextIndex < 0 || nextIndex >= slides.length || nextIndex === slideIndex) return;
    setSaving(true);
    setError("");
    try {
      const updated = await saveLearningLessonSlide(activeLesson.id, nextIndex);
      applyLessonUpdate(updated);
      setSlideIndex(updated.currentSlideIndex);
    } catch (err) {
      // A response can be lost after the server has committed the slide. Re-read
      // the authoritative course state before telling the learner it failed.
      try {
        const refreshed = await fetchLearningCourse(activeCourseId);
        setCourseResponse(refreshed);
        const serverLesson = refreshed.modules.flatMap((module) => module.lessons)
          .find((lesson) => lesson.id === activeLesson.id);
        if (serverLesson && serverLesson.currentSlideIndex === nextIndex) {
          setSlideIndex(serverLesson.currentSlideIndex);
          setError("Your progress was saved. The confirmation was delayed, so we refreshed your lesson.");
        } else {
          setError(err instanceof Error ? err.message : "Your slide progress could not be saved. Your previous position is still available.");
        }
      } catch {
        setError(err instanceof Error ? err.message : "Your slide progress could not be confirmed. Your last confirmed position is still available.");
      }
    } finally {
      setSaving(false);
    }
  };

  const completeCurrentLesson = async () => {
    if (!activeLesson || saving) return;
    setSaving(true);
    setError("");
    try {
      const updated = await completeLearningLesson(activeLesson.id);
      applyLessonUpdate(updated);

      const currentIndex = courseLessons.findIndex((lesson) => lesson.id === activeLesson.id);
      const nextLesson = currentIndex >= 0 ? courseLessons[currentIndex + 1] : undefined;

      if (nextLesson) {
        try {
          // The backend independently checks the prerequisite completion before allowing this start.
          // Always ask the server for the next lesson after the prerequisite completes.
          // This also restores full lesson content for legacy in-progress records that were previously visible.
          const readyNextLesson = await startLearningLesson(nextLesson.id);
          applyLessonUpdate(readyNextLesson);
          setActiveLessonId(readyNextLesson.id);
          setSlideIndex(readyNextLesson.currentSlideIndex ?? 0);
          setLessonIntroOpen(true);
          setScreen("reader");
          window.scrollTo({ top: 0, behavior: "instant" });
          void loadCatalog();
        } catch {
          setLessonIntroOpen(false);
          setScreen("course");
          setError("Your lesson is complete, but the next lesson could not be opened. You can continue from the course overview.");
          void fetchLearningCourse(activeCourseId).then(setCourseResponse).catch(() => {});
          void loadCatalog();
        }
      } else {
        setLessonIntroOpen(false);
        setScreen("course");
        window.scrollTo({ top: 0, behavior: "instant" });
        void loadCatalog();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Your lesson could not be completed.");
    } finally {
      setSaving(false);
    }
  };

  const openLessonFeedback = async (lessonId: string) => {
    setFeedbackLessonId(lessonId);
    setFeedbackMessage("");
    setFeedbackSaving(true);
    try {
      const existing = await fetchLearningLessonFeedback(lessonId);
      if (existing) {
        setFeedbackRating(existing.rating);
        setFeedbackUsefulness(existing.usefulness);
        setFeedbackConfidence(existing.confidenceChange);
        setFeedbackNextNeed(existing.nextNeed);
        setFeedbackComment(existing.comment);
      } else {
        setFeedbackRating(5);
        setFeedbackUsefulness("very_useful");
        setFeedbackConfidence("more_confident");
        setFeedbackNextNeed("no_follow_up");
        setFeedbackComment("");
      }
    } catch (err) {
      setFeedbackMessage(err instanceof Error ? err.message : "Feedback could not be loaded.");
    } finally {
      setFeedbackSaving(false);
    }
  };

  const saveLessonFeedback = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!feedbackLessonId || feedbackSaving) return;
    setFeedbackSaving(true);
    setFeedbackMessage("");
    try {
      await submitLearningLessonFeedback(feedbackLessonId, {
        rating: feedbackRating,
        usefulness: feedbackUsefulness,
        confidenceChange: feedbackConfidence,
        nextNeed: feedbackNextNeed,
        comment: feedbackComment,
      });
      setFeedbackMessage("Thank you. Your feedback is saved privately and will help improve this lesson.");
      setFeedbackLessonId("");
    } catch (err) {
      setFeedbackMessage(err instanceof Error ? err.message : "Your feedback could not be saved.");
    } finally {
      setFeedbackSaving(false);
    }
  };

  const continueCourse = () => {
    if (!courseResponse) return;
    const lessons = courseResponse.modules.flatMap((module) => module.lessons);
    const next = lessons.find((lesson) => lesson.progress !== "completed") ?? lessons[0];
    if (next) void openLesson(next);
  };

  // Firebase restores the persisted session asynchronously. Do not interpret
  // the initial null user as a signed-out visitor until authReady is true.
  if (!authReady) {
    return (
      <main
        role="status"
        aria-live="polite"
        aria-busy="true"
        className="mx-auto w-full max-w-[1180px] px-4 pb-12 pt-8 sm:px-6 sm:pt-10"
      >
        <header className="max-w-3xl">
          <p className="type-eyebrow text-[#9A672F] dark:text-[#F3B76B]">UPSHIFT · LEARN</p>
          <div className="mt-3 h-8 w-3/4 max-w-[360px] animate-pulse rounded-lg bg-neutral-200 dark:bg-white/10" />
          <div className="mt-3 h-4 w-full max-w-[520px] animate-pulse rounded bg-neutral-100 dark:bg-white/5" />
          <div className="mt-2 h-4 w-2/3 max-w-[360px] animate-pulse rounded bg-neutral-100 dark:bg-white/5" />
        </header>
        <section className="mt-8 overflow-hidden rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-[#111713] sm:p-6">
          <div className="h-1.5 animate-pulse rounded-full bg-neutral-100 dark:bg-white/10" />
          <div className="mt-5 h-5 w-28 animate-pulse rounded-full bg-neutral-100 dark:bg-white/10" />
          <div className="mt-5 h-6 w-4/5 animate-pulse rounded bg-neutral-100 dark:bg-white/10" />
          <div className="mt-3 h-4 w-full animate-pulse rounded bg-neutral-100 dark:bg-white/5" />
          <div className="mt-2 h-4 w-3/4 animate-pulse rounded bg-neutral-100 dark:bg-white/5" />
          <div className="mt-8 h-2 animate-pulse rounded-full bg-neutral-100 dark:bg-white/10" />
          <div className="mt-5 h-11 animate-pulse rounded-xl bg-neutral-100 dark:bg-white/10" />
        </section>
        <span className="sr-only">Restoring your session and preparing your learning library…</span>
      </main>
    );
  }

  if (!currentUser) {
    return (
      <main className="mx-auto w-full max-w-[1180px] px-4 py-8 sm:px-6 sm:py-10">
        <header className="max-w-3xl">
          <p className="type-eyebrow text-[#9A672F] dark:text-[#F3B76B]">UPSHIFT · LEARN</p>
          <h1 className="mt-3 type-page-title text-[#172D29] dark:text-white">Learn what moves your work forward.</h1>
          <p className="mt-3 text-sm leading-6 text-neutral-600 dark:text-neutral-400">Short, practical courses connected to real professional work.</p>
        </header>
        <section className="mt-8 rounded-2xl border border-neutral-200 bg-white p-6 dark:border-white/10 dark:bg-[#111713]">
          <LockKeyhole className="h-5 w-5 text-[#9A672F] dark:text-[#F3B76B]" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-[#172D29] dark:text-white">Sign in to save your learning progress</h2>
          <p className="mt-2 text-sm leading-6 text-neutral-600 dark:text-neutral-400">Your course and slide progress is private to your account and will be there when you return.</p>
          <button type="button" onClick={() => setAuthModalOpen(true)} className="mt-5 min-h-11 rounded-xl bg-[#172D29] px-4 py-2.5 text-sm font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Sign in</button>
        </section>
      </main>
    );
  }

  if (screen === "editorial") {
    return <EditorialWorkspace onBack={() => { setScreen("library"); void loadCatalog(); }} />;
  }

  return (
    <main className="mx-auto w-full max-w-[1180px] px-4 pb-28 pt-6 sm:px-6 sm:pb-12 sm:pt-10">
      {error && (
        <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-300/70 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-400/20 dark:bg-rose-950/20 dark:text-rose-200">
          <span>{error}</span>
          <button type="button" onClick={() => screen === "library" ? void loadCatalog() : activeCourseId ? void openCourse(activeCourseId) : void loadCatalog()} className="inline-flex items-center gap-1.5 font-semibold"><RefreshCw className="h-3.5 w-3.5" /> Retry</button>
        </div>
      )}

      {screen === "library" && (
        <>
          <header className="max-w-3xl">
            <p className="type-eyebrow text-[#9A672F] dark:text-[#F3B76B]">UPSHIFT · LEARN</p>
            <h1 className="mt-2 type-page-title text-[#172D29] dark:text-white">Your learning library.</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-600 dark:text-neutral-400">Practical courses to help you build capability and move meaningful work forward.</p>
            {currentUser && (
              <button type="button" onClick={() => setScreen("editorial")} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#172D29] transition hover:bg-neutral-50 dark:border-white/10 dark:bg-[#111713] dark:text-white dark:hover:bg-white/5">
                <BookOpen className="h-4 w-4" /> Editorial workspace
              </button>
            )}
          </header>

          {loading ? (
            <div className="mt-8 flex min-h-48 items-center justify-center gap-2 text-sm text-neutral-500">
              <LoaderCircle className="h-4 w-4 animate-spin" /> Loading your learning library…
            </div>
          ) : catalog?.courses.length ? (
            <>
            {recommendations.length > 0 && (
              <section className="mt-7 rounded-2xl border border-[#D69B52]/25 bg-[#FBF8F3] p-4 dark:border-[#F3B76B]/15 dark:bg-[#111713] sm:p-5">
                <div className="mb-3">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8A592A] dark:text-[#F3B76B]">Suggested next steps</p>
                  <h2 className="mt-1 text-sm font-semibold text-[#172D29] dark:text-white">Learning that fits your progress</h2>
                  <p className="mt-1 text-[11px] leading-5 text-neutral-500 dark:text-neutral-400">Suggestions are based on your saved progress, stated interests and lesson feedback. You can choose any available course.</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {recommendations.map((item) => (
                    <article key={item.courseId} className="rounded-xl border border-neutral-200 bg-white p-3 dark:border-white/10 dark:bg-[#0B100D]">
                      <h3 className="text-xs font-semibold text-[#172D29] dark:text-white">{item.title}</h3>
                      <p className="mt-1 text-[11px] leading-5 text-neutral-600 dark:text-neutral-400">{item.reason}</p>
                      <button type="button" onClick={() => void openCourse(item.courseId)} className="mt-3 min-h-9 rounded-lg bg-[#172D29] px-3 py-2 text-[11px] font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Open course</button>
                    </article>
                  ))}
                </div>
              </section>
            )}
            <section className="mt-7">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#172D29] dark:text-white">Courses to explore</h2>
                <span className="text-xs text-neutral-500 dark:text-neutral-400">{catalog.summary.publishedCourses} published</span>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {catalog.courses.map((course) => {
                  const prerequisites = course.prerequisiteCourseIds
                    .map((id) => catalog.courses.find((item) => item.id === id))
                    .filter((item): item is NonNullable<typeof item> => Boolean(item));
                  const prerequisitesComplete = prerequisites.every((item) =>
                    item.progress.completedLessons === item.progress.totalLessons && item.progress.totalLessons > 0
                  );
                  const prerequisiteLocked = prerequisites.length > 0 && !prerequisitesComplete;
                  return (
                  <article key={course.id} className="overflow-hidden rounded-2xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-[#111713]">
                    <div className="p-5 sm:p-6">
                      <div className="flex items-center justify-between gap-3">
                        <span className="rounded-full bg-[#F5F0E8] px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.1em] text-[#8A592A] dark:bg-[#F3B76B]/10 dark:text-[#F3B76B]">{course.level}</span>
                        <span className="text-[11px] text-neutral-500 dark:text-neutral-400">{course.estimatedMinutes} min</span>
                      </div>
                      <h2 className="mt-4 text-lg font-semibold leading-6 tracking-tight text-[#172D29] dark:text-white">{course.title}</h2>
                      <p className="mt-2 line-clamp-3 text-sm leading-6 text-neutral-600 dark:text-neutral-400">{course.summary}</p>
                      <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-xs text-neutral-500 dark:text-neutral-400">
                        <span className="inline-flex items-center gap-1.5"><BookOpen className="h-3.5 w-3.5" /> {course.lessonCount} lessons</span>
                        <span className="inline-flex items-center gap-1.5"><GraduationCap className="h-3.5 w-3.5" /> {course.moduleCount} modules</span>
                      </div>
                      <div className="mt-5">
                        <div className="mb-2 flex justify-between text-xs">
                          <span className="text-neutral-500 dark:text-neutral-400">{course.progress.completedLessons} of {course.progress.totalLessons} completed</span>
                          <span className="font-semibold tabular-nums text-[#172D29] dark:text-white">{course.progress.percentComplete}%</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-neutral-100 dark:bg-white/10">
                          <div className="h-full rounded-full bg-[#B77A3E]" style={{ width: course.progress.percentComplete + "%" }} />
                        </div>
                      </div>
                      {prerequisites.length > 0 && (
                        <p className="mt-4 rounded-lg bg-[#F7F8F6] px-3 py-2 text-xs leading-5 text-neutral-600 dark:bg-white/5 dark:text-neutral-300">
                          {prerequisiteLocked
                            ? "Complete first: " + prerequisites.filter((item) => item.progress.completedLessons !== item.progress.totalLessons).map((item) => item.title).join(", ")
                            : "Prerequisite course completed"}
                        </p>
                      )}
                      <button type="button" disabled={prerequisiteLocked} onClick={() => void openCourse(course.id)} className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#172D29] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#25433B] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#F3B76B] dark:text-[#172D29] dark:hover:bg-[#F6C98F]">
                        {prerequisiteLocked ? "Prerequisite required" : course.progress.completedLessons || course.progress.inProgressLessons ? "Continue course" : "Explore course"} <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  </article>
                  );
                })}
              </div>
            </section>
            </>
          ) : (
            <div className="mt-8 rounded-2xl border border-dashed border-neutral-300 p-8 text-center dark:border-white/15">
              <BookOpen className="mx-auto h-6 w-6 text-neutral-400" />
              <h2 className="mt-3 text-base font-semibold text-[#172D29] dark:text-white">Your library is being prepared</h2>
              <p className="mt-2 text-sm text-neutral-500 dark:text-neutral-400">Published courses will appear here as they become available.</p>
            </div>
          )}
        </>
      )}

      {screen === "course" && (
        <div className="mx-auto max-w-[920px]">
          <button type="button" onClick={() => { setScreen("library"); window.scrollTo({ top: 0, behavior: "instant" }); }} className="mb-5 inline-flex items-center gap-2 text-xs font-semibold text-neutral-500 transition hover:text-[#172D29] dark:text-neutral-400 dark:hover:text-white">
            <ArrowLeft className="h-4 w-4" /> Learning library
          </button>
          {courseLoading || !courseResponse ? (
            <div className="flex min-h-56 items-center justify-center gap-2 text-sm text-neutral-500"><LoaderCircle className="h-4 w-4 animate-spin" /> Loading course overview…</div>
          ) : (
            <>
              <section className="overflow-hidden rounded-2xl border border-[#2B3A30] bg-gradient-to-br from-[#17251D] to-[#101713] p-5 text-white sm:p-7">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#F3B76B]">Course overview · {courseResponse.course.level}</span>
                  <span className="inline-flex items-center gap-1.5 text-xs text-white/65"><Clock3 className="h-3.5 w-3.5" /> {courseResponse.course.estimatedMinutes} min</span>
                </div>
                <h1 className="mt-3 max-w-2xl text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">{courseResponse.course.title}</h1>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-white/70">{courseResponse.course.summary}</p>
                <p className="mt-2 text-xs leading-5 text-white/55">Designed for {courseResponse.course.audience}</p>
                <div className="mt-5 flex flex-wrap gap-4 text-xs text-white/70">
                  <span>{courseResponse.course.progress.totalLessons} lessons</span>
                  <span>{courseResponse.modules.length} modules</span>
                  <span>{courseResponse.course.progress.completedLessons} completed</span>
                </div>
                <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/15">
                  <div className="h-full rounded-full bg-[#F3B76B]" style={{ width: courseResponse.course.progress.percentComplete + "%" }} />
                </div>
              </section>

              <section className="mt-7">
                <div className="mb-3 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#9A672F] dark:text-[#F3B76B]">Your study plan</p>
                    <h2 className="mt-1 text-lg font-semibold text-[#172D29] dark:text-white">Course lessons</h2>
                  </div>
                  <span className="text-xs text-neutral-500 dark:text-neutral-400">{courseResponse.course.progress.completedLessons}/{courseResponse.course.progress.totalLessons} complete</span>
                </div>
                <div className="space-y-4">
                  {courseResponse.modules.map((module, moduleIndex) => (
                    <section key={module.id} className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713] sm:p-5">
                      <div className="mb-3 flex items-start gap-3">
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#F5F0E8] text-xs font-bold text-[#8A592A] dark:bg-[#F3B76B]/10 dark:text-[#F3B76B]">{String(moduleIndex + 1).padStart(2, "0")}</span>
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-[#172D29] dark:text-white">{module.title}</h3>
                          <p className="mt-1 text-xs leading-5 text-neutral-500 dark:text-neutral-400">{module.purpose}</p>
                        </div>
                      </div>
                      <ol className="space-y-1">
                        {module.lessons.map((lesson, lessonIndex) => {
                          const orderedIndex = courseLessons.findIndex((item) => item.id === lesson.id);
                          const previousLesson = orderedIndex > 0 ? courseLessons[orderedIndex - 1] : null;
                          const isLocked = lesson.locked ?? Boolean(previousLesson && previousLesson.progress !== "completed");
                          return (
                            <li key={lesson.id}>
                              <button
                                type="button"
                                disabled={saving || isLocked}
                                aria-label={isLocked ? lesson.title + ", locked. Complete the previous lesson first" : undefined}
                                onClick={() => void openLesson(lesson)}
                                className="flex min-h-[66px] w-full items-center gap-3 rounded-xl border border-transparent px-3 py-3 text-left transition enabled:hover:border-neutral-200 enabled:hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-55 dark:enabled:hover:border-white/10 dark:enabled:hover:bg-white/5"
                              >
                                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-neutral-200 text-[11px] font-semibold text-neutral-500 dark:border-white/15 dark:text-neutral-400">
                                  {isLocked
                                    ? <LockKeyhole className="h-3.5 w-3.5" />
                                    : lesson.progress === "completed"
                                      ? <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                                      : String(lessonIndex + 1).padStart(2, "0")}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block text-sm font-semibold leading-5 text-[#172D29] dark:text-white">{lesson.title}</span>
                                  <span className="mt-1 block text-xs text-neutral-500 dark:text-neutral-400">
                                    {isLocked ? "Locked · Complete the previous lesson first" : statusLabel(lesson.progress) + " · " + lesson.estimatedMinutes + " min"}
                                  </span>
                                </span>
                                {isLocked ? <LockKeyhole className="h-4 w-4 shrink-0 text-neutral-400" /> : <ChevronRight className="h-4 w-4 shrink-0 text-neutral-400" />}
                              </button>
                              {lesson.progress === "completed" && !isLocked && (
                                <div className="mb-2 ml-11">
                                  <button type="button" onClick={() => void openLessonFeedback(lesson.id)} className="text-[10px] font-semibold text-[#8A592A] hover:underline dark:text-[#F3B76B]">Share lesson feedback</button>
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ol>
                    </section>
                  ))}
                </div>
                {feedbackLessonId && (
                  <form onSubmit={(event) => void saveLessonFeedback(event)} className="mt-4 rounded-2xl border border-[#D69B52]/30 bg-[#FBF8F3] p-4 dark:border-[#F3B76B]/20 dark:bg-[#1A211C]">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-[#172D29] dark:text-white">How useful was this lesson?</h3>
                        <p className="mt-1 text-[11px] text-neutral-500">{courseLessons.find((lesson) => lesson.id === feedbackLessonId)?.title}</p>
                      </div>
                      <button type="button" onClick={() => setFeedbackLessonId("")} className="text-[11px] font-medium text-neutral-500 hover:text-neutral-800 dark:hover:text-white">Close</button>
                    </div>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <label className="text-[11px] font-medium text-neutral-700 dark:text-neutral-200">Rating
                        <select value={feedbackRating} onChange={(event) => setFeedbackRating(Number(event.target.value) as 1 | 2 | 3 | 4 | 5)} className="mt-1 block min-h-9 w-full rounded-lg border border-neutral-300 bg-white px-2.5 text-xs dark:border-white/15 dark:bg-[#0B100D]">
                          <option value={5}>5 · Excellent</option><option value={4}>4 · Good</option><option value={3}>3 · Fair</option><option value={2}>2 · Limited</option><option value={1}>1 · Not useful</option>
                        </select>
                      </label>
                      <label className="text-[11px] font-medium text-neutral-700 dark:text-neutral-200">How useful was it?
                        <select value={feedbackUsefulness} onChange={(event) => setFeedbackUsefulness(event.target.value as LearningFeedbackInput["usefulness"])} className="mt-1 block min-h-9 w-full rounded-lg border border-neutral-300 bg-white px-2.5 text-xs dark:border-white/15 dark:bg-[#0B100D]">
                          <option value="very_useful">Very useful</option><option value="somewhat_useful">Somewhat useful</option><option value="not_useful">Not useful</option>
                        </select>
                      </label>
                      <label className="text-[11px] font-medium text-neutral-700 dark:text-neutral-200">Confidence after this lesson
                        <select value={feedbackConfidence} onChange={(event) => setFeedbackConfidence(event.target.value as LearningFeedbackInput["confidenceChange"])} className="mt-1 block min-h-9 w-full rounded-lg border border-neutral-300 bg-white px-2.5 text-xs dark:border-white/15 dark:bg-[#0B100D]">
                          <option value="more_confident">More confident</option><option value="unchanged">About the same</option><option value="less_confident">Less confident</option>
                        </select>
                      </label>
                      <label className="text-[11px] font-medium text-neutral-700 dark:text-neutral-200">What would help next?
                        <select value={feedbackNextNeed} onChange={(event) => setFeedbackNextNeed(event.target.value as LearningFeedbackInput["nextNeed"])} className="mt-1 block min-h-9 w-full rounded-lg border border-neutral-300 bg-white px-2.5 text-xs dark:border-white/15 dark:bg-[#0B100D]">
                          <option value="no_follow_up">Nothing else</option><option value="more_examples">More practical examples</option><option value="deeper_detail">More depth</option><option value="different_topic">A different topic</option>
                        </select>
                      </label>
                    </div>
                    <label className="mt-3 block text-[11px] font-medium text-neutral-700 dark:text-neutral-200">Anything else? (optional)
                      <textarea value={feedbackComment} onChange={(event) => setFeedbackComment(event.target.value)} maxLength={1200} rows={3} className="mt-1 block w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-[#0B100D]" placeholder="What worked, what was unclear, or what would improve this lesson?" />
                    </label>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-[10px] text-neutral-500">Your feedback is stored with your private learning record. Editorial reporting is not enabled yet.</p>
                      <button type="submit" disabled={feedbackSaving} className="min-h-9 rounded-lg bg-[#172D29] px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[#F3B76B] dark:text-[#172D29]">{feedbackSaving ? "Saving…" : "Save feedback"}</button>
                    </div>
                  </form>
                )}
                {feedbackMessage && <p role="status" className="mt-3 text-xs text-neutral-600 dark:text-neutral-300">{feedbackMessage}</p>}
              </section>
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F7F8F6] p-4 dark:bg-[#111713]">
                <p className="text-xs leading-5 text-neutral-600 dark:text-neutral-400">Pick up where you left off. Your lesson and slide progress follows your account.</p>
                <button type="button" onClick={continueCourse} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#172D29] px-4 py-2 text-xs font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">
                  {courseResponse.course.progress.completedLessons === courseResponse.course.progress.totalLessons ? "Review lessons" : "Continue learning"} <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {screen === "reader" && activeLesson && lessonIntroOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 px-4 py-6 backdrop-blur-sm" >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="lesson-intro-title"
            aria-describedby="lesson-intro-summary"
            className="my-auto w-full max-w-[560px] rounded-3xl border border-white/10 bg-[#111713] p-5 text-white shadow-2xl shadow-black/40 sm:p-7"
          >
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-[0.15em] text-[#F3B76B]">
              <span>{activeLesson.estimatedMinutes} min lesson</span>
              <span aria-hidden="true">·</span>
              <span>{statusLabel(activeLesson.progress)}</span>
            </div>
            <h1 id="lesson-intro-title" className="mt-4 text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">{activeLesson.title}</h1>
            <p id="lesson-intro-summary" className="mt-3 text-sm leading-6 text-white/65 sm:text-base">{activeLesson.summary}</p>
            <div className="mt-5 border-l-2 border-[#B77A3E] pl-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.13em] text-[#F3B76B]">By the end of this lesson</p>
              <p className="mt-2 text-sm leading-6 text-white/85">{activeLesson.objective}</p>
            </div>
            <button
              type="button"
              autoFocus
              onClick={() => setLessonIntroOpen(false)}
              className="mt-7 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#F3B76B] px-5 py-3 text-sm font-bold text-[#172D29] transition hover:bg-[#F6C98F] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F3B76B]"
            >
              Start lesson <ArrowRight className="h-4 w-4" />
            </button>
          </section>
        </div>
      )}

      {screen === "reader" && activeLesson && (
        <div className="mx-auto max-w-[780px]">
          <div className="mb-4 flex items-center justify-between gap-3">
            <button type="button" onClick={() => { setScreen("course"); window.scrollTo({ top: 0, behavior: "instant" }); }} className="inline-flex items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs font-semibold text-[#172D29] dark:border-white/10 dark:bg-[#111713] dark:text-white">
              <ArrowLeft className="h-3.5 w-3.5" /> Course overview
            </button>
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-neutral-500 dark:text-neutral-400">Lesson {activeLessonNumber} of {courseResponse?.course.progress.totalLessons}</span>
          </div>

          <div className="mt-4 flex items-center justify-between gap-3">
            <p className="text-xs font-semibold text-[#172D29] dark:text-white">Lesson slides</p>
            <span className="text-xs tabular-nums text-neutral-500 dark:text-neutral-400">Slide {slideIndex + 1} of {slides.length}</span>
          </div>
          <div className="mt-2 flex gap-1.5" aria-label="Slide progress">
            {slides.map((slide, index) => (
              <span key={slide.heading} className={'h-1 flex-1 rounded-full ' + (index <= slideIndex ? 'bg-[#B77A3E]' : 'bg-neutral-200 dark:bg-white/10')} />
            ))}
          </div>

          <article className="mt-4 min-h-[50vh] rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-[#111713] sm:min-h-[360px] sm:p-7" aria-live="polite">
            {activeSlide?.kind === "content" ? (
              <>
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#9A672F] dark:text-[#F3B76B]">KEY IDEA · {String(slideIndex + 1).padStart(2, "0")}</p>
                <h2 className="mt-3 text-lg font-semibold leading-6 text-[#172D29] dark:text-white sm:text-xl">{activeSlide.heading}</h2>
                <p className="mt-3 text-sm leading-7 text-neutral-700 dark:text-neutral-200">{activeSlide.body}</p>
                <ul className="mt-5 space-y-3 border-t border-neutral-100 pt-4 dark:border-white/10">
                  {activeSlide.takeaways.map((takeaway) => (
                    <li key={takeaway} className="flex gap-2.5 text-sm leading-6 text-neutral-600 dark:text-neutral-300">
                      <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-[#9A672F] dark:text-[#F3B76B]" /> {takeaway}
                    </li>
                  ))}
                </ul>
                {activeLesson.sources && activeLesson.sources.length > 0 && (
                  <section className="mt-5 border-t border-neutral-100 pt-4 dark:border-white/10">
                    <h3 className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#8A592A] dark:text-[#F3B76B]">Sources and further reading</h3>
                    <ul className="mt-2 space-y-2">
                      {activeLesson.sources.map((source) => (
                        <li key={source.url} className="min-w-0 text-xs leading-5">
                          <a href={source.url} target="_blank" rel="noreferrer" className="break-words font-semibold text-[#172D29] underline decoration-[#B77A3E]/40 underline-offset-2 hover:text-[#8A592A] dark:text-white dark:hover:text-[#F3B76B]">{source.title}</a>
                          <span className="text-neutral-500 dark:text-neutral-400"> · {source.publisher}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </>
            ) : activeSlide?.kind === "practice" ? (
              <>
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#9A672F] dark:text-[#F3B76B]">YOUR TURN · FINAL SLIDE</p>
                <h2 className="mt-3 text-lg font-semibold leading-6 text-[#172D29] dark:text-white sm:text-xl">Put it into practice</h2>
                <p className="mt-3 text-sm leading-7 text-neutral-700 dark:text-neutral-200">{activeSlide.body}</p>
                <div className="mt-6 rounded-xl bg-[#F7F8F6] p-4 dark:bg-[#0C120F]">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#8A592A] dark:text-[#F3B76B]">Your deliverable</p>
                  <p className="mt-2 text-sm leading-6 text-neutral-700 dark:text-neutral-200">{activeSlide.deliverable}</p>
                </div>
                <p className="mt-5 text-xs leading-5 text-neutral-500 dark:text-neutral-400">You can return to this lesson at any time. Completing it records learning progress, not proof of mastery.</p>
              </>
            ) : (
              <div className="flex min-h-[30vh] items-center justify-center"><LoaderCircle className="h-5 w-5 animate-spin text-neutral-400" /></div>
            )}
          </article>
        </div>
      )}

      {screen === "reader" && activeLesson && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-neutral-200 bg-white/95 px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3 backdrop-blur-xl dark:border-white/10 dark:bg-[#090A0D]/95 sm:static sm:mx-auto sm:mt-5 sm:max-w-[780px] sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
          <div className="mx-auto flex max-w-[780px] items-center gap-2">
            <button type="button" disabled={saving || slideIndex === 0} onClick={() => void changeSlide(slideIndex - 1)} className="inline-flex min-h-11 items-center justify-center gap-1 rounded-xl border border-neutral-200 px-3 text-xs font-semibold text-[#172D29] disabled:opacity-40 dark:border-white/10 dark:text-white">
              <ChevronLeft className="h-4 w-4" /><span className="hidden xs:inline">Previous</span>
            </button>
            {slideIndex < slides.length - 1 ? (
              <button type="button" disabled={saving} onClick={() => void changeSlide(slideIndex + 1)} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#172D29] px-4 text-sm font-semibold text-white disabled:opacity-60 dark:bg-[#F3B76B] dark:text-[#172D29]">
                {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null} Next slide <ChevronRight className="h-4 w-4" />
              </button>
            ) : activeLesson.progress === "completed" ? (
              <button type="button" onClick={() => setScreen("course")} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#172D29] px-4 text-sm font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">
                Back to course <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button type="button" disabled={saving} onClick={() => void completeCurrentLesson()} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#172D29] px-4 text-sm font-semibold text-white disabled:opacity-60 dark:bg-[#F3B76B] dark:text-[#172D29]">
                {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Complete lesson
              </button>
            )}
          </div>
        </div>
      )}
    </main>
  );
};
