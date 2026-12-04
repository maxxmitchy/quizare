import type { AppView } from "../services/QuizareContext";

export interface RouteLocation {
  view: AppView;
  quizId: string;
}

const STATIC_ROUTES: Record<string, AppView> = {
  "/": "home",
  "/today": "home",
  "/learn": "learn",
  "/build": "build",
  "/coach": "coach",
  "/community": "community",
  "/challenges": "discover",
  // Legacy route retained for existing bookmarks and shared links.
  "/discover": "discover",
  "/creator": "create",
  "/review": "review",
  "/dashboard": "dashboard",
  "/profile": "profile",
  "/admin": "admin",
};

export function resolveRoute(pathname: string): RouteLocation {
  const path = pathname.length > 1 ? pathname.replace(/\/$/, "") : pathname;
  const segments = path.split("/").filter(Boolean);
  if (segments[0] === "p" && segments.length === 2 && /^[a-z0-9_]{2,40}$/i.test(segments[1] ?? "")) {
    return { view: "public-profile", quizId: segments[1]!.toLowerCase() };
  }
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
    case "public-profile": return quizId ? `/p/${encodeURIComponent(quizId)}` : "/";
    case "learn": return "/learn";
    case "build": return "/build";
    case "coach": return "/coach";
    case "community": return "/community";
    case "discover": return "/challenges";
    case "create": return "/creator";
    case "review": return "/review";
    case "dashboard": return "/dashboard";
    case "profile": return "/profile";
    case "admin": return "/admin";
    case "quiz-details": return quizId ? `/quizzes/${encodeURIComponent(quizId)}` : "/challenges";
    case "live-arena": return quizId ? `/quizzes/${encodeURIComponent(quizId)}/live` : "/challenges";
    case "results": return quizId ? `/quizzes/${encodeURIComponent(quizId)}/results` : "/challenges";
  }
}

export function readRouteFromLocation(location: Pick<Location, "pathname" | "search">): RouteLocation {
  return resolveRoute(location.pathname);
}
