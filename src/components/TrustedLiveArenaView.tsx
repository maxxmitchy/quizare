import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowRight, Check, Clock3, Keyboard, LogOut, Play, ShieldCheck, Wifi, WifiOff } from "lucide-react";
import { useQuizare } from "../services/QuizareContext";
import { PageBreadcrumb } from "./PageBreadcrumb";
import { hasAdminRole } from "../domain/auth-claims";
import {
  clearStoredPreviewSessionId,
  createPreviewSessionId,
  persistPreviewSessionId,
  readStoredPreviewSessionId,
} from "../domain/admin-preview-session";
import {
  calculateAttemptProgressPercent,
  formatArenaCountdown,
  formatKeyboardShortcutHint,
  getTimerUrgencyLevel,
  resolveKeyboardChoiceIndex,
} from "../domain/arena-ux";
import { formatSittingDuration } from "../domain/challenge-presentation";
import {
  fetchAttemptQuestion,
  fetchQuizQuestionSet,
  finalizeAttemptResult,
  recordAttemptFocusLoss,
  startCompetitionAttempt,
  submitAttemptAnswer,
} from "../services/quizareApi";
import type { Quiz } from "../types/domain";

type Question = {
  id: string; prompt: string; options: string[]; categoryTag: string;
  timerSeconds: number; questionIndex: number; questionCount: number;
};

type SubmissionOutcome = "answered" | "timed-out" | "unconfirmed" | null;

const panel = "rounded-2xl border border-white/10 bg-[var(--quizare-arena-panel)]";

const ExitConfirmationModal: React.FC<{ onContinue: () => void; onLeave: () => void }> = ({ onContinue, onLeave }) => {
  const continueButtonRef = useRef<HTMLButtonElement>(null);
  const leaveButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    continueButtonRef.current?.focus();
    return () => previousFocusRef.current?.focus();
  }, []);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onContinue();
      return;
    }
    if (event.key !== "Tab") return;
    const first = continueButtonRef.current;
    const last = leaveButtonRef.current;
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div onKeyDown={handleKeyDown} className="fixed inset-0 z-[100] grid place-items-center bg-black/75 px-4 py-6 backdrop-blur-sm">
      <section role="dialog" aria-modal="true" aria-labelledby="arena-exit-title" className="w-full max-w-md rounded-2xl border border-white/10 bg-[var(--quizare-arena-panel)] p-6 text-white shadow-2xl sm:p-7">
        <div className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-amber-400/15 text-[var(--quizare-accent-ink)]">
          <Clock3 className="h-5 w-5" />
        </div>
        <h2 id="arena-exit-title" className="mt-4 text-center font-display text-lg font-semibold">Leave this challenge?</h2>
        <p className="mt-2 text-center text-[13px] leading-6 text-white/70">
          If you leave, the official timer will keep running. Submitted answers are saved, but your current unanswered response may be lost. You can return to continue only while the challenge is still live and its fixed end time has not passed.
        </p>
        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          <button ref={continueButtonRef} type="button" onClick={onContinue} className="min-h-11 rounded-xl bg-[var(--quizare-accent-ink)] px-4 py-2.5 text-[13px] font-bold text-[var(--quizare-brand-ink)] transition hover:bg-[var(--quizare-accent-hover)]">Continue challenge</button>
          <button ref={leaveButtonRef} type="button" onClick={onLeave} className="min-h-11 rounded-xl border border-white/15 px-4 py-2.5 text-[13px] font-semibold text-white/80 transition hover:bg-white/5">Leave challenge</button>
        </div>
      </section>
    </div>
  );
};

const QUESTION_TRANSITION_MS = 2_000;
const ANSWER_REVEAL_MS = 1_000;

const waitForAnswerReveal = async (selectedAtMs: number) => {
  const remainingMs = Math.max(0, ANSWER_REVEAL_MS - (Date.now() - selectedAtMs));
  if (remainingMs > 0) {
    await new Promise<void>((resolve) => window.setTimeout(resolve, remainingMs));
  }
};

export const TrustedLiveArenaView: React.FC = () => {
  const { selectedQuizId, quizzes, currentUser, loadPublicChallenge, navigate } = useQuizare();
  const cachedQuiz = quizzes.find((item) => item.id === selectedQuizId);
  const [resolvedQuiz, setResolvedQuiz] = useState<Quiz | null>(null);
  const [quizLookupStatus, setQuizLookupStatus] = useState<"idle" | "loading" | "error">("idle");
  const quiz = cachedQuiz ?? (resolvedQuiz?.id === selectedQuizId ? resolvedQuiz : null);

  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [isAdminPreview, setIsAdminPreview] = useState(false);
  const [question, setQuestion] = useState<Question | null>(null);
  const [expiresAtMs, setExpiresAtMs] = useState<number | null>(null);
  const [quizEndsAtMs, setQuizEndsAtMs] = useState<number | null>(null);
  const [sessionRemainingMs, setSessionRemainingMs] = useState<number | null>(null);
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(0);
  const [remainingMs, setRemainingMs] = useState(0);
  const [selectedChoice, setSelectedChoice] = useState<number | null>(null);
  const [lastSubmissionOutcome, setLastSubmissionOutcome] = useState<SubmissionOutcome>(null);
  const [answeredInSessionCount, setAnsweredInSessionCount] = useState(0);
  const [isOnline, setIsOnline] = useState(() => typeof navigator === "undefined" ? true : navigator.onLine);
  const [phase, setPhase] = useState<"ready" | "loading" | "active" | "submitting" | "transition" | "complete" | "expired" | "error">("ready");
  const [transitionEndsAtMs, setTransitionEndsAtMs] = useState<number | null>(null);
  const [transitionRemainingMs, setTransitionRemainingMs] = useState(QUESTION_TRANSITION_MS);
  const [error, setError] = useState<string | null>(null);
  const [exitConfirmationOpen, setExitConfirmationOpen] = useState(false);
  const pendingExitRef = useRef<(() => void) | null>(null);
  const submittingRef = useRef(false);
  const launchingRef = useRef(false);
  const isAdminUser = hasAdminRole(currentUser?.roles);
  const previewSessionIdRef = useRef<string | null>(null);
  const autoResumedQuizIdRef = useRef<string | null>(null);
  const expiryCheckRef = useRef(false);
  const questionRequestVersionRef = useRef(0);

  // Resolve quiz metadata when landing directly on /live-arena/:quizId (e.g.
  // after browser refresh) or when an admin previews a draft/non-public quiz.
  useEffect(() => {
    if (!selectedQuizId || cachedQuiz) {
      setQuizLookupStatus("idle");
      return;
    }
    let active = true;
    setQuizLookupStatus("loading");
    void loadPublicChallenge(selectedQuizId)
      .then((loaded) => {
        if (!active) return;
        setResolvedQuiz(loaded);
        setQuizLookupStatus("idle");
      })
      .catch(async () => {
        if (!active) return;
        if (!currentUser) {
          setQuizLookupStatus("error");
          return;
        }
        try {
          const questionSet = await fetchQuizQuestionSet(selectedQuizId);
          if (!active) return;
          if (!hasAdminRole(currentUser.roles) && questionSet.quiz.creatorId !== currentUser.uid) {
            throw new Error("This challenge is not available to this account.");
          }
          setResolvedQuiz(questionSet.quiz);
          setQuizLookupStatus("idle");
        } catch {
          if (active) setQuizLookupStatus("error");
        }
      });
    return () => { active = false; };
  }, [selectedQuizId, cachedQuiz, loadPublicChallenge, currentUser]);

  const leaveArenaImmediately = useCallback((view: "quiz-details" | "results" | "discover" | "dashboard", targetQuizId?: string) => {
    if (quiz?.id && (isAdminPreview || isAdminUser)) {
      clearStoredPreviewSessionId(quiz.id);
    }
    window.dispatchEvent(new Event("quizare:skip-arena-exit-confirmation"));
    navigate(view, targetQuizId);
  }, [quiz?.id, isAdminPreview, isAdminUser, navigate]);

  const loadQuestion = useCallback(async (id: string, preview = isAdminPreview) => {
    const requestVersion = ++questionRequestVersionRef.current;
    const requestStartedAtMs = Date.now();
    const response = await fetchAttemptQuestion(id);
    const responseReceivedAtMs = Date.now();
    if (requestVersion !== questionRequestVersionRef.current) return;
    if (response.complete) {
      if (typeof response.quizEndsAtMs === "number") setQuizEndsAtMs(response.quizEndsAtMs);
      if (response.status === "SUBMITTED" && !preview) await finalizeAttemptResult(id);
      if (requestVersion !== questionRequestVersionRef.current) return;
      setPhase(response.status === "EXPIRED" ? "expired" : "complete");
      return;
    }
    if (typeof response.quizEndsAtMs === "number") setQuizEndsAtMs(response.quizEndsAtMs);
    if (!response.question || typeof response.expiresAtMs !== "number") throw new Error("The next question is unavailable.");
    setQuestion(response.question);
    setSelectedChoice(null);
    setLastSubmissionOutcome(null);
    setExpiresAtMs(response.expiresAtMs);
    const clientMidpointMs = requestStartedAtMs + (responseReceivedAtMs - requestStartedAtMs) / 2;
    const offset = typeof response.serverNowMs === "number" ? response.serverNowMs - clientMidpointMs : 0;
    setServerClockOffsetMs(offset);
    setRemainingMs(Math.max(0, response.expiresAtMs - (Date.now() + offset)));
    setError(null);
    submittingRef.current = false;
    setPhase("active");
  }, [isAdminPreview]);

  useEffect(() => {
    questionRequestVersionRef.current += 1;
    setAttemptId(null);
    setIsAdminPreview(false);
    setQuestion(null);
    setExpiresAtMs(null);
    setQuizEndsAtMs(null);
    setSessionRemainingMs(null);
    expiryCheckRef.current = false;
    setRemainingMs(0);
    setSelectedChoice(null);
    setLastSubmissionOutcome(null);
    setAnsweredInSessionCount(0);
    setTransitionEndsAtMs(null);
    setTransitionRemainingMs(QUESTION_TRANSITION_MS);
    setError(null);
    setPhase("ready");
    submittingRef.current = false;
    launchingRef.current = false;
    autoResumedQuizIdRef.current = null;
    if (quiz?.id && isAdminUser) {
      previewSessionIdRef.current = readStoredPreviewSessionId(quiz.id) ?? createPreviewSessionId();
    } else {
      previewSessionIdRef.current = createPreviewSessionId();
    }
  }, [quiz?.id, isAdminUser]);

  const beginQuiz = useCallback(async () => {
    if (!quiz || launchingRef.current || (phase !== "ready" && phase !== "error")) return;
    launchingRef.current = true;
    setPhase("loading");
    setError(null);
    try {
      const sessionId = isAdminUser
        ? (previewSessionIdRef.current ?? readStoredPreviewSessionId(quiz.id) ?? createPreviewSessionId())
        : undefined;
      if (isAdminUser && sessionId) {
        previewSessionIdRef.current = sessionId;
        persistPreviewSessionId(quiz.id, sessionId);
      }
      // The attempt is created or resumed only after the participant chooses Start challenge
      // (or when recovering an active preview session after a browser reload).
      const started = await startCompetitionAttempt(quiz.id, sessionId);
      setAttemptId(started.attemptId);
      setIsAdminPreview(started.isAdminPreview === true);
      if (typeof started.quizEndsAtMs === "number") setQuizEndsAtMs(started.quizEndsAtMs);
      const startClockOffset = typeof started.serverNowMs === "number" ? started.serverNowMs - Date.now() : 0;
      setServerClockOffsetMs(startClockOffset);
      if (started.status === "SUBMITTED") {
        if (!started.isAdminPreview) await finalizeAttemptResult(started.attemptId);
        if (started.isAdminPreview) clearStoredPreviewSessionId(quiz.id);
        setPhase("complete");
      } else if (started.status === "EXPIRED") {
        if (started.isAdminPreview) clearStoredPreviewSessionId(quiz.id);
        setPhase("expired");
      } else {
        await loadQuestion(started.attemptId, started.isAdminPreview === true);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to enter this challenge.");
      setPhase("error");
    } finally {
      launchingRef.current = false;
    }
  }, [quiz, phase, isAdminUser, loadQuestion]);

  // Recover an active administrator preview automatically across page refresh
  // or browser back-navigation while the preview session is still in progress.
  useEffect(() => {
    if (!quiz?.id || !isAdminUser || phase !== "ready" || autoResumedQuizIdRef.current === quiz.id) return;
    const storedSessionId = readStoredPreviewSessionId(quiz.id);
    if (!storedSessionId) return;
    autoResumedQuizIdRef.current = quiz.id;
    previewSessionIdRef.current = storedSessionId;
    void beginQuiz();
  }, [quiz?.id, isAdminUser, phase, beginQuiz]);

  const submitChoice = useCallback(async (choice: number) => {
    if (!attemptId || !question || phase !== "active" || submittingRef.current) return;
    submittingRef.current = true;
    const selectedAtMs = Date.now();
    setSelectedChoice(choice >= 0 ? choice : null);
    setPhase("submitting");
    setError(null);
    try {
      const response = await submitAttemptAnswer(attemptId, choice, question.id, question.questionIndex);
      if (choice >= 0) {
        setAnsweredInSessionCount((count) => count + 1);
        setLastSubmissionOutcome("answered");
      } else {
        setLastSubmissionOutcome("timed-out");
      }
      await waitForAnswerReveal(selectedAtMs);
      if (response.complete) {
        setPhase("complete");
      } else {
        setTransitionEndsAtMs(Date.now() + QUESTION_TRANSITION_MS);
        setTransitionRemainingMs(QUESTION_TRANSITION_MS);
        setPhase("transition");
      }
    } catch (cause) {
      setLastSubmissionOutcome("unconfirmed");
      await waitForAnswerReveal(selectedAtMs);
      // The request may have reached the server even if its response was lost.
      // Delay the next question fetch so its server-authoritative timer starts
      // only after the transition has finished.
      setError(cause instanceof Error ? cause.message : "Your response is being confirmed.");
      setTransitionEndsAtMs(Date.now() + QUESTION_TRANSITION_MS);
      setTransitionRemainingMs(QUESTION_TRANSITION_MS);
      setPhase("transition");
    }
  }, [attemptId, question, phase]);

  // Direct keyboard shortcuts (A-D / 1-4) for fast, low-friction answering while active.
  useEffect(() => {
    if (phase !== "active" || exitConfirmationOpen || !question) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const choiceIndex = resolveKeyboardChoiceIndex(event.key, question.options.length);
      if (choiceIndex === null) return;
      event.preventDefault();
      void submitChoice(choiceIndex);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [phase, exitConfirmationOpen, question, submitChoice]);

  useEffect(() => {
    if (phase !== "transition" || transitionEndsAtMs === null || !attemptId) return;
    const tick = () => {
      const left = Math.max(0, transitionEndsAtMs - Date.now());
      setTransitionRemainingMs(left);
      if (left <= 0) {
        setPhase("loading");
        void loadQuestion(attemptId).catch((cause: unknown) => {
          setError(cause instanceof Error ? cause.message : "Unable to load the next question.");
          setPhase("error");
        });
      }
    };
    tick();
    const timer = window.setInterval(tick, 100);
    return () => window.clearInterval(timer);
  }, [phase, transitionEndsAtMs, attemptId, loadQuestion]);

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
    if (!attemptId || phase === "ready" || phase === "complete" || phase === "expired") return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      // Modern browsers intentionally ignore custom beforeunload text and show
      // their own native confirmation dialog.
      event.preventDefault();
      event.returnValue = isAdminPreview
        ? "An answer that has not been submitted may be lost. Your saved answers remain, but the preview time limit will not reset."
        : "An answer that has not been submitted may be lost. Your saved answers remain, but the scheduled quiz deadline will not reset.";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [attemptId, phase, isAdminPreview]);

  useEffect(() => {
    if ((phase !== "complete" && phase !== "expired") || !isAdminPreview || !quiz?.id) return;
    clearStoredPreviewSessionId(quiz.id);
  }, [phase, isAdminPreview, quiz?.id]);

  useEffect(() => {
    if (!attemptId || quizEndsAtMs === null || phase === "ready" || phase === "complete" || phase === "expired") return;
    const tick = () => {
      const left = Math.max(0, quizEndsAtMs - (Date.now() + serverClockOffsetMs));
      setSessionRemainingMs(left);
      if (left <= 0 && !expiryCheckRef.current) {
        expiryCheckRef.current = true;
        void loadQuestion(attemptId).catch((cause: unknown) => {
          setError(cause instanceof Error ? cause.message : "Unable to confirm the competition deadline.");
          setPhase("error");
        });
      }
    };
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [attemptId, quizEndsAtMs, serverClockOffsetMs, phase, loadQuestion]);

  useEffect(() => {
    const updateOnline = () => {
      const online = navigator.onLine;
      setIsOnline(online);
      if (online && attemptId && phase === "error") {
        setPhase("loading");
        void loadQuestion(attemptId).catch((cause: unknown) => {
          setError(cause instanceof Error ? cause.message : "Unable to restore your challenge session.");
          setPhase("error");
        });
      }
    };
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);
    return () => {
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOnline);
    };
  }, [attemptId, phase, loadQuestion]);

  useEffect(() => {
    const onExitRequested = (event: Event) => {
      const detail = (event as CustomEvent<{ confirm?: () => void }>).detail;
      if (typeof detail?.confirm !== "function") return;
      // Do not trap the user behind an exit dialog when no attempt is running.
      if (phase === "ready" || phase === "complete" || phase === "expired") {
        if (quiz?.id && (isAdminPreview || isAdminUser)) {
          clearStoredPreviewSessionId(quiz.id);
        }
        detail.confirm();
        return;
      }
      pendingExitRef.current = detail.confirm;
      setExitConfirmationOpen(true);
    };
    window.addEventListener("quizare:attempt-exit-requested", onExitRequested);
    return () => window.removeEventListener("quizare:attempt-exit-requested", onExitRequested);
  }, [phase, quiz?.id, isAdminPreview, isAdminUser]);

  useEffect(() => {
    if (!attemptId || isAdminPreview) return;
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") void recordAttemptFocusLoss(attemptId).catch(() => undefined);
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [attemptId, isAdminPreview]);

  const confirmLeaveArena = () => {
    const confirmExit = pendingExitRef.current;
    pendingExitRef.current = null;
    setExitConfirmationOpen(false);
    if (quiz?.id && (isAdminPreview || isAdminUser)) {
      clearStoredPreviewSessionId(quiz.id);
    }
    confirmExit?.();
  };

  const requestManualLeave = () => {
    if (!quiz) return;
    pendingExitRef.current = () => leaveArenaImmediately("quiz-details", quiz.id);
    setExitConfirmationOpen(true);
  };

  if (!quiz && quizLookupStatus === "loading") {
    return (
      <main className="grid min-h-screen place-items-center bg-[var(--quizare-arena-canvas)] p-6 text-white">
        <div className="text-center">
          <div className="mx-auto h-9 w-9 animate-spin motion-reduce:animate-none rounded-full border-2 border-[var(--quizare-accent-ink)] border-r-transparent" />
          <p className="mt-5 text-sm text-white/75">Loading challenge details…</p>
        </div>
      </main>
    );
  }

  if (!quiz) {
    return (
      <main className="grid min-h-screen place-items-center bg-[var(--quizare-arena-canvas)] px-4 py-10 text-white">
        <section className={`w-full max-w-md p-7 text-center sm:p-8 ${panel}`}>
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-amber-400/15 text-[var(--quizare-accent-ink)]">
            <AlertCircle className="h-6 w-6" />
          </div>
          <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--quizare-accent-ink)]">Live arena</p>
          <h1 className="mt-2 font-display text-xl font-semibold">Challenge not found</h1>
          <p className="mt-2 text-sm leading-6 text-white/70">
            This live session could not be opened. The challenge may have ended, been removed, or require a verified registration.
          </p>
          <div className="mt-6 grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => leaveArenaImmediately("discover")}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[var(--quizare-accent-ink)] px-4 py-2.5 text-xs font-bold text-[var(--quizare-brand-ink)] transition hover:bg-[var(--quizare-accent-hover)]"
            >
              Browse challenges <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => leaveArenaImmediately("dashboard")}
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-white/15 px-4 py-2.5 text-xs font-semibold text-white/85 transition hover:bg-white/5"
            >
              My Activity
            </button>
          </div>
        </section>
      </main>
    );
  }

  if (phase === "ready") {
    const sittingDuration = formatSittingDuration(quiz.questionCount, quiz.questionTimerSeconds, quiz.durationSeconds);
    return (
      <main data-testid="trusted-live-arena-start-gate" className="grid min-h-screen place-items-center bg-[var(--quizare-arena-canvas)] px-4 py-8 text-white sm:px-6">
        <section role="dialog" aria-modal="true" aria-labelledby="arena-start-title" className={`w-full max-w-lg p-6 sm:p-8 ${panel}`}>
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[var(--quizare-accent-ink)]/15 text-[var(--quizare-accent-ink)]">
            <Play className="h-5 w-5 fill-current" />
          </div>
          <p className="mt-5 text-center text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--quizare-accent-ink)]">
            {isAdminUser ? "Administrator preview · Not ranked" : "Challenge entry"}
          </p>
          <h1 id="arena-start-title" className="mt-2 text-center font-display text-xl font-semibold tracking-tight sm:text-2xl">
            {isAdminUser ? "Ready to preview?" : "Ready to participate?"}
          </h1>
          <p className="mx-auto mt-2 max-w-md text-center text-[13px] leading-5 text-white/70">
            {isAdminUser
              ? "Review the challenge pacing below before starting your isolated administrator preview."
              : "Confirm the session pacing below before starting your live attempt."}
          </p>

          <div className="mt-5 border-y border-white/10 py-4">
            <p className="text-[10px] font-semibold uppercase leading-4 tracking-[0.12em] text-[var(--quizare-accent-ink)]">
              {quiz.categoryName} · {quiz.difficulty.toLowerCase()}
            </p>
            <h2 className="mt-1.5 font-display text-base font-semibold leading-snug text-white">{quiz.title}</h2>
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 tabular-nums">
              <div>
                <dt className="text-[10px] uppercase tracking-wider text-white/50">Questions</dt>
                <dd className="mt-0.5 text-sm font-semibold text-white">{quiz.questionCount}</dd>
              </div>
              <div>
                <dt className="text-[10px] uppercase tracking-wider text-white/50">Time per question</dt>
                <dd className="mt-0.5 text-sm font-semibold text-white">{quiz.questionTimerSeconds} seconds</dd>
              </div>
              <div>
                <dt className="text-[10px] uppercase tracking-wider text-white/50">Overall time limit</dt>
                <dd className="mt-0.5 text-sm font-semibold text-white">
                  {typeof quiz.durationSeconds === "number" ? formatArenaCountdown(quiz.durationSeconds * 1000) : sittingDuration}
                </dd>
              </div>
              {!isAdminUser && (
                <div>
                  <dt className="text-[10px] uppercase tracking-wider text-white/50">Scheduled end</dt>
                  <dd className="mt-0.5 text-xs font-semibold text-white">
                    {quiz.endTimeMs ? new Date(quiz.endTimeMs).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "Confirmed on start"}
                  </dd>
                </div>
              )}
            </dl>
          </div>

          <ul className="mt-4 space-y-1.5 text-xs leading-5 text-white/65">
            {!isAdminUser && (
              <li>• Timer begins when Question 1 loads and continues if you leave.</li>
            )}
            <li>• Tap any option (or press A–D / 1–4 on a keyboard) to lock your answer immediately.</li>
            {!isAdminUser && (
              <li>• Returning to an in-progress challenge resumes your saved progress automatically.</li>
            )}
          </ul>

          <button
            type="button"
            data-testid="arena-start-button"
            onClick={() => void beginQuiz()}
            className="mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--quizare-accent-ink)] px-5 py-3 text-sm font-bold text-[var(--quizare-brand-ink)] transition hover:bg-[var(--quizare-accent-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--quizare-accent-ink)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--quizare-arena-panel)]"
          >
            <Play className="h-4 w-4 fill-current" />
            {isAdminUser ? "Start preview" : "Start challenge"}
          </button>
          <button
            type="button"
            onClick={() => leaveArenaImmediately("quiz-details", quiz.id)}
            className="mt-2 flex min-h-11 w-full items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold text-white/70 transition hover:bg-white/[0.05] hover:text-white"
          >
            Not now
          </button>
        </section>
      </main>
    );
  }

  if (phase === "expired") {
    return (
      <main data-testid="trusted-live-arena-expired" className="grid min-h-screen place-items-center bg-[var(--quizare-arena-canvas)] px-4 py-10 text-white">
        <section className={`w-full max-w-xl p-7 text-center sm:p-10 ${panel}`}>
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-red-400/15 text-red-300"><Clock3 className="h-7 w-7" /></div>
          <p className="mt-5 text-xs font-bold uppercase tracking-[0.2em] text-red-300">{isAdminPreview ? "Preview time expired" : "Competition time expired"}</p>
          <h1 className="mt-2 font-display text-2xl font-semibold tracking-tight">{isAdminPreview ? "The preview session has ended." : "The quiz has ended."}</h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-white/70">{isAdminPreview ? "The preview time limit has been reached. No official attempt or result was created." : "The fixed time limit calculated from the scheduled start has been reached. Any answers already confirmed remain saved."}</p>
          <div className="mt-7 grid gap-2 sm:grid-cols-2">
            <button type="button" onClick={() => leaveArenaImmediately("quiz-details", quiz.id)} className="min-h-11 w-full rounded-xl bg-[var(--quizare-accent-ink)] px-5 py-3 text-sm font-semibold text-[var(--quizare-brand-ink)] transition hover:bg-[var(--quizare-accent-hover)]">Return to challenge details</button>
            <button type="button" onClick={() => leaveArenaImmediately("discover")} className="min-h-11 w-full rounded-xl border border-white/15 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/5">Browse challenges</button>
          </div>
        </section>
      </main>
    );
  }

  if (phase === "complete") {
    return (
      <main data-testid="trusted-live-arena-complete" className="grid min-h-screen place-items-center bg-[var(--quizare-arena-canvas)] px-4 py-10 text-white">
        <section className={`w-full max-w-xl p-7 text-center sm:p-10 ${panel}`}>
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[var(--quizare-accent-ink)] text-[var(--quizare-brand-ink)]"><Check className="h-7 w-7" /></div>
          <p className="mt-5 text-xs font-bold uppercase tracking-[0.2em] text-[var(--quizare-accent-ink)]">{isAdminPreview ? "Admin preview complete" : "Challenge submitted"}</p>
          <h1 className="mt-2 font-display text-2xl font-semibold tracking-tight">{isAdminPreview ? "You have completed the participant preview." : "You have completed the challenge."}</h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-white/70">
            {isAdminPreview
              ? "This was a private administrator preview. No participant attempt, score, result, leaderboard position or challenge statistic was created."
              : "Your responses have been securely submitted. Scores, answers and standings will remain hidden until the challenge results are officially published."}
          </p>
          <dl className="mt-6 grid grid-cols-2 gap-4 border-y border-white/10 py-4 text-left tabular-nums">
            <div className="min-w-0">
              <dt className="text-[10px] font-bold uppercase tracking-wider text-white/50">Challenge</dt>
              <dd className="mt-1 truncate text-xs font-semibold text-white">{quiz.title}</dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold uppercase tracking-wider text-white/50">Session</dt>
              <dd className="mt-1 text-xs font-semibold text-white">
                {answeredInSessionCount > 0
                  ? `${answeredInSessionCount} of ${quiz.questionCount} answered this sitting`
                  : `${quiz.questionCount} questions completed`}
              </dd>
            </div>
          </dl>
          <div className="mt-7 grid gap-2 sm:grid-cols-2">
            {isAdminPreview ? (
              <button type="button" data-testid="arena-return-details" onClick={() => leaveArenaImmediately("quiz-details", quiz.id)} className="min-h-11 rounded-xl bg-[var(--quizare-accent-ink)] px-5 py-3 text-sm font-semibold text-[var(--quizare-brand-ink)] transition hover:bg-[var(--quizare-accent-hover)]">Return to challenge details</button>
            ) : (
              <button type="button" onClick={() => leaveArenaImmediately("results", quiz.id)} className="min-h-11 rounded-xl bg-[var(--quizare-accent-ink)] px-5 py-3 text-sm font-semibold text-[var(--quizare-brand-ink)] transition hover:bg-[var(--quizare-accent-hover)]">View published results</button>
            )}
            <button type="button" onClick={() => leaveArenaImmediately("discover")} className="min-h-11 rounded-xl border border-white/15 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/5">Return to Discover</button>
          </div>
          {!isAdminPreview && (
            <button
              type="button"
              onClick={() => leaveArenaImmediately("dashboard")}
              className="mt-2 inline-flex min-h-10 items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold text-white/65 transition hover:text-white"
            >
              Go to My Activity
            </button>
          )}
        </section>
      </main>
    );
  }

  if (phase === "transition") {
    const seconds = Math.max(0, Math.ceil(transitionRemainingMs / 1000));
    const nextQuestionNumber = question ? Math.min(question.questionCount, question.questionIndex + 2) : null;
    const transitionProgress = question
      ? calculateAttemptProgressPercent(question.questionIndex, question.questionCount)
      : 0;

    return (
      <main data-testid="trusted-live-arena-transition" data-state="transition" className="grid min-h-screen place-items-center bg-[var(--quizare-arena-canvas)] px-4 py-10 text-white">
        <section className={`w-full max-w-md p-7 text-center sm:p-8 ${panel}`}>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[var(--quizare-accent-ink)]">
            {isAdminPreview ? "QUIZARE · ADMIN PREVIEW · NOT RANKED" : "QUIZARE · LIVE CHALLENGE"}
          </p>
          {lastSubmissionOutcome && (
            <p className={`mt-4 inline-flex items-center gap-1.5 text-xs font-semibold ${lastSubmissionOutcome === "answered" ? "text-emerald-300" : "text-amber-300"}`}>
              {lastSubmissionOutcome === "answered" ? (
                <><Check className="h-3.5 w-3.5" />Response saved</>
              ) : lastSubmissionOutcome === "timed-out" ? (
                <><Clock3 className="h-3.5 w-3.5" />Time expired · recorded as unanswered</>
              ) : (
                <><Clock3 className="h-3.5 w-3.5" />Confirming your last response…</>
              )}
            </p>
          )}
          <h1 className="mt-3 font-display text-2xl font-semibold">Get ready.</h1>
          <p className="mt-1.5 text-sm tabular-nums text-white/70">
            {nextQuestionNumber && question
              ? `Next up: Question ${nextQuestionNumber} of ${question.questionCount}`
              : "Next question"}
          </p>
          <div aria-live="off" data-testid="arena-transition-timer" className="mx-auto mt-6 grid h-24 w-24 place-items-center rounded-full border-4 border-[var(--quizare-accent-ink)] bg-[var(--quizare-arena-panel-raised)] font-mono text-4xl font-bold tabular-nums text-[var(--quizare-accent-ink)]">
            {seconds}
          </div>
          {question && (
            <div className="mt-6">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[var(--quizare-accent-ink)] transition-[width] duration-300"
                  style={{ width: `${transitionProgress}%` }}
                />
              </div>
              <p className="mt-2 text-[11px] tabular-nums text-white/50">
                {question.questionIndex + 1} of {question.questionCount} completed
              </p>
            </div>
          )}
        </section>
        {exitConfirmationOpen && <ExitConfirmationModal onContinue={() => setExitConfirmationOpen(false)} onLeave={confirmLeaveArena} />}
      </main>
    );
  }

  if (phase === "loading") return (
    <main className="relative grid min-h-screen place-items-center bg-[var(--quizare-arena-canvas)] p-6 text-white">
      <div className="text-center">
        <div className="mx-auto h-9 w-9 animate-spin motion-reduce:animate-none rounded-full border-2 border-[var(--quizare-accent-ink)] border-r-transparent" />
        <p className="mt-6 text-xs font-bold uppercase tracking-[0.2em] text-white/50">{isAdminUser ? "ADMIN PREVIEW" : "CHALLENGE"}</p>
        <h1 className="mt-2 font-display text-2xl font-semibold text-white">Preparing your challenge</h1>
        <p className="mt-2 text-sm text-white/65">Your secure challenge session is being loaded from the server.</p>
      </div>
      {exitConfirmationOpen && <ExitConfirmationModal onContinue={() => setExitConfirmationOpen(false)} onLeave={confirmLeaveArena} />}
    </main>
  );

  if (phase === "error") return (
    <main className="grid min-h-screen place-items-center bg-[var(--quizare-arena-canvas)] px-4 py-8 text-white">
      <section className={`w-full max-w-md p-6 sm:p-8 ${panel}`}>
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-[var(--quizare-accent-ink)]">
          {isOnline ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4 text-red-300" />}
          <span>Session connection</span>
        </div>
        <h1 className="mt-3 font-display text-2xl font-semibold text-white">Unable to continue</h1>
        <p role="alert" className="mt-3 text-sm leading-6 text-red-300">{error}</p>
        <p className="mt-2 text-xs leading-5 text-white/60">
          {isOnline
            ? "Your confirmed answers remain safely stored. Reconnect to resume where you left off."
            : "You appear to be offline. Once your connection returns, this session will attempt to reconnect automatically."}
        </p>
        <button
          type="button"
          onClick={() => void beginQuiz()}
          className="mt-6 min-h-11 w-full rounded-xl bg-[var(--quizare-accent-ink)] px-4 py-3 text-sm font-bold text-[var(--quizare-brand-ink)] transition hover:bg-[var(--quizare-accent-hover)]"
        >
          Reconnect to challenge
        </button>
        <PageBreadcrumb label="Challenge details" mobileLabel="Challenge" onBack={() => leaveArenaImmediately("quiz-details", quiz.id)} tone="dark" className="mt-4 justify-start" />
      </section>
      {exitConfirmationOpen && <ExitConfirmationModal onContinue={() => setExitConfirmationOpen(false)} onLeave={confirmLeaveArena} />}
    </main>
  );

  if (!question) return <main className="grid min-h-screen place-items-center bg-[var(--quizare-arena-canvas)] p-6 text-sm text-white/65">Preparing your challenge…</main>;

  const secondsLeft = Math.ceil(remainingMs / 1000);
  const durationMs = question.timerSeconds * 1000;
  const progress = Math.max(0, Math.min(100, (remainingMs / durationMs) * 100));
  const urgency = getTimerUrgencyLevel(remainingMs, durationMs);
  const attemptProgressPercent = calculateAttemptProgressPercent(question.questionIndex, question.questionCount);
  const shortcutHint = formatKeyboardShortcutHint(question.options.length);

  const timerStrokeColor = urgency === "urgent"
    ? "var(--quizare-arena-danger)"
    : urgency === "warning"
      ? "#F59E0B"
      : "var(--quizare-accent-ink)";

  const timerTextClass = urgency === "urgent"
    ? "text-red-300"
    : urgency === "warning"
      ? "text-amber-300"
      : "text-[var(--quizare-accent-ink)]";

  const timerBarClass = urgency === "urgent"
    ? "bg-red-400"
    : urgency === "warning"
      ? "bg-amber-400"
      : "bg-[var(--quizare-accent-ink)]";

  return (
    <main data-testid="trusted-live-arena" data-state={phase} className="min-h-screen bg-[var(--quizare-arena-canvas)] px-3 py-4 text-white sm:px-6 sm:py-6">
      <div className="mx-auto flex min-h-[calc(100vh-3rem)] w-full max-w-4xl flex-col">
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-white/10 pb-3.5 sm:pb-4">
          <div className="min-w-0 flex-1">
            <p data-testid={isAdminPreview ? "admin-preview-banner" : "arena-mode-banner"} className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--quizare-accent-ink)] sm:text-[11px]">
              {isAdminPreview ? "QUIZARE · ADMIN PREVIEW · NOT RANKED" : "QUIZARE · LIVE CHALLENGE"}
            </p>
            <h1 className="mt-1 truncate font-display text-sm font-bold text-white sm:text-base">{quiz.title}</h1>
          </div>
          <div className="flex shrink-0 items-center gap-3 text-[11px] font-semibold tabular-nums">
            {sessionRemainingMs !== null && (
              <span className="inline-flex items-center gap-1.5 text-white/75" title="Overall challenge time remaining">
                <Clock3 className="h-3.5 w-3.5 text-[var(--quizare-accent-ink)]" />
                <span>Session {formatArenaCountdown(sessionRemainingMs)}</span>
              </span>
            )}
            <span className={`inline-flex items-center gap-1.5 whitespace-nowrap font-bold tracking-wider ${isOnline ? "text-emerald-300" : "text-red-300"}`}>
              {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{!isOnline ? "CONNECTION LOST" : isAdminPreview ? "PREVIEW" : "SECURE"}</span>
            </span>
          </div>
        </header>

        {!isOnline && (
          <div role="status" className="mt-4 rounded-xl border border-red-400/30 bg-red-950/40 px-4 py-3 text-xs leading-5 text-red-100">
            Your device is offline. The official timer continues on the server. Reconnect to submit or confirm your response.
          </div>
        )}

        <section className="mt-4 flex items-center justify-between gap-4 sm:mt-6">
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-display text-sm font-bold tracking-wide text-white tabular-nums">
                QUESTION {String(question.questionIndex + 1).padStart(2, "0")}{" "}
                <span className="mx-1 text-white/40">/</span>{" "}
                {String(question.questionCount).padStart(2, "0")}
              </p>
              <span className="text-[11px] font-semibold tabular-nums text-white/55">
                {attemptProgressPercent}%
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10" aria-hidden="true">
              <div
                className="h-full rounded-full bg-[var(--quizare-accent-ink)] transition-[width] duration-300 motion-reduce:transition-none"
                style={{ width: `${attemptProgressPercent}%` }}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-white/50">
              {isAdminPreview ? "Timed participant preview · Not scored" : "Server-timed · FairPlay enabled"}
            </p>
          </div>
          <div
            role="progressbar"
            aria-label="Question time remaining"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress)}
            aria-valuetext={`${secondsLeft} seconds remaining`}
            aria-live="off"
            data-testid="arena-timer"
            className={`relative flex h-[68px] w-[68px] shrink-0 flex-col items-center justify-center rounded-full bg-[var(--quizare-arena-panel-raised)] font-mono tabular-nums shadow-[0_0_35px_rgba(243,183,107,0.12)] sm:h-20 sm:w-20 ${timerTextClass}`}
          >
            <svg aria-hidden="true" viewBox="0 0 80 80" className="pointer-events-none absolute inset-0 h-full w-full -rotate-90">
              <circle cx="40" cy="40" r="36" fill="none" stroke="rgba(255,255,255,0.10)" strokeWidth="4" />
              <circle
                cx="40"
                cy="40"
                r="36"
                fill="none"
                stroke={timerStrokeColor}
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray="226.195"
                strokeDashoffset={226.195 * (1 - progress / 100)}
                className="transition-[stroke-dashoffset,stroke] duration-100 motion-reduce:transition-none"
              />
            </svg>
            <span className="text-base font-bold leading-none sm:text-2xl">{String(secondsLeft).padStart(2, "0")}</span>
            <span className="mt-1 text-[9px] font-sans font-bold tracking-[0.16em] sm:text-[10px]">SEC</span>
          </div>
        </section>

        <section className="my-auto mt-4 overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[var(--quizare-arena-gradient-start)] to-[var(--quizare-arena-gradient-end)] shadow-[0_24px_80px_rgba(0,0,0,0.25)] sm:mt-6 sm:rounded-[28px]">
          <div className="h-1 w-full bg-white/[0.08]" aria-hidden="true">
            <div
              className={`h-full transition-[width,background-color] duration-100 motion-reduce:transition-none ${timerBarClass}`}
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="p-4 sm:p-8 lg:p-9">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-bold uppercase tracking-[0.16em] text-[var(--quizare-accent-ink)]">
                {question.categoryTag}
              </span>
              <span className={phase === "submitting" ? "font-semibold text-[var(--quizare-accent-ink)]" : "text-white/55"}>
                {phase === "submitting" ? "Locking your answer…" : "Select one response"}
              </span>
            </div>

            <h2
              id="arena-question-prompt"
              className="mt-4 max-w-3xl font-display text-base font-bold leading-relaxed tracking-tight text-white sm:mt-6 sm:text-[1.625rem] sm:leading-snug"
            >
              {question.prompt}
            </h2>

            <div role="group" aria-labelledby="arena-question-prompt" className="mt-5 grid gap-2.5 sm:mt-8 sm:grid-cols-2 sm:gap-3.5">
              {question.options.map((option, index) => {
                const isSelected = selectedChoice === index;
                const isDimmed = phase === "submitting" && !isSelected;
                return (
                  <button
                    key={`${question.id}_${index}`}
                    type="button"
                    aria-label={option}
                    disabled={phase !== "active"}
                    aria-pressed={isSelected}
                    onClick={() => void submitChoice(index)}
                    className={`group flex min-h-[64px] touch-manipulation items-center gap-3.5 rounded-xl border px-4 py-3.5 text-left text-sm font-semibold text-white transition-all active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--quizare-accent-ink)] disabled:cursor-not-allowed sm:min-h-[72px] sm:px-5 ${
                      isSelected
                        ? "border-[var(--quizare-accent-ink)] bg-[var(--quizare-accent-ink)]/18 ring-2 ring-[var(--quizare-accent-ink)]/45"
                        : isDimmed
                          ? "border-white/5 bg-white/[0.025] opacity-45"
                          : "border-white/12 bg-white/[0.045] hover:-translate-y-0.5 hover:border-[var(--quizare-accent-ink)]/70 hover:bg-[var(--quizare-accent-ink)]/[0.08]"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border font-mono text-xs font-bold transition-colors ${
                        isSelected
                          ? "border-[var(--quizare-accent-ink)] bg-[var(--quizare-accent-ink)] text-[var(--quizare-brand-ink)]"
                          : "border-white/15 bg-black/25 text-[var(--quizare-accent-ink)] group-hover:border-[var(--quizare-accent-ink)]/65"
                      }`}
                    >
                      {isSelected ? <Check className="h-4 w-4" /> : String.fromCharCode(65 + index)}
                    </span>
                    <span className="min-w-0 break-words leading-6">{option}</span>
                  </button>
                );
              })}
            </div>

            {phase === "submitting" && (
              <p
                role="status"
                className="mt-5 flex items-center gap-2 rounded-xl border border-[var(--quizare-accent-ink)]/25 bg-[var(--quizare-accent-ink)]/10 px-3.5 py-2.5 text-xs font-semibold text-[var(--quizare-accent-ink)]"
              >
                <Check className="h-4 w-4 shrink-0" />
                <span>
                  {selectedChoice === null
                    ? "Time expired. Recording this question as unanswered…"
                    : `Response ${String.fromCharCode(65 + selectedChoice)} locked. Confirming with server…`}
                </span>
              </p>
            )}
          </div>
        </section>

        <footer className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3.5 text-[11px] text-white/55 sm:mt-6">
          <span className="inline-flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--quizare-accent-ink)]/80" />
            <span>{isAdminPreview ? "ADMIN PREVIEW · NOT RANKED" : "FAIRPLAY ACTIVE"}</span>
          </span>
          <div className="flex flex-wrap items-center gap-4">
            {shortcutHint && (
              <span className="hidden items-center gap-1.5 text-white/45 sm:inline-flex">
                <Keyboard className="h-3.5 w-3.5" />
                <span>{shortcutHint}</span>
              </span>
            )}
            <button
              type="button"
              onClick={requestManualLeave}
              className="inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-white/60 transition hover:bg-white/5 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Leave</span>
            </button>
          </div>
        </footer>
      </div>
      {exitConfirmationOpen && (
        <ExitConfirmationModal
          onContinue={() => setExitConfirmationOpen(false)}
          onLeave={confirmLeaveArena}
        />
      )}
    </main>
  );
};
