import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, BookOpen, CheckCircle2, Clock3, PlusCircle, RotateCcw, XCircle } from 'lucide-react';
import {
  HERO_PREVIEW_ADVANCE_SECONDS,
  HERO_PREVIEW_QUESTION_SECONDS,
  getPreviewSummaryMessage,
  selectPreviewRound,
} from '../domain/hero-preview-quiz';

export type HeroPreviewGuideStage = 'idle' | 'feedback' | 'timed' | 'complete';

interface HeroChallengePreviewCardProps {
  isSignedIn: boolean;
  canCreate: boolean;
  onExploreLearn: () => void;
  onExploreChallenges: () => void;
  onCreateChallenge: () => void;
  onJoin: () => void;
  onFirstInteraction?: () => void;
  onStageChange?: (stage: HeroPreviewGuideStage) => void;
  highlighted?: boolean;
  firstOptionRef?: React.Ref<HTMLButtonElement>;
  nextActionRef?: React.Ref<HTMLButtonElement>;
}

type PreviewPhase = 'question' | 'feedback' | 'complete';

const OPTION_LETTERS = ['A', 'B', 'C'] as const;

export const HeroChallengePreviewCard: React.FC<HeroChallengePreviewCardProps> = ({
  isSignedIn,
  canCreate,
  onExploreLearn,
  onExploreChallenges,
  onCreateChallenge,
  onJoin,
  onFirstInteraction,
  onStageChange,
  highlighted = false,
  firstOptionRef,
  nextActionRef,
}) => {
  const [roundIndex, setRoundIndex] = useState(0);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [phase, setPhase] = useState<PreviewPhase>('question');
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [questionSecondsLeft, setQuestionSecondsLeft] = useState(HERO_PREVIEW_QUESTION_SECONDS);
  const [advanceSecondsLeft, setAdvanceSecondsLeft] = useState(HERO_PREVIEW_ADVANCE_SECONDS);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const startedAtRef = useRef<number | null>(null);

  const questions = useMemo(() => selectPreviewRound(roundIndex), [roundIndex]);
  const currentQuestion = questions[questionIndex] ?? questions[0];
  const totalQuestions = questions.length;
  // Keep Q1 of the first visit calm until the user interacts so a timer never
  // expires while they are still reading the hero headline.
  const isTimerActive = phase === 'question' && (questionIndex > 0 || roundIndex > 0);
  const guideStage: HeroPreviewGuideStage =
    phase === 'complete'
      ? 'complete'
      : phase === 'feedback'
        ? 'feedback'
        : isTimerActive
          ? 'timed'
          : 'idle';

  useEffect(() => {
    onStageChange?.(guideStage);
  }, [guideStage, onStageChange]);

  const advanceToNext = useCallback(() => {
    if (questionIndex + 1 >= totalQuestions) {
      if (startedAtRef.current !== null) {
        setElapsedSeconds(Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000)));
      }
      setPhase('complete');
      return;
    }
    setQuestionIndex((prev) => prev + 1);
    setSelectedIndex(null);
    setTimedOut(false);
    setQuestionSecondsLeft(HERO_PREVIEW_QUESTION_SECONDS);
    setPhase('question');
  }, [questionIndex, totalQuestions]);

  useEffect(() => {
    if (!isTimerActive) return;
    if (questionSecondsLeft <= 0) {
      setSelectedIndex(null);
      setTimedOut(true);
      setAdvanceSecondsLeft(HERO_PREVIEW_ADVANCE_SECONDS);
      setPhase('feedback');
      return;
    }
    const timer = window.setTimeout(() => {
      setQuestionSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [isTimerActive, questionSecondsLeft]);

  useEffect(() => {
    if (phase !== 'feedback') return;
    if (advanceSecondsLeft <= 0) {
      advanceToNext();
      return;
    }
    const timer = window.setTimeout(() => {
      setAdvanceSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [phase, advanceSecondsLeft, advanceToNext]);

  const handleSelectOption = (optionIndex: number) => {
    if (phase !== 'question' || !currentQuestion) return;
    if (startedAtRef.current === null) {
      startedAtRef.current = Date.now();
      onFirstInteraction?.();
    }
    setSelectedIndex(optionIndex);
    setTimedOut(false);
    if (optionIndex === currentQuestion.correctIndex) {
      setCorrectCount((prev) => prev + 1);
    }
    setAdvanceSecondsLeft(HERO_PREVIEW_ADVANCE_SECONDS);
    setPhase('feedback');
  };

  const handleRestartRound = () => {
    setRoundIndex((prev) => prev + 1);
    setQuestionIndex(0);
    setSelectedIndex(null);
    setTimedOut(false);
    setCorrectCount(0);
    setElapsedSeconds(0);
    setQuestionSecondsLeft(HERO_PREVIEW_QUESTION_SECONDS);
    setAdvanceSecondsLeft(HERO_PREVIEW_ADVANCE_SECONDS);
    startedAtRef.current = Date.now();
    setPhase('question');
  };

  if (!currentQuestion) return null;

  const isCorrectSelection = selectedIndex === currentQuestion.correctIndex;
  const accuracyPercent = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
  const timerPercent = Math.max(0, Math.min(100, (questionSecondsLeft / HERO_PREVIEW_QUESTION_SECONDS) * 100));
  const timerToneClass =
    questionSecondsLeft <= 4
      ? 'text-rose-300'
      : questionSecondsLeft <= 6
        ? 'text-amber-300'
        : 'text-[var(--quizare-accent-ink)]';
  const timerBarClass =
    questionSecondsLeft <= 4
      ? 'bg-rose-400'
      : questionSecondsLeft <= 6
        ? 'bg-amber-300'
        : 'bg-[var(--quizare-accent-ink)]';

  return (
    <div
      data-testid="hero-interactive-preview"
      className={
        'relative flex min-h-[352px] flex-col justify-between overflow-hidden rounded-2xl border bg-[var(--quizare-brand-mid)]/95 p-5 text-white shadow-[0_24px_60px_rgba(0,0,0,0.36)] backdrop-blur-sm transition-[border-color,box-shadow] duration-300 sm:p-6 ' +
        (highlighted
          ? 'border-[var(--quizare-accent-ink)]/55 ring-2 ring-[var(--quizare-accent-ink)]/45'
          : 'border-white/15')
      }
    >
      {/* Top progress / timer hairline */}
      <div aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-white/10">
        <div
          className={
            'h-full transition-[width] duration-300 motion-reduce:transition-none ' +
            (phase === 'complete'
              ? 'bg-emerald-400'
              : isTimerActive
                ? timerBarClass
                : 'bg-[var(--quizare-accent-ink)]')
          }
          style={{
            width:
              phase === 'complete'
                ? '100%'
                : isTimerActive
                  ? `${timerPercent}%`
                  : `${((questionIndex + (phase === 'feedback' ? 1 : 0.35)) / totalQuestions) * 100}%`,
          }}
        />
      </div>

      {/* Header bar */}
      <div className="flex min-w-0 items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="min-w-0 truncate text-[11px] font-semibold tracking-[0.03em] text-[var(--quizare-accent-ink)]">
          <span>{phase === 'complete' ? 'Preview complete' : 'Try the live format'}</span>
          {phase !== 'complete' && (
            <>
              <span aria-hidden="true" className="px-1.5 text-white/35">·</span>
              <span className="text-white/75">{currentQuestion.discipline}</span>
            </>
          )}
        </div>
        {phase === 'complete' ? (
          <span className="shrink-0 whitespace-nowrap text-[11px] font-semibold tabular-nums text-emerald-300">
            {correctCount}/{totalQuestions} correct
          </span>
        ) : isTimerActive ? (
          <span
            aria-label={`${questionSecondsLeft} seconds remaining`}
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-bold tabular-nums ${timerToneClass}`}
          >
            <Clock3 aria-hidden="true" className="h-3.5 w-3.5" />
            00:{String(questionSecondsLeft).padStart(2, '0')}
          </span>
        ) : (
          <span className="shrink-0 whitespace-nowrap text-[11px] font-semibold tabular-nums text-white/70">
            Q{questionIndex + 1} of {totalQuestions}
          </span>
        )}
      </div>

      {phase !== 'complete' ? (
        <>
          <div className="mt-4 flex-1">
            <h2 className="font-display text-base font-semibold leading-snug text-white sm:text-[17px]">
              {currentQuestion.prompt}
            </h2>

            <div className="mt-4 space-y-2" role="group" aria-label="Sample answer choices">
              {currentQuestion.options.map((optionText, index) => {
                const isSelected = selectedIndex === index;
                const isCorrect = index === currentQuestion.correctIndex;
                const locked = phase === 'feedback';

                let optionStyle =
                  'border-white/15 bg-white/[0.04] text-white/90 hover:border-[var(--quizare-accent-ink)]/65 hover:bg-white/[0.09]';
                if (locked) {
                  if (isCorrect) {
                    optionStyle = 'border-emerald-400/75 bg-emerald-500/18 text-white';
                  } else if (isSelected) {
                    optionStyle = 'border-rose-400/75 bg-rose-500/18 text-white';
                  } else {
                    optionStyle = 'border-white/10 bg-white/[0.02] text-white/45 opacity-60';
                  }
                }

                return (
                  <button
                    key={`${currentQuestion.id}-${index}`}
                    ref={index === 0 ? firstOptionRef : undefined}
                    type="button"
                    disabled={locked}
                    onClick={() => handleSelectOption(index)}
                    className={`flex min-h-12 w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs leading-5 transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--quizare-accent-ink)]/70 disabled:cursor-default ${optionStyle}`}
                  >
                    <span
                      className={`grid h-6 w-6 shrink-0 place-items-center rounded-md text-[11px] font-bold ${
                        locked && isCorrect
                          ? 'bg-emerald-400 text-[var(--quizare-brand-deepest)]'
                          : locked && isSelected
                            ? 'bg-rose-400 text-[var(--quizare-brand-deepest)]'
                            : 'bg-white/10 text-[var(--quizare-accent-ink)]'
                      }`}
                    >
                      {OPTION_LETTERS[index]}
                    </span>
                    <span className="min-w-0 flex-1 font-medium">{optionText}</span>
                    {locked && isCorrect && (
                      <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-emerald-300" />
                    )}
                    {locked && isSelected && !isCorrect && (
                      <XCircle aria-hidden="true" className="h-4 w-4 shrink-0 text-rose-300" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Footer guidance or feedback & auto-advance strip */}
          <div className="mt-4 border-t border-white/10 pt-3.5">
            {phase === 'feedback' ? (
              <div className="space-y-3" role="status" aria-live="polite">
                <div>
                  <p
                    className={`text-xs font-bold ${
                      isCorrectSelection
                        ? 'text-emerald-300'
                        : timedOut
                          ? 'text-amber-300'
                          : 'text-rose-300'
                    }`}
                  >
                    {isCorrectSelection
                      ? 'Correct answer'
                      : timedOut
                        ? 'Time expired'
                        : 'Not quite — correct answer highlighted'}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-white/75">{currentQuestion.rationale}</p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-medium tabular-nums text-white/60">
                    {questionIndex + 1 < totalQuestions
                      ? `Next question in ${advanceSecondsLeft}s`
                      : `Showing summary in ${advanceSecondsLeft}s`}
                  </span>
                  <button
                    ref={nextActionRef}
                    type="button"
                    onClick={advanceToNext}
                    className="inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-lg bg-white px-3.5 py-2 text-xs font-bold text-[var(--quizare-brand-ink)] transition hover:bg-[var(--quizare-accent-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--quizare-accent-ink)]/70"
                  >
                    {questionIndex + 1 < totalQuestions ? 'Next question' : 'View summary'}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/65">
                <span>
                  {questionIndex === 0 && roundIndex === 0
                    ? 'Select an answer to begin the 3-question timed preview.'
                    : `Question ${questionIndex + 1} of ${totalQuestions} · Timer active`}
                </span>
                <span className="text-[11px] text-white/50">Sample preview</span>
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="mt-4 flex flex-1 flex-col justify-between" data-testid="hero-preview-summary">
          <div>
            <p className="text-xs font-semibold text-[var(--quizare-accent-ink)]">Your warm-up result</p>
            <h2 className="mt-1.5 font-display text-2xl font-bold tabular-nums text-white">
              {correctCount} / {totalQuestions} <span className="text-base font-semibold text-white/65">({accuracyPercent}%)</span>
            </h2>
            <p className="mt-2 text-xs leading-5 text-white/80">
              {getPreviewSummaryMessage(correctCount, totalQuestions)}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3 border-y border-white/10 py-3 text-xs tabular-nums">
              <div>
                <p className="text-[11px] text-white/55">Accuracy</p>
                <p className="mt-0.5 font-bold text-white">{accuracyPercent}%</p>
              </div>
              <div>
                <p className="text-[11px] text-white/55">Time taken</p>
                <p className="mt-0.5 font-bold text-white">{elapsedSeconds}s</p>
              </div>
            </div>
          </div>

          <div className="mt-5 space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onExploreLearn}
                className="inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[var(--quizare-brand-ink)] transition hover:bg-[var(--quizare-accent-hover)]"
              >
                <BookOpen className="h-4 w-4" />
                Open Learn library
              </button>
              {canCreate ? (
                <button
                  type="button"
                  onClick={onCreateChallenge}
                  className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/25 bg-white/[0.05] px-4 py-2.5 text-xs font-semibold text-white transition hover:border-white/40 hover:bg-white/10"
                >
                  <PlusCircle className="h-4 w-4" />
                  Create a challenge
                </button>
              ) : !isSignedIn ? (
                <button
                  type="button"
                  onClick={onJoin}
                  className="inline-flex min-h-11 items-center whitespace-nowrap rounded-xl border border-white/25 bg-white/[0.05] px-4 py-2.5 text-xs font-semibold text-white transition hover:border-white/40 hover:bg-white/10"
                >
                  Join QUIZARE
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onExploreChallenges}
                  className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/25 bg-white/[0.05] px-4 py-2.5 text-xs font-semibold text-white transition hover:border-white/40 hover:bg-white/10"
                >
                  Browse challenges
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/55">
              <span>Sample preview · Does not affect official rankings</span>
              <button
                type="button"
                onClick={handleRestartRound}
                className="inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1 font-semibold text-[var(--quizare-accent-ink)] transition hover:bg-white/10"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Play another round
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
