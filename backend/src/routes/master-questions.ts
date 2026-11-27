import { createHash, randomUUID } from "node:crypto";
import { Router, text, type Request } from "express";
import { FieldPath, FieldValue } from "firebase-admin/firestore";
import { adminDb } from "../firebase.js";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import { MasterQuestionStore, MasterQuestionStoreError } from "../repositories/master-question-store.js";
import { MasterQuestionRevisionStore, MasterQuestionRevisionError } from "../repositories/master-question-revision-store.js";
import { MasterQuestionWorkflowStore, MasterQuestionWorkflowError } from "../repositories/master-question-workflow-store.js";
import type { CanonicalQuestionContent, CanonicalQuestionDraft } from "../domain/master-question.js";
import { parseMasterQuestionCsv } from "../domain/master-question-import.js";
import { matchesMasterQuestionSearch, normalizeMasterQuestionSearchQuery } from "../domain/master-question-search.js";
import { MasterQuestionImportStore, MasterQuestionImportStoreError } from "../repositories/master-question-import-store.js";

const questionStore = new MasterQuestionStore(adminDb);
const revisionStore = new MasterQuestionRevisionStore(adminDb);
const workflowStore = new MasterQuestionWorkflowStore(adminDb);
const importStore = new MasterQuestionImportStore(adminDb);
export const masterQuestionsRouter = Router();
masterQuestionsRouter.use(requireAuth, requireVerifiedEmail);

type Actor = NonNullable<Request["firebaseUser"]>;
const isAdmin = (actor: Actor) =>
  actor.admin === true || (Array.isArray(actor.roles) && actor.roles.includes("ADMIN"));
const clean = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";
const fail = (res: import("express").Response, status: number, code: string, message: string) =>
  res.status(status).json({ error: { code, message } });

function requireAdministrator(actor: Actor, res: import("express").Response): boolean {
  if (isAdmin(actor)) return true;
  fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required to author canonical questions.");
  return false;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const hasOnly = (value: Record<string, unknown>, allowed: string[]) =>
  Object.keys(value).every((key) => allowed.includes(key));

function parseDraft(value: unknown): CanonicalQuestionDraft | null {
  if (!isObject(value) || !hasOnly(value, ["questionType", "stem", "options", "explanation", "difficulty", "taxonomy", "tags", "provenance"])) return null;
  if (!Array.isArray(value.options) || value.options.some((option) =>
    !isObject(option) || !hasOnly(option, ["id", "text"]))) return null;
  if (!isObject(value.taxonomy) || !hasOnly(value.taxonomy, ["subjectId", "topicId", "subtopicId"])) return null;
  if (!isObject(value.provenance) || !hasOnly(value.provenance, [
    "sourceTitle", "sourceUrl", "sourceReference", "authorOrPublisher", "rightsState",
    "licenceName", "licenceUrl", "attributionText", "permissionEvidenceRef",
  ])) return null;
  return value as unknown as CanonicalQuestionDraft;
}

function parseAnswerIds(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 8 ||
      value.some((item) => typeof item !== "string" || item.length > 128)) return null;
  return value as string[];
}

async function writeAudit(actor: Actor, action: string, targetId: string, summary: string) {
  await adminDb.collection("audit_logs").add({
    actorId: actor.uid,
    actorName: clean(actor.name || actor.email?.split("@")[0] || "QUIZARE administrator", 80),
    action,
    targetId,
    summary,
    createdAt: FieldValue.serverTimestamp(),
  });
}

function handleStoreError(error: unknown, res: import("express").Response) {
  if (error instanceof MasterQuestionStoreError || error instanceof MasterQuestionRevisionError || error instanceof MasterQuestionWorkflowError || error instanceof MasterQuestionImportStoreError) {
    fail(res, error.status, error.code, error.message);
    return true;
  }
  return false;
}


/**
 * CSV preview persists a reviewable import batch, but deliberately creates no
 * canonical questions. Correct answers are stored in a separate protected path.
 */
masterQuestionsRouter.post("/imports/preview", text({ type: ["text/csv", "text/plain"], limit: "1mb" }), async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!requireAdministrator(actor, res)) return;
    if (typeof req.body !== "string" || (req.query.sourceName !== undefined && typeof req.query.sourceName !== "string")) {
      return fail(res, 400, "INVALID_IMPORT_PAYLOAD", "Send a raw text/csv request body and an optional sourceName query parameter.");
    }
    const parsed = parseMasterQuestionCsv(req.body);
    if (!parsed.validCsv) {
      return res.status(422).json({ error: { code: "INVALID_CSV", message: "The CSV could not be previewed.", issues: parsed.issues } });
    }

    // Bounded parallelism protects Firestore from a 200-row preview burst.
    let duplicateCursor = 0;
    const duplicateWorkers = Array.from({ length: Math.min(8, parsed.rows.length) }, async () => {
      while (duplicateCursor < parsed.rows.length) {
        const row = parsed.rows[duplicateCursor++]!;
        if (row.status !== "READY") continue;
        const matches = await questionStore.findDuplicateMatches(row.draft);
        row.libraryMatches = matches;
        if (matches.exact.length) {
          row.status = "DUPLICATE";
          row.issues.push({
            path: "stem",
            code: "DUPLICATE_IN_LIBRARY",
            message: "An equivalent question already exists in the canonical library. Review the matching question before importing.",
          });
        }
      }
    });
    await Promise.all(duplicateWorkers);

    const batchId = "mqi_" + randomUUID().replaceAll("-", "");
    const preview = await importStore.createPreview({
      batchId,
      actorId: actor.uid,
      sourceName: clean(req.query.sourceName || "question-import.csv", 120),
      rows: parsed.rows,
    });
    await writeAudit(actor, "MASTER_QUESTION_IMPORT_PREVIEWED", batchId,
      `Previewed ${preview.counts.total} rows: ${preview.counts.ready} ready, ${preview.counts.invalid} invalid, ${preview.counts.duplicate} exact duplicates, ${preview.counts.possibleDuplicate} possible duplicates.`);
    return res.status(201).json({
      batchId: preview.batchId,
      status: "PREVIEWED",
      counts: preview.counts,
      rows: parsed.rows.map((row) => ({
        rowNumber: row.rowNumber,
        status: row.status,
        stem: row.draft.stem,
        questionType: row.draft.questionType,
        options: row.draft.options,
        explanation: row.draft.explanation,
        difficulty: row.draft.difficulty,
        taxonomy: row.draft.taxonomy,
        tags: row.draft.tags,
        provenance: row.draft.provenance,
        issues: row.issues,
        libraryMatches: row.libraryMatches ?? { exact: [], possible: [] },
      })),
      publicationState: "NOT_CREATED",
    });
  } catch (error) {
    if (error instanceof Error && "status" in error && "code" in error &&
        typeof error.status === "number" && typeof error.code === "string") {
      return fail(res, error.status, error.code, error.message);
    }
    next(error);
  }
});


/** Recent import batches let administrators recover after navigation or browser restarts. */
masterQuestionsRouter.get("/imports/admin/list", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!requireAdministrator(actor, res)) return;
    const batches = await importStore.listBatches(50);
    return res.json({
      batches: batches.map((batch) => ({
        id: batch.id,
        sourceName: batch.sourceName,
        status: batch.status,
        counts: batch.counts,
        stagingSummary: batch.stagingSummary ?? { staged: 0, failed: 0, remaining: 0 },
        createdAtMs: batch.createdAtMs ?? null,
        createdAt: batch.createdAt ?? null,
      })),
    });
  } catch (error) {
    if (handleStoreError(error, res)) return;
    next(error);
  }
});

/** Retrieve a persisted import preview without ever returning its protected answer keys. */
masterQuestionsRouter.get("/imports/:batchId", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!requireAdministrator(actor, res)) return;
    const batchId = clean(req.params.batchId, 64);
    const stored = await importStore.getBatch(batchId);
    if (!stored) return fail(res, 404, "IMPORT_BATCH_NOT_FOUND", "The requested import batch was not found.");
    return res.json({
      batchId,
      status: stored.batch.status,
      sourceName: stored.batch.sourceName,
      counts: stored.batch.counts,
      stagingSummary: stored.batch.stagingSummary ?? { staged: 0, failed: 0, remaining: Number((stored.batch.counts as { ready?: number } | undefined)?.ready ?? 0) },
      rows: stored.rows.map((row) => ({
        rowNumber: row.rowNumber,
        status: row.status,
        draft: row.draft,
        issues: row.issues,
        libraryMatches: row.libraryMatches ?? { exact: [], possible: [] },
        questionId: row.questionId ?? null,
        stagingError: row.stagingError ?? null,
      })),
    });
  } catch (error) {
    if (handleStoreError(error, res)) return;
    next(error);
  }
});

/**
 * Stage every READY row as a canonical DRAFT. Each row is independently
 * recoverable: deterministic IDs plus import provenance make retries safe
 * if a process stops after canonical creation but before row-state persistence.
 */
masterQuestionsRouter.post("/imports/:batchId/stage", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!requireAdministrator(actor, res)) return;
    if (req.body !== undefined && (!isObject(req.body) || Object.keys(req.body).length > 0)) {
      return fail(res, 400, "INVALID_STAGE_PAYLOAD", "The staging request does not accept a body.");
    }
    const batchId = clean(req.params.batchId, 64);
    const stored = await importStore.getBatch(batchId);
    if (!stored) return fail(res, 404, "IMPORT_BATCH_NOT_FOUND", "The requested import batch was not found.");

    let stagedThisRun = 0;
    let failedThisRun = 0;
    for (const row of stored.rows) {
      if (row.status !== "READY" && row.status !== "STAGING_FAILED") continue;
      const rowNumber = Number(row.rowNumber);
      try {
        const correctOptionIds = await importStore.getProtectedAnswerKey(batchId, rowNumber);
        if (!correctOptionIds) {
          await importStore.markRowFailed(batchId, rowNumber, "PROTECTED_ANSWER_KEY_MISSING", "The protected answer key for this row is missing or invalid.");
          failedThisRun += 1;
          continue;
        }
        const questionId = "mq_imp_" + createHash("sha256").update(batchId + ":" + rowNumber).digest("hex").slice(0, 32);
        const question = await questionStore.createDraft({
          id: questionId,
          actorId: actor.uid,
          draft: row.draft as CanonicalQuestionDraft,
          correctOptionIds,
          changeSummary: "Staged from administrator-reviewed CSV import batch",
          importSource: { batchId, rowNumber },
        });
        await importStore.markRowStaged(batchId, rowNumber, question.id, actor.uid);
        stagedThisRun += 1;
      } catch (error) {
        const code = error instanceof MasterQuestionStoreError ? error.code : "STAGING_FAILED";
        const message = error instanceof MasterQuestionStoreError
          ? error.message
          : "This row could not be staged. Retry after checking taxonomy and server availability.";
        await importStore.markRowFailed(batchId, rowNumber, code, message);
        failedThisRun += 1;
      }
    }

    const refreshed = await importStore.getBatch(batchId);
    if (!refreshed) return fail(res, 404, "IMPORT_BATCH_NOT_FOUND", "The requested import batch was not found.");
    const staged = refreshed.rows.filter((row) => row.status === "STAGED").length;
    const failed = refreshed.rows.filter((row) => row.status === "STAGING_FAILED").length;
    const readyTotal = Number((refreshed.batch.counts as { ready?: number } | undefined)?.ready ?? 0);
    const remaining = Math.max(0, readyTotal - staged - failed);
    const status = failed > 0 ? (staged > 0 ? "PARTIALLY_STAGED" : "STAGING_FAILED")
      : staged === readyTotal ? "STAGED" : "PREVIEWED";
    await importStore.updateBatchStatus(batchId, status, { staged, failed, remaining });
    await writeAudit(actor, "MASTER_QUESTION_IMPORT_STAGED", batchId,
      `Staging run completed: ${stagedThisRun} newly staged, ${failedThisRun} failed; ${staged} total staged.`);
    return res.json({
      batchId, status,
      stagingSummary: { staged, failed, remaining, stagedThisRun, failedThisRun },
      rows: refreshed.rows.map((row) => ({
        rowNumber: row.rowNumber, status: row.status, questionId: row.questionId ?? null,
        stagingError: row.stagingError ?? null,
      })),
      publicationState: "UNPUBLISHED",
      reviewState: "DRAFT",
    });
  } catch (error) {
    if (handleStoreError(error, res)) return;
    next(error);
  }
});

masterQuestionsRouter.post("/", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!requireAdministrator(actor, res)) return;
    if (!isObject(req.body) || !hasOnly(req.body, ["draft", "correctOptionIds", "changeSummary"])) {
      return fail(res, 400, "INVALID_QUESTION_PAYLOAD", "Provide only draft content, correctOptionIds and changeSummary.");
    }
    const draft = parseDraft(req.body.draft);
    const correctOptionIds = parseAnswerIds(req.body.correctOptionIds);
    const changeSummary = clean(req.body.changeSummary, 500);
    if (!draft || !correctOptionIds || changeSummary.length < 8) {
      return fail(res, 400, "INVALID_QUESTION_PAYLOAD", "Provide a valid question draft, one or more correct option IDs and a change summary of at least eight characters.");
    }
    const id = "mq_" + randomUUID().replaceAll("-", "");
    const question = await questionStore.createDraft({
      id, actorId: actor.uid, draft, correctOptionIds, changeSummary,
    });
    await writeAudit(actor, "MASTER_QUESTION_CREATED", id, "Created a new canonical question draft.");
    return res.status(201).json({ question });
  } catch (error) {
    if (handleStoreError(error, res)) return;
    next(error);
  }
});


masterQuestionsRouter.post("/:questionId/revisions", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!requireAdministrator(actor, res)) return;
    if (!isObject(req.body) || !hasOnly(req.body, ["expectedVersion", "draft", "correctOptionIds", "changeSummary"])) {
      return fail(res, 400, "INVALID_REVISION_PAYLOAD", "Provide only expectedVersion, draft, correctOptionIds and changeSummary.");
    }
    const draft = parseDraft(req.body.draft);
    const correctOptionIds = parseAnswerIds(req.body.correctOptionIds);
    const expectedVersion = req.body.expectedVersion;
    const changeSummary = clean(req.body.changeSummary, 500);
    if (!draft || !correctOptionIds || !Number.isSafeInteger(expectedVersion) || (expectedVersion as number) < 1 || changeSummary.length < 8) {
      return fail(res, 400, "INVALID_REVISION_PAYLOAD", "Provide a valid draft, protected answer key, positive expected version and change summary of at least eight characters.");
    }
    const question = await revisionStore.appendDraftVersion({
      questionId: clean(req.params.questionId, 128), expectedVersion: expectedVersion as number,
      actorId: actor.uid, draft, correctOptionIds, changeSummary,
    });
    await writeAudit(actor, "MASTER_QUESTION_REVISED", question.id,
      `Created canonical question version ${question.version}.`);
    return res.status(201).json({ question });
  } catch (error) {
    if (handleStoreError(error, res)) return;
    next(error);
  }
});

masterQuestionsRouter.post("/:questionId/submit-for-review", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!requireAdministrator(actor, res)) return;
    if (!isObject(req.body) || !hasOnly(req.body, ["expectedVersion"]) ||
        !Number.isSafeInteger(req.body.expectedVersion) || (req.body.expectedVersion as number) < 1) {
      return fail(res, 400, "INVALID_SUBMISSION", "Provide only a positive expectedVersion.");
    }
    const question = await workflowStore.submitForReview({
      questionId: clean(req.params.questionId, 128),
      expectedVersion: req.body.expectedVersion as number,
      actorId: actor.uid,
    });
    return res.json({ question });
  } catch (error) {
    if (handleStoreError(error, res)) return;
    next(error);
  }
});

masterQuestionsRouter.post("/:questionId/review", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    const roles = Array.isArray(actor.roles) ? actor.roles : [];
    if (isAdmin(actor) || !roles.includes("REVIEWER") || roles.includes("MODERATOR")) {
      return fail(res, 403, "INDEPENDENT_REVIEWER_REQUIRED", "A reviewer-only account must decide canonical question reviews; administrators and moderators cannot substitute.");
    }
    const selectedOptionIds = isObject(req.body) ? parseAnswerIds(req.body.selectedOptionIds) : null;
    if (!isObject(req.body) || !hasOnly(req.body, ["questionVersion", "decision", "note", "selectedOptionIds"]) ||
        !Number.isSafeInteger(req.body.questionVersion) || (req.body.questionVersion as number) < 1 ||
        !["APPROVED", "REJECTED", "CHANGES_REQUESTED"].includes(String(req.body.decision)) ||
        clean(req.body.note, 800).length < 8 || !selectedOptionIds) {
      return fail(res, 400, "INVALID_REVIEW_DECISION", "Provide a questionVersion, supported decision, one or more selected answer option IDs and a review note of 8–800 characters.");
    }
    const decision = await workflowStore.decideReview({
      questionId: clean(req.params.questionId, 128),
      questionVersion: req.body.questionVersion as number,
      reviewerId: actor.uid,
      decision: req.body.decision as "APPROVED" | "REJECTED" | "CHANGES_REQUESTED",
      selectedOptionIds,
      note: clean(req.body.note, 800),
    });
    return res.json({ decision });
  } catch (error) {
    if (handleStoreError(error, res)) return;
    next(error);
  }
});

masterQuestionsRouter.post("/:questionId/publish", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!requireAdministrator(actor, res)) return;
    if (!isObject(req.body) || !hasOnly(req.body, ["expectedVersion"]) ||
        !Number.isSafeInteger(req.body.expectedVersion) || (req.body.expectedVersion as number) < 1) {
      return fail(res, 400, "INVALID_PUBLICATION", "Provide only a positive expectedVersion.");
    }
    const question = await workflowStore.publish({
      questionId: clean(req.params.questionId, 128),
      expectedVersion: req.body.expectedVersion as number,
      actorId: actor.uid,
    });
    return res.json({ question });
  } catch (error) {
    if (handleStoreError(error, res)) return;
    next(error);
  }
});

/** Administrator editorial queue. Reviewers see pending items only; protected keys are never returned. */
masterQuestionsRouter.get("/admin/list", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    const roles = Array.isArray(actor.roles) ? actor.roles : [];
    const admin = isAdmin(actor);
    const reviewer = roles.includes("REVIEWER") && !roles.includes("MODERATOR");
    if (!admin && !reviewer) return fail(res, 403, "EDITORIAL_ACCESS_REQUIRED", "Canonical question editorial access is required.");
    const status = clean(req.query.status, 24).toUpperCase();
    const searchText = clean(req.query.q, 120);
    const terms = normalizeMasterQuestionSearchQuery(searchText).filter((term) => term.length >= 2);
    if (terms.length > 8) return fail(res, 400, "TOO_MANY_SEARCH_TERMS", "Use no more than eight search terms.");
    if (searchText && terms.length === 0) return fail(res, 400, "INVALID_SEARCH_QUERY", "Enter at least one searchable term containing two or more characters.");
    const allowed = ["DRAFT", "PENDING_REVIEW", "CHANGES_REQUESTED", "APPROVED", "REJECTED", "PUBLISHED"];
    if (status && !allowed.includes(status)) return fail(res, 400, "INVALID_STATUS_FILTER", "Choose a valid editorial status.");
    const queryKey = JSON.stringify({ status, terms, reviewer: admin ? null : actor.uid });
    let cursor: { lastId: string; queryKey: string } | null = null;
    if (req.query.cursor !== undefined) {
      try {
        const decoded = JSON.parse(Buffer.from(String(req.query.cursor), "base64url").toString("utf8"));
        if (!decoded || typeof decoded.lastId !== "string" || decoded.lastId.length > 128 ||
            decoded.queryKey !== queryKey || String(req.query.cursor).length > 512) throw new Error("invalid");
        cursor = { lastId: decoded.lastId, queryKey };
      } catch {
        return fail(res, 400, "INVALID_CURSOR", "The editorial cursor is invalid or belongs to different filters. Start a new search.");
      }
    }
    const pageSize = 50;
    const scanLimit = 1000;
    let base: FirebaseFirestore.Query = adminDb.collection("master_questions");
    if (terms[0]) base = base.where("searchTokens", "array-contains", terms[0].slice(0, 32));
    const ordered = base.orderBy(FieldPath.documentId(), "asc");
    const matches: FirebaseFirestore.QueryDocumentSnapshot[] = [];
    let lastScannedId = cursor?.lastId ?? "";
    let scanned = 0;
    let exhausted = false;
    while (matches.length <= pageSize && scanned < scanLimit && !exhausted) {
      const batchSize = Math.min(100, scanLimit - scanned);
      const pageQuery = lastScannedId ? ordered.startAfter(lastScannedId) : ordered;
      const page = await pageQuery.limit(batchSize).get();
      if (page.empty) { exhausted = true; break; }
      for (const doc of page.docs) {
        lastScannedId = doc.id;
        scanned += 1;
        const data = doc.data();
        if (!admin && (data.reviewState !== "PENDING_REVIEW" || data.createdBy === actor.uid)) continue;
        if (status === "PUBLISHED" ? data.publicationState !== "PUBLISHED" : status && data.reviewState !== status) continue;
        if (terms.length && !matchesMasterQuestionSearch(data as CanonicalQuestionContent, data.provenance, terms)) continue;
        matches.push(doc);
        if (matches.length > pageSize) break;
      }
      if (page.size < batchSize) exhausted = true;
    }
    const hasMore = matches.length > pageSize || (!exhausted && scanned >= scanLimit);
    const visible = matches.slice(0, pageSize);
    const lastVisibleId = visible[visible.length - 1]?.id;
    const nextAfter = matches.length > pageSize ? lastVisibleId : lastScannedId;
    const nextCursor = hasMore && nextAfter
      ? Buffer.from(JSON.stringify({ lastId: nextAfter, queryKey })).toString("base64url")
      : null;
    return res.json({ questions: visible.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id, version: data.version, stem: data.stem, questionType: data.questionType,
        difficulty: data.difficulty, taxonomy: data.taxonomy, tags: data.tags,
        provenance: data.provenance, reviewState: data.reviewState,
        publicationState: data.publicationState, publishedVersion: data.publishedVersion ?? null,
        createdBy: data.createdBy, updatedAtMs: data.updatedAtMs,
      };
    }), pageSize, nextCursor, scanned });  } catch (error) { next(error); }
});

/** Admin-only detail endpoint; reviewers receive the version content but never the answer key. */
masterQuestionsRouter.get("/:questionId/admin-detail", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    const roles = Array.isArray(actor.roles) ? actor.roles : [];
    const admin = isAdmin(actor);
    const reviewer = roles.includes("REVIEWER") && !roles.includes("MODERATOR");
    if (!admin && !reviewer) return fail(res, 403, "EDITORIAL_ACCESS_REQUIRED", "Canonical question editorial access is required.");
    const questionId = clean(req.params.questionId, 128);
    const question = await questionStore.getQuestion(questionId);
    if (!question) return fail(res, 404, "QUESTION_NOT_FOUND", "The canonical question was not found.");
    const reviewableVersion = question.reviewState === "PENDING_REVIEW" &&
      (question.publicationState === "UNPUBLISHED" ||
        (question.publicationState === "PUBLISHED" && Number.isSafeInteger(question.publishedVersion) &&
          question.publishedVersion! < question.version));
    if (!admin && (!reviewableVersion || question.createdBy === actor.uid)) {
      return fail(res, 404, "QUESTION_NOT_FOUND", "No reviewable question was found.");
    }
    const [version, reviews, answerKey] = await Promise.all([
      questionStore.getVersion(questionId, question.version),
      adminDb.collection("master_questions").doc(questionId).collection("reviews").orderBy("decidedAtMs", "desc").limit(20).get(),
      admin ? questionStore.getProtectedAnswerKey(questionId, question.version) : Promise.resolve(null),
    ]);
    if (!version) return fail(res, 409, "QUESTION_VERSION_MISSING", "The current immutable question version is missing.");
    return res.json({
      question: { ...question, searchTokens: undefined },
      version,
      reviews: reviews.docs.map((doc) => doc.data()),
      ...(admin && answerKey ? { correctOptionIds: answerKey.correctOptionIds } : {}),
    });
  } catch (error) { next(error); }
});

/** Active taxonomy is safe for authenticated creators to browse and use as search filters. */
masterQuestionsRouter.get("/taxonomy", async (_req, res, next) => {
  try {
    const snapshot = await adminDb.collection("question_taxonomy").where("active", "==", true).get();
    const levelOrder = { SUBJECT: 0, TOPIC: 1, SUBTOPIC: 2 } as const;
    const nodes = snapshot.docs.map((doc) => {
      const node = doc.data();
      return {
        id: doc.id,
        name: String(node.name ?? ""),
        slug: String(node.slug ?? ""),
        level: node.level,
        parentId: typeof node.parentId === "string" ? node.parentId : null,
        ...(typeof node.description === "string" ? { description: node.description } : {}),
        sortOrder: Number.isSafeInteger(node.sortOrder) ? node.sortOrder : 0,
      };
    }).filter((node) => ["SUBJECT", "TOPIC", "SUBTOPIC"].includes(String(node.level)))
      .sort((a, b) => levelOrder[a.level as keyof typeof levelOrder] - levelOrder[b.level as keyof typeof levelOrder] ||
        a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    return res.json({ nodes });
  } catch (error) { next(error); }
});

/**
 * Creator-facing search returns only the exact immutable version currently
 * published and approved. Protected answer-key documents are never read here.
 */
masterQuestionsRouter.get("/search", async (req, res, next) => {
  try {
    const searchText = clean(req.query.q, 120);
    const terms = normalizeMasterQuestionSearchQuery(searchText).filter((term) => term.length >= 2);
    if (terms.length > 8) return fail(res, 400, "TOO_MANY_SEARCH_TERMS", "Use no more than eight search terms.");
    if (searchText && terms.length === 0) return fail(res, 400, "INVALID_SEARCH_QUERY", "Enter at least one searchable term containing two or more characters.");

    const filters = {
      subjectId: clean(req.query.subjectId, 80),
      topicId: clean(req.query.topicId, 80),
      subtopicId: clean(req.query.subtopicId, 80),
      difficulty: clean(req.query.difficulty, 24).toUpperCase(),
      questionType: clean(req.query.questionType, 24).toUpperCase(),
    };
    if (filters.difficulty && !["FOUNDATIONAL", "INTERMEDIATE", "ADVANCED", "EXPERT"].includes(filters.difficulty)) {
      return fail(res, 400, "INVALID_DIFFICULTY_FILTER", "Choose a valid question difficulty.");
    }
    if (filters.questionType && !["SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE"].includes(filters.questionType)) {
      return fail(res, 400, "INVALID_QUESTION_TYPE_FILTER", "Choose a valid question format.");
    }

    const queryKey = JSON.stringify({ terms, ...filters });
    let cursor: { lastId: string; queryKey: string } | null = null;
    if (req.query.cursor !== undefined) {
      try {
        const decoded = JSON.parse(Buffer.from(String(req.query.cursor), "base64url").toString("utf8"));
        if (!decoded || typeof decoded.lastId !== "string" || decoded.lastId.length > 128 ||
            decoded.queryKey !== queryKey || String(req.query.cursor).length > 512) throw new Error("invalid");
        cursor = { lastId: decoded.lastId, queryKey };
      } catch {
        return fail(res, 400, "INVALID_CURSOR", "The search cursor is invalid or belongs to different filters. Start a new search.");
      }
    }

    const pageSize = 20;
    const scanLimit = 1000;
    let base: FirebaseFirestore.Query = adminDb.collection("master_questions");
    const firstTerm = terms[0];
    if (firstTerm !== undefined) base = base.where("searchTokens", "array-contains", firstTerm.slice(0, 32));
    const query = base.orderBy(FieldPath.documentId(), "asc");

    const matches: Array<{ id: string; version: FirebaseFirestore.DocumentData; publishedVersion: number }> = [];
    let lastScannedId = cursor?.lastId ?? "";
    let scanned = 0;
    let exhausted = false;
    while (matches.length <= pageSize && scanned < scanLimit && !exhausted) {
      const batchSize = Math.min(100, scanLimit - scanned);
      const pageQuery = lastScannedId ? query.startAfter(lastScannedId) : query;
      const page = await pageQuery.limit(batchSize).get();
      if (page.empty) { exhausted = true; break; }
      const versionRefs = page.docs.flatMap((doc) => {
        const record = doc.data();
        const publishedVersion = Number(record.publishedVersion);
        return record.publicationState === "PUBLISHED" &&
          Number.isSafeInteger(publishedVersion) && publishedVersion >= 1
          ? [doc.ref.collection("versions").doc(String(publishedVersion))]
          : [];
      });
      // Fetch immutable version snapshots in one bounded Firestore round trip per page,
      // rather than serially reading each published question in a 5,000+ item pool.
      const versionSnapshots = versionRefs.length ? await adminDb.getAll(...versionRefs) : [];
      let versionIndex = 0;
      for (const doc of page.docs) {
        lastScannedId = doc.id;
        scanned += 1;
        const record = doc.data();
        if (record.publicationState !== "PUBLISHED") continue;
        const publishedVersion = Number(record.publishedVersion);
        if (!Number.isSafeInteger(publishedVersion) || publishedVersion < 1) continue;
        const versionSnapshot = versionSnapshots[versionIndex++];
        if (!versionSnapshot?.exists) continue;
        const version = versionSnapshot.data()!;
        const content = version.content as import("../domain/master-question.js").CanonicalQuestionContent;
        const provenance = version.provenance as import("../domain/master-question.js").QuestionProvenance;
        if (!content || !provenance || !matchesMasterQuestionSearch(content, provenance, terms)) continue;
        if (filters.subjectId && content.taxonomy.subjectId !== filters.subjectId) continue;
        if (filters.topicId && content.taxonomy.topicId !== filters.topicId) continue;
        if (filters.subtopicId && content.taxonomy.subtopicId !== filters.subtopicId) continue;
        if (filters.difficulty && content.difficulty !== filters.difficulty) continue;
        if (filters.questionType && content.questionType !== filters.questionType) continue;
        matches.push({ id: doc.id, version, publishedVersion });
        if (matches.length > pageSize) break;
      }
      if (matches.length > pageSize) break;
      if (page.size < batchSize) exhausted = true;
    }

    const visible = matches.slice(0, pageSize);
    const hasMore = matches.length > pageSize || (!exhausted && scanned >= scanLimit);
    const nextCursor = hasMore
      ? Buffer.from(JSON.stringify({
          lastId: matches.length > pageSize ? (visible.at(-1)?.id ?? lastScannedId) : lastScannedId,
          queryKey,
        })).toString("base64url")
      : null;
    return res.json({
      questions: visible.map(({ id, version, publishedVersion }) => {
        const content = version.content as import("../domain/master-question.js").CanonicalQuestionContent;
        return {
          id, version: publishedVersion, questionType: content.questionType,
          stem: content.stem, options: content.options, explanation: content.explanation,
          difficulty: content.difficulty, taxonomy: content.taxonomy, tags: content.tags,
          provenance: {
            sourceTitle: version.provenance.sourceTitle,
            ...(version.provenance.sourceUrl ? { sourceUrl: version.provenance.sourceUrl } : {}),
            ...(version.provenance.sourceReference ? { sourceReference: version.provenance.sourceReference } : {}),
            ...(version.provenance.authorOrPublisher ? { authorOrPublisher: version.provenance.authorOrPublisher } : {}),
            ...(version.provenance.attributionText ? { attributionText: version.provenance.attributionText } : {}),
            rightsState: version.provenance.rightsState,
            ...(version.provenance.licenceName ? { licenceName: version.provenance.licenceName } : {}),
            ...(version.provenance.licenceUrl ? { licenceUrl: version.provenance.licenceUrl } : {}),
          },
          reviewState: "APPROVED", publicationState: "PUBLISHED",
        };
      }),
      pageSize, nextCursor,
      scanned,
    });
  } catch (error) { next(error); }
});

masterQuestionsRouter.get("/:questionId/versions", async (req, res, next) => {
  try {
    if (!requireAdministrator(req.firebaseUser!, res)) return;
    const questionId = clean(req.params.questionId, 128);
    const question = await questionStore.getQuestion(questionId);
    if (!question) return fail(res, 404, "QUESTION_NOT_FOUND", "The canonical question does not exist.");
    const versions = await questionStore.listVersions(questionId);
    return res.json({ questionId, currentVersion: question.version, versions });
  } catch (error) { next(error); }
});

masterQuestionsRouter.get("/:questionId", async (req, res, next) => {
  try {
    if (!requireAdministrator(req.firebaseUser!, res)) return;
    const question = await questionStore.getQuestion(clean(req.params.questionId, 128));
    if (!question) return fail(res, 404, "QUESTION_NOT_FOUND", "The canonical question does not exist.");
    return res.json({ question });
  } catch (error) { next(error); }
});

masterQuestionsRouter.post("/:questionId/revisions", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!requireAdministrator(actor, res)) return;
    if (!isObject(req.body) || !hasOnly(req.body, ["expectedVersion", "draft", "correctOptionIds", "changeSummary"])) {
      return fail(res, 400, "INVALID_REVISION_PAYLOAD", "Provide only expectedVersion, draft, correctOptionIds and changeSummary.");
    }
    const draft = parseDraft(req.body.draft);
    const correctOptionIds = parseAnswerIds(req.body.correctOptionIds);
    const changeSummary = clean(req.body.changeSummary, 500);
    if (!draft || !correctOptionIds || changeSummary.length < 8 || !Number.isSafeInteger(req.body.expectedVersion)) {
      return fail(res, 400, "INVALID_REVISION_PAYLOAD", "Provide a valid expectedVersion, question draft, answer key and change summary.");
    }
    const question = await revisionStore.appendDraftVersion({
      questionId: clean(req.params.questionId, 128),
      expectedVersion: req.body.expectedVersion as number,
      actorId: actor.uid,
      draft,
      correctOptionIds,
      changeSummary,
    });
    await writeAudit(actor, "MASTER_QUESTION_REVISED", question.id, `Appended canonical question version ${question.version}.`);
    return res.json({ question });
  } catch (error) {
    if (handleStoreError(error, res)) return;
    next(error);
  }
});
