import { randomUUID } from "node:crypto";
import { Router } from "express";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "../firebase.js";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import { UPSHIFT_LESSONS } from "../domain/learning.js";
import { UPSHIFT_COURSES } from "../domain/curriculum.js";

export const learnContentRouter = Router();
learnContentRouter.use(requireAuth, requireVerifiedEmail);
const fail = (res: import("express").Response, status: number, code: string, message: string) => res.status(status).json({ error: { code, message } });
const clean = (v: unknown, max: number) => typeof v === "string" ? v.trim().slice(0, max) : "";
const obj = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const isAdmin = (req: import("express").Request) => req.firebaseUser?.admin === true || (Array.isArray(req.firebaseUser?.roles) && req.firebaseUser!.roles.includes("ADMIN"));
const list = (v: unknown, max: number, size: number): string[] | null => Array.isArray(v) && v.length <= max && v.every((x) => typeof x === "string" && x.trim().length > 0 && x.trim().length <= size) ? [...new Set(v.map((x) => (x as string).trim()))] : null;
const https = (v: unknown) => { try { return typeof v === "string" && new URL(v).protocol === "https:" && v.length <= 2048; } catch { return false; } };
const makeId = (title: string) => title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) + "-" + randomUUID().slice(0, 8);
async function audit(actor: NonNullable<Express.Request["firebaseUser"]>, action: string, id: string, summary: string) { await adminDb.collection("audit_logs").add({ actorId: actor.uid, actorName: clean(actor.name || actor.email?.split("@")[0], 80) || "QUIZARE administrator", action, targetId: id, summary, createdAt: FieldValue.serverTimestamp() }); }
function parseSlides(value: unknown) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 80) return null;
  const result = [];
  for (const item of value) {
    if (!obj(item)) return null;
    const heading = clean(item.heading, 160), body = clean(item.body, 12000), takeaways = list(item.takeaways ?? [], 12, 300);
    const images = item.images ?? [], links = item.links ?? [];
    if (!heading || (!body && (!Array.isArray(images) || !images.length)) || !takeaways || !Array.isArray(images) || images.length > 8 || !Array.isArray(links) || links.length > 12) return null;
    const safeImages = [];
    for (const image of images) { if (!obj(image) || !https(image.url) || !clean(image.alt, 240)) return null; const assetId = clean(image.assetId, 80), storagePath = clean(image.storagePath, 500), provider = image.provider;
      if (assetId && (!/^[a-f0-9-]{36}$/i.test(assetId) || !storagePath.startsWith("learn-assets/") || !["FIREBASE", "R2"].includes(String(provider)))) return null;
      safeImages.push({ ...(assetId ? { assetId, storagePath, provider } : {}), url: clean(image.url, 2048), alt: clean(image.alt, 240), caption: clean(image.caption, 300) }); }
    const safeLinks = [];
    for (const link of links) {
      if (!obj(link) || !clean(link.label, 100) || !["course", "lesson", "slide", "external"].includes(String(link.targetType))) return null;
      const type = link.targetType, base = { id: clean(link.id, 80) || randomUUID(), label: clean(link.label, 100), targetType: type };
      if (type === "external" && https(link.url)) safeLinks.push({ ...base, url: clean(link.url, 2048) });
      else if (type === "course" && clean(link.courseId, 128)) safeLinks.push({ ...base, courseId: clean(link.courseId, 128) });
      else if (type === "lesson" && clean(link.lessonId, 128)) safeLinks.push({ ...base, lessonId: clean(link.lessonId, 128) });
      else if (type === "slide" && clean(link.lessonId, 128) && clean(link.slideId, 80)) safeLinks.push({ ...base, courseId: clean(link.courseId, 128), lessonId: clean(link.lessonId, 128), slideId: clean(link.slideId, 80) });
      else return null;
    }
    result.push({ id: clean(item.id, 80) || randomUUID(), heading, body, takeaways, images: safeImages, links: safeLinks });
  }
  return new Set(result.map((s) => s.id)).size === result.length ? result : null;
}
function parseLesson(body: unknown) {
  if (!obj(body)) return null;
  const exercise = obj(body.exercise) ? body.exercise : {}, slides = parseSlides(body.slides), minutes = body.estimatedMinutes;
  if (!clean(body.title, 160) || !clean(body.summary, 600) || !clean(body.objective, 600) || !slides || !clean(exercise.prompt, 3000) || !clean(exercise.deliverable, 600) || !Number.isSafeInteger(minutes) || Number(minutes) < 1 || Number(minutes) > 600) return null;
  return { title: clean(body.title, 160), summary: clean(body.summary, 600), objective: clean(body.objective, 600), estimatedMinutes: Number(minutes), slides, exercise: { prompt: clean(exercise.prompt, 3000), deliverable: clean(exercise.deliverable, 600) } };
}
function parseCourse(body: unknown) {
  if (!obj(body)) return null;
  const outcomes = list(body.outcomes, 12, 300), topicIds = list(body.topicIds ?? [], 30, 80), skillIds = list(body.skillIds ?? [], 30, 80), minutes = body.estimatedMinutes;
  if (!clean(body.title, 160) || !clean(body.summary, 800) || !clean(body.audience, 400) || !outcomes?.length || !topicIds || !skillIds || !["introductory", "intermediate", "advanced"].includes(String(body.level)) || !Number.isSafeInteger(minutes) || Number(minutes) < 1 || Number(minutes) > 2000 || !Array.isArray(body.modules) || body.modules.length > 40) return null;
  const modules = [];
  for (const m of body.modules) { if (!obj(m)) return null; const lessonIds = list(m.lessonIds, 100, 128); if (!clean(m.title, 160) || !clean(m.purpose, 400) || !lessonIds) return null; modules.push({ id: clean(m.id, 80) || randomUUID(), title: clean(m.title, 160), purpose: clean(m.purpose, 400), lessonIds }); }
  const ids = modules.flatMap((m) => m.lessonIds);
  if (new Set(ids).size !== ids.length || new Set(modules.map((m) => m.id)).size !== modules.length) return null;
  return { title: clean(body.title, 160), summary: clean(body.summary, 800), audience: clean(body.audience, 400), outcomes, topicIds, skillIds, level: body.level, estimatedMinutes: Number(minutes), modules };
}
learnContentRouter.use((req, res, next) => isAdmin(req) ? next() : fail(res, 403, "ADMIN_REQUIRED", "Learn Studio requires administrator access."));
learnContentRouter.post("/assets", async (req, res, next) => {
  try {
    const id = clean(req.body?.id, 80);
    const storagePath = clean(req.body?.storagePath, 500);
    const downloadUrl = clean(req.body?.downloadUrl, 2048);
    const contentType = clean(req.body?.contentType, 80);
    const fileName = clean(req.body?.fileName, 180);
    const sizeBytes = req.body?.sizeBytes;
    let parsedUrl: URL | null = null;
    try { parsedUrl = new URL(downloadUrl); } catch { parsedUrl = null; }
    if (!/^[a-f0-9-]{36}$/i.test(id) || storagePath !== `learn-assets/${req.firebaseUser!.uid}/${id}`
      || !parsedUrl || parsedUrl.protocol !== "https:" || !["firebasestorage.googleapis.com", "storage.googleapis.com"].includes(parsedUrl.hostname)
      || !["image/jpeg", "image/png", "image/webp", "image/gif"].includes(contentType)
      || !Number.isSafeInteger(sizeBytes) || Number(sizeBytes) < 1 || Number(sizeBytes) > 10 * 1024 * 1024 || !fileName) {
      return fail(res, 400, "INVALID_LEARN_ASSET", "Upload a supported image (maximum 10 MB) and provide valid asset metadata.");
    }
    const ref = adminDb.collection("learn_assets").doc(id);
    const asset = { id, provider: "FIREBASE", storagePath, downloadUrl, contentType, sizeBytes: Number(sizeBytes), fileName, createdBy: req.firebaseUser!.uid, createdAtMs: Date.now() };
    const auditRef = adminDb.collection("audit_logs").doc();
    const batch = adminDb.batch();
    batch.create(ref, asset);
    batch.create(auditRef, {
      actorId: req.firebaseUser!.uid,
      actorName: clean(req.firebaseUser!.name || req.firebaseUser!.email?.split("@")[0], 80) || "QUIZARE administrator",
      action: "LEARN_ASSET_UPLOADED",
      targetId: id,
      summary: "Uploaded slide image " + fileName + ".",
      createdAt: FieldValue.serverTimestamp(),
    });
    // Asset metadata and its audit event are one atomic write. If either fails,
    // the client can safely roll back the uploaded Storage object without
    // leaving an orphan metadata record behind.
    await batch.commit();
    return res.status(201).json({ asset });
  } catch (error) { return next(error); }
});
learnContentRouter.get("/content", async (_req, res, next) => { try { const [courses, lessons] = await Promise.all([adminDb.collection("learn_courses").orderBy("updatedAtMs", "desc").limit(300).get(), adminDb.collection("learn_lessons").orderBy("updatedAtMs", "desc").limit(500).get()]); return res.json({ courses: courses.docs.map((d) => d.data()), lessons: lessons.docs.map((d) => d.data()) }); } catch (e) { return next(e); } });
learnContentRouter.post("/courses", async (req, res, next) => { try { const data = parseCourse(req.body); if (!data) return fail(res, 400, "INVALID_LEARN_COURSE", "Complete course details and add at least one module with lessons."); const now = Date.now(), id = makeId(data.title), course = { ...data, id, status: "DRAFT", version: 1, createdAtMs: now, updatedAtMs: now, createdBy: req.firebaseUser!.uid, updatedBy: req.firebaseUser!.uid, publishedAtMs: null }; const ref = adminDb.collection("learn_courses").doc(id); await ref.create(course); await ref.collection("versions").doc("1").create({ ...course, savedAt: FieldValue.serverTimestamp() }); await audit(req.firebaseUser!, "LEARN_COURSE_CREATED", id, "Created draft course " + course.title + "."); return res.status(201).json({ course }); } catch (e) { return next(e); } });
learnContentRouter.post("/lessons", async (req, res, next) => { try { const data = parseLesson(req.body); if (!data) return fail(res, 400, "INVALID_LEARN_LESSON", "Add a title, summary, objective, slides and exercise."); const now = Date.now(), id = makeId(data.title), lesson = { ...data, id, status: "DRAFT", version: 1, createdAtMs: now, updatedAtMs: now, createdBy: req.firebaseUser!.uid, updatedBy: req.firebaseUser!.uid, publishedAtMs: null }; const ref = adminDb.collection("learn_lessons").doc(id); await ref.create(lesson); await ref.collection("versions").doc("1").create({ ...lesson, savedAt: FieldValue.serverTimestamp() }); await audit(req.firebaseUser!, "LEARN_LESSON_CREATED", id, "Created draft lesson " + lesson.title + "."); return res.status(201).json({ lesson }); } catch (e) { return next(e); } });
async function updateDraft(req: import("express").Request, res: import("express").Response, kind: "courses" | "lessons") {
  const data = kind === "courses" ? parseCourse(req.body) : parseLesson(req.body), id = clean(req.params.id, 128), expected = req.body?.expectedVersion;
  if (!data || !Number.isSafeInteger(expected)) return fail(res, 400, "INVALID_LEARN_CONTENT", "Provide valid content and expectedVersion.");
  const ref = adminDb.collection(kind === "courses" ? "learn_courses" : "learn_lessons").doc(id), now = Date.now();
  const saved: Record<string, any> = await adminDb.runTransaction(async (tx) => { const snap = await tx.get(ref); if (!snap.exists) throw Object.assign(new Error("Content not found."), { status: 404, code: "LEARN_CONTENT_NOT_FOUND" }); const old = snap.data()!; if (old.status !== "DRAFT") throw Object.assign(new Error("Published content is immutable. Duplicate it to create a new draft."), { status: 409, code: "LEARN_CONTENT_NOT_DRAFT" }); if (old.version !== expected) throw Object.assign(new Error("Content changed. Reload before saving."), { status: 409, code: "LEARN_CONTENT_VERSION_CONFLICT" }); const next = { ...data, id, status: "DRAFT", version: Number(old.version) + 1, createdAtMs: old.createdAtMs, createdBy: old.createdBy, updatedAtMs: now, updatedBy: req.firebaseUser!.uid, publishedAtMs: null }; tx.set(ref, next); tx.create(ref.collection("versions").doc(String(next.version)), { ...next, savedAt: FieldValue.serverTimestamp() }); return next as Record<string, any>; });
  await audit(req.firebaseUser!, kind === "courses" ? "LEARN_COURSE_UPDATED" : "LEARN_LESSON_UPDATED", id, "Updated draft Learn content " + clean(saved.title, 160) + ".");
  return res.json({ content: saved });
}
learnContentRouter.patch("/courses/:id", async (req, res, next) => { try { return await updateDraft(req, res, "courses"); } catch (e) { return next(e); } });
learnContentRouter.patch("/lessons/:id", async (req, res, next) => { try { return await updateDraft(req, res, "lessons"); } catch (e) { return next(e); } });
learnContentRouter.post("/lessons/:id/publish", async (req, res, next) => { try { const id = clean(req.params.id, 128), ref = adminDb.collection("learn_lessons").doc(id), snap = await ref.get(); if (!snap.exists) return fail(res, 404, "LEARN_CONTENT_NOT_FOUND", "Lesson not found."); const old = snap.data()!; if (old.status !== "DRAFT") return fail(res, 409, "LEARN_CONTENT_NOT_DRAFT", "Only draft lessons can be published."); for (const slide of old.slides ?? []) for (const link of slide.links ?? []) { if (link.targetType === "external") continue; const col = link.targetType === "course" ? "learn_courses" : "learn_lessons", targetId = link.targetType === "course" ? link.courseId : link.lessonId, target = await adminDb.collection(col).doc(targetId).get(); if (!target.exists || target.data()?.status !== "PUBLISHED") return fail(res, 422, "LEARN_LINK_TARGET_UNAVAILABLE", "Internal links must point to published content."); if (link.targetType === "slide" && !(target.data()?.slides ?? []).some((s: { id: string }) => s.id === link.slideId)) return fail(res, 422, "LEARN_LINK_TARGET_UNAVAILABLE", "A linked slide no longer exists."); } const now = Date.now(), next = { ...old, title: String(old.title ?? ""), status: "PUBLISHED", version: Number(old.version) + 1, updatedAtMs: now, updatedBy: req.firebaseUser!.uid, publishedAtMs: now }; await ref.set(next); await ref.collection("versions").doc(String(next.version)).create({ ...next, savedAt: FieldValue.serverTimestamp() }); await audit(req.firebaseUser!, "LEARN_LESSON_PUBLISHED", id, "Published lesson " + next.title + "."); return res.json({ lesson: next }); } catch (e) { return next(e); } });
learnContentRouter.post("/courses/:id/publish", async (req, res, next) => { try { const id = clean(req.params.id, 128), ref = adminDb.collection("learn_courses").doc(id), snap = await ref.get(); if (!snap.exists) return fail(res, 404, "LEARN_CONTENT_NOT_FOUND", "Course not found."); const old = snap.data()!; if (old.status !== "DRAFT") return fail(res, 409, "LEARN_CONTENT_NOT_DRAFT", "Only draft courses can be published."); const ids = (old.modules ?? []).flatMap((m: { lessonIds: string[] }) => m.lessonIds); if (!ids.length) return fail(res, 422, "LEARN_COURSE_EMPTY", "Add lessons before publishing."); const docs = await Promise.all(ids.map((id: string) => adminDb.collection("learn_lessons").doc(id).get())); if (docs.some((d) => !d.exists || d.data()?.status !== "PUBLISHED")) return fail(res, 422, "LEARN_COURSE_LESSONS_UNAVAILABLE", "Publish every lesson before publishing this course."); const now = Date.now(), next = { ...old, title: String(old.title ?? ""), status: "PUBLISHED", version: Number(old.version) + 1, updatedAtMs: now, updatedBy: req.firebaseUser!.uid, publishedAtMs: now }; await ref.set(next); await ref.collection("versions").doc(String(next.version)).create({ ...next, savedAt: FieldValue.serverTimestamp() }); await audit(req.firebaseUser!, "LEARN_COURSE_PUBLISHED", id, "Published course " + next.title + "."); return res.json({ course: next }); } catch (e) { return next(e); } });

learnContentRouter.post("/import-legacy", async (req, res, next) => {
  try {
    const now = Date.now(), batch = adminDb.batch();
    let importedLessons = 0, importedCourses = 0;
    const lessonSnapshots = await Promise.all(UPSHIFT_LESSONS.map((lesson) => adminDb.collection("learn_lessons").doc(lesson.id).get()));
    for (let i = 0; i < UPSHIFT_LESSONS.length; i += 1) {
      const source = UPSHIFT_LESSONS[i]!, snapshot = lessonSnapshots[i]!;
      if (snapshot.exists) continue;
      const slides = source.sections.map((section, index) => ({ id: source.id + "-slide-" + (index + 1), heading: section.heading, body: section.body, takeaways: [...section.takeaways], images: (section.images ?? []).map((image) => ({ ...image })), links: [] }));
      const lesson = { id: source.id, title: source.title, summary: source.summary, objective: source.objective, estimatedMinutes: source.estimatedMinutes, slides, exercise: { ...source.exercise }, sources: source.sources ?? [], status: "PUBLISHED", version: 1, createdAtMs: now, updatedAtMs: now, createdBy: "system:legacy-import", updatedBy: req.firebaseUser!.uid, publishedAtMs: now };
      const ref = adminDb.collection("learn_lessons").doc(source.id);
      batch.create(ref, lesson); batch.create(ref.collection("versions").doc("1"), { ...lesson, savedAt: FieldValue.serverTimestamp() }); importedLessons += 1;
    }
    const courseSnapshots = await Promise.all(UPSHIFT_COURSES.map((course) => adminDb.collection("learn_courses").doc(course.id).get()));
    for (let i = 0; i < UPSHIFT_COURSES.length; i += 1) {
      const source = UPSHIFT_COURSES[i]!, snapshot = courseSnapshots[i]!;
      if (snapshot.exists) continue;
      const course = { ...source, status: "PUBLISHED", version: 1, createdAtMs: now, updatedAtMs: now, createdBy: "system:legacy-import", updatedBy: req.firebaseUser!.uid, publishedAtMs: now };
      const ref = adminDb.collection("learn_courses").doc(source.id);
      batch.create(ref, course); batch.create(ref.collection("versions").doc("1"), { ...course, savedAt: FieldValue.serverTimestamp() }); importedCourses += 1;
    }
    await batch.commit();
    await audit(req.firebaseUser!, "LEARN_LEGACY_CONTENT_IMPORTED", "legacy-library", "Imported " + importedCourses + " courses and " + importedLessons + " lessons into Firestore.");
    return res.json({ importedCourses, importedLessons, message: "Existing Learn library imported into Firestore. Existing content IDs are preserved." });
  } catch (error) { return next(error); }
});

learnContentRouter.post("/:kind/:id/duplicate", async (req, res, next) => {
  try {
    const kind = req.params.kind;
    if (kind !== "courses" && kind !== "lessons") return fail(res, 404, "LEARN_CONTENT_NOT_FOUND", "Content type not found.");
    const collection = kind === "courses" ? "learn_courses" : "learn_lessons";
    const sourceId = clean(req.params.id, 128), sourceRef = adminDb.collection(collection).doc(sourceId), snapshot = await sourceRef.get();
    if (!snapshot.exists) return fail(res, 404, "LEARN_CONTENT_NOT_FOUND", "Content not found.");
    const old = snapshot.data()!, now = Date.now(), id = makeId(clean(old.title, 150) + " draft");
    const copy = { ...old, id, title: clean(old.title, 145) + " (draft copy)", status: "DRAFT", version: 1, createdAtMs: now, updatedAtMs: now, createdBy: req.firebaseUser!.uid, updatedBy: req.firebaseUser!.uid, publishedAtMs: null };
    const ref = adminDb.collection(collection).doc(id);
    await ref.create(copy); await ref.collection("versions").doc("1").create({ ...copy, savedAt: FieldValue.serverTimestamp() });
    await audit(req.firebaseUser!, kind === "courses" ? "LEARN_COURSE_DUPLICATED" : "LEARN_LESSON_DUPLICATED", id, "Created a draft copy of " + clean(old.title, 160) + ".");
    return res.status(201).json(kind === "courses" ? { course: copy } : { lesson: copy });
  } catch (error) { return next(error); }
});

learnContentRouter.post("/:kind/:id/archive", async (req, res, next) => { try { const kind = req.params.kind, collection = kind === "courses" ? "learn_courses" : kind === "lessons" ? "learn_lessons" : ""; if (!collection) return fail(res, 404, "LEARN_CONTENT_NOT_FOUND", "Content type not found."); const id = clean(req.params.id, 128), ref = adminDb.collection(collection).doc(id), snap = await ref.get(); if (!snap.exists) return fail(res, 404, "LEARN_CONTENT_NOT_FOUND", "Content not found."); const old = snap.data()!; if (kind === "lessons") { const courses = await adminDb.collection("learn_courses").where("status", "==", "PUBLISHED").get(); const referenced = courses.docs.some((course) => (course.data().modules ?? []).some((module: { lessonIds: string[] }) => module.lessonIds.includes(id))); if (referenced) return fail(res, 409, "LEARN_LESSON_IN_PUBLISHED_COURSE", "Remove this lesson from published courses before archiving it."); } const next = { ...old, title: String(old.title ?? ""), status: "ARCHIVED", version: Number(old.version) + 1, updatedAtMs: Date.now(), updatedBy: req.firebaseUser!.uid }; await ref.set(next); await ref.collection("versions").doc(String(next.version)).create({ ...next, savedAt: FieldValue.serverTimestamp() }); await audit(req.firebaseUser!, "LEARN_CONTENT_ARCHIVED", id, "Archived Learn content " + clean(old.title, 160) + "."); return res.json({ content: next }); } catch (e) { return next(e); } });