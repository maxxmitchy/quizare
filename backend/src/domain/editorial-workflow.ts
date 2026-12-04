import { createHash } from "node:crypto";

export type EditorialLesson = {
  id: string;
  title: string;
  summary: string;
  estimatedMinutes: number;
  objective: string;
  sections: Array<{ heading: string; body: string; takeaways: string[] }>;
  exercise: { prompt: string; deliverable: string };
  sources: EditorialSource[];
};

export type EditorialSource = {
  title: string;
  publisher: string;
  url: string;
  publishedAt?: string;
  accessedAt: string;
};

export type EditorialCourse = {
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
  modules: Array<{
    id: string;
    title: string;
    purpose: string;
    lessonIds: string[];
  }>;
  lessons: EditorialLesson[];
};

export type EditorialVersion = {
  id: string;
  courseId: string;
  version: number;
  content: EditorialCourse;
  contentHash: string;
  authorUid: string;
  createdAtMs: number;
  status: "submitted" | "changes_requested" | "approved" | "published" | "superseded";
};

export type EditorialWorkflow = {
  courseId: string;
  status: "draft" | "in_review" | "changes_requested" | "approved" | "published" | "archived";
  editorUid: string;
  currentDraft: EditorialCourse;
  currentVersion: number;
  submittedVersionId: string | null;
  approvedVersionId: string | null;
  publishedVersionId: string | null;
  reviewerUid: string | null;
  reviewNote: string | null;
  createdAtMs: number;
  updatedAtMs: number;
  publishedAtMs: number | null;
};

export type EditorialDecision = "approve" | "request_changes";

export class EditorialWorkflowError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) {
    super(message);
    this.name = "EditorialWorkflowError";
  }
}

const fail = (message: string, code: string, status = 400): never => {
  throw new EditorialWorkflowError(message, code, status);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const nonEmpty = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.trim().length <= max;

const isIsoDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

const stableStringify = (value: unknown): string => {
  if (Array.isArray(value)) return "[" + value.map(stableStringify).join(",") + "]";
  if (isRecord(value)) {
    return "{" + Object.keys(value).sort().map((key) =>
      JSON.stringify(key) + ":" + stableStringify(value[key])
    ).join(",") + "}";
  }
  return JSON.stringify(value) ?? "null";
};

export function hashEditorialContent(content: EditorialCourse): string {
  return createHash("sha256").update(stableStringify(content), "utf8").digest("hex");
}

export function validateEditorialCourse(input: unknown): EditorialCourse {
  if (!isRecord(input)) return fail("Provide a course object.", "INVALID_EDITORIAL_COURSE");
  const allowed = ["id", "title", "summary", "audience", "outcomes", "level", "estimatedMinutes", "topicIds", "skillIds", "prerequisiteCourseIds", "relatedCourseIds", "modules", "lessons"];
  if (Object.keys(input).some((key) => !allowed.includes(key))) {
    return fail("The course contains unsupported fields.", "UNKNOWN_EDITORIAL_FIELD");
  }
  if (!nonEmpty(input.id, 100) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.id)) return fail("Use a lowercase, URL-safe course ID.", "INVALID_COURSE_ID");
  const title = input.title;
  const summary = input.summary;
  const audience = input.audience;
  if (!nonEmpty(title, 160)) return fail("Course title is required.", "INVALID_COURSE_METADATA");
  if (!nonEmpty(summary, 1200)) return fail("Course summary is required.", "INVALID_COURSE_METADATA");
  if (!nonEmpty(audience, 1200)) return fail("Course audience is required.", "INVALID_COURSE_METADATA");
  if (!["introductory", "intermediate", "advanced"].includes(String(input.level))) return fail("Choose a valid course level.", "INVALID_COURSE_LEVEL");
  if (!Number.isSafeInteger(input.estimatedMinutes) || (input.estimatedMinutes as number) < 1 || (input.estimatedMinutes as number) > 10000) return fail("Course duration must be a positive whole number.", "INVALID_COURSE_DURATION");

  const stringList = (value: unknown, field: string, maxItems: number): string[] => {
    if (!Array.isArray(value) || value.length > maxItems || value.some((item) => !nonEmpty(item, 120))) return fail(field + " must be a bounded list of non-empty strings.", "INVALID_COURSE_LIST");
    return [...new Set(value.map((item) => (item as string).trim()))];
  };
  const outcomes = stringList(input.outcomes, "Outcomes", 12);
  const topicIds = stringList(input.topicIds, "Topics", 30);
  const skillIds = stringList(input.skillIds, "Skills", 30);
  const prerequisiteCourseIds = stringList(input.prerequisiteCourseIds, "Prerequisites", 20);
  const relatedCourseIds = stringList(input.relatedCourseIds, "Related courses", 20);
  if (!outcomes.length) return fail("At least one measurable learning outcome is required.", "MISSING_LEARNING_OUTCOMES");

  if (!Array.isArray(input.lessons) || input.lessons.length < 1 || input.lessons.length > 100) return fail("A course must contain between 1 and 100 lessons.", "INVALID_LESSON_COUNT");
  const lessons = input.lessons.map((raw, index): EditorialLesson => {
    if (!isRecord(raw)) return fail("Lesson " + (index + 1) + " is invalid.", "INVALID_EDITORIAL_LESSON");
    const lessonAllowed = ["id", "title", "summary", "estimatedMinutes", "objective", "sections", "exercise", "sources"];
    if (Object.keys(raw).some((key) => !lessonAllowed.includes(key))) return fail("Lesson contains unsupported fields.", "UNKNOWN_EDITORIAL_FIELD");
    if (!nonEmpty(raw.id, 100) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(raw.id) ||
      !nonEmpty(raw.title, 160) || !nonEmpty(raw.summary, 1200) ||
      !nonEmpty(raw.objective, 600) || !Number.isSafeInteger(raw.estimatedMinutes) ||
      (raw.estimatedMinutes as number) < 1 || (raw.estimatedMinutes as number) > 600) {
      return fail("Lesson " + (index + 1) + " has invalid metadata.", "INVALID_EDITORIAL_LESSON");
    }
    if (!Array.isArray(raw.sections) || raw.sections.length < 1 || raw.sections.length > 20) return fail("Each lesson needs 1–20 content sections.", "INVALID_LESSON_SECTIONS");
    const sections = raw.sections.map((section) => {
      if (!isRecord(section) || !nonEmpty(section.heading, 160) || !nonEmpty(section.body, 6000) ||
        !Array.isArray(section.takeaways) || section.takeaways.length > 10 ||
        section.takeaways.some((item) => !nonEmpty(item, 300))) return fail("A lesson section is incomplete.", "INVALID_LESSON_SECTION");
      return { heading: section.heading.trim(), body: section.body.trim(), takeaways: section.takeaways.map((item) => item.trim()) };
    });
    if (!isRecord(raw.exercise) || !nonEmpty(raw.exercise.prompt, 2000) || !nonEmpty(raw.exercise.deliverable, 500)) return fail("Each lesson needs a practical exercise and deliverable.", "INVALID_LESSON_EXERCISE");
    if (!Array.isArray(raw.sources) || raw.sources.length < 1 || raw.sources.length > 20) return fail("Every lesson requires at least one editorial source.", "LESSON_SOURCE_REQUIRED");
    const sources = raw.sources.map((source) => {
      if (!isRecord(source) || Object.keys(source).some((key) => !["title", "publisher", "url", "publishedAt", "accessedAt"].includes(key)) ||
        !nonEmpty(source.title, 240) || !nonEmpty(source.publisher, 160) ||
        !nonEmpty(source.url, 2048) || !nonEmpty(source.accessedAt, 40) ||
        (source.publishedAt !== undefined && !nonEmpty(source.publishedAt, 40))) return fail("Each source needs a title, publisher, HTTPS URL and ISO access date.", "INVALID_EDITORIAL_SOURCE");
      if (!isIsoDate(source.accessedAt.trim()) || (source.publishedAt !== undefined && !isIsoDate(source.publishedAt.trim()))) {
        return fail("Source publication and access dates must use YYYY-MM-DD.", "INVALID_EDITORIAL_SOURCE_DATE");
      }
      let parsed: URL;
      try { parsed = new URL(source.url); } catch { return fail("Source URLs must be valid HTTPS links.", "INVALID_EDITORIAL_SOURCE_URL"); }
      if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.hostname === "localhost") return fail("Source URLs must use a public HTTPS address.", "INVALID_EDITORIAL_SOURCE_URL");
      return {
        title: source.title.trim(), publisher: source.publisher.trim(), url: parsed.toString(),
        ...(source.publishedAt === undefined ? {} : { publishedAt: source.publishedAt.trim() }),
        accessedAt: source.accessedAt.trim(),
      };
    });
    return {
      id: raw.id.trim(), title: raw.title.trim(), summary: raw.summary.trim(),
      estimatedMinutes: raw.estimatedMinutes as number, objective: raw.objective.trim(),
      sections, exercise: { prompt: raw.exercise.prompt.trim(), deliverable: raw.exercise.deliverable.trim() }, sources,
    };
  });

  const lessonIds = new Set<string>();
  for (const lesson of lessons) {
    if (lessonIds.has(lesson.id)) return fail("Lesson IDs must be unique within a course.", "DUPLICATE_LESSON_ID");
    lessonIds.add(lesson.id);
  }
  if (!Array.isArray(input.modules) || input.modules.length < 1 || input.modules.length > 30) return fail("A course must contain between 1 and 30 modules.", "INVALID_MODULE_COUNT");
  const moduleIds = new Set<string>();
  const assignedLessons = new Set<string>();
  const modules = input.modules.map((raw) => {
    if (!isRecord(raw) || Object.keys(raw).some((key) => !["id", "title", "purpose", "lessonIds"].includes(key)) ||
      !nonEmpty(raw.id, 100) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(raw.id) ||
      !nonEmpty(raw.title, 160) || !nonEmpty(raw.purpose, 600) ||
      !Array.isArray(raw.lessonIds) || raw.lessonIds.length < 1 || raw.lessonIds.length > 30 ||
      raw.lessonIds.some((id) => typeof id !== "string")) return fail("A course module is incomplete.", "INVALID_EDITORIAL_MODULE");
    if (moduleIds.has(raw.id)) return fail("Module IDs must be unique.", "DUPLICATE_MODULE_ID");
    moduleIds.add(raw.id);
    const ids = raw.lessonIds as string[];
    for (const id of ids) {
      if (!lessonIds.has(id)) return fail("Every module must reference a lesson in this course.", "UNKNOWN_MODULE_LESSON");
      if (assignedLessons.has(id)) return fail("A lesson may appear in only one module.", "DUPLICATE_MODULE_LESSON");
      assignedLessons.add(id);
    }
    return { id: raw.id.trim(), title: raw.title.trim(), purpose: raw.purpose.trim(), lessonIds: [...ids] };
  });
  if (assignedLessons.size !== lessonIds.size) return fail("Every lesson must belong to exactly one module.", "UNASSIGNED_EDITORIAL_LESSON");
  if (prerequisiteCourseIds.includes(input.id) || relatedCourseIds.includes(input.id)) return fail("A course cannot reference itself.", "SELF_REFERENCING_COURSE");
  const course: EditorialCourse = {
    id: input.id.trim(), title: title.trim(), summary: summary.trim(), audience: audience.trim(),
    outcomes, level: input.level as EditorialCourse["level"], estimatedMinutes: input.estimatedMinutes as number,
    topicIds, skillIds, prerequisiteCourseIds, relatedCourseIds, modules, lessons,
  };
  if (Buffer.byteLength(JSON.stringify(course), "utf8") > 700_000) {
    return fail("The complete course draft is too large for safe version storage. Split it into smaller courses or lessons.", "EDITORIAL_CONTENT_TOO_LARGE");
  }
  return course;
}

export function createEditorialVersion(
  workflow: EditorialWorkflow,
  authorUid: string,
  nowMs: number,
): EditorialVersion {
  if (workflow.status !== "draft" && workflow.status !== "changes_requested") return fail("Only an editable draft can be submitted for review.", "EDITORIAL_DRAFT_NOT_EDITABLE", 409);
  if (!authorUid || authorUid !== workflow.editorUid) return fail("Only the assigned editor may submit this draft.", "EDITORIAL_EDITOR_REQUIRED", 403);
  if (!Number.isSafeInteger(nowMs) || nowMs < 0) return fail("A valid server timestamp is required.", "INVALID_EDITORIAL_TIMESTAMP");
  const content = validateEditorialCourse(workflow.currentDraft);
  const version = workflow.currentVersion + 1;
  const contentHash = hashEditorialContent(content);
  return {
    id: workflow.courseId + "_v" + version,
    courseId: workflow.courseId,
    version,
    content,
    contentHash,
    authorUid,
    createdAtMs: nowMs,
    status: "submitted",
  };
}

export function submitEditorialVersion(workflow: EditorialWorkflow, version: EditorialVersion, nowMs: number): EditorialWorkflow {
  if (workflow.status !== "draft" && workflow.status !== "changes_requested") return fail("This editorial workflow cannot be submitted in its current state.", "EDITORIAL_INVALID_TRANSITION", 409);
  if (version.courseId !== workflow.courseId || version.version !== workflow.currentVersion + 1 ||
      version.authorUid !== workflow.editorUid || version.contentHash !== hashEditorialContent(version.content) ||
      version.status !== "submitted") return fail("The submitted version does not match the current editorial draft.", "EDITORIAL_VERSION_MISMATCH", 409);
  return {
    ...workflow, status: "in_review", currentVersion: version.version,
    submittedVersionId: version.id, approvedVersionId: null, reviewerUid: null,
    reviewNote: null, updatedAtMs: nowMs, publishedAtMs: null,
  };
}

export function reviewEditorialVersion(
  workflow: EditorialWorkflow,
  reviewerUid: string,
  decision: EditorialDecision,
  note: string,
  nowMs: number,
): EditorialWorkflow {
  if (workflow.status !== "in_review" || !workflow.submittedVersionId) return fail("Only a submitted version can be reviewed.", "EDITORIAL_NOT_IN_REVIEW", 409);
  if (!reviewerUid || reviewerUid === workflow.editorUid) return fail("The author cannot review their own content.", "EDITORIAL_REVIEWER_INDEPENDENCE_REQUIRED", 403);
  if (decision !== "approve" && decision !== "request_changes") return fail("Choose a valid review decision.", "INVALID_EDITORIAL_DECISION");
  if (!nonEmpty(note, 2000) || note.trim().length < 10) return fail("A substantive review note of at least 10 characters is required.", "EDITORIAL_REVIEW_NOTE_REQUIRED");
  if (!Number.isSafeInteger(nowMs) || nowMs < 0) return fail("A valid server timestamp is required.", "INVALID_EDITORIAL_TIMESTAMP");
  return {
    ...workflow,
    status: decision === "approve" ? "approved" : "changes_requested",
    approvedVersionId: decision === "approve" ? workflow.submittedVersionId : null,
    reviewerUid, reviewNote: note.trim(), updatedAtMs: nowMs,
  };
}

export function publishEditorialVersion(
  workflow: EditorialWorkflow,
  version: EditorialVersion,
  publisherUid: string,
  nowMs: number,
): EditorialWorkflow {
  if (workflow.status !== "approved" || !workflow.approvedVersionId || workflow.approvedVersionId !== version.id) return fail("Only the exact independently approved version can be published.", "EDITORIAL_APPROVAL_REQUIRED", 409);
  if (!publisherUid || publisherUid === workflow.editorUid || publisherUid === workflow.reviewerUid) return fail("Publishing must be performed by an authorised person other than the author and reviewer.", "EDITORIAL_PUBLISHER_INDEPENDENCE_REQUIRED", 403);
  if (version.contentHash !== hashEditorialContent(version.content) || version.status !== "approved") return fail("The approved content snapshot has changed.", "EDITORIAL_VERSION_INTEGRITY_FAILED", 409);
  if (!Number.isSafeInteger(nowMs) || nowMs < 0) return fail("A valid server timestamp is required.", "INVALID_EDITORIAL_TIMESTAMP");
  return { ...workflow, status: "published", publishedVersionId: version.id, publishedAtMs: nowMs, updatedAtMs: nowMs };
}


export function createEditorialWorkflow(
  input: unknown,
  editorUid: string,
  nowMs: number,
): EditorialWorkflow {
  if (!editorUid) return fail("An authenticated editor is required.", "EDITORIAL_EDITOR_REQUIRED", 403);
  if (!Number.isSafeInteger(nowMs) || nowMs < 0) return fail("A valid server timestamp is required.", "INVALID_EDITORIAL_TIMESTAMP");
  const currentDraft = validateEditorialCourse(input);
  return {
    courseId: currentDraft.id,
    status: "draft",
    editorUid,
    currentDraft,
    currentVersion: 0,
    submittedVersionId: null,
    approvedVersionId: null,
    publishedVersionId: null,
    reviewerUid: null,
    reviewNote: null,
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
    publishedAtMs: null,
  };
}

export function updateEditorialDraft(
  workflow: EditorialWorkflow,
  editorUid: string,
  input: unknown,
  nowMs: number,
): EditorialWorkflow {
  if (workflow.status !== "draft" && workflow.status !== "changes_requested") {
    return fail("Only a draft returned for changes can be edited.", "EDITORIAL_DRAFT_NOT_EDITABLE", 409);
  }
  if (!editorUid || editorUid !== workflow.editorUid) {
    return fail("Only the assigned editor may update this draft.", "EDITORIAL_EDITOR_REQUIRED", 403);
  }
  if (!Number.isSafeInteger(nowMs) || nowMs < 0) return fail("A valid server timestamp is required.", "INVALID_EDITORIAL_TIMESTAMP");
  const currentDraft = validateEditorialCourse(input);
  if (currentDraft.id !== workflow.courseId) return fail("A draft cannot change its course ID.", "EDITORIAL_COURSE_ID_IMMUTABLE", 409);
  return {
    ...workflow,
    currentDraft,
    status: "draft",
    submittedVersionId: null,
    approvedVersionId: null,
    reviewerUid: null,
    reviewNote: null,
    publishedAtMs: null,
    updatedAtMs: nowMs,
  };
}


export function startEditorialRevision(
  workflow: EditorialWorkflow,
  editorUid: string,
  nowMs: number,
): EditorialWorkflow {
  if (workflow.status !== "published" || !workflow.publishedVersionId) {
    return fail("Only a published course can start a new revision.", "EDITORIAL_REVISION_NOT_AVAILABLE", 409);
  }
  if (!editorUid || editorUid !== workflow.editorUid) {
    return fail("Only the assigned editor may revise this course.", "EDITORIAL_EDITOR_REQUIRED", 403);
  }
  if (!Number.isSafeInteger(nowMs) || nowMs < 0) return fail("A valid server timestamp is required.", "INVALID_EDITORIAL_TIMESTAMP");
  return {
    ...workflow,
    status: "draft",
    submittedVersionId: null,
    approvedVersionId: null,
    reviewerUid: null,
    reviewNote: null,
    updatedAtMs: nowMs,
  };
}
