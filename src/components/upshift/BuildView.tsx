import React from "react";
import { FileSearch, Layers3, MessageSquareText, ShieldCheck } from "lucide-react";
import { useQuizare } from "../../services/QuizareContext";

const stages = [
  { number: "01", title: "Opportunity", description: "Define a specific buyer, problem and outcome worth investigating.", icon: FileSearch },
  { number: "02", title: "Research", description: "Separate reliable findings from assumptions, gaps and counter-evidence.", icon: FileSearch },
  { number: "03", title: "Offer and proof", description: "Shape the scope, deliverables and a useful sample of your work.", icon: Layers3 },
  { number: "04", title: "Review and test", description: "Check the offer, test it yourself with real buyers and record what happens.", icon: MessageSquareText },
];

export const BuildView: React.FC = () => {
  const { currentUser, setAuthModalOpen, navigate } = useQuizare();

  return (
    <main className="mx-auto w-full max-w-[1180px] px-4 py-8 sm:px-6 sm:py-10">
      <header className="max-w-3xl">
        <p className="type-eyebrow text-[#9A672F] dark:text-[#F3B76B]">UPSHIFT · BUILD</p>
        <h1 className="mt-3 type-page-title text-[#172D29] dark:text-white">Turn an idea into work you can stand behind.</h1>
        <p className="mt-3 text-sm leading-6 text-neutral-600 dark:text-neutral-400">
          Build is where your opportunity, research, offer, sample work, reviews and real-world tests come together.
          Each piece stays connected to the decision or buyer problem it supports.
        </p>
      </header>

      {!currentUser ? (
        <section className="mt-8 rounded-2xl border border-neutral-200 bg-white p-6 dark:border-white/10 dark:bg-[#111713]">
          <ShieldCheck className="h-5 w-5 text-[#9A672F] dark:text-[#F3B76B]" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-[#172D29] dark:text-white">Your work is private by default</h2>
          <p className="mt-2 text-sm leading-6 text-neutral-600 dark:text-neutral-400">Sign in to create and manage your own opportunity workspace.</p>
          <button type="button" onClick={() => setAuthModalOpen(true)} className="mt-5 min-h-11 rounded-xl bg-[#172D29] px-4 py-2.5 text-sm font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Sign in</button>
        </section>
      ) : (
        <>
          <section className="mt-8 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-[#111713] sm:p-7">
            <div className="flex items-center justify-between gap-3">
              <div><p className="text-xs font-semibold text-[#8A592A] dark:text-[#F3B76B]">YOUR WORKSPACE</p><h2 className="mt-2 text-xl font-semibold text-[#172D29] dark:text-white">One connected journey</h2></div>
              <span className="rounded-full bg-neutral-100 px-3 py-1 text-[11px] font-medium text-neutral-600 dark:bg-white/10 dark:text-neutral-300">Not started</span>
            </div>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {stages.map((stage) => {
                const Icon = stage.icon;
                return (
                  <article key={stage.number} className="rounded-xl border border-neutral-200 p-4 dark:border-white/10">
                    <div className="flex items-center gap-2 text-[11px] font-semibold text-neutral-500 dark:text-neutral-400"><span className="font-mono">{stage.number}</span><Icon className="h-4 w-4" aria-hidden="true" /></div>
                    <h3 className="mt-3 text-sm font-semibold text-neutral-900 dark:text-white">{stage.title}</h3>
                    <p className="mt-1.5 text-xs leading-5 text-neutral-600 dark:text-neutral-400">{stage.description}</p>
                  </article>
                );
              })}
            </div>
          </section>
          <section className="mt-5 rounded-2xl border border-dashed border-neutral-300 p-5 dark:border-white/15 sm:p-6">
            <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">Your first opportunity has not been created yet.</h2>
            <p className="mt-2 max-w-3xl text-xs leading-5 text-neutral-600 dark:text-neutral-400">
              The next increment connects this workspace to your saved capability profile and goal. We are not showing
              sample projects or invented progress as though they belong to you.
            </p>
            <button type="button" onClick={() => navigate("home")} className="mt-4 inline-flex min-h-10 items-center rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold text-neutral-700 hover:bg-white dark:border-white/15 dark:text-neutral-200 dark:hover:bg-white/5">Back to Today</button>
          </section>
        </>
      )}
    </main>
  );
};
