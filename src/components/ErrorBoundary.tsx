import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(_error: Error): State {
    return {
      hasError: true,
      errorMessage: 'Something went wrong while loading this part of QUIZARE. Reload the application to try again.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('QUIZARE ErrorBoundary caught:', error, info);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[var(--quizare-error-surface-light)] dark:bg-[var(--quizare-page-surface-dark)] p-6">
          <div className="max-w-md w-full rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[var(--quizare-surface-deep)] p-6 space-y-4">
            <div className="flex items-center gap-3 text-red-600 dark:text-red-400">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h2 className="font-display text-lg font-semibold text-neutral-900 dark:text-neutral-100">
                Something went wrong
              </h2>
            </div>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-neutral-900 text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Reload QUIZARE
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
