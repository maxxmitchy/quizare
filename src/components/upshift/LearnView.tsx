import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CornerUpLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  GraduationCap,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
  X,
} from "lucide-react";
import { useQuizare } from "../../services/QuizareContext";
import { PageBreadcrumb } from "../PageBreadcrumb";
import {
  fetchLearningTaxonomy,
  type LearningTaxonomyNode,
  type LearningPracticeSession,
  type LearningPracticeSummary,
  type LearningMistake,
  fetchLearningMistakes,
  markLearningMistakeReviewed,
  startLearningPracticeSession,
  startLearningMistakeReviewSession,
  submitLearningPracticeAnswer,
  fetchLearningPracticeSummary,
  completeLearningLesson,
  fetchLearningCatalog,
  fetchLatestLearningResume,
  fetchLearningCourse,
  fetchLearningLesson,
  saveLearningLessonSlide,
  startLearningLesson,
  submitLearningLessonFeedback,
  type LearningCatalog,
  type LearningCourseDetail,
  type LearningCourseModule,
  type LearningLesson,
} from "../../services/learningApi";
import {
  normalizeLearningCatalog,
  normalizeLearningCourseResponse,
  normalizeLearningLesson,
  resolveVisibleCourseIds,
} from "../../domain/learning-pathway";

const EMPTY_IDS: string[] = [];

type CourseResponse = {
  schemaVersion: number;
  course: LearningCourseDetail;
  modules: LearningCourseModule[];
};
type Screen = "library" | "course" | "reader" | "practice" | "results";
const learnSectionLinkClass = (active: boolean) =>
  "flex min-h-10 min-w-0 flex-1 items-center justify-center rounded-lg px-2 text-center text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--quizare-accent-strong)]/60 " +
  (active
    ? "bg-[var(--quizare-brand-ink)] text-white shadow-sm dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"
    : "border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50 dark:border-white/10 dark:bg-transparent dark:text-neutral-300 dark:hover:bg-white/5");

type LessonSlide =
  | { kind: "content"; heading: string; body: string; takeaways: string[]; images: Array<{ url: string; alt: string; caption?: string }>; links: NonNullable<LearningLesson["sections"][number]["links"]> }
  | { kind: "practice"; heading: string; body: string; deliverable: string };

const statusLabel = (status: LearningLesson["progress"]) => {
  if (status === "completed") return "Completed";
  if (status === "in_progress") return "In progress";
  return "Not started";
};

const progressForModules = (modules: LearningCourseModule[]) => {
  // A lesson can be referenced by more than one module. Course progress is
  // based on unique lesson identity, not the number of module references.
  const lessons = [...new Map(modules.flatMap((module) => module.lessons).map((lesson) => [lesson.id, lesson])).values()];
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

export type ChallengeLearnContext = {
  quizId: string;
  quizTitle: string;
  onBackToQuiz: () => void;
  onBackToDiscover: () => void;
};

export const LearnView: React.FC<{
  courseIds?: string[];
  lessonIds?: string[];
  topicIds?: string[];
  title?: string;
  description?: string;
  embedded?: boolean;
  initialLessonId?: string;
  standalone?: boolean;
  challengeContext?: ChallengeLearnContext;
}> = ({ courseIds, lessonIds = EMPTY_IDS, topicIds = EMPTY_IDS, title, description, embedded = false, initialLessonId, standalone = false, challengeContext }) => {
  const { currentUser, authReady, setAuthModalOpen, navigate } = useQuizare();
  const isChallengeScoped = Boolean(embedded || challengeContext);
  const [catalog, setCatalog] = useState<LearningCatalog | null>(null);
  const [latestResumeLesson, setLatestResumeLesson] = useState<LearningLesson | null>(null);
  const [taxonomy, setTaxonomy] = useState<LearningTaxonomyNode[]>([]);
  const [practiceSession, setPracticeSession] = useState<LearningPracticeSession | null>(null);
  const [practiceSummary, setPracticeSummary] = useState<LearningPracticeSummary | null>(null);
  const [savedMistakes, setSavedMistakes] = useState<LearningMistake[]>([]);
  const [practiceTopicId, setPracticeTopicId] = useState("");
  const [practiceMode, setPracticeMode] = useState<"PRACTICE" | "MOCK">("PRACTICE");
  const [practiceSelection, setPracticeSelection] = useState<string[]>([]);
  const [practiceResult, setPracticeResult] = useState<Awaited<ReturnType<typeof submitLearningPracticeAnswer>> | null>(null);
  const [practiceBusy, setPracticeBusy] = useState(false);
  const [practiceIndex, setPracticeIndex] = useState(0);
  const [mockSecondsRemaining, setMockSecondsRemaining] = useState(0);
  const linkedLessonIds = useMemo(() => new Set(standalone
    ? [...(catalog?.lessons ?? []), ...(catalog?.standaloneLessons ?? [])].map((lesson) => lesson.id)
    : lessonIds), [catalog, lessonIds, standalone]);
  const linkedCourseIds = useMemo(() => new Set(standalone
    ? (catalog?.courses ?? []).map((course) => course.id)
    : courseIds?.length
      ? courseIds
      : topicIds.length
        ? (catalog?.courses ?? []).filter((course) => Array.isArray(course.topicIds) && course.topicIds.some((id) => topicIds.includes(id))).map((course) => course.id)
        : (catalog?.courses ?? []).filter((course) => { const ids = (course.modules ?? []).flatMap((module) => module.lessonIds); return ids.length > 0 && ids.every((id) => linkedLessonIds.has(id)); }).map((course) => course.id)), [catalog, courseIds, linkedLessonIds, standalone, topicIds]);
  const visibleCourseIds = useMemo(
    () => resolveVisibleCourseIds(linkedCourseIds, catalog?.courses),
    [catalog?.courses, linkedCourseIds],
  );
  const visibleCourses = useMemo(() => (Array.isArray(catalog?.courses) ? catalog.courses : []).filter((course) => course && typeof course.id === "string" && visibleCourseIds.has(course.id)), [catalog, visibleCourseIds]);
  // Resolve the practice target once and use the same eligibility check for
  // both the button state and its click handler. Checking for any TOPIC in
  // the global taxonomy can enable a button that has no topic in this pathway.
  const practiceTopic = useMemo(
    () => taxonomy.find((node) =>
      node.level === "TOPIC" &&
      (topicIds.length > 0
        ? topicIds.includes(node.id)
        : visibleCourses.some((course) => Array.isArray(course.topicIds) && course.topicIds.includes(node.id))),
    ) ?? null,
    [taxonomy, topicIds, visibleCourses],
  );
  const linkedCourseLessonIds = useMemo(() => new Set((catalog?.courses ?? []).filter((course) => visibleCourseIds.has(course.id)).flatMap((course) => (Array.isArray(course.modules) ? course.modules : []).flatMap((module) => Array.isArray(module.lessonIds) ? module.lessonIds : []))), [catalog, visibleCourseIds]);
  const individualLessons = useMemo(() => {
    const combined = [
      ...(Array.isArray(catalog?.lessons) ? catalog.lessons : []),
      ...(Array.isArray(catalog?.standaloneLessons) ? catalog.standaloneLessons : []),
    ];
    const uniqueById = new Map<string, LearningLesson>();
    for (const lesson of combined) {
      if (lesson && typeof lesson.id === "string" && !uniqueById.has(lesson.id)) {
        uniqueById.set(lesson.id, lesson);
      }
    }
    return [...uniqueById.values()].filter((lesson) => linkedLessonIds.has(lesson.id) && !linkedCourseLessonIds.has(lesson.id));
  }, [catalog, linkedLessonIds, linkedCourseLessonIds]);
  const pathwayStats = useMemo(() => {
    // The catalog API calculates these totals across unique published lesson
    // IDs and their actual learner progress. Do not re-sum course summaries:
    // shared lessons would otherwise be counted more than once.
    const totalLessons = Math.max(0, catalog?.summary.totalLessons ?? 0);
    const completedLessons = Math.min(totalLessons, Math.max(0, catalog?.summary.completedLessons ?? 0));
    return { totalLessons, completedLessons, percentComplete: totalLessons ? Math.round(completedLessons / totalLessons * 100) : 0 };
  }, [catalog?.summary.totalLessons, catalog?.summary.completedLessons]);
  const [courseResponse, setCourseResponse] = useState<CourseResponse | null>(null);
  const [screen, setScreen] = useState<Screen>("library");
  const [activeLearnSection, setActiveLearnSection] = useState<"study" | "practice" | "progress">("study");
  const [activeCourseId, setActiveCourseId] = useState("");
  const [activeLessonId, setActiveLessonId] = useState("");
  const [slideIndex, setSlideIndex] = useState(0);
  const [lessonIntroOpen, setLessonIntroOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [courseLoading, setCourseLoading] = useState(false);
  const [openingLessonId, setOpeningLessonId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [feedbackRating, setFeedbackRating] = useState<"helpful" | "not_helpful" | null>(null);
  const [feedbackComment, setFeedbackComment] = useState("");
  const [feedbackSaving, setFeedbackSaving] = useState(false);
  const [feedbackSaved, setFeedbackSaved] = useState(false);
  const [teleportStack, setTeleportStack] = useState<Array<{ courseResponse: CourseResponse | null; screen: Screen; activeCourseId: string; activeLessonId: string; slideIndex: number; lessonIntroOpen: boolean }>>([]);
  const embeddedScrollPosition = useRef<number | null>(null);
  const courseRequestId = useRef(0);
  const courseRequestController = useRef<AbortController | null>(null);
  const hasLearningTopics = taxonomy.some((node) => node.level === "SUBJECT");
  useEffect(() => {
    if (!hasLearningTopics) setActiveLearnSection("progress");
  }, [hasLearningTopics]);
  useEffect(() => {
    if (screen !== "library") return;
    const sectionIds = [
      ...(hasLearningTopics ? ["learn-study", "learn-practice"] : []),
      "learn-progress",
    ];
    const sections = sectionIds
      .map((id) => document.getElementById(id))
      .filter((section): section is HTMLElement => section instanceof HTMLElement);
    if (!sections.length) return;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      const active = visible[0]?.target.id;
      if (active === "learn-study") setActiveLearnSection("study");
      else if (active === "learn-practice") setActiveLearnSection("practice");
      else if (active === "learn-progress") setActiveLearnSection("progress");
    }, { rootMargin: "-18% 0px -68% 0px", threshold: 0 });
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [hasLearningTopics, screen, loading, visibleCourses.length, individualLessons.length]);

  const courseIdKey = (courseIds ?? []).join(",");
  const lessonIdKey = lessonIds.join(",");

  useEffect(() => {
    if (screen !== "library" || embeddedScrollPosition.current === null) return;
    const restorePosition = embeddedScrollPosition.current;
    embeddedScrollPosition.current = null;
    window.requestAnimationFrame(() => window.scrollTo({ top: restorePosition, behavior: "instant" }));
  }, [screen]);

  const loadCatalog = useCallback(async (signal?: AbortSignal) => {
    if (signal?.aborted) return;
    setLoading(true);
    setError("");
    if (isChallengeScoped && !courseIdKey && !lessonIdKey && topicIds.length === 0) {
      setCatalog({
        schemaVersion: 1,
        courses: [],
        lessons: [],
        standaloneLessons: [],
        summary: { publishedCourses: 0, totalLessons: 0, completedLessons: 0 },
      });
      setLoading(false);
      return;
    }
    try {
      const result = normalizeLearningCatalog(
        await fetchLearningCatalog(
          courseIdKey ? courseIdKey.split(",") : [],
          lessonIdKey ? lessonIdKey.split(",") : [],
          signal,
        ),
      );
      if (!signal?.aborted) setCatalog(result);
    } catch (err) {
      if (!signal?.aborted && !(err instanceof DOMException && err.name === "AbortError")) {
        setError(err instanceof Error ? err.message : "Your learning library could not be loaded.");
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [courseIdKey, lessonIdKey, isChallengeScoped, topicIds.length]);

  useEffect(() => {
    const controller = new AbortController();
    setCatalog(null);
    setCourseResponse(null);
    setScreen("library");
    void loadCatalog(controller.signal);
    return () => controller.abort();
  }, [currentUser, loadCatalog]);

  useEffect(() => {
    // Embedded challenge preparation needs the linked catalogue and taxonomy,
    // not the learner's global dashboard/history. Avoid those unrelated reads.
    if (isChallengeScoped) {
      setPracticeSummary(null);
      setSavedMistakes([]);
      setLatestResumeLesson(null);
      return;
    }
    const controller = new AbortController();
    if (currentUser) {
      void Promise.all([
        fetchLearningPracticeSummary(controller.signal),
        fetchLearningMistakes(controller.signal),
      ]).then(([summary, mistakes]) => {
        if (!controller.signal.aborted) {
          setPracticeSummary(summary);
          setSavedMistakes(mistakes);
        }
      }).catch(() => {});
      void fetchLatestLearningResume(controller.signal)
        .then((lesson) => { if (!controller.signal.aborted) setLatestResumeLesson(lesson); })
        .catch(() => { if (!controller.signal.aborted) setLatestResumeLesson(null); });
    } else {
      setPracticeSummary(null); setSavedMistakes([]); setLatestResumeLesson(null);
    }
    return () => controller.abort();
  }, [currentUser, isChallengeScoped]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchLearningTaxonomy(controller.signal).then((nodes) => {
      if (!controller.signal.aborted) setTaxonomy(nodes);
    }).catch(() => {
      // The study library remains usable when taxonomy is not yet configured.
    });
    return () => controller.abort();
  }, []);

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
        images: section.images ?? [],
        links: section.links ?? [],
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
  const activePracticeQuestion = practiceSession?.questions[practiceIndex] ?? null;

  useEffect(() => {
    if (!practiceSession || practiceSession.mode !== "MOCK" || !practiceSession.expiresAtMs || practiceSession.status !== "IN_PROGRESS") {
      setMockSecondsRemaining(0);
      return;
    }
    const updateRemaining = () => setMockSecondsRemaining(Math.max(0, Math.ceil((practiceSession.expiresAtMs! - Date.now()) / 1000)));
    updateRemaining();
    const interval = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(interval);
  }, [practiceSession?.id, practiceSession?.expiresAtMs, practiceSession?.status]);
  const activeLessonNumber = Math.max(1, courseLessons.findIndex((lesson) => lesson.id === activeLessonId) + 1);

  useEffect(() => { setFeedbackRating(null); setFeedbackComment(""); setFeedbackSaved(false); }, [activeLessonId]);

  const refreshPracticeSummary = async () => {
    if (!currentUser) return;
    try { const [summary, mistakes] = await Promise.all([fetchLearningPracticeSummary(), fetchLearningMistakes()]); setPracticeSummary(summary); setSavedMistakes(mistakes); }
    catch (err) { setError(err instanceof Error ? err.message : "Practice progress could not be loaded."); }
  };

  const beginPractice = async (topicId: string, mode: "PRACTICE" | "MOCK") => {
    if (!currentUser) { setAuthModalOpen(true); return; }
    setPracticeBusy(true); setError(""); setPracticeTopicId(topicId); setPracticeMode(mode);
    try {
      const session = await startLearningPracticeSession(topicId, mode, mode === "MOCK" ? 20 : 10);
      setPracticeSession(session); setPracticeIndex(0); setPracticeSelection([]); setPracticeResult(null); setScreen("practice");
    } catch (err) { setError(err instanceof Error ? err.message : "A practice session could not be started."); }
    finally { setPracticeBusy(false); }
  };

  const submitPractice = async () => {
    if (!practiceSession || !activePracticeQuestion || !practiceSelection.length || practiceBusy || practiceResult) return;
    setPracticeBusy(true); setError("");
    try {
      if (practiceMode === "MOCK" && practiceSession.expiresAtMs && Date.now() >= practiceSession.expiresAtMs) {
        setError("Time is up. This mock challenge has expired.");
        setPracticeSession(null); setScreen("library"); void refreshPracticeSummary(); return;
      }
      const result = await submitLearningPracticeAnswer(practiceSession.id, practiceIndex, practiceSelection);
      setPracticeResult(result);
      setPracticeSession((previous) => previous ? { ...previous, answeredCount: result.answeredCount, correctCount: result.correctCount, status: result.status } : previous);
      if (result.status === "COMPLETED") await refreshPracticeSummary();
    } catch (err) { setError(err instanceof Error ? err.message : "Your answer could not be submitted."); }
    finally { setPracticeBusy(false); }
  };

  useEffect(() => {
    if (screen !== "practice" || practiceMode !== "MOCK" || !practiceSession?.expiresAtMs || Date.now() < practiceSession.expiresAtMs || practiceSession.status !== "IN_PROGRESS") return;
    setError("");
    setPracticeSession((previous) => previous ? { ...previous, status: "EXPIRED" } : previous);
    setPracticeResult(null);
    setScreen("results");
    void refreshPracticeSummary();
  }, [mockSecondsRemaining, practiceMode, practiceSession?.id, screen]);

  const retrySavedMistakes = async () => {
    if (!currentUser) { setAuthModalOpen(true); return; }
    setPracticeBusy(true); setError("");
    try {
      const session = await startLearningMistakeReviewSession();
      setPracticeSession(session); setPracticeIndex(0); setPracticeSelection([]); setPracticeResult(null);
      setPracticeMode("PRACTICE"); setScreen("practice");
    } catch (err) { setError(err instanceof Error ? err.message : "Your saved mistakes could not be loaded for revision."); }
    finally { setPracticeBusy(false); }
  };

  const markMistakeReviewed = async (mistakeId: string) => {
    try { await markLearningMistakeReviewed(mistakeId); setSavedMistakes((items) => items.filter((item) => item.id !== mistakeId)); }
    catch (err) { setError(err instanceof Error ? err.message : "The saved mistake could not be updated."); }
  };

  const nextPracticeQuestion = () => {
    if (!practiceSession || !practiceResult) return;
    if (practiceIndex + 1 >= practiceSession.questions.length) {
      if (practiceMode === "MOCK") {
        setScreen("results");
        void refreshPracticeSummary();
      } else {
        setPracticeSession(null); setPracticeResult(null); setPracticeSelection([]); setScreen("library");
        void refreshPracticeSummary();
      }
      return;
    }
    setPracticeIndex((value) => value + 1); setPracticeSelection([]); setPracticeResult(null);
  };

  const sendLessonFeedback = async () => {
    if (!activeLesson || !feedbackRating || feedbackSaving || feedbackSaved) return;
    if (!currentUser) { setAuthModalOpen(true); return; }
    setFeedbackSaving(true);
    try { await submitLearningLessonFeedback(activeLesson.id, feedbackRating, feedbackComment); setFeedbackSaved(true); }
    catch (err) { setError(err instanceof Error ? err.message : "Your feedback could not be saved."); }
    finally { setFeedbackSaving(false); }
  };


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
      const courseLessons = courseResponse?.modules.flatMap((module) => module.lessons) ?? [];
      const updatedCourseLessons = courseLessons.map((lesson) => lesson.id === updated.id ? updated : lesson);
      const completedCourseLessons = updatedCourseLessons.filter((lesson) => lesson.progress === "completed").length;
      const inProgressCourseLessons = updatedCourseLessons.filter((lesson) => lesson.progress === "in_progress").length;
      const nextCourses = previous.courses.map((course) => {
        if (!activeCourseId || course.id !== activeCourseId || !updatedCourseLessons.length) return course;
        return {
          ...course,
          progress: {
            totalLessons: updatedCourseLessons.length,
            completedLessons: completedCourseLessons,
            inProgressLessons: inProgressCourseLessons,
            percentComplete: Math.round((completedCourseLessons / updatedCourseLessons.length) * 100),
            nextLessonId: updatedCourseLessons.find((lesson) => lesson.progress !== "completed")?.id ?? null,
          },
        };
      });
      const lessons = previous.lessons?.map((lesson) => lesson.id === updated.id ? updated : lesson);
      const standaloneLessons = previous.standaloneLessons?.map((lesson) => lesson.id === updated.id ? updated : lesson);
      const completedLessons = nextCourses.reduce((total, course) => total + course.progress.completedLessons, 0)
        + (standaloneLessons ?? []).filter((lesson) => lesson.progress === "completed").length;
      return {
        ...previous,
        courses: nextCourses,
        ...(lessons ? { lessons } : {}),
        ...(standaloneLessons ? { standaloneLessons } : {}),
        summary: { ...previous.summary, completedLessons },
      };
    });
  };

  const openCourse = async (courseId: string) => {
    embeddedScrollPosition.current = window.scrollY;
    courseRequestController.current?.abort();
    const controller = new AbortController();
    courseRequestController.current = controller;
    const requestId = ++courseRequestId.current;
    setActiveCourseId(courseId);
    setCourseLoading(true);
    setCourseResponse(null);
    setError("");
    // Keep the learner at the course card/continuation position. The course
    // transition is in-place; jumping to document top hides the next stage.
    setScreen("course");
    if (!embedded) window.scrollTo({ top: 0, behavior: "instant" });
    try {
      const response = normalizeLearningCourseResponse(
        await fetchLearningCourse(courseId, controller.signal),
        courseId,
      );
      if (!controller.signal.aborted && requestId === courseRequestId.current) {
        setCourseResponse(response);
      }
    } catch (err) {
      if (!controller.signal.aborted && requestId === courseRequestId.current) {
        setError(err instanceof Error ? err.message : "This course could not be opened.");
        setScreen("library");
      }
    } finally {
      if (!controller.signal.aborted && requestId === courseRequestId.current) {
        setCourseLoading(false);
        courseRequestController.current = null;
      }
    }
  };

  useEffect(() => () => {
    courseRequestId.current += 1;
    courseRequestController.current?.abort();
    courseRequestController.current = null;
  }, []);

  const makeStandaloneCourseResponse = (lesson: LearningLesson): CourseResponse => ({
    schemaVersion: 1,
    course: {
      id: "", title: "Standalone learning", summary: lesson.summary, audience: "", outcomes: [],
      level: "introductory", estimatedMinutes: lesson.estimatedMinutes, topicIds: [], skillIds: [],
      prerequisiteCourseIds: [], relatedCourseIds: [], version: 1,
      progress: { totalLessons: 1, completedLessons: lesson.progress === "completed" ? 1 : 0,
        inProgressLessons: lesson.progress === "in_progress" ? 1 : 0,
        percentComplete: lesson.progress === "completed" ? 100 : 0,
        nextLessonId: lesson.progress === "completed" ? null : lesson.id },
    },
    modules: [{ id: "standalone", title: "Standalone lesson", purpose: "", lessonIds: [lesson.id], lessons: [lesson] }],
  });

  const openStandaloneLesson = async (lessonId: string) => {
    embeddedScrollPosition.current = window.scrollY;
    setOpeningLessonId(lessonId);
    setCourseLoading(true); setError("");
    try {
      const fetched = normalizeLearningLesson(await fetchLearningLesson(lessonId));
      if (!fetched) throw new Error("The learning service returned an invalid lesson structure.");
      let lesson = fetched;
      if (currentUser && lesson.progress === "not_started") {
        lesson = normalizeLearningLesson(await startLearningLesson(lessonId)) ?? lesson;
        applyLessonUpdate(lesson);
      }
      setCourseResponse(makeStandaloneCourseResponse(lesson));
      setActiveCourseId(""); setActiveLessonId(lesson.id); setSlideIndex(lesson.currentSlideIndex ?? 0); setLessonIntroOpen(true); setScreen("reader");
      window.scrollTo({ top: 0, behavior: "instant" });
    } catch (err) { setError(err instanceof Error ? err.message : "This lesson could not be opened."); }
    finally { setCourseLoading(false); setOpeningLessonId(null); }
  };

  const initialResumeHandled = useRef(false);
  useEffect(() => {
    if (!initialLessonId || loading || !catalog || initialResumeHandled.current) return;
    initialResumeHandled.current = true;
    void openStandaloneLesson(initialLessonId);
  }, [initialLessonId, loading, catalog, openStandaloneLesson]);

  const openLesson = async (lesson: LearningLesson) => {
    embeddedScrollPosition.current = window.scrollY;
    setSaving(true);
    setError("");
    try {
      const readyLesson = currentUser && lesson.progress === "not_started"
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
    if (!currentUser) { setSlideIndex(nextIndex); return; }
    setSaving(true);
    setError("");
    try {
      const updated = await saveLearningLessonSlide(activeLesson.id, nextIndex);
      applyLessonUpdate(updated);
      setSlideIndex(updated.currentSlideIndex);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Your slide progress could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const returnFromTeleport = () => {
    const previous = teleportStack[teleportStack.length - 1];
    if (!previous) return;
    setTeleportStack((stack) => stack.slice(0, -1));
    setCourseResponse(previous.courseResponse);
    setScreen(previous.screen);
    setActiveCourseId(previous.activeCourseId);
    setActiveLessonId(previous.activeLessonId);
    setSlideIndex(previous.slideIndex);
    setLessonIntroOpen(previous.lessonIntroOpen);
    setError("");
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  const teleportTo = async (link: NonNullable<LearningLesson["sections"][number]["links"]>[number]) => {
    if (saving) return;
    if (link.targetType === "external" && link.url) {
      let url: URL;
      try { url = new URL(link.url); } catch { setError("This external learning link is invalid."); return; }
      if (url.protocol !== "https:") { setError("Only secure HTTPS links can be opened."); return; }
      window.open(url.toString(), "_blank", "noopener,noreferrer");
      return;
    }
    setTeleportStack((stack) => [...stack, { courseResponse, screen, activeCourseId, activeLessonId, slideIndex, lessonIntroOpen }]);
    setError("");
    setSaving(true);
    try {
      if (link.targetType === "course" && link.courseId) {
        await openCourse(link.courseId);
        return;
      }
      if ((link.targetType === "lesson" || link.targetType === "slide") && link.lessonId) {
        const fetchedDestination = normalizeLearningLesson(await fetchLearningLesson(link.lessonId));
        if (!fetchedDestination) throw new Error("The linked learning destination returned an invalid lesson structure.");
        let destination = fetchedDestination;
        if (currentUser && destination.progress === "not_started") {
          destination = normalizeLearningLesson(await startLearningLesson(link.lessonId)) ?? destination;
          applyLessonUpdate(destination);
        }
        setCourseResponse({ schemaVersion: 1, course: { id: "", title: "Linked learning content", summary: destination.summary, audience: "", outcomes: [], level: "introductory", estimatedMinutes: destination.estimatedMinutes, topicIds: [], skillIds: [], prerequisiteCourseIds: [], relatedCourseIds: [], version: 1, progress: { totalLessons: 1, completedLessons: destination.progress === "completed" ? 1 : 0, inProgressLessons: destination.progress === "in_progress" ? 1 : 0, percentComplete: destination.progress === "completed" ? 100 : 0, nextLessonId: destination.progress === "completed" ? null : destination.id } }, modules: [{ id: "linked-content", title: "Linked lesson", purpose: "Opened from a slide link.", lessonIds: [destination.id], lessons: [destination] }] });
        setActiveCourseId("");
        setActiveLessonId(destination.id);
        setSlideIndex(link.targetType === "slide" ? Math.max(0, destination.sections.findIndex((section) => section.id === link.slideId)) : 0);
        setLessonIntroOpen(link.targetType !== "slide");
        setScreen("reader");
        window.scrollTo({ top: 0, behavior: "instant" });
      }
    } catch (err) {
      setTeleportStack((stack) => stack.slice(0, -1));
      setError(err instanceof Error ? err.message : "The linked learning destination could not be opened.");
    } finally { setSaving(false); }
  };

  const completeCurrentLesson = async () => {
    if (!activeLesson || saving) return;
    if (!currentUser) { setAuthModalOpen(true); return; }
    setSaving(true);
    setError("");
    try {
      const updated = await completeLearningLesson(activeLesson.id);
      applyLessonUpdate(updated);

      const currentIndex = courseLessons.findIndex((lesson) => lesson.id === activeLesson.id);
      const courseNextLesson = currentIndex >= 0 ? courseLessons[currentIndex + 1] : undefined;
      const standaloneIndex = individualLessons.findIndex((lesson) => lesson.id === activeLesson.id);
      const standaloneNextLesson = !activeCourseId && standaloneIndex >= 0 ? individualLessons[standaloneIndex + 1] : undefined;
      const nextLesson = courseNextLesson ?? standaloneNextLesson;

      if (nextLesson) {
        try {
          // The backend independently checks the prerequisite completion before allowing this start.
          // Always ask the server for the next lesson after the prerequisite completes.
          // This also restores full lesson content for legacy in-progress records that were previously visible.
          const fetchedNextLesson = await fetchLearningLesson(nextLesson.id);
          const readyNextLesson = fetchedNextLesson.progress === "not_started"
            ? await startLearningLesson(nextLesson.id)
            : fetchedNextLesson;
          if (activeCourseId) applyLessonUpdate(readyNextLesson);
          else setCourseResponse(makeStandaloneCourseResponse(readyNextLesson));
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
          if (activeCourseId) {
            void fetchLearningCourse(activeCourseId)
              .then((res) => setCourseResponse(normalizeLearningCourseResponse(res, activeCourseId)))
              .catch(() => {});
          }
          void loadCatalog();
        }
      } else {
        setLessonIntroOpen(false);
        // Keep the learner in the completed course so they can move directly
        // to another course instead of being sent back to the library.
        setScreen(!activeCourseId && (isChallengeScoped || standalone) ? "library" : "course");
        void loadCatalog();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Your lesson could not be completed.");
    } finally {
      setSaving(false);
    }
  };

  const continueCourse = () => {
    if (!courseResponse) return;
    const lessons = [...new Map(courseResponse.modules.flatMap((module) => module.lessons).map((lesson) => [lesson.id, lesson])).values()];
    const next = lessons.find((lesson) => lesson.progress !== "completed") ?? lessons[0];
    if (next) void openLesson(next);
  };

  const nextPathwayCourse = useMemo(() => {
    if (!activeCourseId || !visibleCourses.length) return null;
    const currentIndex = visibleCourses.findIndex((course) => course.id === activeCourseId);
    if (currentIndex < 0) return null;
    return visibleCourses.slice(currentIndex + 1).find((course) => course.id !== activeCourseId) ?? null;
  }, [activeCourseId, visibleCourses]);

  // Firebase restores the persisted session asynchronously. Do not interpret
  // the initial null user as a signed-out visitor until authReady is true.
  // Embedded challenge preparation reads published learning content through
  // anonymous-capable trusted API endpoints. Do not hold the challenge details
  // hostage to global auth/profile hydration; learner progress can hydrate later.
  if (!authReady && !isChallengeScoped) {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-busy="true"
        className="mx-auto w-full max-w-[1180px] px-4 pb-12 pt-8 sm:px-6 sm:pt-10"
      >
        <header className="max-w-3xl">
          <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">QUIZARE · LEARN</p>
          <div className="mt-3 h-8 w-3/4 max-w-[360px] animate-pulse rounded-lg bg-neutral-200 dark:bg-white/10" />
          <div className="mt-3 h-4 w-full max-w-[520px] animate-pulse rounded bg-neutral-100 dark:bg-white/5" />
          <div className="mt-2 h-4 w-2/3 max-w-[360px] animate-pulse rounded bg-neutral-100 dark:bg-white/5" />
        </header>
        <section className="mt-8 overflow-hidden rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] sm:p-6">
          <div className="h-1.5 animate-pulse rounded-full bg-neutral-100 dark:bg-white/10" />
          <div className="mt-5 h-5 w-28 animate-pulse rounded-full bg-neutral-100 dark:bg-white/10" />
          <div className="mt-5 h-6 w-4/5 animate-pulse rounded bg-neutral-100 dark:bg-white/10" />
          <div className="mt-3 h-4 w-full animate-pulse rounded bg-neutral-100 dark:bg-white/5" />
          <div className="mt-2 h-4 w-3/4 animate-pulse rounded bg-neutral-100 dark:bg-white/5" />
          <div className="mt-8 h-2 animate-pulse rounded-full bg-neutral-100 dark:bg-white/10" />
          <div className="mt-5 h-11 animate-pulse rounded-xl bg-neutral-100 dark:bg-white/10" />
        </section>
        <span className="sr-only">Restoring your session and preparing your learning library…</span>
      </div>
    );
  }
  return (
    <div className={embedded ? "w-full min-w-0 py-4 sm:py-5" : "mx-auto w-full max-w-[1180px] px-4 pb-28 pt-6 sm:px-6 sm:pb-12 sm:pt-10"}>
      {!currentUser && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--quizare-accent-strong)]/30 bg-[var(--quizare-accent-ink)]/10 px-4 py-3 text-xs text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">
          <span>Preview published learning content. Sign in to save slide position, completion and feedback.</span>
          <button type="button" onClick={() => setAuthModalOpen(true)} className="min-h-11 rounded-lg bg-[var(--quizare-brand-ink)] px-3 font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Sign in</button>
        </div>
      )}
      {error && (
        <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-300/70 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-400/20 dark:bg-rose-950/20 dark:text-rose-200">
          <span>{error}</span>
          <button type="button" onClick={() => screen === "library" ? void loadCatalog() : activeCourseId ? void openCourse(activeCourseId) : void loadCatalog()} className="inline-flex items-center gap-1.5 font-semibold"><RefreshCw className="h-3.5 w-3.5" /> Retry</button>
        </div>
      )}

      {screen === "library" && (
        <>
          {challengeContext ? (
            <nav aria-label="Breadcrumb" className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200/80 pb-3 dark:border-white/10">
              <ol className="flex min-w-0 flex-wrap items-center gap-1 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                <li className="hidden sm:inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={challengeContext.onBackToDiscover}
                    className="inline-flex min-h-9 items-center rounded-md px-1 transition hover:text-[var(--quizare-brand-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--quizare-accent-strong)]/50 dark:hover:text-white"
                  >
                    Challenges
                  </button>
                  <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-neutral-400" />
                </li>
                <li className="inline-flex min-w-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={challengeContext.onBackToQuiz}
                    aria-label={`Back to ${challengeContext.quizTitle}`}
                    className="inline-flex min-h-10 min-w-0 items-center gap-1 rounded-lg px-1.5 py-1 font-semibold text-[var(--quizare-brand-ink)] transition hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--quizare-accent-strong)]/50 dark:text-white dark:hover:bg-white/10"
                  >
                    <ChevronLeft aria-hidden="true" className="h-3.5 w-3.5 shrink-0 sm:hidden" />
                    <span className="max-w-[min(54vw,360px)] truncate">{challengeContext.quizTitle}</span>
                  </button>
                  <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-neutral-400" />
                </li>
                <li aria-current="page" className="font-semibold text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">
                  Preparation
                </li>
              </ol>
              <button
                type="button"
                onClick={challengeContext.onBackToQuiz}
                className="inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-neutral-200 bg-white px-3 text-xs font-semibold text-[var(--quizare-brand-ink)] transition hover:border-[var(--quizare-accent-strong)]/50 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] dark:text-white"
              >
                <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
                Challenge details
              </button>
            </nav>
          ) : standalone ? (
            <PageBreadcrumb
              label={currentUser ? "My dashboard" : "Home"}
              mobileLabel={currentUser ? "Dashboard" : "Home"}
              onBack={() => navigate(currentUser ? "dashboard" : "home")}
              trailing={<span className="text-[10px] font-semibold text-[var(--quizare-brand-ink)] dark:text-white" aria-current="page">Learn</span>}
              className="mb-4"
            />
          ) : null}
          <header className="max-w-3xl">
            <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">PREPARE · STUDY · COMPETE</p>
            <h1 className="mt-2 text-[13px] font-semibold leading-[1.3] tracking-tight text-[var(--quizare-brand-ink)] dark:text-white sm:text-2xl">{title ?? "Prepare with purpose."}</h1>
            <p className="mt-1.5 max-w-2xl text-[10px] leading-[1.55] text-neutral-600 dark:text-neutral-400 sm:text-sm sm:leading-6">{description ?? "Follow the challenge syllabus, study its lessons and build confidence before competition day."}</p>
          </header>
          {!loading && (visibleCourses.length > 0 || individualLessons.length > 0) && (() => {
            const totalLessons = pathwayStats.totalLessons;
            const completedLessons = pathwayStats.completedLessons;
            const completion = pathwayStats.percentComplete;
            const firstCourse = visibleCourses[0];
            const continueLabel = latestResumeLesson ? "Continue your lesson" : firstCourse ? "Explore your learning path" : "Explore lessons";
            return (
              <section className="mt-5 overflow-hidden rounded-2xl bg-[var(--quizare-brand-ink)] p-5 text-white sm:mt-6 sm:grid sm:grid-cols-[1.2fr_.8fr] sm:items-center sm:gap-6 sm:p-7" aria-label="Learning overview">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--quizare-accent-ink)]">YOUR LEARNING SPACE</p>
                  <h2 className="mt-2 text-xl font-bold leading-tight tracking-tight sm:text-2xl">{title ?? "Get ready to compete."}</h2>
                  <p className="mt-2 max-w-xl text-xs leading-6 text-white/75 sm:text-sm">{description ?? "Build your understanding topic by topic, practise what you learn and prepare with confidence."}</p>
                  <div className="mt-5 flex flex-wrap gap-2">
                    <button type="button" disabled={courseLoading} onClick={() => latestResumeLesson ? void openStandaloneLesson(latestResumeLesson.id) : firstCourse ? void openCourse(firstCourse.id) : individualLessons[0] ? void openStandaloneLesson(individualLessons[0].id) : undefined} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 text-xs font-bold text-[var(--quizare-brand-ink)] disabled:opacity-60">{continueLabel}<ArrowRight className="h-4 w-4"/></button>
                    <button
                      type="button"
                      onClick={() => { if (practiceTopic) void beginPractice(practiceTopic.id, "PRACTICE"); }}
                      disabled={practiceBusy || !practiceTopic}
                      aria-describedby={!practiceTopic && taxonomy.length > 0 ? "learn-practice-unavailable" : undefined}
                      className="inline-flex min-h-11 items-center rounded-xl border border-white/25 px-4 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      Try practice
                    </button>
                  </div>
                  {!practiceTopic && taxonomy.length > 0 && (
                    <p id="learn-practice-unavailable" className="mt-2 text-[10px] leading-4 text-white/65">
                      Practice is not configured for this learning pathway yet.
                    </p>
                  )}
                </div>
                <div className="mt-6 flex items-center justify-start gap-4 sm:mt-0 sm:justify-center">
                  <div className="grid h-28 w-28 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(var(--quizare-accent-ink) ${completion * 3.6}deg, rgba(255,255,255,.18) 0deg)` }}>
                    <div className="grid h-[88px] w-[88px] place-items-center rounded-full bg-[var(--quizare-brand-ink)] text-center"><strong className="block text-2xl tabular-nums">{completion}%</strong><span className="text-[9px] text-white/70">completed</span></div>
                  </div>
                  <p className="max-w-32 text-[11px] leading-5 text-white/75">{completion === 100 ? "You've completed this learning pathway. Revisit lessons or keep practising." : "Every lesson completed builds your preparation. Keep moving forward."}</p>
                </div>
              </section>
            );
          })()}
          {!loading && (visibleCourses.length > 0 || individualLessons.length > 0) && (
            <nav aria-label="Learning sections" className={embedded ? "sticky top-16 z-40 mt-5 grid w-full grid-cols-3 gap-1 rounded-xl border border-neutral-200/80 bg-white/95 p-1 shadow-md backdrop-blur supports-[backdrop-filter]:bg-white/90 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)]/95 sm:top-20" : "sticky top-16 z-40 -mx-4 mt-5 grid w-[calc(100%+2rem)] grid-cols-3 gap-1 border-y border-neutral-200/80 bg-white/95 px-4 py-2 shadow-md backdrop-blur supports-[backdrop-filter]:bg-white/90 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)]/95 sm:top-20 sm:-mx-6 sm:w-[calc(100%+3rem)] sm:px-6"}>
              {taxonomy.some((node) => node.level === "SUBJECT") && (
                <a href="#learn-study" onClick={() => setActiveLearnSection("study")} aria-current={activeLearnSection === "study" ? "location" : undefined} className={learnSectionLinkClass(activeLearnSection === "study")}>Study</a>
              )}
              {taxonomy.some((node) => node.level === "SUBJECT") && (
                <a href="#learn-practice" onClick={() => setActiveLearnSection("practice")} aria-current={activeLearnSection === "practice" ? "location" : undefined} className={learnSectionLinkClass(activeLearnSection === "practice")}>Practice</a>
              )}
              <a href="#learn-progress" onClick={() => setActiveLearnSection("progress")} aria-current={activeLearnSection === "progress" ? "location" : undefined} className={learnSectionLinkClass(activeLearnSection === "progress")}>Progress</a>
            </nav>
          )}
          {taxonomy.some((node) => node.level === "SUBJECT") && (
            <section id="learn-study" className="mt-7 scroll-mt-24" aria-label="Study topics">
              <div className="mb-3">
                <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">STUDY TOPICS</p>
                <h2 className="mt-1 type-section-title text-[var(--quizare-brand-ink)] dark:text-white">Build your understanding.</h2>
                <p className="mt-1 type-helper text-neutral-500 dark:text-neutral-400">Choose a topic to open its guided lessons. You can practise it separately whenever you're ready.</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {taxonomy.filter((node) => node.level === "TOPIC" && (topicIds.length ? topicIds.includes(node.id) : visibleCourses.some((course) => Array.isArray(course.topicIds) && course.topicIds.includes(node.id)))).map((topic) => {
                  const subject = taxonomy.find((node) => node.id === topic.parentId);
                  const course = visibleCourses.find((item) => Array.isArray(item.topicIds) && item.topicIds.includes(topic.id));
                  const progress = course?.progress;
                  const hasPublishedLessons = Boolean(course && progress && progress.totalLessons > 0);
                  const percent = progress?.percentComplete ?? 0;
                  return (
                    <article key={topic.id} className="rounded-2xl border border-neutral-200 bg-white p-3.5 text-left shadow-sm shadow-neutral-900/[0.02] dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] sm:p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">{subject?.name ?? "Challenge topic"}</p>
                          <h3 className="mt-1 text-sm font-semibold text-[var(--quizare-brand-ink)] dark:text-white">{topic.name}</h3>
                        </div>
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--quizare-accent-muted-surface)] text-[var(--quizare-accent-deep)] dark:bg-[var(--quizare-accent-ink)]/10 dark:text-[var(--quizare-accent-ink)]"><BookOpen className="h-4 w-4"/></span>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-[11px] leading-[1.45rem] text-neutral-500 dark:text-neutral-400">{topic.description ?? course?.summary ?? "Explore lessons and build confidence in this topic."}</p>
                      <div className="mt-2.5 flex items-center justify-between text-[10px] text-neutral-500 dark:text-neutral-400">
                        <span>{hasPublishedLessons ? progress?.completedLessons + " of " + progress?.totalLessons + " lessons complete" : "No lessons published yet"}</span>
                        {hasPublishedLessons && <span className="font-semibold tabular-nums text-[var(--quizare-brand-ink)] dark:text-white">{percent}%</span>}
                      </div>
                      {hasPublishedLessons && <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-neutral-100 dark:bg-white/10"><div className="h-full rounded-full bg-[var(--quizare-accent-burnt)]" style={{ width: percent + "%" }}/></div>}
                      <button type="button" disabled={!hasPublishedLessons || courseLoading} onClick={() => course && hasPublishedLessons && void openCourse(course.id)} className="mt-3 inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-lg bg-[var(--quizare-brand-ink)] px-3 text-[11px] font-semibold text-white transition-[filter] hover:brightness-90 active:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--quizare-accent-strong)]/60 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">{!hasPublishedLessons ? "Lessons coming soon" : progress?.inProgressLessons ? "Continue topic" : progress?.completedLessons ? "Review topic" : "Explore topic"}{hasPublishedLessons && <ArrowRight className="h-3.5 w-3.5"/>}</button>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {taxonomy.some((node) => node.level === "SUBJECT") && (
            <section id="learn-practice" className="mt-7 scroll-mt-24" aria-label="Practice and mock challenges">
              <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                <div><p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">PRACTISE · IMPROVE</p><h2 className="mt-1 type-section-title text-[var(--quizare-brand-ink)] dark:text-white">Test what you know</h2><p className="mt-1 type-helper text-neutral-500 dark:text-neutral-400">Independent practice from approved questions. Answers and explanations appear only after you submit.</p></div>
                {practiceSummary && <div className="rounded-xl bg-[var(--quizare-learn-surface-soft)] px-3 py-2 text-right dark:bg-[var(--quizare-learn-surface-dark)]"><p className="text-[9px] font-semibold uppercase tracking-wider text-neutral-500">Practice accuracy</p><p className="text-lg font-bold tabular-nums text-[var(--quizare-brand-ink)] dark:text-white">{practiceSummary.summary.accuracyPercent}%</p><p className="text-[9px] text-neutral-500">{practiceSummary.summary.answered} answered</p></div>}
              </div>
              <div className="space-y-2">
                {taxonomy.filter((node) => node.level === "TOPIC" && (topicIds.length ? topicIds.includes(node.id) : visibleCourses.some((course) => Array.isArray(course.topicIds) && course.topicIds.includes(node.id)))).map((topic) => {
                  const subject = taxonomy.find((node) => node.id === topic.parentId);
                  const stats = practiceSummary?.topics.find((item) => item.topicId === topic.id);
                  return <article key={topic.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white px-3.5 py-3 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)]">
                    <div className="min-w-0"><h3 className="text-xs font-semibold text-[var(--quizare-brand-ink)] dark:text-white">{topic.name}</h3><p className="mt-1 text-[10px] text-neutral-500 dark:text-neutral-400">{subject?.name ?? "Challenge topic"}{stats ? " · " + stats.accuracyPercent + "% accuracy · " + stats.answered + " answers" : " · Start with a practice set"}</p></div>
                    <div className="flex shrink-0 gap-2"><button type="button" disabled={practiceBusy} onClick={() => void beginPractice(topic.id, "PRACTICE")} className="inline-flex min-h-9 items-center rounded-lg bg-[var(--quizare-brand-ink)] px-3 text-[10px] font-semibold text-white disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Practise</button><button type="button" disabled={practiceBusy} onClick={() => void beginPractice(topic.id, "MOCK")} className="inline-flex min-h-9 items-center rounded-lg border border-[var(--quizare-accent-strong)]/40 px-3 text-[10px] font-semibold text-[var(--quizare-accent-deep)] disabled:opacity-50 dark:text-[var(--quizare-accent-ink)]">Mock</button></div>
                  </article>;
                })}
              </div>
            </section>
          )}
          <section id="learn-progress" aria-label="Your learning progress" className="mt-8 scroll-mt-28">
            <div className="mb-4">
              <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">YOUR LEARNING JOURNEY</p>
              <h2 className="mt-1 type-section-title text-[var(--quizare-brand-ink)] dark:text-white">Track your progress.</h2>
              <p className="mt-1 type-helper text-neutral-500 dark:text-neutral-400">See what you have completed, pick up where you left off and revisit areas that need more practice.</p>
            </div>
          {!loading && (visibleCourses.length > 0 || individualLessons.length > 0) && (
            <section aria-label="Learning statistics" className="mt-5 grid grid-cols-3 gap-2 rounded-2xl border border-neutral-200 bg-white p-3 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] sm:mt-6 sm:gap-4 sm:p-4">
              <div><p className="text-[9px] font-semibold uppercase tracking-[0.1em] text-neutral-500 dark:text-neutral-400 sm:text-[10px]">Lessons</p><p className="mt-1 text-lg font-bold tabular-nums text-[var(--quizare-brand-ink)] dark:text-white">{pathwayStats.totalLessons}</p><p className="text-[9px] text-neutral-500 dark:text-neutral-400 sm:text-[10px]">in this pathway</p></div>
              <div><p className="text-[9px] font-semibold uppercase tracking-[0.1em] text-neutral-500 dark:text-neutral-400 sm:text-[10px]">Completed</p><p className="mt-1 text-lg font-bold tabular-nums text-[var(--quizare-brand-ink)] dark:text-white">{pathwayStats.completedLessons}</p><p className="text-[9px] text-neutral-500 dark:text-neutral-400 sm:text-[10px]">lessons finished</p></div>
              <div><p className="text-[9px] font-semibold uppercase tracking-[0.1em] text-neutral-500 dark:text-neutral-400 sm:text-[10px]">Progress</p><p className="mt-1 text-lg font-bold tabular-nums text-[var(--quizare-brand-ink)] dark:text-white">{pathwayStats.percentComplete}%</p><p className="text-[9px] text-neutral-500 dark:text-neutral-400 sm:text-[10px]">completed</p></div>
            </section>
          )}

          {currentUser && savedMistakes.length > 0 && (
            <section id="learn-progress-review" className="mt-7" aria-label="Saved mistakes">
              <div className="mb-3"><p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">REVISION LIST</p><h2 className="mt-1 type-section-title text-[var(--quizare-brand-ink)] dark:text-white">Mistakes to revisit</h2><p className="mt-1 type-helper text-neutral-500 dark:text-neutral-400">Questions you missed in practice, saved with their explanations.</p></div>
              <button type="button" disabled={practiceBusy} onClick={() => void retrySavedMistakes()} className="mb-3 inline-flex min-h-10 items-center gap-2 rounded-lg bg-[var(--quizare-brand-ink)] px-3.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"><RefreshCw className="h-3.5 w-3.5"/> Retry saved mistakes ({savedMistakes.length})</button>
              <div className="space-y-2">{savedMistakes.map((mistake) => <article key={mistake.id} className="rounded-xl border border-neutral-200 bg-white p-3 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)]"><p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">{mistake.topicName}</p><div className="flow-root"><button type="button" onClick={() => void markMistakeReviewed(mistake.id)} className="float-right ml-3 mb-1 inline-flex min-h-8 shrink-0 items-center rounded-lg border border-neutral-200 px-2.5 text-[10px] font-semibold text-neutral-600 transition hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--quizare-accent-strong)]/60 dark:border-white/10 dark:text-neutral-300 dark:hover:bg-white/5">Reviewed</button><p className="mt-1.5 text-[13px] font-semibold leading-[1.55] text-[var(--quizare-brand-ink)] dark:text-white">{mistake.question.stem}</p><p className="mt-2 text-[11px] leading-[1.65] text-neutral-600 dark:text-neutral-300">{mistake.explanation}</p></div></article>)}</div>
            </section>
          )}

          {loading ? (
            <div className="mt-8 flex min-h-48 items-center justify-center gap-2 text-sm text-neutral-500">
              <LoaderCircle className="h-4 w-4 animate-spin" /> Loading your learning library…
            </div>
          ) : visibleCourses.length || individualLessons.length > 0 ? (
            <section className="mt-6 sm:mt-7">
              <div className="mb-2.5 flex items-center justify-between">
                <h2 className="text-[11px] font-semibold text-[var(--quizare-brand-ink)] dark:text-white sm:text-sm">Preparation pathway</h2>
                <span className="text-[10px] text-neutral-500 dark:text-neutral-400 sm:text-xs">{(() => { const linkedVisible = visibleCourses.filter((course) => linkedCourseIds.has(course.id)).length; return `${linkedVisible} linked · ${Math.max(0, visibleCourses.length - linkedVisible)} prerequisites`; })()}</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
              {individualLessons.map((lesson) => (
                <article key={lesson.id} className="overflow-hidden rounded-2xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-[var(--quizare-surface-ink)]">
                  <div className="p-3.5 sm:p-6">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex rounded-full bg-[var(--quizare-accent-muted-surface)] px-1.5 py-[2px] text-[10px] font-semibold uppercase leading-none tracking-[0.09em] text-[var(--quizare-accent-deep)] dark:bg-[var(--quizare-accent-ink)]/10 dark:text-[var(--quizare-accent-ink)] sm:px-2 sm:py-0.5 sm:text-[10px]">Standalone lesson</span>
                      {lesson.progress === "completed" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300 sm:text-[10px]"><CheckCircle2 className="h-3 w-3" /> Completed</span>
                      ) : lesson.progress === "in_progress" ? (
                        <span className="rounded-full bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-700 dark:bg-amber-950/30 dark:text-amber-300 sm:text-[10px]">In progress</span>
                      ) : null}
                    </div>
                    <h2 className="mt-2.5 text-[13px] font-semibold leading-[1.3] tracking-tight text-[var(--quizare-brand-ink)] dark:text-white sm:mt-4 sm:text-lg sm:leading-6">{lesson.title}</h2>
                    <p className="mt-1.5 text-[10px] leading-[1.55] text-neutral-600 dark:text-neutral-400 sm:mt-2 sm:text-sm sm:leading-6">{lesson.summary}</p>
                    <p className="mt-2.5 text-[10px] leading-4 text-neutral-500 dark:text-neutral-400 sm:mt-4 sm:text-xs">{lesson.estimatedMinutes} min · {(lesson.sections ?? []).length} slides</p>
                    <button type="button" disabled={courseLoading} aria-busy={openingLessonId === lesson.id} onClick={() => void openStandaloneLesson(lesson.id)} className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--quizare-brand-ink)] px-3 py-2 text-[10px] font-semibold text-white disabled:cursor-wait disabled:opacity-70 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)] sm:mt-5 sm:min-h-11 sm:gap-2 sm:px-4 sm:py-2.5 sm:text-sm">{openingLessonId === lesson.id ? <><LoaderCircle className="h-3 w-3 animate-spin sm:h-4 sm:w-4" /> Opening lesson…</> : <>Open lesson <ArrowRight className="h-3 w-3 sm:h-4 sm:w-4"/></>}</button>
                  </div>
                </article>
              ))}
                {visibleCourses.map((course) => (
                  <article key={course.id} className="overflow-hidden rounded-2xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-[var(--quizare-surface-ink)]">
                    <div className="p-5 sm:p-6">
                      <div className="flex flex-wrap items-center justify-start gap-2">
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-[var(--quizare-accent-muted-surface)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--quizare-accent-deep)] dark:bg-[var(--quizare-accent-ink)]/10 dark:text-[var(--quizare-accent-ink)]">{course.level}</span>
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-[var(--quizare-brand-soft)] px-2.5 py-1 text-[10px] font-semibold text-[var(--quizare-brand-muted)] dark:bg-[var(--quizare-brand-muted)]/20 dark:text-[var(--quizare-success-text)]">{linkedCourseIds.has(course.id) ? "Linked to this challenge" : "Required prerequisite"}</span>
                        <span className="ml-auto shrink-0 whitespace-nowrap text-[11px] text-neutral-500 dark:text-neutral-400">{course.estimatedMinutes} min</span>
                      </div>
                      <h2 className="mt-4 text-lg font-semibold leading-6 tracking-tight text-[var(--quizare-brand-ink)] dark:text-white">{course.title}</h2>
                      <p className="mt-2 line-clamp-3 text-sm leading-6 text-neutral-600 dark:text-neutral-400">{course.summary}</p>
                      <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-xs text-neutral-500 dark:text-neutral-400">
                        <span className="inline-flex items-center gap-1.5"><BookOpen className="h-3.5 w-3.5" /> {course.lessonCount ?? course.progress.totalLessons} lessons</span>
                        <span className="inline-flex items-center gap-1.5"><GraduationCap className="h-3.5 w-3.5" /> {course.moduleCount ?? course.modules?.length ?? 0} modules</span>
                      </div>
                      <div className="mt-5">
                        <div className="mb-2 flex justify-between text-xs">
                          <span className="text-neutral-500 dark:text-neutral-400">{course.progress.completedLessons} of {course.progress.totalLessons} completed</span>
                          <span className="font-semibold tabular-nums text-[var(--quizare-brand-ink)] dark:text-white">{course.progress.percentComplete}%</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-neutral-100 dark:bg-white/10">
                          <div className="h-full rounded-full bg-[var(--quizare-accent-burnt)]" style={{ width: course.progress.percentComplete + "%" }} />
                        </div>
                      </div>
                      <button type="button" onClick={() => void openCourse(course.id)} className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--quizare-brand-hover-deep)] dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)] dark:hover:bg-[var(--quizare-accent-hover)]">
                        {course.progress.completedLessons || course.progress.inProgressLessons ? "Continue course" : "Explore course"} <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ) : (
            <div className="mt-8 rounded-2xl border border-dashed border-neutral-300 p-8 text-center dark:border-white/15">
              <BookOpen className="mx-auto h-6 w-6 text-neutral-400" />
              <h2 className="mt-3 text-base font-semibold text-[var(--quizare-brand-ink)] dark:text-white">Your library is being prepared</h2>
              <p className="mt-2 text-sm text-neutral-500 dark:text-neutral-400">Published courses will appear here as they become available.</p>
            </div>
          )}

          </section>
        </>
      )}

      {screen === "course" && (
        <div className="mx-auto max-w-[920px]">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <PageBreadcrumb
              label={challengeContext ? "Preparation" : "Learning library"}
              mobileLabel={challengeContext ? "Preparation" : "Library"}
              onBack={() => { embeddedScrollPosition.current = window.scrollY; setScreen("library"); }}
              trailing={courseResponse ? <span className="max-w-[min(52vw,420px)] truncate text-[10px] font-semibold text-[var(--quizare-brand-ink)] dark:text-white" aria-current="page">{courseResponse.course.title}</span> : undefined}
            />
            <div className="flex flex-wrap items-center gap-2">
              {challengeContext && (
                <button
                  type="button"
                  onClick={challengeContext.onBackToQuiz}
                  className="inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border border-neutral-200 bg-white px-3 text-xs font-semibold text-[var(--quizare-brand-ink)] transition hover:border-[var(--quizare-accent-strong)]/50 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] dark:text-white"
                >
                  <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
                  Challenge details
                </button>
              )}
              {teleportStack.length > 0 && <button type="button" onClick={returnFromTeleport} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--quizare-accent-strong)]/40 bg-[var(--quizare-accent-ink)]/10 px-3 py-2 text-xs font-semibold text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]"><CornerUpLeft className="h-3.5 w-3.5"/>Return to previous slide</button>}
            </div>
          </div>
          {courseLoading || !courseResponse ? (
            <div className="flex min-h-56 items-center justify-center gap-2 text-sm text-neutral-500"><LoaderCircle className="h-4 w-4 animate-spin" /> Loading course overview…</div>
          ) : (
            <>
              <section className="overflow-hidden rounded-2xl border border-[var(--quizare-learn-panel-border)] bg-gradient-to-br from-[var(--quizare-learn-panel-deep)] to-[var(--quizare-learn-canvas-dark)] p-4 text-white sm:p-7">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="type-eyebrow text-[var(--quizare-accent-ink)]">Course overview · {courseResponse.course.level}</span>
                  <span className="inline-flex items-center gap-1.5 type-helper text-white/65"><Clock3 className="h-3.5 w-3.5" /> {courseResponse.course.estimatedMinutes} min</span>
                </div>
                <h1 className="mt-3 max-w-2xl type-page-title text-white">{courseResponse.course.title}</h1>
                <p className="mt-2 max-w-2xl type-field-label leading-6 text-white/70">{courseResponse.course.summary}</p>
                <p className="mt-2 type-helper leading-5 text-white/55">Designed for {courseResponse.course.audience}</p>
                <div className="mt-4 flex flex-wrap gap-4 type-helper text-white/70">
                  <span>{courseResponse.course.progress.totalLessons} lessons</span>
                  <span>{courseResponse.modules.length} modules</span>
                  <span>{courseResponse.course.progress.completedLessons} completed</span>
                </div>
                <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/15">
                  <div className="h-full rounded-full bg-[var(--quizare-accent-ink)]" style={{ width: courseResponse.course.progress.percentComplete + "%" }} />
                </div>
              </section>

              <section className="mt-7">
                <div className="mb-3 flex items-end justify-between gap-3">
                  <div>
                    <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">Your study plan</p>
                    <h2 className="mt-1 type-section-title text-[var(--quizare-brand-ink)] dark:text-white">Course lessons</h2>
                  </div>
                  <span className="type-helper text-neutral-500 dark:text-neutral-400">{courseResponse.course.progress.completedLessons}/{courseResponse.course.progress.totalLessons} complete</span>
                </div>
                <div className="space-y-4">
                  {courseResponse.modules.map((module, moduleIndex) => (
                    <section key={module.id} className="rounded-2xl border border-neutral-200 bg-white p-3.5 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] sm:p-5">
                      <div className="mb-3 flex items-start gap-3">
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--quizare-accent-muted-surface)] text-xs font-bold text-[var(--quizare-accent-deep)] dark:bg-[var(--quizare-accent-ink)]/10 dark:text-[var(--quizare-accent-ink)]">{String(moduleIndex + 1).padStart(2, "0")}</span>
                        <div className="min-w-0">
                          <h3 className="type-card-title text-[var(--quizare-brand-ink)] dark:text-white">{module.title}</h3>
                          <p className="mt-1 type-helper leading-5 text-neutral-500 dark:text-neutral-400">{module.purpose}</p>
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
                                className="flex min-h-[60px] w-full items-center gap-3 rounded-xl border border-transparent px-3 py-2.5 text-left transition enabled:hover:border-neutral-200 enabled:hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-55 dark:enabled:hover:border-white/10 dark:enabled:hover:bg-white/5"
                              >
                                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-neutral-200 text-[11px] font-semibold text-neutral-500 dark:border-white/15 dark:text-neutral-400">
                                  {isLocked
                                    ? <LockKeyhole className="h-3.5 w-3.5" />
                                    : lesson.progress === "completed"
                                      ? <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                                      : String(lessonIndex + 1).padStart(2, "0")}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="flex flex-wrap items-center gap-2 type-card-title leading-5 text-[var(--quizare-brand-ink)] dark:text-white"><span>{lesson.title}</span>{linkedLessonIds.has(lesson.id) && <span className="rounded-full bg-[var(--quizare-accent-ink)]/20 px-2 py-0.5 text-[10px] font-bold leading-3 text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">Linked to this challenge</span>}</span>
                                  <span className="mt-1 block type-helper text-neutral-500 dark:text-neutral-400">
                                    {isLocked ? "Locked · Complete the previous lesson first" : statusLabel(lesson.progress) + " · " + lesson.estimatedMinutes + " min"}
                                  </span>
                                </span>
                                {isLocked ? <LockKeyhole className="h-4 w-4 shrink-0 text-neutral-400" /> : <ChevronRight className="h-4 w-4 shrink-0 text-neutral-400" />}
                              </button>
                            </li>
                          );
                        })}
                      </ol>
                    </section>
                  ))}
                </div>
              </section>
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[var(--quizare-learn-surface-soft)] p-3.5 dark:bg-[var(--quizare-surface-ink)] sm:p-4">
                <p className="type-helper leading-5 text-neutral-600 dark:text-neutral-400">Pick up where you left off. Your lesson and slide progress follows your account.</p>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={continueCourse} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--quizare-brand-ink)] px-3.5 py-2 type-helper font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">
                    {courseResponse.course.progress.completedLessons === courseResponse.course.progress.totalLessons ? "Review lessons" : "Continue learning"} <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  {courseResponse.course.progress.totalLessons > 0 &&
                    courseResponse.course.progress.completedLessons === courseResponse.course.progress.totalLessons &&
                    nextPathwayCourse && (
                      <button type="button" onClick={() => void openCourse(nextPathwayCourse.id)} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--quizare-accent-strong)]/50 px-3.5 py-2 type-helper font-semibold text-[var(--quizare-brand-ink)] dark:text-[var(--quizare-accent-ink)]">
                        Next course: {nextPathwayCourse.title} <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {screen === "results" && practiceSession && practiceMode === "MOCK" && (
        <section className="mx-auto max-w-[680px] rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] sm:p-8" aria-labelledby="mock-results-title">
          <PageBreadcrumb
            label="Learning library"
            mobileLabel="Learn"
            onBack={() => { setPracticeSession(null); setPracticeResult(null); setPracticeSelection([]); setScreen("library"); void refreshPracticeSummary(); }}
            trailing={<span className="max-w-[48vw] truncate text-[10px] font-semibold text-[var(--quizare-brand-ink)] dark:text-white" aria-current="page">{practiceSession.topicName} · Results</span>}
            className="mb-5"
          />
          <div className="text-center">
            <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">{practiceSession.status === "EXPIRED" ? "TIME EXPIRED" : "MOCK CHALLENGE COMPLETE"}</p>
            <h1 id="mock-results-title" className="mt-2 text-2xl font-bold tracking-tight text-[var(--quizare-brand-ink)] dark:text-white">{practiceSession.status === "EXPIRED" ? "Your time is up" : "Mock results"}</h1>
            <p className="mt-2 text-sm text-neutral-500 dark:text-neutral-400">{practiceSession.topicName} · {practiceSession.questionCount} questions</p>
            <p className="mt-6 text-5xl font-bold tabular-nums text-[var(--quizare-brand-ink)] dark:text-white">{practiceSession.answeredCount ? Math.round((practiceSession.correctCount / practiceSession.answeredCount) * 100) : 0}<span className="text-2xl">%</span></p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">Accuracy across questions answered</p>
          </div>
          <div className="mt-7 grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-neutral-50 p-3 text-center dark:bg-white/5"><p className="text-xl font-bold tabular-nums text-[var(--quizare-brand-ink)] dark:text-white">{practiceSession.correctCount}</p><p className="mt-1 text-[10px] text-neutral-500">Correct</p></div>
            <div className="rounded-xl bg-neutral-50 p-3 text-center dark:bg-white/5"><p className="text-xl font-bold tabular-nums text-[var(--quizare-brand-ink)] dark:text-white">{practiceSession.answeredCount - practiceSession.correctCount}</p><p className="mt-1 text-[10px] text-neutral-500">Incorrect</p></div>
            <div className="rounded-xl bg-neutral-50 p-3 text-center dark:bg-white/5"><p className="text-xl font-bold tabular-nums text-[var(--quizare-brand-ink)] dark:text-white">{practiceSession.questionCount - practiceSession.answeredCount}</p><p className="mt-1 text-[10px] text-neutral-500">Unanswered</p></div>
          </div>
          <p className="mt-4 text-center text-xs leading-5 text-neutral-500 dark:text-neutral-400">{practiceSession.status === "EXPIRED" ? "Only answers submitted before the deadline are included. This mock does not affect your official competition record." : "This is a learning assessment only. It does not affect your official competition record."}</p>
          {savedMistakes.length > 0 && <button type="button" disabled={practiceBusy} onClick={() => void retrySavedMistakes()} className="mt-6 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[var(--quizare-accent-strong)]/40 px-4 text-sm font-semibold text-[var(--quizare-accent-deep)] disabled:opacity-50 dark:text-[var(--quizare-accent-ink)]"><RefreshCw className="h-4 w-4"/> Retry missed questions ({savedMistakes.length})</button>}
          <button type="button" onClick={() => { setPracticeSession(null); setPracticeResult(null); setPracticeSelection([]); setScreen("library"); void refreshPracticeSummary(); }} className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-sm font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Return to Learn</button>
        </section>
      )}

      {screen === "practice" && practiceSession && activePracticeQuestion && (
        <section className="mx-auto max-w-[760px] rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] sm:p-7" aria-label="Practice session">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <PageBreadcrumb
              label="Learning library"
              mobileLabel="Learn"
              onBack={() => { setPracticeSession(null); setPracticeResult(null); setPracticeSelection([]); setScreen("library"); void refreshPracticeSummary(); }}
              trailing={<span className="max-w-[42vw] truncate text-[10px] font-semibold text-[var(--quizare-brand-ink)] dark:text-white" aria-current="page">{practiceSession.topicName}</span>}
            />
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">{practiceMode === "MOCK" ? "Mock challenge" : "Practice"} · {practiceIndex + 1}/{practiceSession.questionCount}</span>
          </div>
          {practiceMode === "MOCK" && <p role="timer" aria-live="off" className={"mt-3 text-right text-xs font-bold tabular-nums " + (mockSecondsRemaining <= 60 ? "text-rose-600 dark:text-rose-300" : "text-neutral-500 dark:text-neutral-400")}>Time remaining: {Math.floor(mockSecondsRemaining / 60)}:{String(mockSecondsRemaining % 60).padStart(2, "0")}</p>}
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-neutral-100 dark:bg-white/10"><div className="h-full rounded-full bg-[var(--quizare-accent-burnt)]" style={{ width: ((practiceIndex + 1) / practiceSession.questionCount * 100) + "%" }}/></div>
          <p className="mt-6 text-[10px] font-bold uppercase tracking-wider text-neutral-500">{activePracticeQuestion.difficulty.replaceAll("_", " ")} · {activePracticeQuestion.questionType.replaceAll("_", " ")}</p>
          <h2 className="mt-2 text-base font-semibold leading-7 text-[var(--quizare-brand-ink)] dark:text-white sm:text-lg">{activePracticeQuestion.stem}</h2>
          <div className="mt-5 space-y-2">{activePracticeQuestion.options.map((option) => {
            const selected = practiceSelection.includes(option.id);
            const correct = practiceResult?.correctOptionIds.includes(option.id) ?? false;
            return <button key={option.id} type="button" disabled={Boolean(practiceResult) || practiceBusy} aria-pressed={selected} onClick={() => setPracticeSelection((previous) => activePracticeQuestion.questionType === "MULTIPLE_CHOICE" ? (selected ? previous.filter((id) => id !== option.id) : [...previous, option.id]) : [option.id])} className={"flex min-h-12 w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-left text-xs transition " + (practiceResult && correct ? "border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200" : selected ? "border-[var(--quizare-accent-strong)] bg-[var(--quizare-accent-ink)]/15 text-[var(--quizare-brand-ink)] dark:text-white" : "border-neutral-200 text-neutral-700 dark:border-white/10 dark:text-neutral-200")}>
              <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-current text-[9px]">{String.fromCharCode(65 + activePracticeQuestion.options.indexOf(option))}</span><span className="flex-1">{option.text}</span>{practiceResult && correct && <CheckCircle2 className="h-4 w-4"/>}
            </button>;
          })}</div>
          {practiceResult ? <div className="mt-5 rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-white/10 dark:bg-white/5"><p className={"text-sm font-bold " + (practiceResult.correct ? "text-emerald-700 dark:text-emerald-300" : "text-amber-700 dark:text-amber-300")}>{practiceResult.correct ? "Correct answer" : "Not quite — review the explanation"}</p><p className="mt-2 text-xs leading-6 text-neutral-700 dark:text-neutral-300">{practiceResult.explanation}</p><p className="mt-3 text-[10px] text-neutral-500">Score: {practiceResult.correctCount} correct from {practiceResult.answeredCount} answered.</p></div> : <p className="mt-3 text-[10px] text-neutral-500">{activePracticeQuestion.questionType === "MULTIPLE_CHOICE" ? "Select all correct options." : "Choose one answer."}</p>}
          {practiceResult ? <button type="button" onClick={nextPracticeQuestion} className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-sm font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">{practiceIndex + 1 === practiceSession.questionCount ? (practiceMode === "MOCK" ? "View mock results" : "Finish session") : "Next question"} <ArrowRight className="h-4 w-4"/></button> : <button type="button" disabled={!practiceSelection.length || practiceBusy || (practiceMode === "MOCK" && mockSecondsRemaining <= 0)} onClick={() => void submitPractice()} className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-sm font-semibold text-white disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">{practiceBusy ? <LoaderCircle className="h-4 w-4 animate-spin"/> : null} Check answer</button>}
        </section>
      )}

      {screen === "reader" && activeLesson && lessonIntroOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/75 px-4 py-6 backdrop-blur-sm" >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="lesson-intro-title"
            aria-describedby="lesson-intro-summary"
            className="my-auto w-full max-w-[560px] rounded-3xl border border-white/10 bg-[var(--quizare-surface-ink)] p-4 text-white shadow-2xl shadow-black/40 sm:p-7"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 type-eyebrow text-[var(--quizare-accent-ink)]">
                <span>{activeLesson.estimatedMinutes} min lesson</span>
                <span aria-hidden="true">·</span>
                <span>{statusLabel(activeLesson.progress)}</span>
              </div>
              <button type="button" aria-label="Close lesson introduction" onClick={() => {
                setLessonIntroOpen(false);
                setScreen((isChallengeScoped || standalone) && !activeCourseId ? "library" : "course");
              }} className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/15 text-white/75 transition hover:bg-white/10 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <h1 id="lesson-intro-title" className="mt-3 type-page-title text-white">{activeLesson.title}</h1>
            <p id="lesson-intro-summary" className="mt-2 type-field-label leading-6 text-white/65">{activeLesson.summary}</p>
            <div className="mt-5 border-l-2 border-[var(--quizare-accent-burnt)] pl-4">
              <p className="type-eyebrow text-[var(--quizare-accent-ink)]">By the end of this lesson</p>
              <p className="mt-2 type-field-label leading-6 text-white/85">{activeLesson.objective}</p>
            </div>
            <button
              type="button"
              autoFocus
              onClick={() => setLessonIntroOpen(false)}
              className="mt-6 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--quizare-accent-ink)] px-5 py-3 type-field-label font-bold text-[var(--quizare-brand-ink)] transition hover:bg-[var(--quizare-accent-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--quizare-accent-ink)]"
            >
              Start lesson <ArrowRight className="h-4 w-4" />
            </button>
          </section>
        </div>
      )}

      {screen === "reader" && activeLesson && (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-[var(--quizare-learn-canvas-soft)] px-4 pb-[calc(env(safe-area-inset-bottom)+112px)] pt-[calc(env(safe-area-inset-top)+16px)] dark:bg-[var(--quizare-learn-canvas-darkest)]">
        <div className="mx-auto max-w-[780px]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <PageBreadcrumb
              label={(isChallengeScoped || standalone) && !activeCourseId ? (challengeContext ? "Preparation" : "Learning library") : courseResponse?.course.title ?? "Course overview"}
              mobileLabel={(isChallengeScoped || standalone) && !activeCourseId ? (challengeContext ? "Preparation" : "Library") : "Course"}
              onBack={() => {
                const returnToLibrary = (isChallengeScoped || standalone) && !activeCourseId;
                setScreen(returnToLibrary ? "library" : "course");
                if (!returnToLibrary) window.scrollTo({ top: 0, behavior: "instant" });
              }}
              trailing={<span className="max-w-[42vw] truncate text-[10px] font-semibold text-[var(--quizare-brand-ink)] dark:text-white" aria-current="page">{activeLesson.title}</span>}
            />
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-neutral-500 dark:text-neutral-400">Lesson {activeLessonNumber} of {courseResponse?.course.progress.totalLessons}</span>
          </div>

          <div className="mt-4 flex items-center justify-between gap-3">
            <p className="text-xs font-semibold text-[var(--quizare-brand-ink)] dark:text-white">Lesson slides</p>
            <span className="text-xs tabular-nums text-neutral-500 dark:text-neutral-400">Slide {slideIndex + 1} of {slides.length}</span>
          </div>
          <div className="mt-2 flex gap-1.5" aria-label="Slide progress">
            {slides.map((slide, index) => (
              <span key={`${slide.kind}-${index}`} className={'h-1 flex-1 rounded-full ' + (index <= slideIndex ? 'bg-[var(--quizare-accent-burnt)]' : 'bg-neutral-200 dark:bg-white/10')} />
            ))}
          </div>

          <article className="mt-4 min-h-[50vh] rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] sm:min-h-[360px] sm:p-7" aria-live="polite">
            {activeSlide?.kind === "content" ? (
              <>
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">KEY IDEA · {String(slideIndex + 1).padStart(2, "0")}</p>
                <h2 className="mt-3 text-lg font-semibold leading-6 text-[var(--quizare-brand-ink)] dark:text-white sm:text-xl">{activeSlide.heading}</h2>
                <p className="mt-3 text-sm leading-7 text-neutral-700 dark:text-neutral-200">{activeSlide.body}</p>
                {activeSlide.images.length > 0 && <div className={"mt-5 grid gap-3 " + (activeSlide.images.length > 1 ? "sm:grid-cols-2" : "grid-cols-1")}>
                  {activeSlide.images.map((image, index) => {
                    let safeUrl = "";
                    try { const parsed = new URL(image.url); if (parsed.protocol === "https:" && !parsed.username && !parsed.password) safeUrl = image.url; } catch { /* Invalid editorial image URLs are ignored. */ }
                    return safeUrl ? <figure key={safeUrl + index} className="min-w-0 overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50 dark:border-white/10 dark:bg-[var(--quizare-learn-surface-dark)]">
                      <img src={safeUrl} alt={image.alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="max-h-[420px] w-full object-contain" />
                      {image.caption && <figcaption className="px-3 py-2 text-[11px] leading-5 text-neutral-500 dark:text-neutral-400">{image.caption}</figcaption>}
                    </figure> : null;
                  })}
                </div>}
                {activeSlide.links.length > 0 && <section className="mt-6 border-t border-neutral-100 pt-5 dark:border-white/10"><p className="text-[10px] font-bold uppercase tracking-[0.12em] text-neutral-500">Continue learning</p><div className="mt-3 flex flex-wrap gap-2">{activeSlide.links.map((link) => <button key={link.id} type="button" disabled={saving} onClick={() => void teleportTo(link)} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--quizare-accent-strong)]/40 bg-[var(--quizare-accent-ink)]/10 px-3 py-2 text-xs font-semibold text-[var(--quizare-accent-deep)] disabled:opacity-50 dark:text-[var(--quizare-accent-ink)]">{link.label}<ArrowRight className="h-3.5 w-3.5"/></button>)}</div><p className="mt-2 text-[10px] text-neutral-500">Opening a destination preserves this slide. Use Return to teleport back.</p></section>}
                <ul className="mt-5 space-y-3 border-t border-neutral-100 pt-4 dark:border-white/10">
                  {activeSlide.takeaways.map((takeaway, takeawayIndex) => (
                    <li key={`${takeawayIndex}-${takeaway}`} className="flex gap-2.5 text-sm leading-6 text-neutral-600 dark:text-neutral-300">
                      <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]" /> {takeaway}
                    </li>
                  ))}
                </ul>
              </>
            ) : activeSlide?.kind === "practice" ? (
              <>
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">YOUR TURN · FINAL SLIDE</p>
                <h2 className="mt-3 text-lg font-semibold leading-6 text-[var(--quizare-brand-ink)] dark:text-white sm:text-xl">Put it into practice</h2>
                <p className="mt-3 text-sm leading-7 text-neutral-700 dark:text-neutral-200">{activeSlide.body}</p>
                <div className="mt-6 rounded-xl bg-[var(--quizare-learn-surface-soft)] p-4 dark:bg-[var(--quizare-learn-surface-dark)]">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">Your deliverable</p>
                  <p className="mt-2 text-sm leading-6 text-neutral-700 dark:text-neutral-200">{activeSlide.deliverable}</p>
                </div>
                <p className="mt-5 text-xs leading-5 text-neutral-500 dark:text-neutral-400">You can return to this lesson at any time. Completing it records learning progress, not proof of mastery.</p>
                {activeLesson.progress === "completed" && <section className="mt-6 border-t border-neutral-100 pt-5 dark:border-white/10" aria-label="Lesson feedback">
                  <h3 className="text-sm font-semibold text-[var(--quizare-brand-ink)] dark:text-white">Was this lesson helpful?</h3>
                  {feedbackSaved ? <p role="status" className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">Thank you. Your feedback has been saved.</p> : <>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" aria-pressed={feedbackRating === "helpful"} onClick={() => setFeedbackRating("helpful")} className={"min-h-11 rounded-lg border px-3 text-xs font-semibold " + (feedbackRating === "helpful" ? "border-[var(--quizare-accent-strong)] bg-[var(--quizare-accent-ink)]/15 text-[var(--quizare-accent-deep)]" : "border-neutral-200 text-neutral-600 dark:border-white/10 dark:text-neutral-300")}>Yes, helpful</button>
                      <button type="button" aria-pressed={feedbackRating === "not_helpful"} onClick={() => setFeedbackRating("not_helpful")} className={"min-h-11 rounded-lg border px-3 text-xs font-semibold " + (feedbackRating === "not_helpful" ? "border-[var(--quizare-accent-strong)] bg-[var(--quizare-accent-ink)]/15 text-[var(--quizare-accent-deep)]" : "border-neutral-200 text-neutral-600 dark:border-white/10 dark:text-neutral-300")}>Not quite</button>
                    </div>
                    <textarea value={feedbackComment} onChange={(event) => setFeedbackComment(event.target.value.slice(0, 500))} rows={2} maxLength={500} placeholder="What could be clearer or more useful? (optional)" className="mt-3 w-full resize-y rounded-xl border border-neutral-200 bg-white p-3 text-xs leading-5 text-neutral-700 outline-none focus:border-[var(--quizare-accent-strong)] dark:border-white/10 dark:bg-[var(--quizare-learn-surface-dark)] dark:text-neutral-200" />
                    <button type="button" disabled={!feedbackRating || feedbackSaving} onClick={() => void sendLessonFeedback()} className="mt-3 inline-flex min-h-11 items-center justify-center rounded-lg bg-[var(--quizare-brand-ink)] px-4 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">{feedbackSaving ? "Saving…" : "Send feedback"}</button>
                  </>}
                </section>}
              </>
            ) : (
              <div className="flex min-h-[30vh] items-center justify-center"><LoaderCircle className="h-5 w-5 animate-spin text-neutral-400" /></div>
            )}
          </article>
        </div>
        </div>
      )}

      {screen === "reader" && activeLesson && (
        <div className="fixed inset-x-0 bottom-0 z-50 border-t border-neutral-200 bg-white/95 px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3 backdrop-blur-xl dark:border-white/10 dark:bg-[var(--quizare-learn-canvas-darkest)]/95 sm:static sm:mx-auto sm:mt-5 sm:max-w-[780px] sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
          <div className="mx-auto flex max-w-[780px] items-center gap-2">
            <button type="button" disabled={saving || slideIndex === 0} onClick={() => void changeSlide(slideIndex - 1)} className="inline-flex min-h-11 items-center justify-center gap-1 rounded-xl border border-neutral-200 px-3 text-xs font-semibold text-[var(--quizare-brand-ink)] disabled:opacity-40 dark:border-white/10 dark:text-white">
              <ChevronLeft className="h-4 w-4" /><span className="hidden xs:inline">Previous</span>
            </button>
            {slideIndex < slides.length - 1 ? (
              <button type="button" disabled={saving} onClick={() => void changeSlide(slideIndex + 1)} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-sm font-semibold text-white disabled:opacity-60 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">
                {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null} Next slide <ChevronRight className="h-4 w-4" />
              </button>
            ) : activeLesson.progress === "completed" ? (
              <button type="button" onClick={() => setScreen(!activeCourseId && (isChallengeScoped || standalone) ? "library" : "course")} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-sm font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">
                {!activeCourseId && (isChallengeScoped || standalone) ? (challengeContext ? "Back to preparation" : "Back to Learn") : "Back to course"} <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button type="button" disabled={saving} onClick={() => void completeCurrentLesson()} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-sm font-semibold text-white disabled:opacity-60 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">
                {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Complete lesson
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
