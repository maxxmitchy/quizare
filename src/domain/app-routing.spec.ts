import { describe, expect, it } from "vitest";
import { buildRoute, readRouteFromLocation, resolveRoute } from "./app-routing";

describe("application URL routing", () => {
  it.each([
    ["/", "home"],
    ["/today", "home"],
    ["/learn", "learn"],
    ["/build", "build"],
    ["/coach", "coach"],
    ["/challenges", "discover"],
    ["/discover", "discover"],
    ["/creator", "create"],
    ["/review", "review"],
    ["/dashboard", "dashboard"],
    ["/profile", "profile"],
    ["/admin", "admin"],
  ] as const)("resolves %s", (path, view) => {
    expect(resolveRoute(path)).toEqual({ view, quizId: "" });
  });

  it("resolves and builds public professional profile routes", () => {
    expect(resolveRoute("/p/pharmacist_mitch")).toEqual({ view: "public-profile", quizId: "pharmacist_mitch" });
    expect(buildRoute("public-profile", "pharmacist_mitch")).toBe("/p/pharmacist_mitch");
    expect(resolveRoute("/p/invalid%2Fhandle")).toEqual({ view: "home", quizId: "" });
  });

  it("builds canonical UPSHIFT routes", () => {
    expect(buildRoute("learn")).toBe("/learn");
    expect(buildRoute("build")).toBe("/build");
    expect(buildRoute("coach")).toBe("/coach");
    expect(buildRoute("discover")).toBe("/challenges");
    expect(buildRoute("home")).toBe("/");
  });

  it("keeps legacy discovery links valid while making Challenges canonical", () => {
    expect(resolveRoute("/discover")).toEqual({ view: "discover", quizId: "" });
    expect(buildRoute("discover")).toBe("/challenges");
  });

  it("resolves quiz detail, live and results URLs", () => {
    expect(resolveRoute("/quizzes/quiz-123")).toEqual({ view: "quiz-details", quizId: "quiz-123" });
    expect(resolveRoute("/quizzes/quiz-123/live")).toEqual({ view: "live-arena", quizId: "quiz-123" });
    expect(resolveRoute("/quizzes/quiz-123/results")).toEqual({ view: "results", quizId: "quiz-123" });
  });

  it("round-trips encoded quiz identifiers", () => {
    const url = buildRoute("quiz-details", "quiz/id with spaces");
    expect(resolveRoute(url)).toEqual({ view: "quiz-details", quizId: "quiz/id with spaces" });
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
