import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, Clock, Lock, Shield, WifiOff } from 'lucide-react';
import { buildFairPlaySessionQuestions } from '../domain/fairplay';
import { useQuizare } from '../services/QuizareContext';
import type { ParticipantAnswerRecord } from '../types/domain';
import { TrustedLiveArenaView } from './TrustedLiveArenaView';

interface PersistedAttemptState {
  attemptId: string;
  quizId: string;
  userId: string;
  currentIndex: number;
  questionStartedAtMs: number;
  startedAtMs: number;
  answers: ParticipantAnswerRecord[];
  focusLossEvents: { timestampMs: number }[];
}

export const DemoLiveArenaView: React.FC = () => {
  const {
    selectedQuizId,
    quizzes,
    questionsByQuiz,
    currentUser,
    completeLiveAttempt,
    navigate,
  } = useQuizare();

  const quiz = quizzes.find((q) => q.id === selectedQuizId) || quizzes[0];
  const rawQuestions = useMemo(
    () => (quiz ? questionsByQuiz[quiz.id] ?? [] : []),
    [quiz, questionsByQuiz]
  );

  const userId = currentUser?.uid || 'guest-preview';
  const storageKey = `quizare_arena_${quiz?.id}_${userId}`;

  const [sessionState, setSessionState] = useState<PersistedAttemptState>(() => {
    const now = Date.now();
    if (typeof window !== 'undefined' && quiz) {
      try {
        const saved = window.sessionStorage.getItem(storageKey);
        if (saved) {
          const parsed = JSON.parse(saved) as PersistedAttemptState;
          if (parsed.quizId === quiz.id && parsed.currentIndex < rawQuestions.length) {
            return parsed;
          }
        }
      } catch {
        // Ignore corrupted session storage
      }
    }
    return {
      attemptId: `att_${quiz?.id || 'demo'}_${now.toString(36)}`,
      quizId: quiz?.id || 'demo',
      userId,
      currentIndex: 0,
      questionStartedAtMs: now,
      startedAtMs: now,
      answers: [],
      focusLossEvents: [],
    };
  });

  const shuffledItems = useMemo(
    () =>
      buildFairPlaySessionQuestions(
        rawQuestions,
        sessionState.attemptId,
        sessionState.userId
      ),
    [rawQuestions, sessionState.attemptId, sessionState.userId]
  );

  const currentItem = shuffledItems[sessionState.currentIndex];
  const questionTimerSec = currentItem?.question.timerSeconds ?? quiz?.questionTimerSeconds ?? 8;
  const questionDurationMs = questionTimerSec * 1000;

  const [remainingMs, setRemainingMs] = useState<number>(() =>
    Math.max(0, questionDurationMs - (Date.now() - sessionState.questionStartedAtMs))
  );
  const [lockedChoiceIdx, setLockedChoiceIdx] = useState<number | null>(null);
  const [phase, setPhase] = useState<'active' | 'locked' | 'missed' | 'completing'>('active');
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  const advanceTimerRef = useRef<number | null>(null);
  const sessionRef = useRef(sessionState);
  sessionRef.current = sessionState;

  // Persist live session state so page refreshes never grant extra time
  useEffect(() => {
    try {
      window.sessionStorage.setItem(storageKey, JSON.stringify(sessionState));
    } catch {
      // Ignore quota errors
    }
  }, [storageKey, sessionState]);

  // Network offline/online resilience
  useEffect(() => {
    const onOffline = () => setIsOffline(true);
    const onOnline = () => setIsOffline(false);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  // FairPlay proportionate focus-loss logging (no punitive auto-disqualification)
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        setSessionState((prev) => ({
          ...prev,
          focusLossEvents: [...prev.focusLossEvents, { timestampMs: Date.now() }],
        }));
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  const finalizeOrAdvance = useCallback(
    (nextAnswer: ParticipantAnswerRecord) => {
      const prev = sessionRef.current;
      // Prevent duplicate submission for the same question
      if (prev.answers.some((a) => a.questionId === nextAnswer.questionId)) {
        return;
      }

      const updatedAnswers = [...prev.answers, nextAnswer];
      const nextIndex = prev.currentIndex + 1;

      if (nextIndex >= shuffledItems.length) {
        setPhase('completing');
        try {
          window.sessionStorage.removeItem(storageKey);
        } catch {
          // ignore
        }
        completeLiveAttempt({
          attemptId: prev.attemptId,
          quizId: prev.quizId,
          userId: prev.userId,
          userName: currentUser?.displayName || 'Preview Competitor',
          focusLossEvents: prev.focusLossEvents,
          duplicateSessionDetected: false,
          answers: updatedAnswers,
          startedAtMs: prev.startedAtMs,
          completedAtMs: Date.now(),
        });
        navigate('results', prev.quizId);
        return;
      }

      const nextStart = Date.now();
      setSessionState({
        ...prev,
        currentIndex: nextIndex,
        questionStartedAtMs: nextStart,
        answers: updatedAnswers,
      });
      setLockedChoiceIdx(null);
      setPhase('active');
    },
    [shuffledItems.length, storageKey, completeLiveAttempt, currentUser?.displayName, navigate]
  );

  // Authoritative timestamp-derived countdown loop
  useEffect(() => {
    if (!currentItem || phase !== 'active') return;

    const tick = () => {
      const elapsed = Date.now() - sessionRef.current.questionStartedAtMs;
      const left = Math.max(0, questionDurationMs - elapsed);
      setRemainingMs(left);

      if (left <= 0) {
        setPhase('missed');
        const missedAnswer: ParticipantAnswerRecord = {
          questionId: currentItem.question.id,
          selectedOptionIndex: -1,
          responseMs: questionDurationMs,
          submittedAtMs: Date.now(),
          timedOut: true,
        };
        advanceTimerRef.current = window.setTimeout(() => {
          finalizeOrAdvance(missedAnswer);
        }, 750);
      }
    };

    tick();
    const interval = window.setInterval(tick, 100);
    return () => {
      window.clearInterval(interval);
    };
  }, [currentItem, phase, questionDurationMs, finalizeOrAdvance]);

  useEffect(() => {
    return () => {
      if (advanceTimerRef.current) window.clearTimeout(advanceTimerRef.current);
    };
  }, []);

  const handleSelectOption = useCallback(
    (displayIdx: number) => {
      if (!currentItem || phase !== 'active') return;
      const elapsed = Date.now() - sessionRef.current.questionStartedAtMs;
      if (elapsed > questionDurationMs) return; // Reject late submission past deadline

      const originalIdx = currentItem.displayToOriginalIndex[displayIdx];
      setLockedChoiceIdx(displayIdx);
      setPhase('locked');

      const record: ParticipantAnswerRecord = {
        questionId: currentItem.question.id,
        selectedOptionIndex: originalIdx,
        responseMs: Math.min(questionDurationMs, Math.max(50, elapsed)),
        submittedAtMs: Date.now(),
        timedOut: false,
      };

      advanceTimerRef.current = window.setTimeout(() => {
        finalizeOrAdvance(record);
      }, 650);
    },
    [currentItem, phase, questionDurationMs, finalizeOrAdvance]
  );

  // Keyboard accessibility: keys 1-4 select option A-D
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (phase !== 'active' || !currentItem) return;
      const num = Number(e.key);
      if (num >= 1 && num <= currentItem.question.options.length) {
        handleSelectOption(num - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, currentItem, handleSelectOption]);

  if (!quiz || shuffledItems.length === 0 || !currentItem) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl border border-neutral-200 bg-white p-6 text-center dark:border-neutral-800 dark:bg-[#111318] space-y-4">
          <p className="font-display text-base font-semibold text-neutral-950 dark:text-white">
            No questions available for this competition
          </p>
          <button
            type="button"
            onClick={() => navigate('discover')}
            className="rounded-lg bg-neutral-950 px-4 py-2 text-xs font-medium text-white dark:bg-white dark:text-neutral-950"
          >
            Return to Discovery
          </button>
        </div>
      </main>
    );
  }

  const secondsLeft = Math.ceil(remainingMs / 1000);
  const progressPct = Math.max(0, Math.min(100, (remainingMs / questionDurationMs) * 100));
  const isUrgent = secondsLeft <= 3;

  return (
    <main
      data-testid="live-arena"
      data-state={phase}
      className="min-h-screen bg-[#FAFAFB] dark:bg-[#090A0D] flex flex-col justify-between px-4 py-6 sm:px-8"
    >
      {/* Minimalist Focus Header */}
      <div className="mx-auto w-full max-w-[760px] space-y-4">
        {isOffline && (
          <div
            role="status"
            className="flex flex-col items-start justify-between gap-2 rounded-lg border border-amber-300 sm:flex-row sm:items-center bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <span className="inline-flex items-center gap-2">
              <WifiOff className="h-4 w-4" />
              Connection interrupted. Answers remain locked to authoritative timestamps and will sync on reconnect.
            </span>
          </div>
        )}

        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-neutral-500 dark:text-neutral-400">
              {quiz.title}
            </p>
            <div className="mt-0.5 flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-300 tabular-nums">
              <span className="font-semibold text-neutral-950 dark:text-white">
                Question {sessionState.currentIndex + 1} of {shuffledItems.length}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Shield className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                FairPlay Active
              </span>
            </div>
          </div>

          {/* Prominent Countdown Timer */}
          <div
            aria-live="polite"
            data-testid="arena-timer"
            className={`flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 font-mono sm:px-4 text-xl font-semibold tabular-nums transition-colors ${
              isUrgent
                ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300'
                : 'border-neutral-200 bg-white text-neutral-950 dark:border-neutral-800 dark:bg-[#111318] dark:text-white'
            }`}
          >
            <Clock className="h-4 w-4" />
            <span>{String(secondsLeft).padStart(2, '0')}s</span>
          </div>
        </div>

        {/* Continuous Timer Progress Bar */}
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
          <div
            className={`h-full transition-[width] duration-100 ease-linear ${
              isUrgent ? 'bg-red-600 dark:bg-red-500' : 'bg-blue-600 dark:bg-blue-500'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Primary Question & Answer Surface */}
      <section className="mx-auto my-auto w-full max-w-[760px] py-8 space-y-6">
        <div className="rounded-2xl border border-neutral-200 bg-white p-6 sm:p-8 dark:border-neutral-800 dark:bg-[#111318] space-y-6">
          <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400">
            <span>{currentItem.question.categoryTag}</span>
            <span>
              {phase === 'locked'
                ? 'Answer locked'
                : phase === 'missed'
                  ? 'Time expired — marked missed'
                  : 'Select one option (no changes after submit)'}
            </span>
          </div>

          <h1 className="font-display text-xl sm:text-2xl font-semibold leading-snug text-neutral-950 dark:text-white text-balance">
            {currentItem.question.prompt}
          </h1>

          <div className="grid grid-cols-1 gap-3">
            {currentItem.question.options.map((optionText, idx) => {
              const letter = String.fromCharCode(65 + idx);
              const isChosen = lockedChoiceIdx === idx;
              const disabled = phase !== 'active';

              return (
                <button
                  key={`${currentItem.question.id}_${idx}`}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleSelectOption(idx)}
                  className={`group flex min-h-[52px] w-full items-center justify-between gap-4 rounded-xl border px-4 py-3 text-left text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    isChosen
                      ? 'border-blue-600 bg-blue-50 text-blue-950 dark:border-blue-500 dark:bg-blue-950/40 dark:text-white'
                      : disabled
                        ? 'border-neutral-200 bg-neutral-50 text-neutral-400 dark:border-neutral-800 dark:bg-neutral-900/50 dark:text-neutral-500'
                        : 'border-neutral-200 bg-white text-neutral-900 hover:border-neutral-400 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100 dark:hover:border-neutral-600 dark:hover:bg-neutral-900'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-3.5">
                    <span
                      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-semibold ${
                        isChosen
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-neutral-200 text-neutral-500 dark:border-neutral-700 dark:text-neutral-400'
                      }`}
                    >
                      {letter}
                    </span>
                    <span className="min-w-0 break-words font-medium leading-snug">{optionText}</span>
                  </span>

                  {isChosen && <Check className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />}
                </button>
              );
            })}
          </div>

          {phase === 'locked' && (
            <div className="flex items-center gap-2 text-xs font-medium text-blue-700 dark:text-blue-300">
              <Lock className="h-3.5 w-3.5" />
              Answer recorded and locked. Advancing...
            </div>
          )}

          {phase === 'missed' && (
            <div className="flex items-center gap-2 text-xs font-medium text-red-700 dark:text-red-400">
              <AlertCircle className="h-3.5 w-3.5" />
              Timer reached zero. Question marked missed.
            </div>
          )}
        </div>
      </section>

      {/* Quiet Competition Footer */}
      <footer className="mx-auto w-full max-w-[760px] flex flex-wrap items-center justify-between gap-3 text-xs text-neutral-500 dark:text-neutral-400">
        <span className="max-w-full">No pause · Single submission · Keys 1–4 supported</span>
        <button
          type="button"
          onClick={() => navigate('quiz-details', quiz.id)}
          className="text-neutral-500 hover:text-neutral-900 dark:hover:text-white underline underline-offset-4"
        >
          Exit arena
        </button>
      </footer>
    </main>
  );
};


export const LiveArenaView: React.FC = () => {
  const { isFirebaseAuthenticated } = useQuizare();
  return isFirebaseAuthenticated ? <TrustedLiveArenaView /> : <DemoLiveArenaView />;
};
