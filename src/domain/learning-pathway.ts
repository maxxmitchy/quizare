import type {
  LearningCatalog,
  LearningCourseDetail,
  LearningCourseModule,
  LearningCourseSummary,
  LearningLesson,
  LearningProgressStatus,
} from "../services/learningApi";
import type { Quiz, QuizStatus } from "../types/domain";

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const asString = (value: unknown, fallback = ""): string =>
  typeof value === "string" ? value : fallback;

const asStringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

const asPositiveInt = (value: unknown, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) && value >= 1 ? Math.round(value) : fallback;

const asNonNegativeInt = (value: unknown, fallback = 0): number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;

const asProgressStatus = (value: unknown): LearningProgressStatus =>
  value === "completed" || value === "in_progress" ? value : "not_started";

const asCourseLevel = (value: unknown): LearningCourseSummary["level"] =>
  value === "intermediate" || value === "advanced" ? value : "introductory";

/**
 * Expands linked course IDs to include transitive prerequisite courses.
 *
 * Pops the active course ID unconditionally before looking it up so an empty
 * or incomplete catalog can never cause an infinite loop, and tracks visited
 * IDs in a Set so cyclic prerequisites terminate cleanly in O(V + E).
 */
export function resolveVisibleCourseIds(
  linkedCourseIds: Iterable<string>,
  courses: readonly LearningCourseSummary[] | undefined | null,
): Set<string> {
  const safeCourses = Array.isArray(courses) ? courses : [];
  const courseById = new Map<string, LearningCourseSummary>();
  for (const course of safeCourses) {
    if (course && typeof course.id === "string" && course.id.length > 0 && !courseById.has(course.id)) {
      courseById.set(course.id, course);
    }
  }

  const ids = new Set<string>();
  const pending: string[] = [];
  for (const id of linkedCourseIds) {
    if (typeof id === "string" && id.length > 0 && !ids.has(id)) {
      ids.add(id);
      pending.push(id);
    }
  }

  while (pending.length > 0) {
    const currentId = pending.pop();
    if (!currentId) continue;
    const course = courseById.get(currentId);
    const prerequisites = Array.isArray(course?.prerequisiteCourseIds) ? course.prerequisiteCourseIds : [];
    for (const prerequisiteId of prerequisites) {
      if (typeof prerequisiteId === "string" && prerequisiteId.length > 0 && !ids.has(prerequisiteId)) {
        ids.add(prerequisiteId);
        pending.push(prerequisiteId);
      }
    }
  }

  return ids;
}

export function normalizeLearningLesson(raw: unknown): LearningLesson | null {
  if (!isPlainObject(raw) || typeof raw.id !== "string" || !raw.id.trim()) return null;
  const rawSections = Array.isArray(raw.sections) ? raw.sections : [];
  const sections: LearningLesson["sections"] = [];
  for (let index = 0; index < rawSections.length; index += 1) {
    const item = rawSections[index];
    if (!isPlainObject(item)) continue;
    const rawImages = Array.isArray(item.images) ? item.images : [];
    const images = rawImages
      .filter((img): img is Record<string, unknown> => isPlainObject(img) && typeof img.url === "string")
      .map((img) => ({
        url: img.url as string,
        alt: asString(img.alt),
        ...(typeof img.caption === "string" ? { caption: img.caption } : {}),
      }));
    const rawLinks = Array.isArray(item.links) ? item.links : [];
    const links: NonNullable<LearningLesson["sections"][number]["links"]> = [];
    for (let linkIndex = 0; linkIndex < rawLinks.length; linkIndex += 1) {
      const link = rawLinks[linkIndex];
      if (!isPlainObject(link)) continue;
      const targetType = link.targetType;
      if (targetType !== "course" && targetType !== "lesson" && targetType !== "slide" && targetType !== "external") {
        continue;
      }
      links.push({
        id: asString(link.id, `link-${index}-${linkIndex}`),
        label: asString(link.label, "Open link"),
        targetType,
        ...(typeof link.courseId === "string" ? { courseId: link.courseId } : {}),
        ...(typeof link.lessonId === "string" ? { lessonId: link.lessonId } : {}),
        ...(typeof link.slideId === "string" ? { slideId: link.slideId } : {}),
        ...(typeof link.url === "string" ? { url: link.url } : {}),
      });
    }
    sections.push({
      ...(typeof item.id === "string" && item.id ? { id: item.id } : { id: `section-${index + 1}` }),
      heading: asString(item.heading, `Slide ${index + 1}`),
      body: asString(item.body),
      takeaways: asStringArray(item.takeaways),
      images,
      links,
    });
  }

  const rawExercise = isPlainObject(raw.exercise) ? raw.exercise : {};
  const maxSlideIndex = sections.length;
  const currentSlideIndex = Math.min(maxSlideIndex, asNonNegativeInt(raw.currentSlideIndex, 0));

  return {
    id: raw.id,
    title: asString(raw.title, "Untitled lesson"),
    summary: asString(raw.summary),
    estimatedMinutes: asPositiveInt(raw.estimatedMinutes, 1),
    objective: asString(raw.objective),
    sections,
    exercise: {
      prompt: asString(rawExercise.prompt),
      deliverable: asString(rawExercise.deliverable),
    },
    progress: asProgressStatus(raw.progress),
    startedAtMs: typeof raw.startedAtMs === "number" && Number.isFinite(raw.startedAtMs) ? raw.startedAtMs : null,
    completedAtMs: typeof raw.completedAtMs === "number" && Number.isFinite(raw.completedAtMs) ? raw.completedAtMs : null,
    currentSlideIndex,
    ...(typeof raw.locked === "boolean" ? { locked: raw.locked } : {}),
  };
}

function normalizeCourseProgress(
  rawProgress: unknown,
  fallbackTotalLessons: number,
  fallbackLessons: readonly LearningLesson[] = [],
): LearningCourseSummary["progress"] {
  if (isPlainObject(rawProgress)) {
    const totalLessons = asNonNegativeInt(rawProgress.totalLessons, fallbackTotalLessons);
    const completedLessons = Math.min(totalLessons, asNonNegativeInt(rawProgress.completedLessons, 0));
    const inProgressLessons = Math.min(
      Math.max(0, totalLessons - completedLessons),
      asNonNegativeInt(rawProgress.inProgressLessons, 0),
    );
    const percentComplete = totalLessons > 0
      ? Math.min(100, asNonNegativeInt(rawProgress.percentComplete, Math.round((completedLessons / totalLessons) * 100)))
      : 0;
    const nextLessonId = typeof rawProgress.nextLessonId === "string" ? rawProgress.nextLessonId : null;
    return { totalLessons, completedLessons, inProgressLessons, percentComplete, nextLessonId };
  }
  const uniqueLessons = [...new Map(fallbackLessons.map((lesson) => [lesson.id, lesson])).values()];
  const totalLessons = uniqueLessons.length || fallbackTotalLessons;
  const completedLessons = uniqueLessons.filter((lesson) => lesson.progress === "completed").length;
  const inProgressLessons = uniqueLessons.filter((lesson) => lesson.progress === "in_progress").length;
  return {
    totalLessons,
    completedLessons,
    inProgressLessons,
    percentComplete: totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0,
    nextLessonId: uniqueLessons.find((lesson) => lesson.progress !== "completed")?.id ?? null,
  };
}

function normalizeCourseSummary(raw: unknown): LearningCourseSummary | null {
  if (!isPlainObject(raw) || typeof raw.id !== "string" || !raw.id.trim()) return null;
  const rawModules = Array.isArray(raw.modules) ? raw.modules : [];
  const seenModuleIds = new Set<string>();
  const modules: NonNullable<LearningCourseSummary["modules"]> = [];
  for (let index = 0; index < rawModules.length; index += 1) {
    const item = rawModules[index];
    if (!isPlainObject(item)) continue;
    const moduleId = asString(item.id).trim() || `module-${index + 1}`;
    if (seenModuleIds.has(moduleId)) continue;
    seenModuleIds.add(moduleId);

    const rawLessons = Array.isArray(item.lessons) ? item.lessons : undefined;
    const seenLessonIds = new Set<string>();
    const lessons: LearningLesson[] = [];
    if (rawLessons) {
      for (const candidate of rawLessons) {
        const normalized = normalizeLearningLesson(candidate);
        if (normalized && !seenLessonIds.has(normalized.id)) {
          seenLessonIds.add(normalized.id);
          lessons.push(normalized);
        }
      }
    }
    const lessonIds = rawLessons
      ? lessons.map((lesson) => lesson.id)
      : [...new Set(asStringArray(item.lessonIds))];

    modules.push({
      id: moduleId,
      title: asString(item.title, `Module ${index + 1}`),
      purpose: asString(item.purpose),
      lessonIds,
      ...(rawLessons ? { lessons } : {}),
    });
  }

  const uniqueLessonIds = new Set(modules.flatMap((module) => module.lessonIds));
  const embeddedLessons = modules.flatMap((module) => module.lessons ?? []);
  const progress = normalizeCourseProgress(raw.progress, uniqueLessonIds.size, embeddedLessons);

  return {
    id: raw.id,
    title: asString(raw.title, "Untitled course"),
    summary: asString(raw.summary),
    audience: asString(raw.audience),
    outcomes: asStringArray(raw.outcomes),
    level: asCourseLevel(raw.level),
    estimatedMinutes: asPositiveInt(raw.estimatedMinutes, 1),
    topicIds: asStringArray(raw.topicIds),
    skillIds: asStringArray(raw.skillIds),
    prerequisiteCourseIds: asStringArray(raw.prerequisiteCourseIds),
    relatedCourseIds: asStringArray(raw.relatedCourseIds),
    version: asPositiveInt(raw.version, 1),
    moduleCount: asNonNegativeInt(raw.moduleCount, modules.length),
    lessonCount: asNonNegativeInt(raw.lessonCount, uniqueLessonIds.size || progress.totalLessons),
    modules,
    progress,
  };
}

export function normalizeLearningCatalog(raw: unknown): LearningCatalog {
  if (!isPlainObject(raw)) {
    throw new Error("The learning service returned an invalid catalogue response.");
  }
  const seenCourseIds = new Set<string>();
  const courses: LearningCourseSummary[] = [];
  for (const item of Array.isArray(raw.courses) ? raw.courses : []) {
    const normalized = normalizeCourseSummary(item);
    if (normalized && !seenCourseIds.has(normalized.id)) {
      seenCourseIds.add(normalized.id);
      courses.push(normalized);
    }
  }

  const normalizeLessonList = (value: unknown): LearningLesson[] => {
    const seen = new Set<string>();
    const list: LearningLesson[] = [];
    for (const item of Array.isArray(value) ? value : []) {
      const normalized = normalizeLearningLesson(item);
      if (normalized && !seen.has(normalized.id)) {
        seen.add(normalized.id);
        list.push(normalized);
      }
    }
    return list;
  };

  const standaloneLessons = normalizeLessonList(raw.standaloneLessons);
  const lessons = Array.isArray(raw.lessons) ? normalizeLessonList(raw.lessons) : standaloneLessons;
  const archivedLessonIds = asStringArray(raw.archivedLessonIds);

  const rawSummary = isPlainObject(raw.summary) ? raw.summary : null;
  const fallbackTotalLessons = new Set([
    ...courses.flatMap((course) => (course.modules ?? []).flatMap((module) => module.lessonIds)),
    ...standaloneLessons.map((lesson) => lesson.id),
  ]).size;
  const totalLessons = rawSummary ? asNonNegativeInt(rawSummary.totalLessons, fallbackTotalLessons) : fallbackTotalLessons;
  const completedLessons = rawSummary ? Math.min(totalLessons, asNonNegativeInt(rawSummary.completedLessons, 0)) : 0;

  return {
    schemaVersion: asPositiveInt(raw.schemaVersion, 1),
    courses,
    lessons,
    standaloneLessons,
    archivedLessonIds,
    summary: {
      publishedCourses: rawSummary ? asNonNegativeInt(rawSummary.publishedCourses, courses.length) : courses.length,
      totalLessons,
      completedLessons,
    },
  };
}

export function normalizeLearningCourseResponse(
  raw: unknown,
  expectedCourseId: string,
): { schemaVersion: number; course: LearningCourseDetail; modules: LearningCourseModule[] } {
  if (!isPlainObject(raw) || !isPlainObject(raw.course) || raw.course.id !== expectedCourseId || !Array.isArray(raw.modules)) {
    throw new Error("The learning service returned an invalid course structure.");
  }

  const seenModuleIds = new Set<string>();
  const modules: LearningCourseModule[] = [];
  for (let index = 0; index < raw.modules.length; index += 1) {
    const item = raw.modules[index];
    if (!isPlainObject(item)) continue;
    const moduleId = asString(item.id).trim() || `module-${index + 1}`;
    if (seenModuleIds.has(moduleId)) continue;
    seenModuleIds.add(moduleId);

    const seenLessonIds = new Set<string>();
    const lessons: LearningLesson[] = [];
    for (const candidate of Array.isArray(item.lessons) ? item.lessons : []) {
      const normalized = normalizeLearningLesson(candidate);
      if (normalized && !seenLessonIds.has(normalized.id)) {
        seenLessonIds.add(normalized.id);
        lessons.push(normalized);
      }
    }
    modules.push({
      id: moduleId,
      title: asString(item.title, `Module ${index + 1}`),
      purpose: asString(item.purpose),
      lessonIds: lessons.map((lesson) => lesson.id),
      lessons,
    });
  }

  const allLessons = [...new Map(modules.flatMap((module) => module.lessons).map((lesson) => [lesson.id, lesson])).values()];
  const normalizedSummary = normalizeCourseSummary({
    ...raw.course,
    modules,
    moduleCount: modules.length,
    lessonCount: allLessons.length,
    progress: isPlainObject(raw.course.progress) ? raw.course.progress : undefined,
  });
  if (!normalizedSummary) {
    throw new Error("The learning service returned an invalid course structure.");
  }
  const { moduleCount: _ignoredModuleCount, lessonCount: _ignoredLessonCount, ...courseDetail } = normalizedSummary;
  return {
    schemaVersion: asPositiveInt(raw.schemaVersion, 1),
    course: {
      ...courseDetail,
      progress: normalizeCourseProgress(raw.course.progress, allLessons.length, allLessons),
    },
    modules,
  };
}

export type CourseCardStatusTone = "linked" | "completed" | "in_progress" | "prerequisite" | "neutral";

export interface LinkedChallengeSummary {
  id: string;
  title: string;
  status: QuizStatus;
  registered: boolean;
}

export interface CourseCardStatus {
  label: string;
  tone: CourseCardStatusTone;
  linkedChallenges: LinkedChallengeSummary[];
}

const ACTIVE_LINKABLE_QUIZ_STATUSES: ReadonlySet<QuizStatus> = new Set<QuizStatus>([
  "PUBLISHED",
  "REGISTRATION_OPEN",
  "REGISTRATION_CLOSED",
  "LIVE",
  "COMPLETED",
  "RESULTS_FINALIZED",
]);

const QUIZ_STATUS_PRIORITY: Partial<Record<QuizStatus, number>> = {
  LIVE: 0,
  REGISTRATION_OPEN: 1,
  PUBLISHED: 2,
  REGISTRATION_CLOSED: 3,
  COMPLETED: 4,
  RESULTS_FINALIZED: 5,
};

function isActiveChallenge(quiz: Quiz | null | undefined): quiz is Quiz {
  if (!quiz || typeof quiz.id !== "string" || !quiz.id) return false;
  if (!ACTIVE_LINKABLE_QUIZ_STATUSES.has(quiz.status)) return false;
  return true;
}

function sortLinkedChallenges(items: LinkedChallengeSummary[]): LinkedChallengeSummary[] {
  return items.sort((a, b) => {
    if (a.registered !== b.registered) return a.registered ? -1 : 1;
    const priorityDiff = (QUIZ_STATUS_PRIORITY[a.status] ?? 99) - (QUIZ_STATUS_PRIORITY[b.status] ?? 99);
    if (priorityDiff !== 0) return priorityDiff;
    return a.title.localeCompare(b.title);
  });
}

function formatLinkedChallengesLabel(linkedChallenges: readonly LinkedChallengeSummary[]): string {
  const registeredCount = linkedChallenges.filter((item) => item.registered).length;
  if (registeredCount === 1) return "Linked to your challenge";
  if (registeredCount > 1) return `Linked to ${registeredCount} of your challenges`;
  if (linkedChallenges.length === 1) return "Linked to challenge";
  return `Linked to ${linkedChallenges.length} challenges`;
}

export function resolveLinkedChallengesForCourse(
  course: LearningCourseSummary,
  quizzes: readonly Quiz[] | undefined | null,
  registeredQuizIds: ReadonlySet<string> = new Set(),
): LinkedChallengeSummary[] {
  if (!Array.isArray(quizzes) || quizzes.length === 0) return [];
  const courseTopicSet = new Set(Array.isArray(course.topicIds) ? course.topicIds : []);
  const courseLessonIds = (course.modules ?? []).flatMap((module) => module.lessonIds ?? []);
  const matched: LinkedChallengeSummary[] = [];
  const seen = new Set<string>();

  for (const quiz of quizzes) {
    if (!isActiveChallenge(quiz) || seen.has(quiz.id)) continue;
    const quizCourseIds = Array.isArray(quiz.learningCourseIds) ? quiz.learningCourseIds : [];
    const quizTopicIds = Array.isArray(quiz.learningTopicIds) ? quiz.learningTopicIds : [];
    const quizLessonIds = Array.isArray(quiz.learningLessonIds) ? quiz.learningLessonIds : [];
    const matchesDirectCourse = quizCourseIds.includes(course.id);
    const matchesTopic = courseTopicSet.size > 0 && quizTopicIds.some((id) => courseTopicSet.has(id));
    const matchesAllLessons =
      courseLessonIds.length > 0 &&
      quizLessonIds.length >= courseLessonIds.length &&
      courseLessonIds.every((id) => quizLessonIds.includes(id));

    if (matchesDirectCourse || matchesTopic || matchesAllLessons) {
      seen.add(quiz.id);
      matched.push({
        id: quiz.id,
        title: quiz.title,
        status: quiz.status,
        registered: registeredQuizIds.has(quiz.id),
      });
    }
  }

  return sortLinkedChallenges(matched);
}

export function resolveLinkedChallengesForLesson(
  lessonId: string,
  quizzes: readonly Quiz[] | undefined | null,
  registeredQuizIds: ReadonlySet<string> = new Set(),
): LinkedChallengeSummary[] {
  if (!lessonId || !Array.isArray(quizzes) || quizzes.length === 0) return [];
  const matched: LinkedChallengeSummary[] = [];
  const seen = new Set<string>();

  for (const quiz of quizzes) {
    if (!isActiveChallenge(quiz) || seen.has(quiz.id)) continue;
    const quizLessonIds = Array.isArray(quiz.learningLessonIds) ? quiz.learningLessonIds : [];
    if (quizLessonIds.includes(lessonId)) {
      seen.add(quiz.id);
      matched.push({
        id: quiz.id,
        title: quiz.title,
        status: quiz.status,
        registered: registeredQuizIds.has(quiz.id),
      });
    }
  }

  return sortLinkedChallenges(matched);
}

export function resolveCourseCardStatus(params: {
  course: LearningCourseSummary;
  isChallengeScoped: boolean;
  isDirectlyLinkedInScope: boolean;
  quizzes?: readonly Quiz[] | null;
  registeredQuizIds?: ReadonlySet<string>;
  allCoursesById?: ReadonlyMap<string, LearningCourseSummary>;
}): CourseCardStatus {
  const {
    course,
    isChallengeScoped,
    isDirectlyLinkedInScope,
    quizzes,
    registeredQuizIds = new Set(),
    allCoursesById,
  } = params;

  if (isChallengeScoped) {
    return isDirectlyLinkedInScope
      ? { label: "Linked to this challenge", tone: "linked", linkedChallenges: [] }
      : { label: "Required prerequisite", tone: "prerequisite", linkedChallenges: [] };
  }

  const linkedChallenges = resolveLinkedChallengesForCourse(course, quizzes, registeredQuizIds);
  if (linkedChallenges.length > 0) {
    return {
      label: formatLinkedChallengesLabel(linkedChallenges),
      tone: "linked",
      linkedChallenges,
    };
  }

  if (
    course.progress.totalLessons > 0 &&
    (course.progress.completedLessons >= course.progress.totalLessons || course.progress.percentComplete === 100)
  ) {
    return { label: "Completed", tone: "completed", linkedChallenges: [] };
  }

  if (course.progress.inProgressLessons > 0 || course.progress.completedLessons > 0) {
    return { label: "In progress", tone: "in_progress", linkedChallenges: [] };
  }

  const prerequisiteIds = Array.isArray(course.prerequisiteCourseIds) ? course.prerequisiteCourseIds : [];
  const hasUnmetPrerequisite = prerequisiteIds.some((prereqId) => {
    const prereq = allCoursesById?.get(prereqId);
    if (!prereq) return true;
    return prereq.progress.totalLessons > 0 && prereq.progress.completedLessons < prereq.progress.totalLessons;
  });
  if (hasUnmetPrerequisite) {
    return { label: "Has prerequisites", tone: "prerequisite", linkedChallenges: [] };
  }

  return { label: "Self-paced", tone: "neutral", linkedChallenges: [] };
}

export function resolveStandaloneLessonStatus(params: {
  lessonId: string;
  isChallengeScoped: boolean;
  quizzes?: readonly Quiz[] | null;
  registeredQuizIds?: ReadonlySet<string>;
}): CourseCardStatus {
  const { lessonId, isChallengeScoped, quizzes, registeredQuizIds = new Set() } = params;
  if (isChallengeScoped) {
    return { label: "Standalone lesson", tone: "neutral", linkedChallenges: [] };
  }
  const linkedChallenges = resolveLinkedChallengesForLesson(lessonId, quizzes, registeredQuizIds);
  if (linkedChallenges.length > 0) {
    return {
      label: formatLinkedChallengesLabel(linkedChallenges),
      tone: "linked",
      linkedChallenges,
    };
  }
  return { label: "Standalone lesson", tone: "neutral", linkedChallenges: [] };
}

