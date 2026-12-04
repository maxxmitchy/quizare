import assert from "node:assert/strict";
import test from "node:test";
import {
  createEditorialVersion,
  hashEditorialContent,
  publishEditorialVersion,
  reviewEditorialVersion,
  submitEditorialVersion,
  validateEditorialCourse,
  type EditorialCourse,
  type EditorialWorkflow,
} from "./editorial-workflow.js";

const course: EditorialCourse = {
  id: "safe-professional-practice",
  title: "Safe professional practice",
  summary: "A reviewed starter course.",
  audience: "Early-career professionals",
  outcomes: ["Identify and manage a defined risk."],
  level: "introductory",
  estimatedMinutes: 12,
  topicIds: ["professional-practice"],
  skillIds: ["risk-assessment"],
  prerequisiteCourseIds: [],
  relatedCourseIds: [],
  modules: [{ id: "foundations", title: "Foundations", purpose: "Establish the basics.", lessonIds: ["identify-risk"] }],
  lessons: [{
    id: "identify-risk",
    title: "Identify a risk",
    summary: "Recognise a practical risk.",
    estimatedMinutes: 12,
    objective: "Document one risk and a proportionate control.",
    sections: [{ heading: "Start with context", body: "Describe the work and who may be affected.", takeaways: ["Define the context."] }],
    exercise: { prompt: "Write a short risk statement.", deliverable: "A risk statement and control." },
    sources: [{ title: "Example standard", publisher: "Standards body", url: "https://example.org/standard", accessedAt: "2026-12-04" }],
  }],
};

const initial = (): EditorialWorkflow => ({
  courseId: course.id, status: "draft", editorUid: "editor-1", currentDraft: course,
  currentVersion: 0, submittedVersionId: null, approvedVersionId: null, publishedVersionId: null,
  reviewerUid: null, reviewNote: null, createdAtMs: 1, updatedAtMs: 1, publishedAtMs: null,
});

test("editorial validation requires sources, valid hierarchy and one module owner per lesson", () => {
  assert.deepEqual(validateEditorialCourse(course), course);
  assert.throws(() => validateEditorialCourse({ ...course, lessons: [{ ...course.lessons[0]!, sources: [] }] }), /source/i);
  assert.throws(() => validateEditorialCourse({ ...course, modules: [] }), /module/i);
  assert.throws(() => validateEditorialCourse({ ...course, modules: [{ ...course.modules[0]!, lessonIds: ["missing"] }] }), /reference/i);
  assert.throws(() => validateEditorialCourse({ ...course, lessons: [{ ...course.lessons[0]!, sources: [{ ...course.lessons[0]!.sources[0]!, url: "http://example.org" }] }] }), /HTTPS/i);
  assert.throws(() => validateEditorialCourse({ ...course, lessons: [{ ...course.lessons[0]!, sources: [{ ...course.lessons[0]!.sources[0]!, accessedAt: "yesterday" }] }] }), /YYYY-MM-DD/i);
  assert.throws(() => validateEditorialCourse({ ...course, lessons: [{ ...course.lessons[0]!, sources: [{ ...course.lessons[0]!.sources[0]!, publishedAt: "2026-02-30" }] }] }), /YYYY-MM-DD/i);
});

test("content hashes are stable across object key order and change when content changes", () => {
  const reordered = JSON.parse(JSON.stringify(course)) as Record<string, unknown>;
  const reversed = Object.fromEntries(Object.entries(reordered).reverse());
  assert.equal(hashEditorialContent(course), hashEditorialContent(reversed as unknown as EditorialCourse));
  assert.notEqual(hashEditorialContent(course), hashEditorialContent({ ...course, title: "Changed title" }));
});

test("workflow requires an independent reviewer and a separate publisher", () => {
  const draft = initial();
  const version = createEditorialVersion(draft, "editor-1", 10);
  let workflow = submitEditorialVersion(draft, version, 11);
  assert.equal(workflow.status, "in_review");
  assert.throws(() => reviewEditorialVersion(workflow, "editor-1", "approve", "Looks good", 12), /author cannot review/i);
  workflow = reviewEditorialVersion(workflow, "reviewer-1", "approve", "Sources and learning outcomes checked.", 13);
  assert.equal(workflow.status, "approved");
  assert.equal(workflow.approvedVersionId, version.id);
  assert.throws(() => publishEditorialVersion(workflow, { ...version, status: "approved" }, "editor-1", 14), /other than the author/i);
  assert.throws(() => publishEditorialVersion(workflow, { ...version, status: "approved" }, "reviewer-1", 14), /other than the author and reviewer/i);
  const published = publishEditorialVersion(workflow, { ...version, status: "approved" }, "publisher-1", 14);
  assert.equal(published.status, "published");
  assert.equal(published.publishedVersionId, version.id);
});

test("changes requested returns to editable state but never mutates the submitted snapshot", () => {
  const draft = initial();
  const version = createEditorialVersion(draft, "editor-1", 10);
  const submitted = submitEditorialVersion(draft, version, 11);
  const returned = reviewEditorialVersion(submitted, "reviewer-1", "request_changes", "Add a clearer worked example.", 12);
  assert.equal(returned.status, "changes_requested");
  assert.equal(version.status, "submitted");
  assert.equal(version.contentHash, hashEditorialContent(version.content));
  assert.throws(() => submitEditorialVersion(returned, { ...version, version: 3 }, 13), /does not match/i);
});

test("submitted workflow cannot be edited or resubmitted before review", () => {
  const draft = initial();
  const version = createEditorialVersion(draft, "editor-1", 10);
  const submitted = submitEditorialVersion(draft, version, 11);
  assert.throws(() => createEditorialVersion(submitted, "editor-1", 12), /editable draft/i);
  assert.throws(() => submitEditorialVersion(submitted, version, 12), /cannot be submitted/i);
});


test("editorial drafts are owner-bound and returned revisions become editable without reusing a version", async () => {
  const { createEditorialWorkflow, updateEditorialDraft } = await import("./editorial-workflow.js");
  const draft = createEditorialWorkflow(course, "editor-1", 1);
  assert.equal(draft.status, "draft");
  assert.throws(() => updateEditorialDraft(draft, "other-editor", course, 2), /assigned editor/i);
  assert.throws(() => updateEditorialDraft(draft, "editor-1", { ...course, id: "different-course" }, 2), /cannot change its course ID/i);
  const updated = updateEditorialDraft(draft, "editor-1", { ...course, title: "Updated title" }, 3);
  assert.equal(updated.currentDraft.title, "Updated title");
  assert.equal(updated.updatedAtMs, 3);
});
