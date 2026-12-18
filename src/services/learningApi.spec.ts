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

  it("aborts an in-flight course request without retrying it", async () => {
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    }));
    vi.stubGlobal("fetch", fetchMock);

    const { fetchLearningCourse } = await import("./learningApi");
    const controller = new AbortController();
    const pending = fetchLearningCourse("course-linked", controller.signal);
    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.signal).toBe(controller.signal);
  });

  it("surfaces a clear error when the catalog endpoint returns an HTTP failure", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: { code: "LEARN_CATALOG_FAILED", message: "The learning catalog is temporarily unavailable." },
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);

    const { fetchLearningCatalog } = await import("./learningApi");
    await expect(fetchLearningCatalog(["course-title-bcbc117a"], []))
      .rejects.toThrow("The learning catalog is temporarily unavailable.");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("surfaces a clear error when a course detail request returns 404", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: { code: "COURSE_NOT_FOUND", message: "The requested published course does not exist." },
    }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);

    const { fetchLearningCourse } = await import("./learningApi");
    await expect(fetchLearningCourse("missing-course"))
      .rejects.toThrow("The requested published course does not exist.");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
