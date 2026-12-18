export type DynamicProgressProjection = {
  progress: "not_started" | "in_progress" | "completed";
  startedAtMs: number | null;
  completedAtMs: number | null;
  currentSlideIndex: number;
};

export type NormalizedDynamicLesson = {
  id: string;
  title: string;
  summary: string;
  objective: string;
  estimatedMinutes: number;
  sections: Array<{
    id: string;
    heading: string;
    body: string;
    takeaways: string[];
    images: Array<{ url: string; alt: string; caption?: string }>;
    links: Array<{
      id: string;
      label: string;
      targetType: "course" | "lesson" | "slide" | "external";
      courseId?: string;
      lessonId?: string;
      slideId?: string;
      url?: string;
    }>;
  }>;
  exercise: {
    prompt: string;
    deliverable: string;
  };
  contentVersion: number;
};

export type ProjectedDynamicLesson = NormalizedDynamicLesson & DynamicProgressProjection & {
  locked: false;
};

export type NormalizedDynamicModule = {
  id: string;
  title: string;
  purpose: string;
  lessonIds: string[];
};

export type ProjectedDynamicCourseModule = NormalizedDynamicModule & {
  lessons: ProjectedDynamicLesson[];
};

export type ProjectedDynamicCourse = {
  id: string;
  title: string;
  summary: string;
  audience: string;
  outcomes: string[];
  level: "introductory" | "intermediate" | "advanced";
  estimatedMinutes: number;
  topicIds: string[];
  skillIds: string[];
  prerequisiteCourseIds: string[];
  relatedCourseIds: string[];
  status: "PUBLISHED";
  version: number;
  moduleCount: number;
  lessonCount: number;
  progress: {
    totalLessons: number;
    completedLessons: number;
    inProgressLessons: number;
    percentComplete: number;
    nextLessonId: string | null;
  };
  modules: ProjectedDynamicCourseModule[];
};

const CONTENT_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export function isValidLearnContentId(value: unknown): value is string {
  return typeof value === "string" && CONTENT_ID_PATTERN.test(value);
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const asString = (value: unknown, fallback = ""): string =>
  typeof value === "string" ? value : fallback;

const asStringList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

const asPositiveInt = (value: unknown, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) && value >= 1 ? Math.round(value) : fallback;

const asCourseLevel = (value: unknown): ProjectedDynamicCourse["level"] =>
  value === "intermediate" || value === "advanced" ? value : "introductory";

export function defaultDynamicProgress(): DynamicProgressProjection {
  return { progress: "not_started", startedAtMs: null, completedAtMs: null, currentSlideIndex: 0 };
}

export function normalizePublishedDynamicLesson(
  docId: string,
  data: Record<string, unknown> | undefined,
): NormalizedDynamicLesson | null {
  if (!data || data.status !== "PUBLISHED") return null;
  const rawSlides = Array.isArray(data.slides) ? data.slides : [];
  const sections: NormalizedDynamicLesson["sections"] = [];
  for (let index = 0; index < rawSlides.length; index += 1) {
    const slide = rawSlides[index];
    if (!isPlainObject(slide)) continue;
    const images = (Array.isArray(slide.images) ? slide.images : [])
      .filter((img): img is Record<string, unknown> => isPlainObject(img) && typeof img.url === "string")
      .map((img) => ({
        url: img.url as string,
        alt: asString(img.alt),
        ...(typeof img.caption === "string" ? { caption: img.caption } : {}),
      }));
    const links: NormalizedDynamicLesson["sections"][number]["links"] = [];
    const rawLinks = Array.isArray(slide.links) ? slide.links : [];
    for (let linkIndex = 0; linkIndex < rawLinks.length; linkIndex += 1) {
      const link = rawLinks[linkIndex];
      if (!isPlainObject(link)) continue;
      const targetType = link.targetType;
      if (targetType !== "course" && targetType !== "lesson" && targetType !== "slide" && targetType !== "external") {
        continue;
      }
      links.push({
        id: asString(link.id).trim() || `link-${index + 1}-${linkIndex + 1}`,
        label: asString(link.label, "Open link"),
        targetType,
        ...(typeof link.courseId === "string" ? { courseId: link.courseId } : {}),
        ...(typeof link.lessonId === "string" ? { lessonId: link.lessonId } : {}),
        ...(typeof link.slideId === "string" ? { slideId: link.slideId } : {}),
        ...(typeof link.url === "string" ? { url: link.url } : {}),
      });
    }
    sections.push({
      id: asString(slide.id).trim() || `slide-${index + 1}`,
      heading: asString(slide.heading),
      body: asString(slide.body),
      takeaways: asStringList(slide.takeaways),
      images,
      links,
    });
  }

  const rawExercise = isPlainObject(data.exercise) ? data.exercise : {};
  return {
    id: isValidLearnContentId(data.id) ? data.id : docId,
    title: asString(data.title).trim() || "Untitled lesson",
    summary: asString(data.summary),
    objective: asString(data.objective),
    estimatedMinutes: asPositiveInt(data.estimatedMinutes, 1),
    sections,
    exercise: {
      prompt: asString(rawExercise.prompt),
      deliverable: asString(rawExercise.deliverable),
    },
    contentVersion: Number.isSafeInteger(data.version) && Number(data.version) >= 1 ? Number(data.version) : 1,
  };
}

export function normalizeDynamicCourseModules(rawModules: unknown): NormalizedDynamicModule[] {
  if (!Array.isArray(rawModules)) return [];
  const seenModuleIds = new Set<string>();
  const modules: NormalizedDynamicModule[] = [];
  for (let index = 0; index < rawModules.length; index += 1) {
    const raw = rawModules[index];
    if (!isPlainObject(raw)) continue;
    const id = asString(raw.id).trim() || `module-${index + 1}`;
    if (seenModuleIds.has(id)) continue;
    seenModuleIds.add(id);
    const lessonIds = Array.isArray(raw.lessonIds)
      ? [...new Set(raw.lessonIds.filter(isValidLearnContentId))]
      : [];
    modules.push({
      id,
      title: asString(raw.title).trim() || `Module ${index + 1}`,
      purpose: asString(raw.purpose),
      lessonIds,
    });
  }
  return modules;
}

export function projectDynamicCourse(
  docId: string,
  courseData: Record<string, unknown>,
  publishedLessonsById: ReadonlyMap<string, NormalizedDynamicLesson>,
  progressByLessonId: ReadonlyMap<string, DynamicProgressProjection>,
): ProjectedDynamicCourse {
  const normalizedModules = normalizeDynamicCourseModules(courseData.modules);
  const projectedModules: ProjectedDynamicCourseModule[] = normalizedModules.map((module) => {
    const validLessonIds = module.lessonIds.filter((id) => publishedLessonsById.has(id));
    const lessons: ProjectedDynamicLesson[] = validLessonIds
      .map((id) => {
        const lesson = publishedLessonsById.get(id);
        if (!lesson) return null;
        return {
          ...lesson,
          ...(progressByLessonId.get(id) ?? defaultDynamicProgress()),
          locked: false as const,
        };
      })
      .filter((lesson): lesson is ProjectedDynamicLesson => Boolean(lesson));
    return {
      ...module,
      lessonIds: lessons.map((lesson) => lesson.id),
      lessons,
    };
  });

  // Count each currently published lesson once, even if referenced by multiple modules.
  const uniqueLessons = [
    ...new Map(
      projectedModules
        .flatMap((module) => module.lessons)
        .map((lesson) => [lesson.id, lesson]),
    ).values(),
  ];
  const completedLessons = uniqueLessons.filter((lesson) => lesson.progress === "completed").length;
  const inProgressLessons = uniqueLessons.filter((lesson) => lesson.progress === "in_progress").length;
  const nextLessonId = uniqueLessons.find((lesson) => lesson.progress !== "completed")?.id ?? null;

  return {
    id: docId,
    title: asString(courseData.title).trim() || "Untitled course",
    summary: asString(courseData.summary),
    audience: asString(courseData.audience),
    outcomes: asStringList(courseData.outcomes),
    level: asCourseLevel(courseData.level),
    estimatedMinutes: asPositiveInt(courseData.estimatedMinutes, 1),
    topicIds: asStringList(courseData.topicIds),
    skillIds: asStringList(courseData.skillIds),
    prerequisiteCourseIds: [],
    relatedCourseIds: [],
    status: "PUBLISHED",
    version: Number.isSafeInteger(courseData.version) && Number(courseData.version) >= 1 ? Number(courseData.version) : 1,
    moduleCount: projectedModules.length,
    lessonCount: uniqueLessons.length,
    progress: {
      totalLessons: uniqueLessons.length,
      completedLessons,
      inProgressLessons,
      percentComplete: uniqueLessons.length ? Math.round((completedLessons / uniqueLessons.length) * 100) : 0,
      nextLessonId,
    },
    modules: projectedModules,
  };
}
