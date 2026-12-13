import React, { useEffect, useRef, useState } from 'react';
import { KeyRound, LogOut, Moon, Shield, Sun, X } from 'lucide-react';
import { useQuizare } from '../services/QuizareContext';
import { BRAND_CONFIG } from '../config/brand';

export const AuthModal: React.FC = () => {
  const {
    authModalOpen,
    setAuthModalOpen,
    currentUser,
    isFirebaseAuthenticated,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    requestPasswordReset,
    resendVerificationEmail,
    refreshEmailVerificationStatus,
    signOutUser,
    theme,
    toggleTheme,
    navigate,
  } = useQuizare();

  const [mode, setMode] = useState<'signin' | 'register' | 'reset'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusInfo, setStatusInfo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!authModalOpen) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    const getFocusable = () => Array.from(dialog?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex=\"-1\"])'
    ) ?? []).filter((element) => element.offsetParent !== null);
    getFocusable()[0]?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setAuthModalOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = getFocusable();
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previousFocus?.focus();
    };
  }, [authModalOpen, setAuthModalOpen]);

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
        const compactPhone = phoneNumber.trim().replace(/[\s().-]/g, '');
        const digits = compactPhone.replace(/^\+/, '');
        const validNigerianMobile = /^0[789][01]\d{8}$/.test(digits)
          || /^(?:234)?[789][01]\d{8}$/.test(digits);
        if (!validNigerianMobile) {
          throw new Error('Enter a valid Nigerian mobile number, e.g. 08012345678 or +2348012345678.');
        }
        await registerWithEmail(name.trim(), email.trim(), password, phoneNumber);
      } else {
        await requestPasswordReset(email.trim());
        setStatusInfo('Password reset link sent if an account matches that address.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const code = typeof err === 'object' && err !== null && 'code' in err ? String(err.code) : '';
      if (code === 'auth/user-disabled' || msg.includes('auth/user-disabled')) {
        setStatusError('This account is currently suspended or disabled. Contact QUIZARE support for assistance.');
      } else if (msg.includes('operation-not-allowed')) {
        setStatusError(
          'Email sign-in is temporarily unavailable. Please use Google sign-in or try again later.'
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
      const code = typeof err === 'object' && err !== null && 'code' in err ? String(err.code) : '';
      setStatusError(code === 'auth/user-disabled'
        ? 'This account is currently suspended or disabled. Contact QUIZARE support for assistance.'
        : err instanceof Error ? err.message : 'Google sign-in could not complete.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
    >
      <div className="relative w-full max-w-md rounded-xl border border-neutral-200 bg-white p-4 shadow-xl sm:p-6 dark:border-neutral-800 dark:bg-[#111318] max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 border-b border-neutral-200 pb-4 dark:border-neutral-800">
          <div>
            <h2 id="auth-modal-title" className="font-display text-lg font-semibold text-neutral-950 dark:text-white">
              {currentUser ? 'Account & Session' : `Sign in to ${BRAND_CONFIG.appName}`}
            </h2>
            <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
              Secure account access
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

        {/* Account appearance preferences */}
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
                  Secure account connection active
                </p>
                {isFirebaseAuthenticated && currentUser.email && (
                  <p className={`mt-1 text-xs ${currentUser.emailVerified ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                    {currentUser.emailVerified ? 'Email verified' : 'Verify your email to participate in challenges'}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setAuthModalOpen(false);
                  navigate('dashboard');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-900"
              >
                Open Dashboard
              </button>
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

        {!currentUser && (
          <>
            {/* Secure account access controls */}
            <div className="mt-4 space-y-4">
          <button
            type="button"
            disabled={submitting}
            onClick={handleGoogle}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 py-2.5 text-sm font-medium text-neutral-900 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:hover:bg-neutral-800 disabled:opacity-60"
          >
            <KeyRound className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            Continue with Google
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
                  autoComplete="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Adaora Okafor"
                  className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-blue-600 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                />
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label htmlFor="auth-phone" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Phone Number
                </label>
                <input
                  id="auth-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  required
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="08012345678 or +2348012345678"
                  className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-blue-600 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                />
                <p className="mt-1 text-[11px] text-neutral-500">Use a Nigerian mobile number. It will be saved to your account profile.</p>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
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
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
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
          </>
        )}
      </div>
    </div>
  );
};
