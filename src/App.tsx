import React, { Suspense } from 'react';
import { Moon, Sun } from 'lucide-react';
import { BRAND_CONFIG } from './config/brand';
import { QuizareProvider, useQuizare } from './services/QuizareContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { MobileBreadcrumbs } from './components/MobileBreadcrumbs';
import { AuthModal } from './components/AuthModal';
import { canAccessProtectedView } from './domain/view-access';
const HomeView = React.lazy(() => import('./components/HomeView').then((module) => ({ default: module.HomeView })));
const PublicProfessionalProfileView = React.lazy(() => import('./components/upshift/PublicProfessionalProfileView').then((module) => ({ default: module.PublicProfessionalProfileView })));
const TodayView = React.lazy(() => import('./components/upshift/TodayView').then((module) => ({ default: module.TodayView })));
const LearnView = React.lazy(() => import('./components/upshift/LearnView').then((module) => ({ default: module.LearnView })));
const BuildView = React.lazy(() => import('./components/upshift/BuildView').then((module) => ({ default: module.BuildView })));
const CoachView = React.lazy(() => import('./components/upshift/CoachView').then((module) => ({ default: module.CoachView })));
const CommunityView = React.lazy(() => import('./components/upshift/CommunityView').then((module) => ({ default: module.CommunityView })));
const DiscoveryView = React.lazy(() => import('./components/DiscoveryView').then((module) => ({ default: module.DiscoveryView })));
const QuizDetailsView = React.lazy(() => import('./components/QuizDetailsView').then((module) => ({ default: module.QuizDetailsView })));
const LiveArenaView = React.lazy(() => import('./components/LiveArenaView').then((module) => ({ default: module.LiveArenaView })));
const ResultsLeaderboardView = React.lazy(() => import('./components/ResultsLeaderboardView').then((module) => ({ default: module.ResultsLeaderboardView })));
const CreatorWorkspace = React.lazy(() => import('./components/CreatorWorkspace').then((module) => ({ default: module.CreatorWorkspace })));
const ReviewModerationView = React.lazy(() => import('./components/ReviewModerationView').then((module) => ({ default: module.ReviewModerationView })));
const DashboardView = React.lazy(() => import('./components/DashboardView').then((module) => ({ default: module.DashboardView })));
const PlayerProfileView = React.lazy(() => import('./components/PlayerProfileView').then((module) => ({ default: module.PlayerProfileView })));
const AdminConsoleView = React.lazy(() => import('./components/AdminConsoleView').then((module) => ({ default: module.AdminConsoleView })));

const QuizareShell: React.FC = () => {
  const { activeView, theme, toggleTheme, toastMessage, authReady, isFirebaseAuthenticated, currentUser, quizzes, registrations, selectedQuizId, setAuthModalOpen, navigate } = useQuizare();

  const protectedViews = ['create', 'review', 'dashboard', 'profile', 'admin', 'live-arena'] as const;
  const isProtectedView = (protectedViews as readonly string[]).includes(activeView);
  const phoneCompletionRequired = activeView !== 'public-profile' && authReady && isFirebaseAuthenticated && Boolean(currentUser) && !currentUser?.phoneNumber;
  const access = isProtectedView && authReady
    ? canAccessProtectedView(activeView as (typeof protectedViews)[number], {
        authenticated: isFirebaseAuthenticated,
        emailVerified: Boolean(currentUser?.emailVerified),
        uid: currentUser?.uid ?? null,
        roles: currentUser?.roles ?? [],
        quizzes,
      })
    : null;
  const isAdminPreview = activeView === 'live-arena' && Boolean(
    currentUser?.roles.includes('ADMIN') && quizzes.some((quiz) => quiz.id === selectedQuizId),
  );
  const hasLiveRegistration = activeView !== 'live-arena' || isAdminPreview || registrations.some(
    (registration) => registration.quizId === selectedQuizId && registration.userId === currentUser?.uid,
  );
  const accessReason = access?.allowed === false ? access.reason : null;
  const blockedView = isProtectedView && (!authReady || access?.allowed !== true || !hasLiveRegistration);

  return (
    <div className="min-h-screen flex w-full min-w-0 flex-col overflow-x-clip bg-[#FAFAFB] text-[#0F1115] dark:bg-[#090A0D] dark:text-[#F4F5F7]">
      <Navbar />
      <MobileBreadcrumbs activeView={activeView} selectedQuizId={selectedQuizId} quizzes={quizzes} navigate={navigate} />

      <Suspense fallback={<div className="flex min-h-[55vh] flex-1 items-center justify-center text-sm text-neutral-500 dark:text-neutral-400"><span className="inline-flex items-center gap-3"><span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" />Loading QUIZARE…</span></div>}>
        <div className="min-w-0 w-full flex-1">
          {phoneCompletionRequired ? (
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
                    <button type="button" onClick={() => setAuthModalOpen(true)} className="rounded-xl bg-[#172D29] px-5 py-3 text-xs font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">
                      {isFirebaseAuthenticated ? 'Verify email' : 'Sign in'}
                    </button>
                  )}
                  <button type="button" onClick={() => navigate('discover')} className="rounded-xl border border-neutral-200 px-5 py-3 text-xs font-semibold text-neutral-700 dark:border-white/15 dark:text-neutral-200">
                    Browse challenges
                  </button>
                </div>
              </main>
            )
          ) : (
            <>
          {activeView === 'home' && (!authReady
            ? <main role="status" aria-live="polite" className="mx-auto flex min-h-[55vh] w-full max-w-[720px] items-center justify-center px-5 py-10"><span className="inline-flex items-center gap-3 text-sm text-neutral-500 dark:text-neutral-400"><span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden="true" />Restoring your session…</span></main>
            : currentUser ? <TodayView /> : <HomeView />
          )}
          {activeView === 'public-profile' && <PublicProfessionalProfileView handle={selectedQuizId} />}
          {activeView === 'learn' && <LearnView />}
          {activeView === 'build' && <BuildView />}
          {activeView === 'coach' && <CoachView />}
          {activeView === 'community' && <CommunityView />}
          {activeView === 'discover' && <DiscoveryView />}
          {activeView === 'quiz-details' && <QuizDetailsView />}
          {activeView === 'live-arena' && <LiveArenaView />}
          {activeView === 'results' && <ResultsLeaderboardView />}
          {activeView === 'create' && <CreatorWorkspace />}
          {activeView === 'review' && <ReviewModerationView />}
          {activeView === 'dashboard' && <DashboardView />}
          {activeView === 'profile' && <PlayerProfileView />}
          {activeView === 'admin' && <AdminConsoleView />}
            </>
          )}
        </div>
      </Suspense>

      {activeView !== 'live-arena' && (
        <footer className="border-t border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#090A0D]">
          <div className="mx-auto flex max-w-[1200px] flex-col sm:flex-row items-start sm:items-center justify-between gap-4 px-4 py-6 sm:px-6 text-xs text-neutral-500 dark:text-neutral-400">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-display font-semibold text-neutral-900 dark:text-white">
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
