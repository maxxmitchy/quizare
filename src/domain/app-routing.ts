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
  "/learn-studio": "learn-studio",
};

export function resolveRoute(pathname: string): RouteLocation {
  const path = pathname.length > 1 ? pathname.replace(/\/$/, "") : pathname;
  const segments = path.split("/").filter(Boolean);
  if (segments[0] === "quizzes" && segments.length >= 2 && segments.length <= 3) {
    let quizId: string;
    try { quizId = decodeURIComponent(segments[1]); } catch { return { view: "home", quizId: "" }; }
    if (!quizId || (segments.length === 3 && segments[2] !== "live" && segments[2] !== "results")) {
      return { view: "home", quizId: "" };
    }
    const suffix = segments[2];
    return { view: suffix === "live" ? "live-arena" : suffix === "results" ? "results" : "quiz-details", quizId };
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
    case "learn-studio": return "/learn-studio";
    case "quiz-details": return quizId ? `/quizzes/${encodeURIComponent(quizId)}` : "/discover";
    case "live-arena": return quizId ? `/quizzes/${encodeURIComponent(quizId)}/live` : "/discover";
    case "results": return quizId ? `/quizzes/${encodeURIComponent(quizId)}/results` : "/discover";
  }
}

export function readRouteFromLocation(location: Pick<Location, "pathname" | "search">): RouteLocation {
  return resolveRoute(location.pathname);
}
