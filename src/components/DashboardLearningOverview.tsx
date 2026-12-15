import React, { useEffect, useMemo, useState } from "react";
import { ArrowRight, BookOpen, Brain, RotateCcw } from "lucide-react";
import { useQuizare } from "../services/QuizareContext";
import type { Quiz } from "../types/domain";
import {
  fetchLearningCatalog, fetchLearningCourse, fetchLearningMistakes, fetchLearningPath,
  fetchLearningPracticeSummary, fetchLearningTaxonomy,
  type LearningCatalog, type LearningLesson, type LearningMistake,
  type LearningPracticeSummary, type LearningTaxonomyNode,
} from "../services/learningApi";

type Props = { registeredChallenges: Quiz[] };

export const DashboardLearningOverview: React.FC<Props> = ({ registeredChallenges }) => {
  const { currentUser, navigate } = useQuizare();
  const courseIds = useMemo(() => [...new Set(registeredChallenges.flatMap((quiz) => quiz.learningCourseIds ?? []))].slice(0, 50), [registeredChallenges]);
  const lessonIds = useMemo(() => [...new Set(registeredChallenges.flatMap((quiz) => quiz.learningLessonIds ?? []))].slice(0, 100), [registeredChallenges]);
  const topicIds = useMemo(() => [...new Set(registeredChallenges.flatMap((quiz) => quiz.learningTopicIds ?? []))].slice(0, 30), [registeredChallenges]);
  const scopeKey = [courseIds.join(","), lessonIds.join(","), topicIds.join(",")].join("|");
  const [catalog, setCatalog] = useState<LearningCatalog | null>(null);
  const [taxonomy, setTaxonomy] = useState<LearningTaxonomyNode[]>([]);
  const [resumeLesson, setResumeLesson] = useState<LearningLesson | null>(null);
  const [practice, setPractice] = useState<LearningPracticeSummary | null>(null);
  const [mistakes, setMistakes] = useState<LearningMistake[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    if (!currentUser) {
      setCatalog(null); setTaxonomy([]); setResumeLesson(null); setPractice(null); setMistakes([]);
      return () => { active = false; };
    }
    setLoading(true); setError("");
    const load = async () => {
      const [catalogResult, taxonomyResult, pathResult, practiceResult, mistakesResult] = await Promise.allSettled([
        fetchLearningCatalog(courseIds, lessonIds),
        fetchLearningTaxonomy(),
        fetchLearningPath(),
        fetchLearningPracticeSummary(),
        fetchLearningMistakes(),
      ]);
      if (!active) return;
      const nextCatalog = catalogResult.status === "fulfilled" ? catalogResult.value : null;
      const nextTaxonomy = taxonomyResult.status === "fulfilled" ? taxonomyResult.value : [];
      const pathLessons = pathResult.status === "fulfilled" ? pathResult.value.lessons : [];
      setCatalog(nextCatalog); setTaxonomy(nextTaxonomy);
      setPractice(practiceResult.status === "fulfilled" ? practiceResult.value : null);
      setMistakes(mistakesResult.status === "fulfilled" ? mistakesResult.value : []);

      const inProgressCourses = (nextCatalog?.courses ?? []).filter((course) => course.progress.inProgressLessons > 0).slice(0, 3);
      const courseResults = await Promise.allSettled(inProgressCourses.map((course) => fetchLearningCourse(course.id)));
      if (!active) return;
      const courseLessons = courseResults.flatMap((result) => result.status === "fulfilled"
        ? result.value.modules.flatMap((module) => module.lessons) : []);
      const standaloneLessons = nextCatalog?.standaloneLessons ?? nextCatalog?.lessons ?? [];
      const byId = new Map<string, LearningLesson>();
      [...pathLessons, ...standaloneLessons, ...courseLessons].forEach((lesson) => byId.set(lesson.id, lesson));
      const latest = [...byId.values()]
        .filter((lesson) => lesson.progress === "in_progress")
        .sort((a, b) => (b.startedAtMs ?? 0) - (a.startedAtMs ?? 0))[0] ?? null;
      setResumeLesson(latest);
      if (catalogResult.status === "rejected") setError("Your learning catalogue is temporarily unavailable.");
    };
    void load().catch(() => { if (active) setError("Your learning overview could not be loaded."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [currentUser?.uid, scopeKey]);

  const topicNames = useMemo(() => new Map(taxonomy.filter((node) => node.level === "TOPIC").map((node) => [node.id, node.name])), [taxonomy]);

  return (
    <section aria-labelledby="dashboard-learning-title" className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)] sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">YOUR STUDY PROGRESS</p>
          <h2 id="dashboard-learning-title" className="mt-1 font-display text-lg font-semibold ui-text">Learning overview</h2>
          <p className="mt-1 text-xs leading-5 ui-text-muted">Courses, lessons and independent practice — separate from official competition results.</p>
        </div>
        <button type="button" onClick={() => navigate("learn")} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-neutral-200 px-3 py-2 text-xs font-semibold ui-text dark:border-neutral-700">Open Learn <ArrowRight className="h-3.5 w-3.5"/></button>
      </div>
      {loading ? <p role="status" className="text-xs text-neutral-500">Loading your learning progress…</p> : error && !catalog ? <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-200">{error}</p> : <>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-900/60"><p className="type-meta">Lessons completed</p><p className="mt-1 font-display text-xl font-semibold tabular-nums ui-text">{catalog?.summary.completedLessons ?? 0}</p></div>
          <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-900/60"><p className="type-meta">Practice sessions</p><p className="mt-1 font-display text-xl font-semibold tabular-nums ui-text">{practice?.summary.completedSessions ?? 0}</p></div>
          <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-900/60"><p className="type-meta">Mistakes to review</p><p className="mt-1 font-display text-xl font-semibold tabular-nums ui-text">{mistakes.length}</p></div>
        </div>
        {resumeLesson && <div className="flex flex-col gap-3 rounded-xl border border-[var(--quizare-accent-strong)]/30 bg-[var(--quizare-accent-ink)]/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0"><p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">CONTINUE LEARNING</p><h3 className="mt-1 truncate text-sm font-semibold ui-text">{resumeLesson.title}</h3><p className="mt-1 text-xs ui-text-muted">Resume from slide {resumeLesson.currentSlideIndex + 1} · {resumeLesson.estimatedMinutes} min</p></div>
          <button type="button" onClick={() => navigate("learn", resumeLesson.id)} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-[var(--quizare-brand-ink)] px-4 text-xs font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Resume lesson <ArrowRight className="h-3.5 w-3.5"/></button>
        </div>}
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold ui-text">Your learning paths</h3><span className="type-meta">{catalog?.courses.length ?? 0} linked courses</span></div>
            {(catalog?.courses ?? []).slice(0, 4).map((course) => <button key={course.id} type="button" onClick={() => navigate("learn")} className="mt-2 flex min-h-14 w-full items-center justify-between gap-3 rounded-lg border border-neutral-200 px-3 py-2 text-left dark:border-neutral-700"><span className="min-w-0"><span className="block truncate text-xs font-semibold ui-text">{course.title}</span><span className="mt-1 block text-[10px] text-neutral-500">{course.progress.completedLessons}/{course.progress.totalLessons} lessons complete</span></span><span className="shrink-0 text-xs font-semibold tabular-nums ui-brand-accent">{course.progress.percentComplete}%</span></button>)}
            {(catalog?.courses.length ?? 0) === 0 && <p className="mt-2 text-xs text-neutral-500">No challenge-linked courses yet. Explore the learning library to get started.</p>}
            {taxonomy.filter((node) => node.level === "SUBJECT").slice(0, 3).map((subject) => {
              const topics = taxonomy.filter((node) => node.level === "TOPIC" && node.parentId === subject.id);
              return <div key={subject.id} className="mt-3"><p className="text-xs font-semibold ui-text">{subject.name}</p><p className="mt-1 text-[10px] leading-4 text-neutral-500">{topics.slice(0, 4).map((topic) => topic.name).join(" · ") || "Topics are being added."}</p></div>;
            })}
          </div>
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold ui-text">Practice activity</h3><span className="type-meta">Independent study</span></div>
            {(practice?.sessions ?? []).slice(0, 3).map((session) => <div key={session.id} className="mt-2 rounded-lg border border-neutral-200 px-3 py-2 dark:border-neutral-700"><div className="flex items-center justify-between gap-2"><p className="text-xs font-semibold ui-text">{session.topicName}</p><span className="text-[10px] text-neutral-500">{session.mode === "MOCK" ? "Mock exam" : "Practice"}</span></div><p className="mt-1 text-[10px] text-neutral-500">{session.status.replaceAll("_", " ")} · {session.correctCount}/{session.questionCount} correct · {new Date(session.createdAtMs).toLocaleDateString()}</p></div>)}
            {(practice?.sessions.length ?? 0) === 0 && <p className="mt-2 text-xs text-neutral-500">Practice and mock-exam sessions will appear here.</p>}
            {mistakes.length > 0 && <div className="mt-3 rounded-lg bg-amber-50 p-3 dark:bg-amber-950/20"><p className="text-xs font-semibold text-amber-900 dark:text-amber-200">{mistakes.length} saved {mistakes.length === 1 ? "mistake" : "mistakes"} need review</p><p className="mt-1 text-[10px] text-amber-800/80 dark:text-amber-200/80">Reviewing mistakes is study activity, not an official competition score.</p><button type="button" onClick={() => navigate("learn")} className="mt-2 text-xs font-semibold underline text-amber-900 dark:text-amber-200">Review in Learn</button></div>}
          </div>
        </div>
        {registeredChallenges.length > 0 && <div className="border-t border-neutral-100 pt-4 dark:border-neutral-800"><h3 className="text-sm font-semibold ui-text">Challenge preparation</h3><div className="mt-2 flex flex-wrap gap-2">{registeredChallenges.slice(0, 5).map((quiz) => {
          const topics = (quiz.learningTopicIds ?? []).map((id) => topicNames.get(id)).filter(Boolean);
          const linked = (quiz.learningCourseIds?.length ?? 0) + (quiz.learningLessonIds?.length ?? 0);
          return <button key={quiz.id} type="button" onClick={() => navigate("quiz-details", quiz.id)} className="rounded-full border border-neutral-200 px-3 py-2 text-[10px] font-semibold ui-text dark:border-neutral-700">{quiz.title}{topics.length ? " · " + topics.slice(0, 2).join(", ") : linked ? " · Preparation resources linked" : ""}</button>;
        })}</div></div>}
      </>}
    </section>
  );
};
