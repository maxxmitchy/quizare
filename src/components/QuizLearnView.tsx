import React, { Component, useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, BookOpen } from 'lucide-react';
import { useQuizare } from '../services/QuizareContext';
import { fetchQuizQuestionSet } from '../services/quizareApi';
import { hasAdminRole } from '../domain/auth-claims';
import { QuizDetailsSkeleton } from './QuizDetailsSkeleton';
import { PageBreadcrumb } from './PageBreadcrumb';
import { LearnView } from './upshift/LearnView';
import type { Quiz } from '../types/domain';

class QuizLearnErrorBoundary extends Component<
  { quizTitle: string; onBackToQuiz: () => void; children: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) {
    console.error('Challenge preparation page failed to render:', error);
  }
  render() {
    if (this.state.failed) {
      return (
        <main className="mx-auto w-full max-w-[1100px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
          <PageBreadcrumb
            label={this.props.quizTitle}
            mobileLabel="Challenge"
            onBack={this.props.onBackToQuiz}
            trailing={<span className="text-[10px] font-semibold text-[var(--quizare-brand-ink)] dark:text-white" aria-current="page">Preparation</span>}
          />
          <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900 dark:border-amber-400/20 dark:bg-amber-950/20 dark:text-amber-200">
            <p className="font-semibold">Preparation content is temporarily unavailable.</p>
            <p className="mt-1 text-xs leading-5">You can return to the challenge details page to check the schedule or register.</p>
            <button
              type="button"
              onClick={this.props.onBackToQuiz}
              className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 py-2 text-xs font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to challenge details
            </button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}

export const QuizLearnView: React.FC = () => {
  const {
    activeView,
    selectedQuizId,
    quizzes,
    quizDiscoveryStatus,
    authReady,
    loadPublicChallenge,
    currentUser,
    navigate,
  } = useQuizare();

  const [lookupStatus, setLookupStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [ownedQuiz, setOwnedQuiz] = useState<Quiz | null>(null);

  const cachedQuiz = selectedQuizId ? quizzes.find((q) => q.id === selectedQuizId) : null;
  const quiz = cachedQuiz ?? (ownedQuiz?.id === selectedQuizId ? ownedQuiz : null);

  useEffect(() => {
    if (activeView !== 'quiz-learn' || !selectedQuizId || cachedQuiz?.visibility === 'PRIVATE') return;
    let active = true;
    setOwnedQuiz(null);
    if (!cachedQuiz) setLookupStatus('loading');
    const lookupTimeout = window.setTimeout(() => {
      if (active && !cachedQuiz) setLookupStatus('error');
    }, 15_000);
    void loadPublicChallenge(selectedQuizId)
      .then(() => { if (active) setLookupStatus('idle'); })
      .catch(async () => {
        if (!active) return;
        if (!authReady) return;
        if (!currentUser) {
          if (!cachedQuiz) setLookupStatus('error');
          return;
        }
        try {
          const questionSet = await fetchQuizQuestionSet(selectedQuizId);
          if (!active) return;
          if (questionSet.quiz.creatorId !== currentUser.uid && !hasAdminRole(currentUser.roles)) {
            throw new Error('This challenge is not available to this account.');
          }
          setOwnedQuiz(questionSet.quiz);
          setLookupStatus('idle');
        } catch {
          if (active && !cachedQuiz) setLookupStatus('error');
        }
      });
    return () => { active = false; window.clearTimeout(lookupTimeout); };
  }, [activeView, selectedQuizId, loadPublicChallenge, currentUser?.uid, currentUser?.roles, authReady, cachedQuiz?.visibility]);

  if (!quiz && lookupStatus === 'loading') return <QuizDetailsSkeleton />;

  if (!quiz) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-[720px] flex-col items-center justify-center px-5 py-16 text-center">
        <div className="grid h-12 w-12 place-items-center rounded-2xl border border-[var(--quizare-accent-ink)]/40 bg-[var(--quizare-accent-ink)]/15 text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">
          <AlertCircle className="h-5 w-5" />
        </div>
        <p className="mt-5 type-eyebrow text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">Challenge preparation</p>
        <h1 className="mt-2 font-display text-xl font-semibold text-neutral-950 dark:text-white">
          {quizDiscoveryStatus === 'error' || lookupStatus === 'error'
            ? 'Challenge preparation is unavailable'
            : 'This challenge could not be found'}
        </h1>
        <p className="mt-2 max-w-md text-sm leading-6 text-neutral-500 dark:text-neutral-400">
          {quizDiscoveryStatus === 'error' || lookupStatus === 'error'
            ? 'The challenge could not be loaded right now. Check your connection and try again.'
            : 'Return to Discover to choose a challenge and open its preparation pathway.'}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {selectedQuizId && (
            <button
              type="button"
              onClick={() => navigate('quiz-details', selectedQuizId)}
              className="min-h-11 rounded-xl bg-[var(--quizare-brand-ink)] px-5 py-3 text-xs font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"
            >
              Back to challenge details
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('discover')}
            className="min-h-11 rounded-xl border border-neutral-200 px-5 py-3 text-xs font-semibold text-neutral-700 dark:border-white/15 dark:text-neutral-200"
          >
            Browse challenges
          </button>
        </div>
      </main>
    );
  }

  const hasLearningLinks = (
    (Array.isArray(quiz.learningCourseIds) && quiz.learningCourseIds.length > 0) ||
    (Array.isArray(quiz.learningLessonIds) && quiz.learningLessonIds.length > 0) ||
    (Array.isArray(quiz.learningTopicIds) && quiz.learningTopicIds.length > 0)
  );

  if (!hasLearningLinks) {
    return (
      <main className="mx-auto w-full max-w-[1100px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <PageBreadcrumb
          label={quiz.title}
          mobileLabel="Challenge"
          onBack={() => navigate('quiz-details', quiz.id)}
          trailing={<span className="text-[10px] font-semibold text-[var(--quizare-brand-ink)] dark:text-white" aria-current="page">Preparation</span>}
        />
        <section className="rounded-2xl border border-dashed border-neutral-300 bg-white p-8 text-center dark:border-white/15 dark:bg-[var(--quizare-surface-ink)]">
          <BookOpen className="mx-auto h-7 w-7 text-neutral-400" />
          <h1 className="mt-3 font-display text-lg font-semibold text-[var(--quizare-brand-ink)] dark:text-white">No study materials linked yet</h1>
          <p className="mx-auto mt-2 max-w-md text-xs leading-6 text-neutral-500 dark:text-neutral-400">
            This challenge does not have attached preparation courses or lessons yet. You can still review the challenge format or explore the full Learn library.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => navigate('quiz-details', quiz.id)}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 py-2.5 text-xs font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to challenge details
            </button>
            <button
              type="button"
              onClick={() => navigate('learn')}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-neutral-200 px-4 py-2.5 text-xs font-semibold text-[var(--quizare-brand-ink)] dark:border-white/15 dark:text-white"
            >
              Explore Learn library
            </button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <QuizLearnErrorBoundary
      key={quiz.id}
      quizTitle={quiz.title}
      onBackToQuiz={() => navigate('quiz-details', quiz.id)}
    >
      <main className="min-h-screen bg-[var(--quizare-canvas-warm)] dark:bg-[var(--quizare-canvas-ink)]">
        <LearnView
          courseIds={quiz.learningCourseIds}
          lessonIds={quiz.learningLessonIds}
          topicIds={quiz.learningTopicIds}
          title={`Prepare for ${quiz.title}`}
          description="Follow this challenge's selected subjects and topics, then study the linked lessons."
          challengeContext={{
            quizId: quiz.id,
            quizTitle: quiz.title,
            onBackToQuiz: () => navigate('quiz-details', quiz.id),
            onBackToDiscover: () => navigate('discover'),
          }}
        />
      </main>
    </QuizLearnErrorBoundary>
  );
};
