import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  Circle,
  Clock3,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
} from "lucide-react";
import { useQuizare } from "../../services/QuizareContext";
import {
  completeLearningLesson,
  fetchLearningPath,
  startLearningLesson,
  type LearningLesson,
  type LearningPath,
} from "../../services/upshiftApi";

const statusLabel = (status: LearningLesson["progress"]) => {
  if (status === "completed") return "Completed";
  if (status === "in_progress") return "In progress";
  return "Not started";
};

export const LearnView: React.FC = () => {
  const { currentUser, setAuthModalOpen, navigate } = useQuizare();
  const [path, setPath] = useState<LearningPath | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const selectedLesson = useMemo(
    () => path?.lessons.find((lesson) => lesson.id === selectedId) ?? path?.lessons[0] ?? null,
    [path, selectedId],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await fetchLearningPath();
      setPath(result);
      setSelectedId((current) => current && result.lessons.some((lesson) => lesson.id === current)
        ? current
        : result.lessons.find((lesson) => lesson.progress !== "completed")?.id ?? result.lessons[0]?.id ?? "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Your learning path could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setPath(null);
    setSelectedId("");
    if (currentUser) void load();
    else setLoading(false);
  }, [currentUser, load]);

  const updateLesson = async (action: "start" | "complete") => {
    if (!selectedLesson) return;
    setSaving(true);
    setError("");
    try {
      const updated = action === "start"
        ? await startLearningLesson(selectedLesson.id)
        : await completeLearningLesson(selectedLesson.id);
      setPath((previous) => {
        if (!previous) return previous;
        const lessons = previous.lessons.map((lesson) => lesson.id === updated.id ? updated : lesson);
        return {
          ...previous,
          lessons,
          summary: {
            total: lessons.length,
            completed: lessons.filter((lesson) => lesson.progress === "completed").length,
            inProgress: lessons.filter((lesson) => lesson.progress === "in_progress").length,
          },
        };
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Your lesson progress could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  if (!currentUser) {
    return (
      <main className="mx-auto w-full max-w-[1180px] px-4 py-8 sm:px-6 sm:py-10">
        <header className="max-w-3xl">
          <p className="type-eyebrow text-[#9A672F] dark:text-[#F3B76B]">UPSHIFT · LEARN</p>
          <h1 className="mt-3 type-page-title text-[#172D29] dark:text-white">Learn what moves your work forward.</h1>
          <p className="mt-3 text-sm leading-6 text-neutral-600 dark:text-neutral-400">A practical learning path connected to real professional work.</p>
        </header>
        <section className="mt-8 rounded-2xl border border-neutral-200 bg-white p-6 dark:border-white/10 dark:bg-[#111713]">
          <LockKeyhole className="h-5 w-5 text-[#9A672F] dark:text-[#F3B76B]" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-[#172D29] dark:text-white">Sign in to save your learning progress</h2>
          <p className="mt-2 text-sm leading-6 text-neutral-600 dark:text-neutral-400">Your lesson progress is private to your account and will be there when you return.</p>
          <button type="button" onClick={() => setAuthModalOpen(true)} className="mt-5 min-h-11 rounded-xl bg-[#172D29] px-4 py-2.5 text-sm font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Sign in</button>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-[1180px] px-4 py-8 sm:px-6 sm:py-10">
      <header className="max-w-3xl">
        <p className="type-eyebrow text-[#9A672F] dark:text-[#F3B76B]">UPSHIFT · LEARN</p>
        <h1 className="mt-3 type-page-title text-[#172D29] dark:text-white">Learn what moves your work forward.</h1>
        <p className="mt-3 text-sm leading-6 text-neutral-600 dark:text-neutral-400">
          Five short, practical lessons take you from identifying a real problem to testing an offer responsibly.
          Your progress is saved to your account.
        </p>
      </header>

      {error && (
        <div role="alert" className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-300/70 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-400/20 dark:bg-rose-950/20 dark:text-rose-200">
          <span>{error}</span>
          <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1.5 font-semibold"><RefreshCw className="h-3.5 w-3.5" /> Retry</button>
        </div>
      )}

      {loading ? (
        <div className="mt-8 flex min-h-48 items-center justify-center gap-2 text-sm text-neutral-500">
          <LoaderCircle className="h-4 w-4 animate-spin" /> Loading your learning path…
        </div>
      ) : path ? (
        <>
          <section className="mt-7 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-[#111713] sm:p-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-semibold tracking-wide text-[#8A592A] dark:text-[#F3B76B]">YOUR LEARNING PATH</p>
                <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">{path.summary.completed} of {path.summary.total} lessons completed</p>
              </div>
              <p className="text-sm font-semibold tabular-nums text-[#172D29] dark:text-white">{Math.round((path.summary.completed / Math.max(path.summary.total, 1)) * 100)}%</p>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-neutral-100 dark:bg-white/10">
              <div className="h-full rounded-full bg-[#B77A3E] transition-all" style={{ width: `${(path.summary.completed / Math.max(path.summary.total, 1)) * 100}%` }} />
            </div>
          </section>

          <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(280px,0.72fr)_minmax(0,1.55fr)]">
            <nav aria-label="Learning lessons" className="rounded-2xl border border-neutral-200 bg-white p-3 dark:border-white/10 dark:bg-[#111713]">
              <div className="px-3 pb-2 pt-1 text-xs font-semibold text-neutral-500 dark:text-neutral-400">COURSE CONTENT</div>
              <ol className="space-y-1">
                {path.lessons.map((lesson, index) => {
                  const active = selectedLesson?.id === lesson.id;
                  return (
                    <li key={lesson.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(lesson.id)}
                        aria-current={active ? "step" : undefined}
                        className={`flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left transition ${active ? "bg-[#F5F0E8] dark:bg-[#F3B76B]/10" : "hover:bg-neutral-50 dark:hover:bg-white/5"}`}
                      >
                        <span className="mt-0.5 shrink-0 text-neutral-500 dark:text-neutral-400">
                          {lesson.progress === "completed" ? <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" /> : <Circle className={`h-4 w-4 ${active ? "text-[#9A672F]" : ""}`} />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-medium text-neutral-500 dark:text-neutral-400">LESSON {index + 1}</span>
                          <span className={`mt-0.5 block text-sm font-semibold leading-5 ${active ? "text-[#172D29] dark:text-white" : "text-neutral-700 dark:text-neutral-200"}`}>{lesson.title}</span>
                          <span className="mt-1 block text-xs text-neutral-500 dark:text-neutral-400">{statusLabel(lesson.progress)} · {lesson.estimatedMinutes} min</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
              <div className="mt-3 border-t border-neutral-100 px-3 pt-3 dark:border-white/10">
                <button type="button" onClick={() => navigate("build")} className="inline-flex items-center gap-2 text-xs font-semibold text-[#8A592A] hover:underline dark:text-[#F3B76B]">
                  Connect learning to your Build workspace <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </nav>

            {selectedLesson && (
              <article className="min-w-0 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-[#111713] sm:p-7">
                <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-500 dark:text-neutral-400">
                  <span className="inline-flex items-center gap-1.5"><Clock3 className="h-3.5 w-3.5" /> {selectedLesson.estimatedMinutes} min</span>
                  <span>·</span>
                  <span>{statusLabel(selectedLesson.progress)}</span>
                </div>
                <h2 className="mt-3 text-xl font-semibold leading-7 text-[#172D29] dark:text-white">{selectedLesson.title}</h2>
                <p className="mt-2 text-sm leading-6 text-neutral-600 dark:text-neutral-400">{selectedLesson.summary}</p>
                <div className="mt-5 rounded-xl bg-[#F7F8F6] p-4 dark:bg-[#0C120F]">
                  <p className="text-xs font-semibold text-[#8A592A] dark:text-[#F3B76B]">WHAT YOU WILL BE ABLE TO DO</p>
                  <p className="mt-1.5 text-sm leading-6 text-neutral-700 dark:text-neutral-200">{selectedLesson.objective}</p>
                </div>

                <div className="mt-6 space-y-6">
                  {selectedLesson.sections.map((section) => (
                    <section key={section.heading}>
                      <h3 className="text-sm font-semibold text-[#172D29] dark:text-white">{section.heading}</h3>
                      <p className="mt-2 text-sm leading-6 text-neutral-600 dark:text-neutral-300">{section.body}</p>
                      <ul className="mt-3 space-y-2">
                        {section.takeaways.map((takeaway) => (
                          <li key={takeaway} className="flex gap-2 text-sm leading-5 text-neutral-600 dark:text-neutral-300">
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#9A672F] dark:text-[#F3B76B]" /> {takeaway}
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>

                <section className="mt-7 rounded-xl border border-[#D9C8B2] p-4 dark:border-[#F3B76B]/20">
                  <p className="text-xs font-semibold text-[#8A592A] dark:text-[#F3B76B]">PUT IT INTO PRACTICE</p>
                  <p className="mt-2 text-sm leading-6 text-neutral-700 dark:text-neutral-200">{selectedLesson.exercise.prompt}</p>
                  <p className="mt-3 text-xs text-neutral-500 dark:text-neutral-400">Your deliverable: {selectedLesson.exercise.deliverable}</p>
                </section>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 pt-5 dark:border-white/10">
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    {selectedLesson.progress === "completed" ? "You have completed this lesson." : "Progress is saved as you work through the path."}
                  </p>
                  {selectedLesson.progress === "not_started" ? (
                    <button type="button" disabled={saving} onClick={() => void updateLesson("start")} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#172D29] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 dark:bg-[#F3B76B] dark:text-[#172D29]">
                      {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <BookOpenCheck className="h-4 w-4" />} Start lesson
                    </button>
                  ) : selectedLesson.progress === "in_progress" ? (
                    <button type="button" disabled={saving} onClick={() => void updateLesson("complete")} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#172D29] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 dark:bg-[#F3B76B] dark:text-[#172D29]">
                      {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Mark as complete
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="h-4 w-4" /> Completed</span>
                  )}
                </div>
              </article>
            )}
          </div>
        </>
      ) : null}
    </main>
  );
};
