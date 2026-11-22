import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { BRAND_CONFIG } from './config/brand';
import { QuizareProvider, useQuizare } from './services/QuizareContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { AuthModal } from './components/AuthModal';
import { DiscoveryView } from './components/DiscoveryView';
import { QuizDetailsView } from './components/QuizDetailsView';
import { LiveArenaView } from './components/LiveArenaView';
import { ResultsLeaderboardView } from './components/ResultsLeaderboardView';
import { CreatorWorkspace } from './components/CreatorWorkspace';
import { ReviewModerationView } from './components/ReviewModerationView';
import { DiscussionsView } from './components/DiscussionsView';
import { DashboardView } from './components/DashboardView';
import { AdminConsoleView } from './components/AdminConsoleView';

const QuizareShell: React.FC = () => {
  const { activeView, theme, toggleTheme, toastMessage, navigate } = useQuizare();

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFB] text-[#0F1115] dark:bg-[#090A0D] dark:text-[#F4F5F7]">
      <Navbar />

      <div className="flex-1">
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
              <span>Sandbox payment mode active</span>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => navigate('admin')}
                className="hover:text-neutral-900 dark:hover:text-white transition-colors"
              >
                Admin Console
              </button>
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
