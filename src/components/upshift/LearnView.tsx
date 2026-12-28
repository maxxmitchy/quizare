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
  Trophy,
  X,
  XCircle,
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
  resolveCourseCardStatus,
  resolveLinkedChallengesForLesson,
  resolveStandaloneLessonStatus,
  resolveVisibleCourseIds,
  type CourseCardStatus,
  type CourseCardStatusTone,
} from "../../domain/learning-pathway";

const EMPTY_IDS: string[] = [];

type CourseResponse = {
  schemaVersion: number;
  course: LearningCourseDetail;
  modules: LearningCourseModule[];
};
type Screen = "library" | "course" | "reader" | "practice" | "results";
const learnSectionLinkClass = (active: boolean) =>
  "flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-lg px-2 text-center text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--quizare-accent-strong)]/60 " +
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

const courseStatusToneClass = (tone: CourseCardStatusTone) => {
  if (tone === "completed") return "font-semibold text-emerald-700 dark:text-emerald-300";
  if (tone === "in_progress") return "font-semibold text-amber-700 dark:text-amber-300";
  if (tone === "linked") return "font-semibold text-[var(--quizare-brand-ink)] dark:text-[var(--quizare-accent-ink)]";
  if (tone === "prerequisite") return "font-medium text-amber-800 dark:text-amber-300";
  return "font-medium text-neutral-600 dark:text-neutral-300";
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
  const { currentUser, authReady, setAuthModalOpen, navigate, quizzes, registrations } = useQuizare();
  const isChallengeScoped = Boolean(embedded || challengeContext);
  const registeredQuizIds = useMemo(
    () => new Set(
      (Array.isArray(registrations) ? registrations : [])
        .filter((registration) => currentUser && registration.userId === currentUser.uid)
        .map((registration) => registration.quizId),
    ),
    [registrations, currentUser],
  );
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
  const catalogCoursesById = useMemo(
    () => new Map((Array.isArray(catalog?.courses) ? catalog.courses : []).map((course) => [course.id, course])),
    [catalog?.courses],
  );
  const courseStatusById = useMemo(() => {
    const map = new Map<string, CourseCardStatus>();
    for (const course of visibleCourses) {
      map.set(
        course.id,
        resolveCourseCardStatus({
          course,
          isChallengeScoped,
          isDirectlyLinkedInScope: linkedCourseIds.has(course.id),
          quizzes,
          registeredQuizIds,
          allCoursesById: catalogCoursesById,
        }),
      );
    }
    return map;
  }, [visibleCourses, isChallengeScoped, linkedCourseIds, quizzes, registeredQuizIds, catalogCoursesById]);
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
  const visibleStudyTopics = useMemo(
    () => taxonomy.filter(
      (node) =>
        node.level === "TOPIC" &&
        (topicIds.length > 0
          ? topicIds.includes(node.id)
          : visibleCourses.some((course) => Array.isArray(course.topicIds) && course.topicIds.includes(node.id))),
    ),
    [taxonomy, topicIds, visibleCourses],
  );
  const hasLearningTopics = visibleStudyTopics.length > 0;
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

  useEffect(() => {
    if (screen !== "reader" || !activeLesson) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "TEXTAREA" || target.tagName === "INPUT" || target.isContentEditable)) return;
      if (lessonIntroOpen) {
        if (event.key === "Escape") {
          event.preventDefault();
          setLessonIntroOpen(false);
          setScreen((isChallengeScoped || standalone) && !activeCourseId ? "library" : "course");
        }
        return;
      }
      if (event.key === "ArrowLeft" && slideIndex > 0) {
        event.preventDefault();
        void changeSlide(slideIndex - 1);
      } else if (event.key === "ArrowRight" && slideIndex < slides.length - 1) {
        event.preventDefault();
        void changeSlide(slideIndex + 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [screen, activeLesson, lessonIntroOpen, slideIndex, slides.length, isChallengeScoped, standalone, activeCourseId, saving]);

  useEffect(() => {
    if (screen !== "practice" || !practiceSession || !activePracticeQuestion) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "TEXTAREA" || target.tagName === "INPUT" || target.isContentEditable)) return;

      if (!practiceResult && !practiceBusy) {
        const key = event.key.toUpperCase();
        let optionIdx = -1;
        if (/^[1-9]$/.test(key)) {
          optionIdx = Number(key) - 1;
        } else if (/^[A-F]$/.test(key)) {
          optionIdx = key.charCodeAt(0) - 65;
        }
        const option = optionIdx >= 0 ? activePracticeQuestion.options[optionIdx] : undefined;
        if (option) {
          event.preventDefault();
          setPracticeSelection((previous) =>
            activePracticeQuestion.questionType === "MULTIPLE_CHOICE"
              ? (previous.includes(option.id) ? previous.filter((id) => id !== option.id) : [...previous, option.id])
              : [option.id],
          );
          return;
        }
      }

      if (event.key === "Enter" && target?.tagName !== "BUTTON") {
        if (practiceResult) {
          event.preventDefault();
          nextPracticeQuestion();
        } else if (practiceSelection.length > 0 && !practiceBusy && !(practiceMode === "MOCK" && mockSecondsRemaining <= 0)) {
          event.preventDefault();
          void submitPractice();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [screen, practiceSession, activePracticeQuestion, practiceResult, practiceBusy, practiceSelection, practiceMode, mockSecondsRemaining]);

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
          {loading ? (
            <>
              <header className="max-w-3xl">
                <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">PREPARE · STUDY · COMPETE</p>
                <h1 className="mt-2 font-display text-2xl font-bold leading-tight tracking-tight text-[var(--quizare-brand-ink)] dark:text-white sm:text-3xl">{title ?? "Prepare with purpose."}</h1>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-600 dark:text-neutral-400">{description ?? (isChallengeScoped ? "Follow the challenge syllabus, study its lessons and build confidence before competition day." : "Follow structured lessons, test yourself with practice sets, and build confidence before competition day.")}</p>
              </header>
              <div role="status" aria-live="polite" className="mt-6 space-y-4">
                <div className="h-44 animate-pulse rounded-2xl bg-[var(--quizare-brand-ink)]/10 dark:bg-white/5" />
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="h-52 animate-pulse rounded-2xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-[var(--quizare-surface-ink)]" />
                  <div className="h-52 animate-pulse rounded-2xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-[var(--quizare-surface-ink)]" />
                </div>
                <span className="sr-only">Loading your learning library…</span>
              </div>
            </>
          ) : (visibleCourses.length > 0 || individualLessons.length > 0) ? (
            <>
              {(() => {
                const totalLessons = pathwayStats.totalLessons;
                const completedLessons = pathwayStats.completedLessons;
                const completion = pathwayStats.percentComplete;
                const firstCourse = visibleCourses[0];
                const continueLabel = latestResumeLesson
                  ? "Continue your lesson"
                  : firstCourse
                    ? (completedLessons > 0 ? "Continue learning path" : "Start learning path")
                    : "Open first lesson";
                return (
                  <header
                    className="overflow-hidden rounded-2xl bg-[var(--quizare-brand-ink)] p-5 text-white shadow-[0_18px_44px_rgba(12,31,23,0.18)] sm:grid sm:grid-cols-[1.25fr_.75fr] sm:items-center sm:gap-8 sm:p-7"
                    aria-label="Learning overview"
                  >
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--quizare-accent-ink)]">
                        {challengeContext ? "CHALLENGE PREPARATION" : "PREPARE · STUDY · COMPETE"}
                      </p>
                      <h1 className="mt-2 font-display text-2xl font-bold leading-tight tracking-tight text-white sm:text-3xl">
                        {title ?? "Prepare with purpose."}
                      </h1>
                      <p className="mt-2 max-w-xl text-sm leading-6 text-white/75">
                        {description ?? "Build your understanding topic by topic, practise what you learn and enter challenges with confidence."}
                      </p>
                      <div className="mt-5 flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          disabled={courseLoading}
                          onClick={() => latestResumeLesson ? void openStandaloneLesson(latestResumeLesson.id) : firstCourse ? void openCourse(firstCourse.id) : individualLessons[0] ? void openStandaloneLesson(individualLessons[0].id) : undefined}
                          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--quizare-accent-ink)] px-5 text-xs font-bold text-[var(--quizare-brand-ink)] transition hover:bg-[var(--quizare-accent-hover)] disabled:opacity-60 sm:text-sm"
                        >
                          {continueLabel}
                          <ArrowRight className="h-4 w-4" />
                        </button>
                        {practiceTopic && (
                          <button
                            type="button"
                            onClick={() => void beginPractice(practiceTopic.id, "PRACTICE")}
                            disabled={practiceBusy}
                            className="inline-flex min-h-11 items-center rounded-xl border border-white/25 bg-white/[0.04] px-4 text-xs font-semibold text-white transition hover:bg-white/10 disabled:opacity-50 sm:text-sm"
                          >
                            Try practice
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="mt-6 flex items-center gap-4 border-t border-white/10 pt-5 sm:mt-0 sm:justify-center sm:border-t-0 sm:pt-0">
                      <div
                        className="grid h-24 w-24 shrink-0 place-items-center rounded-full sm:h-28 sm:w-28"
                        style={{ background: `conic-gradient(var(--quizare-accent-ink) ${completion * 3.6}deg, rgba(255,255,255,.16) 0deg)` }}
                      >
                        <div className="grid h-[76px] w-[76px] place-items-center rounded-full bg-[var(--quizare-brand-ink)] text-center sm:h-[88px] sm:w-[88px]">
                          <strong className="block font-display text-xl font-bold tabular-nums sm:text-2xl">{completion}%</strong>
                          <span className="text-[10px] text-white/65">completed</span>
                        </div>
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold tabular-nums text-white">
                          {completedLessons} / {totalLessons} complete
                        </p>
                        <p className="mt-1 max-w-[200px] text-xs leading-5 text-white/70">
                          {completion === 100
                            ? "Pathway complete. Revisit any lesson or keep practising."
                            : latestResumeLesson
                              ? `Resume: ${latestResumeLesson.title}`
                              : "Each completed lesson saves automatically to your account."}
                        </p>
                      </div>
                    </div>
                  </header>
                );
              })()}

              {hasLearningTopics && (
                <nav
                  aria-label="Learning sections"
                  className={embedded
                    ? "sticky top-16 z-30 mt-5 grid w-full grid-cols-3 gap-1.5 rounded-xl border border-neutral-200/80 bg-white/95 p-1.5 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-white/90 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)]/95 sm:top-20"
                    : "sticky top-16 z-30 -mx-4 mt-5 grid w-[calc(100%+2rem)] grid-cols-3 gap-1.5 border-y border-neutral-200/80 bg-white/95 px-4 py-2 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-white/90 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)]/95 sm:top-20 sm:-mx-6 sm:w-[calc(100%+3rem)] sm:px-6"}
                >
                  <a href="#learn-study" onClick={() => setActiveLearnSection("study")} aria-current={activeLearnSection === "study" ? "location" : undefined} className={learnSectionLinkClass(activeLearnSection === "study")}>Study</a>
                  <a href="#learn-practice" onClick={() => setActiveLearnSection("practice")} aria-current={activeLearnSection === "practice" ? "location" : undefined} className={learnSectionLinkClass(activeLearnSection === "practice")}>Practice</a>
                  <a href="#learn-progress" onClick={() => setActiveLearnSection("progress")} aria-current={activeLearnSection === "progress" ? "location" : undefined} className={learnSectionLinkClass(activeLearnSection === "progress")}>Pathway</a>
                </nav>
              )}

              {hasLearningTopics && (
                <section id="learn-study" className="mt-8 scroll-mt-28" aria-label="Study topics">
                  <div className="mb-4">
                    <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">STUDY TOPICS</p>
                    <h2 className="mt-1 type-section-title text-[var(--quizare-brand-ink)] dark:text-white">Build your understanding.</h2>
                    <p className="mt-1 text-xs leading-5 text-neutral-500 dark:text-neutral-400 sm:text-sm">Choose a topic to open its guided lessons, then practise whenever you are ready.</p>
                  </div>
                  <div className="grid gap-3.5 sm:grid-cols-2">
                    {visibleStudyTopics.map((topic) => {
                      const subject = taxonomy.find((node) => node.id === topic.parentId);
                      const course = visibleCourses.find((item) => Array.isArray(item.topicIds) && item.topicIds.includes(topic.id));
                      const progress = course?.progress;
                      const hasPublishedLessons = Boolean(course && progress && progress.totalLessons > 0);
                      const percent = progress?.percentComplete ?? 0;
                      return (
                        <article key={topic.id} className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-white p-4 text-left shadow-sm shadow-neutral-900/[0.02] dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] sm:p-5">
                          <div>
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">{subject?.name ?? (isChallengeScoped ? "Challenge topic" : "Study topic")}</p>
                                <h3 className="mt-1 font-display text-base font-semibold text-[var(--quizare-brand-ink)] dark:text-white">{topic.name}</h3>
                              </div>
                              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--quizare-accent-muted-surface)] text-[var(--quizare-accent-deep)] dark:bg-[var(--quizare-accent-ink)]/10 dark:text-[var(--quizare-accent-ink)]"><BookOpen className="h-4 w-4" /></span>
                            </div>
                            <p className="mt-2 line-clamp-2 text-xs leading-5 text-neutral-600 dark:text-neutral-400">{topic.description ?? course?.summary ?? "Explore lessons and build confidence in this topic."}</p>
                          </div>
                          <div className="mt-4">
                            <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400">
                              <span>{hasPublishedLessons ? `${progress?.completedLessons} of ${progress?.totalLessons} lessons complete` : "No lessons published yet"}</span>
                              {hasPublishedLessons && <span className="font-semibold tabular-nums text-[var(--quizare-brand-ink)] dark:text-white">{percent}%</span>}
                            </div>
                            {hasPublishedLessons && (
                              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-neutral-100 dark:bg-white/10">
                                <div className="h-full rounded-full bg-[var(--quizare-accent-burnt)]" style={{ width: `${percent}%` }} />
                              </div>
                            )}
                            <button
                              type="button"
                              disabled={!hasPublishedLessons || courseLoading}
                              onClick={() => course && hasPublishedLessons && void openCourse(course.id)}
                              className="mt-3.5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-xs font-semibold text-white transition hover:bg-[var(--quizare-brand-hover-deep)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--quizare-accent-strong)]/60 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)] dark:hover:bg-[var(--quizare-accent-hover)]"
                            >
                              {!hasPublishedLessons ? "Lessons coming soon" : progress?.inProgressLessons ? "Continue topic" : progress?.completedLessons ? "Review topic" : "Explore topic"}
                              {hasPublishedLessons && <ArrowRight className="h-3.5 w-3.5" />}
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}

              {hasLearningTopics && (
                <section id="learn-practice" className="mt-8 scroll-mt-28" aria-label="Practice and mock challenges">
                  <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">PRACTISE · IMPROVE</p>
                      <h2 className="mt-1 type-section-title text-[var(--quizare-brand-ink)] dark:text-white">Test what you know.</h2>
                      <p className="mt-1 text-xs leading-5 text-neutral-500 dark:text-neutral-400 sm:text-sm">Independent practice from approved questions. Explanations appear right after you submit.</p>
                    </div>
                    {practiceSummary && practiceSummary.summary.answered > 0 && (
                      <div className="rounded-xl border border-neutral-200 bg-white px-3.5 py-2 text-right dark:border-white/10 dark:bg-[var(--quizare-surface-ink)]">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">Practice accuracy</p>
                        <p className="font-display text-lg font-bold tabular-nums text-[var(--quizare-brand-ink)] dark:text-white">{practiceSummary.summary.accuracyPercent}%</p>
                        <p className="text-[11px] tabular-nums text-neutral-500 dark:text-neutral-400">{practiceSummary.summary.answered} answered</p>
                      </div>
                    )}
                  </div>
                  <div className="space-y-2.5">
                    {visibleStudyTopics.map((topic) => {
                      const subject = taxonomy.find((node) => node.id === topic.parentId);
                      const stats = practiceSummary?.topics.find((item) => item.topicId === topic.id);
                      return (
                        <article key={topic.id} className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-white px-4 py-3.5 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <h3 className="text-sm font-semibold text-[var(--quizare-brand-ink)] dark:text-white">{topic.name}</h3>
                            <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                              {subject?.name ?? (isChallengeScoped ? "Challenge topic" : "Study topic")}
                              {stats ? ` · ${stats.accuracyPercent}% accuracy · ${stats.answered} answered` : " · Ready for practice"}
                            </p>
                          </div>
                          <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex">
                            <button
                              type="button"
                              disabled={practiceBusy}
                              onClick={() => void beginPractice(topic.id, "PRACTICE")}
                              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-xs font-semibold text-white transition hover:bg-[var(--quizare-brand-hover-deep)] disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"
                            >
                              Practise
                            </button>
                            <button
                              type="button"
                              disabled={practiceBusy}
                              onClick={() => void beginPractice(topic.id, "MOCK")}
                              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--quizare-accent-strong)]/40 px-4 text-xs font-semibold text-[var(--quizare-accent-deep)] transition hover:bg-[var(--quizare-accent-ink)]/10 disabled:opacity-50 dark:text-[var(--quizare-accent-ink)]"
                            >
                              Timed mock
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}

              <section id="learn-progress" aria-label="Your learning progress" className="mt-8 scroll-mt-28">
                {currentUser && savedMistakes.length > 0 && (
                  <section id="learn-progress-review" className="mb-8" aria-label="Saved mistakes">
                    <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">REVISION LIST</p>
                        <h2 className="mt-1 type-section-title text-[var(--quizare-brand-ink)] dark:text-white">Mistakes to revisit</h2>
                        <p className="mt-1 text-xs leading-5 text-neutral-500 dark:text-neutral-400 sm:text-sm">Questions you missed in practice, saved with their explanations.</p>
                      </div>
                      <button
                        type="button"
                        disabled={practiceBusy}
                        onClick={() => void retrySavedMistakes()}
                        className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Retry saved mistakes ({savedMistakes.length})
                      </button>
                    </div>
                    <div className="space-y-2.5">
                      {savedMistakes.map((mistake) => (
                        <article key={mistake.id} className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)]">
                          <div className="flex items-start justify-between gap-3">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">{mistake.topicName}</p>
                            <button
                              type="button"
                              onClick={() => void markMistakeReviewed(mistake.id)}
                              className="inline-flex min-h-10 shrink-0 items-center rounded-lg border border-neutral-200 px-3 text-xs font-semibold text-neutral-600 transition hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--quizare-accent-strong)]/60 dark:border-white/10 dark:text-neutral-300 dark:hover:bg-white/5"
                            >
                              Reviewed
                            </button>
                          </div>
                          <p className="mt-2 text-sm font-semibold leading-6 text-[var(--quizare-brand-ink)] dark:text-white">{mistake.question.stem}</p>
                          <p className="mt-2 text-xs leading-6 text-neutral-600 dark:text-neutral-300">{mistake.explanation}</p>
                        </article>
                      ))}
                    </div>
                  </section>
                )}

                <section>
                  <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
                    <div>
                      <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">CURRICULUM</p>
                      <h2 className="mt-1 type-section-title text-[var(--quizare-brand-ink)] dark:text-white">{isChallengeScoped ? "Preparation pathway" : "Courses & lessons"}</h2>
                    </div>
                    {visibleCourses.length > 0 && (
                      <span className="text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                        {(() => {
                          if (!isChallengeScoped) {
                            const challengeLinked = visibleCourses.filter((course) => (courseStatusById.get(course.id)?.linkedChallenges.length ?? 0) > 0).length;
                            const selfPaced = visibleCourses.length - challengeLinked;
                            if (challengeLinked > 0 && selfPaced > 0) {
                              return `${challengeLinked} challenge-linked · ${selfPaced} self-paced`;
                            }
                            if (challengeLinked > 0) {
                              return `${challengeLinked} challenge-linked ${challengeLinked === 1 ? "course" : "courses"}`;
                            }
                            return `${visibleCourses.length} self-paced ${visibleCourses.length === 1 ? "course" : "courses"}`;
                          }
                          const linkedVisible = visibleCourses.filter((course) => linkedCourseIds.has(course.id)).length;
                          const prerequisites = Math.max(0, visibleCourses.length - linkedVisible);
                          return prerequisites > 0
                            ? `${linkedVisible} linked · ${prerequisites} prerequisites`
                            : `${visibleCourses.length} ${visibleCourses.length === 1 ? "course" : "courses"}`;
                        })()}
                      </span>
                    )}
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {individualLessons.map((lesson) => {
                      const lessonLinkStatus = resolveStandaloneLessonStatus({
                        lessonId: lesson.id,
                        isChallengeScoped,
                        quizzes,
                        registeredQuizIds,
                      });
                      const primaryLinkedChallenge = lessonLinkStatus.linkedChallenges[0];
                      return (
                        <article key={lesson.id} className="flex flex-col justify-between overflow-hidden rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm shadow-neutral-900/[0.02] dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] sm:p-6">
                          <div>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className={lessonLinkStatus.tone === "linked" ? "font-semibold text-[var(--quizare-brand-ink)] dark:text-[var(--quizare-accent-ink)]" : "font-semibold text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]"}>
                                {lessonLinkStatus.label}
                              </span>
                              {lesson.progress === "completed" ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-3.5 w-3.5" /> Completed</span>
                              ) : lesson.progress === "in_progress" ? (
                                <span className="font-semibold text-amber-700 dark:text-amber-300">In progress</span>
                              ) : (
                                <span className="tabular-nums text-neutral-500 dark:text-neutral-400">{lesson.estimatedMinutes} min</span>
                              )}
                            </div>
                            <h3 className="mt-3 font-display text-lg font-semibold leading-snug tracking-tight text-[var(--quizare-brand-ink)] dark:text-white">{lesson.title}</h3>
                            <p className="mt-2 line-clamp-3 text-sm leading-6 text-neutral-600 dark:text-neutral-400">{lesson.summary}</p>
                            {primaryLinkedChallenge && (
                              <button
                                type="button"
                                onClick={() => navigate("quiz-details", primaryLinkedChallenge.id)}
                                className="mt-3 inline-flex max-w-full items-center gap-1.5 rounded-lg border border-[var(--quizare-accent-strong)]/35 bg-[var(--quizare-accent-ink)]/10 px-2.5 py-1.5 text-left text-xs font-medium text-[var(--quizare-brand-ink)] transition hover:bg-[var(--quizare-accent-ink)]/20 dark:text-[var(--quizare-accent-ink)]"
                              >
                                <Trophy className="h-3.5 w-3.5 shrink-0" />
                                <span className="truncate">
                                  {primaryLinkedChallenge.title}
                                  {lessonLinkStatus.linkedChallenges.length > 1 ? ` +${lessonLinkStatus.linkedChallenges.length - 1} more` : ""}
                                </span>
                                <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                              </button>
                            )}
                          </div>
                          <div className="mt-5">
                            <p className="text-xs tabular-nums text-neutral-500 dark:text-neutral-400">{lesson.estimatedMinutes} min · {(lesson.sections ?? []).length} slides</p>
                            <button
                              type="button"
                              disabled={courseLoading}
                              aria-busy={openingLessonId === lesson.id}
                              onClick={() => void openStandaloneLesson(lesson.id)}
                              className="mt-3.5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--quizare-brand-hover-deep)] disabled:cursor-wait disabled:opacity-70 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)] dark:hover:bg-[var(--quizare-accent-hover)]"
                            >
                              {openingLessonId === lesson.id ? (
                                <><LoaderCircle className="h-4 w-4 animate-spin" /> Opening lesson…</>
                              ) : (
                                <>Open lesson <ArrowRight className="h-4 w-4" /></>
                              )}
                            </button>
                          </div>
                        </article>
                      );
                    })}
                    {visibleCourses.map((course) => {
                      const courseStatus = courseStatusById.get(course.id) ?? {
                        label: isChallengeScoped ? "Linked to this challenge" : "Self-paced",
                        tone: isChallengeScoped ? "linked" as const : "neutral" as const,
                        linkedChallenges: [],
                      };
                      const primaryLinkedChallenge = courseStatus.linkedChallenges[0];
                      return (
                        <article key={course.id} className="flex flex-col justify-between overflow-hidden rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm shadow-neutral-900/[0.02] dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] sm:p-6">
                          <div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                              <span className="font-semibold capitalize text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">{course.level}</span>
                              <span aria-hidden="true" className="text-neutral-300 dark:text-white/25">·</span>
                              <span className={`inline-flex items-center gap-1 ${courseStatusToneClass(courseStatus.tone)}`}>
                                {courseStatus.tone === "completed" && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                                {courseStatus.label}
                              </span>
                              <span className="ml-auto shrink-0 whitespace-nowrap tabular-nums text-neutral-500 dark:text-neutral-400">{course.estimatedMinutes} min</span>
                            </div>
                            <h3 className="mt-3 font-display text-lg font-semibold leading-snug tracking-tight text-[var(--quizare-brand-ink)] dark:text-white">{course.title}</h3>
                            <p className="mt-2 line-clamp-3 text-sm leading-6 text-neutral-600 dark:text-neutral-400">{course.summary}</p>
                            {!isChallengeScoped && primaryLinkedChallenge && (
                              <button
                                type="button"
                                onClick={() => navigate("quiz-details", primaryLinkedChallenge.id)}
                                className="mt-3 inline-flex max-w-full items-center gap-1.5 rounded-lg border border-[var(--quizare-accent-strong)]/35 bg-[var(--quizare-accent-ink)]/10 px-2.5 py-1.5 text-left text-xs font-medium text-[var(--quizare-brand-ink)] transition hover:bg-[var(--quizare-accent-ink)]/20 dark:text-[var(--quizare-accent-ink)]"
                              >
                                <Trophy className="h-3.5 w-3.5 shrink-0" />
                                <span className="truncate">
                                  {primaryLinkedChallenge.title}
                                  {courseStatus.linkedChallenges.length > 1 ? ` +${courseStatus.linkedChallenges.length - 1} more` : ""}
                                </span>
                                <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                              </button>
                            )}
                          </div>
                          <div className="mt-5">
                            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                              <span className="inline-flex items-center gap-1.5"><BookOpen className="h-3.5 w-3.5" /> {course.lessonCount ?? course.progress.totalLessons} lessons</span>
                              <span className="inline-flex items-center gap-1.5"><GraduationCap className="h-3.5 w-3.5" /> {course.moduleCount ?? course.modules?.length ?? 0} modules</span>
                            </div>
                            <div className="mt-4">
                              <div className="mb-1.5 flex justify-between text-xs tabular-nums">
                                <span className="text-neutral-500 dark:text-neutral-400">{course.progress.completedLessons} of {course.progress.totalLessons} completed</span>
                                <span className="font-semibold text-[var(--quizare-brand-ink)] dark:text-white">{course.progress.percentComplete}%</span>
                              </div>
                              <div className="h-1.5 overflow-hidden rounded-full bg-neutral-100 dark:bg-white/10">
                                <div className="h-full rounded-full bg-[var(--quizare-accent-burnt)]" style={{ width: `${course.progress.percentComplete}%` }} />
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => void openCourse(course.id)}
                              className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--quizare-brand-hover-deep)] dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)] dark:hover:bg-[var(--quizare-accent-hover)]"
                            >
                              {course.progress.completedLessons || course.progress.inProgressLessons ? "Continue course" : "Explore course"} <ArrowRight className="h-4 w-4" />
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              </section>
            </>
          ) : (
            <>
              <header className="max-w-3xl">
                <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">PREPARE · STUDY · COMPETE</p>
                <h1 className="mt-2 font-display text-2xl font-bold leading-tight tracking-tight text-[var(--quizare-brand-ink)] dark:text-white sm:text-3xl">{title ?? "Prepare with purpose."}</h1>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-600 dark:text-neutral-400">{description ?? "Follow structured lessons, test yourself with practice sets, and build confidence before competition day."}</p>
              </header>
              <section className="mt-7 rounded-2xl border border-dashed border-neutral-300 bg-white p-7 text-center dark:border-white/15 dark:bg-[var(--quizare-surface-ink)] sm:p-10">
                <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[var(--quizare-accent-muted-surface)] text-[var(--quizare-accent-deep)] dark:bg-[var(--quizare-accent-ink)]/15 dark:text-[var(--quizare-accent-ink)]">
                  <BookOpen className="h-5 w-5" />
                </div>
                <h2 className="mt-4 font-display text-lg font-semibold text-[var(--quizare-brand-ink)] dark:text-white">Your library is being prepared</h2>
                <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-neutral-600 dark:text-neutral-400">
                  {challengeContext
                    ? "Published preparation lessons for this challenge will appear here as soon as they are ready."
                    : "Published courses and practice lessons will appear here as they go live. In the meantime, you can explore open challenges."}
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  {challengeContext ? (
                    <>
                      <button
                        type="button"
                        onClick={challengeContext.onBackToQuiz}
                        className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-5 text-xs font-semibold text-white transition hover:bg-[var(--quizare-brand-hover-deep)] dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)] sm:text-sm"
                      >
                        <ArrowLeft className="h-4 w-4" />
                        Return to challenge
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate("learn")}
                        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-neutral-200 px-5 text-xs font-semibold text-[var(--quizare-brand-ink)] transition hover:bg-neutral-50 dark:border-white/15 dark:text-white dark:hover:bg-white/5 sm:text-sm"
                      >
                        Explore Learn library
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => navigate("discover")}
                        className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-5 text-xs font-semibold text-white transition hover:bg-[var(--quizare-brand-hover-deep)] dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)] sm:text-sm"
                      >
                        Explore challenges
                        <ArrowRight className="h-4 w-4" />
                      </button>
                      {!currentUser ? (
                        <button
                          type="button"
                          onClick={() => setAuthModalOpen(true)}
                          className="inline-flex min-h-11 items-center rounded-xl border border-neutral-200 px-5 text-xs font-semibold text-[var(--quizare-brand-ink)] transition hover:bg-neutral-50 dark:border-white/15 dark:text-white dark:hover:bg-white/5 sm:text-sm"
                        >
                          Sign in
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => navigate("dashboard")}
                          className="inline-flex min-h-11 items-center rounded-xl border border-neutral-200 px-5 text-xs font-semibold text-[var(--quizare-brand-ink)] transition hover:bg-neutral-50 dark:border-white/15 dark:text-white dark:hover:bg-white/5 sm:text-sm"
                        >
                          My Activity
                        </button>
                      )}
                    </>
                  )}
                </div>
              </section>
            </>
          )}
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
              {teleportStack.length > 0 && <button type="button" onClick={returnFromTeleport} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--quizare-accent-strong)]/40 bg-[var(--quizare-accent-ink)]/10 px-3 py-2 text-xs font-semibold text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]"><CornerUpLeft className="h-3.5 w-3.5" />Return to previous slide</button>}
            </div>
          </div>
          {courseLoading || !courseResponse ? (
            <div className="flex min-h-56 items-center justify-center gap-2 text-sm text-neutral-500"><LoaderCircle className="h-4 w-4 animate-spin" /> Loading course overview…</div>
          ) : (() => {
            const isCourseComplete = courseResponse.course.progress.totalLessons > 0
              && courseResponse.course.progress.completedLessons === courseResponse.course.progress.totalLessons;
            const hasStartedCourse = courseResponse.course.progress.completedLessons > 0
              || courseResponse.course.progress.inProgressLessons > 0;
            const nextUnlockedLessonId = courseLessons.find((lesson, idx) => {
              const prev = idx > 0 ? courseLessons[idx - 1] : null;
              const locked = lesson.locked ?? Boolean(prev && prev.progress !== "completed");
              return !locked && lesson.progress !== "completed";
            })?.id ?? null;

            return (
              <>
                <section className="overflow-hidden rounded-2xl border border-[var(--quizare-learn-panel-border)] bg-gradient-to-br from-[var(--quizare-learn-panel-deep)] to-[var(--quizare-learn-canvas-dark)] p-5 text-white sm:p-7">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="type-eyebrow text-[var(--quizare-accent-ink)]">Course overview · {courseResponse.course.level}</span>
                    <span className="inline-flex items-center gap-1.5 text-xs tabular-nums text-white/70"><Clock3 className="h-3.5 w-3.5" /> {courseResponse.course.estimatedMinutes} min</span>
                  </div>
                  <h1 className="mt-3 max-w-2xl font-display text-2xl font-bold leading-tight text-white sm:text-3xl">{courseResponse.course.title}</h1>
                  <p className="mt-2 max-w-2xl text-sm leading-6 text-white/75">{courseResponse.course.summary}</p>
                  {courseResponse.course.audience && (
                    <p className="mt-2 text-xs leading-5 text-white/60">Designed for {courseResponse.course.audience}</p>
                  )}
                  <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums text-white/75">
                    <span>{courseResponse.course.progress.totalLessons} lessons</span>
                    <span>{courseResponse.modules.length} modules</span>
                    <span>{courseResponse.course.progress.completedLessons} completed ({courseResponse.course.progress.percentComplete}%)</span>
                  </div>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/15">
                    <div className="h-full rounded-full bg-[var(--quizare-accent-ink)] transition-[width] duration-300" style={{ width: `${courseResponse.course.progress.percentComplete}%` }} />
                  </div>
                  <div className="mt-5 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={continueCourse}
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--quizare-accent-ink)] px-5 text-xs font-bold text-[var(--quizare-brand-ink)] transition hover:bg-[var(--quizare-accent-hover)] disabled:opacity-60 sm:text-sm"
                    >
                      {isCourseComplete ? "Review lessons" : hasStartedCourse ? "Continue learning" : "Start course"}
                      <ArrowRight className="h-4 w-4" />
                    </button>
                    {isCourseComplete && nextPathwayCourse && (
                      <button
                        type="button"
                        onClick={() => void openCourse(nextPathwayCourse.id)}
                        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/25 bg-white/[0.05] px-4 text-xs font-semibold text-white transition hover:bg-white/10 sm:text-sm"
                      >
                        Next course: {nextPathwayCourse.title} <ArrowRight className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </section>

                <section className="mt-7">
                  <div className="mb-3.5 flex items-end justify-between gap-3">
                    <div>
                      <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">Your study plan</p>
                      <h2 className="mt-1 type-section-title text-[var(--quizare-brand-ink)] dark:text-white">Course lessons</h2>
                    </div>
                    <span className="text-xs font-medium tabular-nums text-neutral-500 dark:text-neutral-400">
                      {courseResponse.course.progress.completedLessons}/{courseResponse.course.progress.totalLessons} complete
                    </span>
                  </div>
                  <div className="space-y-4">
                    {courseResponse.modules.map((module, moduleIndex) => {
                      const moduleCompleted = module.lessons.filter((l) => l.progress === "completed").length;
                      return (
                        <section key={module.id} className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] sm:p-5">
                          <div className="mb-3 flex items-start justify-between gap-3">
                            <div className="flex min-w-0 items-start gap-3">
                              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--quizare-accent-muted-surface)] text-xs font-bold tabular-nums text-[var(--quizare-accent-deep)] dark:bg-[var(--quizare-accent-ink)]/10 dark:text-[var(--quizare-accent-ink)]">
                                {String(moduleIndex + 1).padStart(2, "0")}
                              </span>
                              <div className="min-w-0">
                                <h3 className="type-card-title text-[var(--quizare-brand-ink)] dark:text-white">{module.title}</h3>
                                {module.purpose && (
                                  <p className="mt-0.5 text-xs leading-5 text-neutral-500 dark:text-neutral-400">{module.purpose}</p>
                                )}
                              </div>
                            </div>
                            <span className="shrink-0 whitespace-nowrap text-xs font-medium tabular-nums text-neutral-500 dark:text-neutral-400">
                              {moduleCompleted}/{module.lessons.length}
                            </span>
                          </div>
                          <ol className="space-y-1.5">
                            {module.lessons.map((lesson, lessonIndex) => {
                              const orderedIndex = courseLessons.findIndex((item) => item.id === lesson.id);
                              const previousLesson = orderedIndex > 0 ? courseLessons[orderedIndex - 1] : null;
                              const isLocked = lesson.locked ?? Boolean(previousLesson && previousLesson.progress !== "completed");
                              const isUpNext = !isLocked && lesson.id === nextUnlockedLessonId;
                              return (
                                <li key={lesson.id}>
                                  <button
                                    type="button"
                                    disabled={saving || isLocked}
                                    aria-label={isLocked ? `${lesson.title}, locked. Complete the previous lesson first` : undefined}
                                    onClick={() => void openLesson(lesson)}
                                    className={
                                      "flex min-h-[60px] w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-55 " +
                                      (isUpNext
                                        ? "border-[var(--quizare-accent-strong)]/40 bg-[var(--quizare-accent-ink)]/[0.07] hover:border-[var(--quizare-accent-strong)]/70 dark:border-[var(--quizare-accent-ink)]/30 dark:bg-[var(--quizare-accent-ink)]/[0.08]"
                                        : "border-transparent enabled:hover:border-neutral-200 enabled:hover:bg-neutral-50 dark:enabled:hover:border-white/10 dark:enabled:hover:bg-white/5")
                                    }
                                  >
                                    <span
                                      className={
                                        "grid h-8 w-8 shrink-0 place-items-center rounded-full border text-[11px] font-semibold tabular-nums " +
                                        (lesson.progress === "completed"
                                          ? "border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:text-emerald-400"
                                          : isUpNext
                                            ? "border-[var(--quizare-accent-strong)]/60 bg-[var(--quizare-accent-ink)]/20 text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]"
                                            : "border-neutral-200 text-neutral-500 dark:border-white/15 dark:text-neutral-400")
                                      }
                                    >
                                      {isLocked
                                        ? <LockKeyhole className="h-3.5 w-3.5" />
                                        : lesson.progress === "completed"
                                          ? <CheckCircle2 className="h-4 w-4" />
                                          : String(lessonIndex + 1).padStart(2, "0")}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                      <span className="flex flex-wrap items-center gap-2 text-sm font-semibold leading-5 text-[var(--quizare-brand-ink)] dark:text-white">
                                        <span>{lesson.title}</span>
                                        {isUpNext && (
                                          <span className="text-[11px] font-semibold text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">
                                            {lesson.progress === "in_progress" ? "Resume" : "Up next"}
                                          </span>
                                        )}
                                        {(() => {
                                          if (isChallengeScoped) {
                                            return linkedLessonIds.has(lesson.id) ? (
                                              <span className="rounded-md bg-[var(--quizare-accent-ink)]/20 px-1.5 py-0.5 text-[10px] font-bold leading-3 text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">
                                                Linked to this challenge
                                              </span>
                                            ) : null;
                                          }
                                          const linkedForLesson = resolveLinkedChallengesForLesson(lesson.id, quizzes, registeredQuizIds);
                                          if (!linkedForLesson.length) return null;
                                          const hasRegistered = linkedForLesson.some((item) => item.registered);
                                          return (
                                            <span className="rounded-md bg-[var(--quizare-accent-ink)]/20 px-1.5 py-0.5 text-[10px] font-bold leading-3 text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">
                                              {hasRegistered
                                                ? "Linked to your challenge"
                                                : linkedForLesson.length === 1
                                                  ? "Linked to challenge"
                                                  : `Linked to ${linkedForLesson.length} challenges`}
                                            </span>
                                          );
                                        })()}
                                      </span>
                                      <span className="mt-0.5 block text-xs text-neutral-500 dark:text-neutral-400">
                                        {isLocked ? "Locked · Complete the previous lesson first" : `${statusLabel(lesson.progress)} · ${lesson.estimatedMinutes} min`}
                                      </span>
                                    </span>
                                    {isLocked ? <LockKeyhole className="h-4 w-4 shrink-0 text-neutral-400" /> : <ChevronRight className="h-4 w-4 shrink-0 text-neutral-400" />}
                                  </button>
                                </li>
                              );
                            })}
                          </ol>
                        </section>
                      );
                    })}
                  </div>
                </section>
                {isCourseComplete && nextPathwayCourse && (
                  <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--quizare-accent-strong)]/30 bg-[var(--quizare-learn-surface-soft)] p-4 dark:border-[var(--quizare-accent-ink)]/25 dark:bg-[var(--quizare-surface-ink)]">
                    <p className="text-xs leading-5 text-neutral-600 dark:text-neutral-300">Course complete. Continue directly to the next course in your pathway.</p>
                    <button
                      type="button"
                      onClick={() => void openCourse(nextPathwayCourse.id)}
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-xs font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"
                    >
                      Next course: {nextPathwayCourse.title} <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </>
            );
          })()}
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
            <h1 id="mock-results-title" className="mt-2 font-display text-2xl font-bold tracking-tight text-[var(--quizare-brand-ink)] dark:text-white">{practiceSession.status === "EXPIRED" ? "Your time is up" : "Mock results"}</h1>
            <p className="mt-1.5 text-sm text-neutral-500 dark:text-neutral-400">{practiceSession.topicName} · {practiceSession.questionCount} questions</p>
            <p className="mt-6 font-display text-5xl font-bold tabular-nums text-[var(--quizare-brand-ink)] dark:text-white">{practiceSession.answeredCount ? Math.round((practiceSession.correctCount / practiceSession.answeredCount) * 100) : 0}<span className="text-2xl">%</span></p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">Accuracy across questions answered</p>
          </div>
          <div className="mt-7 grid grid-cols-3 gap-2.5">
            <div className="rounded-xl bg-neutral-50 p-3 text-center dark:bg-white/5"><p className="font-display text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">{practiceSession.correctCount}</p><p className="mt-1 text-xs text-neutral-500">Correct</p></div>
            <div className="rounded-xl bg-neutral-50 p-3 text-center dark:bg-white/5"><p className="font-display text-xl font-bold tabular-nums text-rose-700 dark:text-rose-300">{practiceSession.answeredCount - practiceSession.correctCount}</p><p className="mt-1 text-xs text-neutral-500">Incorrect</p></div>
            <div className="rounded-xl bg-neutral-50 p-3 text-center dark:bg-white/5"><p className="font-display text-xl font-bold tabular-nums text-[var(--quizare-brand-ink)] dark:text-white">{practiceSession.questionCount - practiceSession.answeredCount}</p><p className="mt-1 text-xs text-neutral-500">Unanswered</p></div>
          </div>
          <p className="mt-4 text-center text-xs leading-5 text-neutral-500 dark:text-neutral-400">{practiceSession.status === "EXPIRED" ? "Only answers submitted before the deadline are included. This mock does not affect your official competition record." : "This is a learning assessment only. It does not affect your official competition record."}</p>
          {savedMistakes.length > 0 && <button type="button" disabled={practiceBusy} onClick={() => void retrySavedMistakes()} className="mt-6 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[var(--quizare-accent-strong)]/40 px-4 text-sm font-semibold text-[var(--quizare-accent-deep)] disabled:opacity-50 dark:text-[var(--quizare-accent-ink)]"><RefreshCw className="h-4 w-4" /> Retry missed questions ({savedMistakes.length})</button>}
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
            <div className="flex items-center gap-3 text-xs font-semibold tabular-nums">
              {practiceMode === "MOCK" && (
                <span role="timer" aria-live="off" className={"inline-flex items-center gap-1 " + (mockSecondsRemaining <= 60 ? "text-rose-600 dark:text-rose-300" : "text-neutral-600 dark:text-neutral-300")}>
                  <Clock3 className="h-3.5 w-3.5" />
                  {Math.floor(mockSecondsRemaining / 60)}:{String(mockSecondsRemaining % 60).padStart(2, "0")}
                </span>
              )}
              <span className="uppercase tracking-wider text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">
                {practiceMode === "MOCK" ? "Mock" : "Practice"} · {practiceIndex + 1}/{practiceSession.questionCount}
              </span>
            </div>
          </div>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-neutral-100 dark:bg-white/10">
            <div className="h-full rounded-full bg-[var(--quizare-accent-burnt)] transition-[width] duration-200" style={{ width: `${((practiceIndex + 1) / practiceSession.questionCount) * 100}%` }} />
          </div>
          <p className="mt-5 text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
            {activePracticeQuestion.difficulty.replaceAll("_", " ")} · {activePracticeQuestion.questionType.replaceAll("_", " ")}
          </p>
          <h2 className="mt-2 font-display text-base font-semibold leading-7 text-[var(--quizare-brand-ink)] dark:text-white sm:text-lg">{activePracticeQuestion.stem}</h2>
          <div className="mt-5 space-y-2.5">
            {activePracticeQuestion.options.map((option, optIndex) => {
              const selected = practiceSelection.includes(option.id);
              const correct = practiceResult?.correctOptionIds.includes(option.id) ?? false;
              const wrongSelected = Boolean(practiceResult && selected && !correct);
              return (
                <button
                  key={option.id}
                  type="button"
                  disabled={Boolean(practiceResult) || practiceBusy}
                  aria-pressed={selected}
                  onClick={() => setPracticeSelection((previous) => activePracticeQuestion.questionType === "MULTIPLE_CHOICE" ? (selected ? previous.filter((id) => id !== option.id) : [...previous, option.id]) : [option.id])}
                  className={
                    "flex min-h-12 w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-left text-sm leading-5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--quizare-accent-strong)]/60 " +
                    (practiceResult && correct
                      ? "border-emerald-500 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-200"
                      : wrongSelected
                        ? "border-rose-400 bg-rose-50 text-rose-950 dark:bg-rose-950/30 dark:text-rose-200"
                        : selected
                          ? "border-[var(--quizare-accent-strong)] bg-[var(--quizare-accent-ink)]/15 text-[var(--quizare-brand-ink)] dark:text-white"
                          : "border-neutral-200 text-neutral-700 hover:border-neutral-300 dark:border-white/10 dark:text-neutral-200 dark:hover:border-white/20")
                  }
                >
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md border border-current/30 text-[11px] font-bold">
                    {String.fromCharCode(65 + optIndex)}
                  </span>
                  <span className="min-w-0 flex-1">{option.text}</span>
                  {practiceResult && correct && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />}
                  {wrongSelected && <XCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />}
                </button>
              );
            })}
          </div>
          {practiceResult ? (
            <div role="status" aria-live="polite" className="mt-5 rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-white/10 dark:bg-white/5">
              <p className={"text-sm font-bold " + (practiceResult.correct ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300")}>
                {practiceResult.correct ? "Correct answer" : "Not quite — review the explanation"}
              </p>
              <p className="mt-2 text-xs leading-6 text-neutral-700 dark:text-neutral-300 sm:text-sm">{practiceResult.explanation}</p>
              <p className="mt-3 text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                Score so far: {practiceResult.correctCount} of {practiceResult.answeredCount} correct
              </p>
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500 dark:text-neutral-400">
              <span>{activePracticeQuestion.questionType === "MULTIPLE_CHOICE" ? "Select all correct options." : "Choose one answer."}</span>
              <span className="hidden sm:inline">Keys A–{String.fromCharCode(64 + Math.max(1, activePracticeQuestion.options.length))} · Enter to submit</span>
            </div>
          )}
          {practiceResult ? (
            <button type="button" onClick={nextPracticeQuestion} className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-sm font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">
              {practiceIndex + 1 === practiceSession.questionCount ? (practiceMode === "MOCK" ? "View mock results" : "Finish session") : "Next question"} <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button type="button" disabled={!practiceSelection.length || practiceBusy || (practiceMode === "MOCK" && mockSecondsRemaining <= 0)} onClick={() => void submitPractice()} className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-sm font-semibold text-white disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">
              {practiceBusy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null} Check answer
            </button>
          )}
        </section>
      )}

      {screen === "reader" && activeLesson && lessonIntroOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/75 px-4 py-6 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="lesson-intro-title"
            aria-describedby="lesson-intro-summary"
            className="my-auto w-full max-w-[560px] rounded-3xl border border-white/10 bg-[var(--quizare-surface-ink)] p-5 text-white shadow-2xl shadow-black/40 sm:p-7"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 type-eyebrow text-[var(--quizare-accent-ink)]">
                <span>{activeLesson.estimatedMinutes} min lesson</span>
                <span aria-hidden="true">·</span>
                <span>{slides.length} {slides.length === 1 ? "slide" : "slides"}</span>
                <span aria-hidden="true">·</span>
                <span>{statusLabel(activeLesson.progress)}</span>
              </div>
              <button type="button" aria-label="Close lesson introduction" onClick={() => {
                setLessonIntroOpen(false);
                setScreen((isChallengeScoped || standalone) && !activeCourseId ? "library" : "course");
              }} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15 text-white/75 transition hover:bg-white/10 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <h1 id="lesson-intro-title" className="mt-3 font-display text-xl font-bold leading-snug text-white sm:text-2xl">{activeLesson.title}</h1>
            <p id="lesson-intro-summary" className="mt-2 text-sm leading-6 text-white/70">{activeLesson.summary}</p>
            {activeLesson.objective && (
              <div className="mt-5 border-l-2 border-[var(--quizare-accent-burnt)] pl-4">
                <p className="type-eyebrow text-[var(--quizare-accent-ink)]">By the end of this lesson</p>
                <p className="mt-1.5 text-sm leading-6 text-white/85">{activeLesson.objective}</p>
              </div>
            )}
            <button
              type="button"
              autoFocus
              onClick={() => setLessonIntroOpen(false)}
              className="mt-6 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--quizare-accent-ink)] px-5 py-3 text-sm font-bold text-[var(--quizare-brand-ink)] transition hover:bg-[var(--quizare-accent-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--quizare-accent-ink)]"
            >
              {activeLesson.progress === "in_progress" ? "Resume lesson" : "Start lesson"} <ArrowRight className="h-4 w-4" />
            </button>
          </section>
        </div>
      )}

      {screen === "reader" && activeLesson && (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-[var(--quizare-learn-canvas-soft)] px-4 pb-[calc(env(safe-area-inset-bottom)+96px)] pt-[calc(env(safe-area-inset-top)+16px)] dark:bg-[var(--quizare-learn-canvas-darkest)] sm:pb-12">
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
              <span className="text-[11px] font-semibold uppercase tracking-[0.1em] tabular-nums text-neutral-500 dark:text-neutral-400">
                Lesson {activeLessonNumber} of {courseResponse?.course.progress.totalLessons}
              </span>
            </div>

            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="text-xs font-semibold text-[var(--quizare-brand-ink)] dark:text-white">
                {activeSlide?.kind === "practice" ? "Final check" : "Lesson slides"}
              </p>
              <span className="text-xs font-medium tabular-nums text-neutral-500 dark:text-neutral-400">
                Slide {slideIndex + 1} of {slides.length}
              </span>
            </div>
            <div className="mt-1 flex gap-1.5" role="group" aria-label="Slide progress">
              {slides.map((slide, index) => (
                <button
                  key={`${slide.kind}-${index}`}
                  type="button"
                  disabled={saving}
                  aria-label={`Slide ${index + 1} of ${slides.length}: ${slide.heading}`}
                  aria-current={index === slideIndex ? "step" : undefined}
                  onClick={() => void changeSlide(index)}
                  className="group flex flex-1 items-center py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--quizare-accent-strong)]/60 rounded"
                >
                  <span
                    className={
                      "h-1.5 w-full rounded-full transition-colors " +
                      (index === slideIndex
                        ? "bg-[var(--quizare-brand-ink)] dark:bg-[var(--quizare-accent-ink)]"
                        : index < slideIndex
                          ? "bg-[var(--quizare-accent-burnt)]"
                          : "bg-neutral-200 group-hover:bg-neutral-300 dark:bg-white/10 dark:group-hover:bg-white/25")
                    }
                  />
                </button>
              ))}
            </div>

            <article className="mt-2 min-h-[48vh] rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm shadow-neutral-900/[0.02] dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] sm:min-h-[360px] sm:p-7" aria-live="polite">
              {activeSlide?.kind === "content" ? (
                <>
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">KEY IDEA · {String(slideIndex + 1).padStart(2, "0")}</p>
                  <h2 className="mt-2.5 font-display text-lg font-semibold leading-snug text-[var(--quizare-brand-ink)] dark:text-white sm:text-xl">{activeSlide.heading}</h2>
                  <p className="mt-3 text-sm leading-7 text-neutral-700 dark:text-neutral-200 sm:text-[15px]">{activeSlide.body}</p>
                  {activeSlide.images.length > 0 && (
                    <div className={"mt-5 grid gap-3 " + (activeSlide.images.length > 1 ? "sm:grid-cols-2" : "grid-cols-1")}>
                      {activeSlide.images.map((image, index) => {
                        let safeUrl = "";
                        try { const parsed = new URL(image.url); if (parsed.protocol === "https:" && !parsed.username && !parsed.password) safeUrl = image.url; } catch { /* Invalid editorial image URLs are ignored. */ }
                        return safeUrl ? (
                          <figure key={safeUrl + index} className="min-w-0 overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50 dark:border-white/10 dark:bg-[var(--quizare-learn-surface-dark)]">
                            <img src={safeUrl} alt={image.alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="max-h-[420px] w-full object-contain" />
                            {image.caption && <figcaption className="px-3 py-2 text-xs leading-5 text-neutral-500 dark:text-neutral-400">{image.caption}</figcaption>}
                          </figure>
                        ) : null;
                      })}
                    </div>
                  )}
                  {activeSlide.links.length > 0 && (
                    <section className="mt-6 border-t border-neutral-100 pt-5 dark:border-white/10">
                      <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-neutral-500 dark:text-neutral-400">Continue learning</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {activeSlide.links.map((link) => (
                          <button key={link.id} type="button" disabled={saving} onClick={() => void teleportTo(link)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--quizare-accent-strong)]/40 bg-[var(--quizare-accent-ink)]/10 px-3.5 py-2 text-xs font-semibold text-[var(--quizare-accent-deep)] disabled:opacity-50 dark:text-[var(--quizare-accent-ink)]">
                            {link.label}<ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        ))}
                      </div>
                      <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">Opening a link keeps your place on this slide so you can return anytime.</p>
                    </section>
                  )}
                  {activeSlide.takeaways.length > 0 && (
                    <ul className="mt-6 space-y-2.5 border-t border-neutral-100 pt-5 dark:border-white/10">
                      {activeSlide.takeaways.map((takeaway, takeawayIndex) => (
                        <li key={`${takeawayIndex}-${takeaway}`} className="flex gap-2.5 text-sm leading-6 text-neutral-600 dark:text-neutral-300">
                          <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]" /> {takeaway}
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : activeSlide?.kind === "practice" ? (
                <>
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">YOUR TURN · FINAL SLIDE</p>
                  <h2 className="mt-2.5 font-display text-lg font-semibold leading-snug text-[var(--quizare-brand-ink)] dark:text-white sm:text-xl">Put it into practice</h2>
                  <p className="mt-3 text-sm leading-7 text-neutral-700 dark:text-neutral-200 sm:text-[15px]">{activeSlide.body}</p>
                  <div className="mt-6 rounded-xl bg-[var(--quizare-learn-surface-soft)] p-4 dark:bg-[var(--quizare-learn-surface-dark)]">
                    <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">Your deliverable</p>
                    <p className="mt-2 text-sm leading-6 text-neutral-700 dark:text-neutral-200">{activeSlide.deliverable}</p>
                  </div>
                  <p className="mt-5 text-xs leading-5 text-neutral-500 dark:text-neutral-400">You can return to this lesson at any time. Completing it records learning progress, not an official competition score.</p>
                  {activeLesson.progress === "completed" && (
                    <section className="mt-6 border-t border-neutral-100 pt-5 dark:border-white/10" aria-label="Lesson feedback">
                      <h3 className="text-sm font-semibold text-[var(--quizare-brand-ink)] dark:text-white">Was this lesson helpful?</h3>
                      {feedbackSaved ? (
                        <p role="status" className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">Thank you. Your feedback has been saved.</p>
                      ) : (
                        <>
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button type="button" aria-pressed={feedbackRating === "helpful"} onClick={() => setFeedbackRating("helpful")} className={"min-h-11 rounded-xl border px-4 text-xs font-semibold " + (feedbackRating === "helpful" ? "border-[var(--quizare-accent-strong)] bg-[var(--quizare-accent-ink)]/15 text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]" : "border-neutral-200 text-neutral-600 dark:border-white/10 dark:text-neutral-300")}>Yes, helpful</button>
                            <button type="button" aria-pressed={feedbackRating === "not_helpful"} onClick={() => setFeedbackRating("not_helpful")} className={"min-h-11 rounded-xl border px-4 text-xs font-semibold " + (feedbackRating === "not_helpful" ? "border-[var(--quizare-accent-strong)] bg-[var(--quizare-accent-ink)]/15 text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]" : "border-neutral-200 text-neutral-600 dark:border-white/10 dark:text-neutral-300")}>Not quite</button>
                          </div>
                          <textarea value={feedbackComment} onChange={(event) => setFeedbackComment(event.target.value.slice(0, 500))} rows={2} maxLength={500} placeholder="What could be clearer or more useful? (optional)" className="mt-3 w-full resize-y rounded-xl border border-neutral-200 bg-white p-3 text-xs leading-5 text-neutral-700 outline-none focus:border-[var(--quizare-accent-strong)] dark:border-white/10 dark:bg-[var(--quizare-learn-surface-dark)] dark:text-neutral-200" />
                          <button type="button" disabled={!feedbackRating || feedbackSaving} onClick={() => void sendLessonFeedback()} className="mt-3 inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">{feedbackSaving ? "Saving…" : "Send feedback"}</button>
                        </>
                      )}
                    </section>
                  )}
                </>
              ) : (
                <div className="flex min-h-[30vh] items-center justify-center"><LoaderCircle className="h-5 w-5 animate-spin text-neutral-400" /></div>
              )}
            </article>

            {/* Footer controls kept inside the reader overlay so desktop (sm:static) stays above the backdrop */}
            <div className="fixed inset-x-0 bottom-0 z-10 border-t border-neutral-200 bg-white/95 px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3 backdrop-blur-xl dark:border-white/10 dark:bg-[var(--quizare-learn-canvas-darkest)]/95 sm:static sm:mt-5 sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
              <div className="mx-auto flex max-w-[780px] items-center gap-2.5">
                <button
                  type="button"
                  aria-label="Previous slide"
                  disabled={saving || slideIndex === 0}
                  onClick={() => void changeSlide(slideIndex - 1)}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3.5 text-xs font-semibold text-[var(--quizare-brand-ink)] transition hover:bg-neutral-50 disabled:opacity-40 dark:border-white/15 dark:bg-[var(--quizare-surface-ink)] dark:text-white dark:hover:bg-white/10"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span className="hidden sm:inline">Previous</span>
                </button>
                {slideIndex < slides.length - 1 ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void changeSlide(slideIndex + 1)}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-sm font-semibold text-white transition hover:bg-[var(--quizare-brand-hover-deep)] disabled:opacity-60 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)] dark:hover:bg-[var(--quizare-accent-hover)]"
                  >
                    {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
                    Next slide
                    <ChevronRight className="h-4 w-4" />
                  </button>
                ) : activeLesson.progress === "completed" ? (
                  <button
                    type="button"
                    onClick={() => setScreen(!activeCourseId && (isChallengeScoped || standalone) ? "library" : "course")}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-sm font-semibold text-white transition hover:bg-[var(--quizare-brand-hover-deep)] dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)] dark:hover:bg-[var(--quizare-accent-hover)]"
                  >
                    {!activeCourseId && (isChallengeScoped || standalone) ? (challengeContext ? "Back to preparation" : "Back to Learn") : "Back to course"}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void completeCurrentLesson()}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-sm font-semibold text-white transition hover:bg-[var(--quizare-brand-hover-deep)] disabled:opacity-60 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)] dark:hover:bg-[var(--quizare-accent-hover)]"
                  >
                    {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                    Complete lesson
                  </button>
                )}
              </div>
              <p className="mt-2 hidden text-center text-[11px] text-neutral-500 dark:text-neutral-400 sm:block">
                Tip: Use Left and Right arrow keys to move between slides.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
