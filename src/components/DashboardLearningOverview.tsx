import React, { useEffect, useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import { useQuizare } from "../services/QuizareContext";
import type { Quiz } from "../types/domain";
import {
  fetchLatestLearningResume, fetchLearningCatalog, fetchLearningMistakes,
  fetchLearningPracticeSummary, fetchLearningTaxonomy,
  type LearningCatalog, type LearningLesson, type LearningMistake,
  type LearningPracticeSummary, type LearningTaxonomyNode,
} from "../services/learningApi";

type Props = { registeredChallenges: Array<Pick<Quiz, "id" | "title" | "learningCourseIds" | "learningLessonIds" | "learningTopicIds">> };

export const DashboardLearningOverview: React.FC<Props> = ({ registeredChallenges }) => {
  const { currentUser, navigate } = useQuizare();
  const courseIds = useMemo(() => [...new Set(registeredChallenges.flatMap((quiz) => quiz.learningCourseIds ?? []))].slice(0, 50), [registeredChallenges]);
  const lessonIds = useMemo(() => [...new Set(registeredChallenges.flatMap((quiz) => quiz.learningLessonIds ?? []))].slice(0, 100), [registeredChallenges]);
  // The registrations array can be recreated during refreshes even when its
  // linked learning IDs are unchanged. Depend on the stable ID values rather
  // than array identity so catalogue reads only run for a real ID change.
  const courseIdsKey = JSON.stringify(courseIds);
  const lessonIdsKey = JSON.stringify(lessonIds);
  const [catalog, setCatalog] = useState<LearningCatalog | null>(null);
  const [taxonomy, setTaxonomy] = useState<LearningTaxonomyNode[]>([]);
  const [resumeLesson, setResumeLesson] = useState<LearningLesson | null>(null);
  const [practice, setPractice] = useState<LearningPracticeSummary | null>(null);
  const [mistakes, setMistakes] = useState<LearningMistake[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [activityLoading, setActivityLoading] = useState(false);
  const [error, setError] = useState("");
  const loading = catalogLoading || activityLoading;

  // Registration-linked course/lesson IDs can change as registration history
  // refreshes. Only the catalogue request depends on those IDs.
  useEffect(() => {
    let active = true;
    if (!currentUser?.uid) {
      setCatalog(null);
      setCatalogLoading(false);
      setError("");
      return () => { active = false; };
    }
    setCatalogLoading(true);
    setError("");
    void fetchLearningCatalog(courseIds, lessonIds)
      .then((nextCatalog) => { if (active) setCatalog(nextCatalog); })
      .catch(() => {
        if (active) {
          setCatalog(null);
          setError("Your learning catalogue is temporarily unavailable.");
        }
      })
      .finally(() => { if (active) setCatalogLoading(false); });
    return () => { active = false; };
  }, [currentUser?.uid, courseIdsKey, lessonIdsKey]);

  // Member activity and taxonomy do not depend on registered challenge links;
  // load them once per signed-in member instead of repeating them on every
  // registration refresh.
  useEffect(() => {
    let active = true;
    if (!currentUser?.uid) {
      setTaxonomy([]);
      setResumeLesson(null);
      setPractice(null);
      setMistakes([]);
      setActivityLoading(false);
      return () => { active = false; };
    }
    setActivityLoading(true);
    void Promise.allSettled([
      fetchLearningTaxonomy(),
      fetchLatestLearningResume(),
      fetchLearningPracticeSummary(),
      fetchLearningMistakes(),
    ]).then(([taxonomyResult, pathResult, practiceResult, mistakesResult]) => {
      if (!active) return;
      setTaxonomy(taxonomyResult.status === "fulfilled" ? taxonomyResult.value : []);
      setResumeLesson(pathResult.status === "fulfilled" ? pathResult.value : null);
      setPractice(practiceResult.status === "fulfilled" ? practiceResult.value : null);
      setMistakes(mistakesResult.status === "fulfilled" ? mistakesResult.value : []);
    }).finally(() => { if (active) setActivityLoading(false); });
    return () => { active = false; };
  }, [currentUser?.uid]);

  const topicNames = useMemo(() => new Map(taxonomy.filter((node) => node.level === "TOPIC").map((node) => [node.id, node.name])), [taxonomy]);
  const courses = catalog?.courses ?? [];
  const sessions = practice?.sessions ?? [];
  const completedLessonsCount = catalog?.summary.completedLessons ?? 0;
  const completedSessionsCount = practice?.summary.completedSessions ?? 0;
  const hasAnyLearningContent = Boolean(
    resumeLesson ||
    courses.length > 0 ||
    sessions.length > 0 ||
    mistakes.length > 0 ||
    completedLessonsCount > 0 ||
    completedSessionsCount > 0,
  );

  return (
    <section aria-labelledby="dashboard-learning-title" className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)] sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">YOUR STUDY PROGRESS</p>
          <h2 id="dashboard-learning-title" className="mt-1 font-display text-lg font-semibold ui-text">Learning overview</h2>
          <p className="mt-1 text-xs leading-5 ui-text-muted">Courses, lessons, and independent practice — tracked separately from official rankings.</p>
        </div>
        <button
          type="button"
          onClick={() => navigate("learn")}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-neutral-200 px-3.5 py-2 text-xs font-semibold ui-text transition hover:border-[var(--quizare-accent-strong)]/50 dark:border-neutral-700"
        >
          Open Learn <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {loading ? (
        <div role="status" aria-live="polite" className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="h-16 animate-pulse rounded-xl bg-neutral-100 dark:bg-neutral-900/60" />
            <div className="h-16 animate-pulse rounded-xl bg-neutral-100 dark:bg-neutral-900/60" />
            <div className="h-16 animate-pulse rounded-xl bg-neutral-100 dark:bg-neutral-900/60" />
          </div>
          <span className="sr-only">Loading your learning progress…</span>
        </div>
      ) : error && !catalog ? (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-200">
          {error}
        </p>
      ) : !hasAnyLearningContent ? (
        <div className="rounded-xl border border-dashed border-neutral-200 bg-neutral-50/70 p-5 text-center dark:border-neutral-800 dark:bg-neutral-900/40">
          <p className="text-sm font-semibold ui-text">Start building your study streak</p>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-5 ui-text-muted">
            Completed lessons, practice sessions, and saved mistakes for review will appear here once you begin studying.
          </p>
          <button
            type="button"
            onClick={() => navigate("learn")}
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-xs font-semibold text-white transition hover:bg-[var(--quizare-brand-hover)] dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"
          >
            Explore Learn library <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
            <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-900/60">
              <p className="text-[11px] font-medium ui-text-muted">Lessons done</p>
              <p className="mt-1 font-display text-xl font-semibold tabular-nums ui-text">{completedLessonsCount}</p>
            </div>
            <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-900/60">
              <p className="text-[11px] font-medium ui-text-muted">Practice sets</p>
              <p className="mt-1 font-display text-xl font-semibold tabular-nums ui-text">{completedSessionsCount}</p>
            </div>
            <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-900/60">
              <p className="text-[11px] font-medium ui-text-muted">To revisit</p>
              <p className="mt-1 font-display text-xl font-semibold tabular-nums ui-text">{mistakes.length}</p>
            </div>
          </div>

          {resumeLesson && (
            <div className="flex flex-col gap-3 rounded-xl border border-[var(--quizare-accent-strong)]/30 bg-[var(--quizare-accent-ink)]/10 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">CONTINUE LEARNING</p>
                <h3 className="mt-1 truncate text-sm font-semibold ui-text">{resumeLesson.title}</h3>
                <p className="mt-0.5 text-xs tabular-nums ui-text-muted">
                  Slide {resumeLesson.currentSlideIndex + 1} · {resumeLesson.estimatedMinutes} min
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate("learn", resumeLesson.id)}
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-xs font-semibold text-white transition hover:bg-[var(--quizare-brand-hover)] dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"
              >
                Resume lesson <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold ui-text">Your learning paths</h3>
                <span className="text-xs tabular-nums ui-text-muted">{courses.length} {courses.length === 1 ? "course" : "courses"}</span>
              </div>
              {courses.length > 0 ? (
                <div className="mt-2 space-y-2">
                  {courses.slice(0, 4).map((course) => (
                    <button
                      key={course.id}
                      type="button"
                      onClick={() => navigate("learn")}
                      className="flex min-h-14 w-full flex-col justify-center gap-1.5 rounded-xl border border-neutral-200 px-3.5 py-2.5 text-left transition hover:border-[var(--quizare-accent-strong)]/50 dark:border-neutral-700"
                    >
                      <div className="flex w-full items-center justify-between gap-3">
                        <span className="truncate text-xs font-semibold ui-text">{course.title}</span>
                        <span className="shrink-0 text-xs font-semibold tabular-nums ui-brand-accent">{course.progress.percentComplete}%</span>
                      </div>
                      <div className="flex w-full items-center gap-2.5">
                        <div className="h-1 flex-1 overflow-hidden rounded-full bg-neutral-100 dark:bg-white/10">
                          <div className="h-full rounded-full bg-[var(--quizare-accent-burnt)]" style={{ width: `${course.progress.percentComplete}%` }} />
                        </div>
                        <span className="shrink-0 text-[11px] tabular-nums ui-text-muted">
                          {course.progress.completedLessons}/{course.progress.totalLessons}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs leading-5 ui-text-muted">Published courses will appear here once linked to your challenges or started in Learn.</p>
              )}
              {taxonomy.filter((node) => node.level === "SUBJECT").slice(0, 3).map((subject) => {
                const topics = taxonomy.filter((node) => node.level === "TOPIC" && node.parentId === subject.id);
                if (!topics.length) return null;
                return (
                  <div key={subject.id} className="mt-3">
                    <p className="text-xs font-semibold ui-text">{subject.name}</p>
                    <p className="mt-0.5 text-xs leading-5 ui-text-muted">{topics.slice(0, 4).map((topic) => topic.name).join(" · ")}</p>
                  </div>
                );
              })}
            </div>

            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold ui-text">Practice activity</h3>
                <span className="text-xs ui-text-muted">Independent study</span>
              </div>
              {sessions.length > 0 ? (
                <div className="mt-2 space-y-2">
                  {sessions.slice(0, 3).map((session) => (
                    <div key={session.id} className="rounded-xl border border-neutral-200 px-3.5 py-2.5 dark:border-neutral-700">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-semibold ui-text">{session.topicName}</p>
                        <span className="shrink-0 text-[11px] font-medium ui-text-muted">{session.mode === "MOCK" ? "Timed mock" : "Practice"}</span>
                      </div>
                      <p className="mt-1 text-xs tabular-nums ui-text-muted">
                        {session.correctCount}/{session.questionCount} correct · {new Date(session.createdAtMs).toLocaleDateString()}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs leading-5 ui-text-muted">Practice and timed mock sessions will appear here as you test your knowledge.</p>
              )}
              {mistakes.length > 0 && (
                <div className="mt-3 rounded-xl border border-amber-200/70 bg-amber-50 p-3.5 dark:border-amber-500/20 dark:bg-amber-950/20">
                  <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                    {mistakes.length} saved {mistakes.length === 1 ? "mistake" : "mistakes"} to review
                  </p>
                  <p className="mt-1 text-xs leading-5 text-amber-800/80 dark:text-amber-200/80">
                    Revisit missed practice questions with their explanations before your next challenge.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate("learn")}
                    className="mt-2 inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold text-amber-900 underline dark:text-amber-200"
                  >
                    Review in Learn <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {registeredChallenges.length > 0 && (
        <div className="border-t border-neutral-100 pt-4 dark:border-neutral-800">
          <h3 className="text-sm font-semibold ui-text">Challenge preparation</h3>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {registeredChallenges.slice(0, 5).map((quiz) => {
              const topics = (quiz.learningTopicIds ?? []).map((id) => topicNames.get(id)).filter(Boolean);
              const hasLinked = (quiz.learningCourseIds?.length ?? 0) + (quiz.learningLessonIds?.length ?? 0) + (quiz.learningTopicIds?.length ?? 0) > 0;
              return (
                <button
                  key={quiz.id}
                  type="button"
                  onClick={() => navigate(hasLinked ? "quiz-learn" : "quiz-details", quiz.id)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-neutral-200 px-3.5 py-2 text-xs font-semibold ui-text transition hover:border-[var(--quizare-accent-strong)]/50 dark:border-neutral-700"
                >
                  <span className="max-w-[220px] truncate">{quiz.title}</span>
                  {topics.length > 0 && <span className="font-normal ui-text-muted">· {topics.slice(0, 2).join(", ")}</span>}
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 ui-text-muted" />
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};

