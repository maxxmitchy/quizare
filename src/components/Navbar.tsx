import React, { useEffect, useRef, useState } from 'react';
import { LogOut, Menu, X } from 'lucide-react';
import { BRAND_CONFIG } from '../config/brand';
import { useQuizare, type AppView } from '../services/QuizareContext';
import { canAccessGovernanceWorkspace } from '../domain/view-access';

function getShortDisplayName(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  const firstNonHonorific = parts.find((part) => !part.endsWith('.'));
  return firstNonHonorific || parts[0] || 'Account';
}

const NAV_ITEMS: { id: AppView; label: string; description?: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'discover', label: 'Discover' },
  { id: 'results', label: 'Results' },
  { id: 'create', label: 'Create a challenge', description: 'Build and manage quizzes.' },
  { id: 'review', label: 'Review challenges', description: 'Review questions and entries.' },
  { id: 'dashboard', label: 'My dashboard' },
  { id: 'learn-studio', label: 'Learn Studio', description: 'Create courses and lessons.' },
  { id: 'admin', label: 'Admin & governance', description: 'Platform controls and oversight.' },
];

export const Navbar: React.FC = () => {
  const { activeView, navigate, currentUser, quizzes, setAuthModalOpen, signOutUser } = useQuizare();
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!mobileOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [mobileOpen]);

  // Keep the live challenge focused by hiding global navigation
  if (activeView === 'live-arena') {
    return null;
  }

  const canReview = Boolean(currentUser?.emailVerified && (
    canAccessGovernanceWorkspace(currentUser.roles) ||
    quizzes.some((quiz) => quiz.reviewerId === currentUser.uid || quiz.moderatorId === currentUser.uid)
  ));
  const canGovern = Boolean(currentUser?.emailVerified && canAccessGovernanceWorkspace(currentUser.roles));
  const visibleNavItems = NAV_ITEMS.filter((item) => {
    if (item.id === 'create') return Boolean(currentUser);
    if (item.id === 'review') return canReview;
    if (item.id === 'dashboard') return Boolean(currentUser);
    if (item.id === 'admin') return canGovern;
    if (item.id === 'learn-studio') return Boolean(currentUser?.emailVerified && currentUser.roles.includes('ADMIN'));
    return true;
  });

  const primaryNavItems = visibleNavItems.filter((item) => ['home', 'discover', 'results', 'dashboard'].includes(item.id));
  const workspaceNavItems = visibleNavItems.filter((item) => ['create', 'learn-studio', 'review', 'admin'].includes(item.id));

  const handleNav = (view: AppView) => {
    if (mobileOpen) menuButtonRef.current?.focus();
    navigate(view);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-neutral-200/80 bg-[#FAFAFB]/90 backdrop-blur-md dark:border-neutral-800/80 dark:bg-[#090A0D]/90">
      <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-5 px-4 py-3.5 sm:px-6">
        {/* Zone 1: Single-element Brand wordmark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="font-display text-lg font-bold tracking-tight text-neutral-950 dark:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
        >
          {BRAND_CONFIG.appName}
        </button>

        {/* Zone 2: 5 concise single-line text navigation links */}
        <nav aria-label="Primary navigation" className="hidden xl:flex items-center gap-4 text-sm xl:gap-6">
          {primaryNavItems.map((item) => {
            const isActive =
              activeView === item.id ||
              ((item.id === 'discover' && activeView === 'quiz-details') || (item.id === 'home' && activeView === 'home')) ||
              (item.id === 'dashboard' && activeView === 'admin');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`whitespace-nowrap shrink-0 py-1 font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded ${
                  isActive
                    ? 'text-[#172D29] dark:text-white underline decoration-[#172D29] dark:decoration-[#F3B76B] decoration-2 underline-offset-8'
                    : 'text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => currentUser ? navigate('profile') : setAuthModalOpen(true)}
            className="hidden xl:inline-flex items-center justify-center rounded-lg bg-neutral-950 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {currentUser ? getShortDisplayName(currentUser.displayName) : 'Sign in'}
          </button>

          {currentUser && (
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="hidden xl:inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-100 dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-900"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          )}

          <button
            type="button"
            ref={menuButtonRef}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((o) => !o)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-neutral-200 text-neutral-700 hover:bg-neutral-100 dark:border-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-900"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}<span className="hidden text-xs font-semibold xl:inline">Workspaces</span>
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-neutral-200 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-[#0F1116]">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1 xl:hidden">
            {primaryNavItems.map((item) => {
              const isActive = activeView === item.id || (item.id === 'discover' && activeView === 'quiz-details');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id)}
                  className={`flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium text-left ${
                    isActive
                      ? 'bg-neutral-100 text-neutral-950 dark:bg-neutral-800 dark:text-white'
                      : 'text-neutral-600 hover:bg-neutral-50 dark:text-neutral-300 dark:hover:bg-neutral-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            {workspaceNavItems.length > 0 && (
              <div className="mt-3 border-t border-neutral-200 pt-3 dark:border-neutral-800">
                <p className="mb-1 px-3 text-[10px] font-bold uppercase tracking-[0.14em] text-neutral-400">Create, manage and review</p>
                {workspaceNavItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNav(item.id)}
                    aria-label={item.label}
                    aria-describedby={item.description ? `mobile-workspace-${item.id}-description` : undefined}
                    aria-current={activeView === item.id ? 'page' : undefined}
                    className={`flex min-h-[44px] w-full flex-col items-start justify-center rounded-lg px-3 py-1.5 text-left ${activeView === item.id ? 'bg-neutral-100 text-neutral-950 dark:bg-neutral-800 dark:text-white' : 'text-neutral-600 hover:bg-neutral-50 dark:text-neutral-300 dark:hover:bg-neutral-900'}`}
                  >
                    <span className="text-sm font-semibold">{item.label}</span>
                    {item.description && <span id={`mobile-workspace-${item.id}-description`} className="text-[9px] leading-3 font-normal text-neutral-400">{item.description}</span>}
                  </button>
                ))}
              </div>
            )}
            {currentUser && (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  void signOutUser();
                }}
                className="mt-1 flex min-h-[44px] items-center gap-2 rounded-lg px-3 text-sm font-medium text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/30"
              >
                <LogOut className="h-4 w-4" />
                Sign out
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (currentUser) {
                  setMobileOpen(false);
                  navigate('profile');
                } else {
                  menuButtonRef.current?.focus();
                  setMobileOpen(false);
                  setAuthModalOpen(true);
                }
              }}
              className="mt-2 flex min-h-[44px] items-center justify-center rounded-lg bg-neutral-950 px-4 text-sm font-medium text-white dark:bg-white dark:text-neutral-950"
            >
              {currentUser ? `Profile · ${currentUser.displayName}` : 'Sign in / Register'}
            </button>
          </nav>
          <div className="hidden xl:block">
            <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.14em] text-neutral-400">Create, manage and review</p>
            {workspaceNavItems.length > 0 ? (
              <nav aria-label="Workspace navigation" className="grid gap-1 sm:grid-cols-2">
                {workspaceNavItems.map((item) => {
                  const isActive = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNav(item.id)}
                      aria-label={item.label}
                      aria-describedby={item.description ? `desktop-workspace-${item.id}-description` : undefined}
                      aria-current={isActive ? 'page' : undefined}
                      className={`flex min-h-14 flex-col items-start justify-center rounded-lg px-3 py-2 text-left transition-colors ${isActive ? 'bg-[#E8EEE8] text-[#172D29] dark:bg-white/10 dark:text-white' : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-white/5'}`}
                    >
                      <span className="text-xs font-semibold">{item.label}</span>
                      {item.description && <span id={`desktop-workspace-${item.id}-description`} className="mt-0.5 text-[10px] font-normal opacity-70">{item.description}</span>}
                    </button>
                  );
                })}
              </nav>
            ) : <p className="px-3 py-2 text-xs text-neutral-500">No additional workspaces are assigned to this account.</p>}
          </div>
        </div>
      )}
    </header>
  );
};
