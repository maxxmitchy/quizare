import React from 'react';

const Bar: React.FC<{ className: string }> = ({ className }) => (
  <span aria-hidden="true" className={`block animate-pulse rounded-md bg-neutral-200/80 dark:bg-neutral-800 ${className}`} />
);

export const QuizDetailsSkeleton: React.FC = () => (
  <main
    aria-label="Loading challenge details"
    aria-busy="true"
    role="status"
    className="mx-auto max-w-[1100px] space-y-5 bg-[var(--quizare-page-surface-light)] px-4 py-5 dark:bg-transparent sm:px-6 sm:py-7"
  >
    <span className="sr-only">Loading challenge details</span>
    <div className="flex min-h-8 items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2">
        <Bar className="h-3 w-20" />
        <Bar className="h-3 w-14" />
      </div>
      <Bar className="h-8 w-8 rounded-full sm:w-20 sm:rounded-lg" />
    </div>

    <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
      <div className="min-w-0 space-y-5">
        <div className="space-y-4 rounded-2xl border border-neutral-200/80 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-ink)] sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <Bar className="h-2.5 w-28" />
            <Bar className="h-5 w-20 rounded-full" />
          </div>
          <div className="space-y-2">
            <Bar className="h-7 w-4/5 sm:h-8" />
            <Bar className="h-7 w-2/5 sm:h-8" />
          </div>
          <div className="space-y-2">
            <Bar className="h-3 w-full" />
            <Bar className="h-3 w-5/6" />
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <Bar className="h-8 w-24 rounded-xl" />
            <Bar className="h-8 w-20 rounded-xl" />
            <Bar className="h-8 w-28 rounded-xl" />
          </div>
        </div>

        <div className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-ink)] sm:p-6">
          <div className="flex items-start gap-3">
            <Bar className="h-9 w-9 shrink-0 rounded-xl" />
            <div className="flex-1 space-y-2">
              <Bar className="h-4 w-40" />
              <Bar className="h-3 w-full max-w-lg" />
              <Bar className="h-3 w-4/5 max-w-md" />
            </div>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <Bar className="h-20 w-full rounded-xl" />
            <Bar className="h-20 w-full rounded-xl" />
          </div>
        </div>
      </div>

      <aside className="space-y-5">
        <div className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)] sm:p-5">
          <div className="flex items-center justify-between border-b border-neutral-100 pb-4 dark:border-neutral-800">
            <div className="space-y-2">
              <Bar className="h-3 w-16" />
              <Bar className="h-6 w-28" />
            </div>
            <div className="space-y-2 text-right">
              <Bar className="ml-auto h-3 w-16" />
              <Bar className="ml-auto h-5 w-12" />
            </div>
          </div>
          <Bar className="h-10 w-full rounded-xl" />
          <Bar className="h-11 w-full rounded-xl" />
          <Bar className="h-3 w-3/4" />
        </div>
        <div className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 sm:p-5">
          <Bar className="h-4 w-32" />
          <div className="mt-4 space-y-3">
            <Bar className="h-3 w-full" />
            <Bar className="h-3 w-5/6" />
            <Bar className="h-3 w-2/3" />
          </div>
        </div>
      </aside>
    </section>
  </main>
);
