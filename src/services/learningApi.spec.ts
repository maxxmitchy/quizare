import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./firebase", () => ({
  quizareApiBaseUrl: "",
  auth: { currentUser: null },
}));

describe("learningApi embedded request lifecycle", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("loads only the linked course and lesson IDs while forwarding cancellation", async () => {
    const payload = {
      schemaVersion: 1,
      courses: [{ id: "course-linked", title: "Linked course" }],
      lessons: [{ id: "lesson-linked", title: "Linked lesson" }],
      summary: { publishedCourses: 1, totalLessons: 1, completedLessons: 0 },
    };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(payload), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);

    const { fetchLearningCatalog } = await import("./learningApi");
    const controller = new AbortController();
    const result = await fetchLearningCatalog(["course-linked"], ["lesson-linked"], controller.signal);

    expect(result).toEqual(payload);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/v1/learn/catalog?courseIds=course-linked&lessonIds=lesson-linked");
    expect(init.signal).toBe(controller.signal);
  });

  it("does not issue or retry a learning request after its owner has cancelled it", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { fetchLearningCourse } = await import("./learningApi");
    const controller = new AbortController();
    controller.abort();

    await expect(fetchLearningCourse("course-linked", controller.signal))
      .rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("forwards cancellation to an in-flight course request", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      schemaVersion: 1,
      course: { id: "course-linked", title: "Linked course", progress: {} },
      modules: [],
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const { fetchLearningCourse } = await import("./learningApi");
    const controller = new AbortController();
    await fetchLearningCourse("course-linked", controller.signal);

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.signal).toBe(controller.signal);
  });
});
