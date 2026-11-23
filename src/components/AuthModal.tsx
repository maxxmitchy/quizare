import React, { useState } from 'react';
import { KeyRound, LogOut, Moon, Shield, Sun, UserCheck, X } from 'lucide-react';
import { useQuizare } from '../services/QuizareContext';
import { BRAND_CONFIG } from '../config/brand';

export const AuthModal: React.FC = () => {
  const {
    authModalOpen,
    setAuthModalOpen,
    currentUser,
    isFirebaseAuthenticated,
    users,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    requestPasswordReset,
    resendVerificationEmail,
    refreshEmailVerificationStatus,
    signOutUser,
    switchDemoPersona,
    theme,
    toggleTheme,
    navigate,
  } = useQuizare();

  const [mode, setMode] = useState<'signin' | 'register' | 'reset'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusInfo, setStatusInfo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!authModalOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusError(null);
    setStatusInfo(null);
    setSubmitting(true);
    try {
      if (mode === 'signin') {
        await signInWithEmail(email.trim(), password);
      } else if (mode === 'register') {
        if (name.trim().length < 2) {
          throw new Error('Please enter your full name (at least 2 characters).');
        }
        await registerWithEmail(name.trim(), email.trim(), password);
      } else {
        await requestPasswordReset(email.trim());
        setStatusInfo('Password reset link sent if an account matches that address.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('operation-not-allowed')) {
        setStatusError(
          'Email/Password sign-in is not yet enabled in Firebase Console. Use Google Sign-In below or select a Sandbox Persona for local evaluation.'
        );
      } else {
        setStatusError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setStatusError(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Google sign-in could not complete.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
    >
      <div className="relative w-full max-w-lg rounded-xl border border-neutral-200 bg-white p-6 shadow-xl dark:border-neutral-800 dark:bg-[#111318] max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 border-b border-neutral-200 pb-4 dark:border-neutral-800">
          <div>
            <h2 id="auth-modal-title" className="font-display text-lg font-semibold text-neutral-950 dark:text-white">
              {currentUser ? 'Account & Session' : `Sign in to ${BRAND_CONFIG.appName}`}
            </h2>
            <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
              Firebase Authentication · Role-based sandbox access
            </p>
          </div>
          <button
            type="button"
            aria-label="Close account modal"
            onClick={() => setAuthModalOpen(false)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Theme & Quick Admin Switch */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-4 dark:border-neutral-800">
          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center gap-2 rounded-lg border border-neutral-200 px-3 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-900"
          >
            {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            {theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
          </button>

          {currentUser?.roles.includes('ADMIN') && (
            <button
              type="button"
              onClick={() => {
                setAuthModalOpen(false);
                navigate('admin');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-2 text-xs font-medium text-neutral-800 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-900"
            >
              <Shield className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              Open Admin Console
            </button>
          )}
        </div>

        {currentUser && (
          <div className="mt-4 space-y-3 border-b border-neutral-200 pb-4 dark:border-neutral-800">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-neutral-950 dark:text-white">
                  {currentUser.displayName}
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  @{currentUser.handle} · {currentUser.roles.join(', ')}
                </p>
                <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                  {isFirebaseAuthenticated ? 'Connected via Firebase Auth' : 'Sandbox evaluation session'}
                </p>
                {isFirebaseAuthenticated && currentUser.email && (
                  <p className={`mt-1 text-[11px] ${currentUser.emailVerified ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                    {currentUser.emailVerified ? 'Email verified' : 'Email verification required for competitions'}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={signOutUser}
                className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-900"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
            {isFirebaseAuthenticated && currentUser && !currentUser.emailVerified && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={async () => {
                    setStatusError(null);
                    setSubmitting(true);
                    try {
                      await resendVerificationEmail();
                      setStatusInfo('Verification email sent. Open the link in your inbox.');
                    } catch (error) {
                      setStatusError(error instanceof Error ? error.message : 'Unable to send a verification email.');
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                  className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200"
                >
                  Resend verification email
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={async () => {
                    setStatusError(null);
                    setSubmitting(true);
                    try {
                      await refreshEmailVerificationStatus();
                    } catch (error) {
                      setStatusError(error instanceof Error ? error.message : 'Unable to refresh verification status.');
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                  className="rounded-lg border border-neutral-200 px-3 py-2.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 disabled:opacity-60 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-900"
                >
                  I've verified — refresh
                </button>
              </div>
            )}
          </div>
        )}

        {/* Sandbox Persona Switcher for testing Creator, Reviewer, Moderator, Admin roles */}
        <div className="mt-4 space-y-2 border-b border-neutral-200 pb-4 dark:border-neutral-800">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
              Sandbox Role Switcher (Local Testing)
            </span>
            <span className="text-[11px] text-neutral-500">No credentials required</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {users.slice(0, 4).map((u) => {
              const selected = currentUser?.uid === u.uid && !isFirebaseAuthenticated;
              return (
                <button
                  key={u.uid}
                  type="button"
                  onClick={() => switchDemoPersona(u.uid)}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors ${
                    selected
                      ? 'border-blue-600 bg-blue-50/60 dark:border-blue-500 dark:bg-blue-950/30'
                      : 'border-neutral-200 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-neutral-900 dark:text-neutral-100">
                      {u.displayName}
                    </p>
                    <p className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                      {u.roles.join(' · ')}
                    </p>
                  </div>
                  {selected && <UserCheck className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Firebase Authentication Controls */}
        <div className="mt-4 space-y-4">
          <button
            type="button"
            disabled={submitting}
            onClick={handleGoogle}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 py-2.5 text-sm font-medium text-neutral-900 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:hover:bg-neutral-800 disabled:opacity-60"
          >
            <KeyRound className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            Continue with Google (Firebase Auth)
          </button>

          <div className="flex items-center gap-1 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-900">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setStatusError(null);
              }}
              className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
                mode === 'signin'
                  ? 'bg-white text-neutral-950 shadow-xs dark:bg-neutral-800 dark:text-white'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setStatusError(null);
              }}
              className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
                mode === 'register'
                  ? 'bg-white text-neutral-950 shadow-xs dark:bg-neutral-800 dark:text-white'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              Register
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('reset');
                setStatusError(null);
              }}
              className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
                mode === 'reset'
                  ? 'bg-white text-neutral-950 shadow-xs dark:bg-neutral-800 dark:text-white'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              Recover
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            {mode === 'register' && (
              <div>
                <label htmlFor="auth-name" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Full Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Adaora Okafor"
                  className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-blue-600 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@domain.com"
                className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-blue-600 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
              />
            </div>

            {mode !== 'reset' && (
              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-blue-600 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                />
              </div>
            )}

            {statusError && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                {statusError}
              </p>
            )}

            {statusInfo && (
              <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
                {statusInfo}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 transition-colors disabled:opacity-60"
            >
              {submitting
                ? 'Processing...'
                : mode === 'signin'
                  ? 'Sign in with Email'
                  : mode === 'register'
                    ? 'Create Account'
                    : 'Send Recovery Email'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
