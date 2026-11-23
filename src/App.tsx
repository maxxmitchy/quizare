import React, { Suspense } from 'react';
import { Moon, Sun } from 'lucide-react';
import { BRAND_CONFIG } from './config/brand';
import { QuizareProvider, useQuizare } from './services/QuizareContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { AuthModal } from './components/AuthModal';
const DiscoveryView = React.lazy(() => import('./components/DiscoveryView').then((module) => ({ default: module.DiscoveryView })));
const QuizDetailsView = React.lazy(() => import('./components/QuizDetailsView').then((module) => ({ default: module.QuizDetailsView })));
const LiveArenaView = React.lazy(() => import('./components/LiveArenaView').then((module) => ({ default: module.LiveArenaView })));
const ResultsLeaderboardView = React.lazy(() => import('./components/ResultsLeaderboardView').then((module) => ({ default: module.ResultsLeaderboardView })));
const CreatorWorkspace = React.lazy(() => import('./components/CreatorWorkspace').then((module) => ({ default: module.CreatorWorkspace })));
const ReviewModerationView = React.lazy(() => import('./components/ReviewModerationView').then((module) => ({ default: module.ReviewModerationView })));
const DiscussionsView = React.lazy(() => import('./components/DiscussionsView').then((module) => ({ default: module.DiscussionsView })));
const DashboardView = React.lazy(() => import('./components/DashboardView').then((module) => ({ default: module.DashboardView })));
const AdminConsoleView = React.lazy(() => import('./components/AdminConsoleView').then((module) => ({ default: module.AdminConsoleView })));

const QuizareShell: React.FC = () => {
  const { activeView, theme, toggleTheme, toastMessage, navigate, currentUser, isFirebaseAuthenticated } = useQuizare();

  return (
    <div className="min-h-screen flex w-full min-w-0 flex-col overflow-x-clip bg-[#FAFAFB] text-[#0F1115] dark:bg-[#090A0D] dark:text-[#F4F5F7]">
      <Navbar />

      <Suspense fallback={<div className="flex min-h-[55vh] flex-1 items-center justify-center text-sm text-neutral-500 dark:text-neutral-400"><span className="inline-flex items-center gap-3"><span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" />Loading your arena…</span></div>}>
        <div className="min-w-0 w-full flex-1">
          {activeView === 'discover' && <DiscoveryView />}
          {activeView === 'quiz-details' && <QuizDetailsView />}
          {activeView === 'live-arena' && <LiveArenaView />}
          {activeView === 'results' && <ResultsLeaderboardView />}
          {activeView === 'create' && <CreatorWorkspace />}
          {activeView === 'review' && <ReviewModerationView />}
          {activeView === 'discussions' && <DiscussionsView />}
          {activeView === 'dashboard' && <DashboardView />}
          {activeView === 'admin' && <AdminConsoleView />}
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
              {isFirebaseAuthenticated && currentUser && (currentUser.roles.includes('ADMIN') || currentUser.roles.includes('MODERATOR')) && (
                <button
                  type="button"
                  onClick={() => navigate('admin')}
                  className="hover:text-neutral-900 dark:hover:text-white transition-colors"
                >
                  {currentUser.roles.includes('ADMIN') ? 'Admin Console' : 'Moderator Workspace'}
                </button>
              )}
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
