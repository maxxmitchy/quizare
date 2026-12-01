import React from "react";
import { BookOpenCheck, Compass, LockKeyhole } from "lucide-react";
import { useQuizare } from "../../services/QuizareContext";

export const LearnView: React.FC = () => {
  const { currentUser, setAuthModalOpen, navigate } = useQuizare();

  return (
    <main className="mx-auto w-full max-w-[1180px] px-4 py-8 sm:px-6 sm:py-10">
      <header className="max-w-3xl">
        <p className="type-eyebrow text-[#9A672F] dark:text-[#F3B76B]">UPSHIFT · LEARN</p>
        <h1 className="mt-3 type-page-title text-[#172D29] dark:text-white">Learn what moves your work forward.</h1>
        <p className="mt-3 text-sm leading-6 text-neutral-600 dark:text-neutral-400">
          Learning should answer a real need in your journey. Lessons will connect to the decisions, skills and
          deliverables you are working on—not sit in a catalogue disconnected from your goals.
        </p>
      </header>

      {!currentUser ? (
        <section className="mt-8 rounded-2xl border border-neutral-200 bg-white p-6 dark:border-white/10 dark:bg-[#111713]">
          <LockKeyhole className="h-5 w-5 text-[#9A672F] dark:text-[#F3B76B]" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-[#172D29] dark:text-white">Sign in to build your learning path</h2>
          <p className="mt-2 text-sm leading-6 text-neutral-600 dark:text-neutral-400">Your learning recommendations will be connected to your goals and work.</p>
          <button type="button" onClick={() => setAuthModalOpen(true)} className="mt-5 min-h-11 rounded-xl bg-[#172D29] px-4 py-2.5 text-sm font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Sign in</button>
        </section>
      ) : (
        <section className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(260px,0.8fr)]">
          <div className="rounded-2xl border border-neutral-200 bg-white p-6 dark:border-white/10 dark:bg-[#111713] sm:p-7">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#8A592A] dark:text-[#F3B76B]"><BookOpenCheck className="h-4 w-4" /> YOUR LEARNING PATH</div>
            <h2 className="mt-4 text-xl font-semibold text-[#172D29] dark:text-white">Built around the work you choose to do.</h2>
            <p className="mt-3 max-w-xl text-sm leading-6 text-neutral-600 dark:text-neutral-400">
              Your first path will cover identifying credible capability, choosing a buyer problem, researching demand,
              defining a scoped offer, creating sample work and testing it responsibly.
            </p>
            <div className="mt-6 rounded-xl border border-dashed border-neutral-300 p-4 dark:border-white/15">
              <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">No lessons have been published to your path yet.</p>
              <p className="mt-1 text-xs leading-5 text-neutral-500 dark:text-neutral-400">We will show reviewed lessons here when they are ready and relevant to your current goal.</p>
            </div>
          </div>
          <aside className="rounded-2xl bg-[#F7F8F6] p-6 dark:bg-[#101411]">
            <Compass className="h-5 w-5 text-[#9A672F] dark:text-[#F3B76B]" aria-hidden="true" />
            <h2 className="mt-3 text-base font-semibold text-[#172D29] dark:text-white">Learning has a destination</h2>
            <p className="mt-2 text-sm leading-6 text-neutral-600 dark:text-neutral-400">Every lesson should end with an idea you can apply, a decision you can make or an action you can take.</p>
            <button type="button" onClick={() => navigate("build")} className="mt-5 inline-flex min-h-10 items-center rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold text-neutral-700 hover:bg-white dark:border-white/15 dark:text-neutral-200 dark:hover:bg-white/5">View Build workspace</button>
          </aside>
        </section>
      )}
    </main>
  );
};
