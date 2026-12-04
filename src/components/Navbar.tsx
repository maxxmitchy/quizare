import React, { useState } from 'react';
import { BriefcaseBusiness, LogOut, Menu, MessageCircle, X } from 'lucide-react';
import { BRAND_CONFIG } from '../config/brand';
import { useQuizare, type AppView } from '../services/QuizareContext';

function getShortDisplayName(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  const firstNonHonorific = parts.find((part) => !part.endsWith('.'));
  return firstNonHonorific || parts[0] || 'Account';
}

const PRIMARY_NAV_ITEMS: { id: AppView; label: string }[] = [
  { id: 'home', label: 'Today' },
  { id: 'learn', label: 'Learn' },
  { id: 'build', label: 'Build' },
  { id: 'community', label: 'Community' },
  { id: 'discover', label: 'Challenges' },
];

export const Navbar: React.FC = () => {
  const { activeView, navigate, currentUser, quizzes, setAuthModalOpen, signOutUser } = useQuizare();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [workspacesOpen, setWorkspacesOpen] = useState(false);

  // Keep the live challenge focused by hiding global navigation.
  if (activeView === 'live-arena') {
    return null;
  }

  const canReview = Boolean(currentUser && (
    currentUser.roles.some((role) => role === 'REVIEWER' || role === 'MODERATOR' || role === 'ADMIN') ||
    quizzes.some((quiz) => quiz.reviewerId === currentUser.uid || quiz.moderatorId === currentUser.uid)
  ));
  const canGovern = Boolean(currentUser?.roles.some((role) => role === 'REVIEWER' || role === 'MODERATOR' || role === 'ADMIN'));
  const workspaceItems: { id: AppView; label: string }[] = [
    ...(currentUser ? [{ id: 'create' as const, label: 'Contribute' }] : []),
    ...(canReview ? [{ id: 'review' as const, label: 'Quality & Review' }] : []),
    ...(currentUser ? [{ id: 'dashboard' as const, label: 'My Activity' }] : []),
    ...(canGovern ? [{ id: 'admin' as const, label: 'Governance' }] : []),
  ];

  const handleNav = (view: AppView) => {
    navigate(view);
    setMobileOpen(false);
    setWorkspacesOpen(false);
  };

  const isPrimaryActive = (view: AppView) => (
    activeView === view ||
    (view === 'discover' && (activeView === 'quiz-details' || activeView === 'results'))
  );

  return (
    <header className="sticky top-0 z-40 border-b border-neutral-200/80 bg-[#FAFAFB]/95 backdrop-blur-md dark:border-neutral-800/80 dark:bg-[#090A0D]/95">
      <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="shrink-0 whitespace-nowrap rounded font-display text-lg font-bold tracking-tight text-neutral-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-white"
          aria-label="Go to Today"
        >
          {BRAND_CONFIG.appName}
        </button>

        <nav aria-label="Primary navigation" className="hidden items-center gap-4 text-sm xl:flex xl:gap-6">
          {PRIMARY_NAV_ITEMS.map((item) => {
            const active = isPrimaryActive(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`whitespace-nowrap rounded py-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${active
                  ? 'text-[#172D29] underline decoration-[#172D29] decoration-2 underline-offset-8 dark:text-white dark:decoration-[#F3B76B]'
                  : 'text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white'
                }`}
              >
                {item.id === 'home' && !currentUser ? 'Home' : item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => handleNav('coach')}
            aria-current={activeView === 'coach' ? 'page' : undefined}
            className="hidden min-h-10 items-center gap-2 rounded-lg border border-[#172D29]/15 px-3 py-2 text-xs font-semibold text-[#172D29] transition hover:bg-[#172D29]/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B7834B] dark:border-white/15 dark:text-white dark:hover:bg-white/5 xl:inline-flex"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            Coach
          </button>

          {workspaceItems.length > 0 && (
            <div className="relative hidden xl:block">
              <button
                type="button"
                onClick={() => setWorkspacesOpen((open) => !open)}
                aria-expanded={workspacesOpen}
                aria-haspopup="menu"
                className="inline-flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-neutral-600 transition hover:bg-neutral-100 hover:text-neutral-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-neutral-300 dark:hover:bg-white/5 dark:hover:text-white"
              >
                <BriefcaseBusiness className="h-4 w-4" aria-hidden="true" />
                Workspaces
              </button>
              {workspacesOpen && (
                <div role="menu" aria-label="Specialist workspaces" className="absolute right-0 top-full z-50 mt-2 min-w-52 rounded-xl border border-neutral-200 bg-white p-2 shadow-xl dark:border-white/10 dark:bg-[#111713]">
                  {workspaceItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitem"
                      onClick={() => handleNav(item.id)}
                      className="flex min-h-10 w-full items-center rounded-lg px-3 text-left text-xs font-medium text-neutral-700 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-neutral-200 dark:hover:bg-white/5"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => currentUser ? handleNav('profile') : setAuthModalOpen(true)}
            className="hidden min-h-10 items-center justify-center rounded-lg bg-neutral-950 px-4 py-2 text-xs font-medium text-white transition hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 xl:inline-flex"
          >
            {currentUser ? getShortDisplayName(currentUser.displayName) : 'Sign in'}
          </button>

          {currentUser && (
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="hidden min-h-10 items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-100 dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-900 xl:inline-flex"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign out
            </button>
          )}

          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((open) => !open)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-neutral-200 text-neutral-700 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-900 xl:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-neutral-200 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-[#0F1116] xl:hidden">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {PRIMARY_NAV_ITEMS.map((item) => {
              const active = isPrimaryActive(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-11 items-center rounded-lg px-3 text-left text-sm font-medium ${active
                    ? 'bg-neutral-100 text-neutral-950 dark:bg-neutral-800 dark:text-white'
                    : 'text-neutral-600 hover:bg-neutral-50 dark:text-neutral-300 dark:hover:bg-neutral-900'
                  }`}
                >
                  {item.id === 'home' && !currentUser ? 'Home' : item.label}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => handleNav('coach')}
              className={`mt-1 flex min-h-11 items-center gap-2 rounded-lg px-3 text-left text-sm font-medium ${activeView === 'coach'
                ? 'bg-neutral-100 text-neutral-950 dark:bg-neutral-800 dark:text-white'
                : 'text-neutral-600 hover:bg-neutral-50 dark:text-neutral-300 dark:hover:bg-neutral-900'
              }`}
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              Coach
            </button>

            {workspaceItems.length > 0 && (
              <>
                <div className="mt-3 border-t border-neutral-200 pt-3 text-[10px] font-bold uppercase tracking-[0.14em] text-neutral-400 dark:border-neutral-800">
                  Workspaces
                </div>
                {workspaceItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNav(item.id)}
                    className={`flex min-h-10 items-center rounded-lg px-3 text-left text-xs font-medium ${activeView === item.id
                      ? 'bg-neutral-100 text-neutral-950 dark:bg-neutral-800 dark:text-white'
                      : 'text-neutral-600 hover:bg-neutral-50 dark:text-neutral-300 dark:hover:bg-neutral-900'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </>
            )}

            {currentUser && (
              <button
                type="button"
                onClick={() => { setMobileOpen(false); void signOutUser(); }}
                className="mt-2 flex min-h-11 items-center gap-2 rounded-lg px-3 text-left text-sm font-medium text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/30"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign out
              </button>
            )}
            <button
              type="button"
              onClick={() => { setMobileOpen(false); if (currentUser) navigate('profile'); else setAuthModalOpen(true); }}
              className="mt-2 flex min-h-11 items-center justify-center rounded-lg bg-neutral-950 px-4 text-sm font-medium text-white dark:bg-white dark:text-neutral-950"
            >
              {currentUser ? 'Profile · ' + currentUser.displayName : 'Sign in / Register'}
            </button>
          </nav>
        </div>
      )}
    </header>
  );
};
