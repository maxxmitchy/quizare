import { Router } from "express";
import { FieldPath, FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminDb } from "../firebase.js";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import { matchesQuestionBankSearch } from "../domain/question-bank-search.js";
import { runIndexedQueryWithFallback } from "../domain/firestore-queries.js";

export const questionBankRouter = Router();
questionBankRouter.use(requireAuth, requireVerifiedEmail);

const fail = (res: import("express").Response, status: number, code: string, message: string) =>
  res.status(status).json({ error: { code, message } });
const clean = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";
const actor = (req: import("express").Request) => req.firebaseUser!;
const hasRole = (user: NonNullable<import("express").Request["firebaseUser"]>, role: string) =>
  user.admin === true || (Array.isArray(user.roles) && user.roles.includes(role));
const isModerator = (user: NonNullable<import("express").Request["firebaseUser"]>) =>
  hasRole(user, "MODERATOR") || hasRole(user, "ADMIN");

const publicQuestion = (id: string, data: FirebaseFirestore.DocumentData) => ({
  id,
  prompt: String(data.prompt ?? ""),
  options: Array.isArray(data.options) ? data.options : [],
  difficulty: data.difficulty,
  categoryId: String(data.categoryId ?? ""),
  categoryName: String(data.categoryName ?? ""),
  topicTag: String(data.topicTag ?? ""),
  sourceReference: String(data.sourceReference ?? ""),
  status: String(data.status ?? ""),
  reviewNote: String(data.reviewNote ?? ""),
  createdBy: String(data.createdBy ?? ""),
  createdByName: String(data.createdByName ?? "QUIZARE member"),
  reviewedAtMs: data.reviewedAt?.toMillis?.() ?? null,
  createdAtMs: data.createdAt?.toMillis?.() ?? 0,
});

const PAGE_SIZE = 25;
const SCAN_SIZE = 100;

type QuestionBankCursor = { updatedAtMs: number; id: string };
const encodeCursor = (cursor: QuestionBankCursor) =>
  Buffer.from(JSON.stringify(cursor)).toString("base64url");
const decodeCursor = (value: unknown): QuestionBankCursor | null => {
  if (typeof value !== "string" || value.length > 512) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as Partial<QuestionBankCursor>;
    if (!Number.isSafeInteger(parsed.updatedAtMs) || typeof parsed.id !== "string" || !parsed.id || parsed.id.length > 128) return null;
    return { updatedAtMs: parsed.updatedAtMs!, id: parsed.id };
  } catch { return null; }
};

questionBankRouter.get("/", async (req, res, next) => {
  try {
    const user = actor(req);
    const status = clean(req.query.status, 24).toUpperCase();
    const search = clean(req.query.q, 120).toLocaleLowerCase();
    const categoryId = clean(req.query.categoryId, 100);
    const difficulty = clean(req.query.difficulty, 24).toUpperCase();
    const ownOnly = req.query.mine === "true";
    const cursorValue = req.query.cursor;
    const cursor = cursorValue === undefined ? null : decodeCursor(cursorValue);
    if (cursorValue !== undefined && !cursor) return fail(res, 400, "INVALID_CURSOR", "The question-store page cursor is invalid. Refresh the library and try again.");
    if (status && !["PENDING_REVIEW", "APPROVED", "REJECTED", "CHANGES_REQUESTED", "ARCHIVED"].includes(status)) {
      return fail(res, 400, "INVALID_STATUS_FILTER", "Choose a valid question status.");
    }
    if (difficulty && !["FOUNDATIONAL", "INTERMEDIATE", "ADVANCED", "EXPERT"].includes(difficulty)) {
      return fail(res, 400, "INVALID_DIFFICULTY_FILTER", "Choose a valid difficulty.");
    }
    if (ownOnly && status && status !== "APPROVED" && !isModerator(user) && status !== "PENDING_REVIEW" && status !== "CHANGES_REQUESTED" && status !== "REJECTED") {
      return fail(res, 400, "INVALID_STATUS_FILTER", "Choose a valid submission status.");
    }

    const MAX_SCANS = 10;
    const matches = (doc: FirebaseFirestore.QueryDocumentSnapshot) => {
      const data = doc.data();
      const own = data.createdBy === user.uid;
      if (ownOnly && !own) return false;
      if (!ownOnly && !isModerator(user) && data.status !== "APPROVED") return false;
      if (status && (ownOnly || isModerator(user)) && data.status !== status) return false;
      if (categoryId && data.categoryId !== categoryId) return false;
      if (difficulty && data.difficulty !== difficulty) return false;
      if (search && !matchesQuestionBankSearch(data, search)) return false;
      return true;
    };

    const buildFilteredQuery = (): FirebaseFirestore.Query => {
      let query: FirebaseFirestore.Query = adminDb.collection("question_bank");
      if (ownOnly) {
        query = query.where("createdBy", "==", user.uid);
      } else {
        const effectiveStatus = isModerator(user) ? status : "APPROVED";
        if (effectiveStatus) {
          query = query.where("status", "==", effectiveStatus);
          if (categoryId) query = query.where("categoryId", "==", categoryId);
        }
      }
      return query.orderBy("updatedAt", "desc").orderBy(FieldPath.documentId(), "desc");
    };

    const buildUnfilteredQuery = (): FirebaseFirestore.Query =>
      adminDb.collection("question_bank")
        .orderBy("updatedAt", "desc")
        .orderBy(FieldPath.documentId(), "desc");

    const scanWithQuery = async (baseQuery: FirebaseFirestore.Query) => {
      const rows: FirebaseFirestore.QueryDocumentSnapshot[] = [];
      let scanCursor = cursor;
      let exhausted = false;
      let scans = 0;
      const needsInMemoryFilter = Boolean(search || difficulty || (ownOnly && (status || categoryId)) || (!ownOnly && isModerator(user) && !status && categoryId));
      const batchSize = needsInMemoryFilter ? SCAN_SIZE : PAGE_SIZE + 1;
      while (rows.length <= PAGE_SIZE && !exhausted && scans < MAX_SCANS) {
        scans += 1;
        let query = baseQuery.limit(batchSize);
        if (scanCursor) {
          query = baseQuery
            .startAfter(Timestamp.fromMillis(scanCursor.updatedAtMs), scanCursor.id)
            .limit(batchSize);
        }
        const page = await query.get();
        if (page.empty) { exhausted = true; break; }
        for (const doc of page.docs) {
          const updatedAtMs = doc.data().updatedAt?.toMillis?.() ?? 0;
          scanCursor = { updatedAtMs, id: doc.id };
          if (matches(doc)) rows.push(doc);
          if (rows.length > PAGE_SIZE) break;
        }
        if (rows.length > PAGE_SIZE) break;
        if (page.size < batchSize) exhausted = true;
      }
      return { rows, scanCursor, exhausted };
    };

    const { rows, scanCursor, exhausted } = await runIndexedQueryWithFallback(
      () => scanWithQuery(buildFilteredQuery()),
      () => scanWithQuery(buildUnfilteredQuery()),
    );

    const hasMore = rows.length > PAGE_SIZE || !exhausted;
    const visible = rows.slice(0, PAGE_SIZE);
    const last = visible[visible.length - 1];
    const lastCursor = rows.length > PAGE_SIZE && last
      ? { updatedAtMs: last.data().updatedAt?.toMillis?.() ?? 0, id: last.id }
      : (!exhausted ? scanCursor : null);
    return res.json({
      questions: visible.map((doc) => publicQuestion(doc.id, doc.data())),
      nextCursor: hasMore && lastCursor ? encodeCursor(lastCursor) : null,
      pageSize: PAGE_SIZE,
    });
  } catch (error) { next(error); }
});

questionBankRouter.post("/", async (req, res, next) => {
  try {
    const user = actor(req);
    const prompt = clean(req.body?.prompt, 1000);
    const options = Array.isArray(req.body?.options) ? req.body.options.map((value: unknown) => clean(value, 300)) : [];
    const correctOptionIndex = req.body?.correctOptionIndex;
    const explanation = clean(req.body?.explanation, 1200);
    const sourceReference = clean(req.body?.sourceReference, 500);
    const categoryId = clean(req.body?.categoryId, 100);
    const topicTag = clean(req.body?.topicTag, 100);
    const difficulty = req.body?.difficulty;
    if (prompt.length < 12 || options.length !== 4 || options.some((value: string) => value.length < 1) ||
      new Set(options.map((value: string) => value.toLocaleLowerCase())).size !== 4 ||
      !Number.isInteger(correctOptionIndex) || correctOptionIndex < 0 || correctOptionIndex > 3 ||
      explanation.length < 12 || sourceReference.length < 3 || !categoryId || !topicTag ||
      !["FOUNDATIONAL", "INTERMEDIATE", "ADVANCED", "EXPERT"].includes(difficulty)) {
      return fail(res, 400, "INVALID_QUESTION", "Provide a clear question, four distinct options, one correct answer, explanation, source, discipline, topic and difficulty.");
    }
    const [profile, category] = await Promise.all([
      adminDb.collection("users").doc(user.uid).get(),
      adminDb.collection("categories").doc(categoryId).get(),
    ]);
    if (!profile.exists || profile.data()?.suspended === true) return fail(res, 403, "ACCOUNT_NOT_ELIGIBLE", "An active QUIZARE profile is required to contribute questions.");
    if (!category.exists || category.data()?.moderationStatus !== "APPROVED") return fail(res, 422, "CATEGORY_NOT_APPROVED", "Choose an approved discipline.");
    const normalizedPrompt = prompt.toLocaleLowerCase().replace(/\s+/g, " ").trim();
    const possibleDuplicates = await adminDb.collection("question_bank").where("normalizedPrompt", "==", normalizedPrompt).limit(5).get();
    if (possibleDuplicates.docs.some((doc) => ["PENDING_REVIEW", "CHANGES_REQUESTED", "APPROVED"].includes(String(doc.data().status)))) {
      return fail(res, 409, "DUPLICATE_QUESTION", "A matching question is already in the store or awaiting review. Search the library before contributing another copy.");
    }
    const ref = adminDb.collection("question_bank").doc();
    const batch = adminDb.batch();
    batch.create(ref, {
      id: ref.id, prompt, normalizedPrompt, options, difficulty, categoryId,
      categoryName: clean(category.data()?.name, 100), topicTag,
      sourceReference, explanation, status: "PENDING_REVIEW",
      createdBy: user.uid, createdByName: clean(user.name || profile.data()?.displayName, 80) || "QUIZARE member",
      createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
    });
    batch.create(ref.collection("answer_key").doc("protected"), {
      questionId: ref.id, correctOptionIndex, createdAt: FieldValue.serverTimestamp(),
    });
    batch.create(adminDb.collection("audit_logs").doc(), {
      actorId: user.uid, actorName: clean(user.name, 80), action: "QUESTION_BANK_SUBMITTED",
      targetId: ref.id, summary: "Submitted a question to the central question store.", createdAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();
    return res.status(201).json({ id: ref.id, status: "PENDING_REVIEW", message: "Question submitted for independent moderation." });
  } catch (error) { next(error); }
});

questionBankRouter.get("/:questionId/quiz-payload", async (req, res, next) => {
  try {
    const questionId = clean(req.params.questionId, 128);
    const ref = adminDb.collection("question_bank").doc(questionId);
    const snapshot = await ref.get();
    if (!snapshot.exists) return fail(res, 404, "QUESTION_NOT_FOUND", "This question is no longer available.");
    const data = snapshot.data()!;
    if (data.status !== "APPROVED" && !(data.createdBy === actor(req).uid && data.status === "CHANGES_REQUESTED")) return fail(res, 409, "QUESTION_NOT_AVAILABLE", "Only approved questions or your returned submission can be opened.");
    const key = await ref.collection("answer_key").doc("protected").get();
    if (!key.exists || !Number.isInteger(key.data()?.correctOptionIndex)) return fail(res, 409, "QUESTION_KEY_MISSING", "This question is missing its protected answer key and cannot be reused.");
    return res.json({ question: publicQuestion(snapshot.id, data), answerKey: { correctOptionIndex: key.data()!.correctOptionIndex, explanation: data.explanation, sourceReference: data.sourceReference } });
  } catch (error) { next(error); }
});

questionBankRouter.patch("/:questionId", async (req, res, next) => {
  try {
    const user = actor(req);
    const questionId = clean(req.params.questionId, 128);
    const ref = adminDb.collection("question_bank").doc(questionId);
    const snapshot = await ref.get();
    if (!snapshot.exists) return fail(res, 404, "QUESTION_NOT_FOUND", "Question not found.");
    if (snapshot.data()?.createdBy !== user.uid) return fail(res, 403, "QUESTION_OWNER_REQUIRED", "Only the original contributor can edit this question.");
    if (snapshot.data()?.status !== "CHANGES_REQUESTED") return fail(res, 409, "QUESTION_NOT_EDITABLE", "Only questions returned for changes can be edited.");
    const prompt = clean(req.body?.prompt, 1000);
    const options = Array.isArray(req.body?.options) ? req.body.options.map((value: unknown) => clean(value, 300)) : [];
    const correctOptionIndex = req.body?.correctOptionIndex;
    const explanation = clean(req.body?.explanation, 1200);
    const sourceReference = clean(req.body?.sourceReference, 500);
    const categoryId = clean(req.body?.categoryId, 100);
    const topicTag = clean(req.body?.topicTag, 100);
    const difficulty = req.body?.difficulty;
    if (prompt.length < 12 || options.length !== 4 || options.some((value: string) => value.length < 1) ||
      new Set(options.map((value: string) => value.toLocaleLowerCase())).size !== 4 ||
      !Number.isInteger(correctOptionIndex) || correctOptionIndex < 0 || correctOptionIndex > 3 ||
      explanation.length < 12 || sourceReference.length < 3 || !categoryId || !topicTag ||
      !["FOUNDATIONAL", "INTERMEDIATE", "ADVANCED", "EXPERT"].includes(difficulty)) {
      return fail(res, 400, "INVALID_QUESTION", "Provide a clear question, four distinct options, one correct answer, explanation, source, discipline, topic and difficulty.");
    }
    const [category, duplicates] = await Promise.all([
      adminDb.collection("categories").doc(categoryId).get(),
      adminDb.collection("question_bank").where("normalizedPrompt", "==", prompt.toLocaleLowerCase().replace(/\s+/g, " ").trim()).limit(5).get(),
    ]);
    if (!category.exists || category.data()?.moderationStatus !== "APPROVED") return fail(res, 422, "CATEGORY_NOT_APPROVED", "Choose an approved discipline.");
    if (duplicates.docs.some((doc) => doc.id !== questionId && ["PENDING_REVIEW", "CHANGES_REQUESTED", "APPROVED"].includes(String(doc.data().status)))) {
      return fail(res, 409, "DUPLICATE_QUESTION", "A matching question already exists in the store.");
    }
    const keyRef = ref.collection("answer_key").doc("protected");
    await adminDb.runTransaction(async (tx) => {
      const key = await tx.get(keyRef);
      if (!key.exists) throw Object.assign(new Error("Protected answer key is missing."), { status: 409, code: "QUESTION_KEY_MISSING" });
      tx.update(ref, {
        prompt, normalizedPrompt: prompt.toLocaleLowerCase().replace(/\s+/g, " ").trim(), options,
        difficulty, categoryId, categoryName: clean(category.data()?.name, 100), topicTag,
        sourceReference, explanation, status: "PENDING_REVIEW", reviewNote: "",
        reviewedBy: null, reviewedAt: null, updatedAt: FieldValue.serverTimestamp(),
      });
      tx.update(keyRef, { correctOptionIndex, updatedAt: FieldValue.serverTimestamp() });
      tx.create(adminDb.collection("audit_logs").doc(), {
        actorId: user.uid, actorName: clean(user.name, 80), action: "QUESTION_BANK_RESUBMITTED",
        targetId: questionId, summary: "Updated a question returned for changes and resubmitted it.", createdAt: FieldValue.serverTimestamp(),
      });
    });
    return res.json({ id: questionId, status: "PENDING_REVIEW", message: "Updated question resubmitted for moderation." });
  } catch (error) { next(error); }
});

questionBankRouter.post("/bulk-review", async (req, res, next) => {
  try {
    const user = actor(req);
    if (!isModerator(user)) return fail(res, 403, "MODERATOR_REQUIRED", "Only a moderator can review question-store submissions.");
    const ids: string[] = Array.isArray(req.body?.questionIds)
      ? Array.from(new Set<string>(
          (req.body.questionIds as unknown[])
            .filter((value): value is string => typeof value === "string")
            .map((value) => value.trim())
            .filter((value) => value.length > 0),
        ))
      : [];
    const decision = req.body?.decision;
    const note = clean(req.body?.note, 800);
    if (ids.length < 1 || ids.length > 50 || ids.some((id) => id.length > 128) ||
      !["APPROVED", "REJECTED", "CHANGES_REQUESTED"].includes(decision) || note.length < 8) {
      return fail(res, 400, "INVALID_BULK_REVIEW", "Select 1–50 questions, choose a review decision and provide a note of at least eight characters.");
    }
    const refs = ids.map((id) => adminDb.collection("question_bank").doc(id));
    const status = decision as "APPROVED" | "REJECTED" | "CHANGES_REQUESTED";
    await adminDb.runTransaction(async (tx) => {
      const snapshots = await tx.getAll(...refs);
      const invalid = snapshots.find((snapshot) => !snapshot.exists ||
        !["PENDING_REVIEW", "CHANGES_REQUESTED"].includes(String(snapshot.data()?.status)));
      if (invalid) {
        throw Object.assign(new Error("Every selected question must exist and be awaiting moderation. Refresh the queue before retrying."), {
          status: 409, code: "BULK_REVIEW_CONFLICT",
        });
      }
      snapshots.forEach((snapshot) => {
        tx.update(snapshot.ref, {
          status, reviewNote: note, reviewedBy: user.uid,
          reviewedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
        });
        tx.create(adminDb.collection("audit_logs").doc(), {
          actorId: user.uid, actorName: clean(user.name, 80),
          action: "QUESTION_BANK_BULK_REVIEWED", targetId: snapshot.id,
          summary: `Bulk question-store decision: ${status}. ${note}`,
          createdAt: FieldValue.serverTimestamp(),
        });
      });
    });
    return res.json({ reviewedCount: ids.length, status, message: `${ids.length} questions marked ${status.toLocaleLowerCase().replaceAll("_", " ")}.` });
  } catch (error) { next(error); }
});

questionBankRouter.post("/:questionId/review", async (req, res, next) => {
  try {
    const user = actor(req);
    if (!isModerator(user)) return fail(res, 403, "MODERATOR_REQUIRED", "Only a moderator can approve or reject repository questions.");
    const questionId = clean(req.params.questionId, 128);
    const decision = req.body?.decision;
    const note = clean(req.body?.note, 800);
    if (!["APPROVED", "REJECTED", "CHANGES_REQUESTED"].includes(decision) || note.length < 8) {
      return fail(res, 400, "INVALID_REVIEW", "Choose an approval decision and provide a review note of at least eight characters.");
    }
    const ref = adminDb.collection("question_bank").doc(questionId);
    const result = await adminDb.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) throw Object.assign(new Error("Question not found."), { status: 404, code: "QUESTION_NOT_FOUND" });
      if (snapshot.data()?.status !== "PENDING_REVIEW" && snapshot.data()?.status !== "CHANGES_REQUESTED") {
        throw Object.assign(new Error("Only pending questions can be reviewed."), { status: 409, code: "QUESTION_NOT_PENDING" });
      }
      const status = decision === "CHANGES_REQUESTED" ? "CHANGES_REQUESTED" : decision;
      tx.update(ref, { status, reviewNote: note, reviewedBy: user.uid, reviewedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      tx.create(adminDb.collection("audit_logs").doc(), {
        actorId: user.uid, actorName: clean(user.name, 80), action: "QUESTION_BANK_REVIEWED",
        targetId: questionId, summary: `Question repository decision: ${status}. ${note}`, createdAt: FieldValue.serverTimestamp(),
      });
      return status;
    });
    return res.json({ id: questionId, status: result, message: `Question marked ${result.toLocaleLowerCase().replaceAll("_", " ")}.` });
  } catch (error) { next(error); }
});
