import React, { useEffect, useRef, useState } from 'react';
import { LogOut, Menu, X } from 'lucide-react';
import { BRAND_CONFIG } from '../config/brand';
import { useQuizare, type AppView } from '../services/QuizareContext';
import { canAccessProtectedView } from '../domain/view-access';
import { QuizareLogoMark } from './QuizareLogoMark';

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
  { id: 'learn', label: 'Learn' },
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

  const accessActor = {
    authenticated: Boolean(currentUser),
    emailVerified: Boolean(currentUser?.emailVerified),
    uid: currentUser?.uid ?? null,
    roles: currentUser?.roles ?? [],
    quizzes,
  };
  const canAccess = (view: 'create' | 'review' | 'admin' | 'learn-studio') =>
    canAccessProtectedView(view, accessActor).allowed;
  const visibleNavItems = NAV_ITEMS.filter((item) => {
    if (item.id === 'create') return canAccess('create');
    if (item.id === 'review') return canAccess('review');
    if (item.id === 'dashboard') return Boolean(currentUser);
    if (item.id === 'admin') return canAccess('admin');
    if (item.id === 'learn-studio') return canAccess('learn-studio');
    return true;
  });

  const primaryNavItems = visibleNavItems.filter((item) => ['home', 'discover', 'results', 'dashboard', 'learn'].includes(item.id));
  const workspaceNavItems = visibleNavItems.filter((item) => ['create', 'learn-studio', 'review', 'admin'].includes(item.id));

  const handleNav = (view: AppView) => {
    if (mobileOpen) menuButtonRef.current?.focus();
    navigate(view);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 ui-nav-header border-b">
      <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-5 px-4 py-3 sm:px-6">
        {/* Zone 1: Brand mark & wordmark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight ui-nav-wordmark whitespace-nowrap shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--quizare-accent-strong)]/60"
        >
          <QuizareLogoMark className="h-7 w-7 shrink-0" />
          <span>{BRAND_CONFIG.appName}</span>
        </button>

        {/* Zone 2: 5 concise single-line text navigation links */}
        <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-4 text-sm xl:gap-6">
          {primaryNavItems.map((item) => {
            const isActive =
              activeView === item.id ||
              ((item.id === 'discover' && (activeView === 'quiz-details' || activeView === 'quiz-learn')) || (item.id === 'home' && activeView === 'home')) ||
              (item.id === 'dashboard' && activeView === 'admin');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`whitespace-nowrap shrink-0 py-1 font-medium transition-colors duration-150 rounded ${
                  isActive
                    ? 'ui-nav-link-active underline decoration-2 underline-offset-8'
                    : 'ui-nav-link'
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
            className="hidden lg:inline-flex items-center justify-center ui-nav-primary-action rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            {currentUser ? getShortDisplayName(currentUser.displayName) : 'Sign in'}
          </button>

          {currentUser && (
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="hidden lg:inline-flex items-center gap-1.5 ui-nav-secondary-action rounded-lg border px-3 py-2 text-xs font-medium"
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
            className="ui-nav-menu-button inline-flex h-11 w-11 shrink-0 items-center justify-center whitespace-nowrap rounded-lg border lg:h-9 lg:w-auto lg:gap-2 lg:px-3.5"
          >
            {mobileOpen ? <X className="h-4 w-4 lg:h-4 lg:w-4" /> : <Menu className="h-4 w-4 lg:h-4 lg:w-4" />}
            <span className="hidden text-xs font-semibold lg:inline">Workspaces</span>
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="ui-nav-menu-panel border-t px-4 py-3">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1 lg:hidden">
            {primaryNavItems.map((item) => {
              const isActive = activeView === item.id || (item.id === 'discover' && (activeView === 'quiz-details' || activeView === 'quiz-learn'));
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id)}
                  className={`flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium text-left ${
                    isActive
                      ? 'ui-nav-item-active'
                      : 'ui-nav-item'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            {workspaceNavItems.length > 0 && (
              <div className="mt-3 border-t ui-divider pt-3">
                <p className="mb-1 px-3 text-[10px] font-bold uppercase tracking-[0.14em] ui-nav-meta">Create, manage and review</p>
                {workspaceNavItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNav(item.id)}
                    aria-label={item.label}
                    aria-describedby={item.description ? `mobile-workspace-${item.id}-description` : undefined}
                    aria-current={activeView === item.id ? 'page' : undefined}
                    className={`flex min-h-[44px] w-full flex-col items-start justify-center rounded-lg px-3 py-1.5 text-left ${activeView === item.id ? 'ui-nav-item-active' : 'ui-nav-item'}`}
                  >
                    <span className="text-sm font-semibold">{item.label}</span>
                    {item.description && <span id={`mobile-workspace-${item.id}-description`} className="text-[10px] leading-4 font-normal ui-nav-meta">{item.description}</span>}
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
                className="mt-1 flex min-h-[44px] items-center gap-2 rounded-lg px-3 text-sm font-medium ui-nav-danger"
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
              className="mt-2 flex min-h-[44px] items-center justify-center rounded-lg ui-nav-primary-action px-4 text-sm font-semibold"
            >
              {currentUser ? `Profile · ${currentUser.displayName}` : 'Sign in / Register'}
            </button>
          </nav>
          <div className="hidden lg:block">
            <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.14em] ui-nav-meta">Create, manage and review</p>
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
                      className={`flex min-h-14 flex-col items-start justify-center rounded-lg px-3 py-2 text-left transition-colors ${isActive ? 'ui-nav-item-active' : 'ui-nav-item'}`}
                    >
                      <span className="text-xs font-semibold">{item.label}</span>
                      {item.description && <span id={`desktop-workspace-${item.id}-description`} className="mt-0.5 text-[10px] font-normal opacity-70">{item.description}</span>}
                    </button>
                  );
                })}
              </nav>
            ) : <p className="px-3 py-2 text-xs ui-nav-meta">No additional workspaces are assigned to this account.</p>}
          </div>
        </div>
      )}
    </header>
  );
};
