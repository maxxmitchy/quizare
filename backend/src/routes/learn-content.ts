import { randomUUID } from "node:crypto";
import { Router } from "express";
import { FieldPath, FieldValue } from "firebase-admin/firestore";
import { adminDb } from "../firebase.js";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import { UPSHIFT_LESSONS } from "../domain/learning.js";
import { UPSHIFT_COURSES } from "../domain/curriculum.js";
import {
  buildLearnAssetKey,
  createR2PresignedUrl,
  deleteR2Object,
  getR2PublicUrl,
  isLearnAssetKeyForId,
  LEARN_IMAGE_TYPES,
  MAX_LEARN_IMAGE_BYTES,
  readR2Config,
  R2_UPLOAD_URL_TTL_SECONDS,
  verifyR2Object,
  type R2Config,
} from "../domain/r2-storage.js";

export const learnContentRouter = Router();
learnContentRouter.use(requireAuth, requireVerifiedEmail);
const fail = (res: import("express").Response, status: number, code: string, message: string) => res.status(status).json({ error: { code, message } });
const clean = (v: unknown, max: number) => typeof v === "string" ? v.trim().slice(0, max) : "";
const obj = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const isAdmin = (req: import("express").Request) => req.firebaseUser?.admin === true || (Array.isArray(req.firebaseUser?.roles) && req.firebaseUser!.roles.includes("ADMIN"));
const list = (v: unknown, max: number, size: number): string[] | null => Array.isArray(v) && v.length <= max && v.every((x) => typeof x === "string" && x.trim().length > 0 && x.trim().length <= size) ? [...new Set(v.map((x) => (x as string).trim()))] : null;
const https = (v: unknown) => { try { return typeof v === "string" && new URL(v).protocol === "https:" && v.length <= 2048; } catch { return false; } };
const makeId = (title: string) => title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) + "-" + randomUUID().slice(0, 8);
function readR2ConfigSafe(): R2Config | null {
  try {
    return readR2Config();
  } catch (error) {
    console.error("Invalid Cloudflare R2 configuration", error instanceof Error ? error.message : String(error));
    throw Object.assign(new Error("Learn image storage is not configured properly."), { status: 503, code: "R2_STORAGE_NOT_CONFIGURED" });
  }
}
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
    for (const image of images) {
      if (!obj(image) || !https(image.url) || !clean(image.alt, 240)) return null;
      const assetId = clean(image.assetId, 80), storagePath = clean(image.storagePath, 500), provider = image.provider;
      if (provider !== undefined && provider !== "R2") return null;
      if (assetId || storagePath || provider === "R2") {
        const r2 = readR2ConfigSafe();
        if (!assetId || !isLearnAssetKeyForId(storagePath, assetId) || provider !== "R2" || !r2 || image.url !== getR2PublicUrl(storagePath, r2)) return null;
      }
      safeImages.push({ ...(assetId ? { assetId, storagePath, provider } : {}), url: clean(image.url, 2048), alt: clean(image.alt, 240), caption: clean(image.caption, 300) });
    }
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
async function verifyRegisteredSlideAssets(slides: NonNullable<ReturnType<typeof parseSlides>>) {
  const referenced = slides.flatMap((slide) => slide.images).filter((image): image is typeof image & { assetId: string; storagePath: string; provider: "R2" } => Boolean(image.assetId));
  if (!referenced.length) return true;
  const uniqueIds = [...new Set(referenced.map((image) => image.assetId))];
  const refs = uniqueIds.map((assetId) => adminDb.collection("learn_assets").doc(assetId));
  const snapshots = await adminDb.getAll(...refs);
  const byId = new Map(uniqueIds.map((assetId, index) => [assetId, snapshots[index]]));
  return referenced.every((image) => {
    const snap = byId.get(image.assetId);
    const data = snap?.data();
    return Boolean(snap?.exists && data?.provider === "R2" && data?.storagePath === image.storagePath && data?.downloadUrl === image.url);
  });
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
learnContentRouter.post("/assets/upload-url", async (req, res, next) => {
  try {
    const config = readR2ConfigSafe();
    if (!config) return fail(res, 503, "R2_STORAGE_NOT_CONFIGURED", "Learn image storage is not configured yet.");
    const contentType = clean(req.body?.contentType, 80).toLowerCase();
    const fileName = clean(req.body?.fileName, 180).replace(/[\\/]/g, "_");
    const sizeBytes = req.body?.sizeBytes;
    if (!LEARN_IMAGE_TYPES.has(contentType) || !Number.isSafeInteger(sizeBytes) || Number(sizeBytes) < 1 || Number(sizeBytes) > MAX_LEARN_IMAGE_BYTES || !fileName) {
      return fail(res, 400, "INVALID_LEARN_ASSET", "Choose a JPEG, PNG, WebP or GIF image no larger than 10 MB.");
    }
    const id = randomUUID();
    const storagePath = buildLearnAssetKey(req.firebaseUser!.uid, id);
    const signed = createR2PresignedUrl("PUT", storagePath, config, { contentType, expiresIn: R2_UPLOAD_URL_TTL_SECONDS });
    const now = Date.now(), expiresAtMs = now + R2_UPLOAD_URL_TTL_SECONDS * 1000;
    await adminDb.collection("learn_asset_uploads").doc(id).create({
      id, uid: req.firebaseUser!.uid, storagePath, contentType, sizeBytes: Number(sizeBytes), fileName,
      status: "PENDING", createdAtMs: now, expiresAtMs,
    });
    return res.status(201).json({ upload: { assetId: id, storagePath, uploadUrl: signed.url, headers: signed.headers, expiresAtMs } });
  } catch (error) { return next(error); }
});

learnContentRouter.post("/assets/:id/complete", async (req, res, next) => {
  try {
    const config = readR2ConfigSafe();
    if (!config) return fail(res, 503, "R2_STORAGE_NOT_CONFIGURED", "Learn image storage is not configured yet.");
    const id = clean(req.params.id, 80);
    if (!/^[a-f0-9-]{36}$/i.test(id)) return fail(res, 404, "LEARN_ASSET_UPLOAD_NOT_FOUND", "The pending upload was not found.");
    const ticketRef = adminDb.collection("learn_asset_uploads").doc(id);
    const ticketSnap = await ticketRef.get();
    if (!ticketSnap.exists || ticketSnap.data()?.uid !== req.firebaseUser!.uid) return fail(res, 404, "LEARN_ASSET_UPLOAD_NOT_FOUND", "The pending upload was not found.");
    const ticket = ticketSnap.data()!;
    if (ticket.status !== "PENDING") return fail(res, 409, "LEARN_ASSET_UPLOAD_NOT_PENDING", "This image upload is no longer pending.");
    if (Number(ticket.expiresAtMs) < Date.now()) {
      await ticketRef.update({ status: "EXPIRED", updatedAtMs: Date.now() });
      await deleteR2Object(String(ticket.storagePath), config).catch(() => {});
      return fail(res, 410, "LEARN_ASSET_UPLOAD_EXPIRED", "The image upload expired. Please choose the image again.");
    }
    const verified = await verifyR2Object(String(ticket.storagePath), config);
    if (!verified || verified.sizeBytes !== ticket.sizeBytes || verified.contentType !== ticket.contentType) {
      await deleteR2Object(String(ticket.storagePath), config).catch(() => {});
      await ticketRef.update({ status: "REJECTED", updatedAtMs: Date.now() });
      return fail(res, 422, "LEARN_ASSET_UPLOAD_INVALID", "The uploaded object did not match the expected image file.");
    }
    const asset = {
      id, provider: "R2", storagePath: String(ticket.storagePath),
      downloadUrl: getR2PublicUrl(String(ticket.storagePath), config),
      contentType: verified.contentType, sizeBytes: verified.sizeBytes,
      fileName: String(ticket.fileName), createdBy: req.firebaseUser!.uid, createdAtMs: Date.now(),
    };
    const assetRef = adminDb.collection("learn_assets").doc(id);
    const auditRef = adminDb.collection("audit_logs").doc();
    await adminDb.runTransaction(async (tx) => {
      const current = await tx.get(ticketRef);
      if (!current.exists || current.data()?.uid !== req.firebaseUser!.uid || current.data()?.status !== "PENDING") {
        throw Object.assign(new Error("This image upload has already been completed or cancelled."), { status: 409, code: "LEARN_ASSET_UPLOAD_NOT_PENDING" });
      }
      tx.create(assetRef, asset);
      tx.update(ticketRef, { status: "COMPLETE", completedAtMs: Date.now() });
      tx.create(auditRef, {
        actorId: req.firebaseUser!.uid,
        actorName: clean(req.firebaseUser!.name || req.firebaseUser!.email?.split("@")[0], 80) || "QUIZARE administrator",
        action: "LEARN_ASSET_UPLOADED",
        targetId: id,
        summary: "Uploaded slide image " + asset.fileName + " to Cloudflare R2.",
        createdAt: FieldValue.serverTimestamp(),
      });
    });
    return res.status(201).json({ asset });
  } catch (error) { return next(error); }
});

learnContentRouter.delete("/assets/:id/upload", async (req, res, next) => {
  try {
    const config = readR2ConfigSafe();
    if (!config) return fail(res, 503, "R2_STORAGE_NOT_CONFIGURED", "Learn image storage is not configured yet.");
    const id = clean(req.params.id, 80);
    if (!/^[a-f0-9-]{36}$/i.test(id)) return fail(res, 404, "LEARN_ASSET_UPLOAD_NOT_FOUND", "The pending upload was not found.");
    const ticketRef = adminDb.collection("learn_asset_uploads").doc(id);
    const snapshot = await ticketRef.get();
    if (!snapshot.exists || snapshot.data()?.uid !== req.firebaseUser!.uid) return fail(res, 404, "LEARN_ASSET_UPLOAD_NOT_FOUND", "The pending upload was not found.");
    const storagePath = String(snapshot.data()?.storagePath ?? "");
    await adminDb.runTransaction(async (tx) => {
      const current = await tx.get(ticketRef);
      if (!current.exists || current.data()?.uid !== req.firebaseUser!.uid) {
        throw Object.assign(new Error("The pending upload was not found."), { status: 404, code: "LEARN_ASSET_UPLOAD_NOT_FOUND" });
      }
      if (current.data()?.status === "COMPLETE") {
        throw Object.assign(new Error("A registered image cannot be removed through upload cleanup."), { status: 409, code: "LEARN_ASSET_ALREADY_REGISTERED" });
      }
      if (current.data()?.status !== "CANCELLED") tx.update(ticketRef, { status: "CANCELLED", updatedAtMs: Date.now() });
    });
    await deleteR2Object(storagePath, config);
    return res.status(204).send();
  } catch (error) { return next(error); }
});
learnContentRouter.get("/content", async (req, res, next) => {
  try {
    const kind = req.query.kind;
    if (kind !== "courses" && kind !== "lessons") return fail(res, 400, "INVALID_LEARN_CONTENT_KIND", "Choose courses or lessons.");
    const rawLimit = req.query.limit === undefined ? 40 : Number(req.query.limit);
    if (!Number.isSafeInteger(rawLimit) || rawLimit < 1 || rawLimit > 50) return fail(res, 400, "INVALID_LEARN_CONTENT_LIMIT", "Choose a page size between 1 and 50.");
    let cursor: { updatedAtMs: number; id: string } | null = null;
    if (req.query.cursor !== undefined) {
      if (typeof req.query.cursor !== "string" || req.query.cursor.length > 512) return fail(res, 400, "INVALID_LEARN_CONTENT_CURSOR", "The content cursor is invalid.");
      try {
        const decoded = JSON.parse(Buffer.from(req.query.cursor, "base64url").toString("utf8")) as Record<string, unknown>;
        if (!Number.isSafeInteger(decoded.updatedAtMs) || typeof decoded.id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(decoded.id)) throw new Error("Invalid cursor.");
        cursor = { updatedAtMs: Number(decoded.updatedAtMs), id: decoded.id };
      } catch {
        return fail(res, 400, "INVALID_LEARN_CONTENT_CURSOR", "The content cursor is invalid.");
      }
    }
    const collection = adminDb.collection(kind === "courses" ? "learn_courses" : "learn_lessons");
    let query = collection.orderBy("updatedAtMs", "desc").orderBy(FieldPath.documentId(), "desc");
    if (cursor) query = query.startAfter(cursor.updatedAtMs, cursor.id);
    const snapshot = await query.limit(rawLimit + 1).get();
    const hasMoreRaw = snapshot.docs.length > rawLimit;
    const scannedDocs = hasMoreRaw ? snapshot.docs.slice(0, rawLimit) : snapshot.docs;
    const visibleDocs = scannedDocs.filter((doc) => !doc.data().deletedAtMs);
    const hasMore = hasMoreRaw || visibleDocs.length > rawLimit;
    const docs = visibleDocs.slice(0, rawLimit);
    const last = scannedDocs[scannedDocs.length - 1];
    const nextCursor = hasMore && last ? Buffer.from(JSON.stringify({ updatedAtMs: last.get("updatedAtMs"), id: last.id })).toString("base64url") : null;
    return res.status(200).json({ kind, items: docs.map((doc) => doc.data()), nextCursor, hasMore });
  } catch (error) {
    return next(error);
  }
});
learnContentRouter.post("/courses", async (req, res, next) => {
  try {
    const data = parseCourse(req.body);
    if (!data) return fail(res, 400, "INVALID_LEARN_COURSE", "Complete course details and add at least one module with lessons.");
    const now = Date.now(), id = makeId(data.title), course = { ...data, id, status: "DRAFT", version: 1, createdAtMs: now, updatedAtMs: now, createdBy: req.firebaseUser!.uid, updatedBy: req.firebaseUser!.uid, publishedAtMs: null };
    const ref = adminDb.collection("learn_courses").doc(id);
    const batch = adminDb.batch();
    batch.create(ref, course);
    batch.create(ref.collection("versions").doc("1"), { ...course, savedAt: FieldValue.serverTimestamp() });
    batch.create(adminDb.collection("audit_logs").doc(), {
      actorId: req.firebaseUser!.uid,
      actorName: clean(req.firebaseUser!.name || req.firebaseUser!.email?.split("@")[0], 80) || "QUIZARE administrator",
      action: "LEARN_COURSE_CREATED", targetId: id, summary: "Created draft course " + course.title + ".",
      createdAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();
    return res.status(201).json({ course });
  } catch (e) { return next(e); }
});
learnContentRouter.post("/lessons", async (req, res, next) => {
  try {
    const data = parseLesson(req.body);
    if (!data) return fail(res, 400, "INVALID_LEARN_LESSON", "Add a title, summary, objective, slides and exercise.");
    if (!(await verifyRegisteredSlideAssets(data.slides))) return fail(res, 422, "INVALID_LEARN_ASSET", "One or more slide images are not registered Learn assets.");
    const now = Date.now(), id = makeId(data.title), lesson = { ...data, id, status: "DRAFT", version: 1, createdAtMs: now, updatedAtMs: now, createdBy: req.firebaseUser!.uid, updatedBy: req.firebaseUser!.uid, publishedAtMs: null };
    const ref = adminDb.collection("learn_lessons").doc(id);
    const batch = adminDb.batch();
    batch.create(ref, lesson);
    batch.create(ref.collection("versions").doc("1"), { ...lesson, savedAt: FieldValue.serverTimestamp() });
    batch.create(adminDb.collection("audit_logs").doc(), {
      actorId: req.firebaseUser!.uid,
      actorName: clean(req.firebaseUser!.name || req.firebaseUser!.email?.split("@")[0], 80) || "QUIZARE administrator",
      action: "LEARN_LESSON_CREATED", targetId: id, summary: "Created draft lesson " + lesson.title + ".",
      createdAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();
    return res.status(201).json({ lesson });
  } catch (e) { return next(e); }
});
async function updateDraft(req: import("express").Request, res: import("express").Response, kind: "courses" | "lessons") {
  const data = kind === "courses" ? parseCourse(req.body) : parseLesson(req.body), id = clean(req.params.id, 128), expected = req.body?.expectedVersion;
  if (!data || !Number.isSafeInteger(expected)) return fail(res, 400, "INVALID_LEARN_CONTENT", "Provide valid content and expectedVersion.");
  if (kind === "lessons" && "slides" in data && !(await verifyRegisteredSlideAssets(data.slides))) {
    return fail(res, 422, "INVALID_LEARN_ASSET", "One or more slide images are not registered Learn assets.");
  }
  const ref = adminDb.collection(kind === "courses" ? "learn_courses" : "learn_lessons").doc(id), now = Date.now();
  const saved: Record<string, any> = await adminDb.runTransaction(async (tx) => { const snap = await tx.get(ref); if (!snap.exists) throw Object.assign(new Error("Content not found."), { status: 404, code: "LEARN_CONTENT_NOT_FOUND" }); const old = snap.data()!; if (old.status !== "DRAFT") throw Object.assign(new Error("Published content is immutable. Duplicate it to create a new draft."), { status: 409, code: "LEARN_CONTENT_NOT_DRAFT" }); if (old.version !== expected) throw Object.assign(new Error("Content changed. Reload before saving."), { status: 409, code: "LEARN_CONTENT_VERSION_CONFLICT" }); const next = { ...data, id, status: "DRAFT", version: Number(old.version) + 1, createdAtMs: old.createdAtMs, createdBy: old.createdBy, updatedAtMs: now, updatedBy: req.firebaseUser!.uid, publishedAtMs: null }; tx.set(ref, next); tx.create(ref.collection("versions").doc(String(next.version)), { ...next, savedAt: FieldValue.serverTimestamp() }); return next as Record<string, any>; });
  await audit(req.firebaseUser!, kind === "courses" ? "LEARN_COURSE_UPDATED" : "LEARN_LESSON_UPDATED", id, "Updated draft Learn content " + clean(saved.title, 160) + ".");
  return res.json({ content: saved });
}
learnContentRouter.patch("/courses/:id", async (req, res, next) => { try { return await updateDraft(req, res, "courses"); } catch (e) { return next(e); } });
learnContentRouter.patch("/lessons/:id", async (req, res, next) => { try { return await updateDraft(req, res, "lessons"); } catch (e) { return next(e); } });
learnContentRouter.post("/lessons/:id/publish", async (req, res, next) => {
  try {
    const id = clean(req.params.id, 128), expectedVersion = req.body?.expectedVersion;
    if (!Number.isSafeInteger(expectedVersion)) return fail(res, 400, "INVALID_LEARN_CONTENT_VERSION", "Reload this draft before publishing.");
    const ref = adminDb.collection("learn_lessons").doc(id);
    const next = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw Object.assign(new Error("Lesson not found."), { status: 404, code: "LEARN_CONTENT_NOT_FOUND" });
      const old = snap.data()!;
      if (old.status !== "DRAFT") throw Object.assign(new Error("Only draft lessons can be published."), { status: 409, code: "LEARN_CONTENT_NOT_DRAFT" });
      if (old.version !== expectedVersion) throw Object.assign(new Error("This lesson changed. Refresh it before publishing."), { status: 409, code: "LEARN_CONTENT_VERSION_CONFLICT" });
      const links = (old.slides ?? []).flatMap((slide: { links?: Array<Record<string, unknown>> }) => slide.links ?? []).filter((link: Record<string, unknown>) => link.targetType !== "external");
      if (links.length > 400) throw Object.assign(new Error("This lesson has too many internal links to publish safely."), { status: 422, code: "LEARN_LINK_LIMIT_EXCEEDED" });
      const targets = new Map<string, any>();
      for (const link of links) {
        const collection = link.targetType === "course" ? "learn_courses" : "learn_lessons";
        const targetId = clean(link.targetType === "course" ? link.courseId : link.lessonId, 128);
        if (!targetId) throw Object.assign(new Error("An internal learning link is incomplete."), { status: 422, code: "LEARN_LINK_TARGET_UNAVAILABLE" });
        targets.set(collection + "/" + targetId, adminDb.collection(collection).doc(targetId));
      }
      const targetRefs = [...targets.values()];
      const targetDocs = targetRefs.length ? await tx.getAll(...targetRefs) : [];
      const targetByPath = new Map<string, FirebaseFirestore.DocumentSnapshot>(
        targetRefs.map((target, index) => [target.path, targetDocs[index] as FirebaseFirestore.DocumentSnapshot])
      );
      for (const link of links) {
        const collection = link.targetType === "course" ? "learn_courses" : "learn_lessons";
        const targetId = clean(link.targetType === "course" ? link.courseId : link.lessonId, 128);
        const target = targetByPath.get(collection + "/" + targetId);
        if (!target?.exists || target.data()?.status !== "PUBLISHED") throw Object.assign(new Error("Internal links must point to published content."), { status: 422, code: "LEARN_LINK_TARGET_UNAVAILABLE" });
        if (link.targetType === "slide" && !(target.data()?.slides ?? []).some((slide: { id: string }) => slide.id === link.slideId)) throw Object.assign(new Error("A linked slide no longer exists."), { status: 422, code: "LEARN_LINK_TARGET_UNAVAILABLE" });
      }
      const now = Date.now(), published = { ...old, title: String(old.title ?? ""), status: "PUBLISHED", version: Number(old.version) + 1, updatedAtMs: now, updatedBy: req.firebaseUser!.uid, publishedAtMs: now };
      tx.set(ref, published);
      tx.create(ref.collection("versions").doc(String(published.version)), { ...published, savedAt: FieldValue.serverTimestamp() });
      const auditRef = adminDb.collection("audit_logs").doc();
      tx.create(auditRef, { actorId: req.firebaseUser!.uid, actorName: clean(req.firebaseUser!.name || req.firebaseUser!.email?.split("@")[0], 80) || "QUIZARE administrator", action: "LEARN_LESSON_PUBLISHED", targetId: id, summary: "Published lesson " + published.title + ".", createdAt: FieldValue.serverTimestamp() });
      return published;
    });
    return res.json({ lesson: next });
  } catch (e) { return next(e); }
});
learnContentRouter.post("/courses/:id/publish", async (req, res, next) => {
  try {
    const id = clean(req.params.id, 128), expectedVersion = req.body?.expectedVersion;
    if (!Number.isSafeInteger(expectedVersion)) return fail(res, 400, "INVALID_LEARN_CONTENT_VERSION", "Reload this draft before publishing.");
    const ref = adminDb.collection("learn_courses").doc(id);
    const next = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw Object.assign(new Error("Course not found."), { status: 404, code: "LEARN_CONTENT_NOT_FOUND" });
      const old = snap.data()!;
      if (old.status !== "DRAFT") throw Object.assign(new Error("Only draft courses can be published."), { status: 409, code: "LEARN_CONTENT_NOT_DRAFT" });
      if (old.version !== expectedVersion) throw Object.assign(new Error("This course changed. Refresh it before publishing."), { status: 409, code: "LEARN_CONTENT_VERSION_CONFLICT" });
      const ids: string[] = (old.modules ?? []).flatMap((module: { lessonIds?: string[] }) => module.lessonIds ?? []) as string[];
      if (!ids.length) throw Object.assign(new Error("Add lessons before publishing."), { status: 422, code: "LEARN_COURSE_EMPTY" });
      if (ids.length > 400) throw Object.assign(new Error("A course cannot publish more than 400 lessons at once."), { status: 422, code: "LEARN_COURSE_LESSON_LIMIT" });
      const lessonRefs = [...new Set(ids)].map((lessonId: string) => adminDb.collection("learn_lessons").doc(lessonId));
      const lessonDocs = await tx.getAll(...lessonRefs);
      if (lessonDocs.length !== ids.length || lessonDocs.some((lesson) => !lesson.exists || lesson.data()?.status !== "PUBLISHED")) throw Object.assign(new Error("Publish every lesson before publishing this course."), { status: 422, code: "LEARN_COURSE_LESSONS_UNAVAILABLE" });
      const now = Date.now(), published = { ...old, title: String(old.title ?? ""), status: "PUBLISHED", version: Number(old.version) + 1, updatedAtMs: now, updatedBy: req.firebaseUser!.uid, publishedAtMs: now };
      tx.set(ref, published);
      tx.create(ref.collection("versions").doc(String(published.version)), { ...published, savedAt: FieldValue.serverTimestamp() });
      const auditRef = adminDb.collection("audit_logs").doc();
      tx.create(auditRef, { actorId: req.firebaseUser!.uid, actorName: clean(req.firebaseUser!.name || req.firebaseUser!.email?.split("@")[0], 80) || "QUIZARE administrator", action: "LEARN_COURSE_PUBLISHED", targetId: id, summary: "Published course " + published.title + ".", createdAt: FieldValue.serverTimestamp() });
      return published;
    });
    return res.json({ course: next });
  } catch (e) { return next(e); }
});
learnContentRouter.post("/import-legacy", async (req, res, next) => {
  try {
    const now = Date.now(), batch = adminDb.batch();
    let importedLessons = 0, importedCourses = 0;
    const lessonRefs = UPSHIFT_LESSONS.map((lesson) => adminDb.collection("learn_lessons").doc(lesson.id));
    const courseRefs = UPSHIFT_COURSES.map((course) => adminDb.collection("learn_courses").doc(course.id));
    const [lessonSnapshots, courseSnapshots] = await Promise.all([
      lessonRefs.length ? adminDb.getAll(...lessonRefs) : Promise.resolve([]),
      courseRefs.length ? adminDb.getAll(...courseRefs) : Promise.resolve([]),
    ]);
    for (let i = 0; i < UPSHIFT_LESSONS.length; i += 1) {
      const source = UPSHIFT_LESSONS[i]!, snapshot = lessonSnapshots[i]!;
      if (snapshot.exists) continue;
      const slides = source.sections.map((section, index) => ({ id: source.id + "-slide-" + (index + 1), heading: section.heading, body: section.body, takeaways: [...section.takeaways], images: (section.images ?? []).map((image) => ({ ...image })), links: [] }));
      const lesson = { id: source.id, title: source.title, summary: source.summary, objective: source.objective, estimatedMinutes: source.estimatedMinutes, slides, exercise: { ...source.exercise }, sources: source.sources ?? [], status: "PUBLISHED", version: 1, createdAtMs: now, updatedAtMs: now, createdBy: "system:legacy-import", updatedBy: req.firebaseUser!.uid, publishedAtMs: now };
      const ref = lessonRefs[i]!;
      batch.create(ref, lesson); batch.create(ref.collection("versions").doc("1"), { ...lesson, savedAt: FieldValue.serverTimestamp() }); importedLessons += 1;
    }
    for (let i = 0; i < UPSHIFT_COURSES.length; i += 1) {
      const source = UPSHIFT_COURSES[i]!, snapshot = courseSnapshots[i]!;
      if (snapshot.exists) continue;
      const course = { ...source, status: "PUBLISHED", version: 1, createdAtMs: now, updatedAtMs: now, createdBy: "system:legacy-import", updatedBy: req.firebaseUser!.uid, publishedAtMs: now };
      const ref = courseRefs[i]!;
      batch.create(ref, course); batch.create(ref.collection("versions").doc("1"), { ...course, savedAt: FieldValue.serverTimestamp() }); importedCourses += 1;
    }
    batch.create(adminDb.collection("audit_logs").doc(), {
      actorId: req.firebaseUser!.uid,
      actorName: clean(req.firebaseUser!.name || req.firebaseUser!.email?.split("@")[0], 80) || "QUIZARE administrator",
      action: "LEARN_LEGACY_CONTENT_IMPORTED", targetId: "legacy-library",
      summary: "Imported " + importedCourses + " courses and " + importedLessons + " lessons into Firestore.",
      createdAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();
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
    const batch = adminDb.batch();
    batch.create(ref, copy);
    batch.create(ref.collection("versions").doc("1"), { ...copy, savedAt: FieldValue.serverTimestamp() });
    batch.create(adminDb.collection("audit_logs").doc(), {
      actorId: req.firebaseUser!.uid,
      actorName: clean(req.firebaseUser!.name || req.firebaseUser!.email?.split("@")[0], 80) || "QUIZARE administrator",
      action: kind === "courses" ? "LEARN_COURSE_DUPLICATED" : "LEARN_LESSON_DUPLICATED",
      targetId: id, summary: "Created a draft copy of " + clean(old.title, 160) + ".",
      createdAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();
    return res.status(201).json(kind === "courses" ? { course: copy } : { lesson: copy });
  } catch (error) { return next(error); }
});

learnContentRouter.post("/:kind/:id/archive", async (req, res, next) => {
  try {
    const kind = req.params.kind;
    const collection = kind === "courses" ? "learn_courses" : kind === "lessons" ? "learn_lessons" : "";
    if (!collection) return fail(res, 404, "LEARN_CONTENT_NOT_FOUND", "Content type not found.");
    const id = clean(req.params.id, 128), expectedVersion = req.body?.expectedVersion;
    if (!Number.isSafeInteger(expectedVersion)) return fail(res, 400, "INVALID_LEARN_CONTENT_VERSION", "Reload this content before archiving it.");
    const ref = adminDb.collection(collection).doc(id);
    const archived = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw Object.assign(new Error("Content not found."), { status: 404, code: "LEARN_CONTENT_NOT_FOUND" });
      const old = snap.data()!;
      if (old.version !== expectedVersion) throw Object.assign(new Error("This content changed. Refresh it before archiving."), { status: 409, code: "LEARN_CONTENT_VERSION_CONFLICT" });
      if (old.status === "ARCHIVED") throw Object.assign(new Error("This content is already archived."), { status: 409, code: "LEARN_CONTENT_ALREADY_ARCHIVED" });
      if (kind === "lessons") {
        const publishedCourses = await tx.get(adminDb.collection("learn_courses").where("status", "==", "PUBLISHED"));
        const linkedToPublishedCourse = publishedCourses.docs.some((course) =>
          (course.data().modules ?? []).some((module: { lessonIds?: string[] }) =>
            Array.isArray(module.lessonIds) && module.lessonIds.includes(id)),
        );
        if (linkedToPublishedCourse) {
          throw Object.assign(new Error("A lesson linked to a published course cannot be archived. Archive or update the course first."), {
            status: 409,
            code: "LEARN_LESSON_IN_PUBLISHED_COURSE",
          });
        }
      }
      const next = { ...old, title: String(old.title ?? ""), status: "ARCHIVED", version: Number(old.version) + 1, updatedAtMs: Date.now(), updatedBy: req.firebaseUser!.uid };
      tx.set(ref, next);
      tx.create(ref.collection("versions").doc(String(next.version)), { ...next, savedAt: FieldValue.serverTimestamp() });
      const auditRef = adminDb.collection("audit_logs").doc();
      tx.create(auditRef, { actorId: req.firebaseUser!.uid, actorName: clean(req.firebaseUser!.name || req.firebaseUser!.email?.split("@")[0], 80) || "QUIZARE administrator", action: "LEARN_CONTENT_ARCHIVED", targetId: id, summary: "Archived Learn content " + clean(old.title, 160) + ".", createdAt: FieldValue.serverTimestamp() });
      return next;
    });
    return res.json({ content: archived });
  } catch (e) { return next(e); }
});