import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, Clock } from "lucide-react";
import { useQuizare } from "../services/QuizareContext";
import {
  fetchAttemptQuestion, fetchAttemptResult, recordAttemptFocusLoss,
  startCompetitionAttempt, submitAttemptAnswer,
} from "../services/quizareApi";

type Question = {
  id: string; prompt: string; options: string[]; categoryTag: string;
  timerSeconds: number; questionIndex: number; questionCount: number;
};
type Result = {
  score: number; correctCount: number; incorrectCount: number;
  unansweredCount: number; totalQuestions: number; completionStatus: string;
};

export const TrustedLiveArenaView: React.FC = () => {
  const { selectedQuizId, quizzes, navigate } = useQuizare();
  const quiz = quizzes.find((item) => item.id === selectedQuizId);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [expiresAtMs, setExpiresAtMs] = useState<number | null>(null);
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(0);
  const [remainingMs, setRemainingMs] = useState(0);
  const [phase, setPhase] = useState<"loading" | "active" | "submitting" | "complete" | "error">("loading");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const submittingRef = useRef(false);

  const loadQuestion = useCallback(async (id: string) => {
    const response = await fetchAttemptQuestion(id);
    if (response.complete) {
      const finalResult = response.result ?? await fetchAttemptResult(id);
      setResult(finalResult);
      setPhase("complete");
      return;
    }
    if (!response.question || typeof response.expiresAtMs !== "number") throw new Error("The next question is unavailable.");
    setQuestion(response.question);
    setExpiresAtMs(response.expiresAtMs);
    const offset = typeof response.serverNowMs === "number" ? response.serverNowMs - Date.now() : 0;
    setServerClockOffsetMs(offset);
    setRemainingMs(Math.max(0, response.expiresAtMs - (Date.now() + offset)));
    setError(null);
    submittingRef.current = false;
    setPhase("active");
  }, []);

  useEffect(() => {
    let active = true;
    if (!quiz) return;
    setPhase("loading");
    void startCompetitionAttempt(quiz.id).then(async (started) => {
      if (!active) return;
      setAttemptId(started.attemptId);
      if (started.status === "SUBMITTED") {
        const finalResult = await fetchAttemptResult(started.attemptId);
        if (active) { setResult(finalResult); setPhase("complete"); }
      } else {
        await loadQuestion(started.attemptId);
      }
    }).catch((cause: unknown) => {
      if (active) {
        setError(cause instanceof Error ? cause.message : "Unable to enter this competition.");
        setPhase("error");
      }
    });
    return () => { active = false; };
  }, [quiz?.id, retry, loadQuestion]);

  const submitChoice = useCallback(async (choice: number) => {
    if (!attemptId || phase !== "active" || submittingRef.current) return;
    submittingRef.current = true;
    setPhase("submitting");
    setError(null);
    try {
      const response = await submitAttemptAnswer(attemptId, choice);
      if (response.complete && response.result) {
        setResult(response.result);
        setPhase("complete");
      } else {
        await loadQuestion(attemptId);
      }
    } catch (cause) {
      // If the server committed but the response was lost, fetching the current
      // question safely resumes at the next server-owned position.
      try { await loadQuestion(attemptId); }
      catch {
        submittingRef.current = false;
        setError(cause instanceof Error ? cause.message : "The answer could not be confirmed. Check your connection and retry.");
        setPhase("error");
      }
    }
  }, [attemptId, phase, loadQuestion]);

  useEffect(() => {
    if (phase !== "active" || expiresAtMs === null) return;
    const tick = () => {
      const left = Math.max(0, expiresAtMs - (Date.now() + serverClockOffsetMs));
      setRemainingMs(left);
      if (left <= 0) void submitChoice(-1);
    };
    tick();
    const timer = window.setInterval(tick, 100);
    return () => window.clearInterval(timer);
  }, [phase, expiresAtMs, serverClockOffsetMs, submitChoice]);

  useEffect(() => {
    if (!attemptId) return;
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        void recordAttemptFocusLoss(attemptId).catch(() => undefined);
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [attemptId]);

  if (!quiz) return <main className="grid min-h-screen place-items-center p-6 text-sm text-neutral-500">Competition not found.</main>;

  if (phase === "complete" && result) {
    const stats: [string, number][] = [
      ["Score", result.score], ["Correct", result.correctCount],
      ["Incorrect", result.incorrectCount], ["Missed", result.unansweredCount],
    ];
    return (
      <main className="min-h-screen bg-[#FAFAFB] px-4 py-10 dark:bg-[#090A0D]">
        <section className="mx-auto max-w-xl rounded-2xl border border-neutral-200 bg-white p-7 text-center shadow-sm dark:border-neutral-800 dark:bg-[#111318] sm:p-9">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[#F3B76B]/25 text-[#172D29] dark:text-[#F3B76B]"><Check className="h-6 w-6" /></div>
          <p className="mt-5 text-xs font-semibold uppercase tracking-[0.16em] text-neutral-500">Competition submitted</p>
          <h1 className="mt-2 font-display text-2xl font-semibold text-neutral-950 dark:text-white">Your answers are in.</h1>
          <p className="mt-2 text-sm text-neutral-500 dark:text-neutral-400">Your score was calculated by QUIZARE's trusted server. Final rankings remain subject to verification.</p>
          <div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {stats.map(([label, value]) => <div key={label} className="rounded-xl border border-neutral-200 p-3 text-left dark:border-neutral-800"><p className="text-[11px] text-neutral-500">{label}</p><p className="mt-1 font-display text-xl font-semibold tabular-nums text-neutral-950 dark:text-white">{value}</p></div>)}
          </div>
          <p className="mt-5 text-xs text-neutral-500">Status: {result.completionStatus.replace(/_/g, " ").toLowerCase()}</p>
          <button type="button" onClick={() => navigate("dashboard")} className="mt-7 w-full rounded-xl bg-[#172D29] px-5 py-3 text-sm font-semibold text-white hover:bg-[#23443D] dark:bg-[#F3B76B] dark:text-[#172D29]">Return to dashboard</button>
        </section>
      </main>
    );
  }

  if (phase === "loading" || !question) return (
    <main className="grid min-h-screen place-items-center bg-[#FAFAFB] p-6 dark:bg-[#090A0D]">
      <div className="text-center"><div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[#172D29] border-r-transparent dark:border-[#F3B76B] dark:border-r-transparent" /><h1 className="mt-5 font-display text-lg font-semibold text-neutral-950 dark:text-white">Preparing your arena</h1><p className="mt-2 text-sm text-neutral-500 dark:text-neutral-400">Securely loading your competition session.</p></div>
    </main>
  );

  if (phase === "error") return (
    <main className="grid min-h-screen place-items-center bg-[#FAFAFB] p-6 dark:bg-[#090A0D]">
      <section className="max-w-md rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-[#111318]"><h1 className="font-display text-lg font-semibold text-neutral-950 dark:text-white">Unable to continue</h1><p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">{error}</p><button type="button" onClick={() => setRetry((value) => value + 1)} className="mt-5 w-full rounded-xl bg-[#172D29] px-4 py-3 text-sm font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Retry session</button><button type="button" onClick={() => navigate("quiz-details", quiz.id)} className="mt-2 w-full rounded-xl border border-neutral-200 px-4 py-3 text-sm dark:border-neutral-700">Return to competition details</button></section>
    </main>
  );

  const secondsLeft = Math.ceil(remainingMs / 1000);
  const durationMs = question.timerSeconds * 1000;
  const progress = Math.max(0, Math.min(100, remainingMs / durationMs * 100));
  const urgent = secondsLeft <= 3;

  return (
    <main data-testid="trusted-live-arena" data-state={phase} className="flex min-h-screen flex-col justify-between bg-[#FAFAFB] px-4 py-6 dark:bg-[#090A0D] sm:px-8">
      <header className="mx-auto w-full max-w-3xl space-y-5">
        <div className="flex items-center justify-between gap-4"><div className="min-w-0"><p className="truncate text-xs font-medium text-neutral-500 dark:text-neutral-400">{quiz.title}</p><p className="mt-1 text-xs font-semibold tabular-nums text-neutral-950 dark:text-white">Question {question.questionIndex + 1} of {question.questionCount} <span className="mx-1 text-neutral-400">·</span> Server-timed FairPlay</p></div><div aria-live="off" data-testid="arena-timer" className={`flex shrink-0 items-center gap-2 rounded-xl border px-4 py-2 font-mono text-xl font-semibold tabular-nums ${urgent ? "border-red-300 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300" : "border-neutral-200 bg-white text-neutral-950 dark:border-neutral-800 dark:bg-[#111318] dark:text-white"}`}><Clock className="h-4 w-4" />{String(secondsLeft).padStart(2, "0")}s</div></div>
        <div className="h-1.5 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800"><div className={`h-full transition-[width] duration-100 ${urgent ? "bg-red-600" : "bg-[#172D29] dark:bg-[#F3B76B]"}`} style={{ width: `${progress}%` }} /></div>
      </header>
      <section className="mx-auto my-auto w-full max-w-3xl py-10"><div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-[#111318] sm:p-9"><div className="flex items-center justify-between gap-3 text-xs text-neutral-500"><span>{question.categoryTag}</span><span>{phase === "submitting" ? "Securing answer…" : "Choose one answer"}</span></div><h1 className="mt-6 font-display text-xl font-semibold leading-snug text-neutral-950 dark:text-white sm:text-2xl">{question.prompt}</h1><div className="mt-7 grid gap-3">{question.options.map((option, index) => <button key={`${question.id}_${index}`} type="button" disabled={phase !== "active"} onClick={() => void submitChoice(index)} className="flex min-h-14 items-center gap-3 rounded-xl border border-neutral-200 px-4 py-3 text-left text-sm font-medium text-neutral-900 transition hover:border-[#172D29] hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#172D29] disabled:cursor-not-allowed disabled:opacity-55 dark:border-neutral-800 dark:text-neutral-100 dark:hover:border-[#F3B76B] dark:hover:bg-neutral-900"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-neutral-200 font-mono text-xs text-neutral-500 dark:border-neutral-700">{String.fromCharCode(65 + index)}</span><span className="min-w-0 break-words">{option}</span></button>)}</div>{phase === "submitting" && <p role="status" className="mt-5 text-xs text-neutral-500">Your answer is locked while the server confirms it.</p>}</div></section>
      <footer className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 text-xs text-neutral-500"><span>One answer · No pause · Timer verified by server</span><button type="button" onClick={() => navigate("quiz-details", quiz.id)} className="underline underline-offset-4 hover:text-neutral-900 dark:hover:text-white">Exit arena</button></footer>
    </main>
  );
};
