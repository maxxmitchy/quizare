import React from "react";
import { BrainCircuit, ShieldCheck } from "lucide-react";
import { useQuizare } from "../../services/QuizareContext";

export const CoachView: React.FC = () => {
  const { currentUser, setAuthModalOpen } = useQuizare();

  return (
    <main className="mx-auto w-full max-w-[920px] px-4 py-8 sm:px-6 sm:py-10">
      <header>
        <p className="type-eyebrow text-[#9A672F] dark:text-[#F3B76B]">UPSHIFT · COACH</p>
        <h1 className="mt-3 type-page-title text-[#172D29] dark:text-white">A thinking partner for your next move.</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-neutral-600 dark:text-neutral-400">
          Coach will help you ask better questions, make decisions, plan work and review evidence in the context of
          your actual goals and projects.
        </p>
      </header>
      <section className="mt-8 rounded-2xl border border-neutral-200 bg-white p-6 dark:border-white/10 dark:bg-[#111713] sm:p-8">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F3B76B]/20 text-[#8A592A] dark:text-[#F3B76B]">
          <BrainCircuit className="h-5 w-5" aria-hidden="true" />
        </div>
        <h2 className="mt-4 text-base font-semibold text-[#172D29] dark:text-white">
          {currentUser ? "Coach is being connected to your work." : "Sign in to prepare your workspace."}
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-600 dark:text-neutral-400">
          {currentUser
            ? "We are establishing the goal and project records first. Coach will then use only the context you are authorised to share, explain its recommendations and ask before changing your work. No placeholder chat or simulated AI responses will appear here."
            : "Your Coach experience will use your own authorised goals and projects. Sign in to begin setting up your workspace."}
        </p>
        <div className="mt-5 flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          Your work stays private. You approve consequential actions.
        </div>
        {!currentUser && <button type="button" onClick={() => setAuthModalOpen(true)} className="mt-6 min-h-11 rounded-xl bg-[#172D29] px-4 py-2.5 text-sm font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Sign in</button>}
      </section>
    </main>
  );
};
