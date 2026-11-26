import type { AppView } from "../services/QuizareContext";

export interface RouteLocation {
  view: AppView;
  quizId: string;
}

const STATIC_ROUTES: Record<string, AppView> = {
  "/": "home",
  "/discover": "discover",
  "/creator": "create",
  "/review": "review",
  "/dashboard": "dashboard",
  "/profile": "profile",
  "/admin": "admin",
};

export function resolveRoute(pathname: string): RouteLocation {
  const path = pathname.replace(/\\/+$/, "") || "/";
  const quizMatch = path.match(/^\\/quizzes\\/([^/]+)(?:\\/(live|results))?$/);
  if (quizMatch) {
    let quizId = "";
    try { quizId = decodeURIComponent(quizMatch[1]); } catch { return { view: "home", quizId: "" }; }
    if (!quizId) return { view: "home", quizId: "" };
    return { view: quizMatch[2] === "live" ? "live-arena" : quizMatch[2] === "results" ? "results" : "quiz-details", quizId };
  }
  return { view: STATIC_ROUTES[path] ?? "home", quizId: "" };
}

export function buildRoute(view: AppView, quizId = ""): string {
  switch (view) {
    case "home": return "/";
    case "discover": return "/discover";
    case "create": return "/creator";
    case "review": return "/review";
    case "dashboard": return "/dashboard";
    case "profile": return "/profile";
    case "admin": return "/admin";
    case "quiz-details": return quizId ? `/quizzes/${encodeURIComponent(quizId)}` : "/discover";
    case "live-arena": return quizId ? `/quizzes/${encodeURIComponent(quizId)}/live` : "/discover";
    case "results": return quizId ? `/quizzes/${encodeURIComponent(quizId)}/results` : "/discover";
  }
}

export function readRouteFromLocation(location: Pick<Location, "pathname" | "search">): RouteLocation {
  const route = resolveRoute(location.pathname);
  if (route.view === "create") {
    const tab = new URLSearchParams(location.search).get("tab");
    if (tab === "question-store") return route;
  }
  return route;
}
