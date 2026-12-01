import React from "react";
import { ArrowRight, Compass, Layers3, Lightbulb, ShieldCheck } from "lucide-react";
import { useQuizare } from "../../services/QuizareContext";

export const TodayView: React.FC = () => {
  const { currentUser, navigate } = useQuizare();
  const firstName = currentUser?.displayName.trim().split(/\s+/)[0] || "there";

  return (
    <main className="mx-auto w-full max-w-[1180px] px-4 py-8 sm:px-6 sm:py-10">
      <header className="max-w-3xl">
        <p className="type-eyebrow text-[#9A672F] dark:text-[#F3B76B]">UPSHIFT · TODAY</p>
        <h1 className="mt-3 text-2xl font-semibold leading-tight tracking-tight text-[#172D29] dark:text-white sm:text-[30px]">
          Good to have you here, {firstName}.
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-neutral-600 dark:text-neutral-400">
          Turn what you already know and can do into useful work. We’ll help you investigate an opportunity,
          shape a clear offer, create proof and learn from real feedback.
        </p>
      </header>

      <section className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(280px,0.85fr)]">
        <div className="rounded-2xl border border-[#172D29]/10 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#111713] sm:p-7">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#8A592A] dark:text-[#F3B76B]">
            <Compass className="h-4 w-4" aria-hidden="true" />
            YOUR FIRST MOVE
          </div>
          <h2 className="mt-4 max-w-xl text-xl font-semibold leading-snug text-[#172D29] dark:text-white sm:text-2xl">
            Start with the experience you already have.
          </h2>
          <p className="mt-3 max-w-xl text-sm leading-6 text-neutral-600 dark:text-neutral-400">
            Your first goal is not to build a business plan or generate content. It is to identify a problem
            you can credibly help someone solve, then find out whether that problem matters to them.
          </p>
          <button
            type="button"
            onClick={() => navigate("build")}
            className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#172D29] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#294A41] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B7834B] focus-visible:ring-offset-2 dark:bg-[#F3B76B] dark:text-[#172D29] dark:hover:bg-[#F8C987]"
          >
            Open your workspace
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <aside className="rounded-2xl border border-neutral-200 bg-[#F7F8F6] p-5 dark:border-white/10 dark:bg-[#101411] sm:p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#172D29] dark:text-white">
            <ShieldCheck className="h-4 w-4 text-[#9A672F] dark:text-[#F3B76B]" aria-hidden="true" />
            Your work stays yours
          </div>
          <p className="mt-3 text-sm leading-6 text-neutral-600 dark:text-neutral-400">
            AI suggestions are drafts, not facts. Your work remains private by default, and you decide what to
            approve, test or share.
          </p>
          <div className="mt-5 border-t border-neutral-200 pt-4 dark:border-white/10">
            <p className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">What we are building towards</p>
            <ul className="mt-3 space-y-3 text-xs leading-5 text-neutral-600 dark:text-neutral-400">
              <li className="flex items-start gap-2"><span className="mt-1 h-1.5 w-1.5 rounded-full bg-[#B7834B]" />A clear opportunity and buyer problem</li>
              <li className="flex items-start gap-2"><span className="mt-1 h-1.5 w-1.5 rounded-full bg-[#B7834B]" />A credible offer and useful sample work</li>
              <li className="flex items-start gap-2"><span className="mt-1 h-1.5 w-1.5 rounded-full bg-[#B7834B]" />A real-world test and evidence-led next step</li>
            </ul>
          </div>
        </aside>
      </section>

      <section className="mt-6 rounded-2xl border border-dashed border-neutral-300 bg-white/70 p-5 dark:border-white/15 dark:bg-white/[0.02] sm:p-6">
        <div className="flex items-start gap-3">
          <Layers3 className="mt-0.5 h-5 w-5 shrink-0 text-neutral-500" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">Your advancement record starts here</h2>
            <p className="mt-1.5 max-w-3xl text-xs leading-5 text-neutral-600 dark:text-neutral-400">
              You have not created an UPSHIFT goal yet. We are connecting this workspace to your saved capability,
              goal and project records next. No progress or results will be shown until they are backed by your work.
            </p>
          </div>
        </div>
      </section>

      <div className="mt-6 flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-500">
        <Lightbulb className="h-4 w-4" aria-hidden="true" />
        A useful next step is better than a long list of tasks.
      </div>
    </main>
  );
};
