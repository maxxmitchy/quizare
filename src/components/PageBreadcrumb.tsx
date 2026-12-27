import React from "react";
import { ChevronLeft } from "lucide-react";

type PageBreadcrumbProps = {
  label: string;
  mobileLabel?: string;
  onBack: () => void;
  trailing?: React.ReactNode;
  tone?: "light" | "dark";
  className?: string;
};

export const PageBreadcrumb: React.FC<PageBreadcrumbProps> = ({
  label,
  mobileLabel,
  onBack,
  trailing,
  tone = "light",
  className = "",
}) => {
  const isDark = tone === "dark";

  return (
    <nav aria-label="Breadcrumb" className={`flex min-w-0 items-center justify-between gap-2 ${className}`}>
      <button
        type="button"
        onClick={onBack}
        aria-label={`Back to ${label}`}
        className={`group inline-flex min-h-11 min-w-0 items-center gap-1.5 rounded-full py-1 pr-2 text-[10px] font-semibold leading-4 tracking-[0.01em] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--quizare-accent-strong)]/50 sm:gap-2 sm:text-[11px] ${
          isDark
            ? "text-white/65 hover:bg-white/[0.07] hover:text-white"
            : "text-neutral-600 hover:bg-[var(--quizare-brand-soft)] hover:text-[var(--quizare-brand-ink)] dark:text-neutral-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
        }`}
      >
        <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border transition ${
          isDark
            ? "border-white/15 bg-white/[0.04] text-white/70 group-hover:border-white/25 group-hover:text-white"
            : "border-neutral-200 bg-white text-neutral-500 shadow-sm group-hover:border-[var(--quizare-accent-strong)]/40 group-hover:bg-[var(--quizare-brand-soft)] group-hover:text-[var(--quizare-brand-ink)] dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] dark:text-neutral-400 dark:group-hover:text-white"
        }`}>
          <ChevronLeft aria-hidden="true" className="h-3.5 w-3.5" />
        </span>
        <span className="hidden min-w-0 truncate whitespace-nowrap sm:inline">{label}</span>
        <span className="min-w-0 truncate whitespace-nowrap sm:hidden">{mobileLabel ?? label}</span>
      </button>
      {trailing ? <div className="flex min-w-0 shrink-0 items-center gap-1.5">{trailing}</div> : null}
    </nav>
  );
};
