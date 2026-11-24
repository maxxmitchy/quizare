import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Clock3, ShieldCheck, Wifi } from "lucide-react";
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

const panel = "rounded-2xl border border-white/10 bg-[#13251E]";

export const TrustedLiveArenaView: React.FC = () => {
  const { selectedQuizId, quizzes, navigate } = useQuizare();
  const quiz = quizzes.find((item) => item.id === selectedQuizId);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [expiresAtMs, setExpiresAtMs] = useState<number | null>(null);
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(0);
  const [remainingMs, setRemainingMs] = useState(0);
  const [selectedChoice, setSelectedChoice] = useState<number | null>(null);
  const [isOnline, setIsOnline] = useState(() => typeof navigator === "undefined" ? true : navigator.onLine);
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
    setSelectedChoice(null);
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
    setSelectedChoice(choice >= 0 ? choice : null);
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
    const updateOnline = () => setIsOnline(navigator.onLine);
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);
    return () => {
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOnline);
    };
  }, []);

  useEffect(() => {
    if (!attemptId) return;
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") void recordAttemptFocusLoss(attemptId).catch(() => undefined);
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
      <main className="min-h-screen bg-[#0B1511] px-4 py-10 text-white sm:px-6">
        <section className={`mx-auto max-w-2xl ${panel} overflow-hidden shadow-sm`}>
          <div className="bg-[#172D29] px-6 py-8 text-center text-white dark:bg-[#13241F] sm:px-10">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#F3B76B] text-[#172D29]"><Check className="h-7 w-7" /></div>
            <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.2em] text-[#F3B76B]">Quiz submitted</p>
            <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight">Well played.</h1>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-white/70">Submitted. Official placement follows verification.</p>
            <p className="mt-6 font-display text-5xl font-semibold tabular-nums">{result.score}<span className="ml-2 text-sm font-medium text-white/60">PTS</span></p>
          </div>
          <div className="p-5 sm:p-8">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {stats.slice(1).map(([label, value]) => <div key={label} className="rounded-xl border border-white/10 bg-white/[0.04] p-4"><p className="text-[10px] font-semibold text-white/45">{label}</p><p className="mt-1 font-display text-2xl font-semibold tabular-nums text-white">{value}</p></div>)}
              <div className="rounded-xl border border-white/10 bg-white/[0.04] p-4"><p className="text-[10px] text-white/45">Questions</p><p className="mt-1 font-display text-2xl font-semibold tabular-nums text-white">{result.totalQuestions}</p></div>
            </div>
            <div className="mt-5 flex items-start gap-3 rounded-xl border border-[#F3B76B]/40 bg-[#F3B76B]/10 p-4"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#9A672B]" /><div><p className="text-xs font-semibold text-[#68451F] dark:text-[#F3B76B]">FairPlay verification</p><p className="mt-1 text-xs leading-5 text-neutral-600 dark:text-neutral-300">{result.completionStatus.replace(/_/g, " ").toLowerCase()}. Standings pending.</p></div></div>
            <div className="mt-6 grid gap-2 sm:grid-cols-2">
              <button type="button" onClick={() => navigate("results", quiz.id)} className="rounded-xl bg-[#172D29] px-5 py-3 text-sm font-semibold text-white hover:bg-[#254B40] dark:bg-[#F3B76B] dark:text-[#172D29]">View quiz results</button>
              <button type="button" onClick={() => navigate("discover")} className="rounded-xl border border-neutral-200 px-5 py-3 text-sm font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-900">Return to Discover</button>
            </div>
          </div>
        </section>
      </main>
    );
  }

  if (phase === "loading" || !question) return (
    <main className="grid min-h-screen place-items-center bg-[#0B1511] p-6 text-white">
      <div className="text-center"><div className="mx-auto h-9 w-9 animate-spin rounded-full border-2 border-[#F3B76B] border-r-transparent" /><p className="mt-6 text-[11px] font-bold uppercase tracking-[0.2em] text-neutral-500">Quiz details</p><h1 className="mt-2 font-display text-2xl font-semibold text-white">Preparing your quiz</h1><p className="mt-2 text-sm text-neutral-500 dark:text-neutral-400">Your secure quiz session is being loaded from the server.</p></div>
    </main>
  );

  if (phase === "error") return (
    <main className="grid min-h-screen place-items-center bg-[#FBFAF6] p-6 dark:bg-[#090A0D]">
      <section className={`w-full max-w-md p-6 sm:p-8 ${panel}`}><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#9A672B]">Quiz connection</p><h1 className="mt-2 font-display text-2xl font-semibold text-white">Unable to continue</h1><p role="alert" className="mt-3 text-sm leading-6 text-red-300">{error}</p><button type="button" onClick={() => setRetry((value) => value + 1)} className="mt-6 w-full rounded-xl bg-[#172D29] px-4 py-3 text-sm font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Reconnect to quiz</button><button type="button" onClick={() => navigate("quiz-details", quiz.id)} className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-neutral-200 px-4 py-3 text-sm dark:border-neutral-700 dark:text-neutral-200"><ArrowLeft className="h-4 w-4" />Return to quiz details</button></section>
    </main>
  );

  const secondsLeft = Math.ceil(remainingMs / 1000);
  const durationMs = question.timerSeconds * 1000;
  const progress = Math.max(0, Math.min(100, remainingMs / durationMs * 100));
  const urgent = secondsLeft <= 3;

  return (
    <main data-testid="trusted-live-arena" data-state={phase} className="min-h-screen bg-[#0B1511] px-4 py-5 text-white sm:px-6 sm:py-7">
      <div className="mx-auto flex min-h-[calc(100vh-3.5rem)] w-full max-w-4xl flex-col">
        <header className="flex items-center justify-between gap-4 border-b border-white/10 pb-5">
          <div className="min-w-0"><p className="text-[9px] font-black uppercase tracking-[0.2em] text-[#F3B76B]">QUIZARE · LIVE QUIZ</p><h1 className="mt-1 truncate font-display text-sm font-bold text-white sm:text-base">{quiz.title}</h1></div>
          <div className={`flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-[9px] font-bold tracking-wider ${isOnline ? "border-emerald-400/20 bg-emerald-400/10 text-emerald-300" : "border-red-400/30 bg-red-400/10 text-red-200"}`}><Wifi className="h-3.5 w-3.5" />{isOnline ? "SECURE SESSION" : "CONNECTION LOST"}</div>
        </header>
        {!isOnline && <div role="status" className="mt-4 rounded-xl border border-red-400/30 bg-red-950/40 px-4 py-3 text-xs leading-5 text-red-100">Your device is offline. The official timer continues on the server. Reconnect to submit or confirm your response.</div>}
        <section className="mt-7 flex items-center justify-between gap-4">
          <div><p className="font-display text-sm font-bold tracking-wide text-white">QUESTION {String(question.questionIndex + 1).padStart(2, "0")} <span className="mx-1 text-neutral-300">/</span> {String(question.questionCount).padStart(2, "0")}</p><p className="mt-1 text-[10px] text-white/45">Server-timed · FairPlay enabled</p></div>
          <div aria-live="off" data-testid="arena-timer" className={`flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-full border-4 font-mono tabular-nums shadow-[0_0_35px_rgba(243,183,107,0.12)] ${urgent ? "border-red-400 bg-red-950/50 text-red-300" : "border-[#F3B76B] bg-[#15251E] text-[#F3B76B]"}`}><span className="text-2xl font-bold leading-none">{String(secondsLeft).padStart(2, "0")}</span><span className="mt-1 text-[9px] font-sans font-bold tracking-[0.16em]">SECONDS</span></div>
        </section>
        <div role="progressbar" aria-label="Question time remaining" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)} className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/10"><div className={`h-full transition-[width] duration-100 motion-reduce:transition-none ${urgent ? "bg-red-400" : "bg-[#F3B76B]"}`} style={{ width: `${progress}%` }} /></div>
        <section className="my-auto mt-7 rounded-[28px] border border-white/10 bg-gradient-to-br from-[#183329] to-[#102019] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.25)] sm:p-9">
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="rounded-full bg-[#F3B76B]/15 px-3 py-1.5 text-[9px] font-black uppercase tracking-[0.16em] text-[#F3B76B]">{question.categoryTag}</span><span className="text-[11px] text-white/45">{phase === "submitting" ? "Locking your answer…" : "Select one answer"}</span></div>
          <h2 className="mt-7 max-w-3xl font-display text-2xl font-bold leading-tight tracking-tight text-white sm:text-4xl">{question.prompt}</h2>
          <div className="mt-8 grid gap-3 sm:grid-cols-2">{question.options.map((option, index) => <button key={`${question.id}_${index}`} type="button" disabled={phase !== "active"} onClick={() => void submitChoice(index)} className={`group flex min-h-[76px] items-center gap-4 rounded-2xl border px-4 py-4 text-left text-sm font-semibold text-white transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F3B76B] disabled:cursor-not-allowed disabled:opacity-70 sm:px-5 ${selectedChoice === index ? "border-[#F3B76B] bg-[#F3B76B]/15 ring-2 ring-[#F3B76B]/40" : "border-white/10 bg-white/[0.045] hover:-translate-y-0.5 hover:border-[#F3B76B]/70 hover:bg-[#F3B76B]/[0.08]"}` }><span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border font-mono text-xs font-black ${selectedChoice === index ? "border-[#F3B76B] bg-[#F3B76B] text-[#172D29]" : "border-white/10 bg-black/20 text-[#F3B76B] group-hover:border-[#F3B76B]/60"}`}>{selectedChoice === index ? <Check className="h-4 w-4" /> : String.fromCharCode(65 + index)}</span><span className="min-w-0 break-words leading-6">{option}</span></button>)}</div>
          {phase === "submitting" && <p role="status" className="mt-5 text-xs text-[#F3B76B]">{selectedChoice === null ? "Time expired. Recording your unanswered response…" : `Option ${String.fromCharCode(65 + selectedChoice)} selected. Your response is locked while the server confirms it.`}</p>}
        </section>
        <footer className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4 text-[10px] text-white/45"><span className="inline-flex items-center gap-2"><ShieldCheck className="h-3.5 w-3.5" />FAIR PLAY ON</span><span className="inline-flex items-center gap-1.5"><Clock3 className="h-3.5 w-3.5" />Question {question.questionIndex + 1} of {question.questionCount}</span></footer>
      </div>
    </main>
  );
};
