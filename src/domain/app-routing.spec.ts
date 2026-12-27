import { describe, expect, it } from "vitest";
import { buildRoute, readRouteFromLocation, resolveRoute } from "./app-routing";

describe("application URL routing", () => {
  it.each([
    ["/", "home"],
    ["/discover", "discover"],
    ["/creator", "create"],
    ["/review", "review"],
    ["/dashboard", "dashboard"],
    ["/learn", "learn"],
    ["/profile", "profile"],
    ["/admin", "admin"],
  ] as const)("resolves %s", (path, view) => {
    expect(resolveRoute(path)).toEqual({ view, quizId: "" });
  });

  it("resolves quiz detail, learning, live and results URLs", () => {
    expect(resolveRoute("/quizzes/quiz-123")).toEqual({ view: "quiz-details", quizId: "quiz-123" });
    expect(resolveRoute("/quizzes/quiz-123/learn")).toEqual({ view: "quiz-learn", quizId: "quiz-123" });
    expect(resolveRoute("/quizzes/quiz-123/live")).toEqual({ view: "live-arena", quizId: "quiz-123" });
    expect(resolveRoute("/quizzes/quiz-123/results")).toEqual({ view: "results", quizId: "quiz-123" });
  });

  it("resolves and round-trips direct learner lesson routes", () => {
    expect(resolveRoute("/learn/lesson-123")).toEqual({ view: "learn", quizId: "lesson-123" });
    const url = buildRoute("learn", "lesson/id with spaces");
    expect(resolveRoute(url)).toEqual({ view: "learn", quizId: "lesson/id with spaces" });
  });

  it("round-trips encoded quiz identifiers", () => {
    const url = buildRoute("quiz-details", "quiz/id with spaces");
    expect(resolveRoute(url)).toEqual({ view: "quiz-details", quizId: "quiz/id with spaces" });
    const learnUrl = buildRoute("quiz-learn", "quiz/id with spaces");
    expect(resolveRoute(learnUrl)).toEqual({ view: "quiz-learn", quizId: "quiz/id with spaces" });
  });

  it("falls back safely for malformed or unknown routes", () => {
    expect(resolveRoute("/quizzes/%E0%A4%A")).toEqual({ view: "home", quizId: "" });
    expect(resolveRoute("/not-a-route")).toEqual({ view: "home", quizId: "" });
  });

  it("reads a route independently of its query string", () => {
    expect(readRouteFromLocation({ pathname: "/creator", search: "?tab=question-store" }))
      .toEqual({ view: "create", quizId: "" });
  });
});
