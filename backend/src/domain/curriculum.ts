import { getLearningLesson, type LearningLessonWithProgress } from "./learning.js";

export const CURRICULUM_SCHEMA_VERSION = 1;

export type LearningModule = {
  id: string;
  title: string;
  purpose: string;
  lessonIds: readonly string[];
};

export type LearningCourse = {
  id: string;
  title: string;
  summary: string;
  audience: string;
  outcomes: readonly string[];
  level: "introductory" | "intermediate" | "advanced";
  estimatedMinutes: number;
  topicIds: readonly string[];
  skillIds: readonly string[];
  modules: readonly LearningModule[];
  prerequisiteCourseIds: readonly string[];
  relatedCourseIds: readonly string[];
  status: "published";
  version: number;
};

export type LearningCourseWithProgress = LearningCourse & {
  moduleCount: number;
  lessonCount: number;
  progress: {
    totalLessons: number;
    completedLessons: number;
    inProgressLessons: number;
    percentComplete: number;
    nextLessonId: string | null;
  };
};

export const UPSHIFT_COURSES: readonly LearningCourse[] = [
  {
    id: "turn-expertise-into-an-offer",
    title: "Turn your expertise into a marketable offer",
    summary: "A practical starter study for identifying a real problem, researching demand, shaping a clear offer and testing it responsibly.",
    audience: "Professionals who want to apply existing knowledge, skills and experience to a real market need.",
    outcomes: [
      "Describe a specific buyer and a problem worth solving.",
      "Collect evidence without confusing assumptions with demand.",
      "Define a bounded offer and create a safe proof sample.",
      "Design a responsible, measurable market test."
    ],
    level: "introductory",
    estimatedMinutes: 44,
    topicIds: ["opportunity-discovery", "market-research", "offer-design"],
    skillIds: ["problem-framing", "customer-research", "offer-design", "evidence-evaluation"],
    modules: [
      {
        id: "discover-and-validate",
        title: "Discover and validate",
        purpose: "Understand a real buyer problem and gather evidence before committing to a solution.",
        lessonIds: ["find-a-real-problem", "research-buyer-demand"]
      },
      {
        id: "shape-and-test",
        title: "Shape and test your offer",
        purpose: "Turn the validated problem into a bounded offer, demonstrate your work and test it responsibly.",
        lessonIds: ["scope-a-clear-offer", "make-proof-before-promises", "run-a-responsible-market-test"]
      }
    ],
    prerequisiteCourseIds: [],
    relatedCourseIds: ["deliver-a-reliable-advisory-sprint", "communicate-professional-value"],
    status: "published",
    version: 1
  },
  {
    id: "deliver-a-reliable-advisory-sprint",
    title: "Deliver a reliable professional advisory sprint",
    summary: "Scope client work, handle information responsibly, analyse operational evidence and turn findings into practical priorities.",
    audience: "Professionals preparing to deliver a bounded diagnostic, advisory engagement or project for a client.",
    outcomes: [
      "Define a bounded engagement and explicit acceptance criteria.",
      "Request and handle only the data needed for the agreed purpose.",
      "Assess data quality and document limitations before analysis.",
      "Produce traceable operational findings and proportionate recommendations."
    ],
    level: "intermediate",
    estimatedMinutes: 52,
    topicIds: ["service-delivery", "data-responsibility", "operational-analysis"],
    skillIds: ["scoping", "data-governance", "data-quality", "analysis", "prioritisation"],
    modules: [
      {
        id: "scope-and-protect",
        title: "Scope the work and protect information",
        purpose: "Agree the engagement boundary and create safe, proportionate access to the information required.",
        lessonIds: ["define-a-bounded-engagement", "request-data-responsibly", "check-data-quality-before-analysis"]
      },
      {
        id: "analyse-and-prioritise",
        title: "Analyse and prioritise",
        purpose: "Turn reliable source records into findings and actions without overstating certainty.",
        lessonIds: ["analyse-operational-signals", "turn-analysis-into-priorities"]
      }
    ],
    prerequisiteCourseIds: ["turn-expertise-into-an-offer"],
    relatedCourseIds: ["communicate-professional-value"],
    status: "published",
    version: 1
  },
  {
    id: "communicate-professional-value",
    title: "Communicate and grow professional value",
    summary: "Present evidence clearly, manage client feedback, measure delivery, improve your service and work within professional boundaries.",
    audience: "Professionals who want to communicate their work clearly and build a responsible, repeatable service practice.",
    outcomes: [
      "Present findings and limitations in a decision-focused briefing.",
      "Manage review feedback and scope changes transparently.",
      "Measure delivery separately from downstream client outcomes.",
      "Improve a repeatable workflow while maintaining professional boundaries."
    ],
    level: "intermediate",
    estimatedMinutes: 46,
    topicIds: ["professional-communication", "client-management", "service-improvement", "professional-ethics"],
    skillIds: ["business-writing", "stakeholder-management", "delivery-measurement", "process-improvement", "professional-judgement"],
    modules: [
      {
        id: "communicate-and-review",
        title: "Communicate and review",
        purpose: "Make work understandable, gather useful feedback and control changes.",
        lessonIds: ["present-findings-clearly", "manage-client-feedback"]
      },
      {
        id: "measure-and-improve",
        title: "Measure and improve",
        purpose: "Review delivery, improve the method and protect professional trust.",
        lessonIds: ["measure-delivery-and-follow-through", "build-a-repeatable-service", "work-within-professional-boundaries"]
      }
    ],
    prerequisiteCourseIds: ["deliver-a-reliable-advisory-sprint"],
    relatedCourseIds: ["turn-expertise-into-an-offer"],
    status: "published",
    version: 1
  }
];

export type LearningCatalogCourseSummary = Pick<
  LearningCourse,
  "id" | "title" | "summary" | "audience" | "level" | "estimatedMinutes" | "topicIds" | "skillIds" | "outcomes" | "version" | "prerequisiteCourseIds" | "relatedCourseIds"
> & {
  moduleCount: number;
  lessonCount: number;
};

export function validateCurriculum(courses: readonly LearningCourse[]): string[] {
  const errors: string[] = [];
  const courseIds = new Set<string>();
  for (const course of courses) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(course.id) || courseIds.has(course.id)) {
      errors.push(`Course has an invalid or duplicate ID: ${course.id}`);
    }
    courseIds.add(course.id);
    if (!course.title.trim() || !course.summary.trim() || !course.audience.trim()) {
      errors.push(`Course ${course.id} is missing required editorial metadata.`);
    }
    if (!Number.isSafeInteger(course.version) || course.version < 1 ||
        !Number.isSafeInteger(course.estimatedMinutes) || course.estimatedMinutes < 1) {
      errors.push(`Course ${course.id} has invalid version or duration metadata.`);
    }
    const moduleIds = new Set<string>();
    const lessonIds = new Set<string>();
    for (const module of course.modules) {
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(module.id) || moduleIds.has(module.id)) {
        errors.push(`Course ${course.id} has an invalid or duplicate module ID: ${module.id}`);
      }
      moduleIds.add(module.id);
      if (!module.title.trim() || !module.purpose.trim() || module.lessonIds.length === 0) {
        errors.push(`Module ${module.id} in course ${course.id} is incomplete.`);
      }
      for (const lessonId of module.lessonIds) {
        if (lessonIds.has(lessonId)) errors.push(`Lesson ${lessonId} appears more than once in course ${course.id}.`);
        if (!getLearningLesson(lessonId)) errors.push(`Course ${course.id} references unknown lesson ${lessonId}.`);
        lessonIds.add(lessonId);
      }
    }
    if (course.prerequisiteCourseIds.includes(course.id) || course.relatedCourseIds.includes(course.id)) {
      errors.push(`Course ${course.id} cannot relate to itself.`);
    }
  }
  for (const course of courses) {
    for (const relatedId of [...course.prerequisiteCourseIds, ...course.relatedCourseIds]) {
      if (!courseIds.has(relatedId)) errors.push(`Course ${course.id} references unknown course ${relatedId}.`);
    }
  }
  return errors;
}

export function getPublishedCourse(courseId: string): LearningCourse | null {
  return UPSHIFT_COURSES.find((course) => course.id === courseId && course.status === "published") ?? null;
}

/** Returns the immediately preceding lesson in the published course sequence. */
export function getPreviousLessonId(lessonId: string): string | null {
  for (const course of UPSHIFT_COURSES) {
    if (course.status !== "published") continue;
    const orderedLessonIds = course.modules.flatMap((module) => module.lessonIds);
    const index = orderedLessonIds.indexOf(lessonId);
    if (index > 0) return orderedLessonIds[index - 1] ?? null;
    if (index === 0) return null;
  }
  return null;
}

export function projectLearningCourse(
  course: LearningCourse,
  lessonProgress: readonly LearningLessonWithProgress[],
): LearningCourseWithProgress {
  const courseLessonIds = course.modules.flatMap((module) => module.lessonIds);
  const byId = new Map(lessonProgress.map((lesson) => [lesson.id, lesson]));
  const lessons = courseLessonIds.map((id) => byId.get(id)).filter((lesson): lesson is LearningLessonWithProgress => Boolean(lesson));
  const completedLessons = lessons.filter((lesson) => lesson.progress === "completed").length;
  const inProgressLessons = lessons.filter((lesson) => lesson.progress === "in_progress").length;
  const nextLessonId = lessons.find((lesson) => lesson.progress !== "completed")?.id ?? null;
  return {
    ...course,
    moduleCount: course.modules.length,
    lessonCount: courseLessonIds.length,
    progress: {
      totalLessons: courseLessonIds.length,
      completedLessons,
      inProgressLessons,
      percentComplete: courseLessonIds.length === 0 ? 0 : Math.round((completedLessons / courseLessonIds.length) * 100),
      nextLessonId
    }
  };
}

export function projectLearningCatalog(
  lessonProgress: readonly LearningLessonWithProgress[],
): LearningCourseWithProgress[] {
  return UPSHIFT_COURSES
    .filter((course) => course.status === "published")
    .map((course) => projectLearningCourse(course, lessonProgress));
}


/** Returns every lesson that must be completed before a course can begin. */
export function getCoursePrerequisiteLessonIds(lessonId: string): string[] {
  const course = UPSHIFT_COURSES.find((item) => item.status === "published" && item.modules.some((module) => module.lessonIds.includes(lessonId)));
  if (!course) return [];
  return course.prerequisiteCourseIds.flatMap((courseId) => {
    const prerequisite = UPSHIFT_COURSES.find((item) => item.id === courseId && item.status === "published");
    return prerequisite?.modules.flatMap((module) => module.lessonIds) ?? [];
  });
}
