import React, { Suspense } from 'react';
import { Moon, Sun } from 'lucide-react';
import { BRAND_CONFIG } from './config/brand';
import { QuizareProvider, useQuizare } from './services/QuizareContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { LearnStudioPanel } from './components/LearnStudioPanel';
import { AuthModal } from './components/AuthModal';
import { QuizareLogoMark } from './components/QuizareLogoMark';
import { canAccessProtectedView, PROTECTED_APP_VIEWS, type ProtectedAppView } from './domain/view-access';
import { hasAdminRole } from './domain/auth-claims';
const LearningView = React.lazy(() => import('./components/upshift/LearnView').then((module) => ({ default: module.LearnView })));
const HomeView = React.lazy(() => import('./components/HomeView').then((module) => ({ default: module.HomeView })));
const DiscoveryView = React.lazy(() => import('./components/DiscoveryView').then((module) => ({ default: module.DiscoveryView })));
const QuizDetailsView = React.lazy(() => import('./components/QuizDetailsView').then((module) => ({ default: module.QuizDetailsView })));
const QuizLearnView = React.lazy(() => import('./components/QuizLearnView').then((module) => ({ default: module.QuizLearnView })));
const LiveArenaView = React.lazy(() => import('./components/LiveArenaView').then((module) => ({ default: module.LiveArenaView })));
const ResultsLeaderboardView = React.lazy(() => import('./components/ResultsLeaderboardView').then((module) => ({ default: module.ResultsLeaderboardView })));
const CreatorWorkspace = React.lazy(() => import('./components/CreatorWorkspace').then((module) => ({ default: module.CreatorWorkspace })));
const ReviewModerationView = React.lazy(() => import('./components/ReviewModerationView').then((module) => ({ default: module.ReviewModerationView })));
const DashboardView = React.lazy(() => import('./components/DashboardView').then((module) => ({ default: module.DashboardView })));
const PlayerProfileView = React.lazy(() => import('./components/PlayerProfileView').then((module) => ({ default: module.PlayerProfileView })));
const AdminConsoleView = React.lazy(() => import('./components/AdminConsoleView').then((module) => ({ default: module.AdminConsoleView })));

const QuizareShell: React.FC = () => {
  const { activeView, theme, toggleTheme, toastMessage, authReady, accountSuspended, isFirebaseAuthenticated, currentUser, quizzes, registrations, selectedQuizId, setAuthModalOpen, navigate, signOutUser } = useQuizare();

  const isProtectedView = PROTECTED_APP_VIEWS.includes(activeView as ProtectedAppView);
  const phoneCompletionRequired = authReady && isFirebaseAuthenticated && Boolean(currentUser) && !currentUser?.phoneNumber;
  const access = isProtectedView && authReady
    ? canAccessProtectedView(activeView as ProtectedAppView, {
        authenticated: isFirebaseAuthenticated,
        emailVerified: Boolean(currentUser?.emailVerified),
        uid: currentUser?.uid ?? null,
        roles: currentUser?.roles ?? [],
        quizzes,
      })
    : null;
  const isAdminPreview = activeView === 'live-arena' && Boolean(
    selectedQuizId && hasAdminRole(currentUser?.roles),
  );
  const hasLiveRegistration = activeView !== 'live-arena' || isAdminPreview || registrations.some(
    (registration) => registration.quizId === selectedQuizId && registration.userId === currentUser?.uid,
  );
  const accessReason = access?.allowed === false ? access.reason : null;
  const blockedView = isProtectedView && (!authReady || access?.allowed !== true || !hasLiveRegistration);

  return (
    <div className="quizare-app-shell min-h-screen flex w-full min-w-0 flex-col overflow-x-clip ui-page">
      {!accountSuspended && <Navbar />}

      <Suspense fallback={<main aria-label="Loading page" className="mx-auto min-h-[55vh] w-full max-w-[1100px] flex-1 space-y-4 px-4 py-8 sm:px-6"><div className="h-5 w-32 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800"/><div className="h-8 w-2/3 max-w-md animate-pulse rounded bg-neutral-200 dark:bg-neutral-800"/><div className="grid gap-3 sm:grid-cols-2"><div className="h-36 animate-pulse rounded-2xl bg-neutral-100 dark:bg-neutral-900"/><div className="h-36 animate-pulse rounded-2xl bg-neutral-100 dark:bg-neutral-900"/></div></main>}>
        <div className="min-w-0 w-full flex-1">
          {accountSuspended ? (
            <main role="alert" className="mx-auto flex min-h-[48vh] max-w-[720px] flex-col items-center justify-center px-5 py-12 text-center">
              <h1 className="text-[22px] font-semibold leading-tight tracking-tight text-[#172D29] dark:text-white">Account access is restricted</h1>
              <p className="mt-2 max-w-md text-sm leading-6 text-neutral-500 dark:text-neutral-400">This account is currently suspended. Contact QUIZARE support for assistance.</p>
              <button type="button" onClick={() => void signOutUser()} className="mt-6 rounded-xl bg-[#172D29] px-5 py-3 text-xs font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Sign out</button>
            </main>
          ) : phoneCompletionRequired ? (
            <PlayerProfileView />
          ) : blockedView ? (
            !authReady ? (
              <main
                role="status"
                aria-live="polite"
                className="mx-auto flex min-h-[28vh] max-w-[720px] items-center justify-center px-5 py-10"
              >
                <div className="inline-flex items-center gap-3 text-sm text-neutral-500 dark:text-neutral-400">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden="true" />
                  <span>Getting your workspace ready…</span>
                </div>
              </main>
            ) : (
              <main className="mx-auto flex min-h-[48vh] max-w-[720px] flex-col items-center justify-center px-5 py-12 text-center">
                <h1 className="text-[22px] font-semibold leading-tight tracking-tight text-[#172D29] dark:text-white">
                  {accessReason === 'AUTH_REQUIRED'
                    ? 'Sign in to continue'
                    : accessReason === 'EMAIL_VERIFICATION_REQUIRED'
                      ? 'Verify your email to continue'
                      : activeView === 'live-arena' && !hasLiveRegistration
                        ? 'Registration required'
                        : 'This workspace is unavailable'}
                </h1>
                <p className="mt-2 max-w-md text-sm leading-6 text-neutral-500 dark:text-neutral-400">
                  {accessReason === 'AUTH_REQUIRED'
                    ? 'Sign in to access this part of QUIZARE.'
                    : accessReason === 'EMAIL_VERIFICATION_REQUIRED'
                      ? 'Verify your email address, then return here to continue.'
                      : activeView === 'live-arena' && !hasLiveRegistration
                        ? 'You need a confirmed registration for this challenge before entering the live activity.'
                        : 'Your current account does not have permission to open this workspace. If you think this is a mistake, contact support.'}
                </p>
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  {(!isFirebaseAuthenticated || accessReason === 'EMAIL_VERIFICATION_REQUIRED') && (
                    <button type="button" onClick={() => setAuthModalOpen(true)} className="min-h-11 rounded-xl bg-[#172D29] px-5 py-3 text-xs font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">
                      {isFirebaseAuthenticated ? 'Verify email' : 'Sign in'}
                    </button>
                  )}
                  {activeView === 'live-arena' && !hasLiveRegistration && selectedQuizId && access?.allowed === true && (
                    <button type="button" onClick={() => navigate('quiz-details', selectedQuizId)} className="min-h-11 rounded-xl bg-[#172D29] px-5 py-3 text-xs font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">
                      Open challenge details
                    </button>
                  )}
                  <button type="button" onClick={() => navigate('discover')} className="min-h-11 rounded-xl border border-neutral-200 px-5 py-3 text-xs font-semibold text-neutral-700 dark:border-white/15 dark:text-neutral-200">
                    Browse challenges
                  </button>
                </div>
              </main>
            )
          ) : (
            <>
          {activeView === 'home' && <HomeView />}
          {activeView === 'discover' && <DiscoveryView />}
          {activeView === 'quiz-details' && <QuizDetailsView />}
          {activeView === 'quiz-learn' && <QuizLearnView />}
          {activeView === 'live-arena' && <LiveArenaView />}
          {activeView === 'results' && <ResultsLeaderboardView />}
          {activeView === 'create' && <CreatorWorkspace />}
          {activeView === 'review' && <ReviewModerationView />}
          {activeView === 'dashboard' && <DashboardView />}
          {activeView === 'learn' && <LearningView courseIds={[...new Set(quizzes.filter((quiz) => registrations.some((registration) => registration.quizId === quiz.id && registration.userId === currentUser?.uid)).flatMap((quiz) => quiz.learningCourseIds ?? []))].slice(0, 50)} lessonIds={[...new Set(quizzes.filter((quiz) => registrations.some((registration) => registration.quizId === quiz.id && registration.userId === currentUser?.uid)).flatMap((quiz) => quiz.learningLessonIds ?? []))].slice(0, 100)} topicIds={[...new Set(quizzes.filter((quiz) => registrations.some((registration) => registration.quizId === quiz.id && registration.userId === currentUser?.uid)).flatMap((quiz) => quiz.learningTopicIds ?? []))].slice(0, 30)} initialLessonId={selectedQuizId || undefined} standalone />}
          {activeView === 'profile' && <PlayerProfileView />}
          {activeView === 'admin' && <AdminConsoleView />}
          {activeView === 'learn-studio' && <main className="mx-auto w-full max-w-[1180px] px-4 py-6 sm:px-6 sm:py-8"><LearnStudioPanel /></main>}
            </>
          )}
        </div>
      </Suspense>

      {activeView !== 'live-arena' && (
        <footer className="border-t border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#090A0D]">
          <div className="mx-auto flex max-w-[1200px] flex-col sm:flex-row items-start sm:items-center justify-between gap-4 px-4 py-6 sm:px-6 text-xs text-neutral-500 dark:text-neutral-400">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1.5 font-display font-semibold text-neutral-900 dark:text-white">
                <QuizareLogoMark className="h-5 w-5 shrink-0" />
                {BRAND_CONFIG.appName}
              </span>
              <span aria-hidden="true">·</span>
              <span>{BRAND_CONFIG.tagline}</span>
              <span aria-hidden="true">·</span>
              <span>Payments disabled — no real charges</span>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
                className="inline-flex items-center gap-1.5 rounded-md border border-neutral-200 px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-900"
              >
                {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
                {theme === 'light' ? 'Dark' : 'Light'}
              </button>
            </div>
          </div>
        </footer>
      )}

      <AuthModal />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-xl border px-4 py-3 text-xs font-medium shadow-lg ${
            toastMessage.tone === 'error'
              ? 'border-red-300 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-200'
              : toastMessage.tone === 'success'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200'
                : 'border-neutral-200 bg-white text-neutral-900 dark:border-neutral-800 dark:bg-[#111318] dark:text-white'
          }`}
        >
          {toastMessage.text}
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <QuizareProvider>
        <QuizareShell />
      </QuizareProvider>
    </ErrorBoundary>
  );
}
