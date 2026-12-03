import React from "react";
import { ChevronRight, Home } from "lucide-react";
import type { Quiz } from "../types/domain";
import type { AppView } from "../services/QuizareContext";

type Props = {
  activeView: AppView;
  selectedQuizId: string;
  quizzes: Quiz[];
  navigate: (view: AppView, quizId?: string) => void;
};

type Crumb = { label: string; view: AppView; quizId?: string; current?: boolean };

const viewLabel: Partial<Record<AppView, string>> = {
  home: "Today",
  "public-profile": "Professional profile",
  learn: "Learn",
  build: "Build",
  coach: "Coach",
  discover: "Challenges",
  "quiz-details": "Challenge details",
  results: "Results",
  create: "Contribute",
  review: "Quality & Review",
  dashboard: "My Activity",
  profile: "Profile",
  admin: "Governance",
};

export const MobileBreadcrumbs: React.FC<Props> = ({
  activeView,
  selectedQuizId,
  quizzes,
  navigate,
}) => {
  if (activeView === "live-arena") return null;

  const selectedQuiz = quizzes.find((quiz) => quiz.id === selectedQuizId);
  const challengeLabel = selectedQuiz?.title?.trim() || "Challenge details";
  const crumbs: Crumb[] = [{ label: "Today", view: "home" }];

  if (activeView === "quiz-details") {
    crumbs.push({ label: "Challenges", view: "discover" });
    crumbs.push({ label: challengeLabel, view: "quiz-details", quizId: selectedQuizId, current: true });
  } else if (activeView === "results") {
    crumbs.push({ label: "Challenges", view: "discover" });
    crumbs.push({ label: challengeLabel, view: "quiz-details", quizId: selectedQuizId });
    crumbs.push({ label: "Results", view: "results", quizId: selectedQuizId, current: true });
  } else if (activeView !== "home") {
    const label = viewLabel[activeView];
    if (label) crumbs.push({ label, view: activeView, current: true });
  } else {
    crumbs[0]!.current = true;
  }

  return (
    <nav
      aria-label="Breadcrumb"
      className="mx-auto flex min-h-10 w-full max-w-[1360px] items-center gap-1 overflow-x-auto px-4 py-1 text-[11px] sm:px-6 xl:hidden"
    >
      {crumbs.map((crumb, index) => (
        <React.Fragment key={`${crumb.view}-${index}`}>
          {index > 0 && <ChevronRight className="h-3 w-3 shrink-0 text-neutral-400" aria-hidden="true" />}
          {crumb.current ? (
            <span
              aria-current="page"
              className="max-w-[58vw] shrink-0 truncate font-semibold text-neutral-800 dark:text-neutral-100"
            >
              {index === 0 && <Home className="mr-1 inline h-3 w-3 -translate-y-px" aria-hidden="true" />}
              {crumb.label}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => navigate(crumb.view, crumb.quizId)}
              className="inline-flex min-h-8 shrink-0 items-center rounded-md px-1 font-medium text-neutral-500 transition-colors hover:text-neutral-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B7834B] dark:text-neutral-400 dark:hover:text-white"
            >
              {index === 0 && <Home className="mr-1 h-3 w-3" aria-hidden="true" />}
              {crumb.label}
            </button>
          )}
        </React.Fragment>
      ))}
    </nav>
  );
};
