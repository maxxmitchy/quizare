import { randomUUID } from "node:crypto";
import { Router, type Request } from "express";
import { FieldPath } from "firebase-admin/firestore";
import { adminDb } from "../firebase.js";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import { answerSelectionMatchesProtectedKey, validateIndependentAnswerSelection } from "../domain/master-question.js";
import { collectBoundedQueryPages, readInBatches, runIndexedQueryWithFallback } from "../domain/firestore-queries.js";

export const learningPracticeRouter = Router();
learningPracticeRouter.use(requireAuth, requireVerifiedEmail);
type Actor = NonNullable<Request["firebaseUser"]>;
const fail = (res: import("express").Response, status: number, code: string, message: string) =>
  res.status(status).json({ error: { code, message } });
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const safeQuestion = (id: string, version: number, content: Record<string, any>) => ({
  id, version, questionType: content.questionType, stem: content.stem,
  options: content.options, difficulty: content.difficulty,
  taxonomy: content.taxonomy, tags: content.tags ?? [],
});

learningPracticeRouter.post("/sessions", async (req, res, next) => {
  try {
    const body = req.body;
    if (!isRecord(body) || Object.keys(body).some((key) => !["topicId", "mode", "questionCount"].includes(key)) ||
        typeof body.topicId !== "string" || !/^[a-z0-9][a-z0-9_-]{1,79}$/.test(body.topicId) ||
        !["PRACTICE", "MOCK"].includes(String(body.mode)) ||
        (body.questionCount !== undefined && (!Number.isSafeInteger(body.questionCount) || Number(body.questionCount) < 5 || Number(body.questionCount) > 20))) {
      return fail(res, 400, "INVALID_PRACTICE_SESSION", "Choose a valid topic, practice or mock mode, and 5–20 questions.");
    }
    const topicSnap = await adminDb.collection("question_taxonomy").doc(body.topicId).get();
    const topic = topicSnap.data();
    if (!topicSnap.exists || topic?.active !== true || topic.level !== "TOPIC") {
      return fail(res, 404, "TOPIC_NOT_FOUND", "This published study topic is not available.");
    }
    const count = body.questionCount === undefined ? 10 : Number(body.questionCount);
    const candidates = await adminDb.collection("master_questions")
      .where("publicationState", "==", "PUBLISHED")
      .where("reviewState", "==", "APPROVED")
      .where("taxonomy.topicId", "==", body.topicId)
      .limit(100).get();
    const eligible = candidates.docs.filter((doc) => {
      const data = doc.data();
      return Number.isSafeInteger(data.publishedVersion) && data.publishedVersion >= 1 &&
        Number.isSafeInteger(data.version) && data.version >= data.publishedVersion;
    });
    // Shuffle a bounded candidate set so repeated practice is not always identical.
    for (let i = eligible.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [eligible[i], eligible[j]] = [eligible[j]!, eligible[i]!];
    }
    const selected = eligible.slice(0, count);
    if (selected.length < 5) {
      return fail(res, 409, "INSUFFICIENT_PUBLISHED_QUESTIONS", "There are not yet enough approved questions for this topic. Try another topic later.");
    }
    const selectedMeta = selected.map((questionDoc) => ({
      questionDoc,
      version: Number(questionDoc.data().publishedVersion),
    }));
    const [versionSnaps, keySnaps] = await Promise.all([
      readInBatches(
        selectedMeta.map(({ questionDoc, version }) => questionDoc.ref.collection("versions").doc(String(version))),
        (refs) => adminDb.getAll(...refs),
        100,
      ),
      readInBatches(
        selectedMeta.map(({ questionDoc, version }) => questionDoc.ref.collection("answer_keys").doc(String(version))),
        (refs) => adminDb.getAll(...refs),
        100,
      ),
    ]);
    const items = [];
    for (let index = 0; index < selectedMeta.length; index += 1) {
      const { questionDoc, version } = selectedMeta[index]!;
      const versionSnap = versionSnaps[index];
      const keySnap = keySnaps[index];
      if (!versionSnap?.exists || !keySnap?.exists) continue;
      const versionData = versionSnap.data()!;
      const keyData = keySnap.data()!;
      const content = versionData.content;
      if (versionData.questionId !== questionDoc.id || versionData.version !== version ||
          keyData.questionId !== questionDoc.id || keyData.version !== version ||
          !content || !Array.isArray(content.options) || !Array.isArray(keyData.correctOptionIds)) continue;
      items.push({
        question: safeQuestion(questionDoc.id, version, content),
        correctOptionIds: [...keyData.correctOptionIds],
        explanation: String(content.explanation ?? ""),
      });
    }
    if (items.length < 5) return fail(res, 409, "INSUFFICIENT_PUBLISHED_QUESTIONS", "This topic does not have enough complete published questions yet.");
    const uid = req.firebaseUser!.uid;
    const id = "lps_" + randomUUID().replaceAll("-", "");
    const now = Date.now();
    const expiresAtMs = body.mode === "MOCK" ? now + 15 * 60 * 1000 : null;
    const session = {
      id, uid, topicId: body.topicId, topicName: topic.name,
      mode: body.mode, status: "IN_PROGRESS", questionCount: items.length, expiresAtMs,
      questions: items.map((item) => ({ ...item, selectedOptionIds: [], answeredAtMs: null, correct: null })),
      correctCount: 0, answeredCount: 0, createdAtMs: now, updatedAtMs: now, completedAtMs: null,
    };
    await adminDb.collection("learn_practice_sessions").doc(id).create(session);
    return res.status(201).json({
      session: {
        id, topicId: session.topicId, topicName: session.topicName, mode: session.mode,
        status: session.status, questionCount: session.questionCount, correctCount: 0,
        answeredCount: 0, createdAtMs: now, expiresAtMs,
        questions: items.map((item, index) => ({ index, ...item.question })),
      },
    });
  } catch (error) { return next(error); }
});

learningPracticeRouter.post("/sessions/:sessionId/answers", async (req, res, next) => {
  try {
    const sessionId = String(req.params.sessionId ?? "");
    const body = req.body;
    if (!/^lps_[a-f0-9]{32}$/.test(sessionId) || !isRecord(body) ||
        Object.keys(body).some((key) => !["questionIndex", "selectedOptionIds"].includes(key)) ||
        !Number.isSafeInteger(body.questionIndex) || !Array.isArray(body.selectedOptionIds)) {
      return fail(res, 400, "INVALID_PRACTICE_ANSWER", "Provide a valid question index and selected option IDs.");
    }
    const uid = req.firebaseUser!.uid;
    const ref = adminDb.collection("learn_practice_sessions").doc(sessionId);
    const result = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const session = snap.data();
      if (!snap.exists || session?.uid !== uid) throw Object.assign(new Error("Practice session not found."), { status: 404, code: "PRACTICE_SESSION_NOT_FOUND" });
      if (session.status !== "IN_PROGRESS") throw Object.assign(new Error("This practice session has already finished."), { status: 409, code: "PRACTICE_SESSION_COMPLETED" });
      if (session.mode === "MOCK" && Number.isFinite(session.expiresAtMs) && Date.now() >= session.expiresAtMs) {
        tx.update(ref, { status: "EXPIRED", completedAtMs: Date.now(), updatedAtMs: Date.now() });
        return { expired: true as const };
      }
      const index = Number(body.questionIndex);
      const item = session.questions?.[index];
      if (!item) throw Object.assign(new Error("This question does not belong to the practice session."), { status: 404, code: "PRACTICE_QUESTION_NOT_FOUND" });
      if (item.answeredAtMs) throw Object.assign(new Error("This question has already been answered."), { status: 409, code: "PRACTICE_QUESTION_ALREADY_ANSWERED" });
      const validation = validateIndependentAnswerSelection(item.question, body.selectedOptionIds);
      if (!validation.valid) throw Object.assign(new Error("Select valid answer options for this question."), { status: 400, code: "INVALID_PRACTICE_SELECTION" });
      if (!Array.isArray(item.correctOptionIds)) throw Object.assign(new Error("This practice question has invalid protected answer data."), { status: 500, code: "PRACTICE_ANSWER_KEY_INVALID" });
      const selectedOptionIds = body.selectedOptionIds as string[];
      const correctOptionIds = item.correctOptionIds as string[];
      const correct = answerSelectionMatchesProtectedKey(correctOptionIds, selectedOptionIds);
      const now = Date.now();
      const questions = [...session.questions];
      questions[index] = { ...item, selectedOptionIds: [...selectedOptionIds], answeredAtMs: now, correct };
      const answeredCount = questions.filter((question: any) => Boolean(question.answeredAtMs)).length;
      const correctCount = questions.filter((question: any) => question.correct === true).length;
      const completed = answeredCount === questions.length;
      if (!correct) {
        const mistakeRef = adminDb.collection("learn_practice_mistakes").doc(uid + "_" + sessionId + "_" + index);
        tx.set(mistakeRef, {
          id: mistakeRef.id, uid, sessionId, questionIndex: index,
          topicId: session.topicId, topicName: session.topicName,
          question: item.question, selectedOptionIds: [...selectedOptionIds],
          correctOptionIds: [...correctOptionIds], explanation: item.explanation,
          status: "OPEN", createdAtMs: now, updatedAtMs: now,
        }, { merge: true });
      } else if (typeof item.sourceMistakeId === "string") {
        const sourceMistakeRef = adminDb.collection("learn_practice_mistakes").doc(item.sourceMistakeId);
        tx.update(sourceMistakeRef, { status: "REVIEWED", reviewedAtMs: now, updatedAtMs: now });
      }
      tx.update(ref, {
        questions, answeredCount, correctCount,
        status: completed ? "COMPLETED" : "IN_PROGRESS",
        completedAtMs: completed ? now : null, updatedAtMs: now,
      });
      return {
        correct, explanation: item.explanation,
        correctOptionIds: [...item.correctOptionIds],
        answeredCount, questionCount: questions.length, correctCount,
        status: completed ? "COMPLETED" : "IN_PROGRESS",
      };
    });
    if ("expired" in result) return fail(res, 409, "MOCK_SESSION_EXPIRED", "Time is up. This mock challenge has expired.");
    return res.status(200).json({ result });
  } catch (error) {
    if (error instanceof Error && "status" in error && "code" in error) {
      const value = error as Error & { status: number; code: string };
      return fail(res, value.status, value.code, value.message);
    }
    return next(error);
  }
});

learningPracticeRouter.get("/sessions", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const rawLimit = req.query.limit;
    const pageSize = rawLimit === undefined ? 50 : Number(rawLimit);
    if ((rawLimit !== undefined && (typeof rawLimit !== "string" || !/^[1-9][0-9]*$/.test(rawLimit))) ||
        !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) {
      return fail(res, 400, "INVALID_PRACTICE_CURSOR_LIMIT", "The practice history page limit must be an integer from 1 to 100.");
    }
    const cursor = req.query.cursor;
    if (cursor !== undefined && (typeof cursor !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(cursor))) {
      return fail(res, 400, "INVALID_PRACTICE_SESSION_CURSOR", "The practice history cursor is invalid.");
    }
    const collection = adminDb.collection("learn_practice_sessions");
    let cursorSnapshot: FirebaseFirestore.DocumentSnapshot | null = null;
    if (typeof cursor === "string") {
      cursorSnapshot = await collection.doc(cursor).get();
      if (!cursorSnapshot.exists || cursorSnapshot.data()?.uid !== uid) {
        return fail(res, 400, "INVALID_PRACTICE_SESSION_CURSOR", "The practice history cursor is no longer available.");
      }
    }
    const snapshot = await runIndexedQueryWithFallback(
      () => {
        let query = collection
          .where("uid", "==", uid)
          .orderBy("createdAtMs", "desc")
          .orderBy(FieldPath.documentId(), "desc")
          .limit(pageSize + 1);
        if (cursorSnapshot) query = query.startAfter(cursorSnapshot);
        return query.get();
      },
      () => {
        let query = collection.where("uid", "==", uid).orderBy(FieldPath.documentId()).limit(pageSize + 1);
        if (typeof cursor === "string") query = query.startAfter(cursor);
        return query.get();
      },
    );
    const hasMore = snapshot.size > pageSize;
    const visible = hasMore ? snapshot.docs.slice(0, pageSize) : snapshot.docs;
    const now = Date.now();
    const expired = visible.filter((doc) => doc.data().status === "IN_PROGRESS" &&
      doc.data().mode === "MOCK" && Number.isFinite(doc.data().expiresAtMs) && now >= doc.data().expiresAtMs);
    if (expired.length) {
      const batch = adminDb.batch();
      for (const doc of expired) batch.update(doc.ref, { status: "EXPIRED", completedAtMs: now, updatedAtMs: now });
      await batch.commit();
    }
    const sessions = visible.map((doc) => {
      const item = doc.data();
      return {
        id: doc.id, topicId: item.topicId, topicName: item.topicName, mode: item.mode,
        status: expired.some((entry) => entry.id === doc.id) ? "EXPIRED" : item.status,
        questionCount: item.questionCount, answeredCount: item.answeredCount,
        correctCount: item.correctCount, createdAtMs: item.createdAtMs,
        completedAtMs: item.completedAtMs, expiresAtMs: item.expiresAtMs ?? null,
      };
    }).sort((a, b) => b.createdAtMs - a.createdAtMs || b.id.localeCompare(a.id));
    return res.json({ sessions, nextCursor: hasMore ? visible[visible.length - 1]?.id ?? null : null });
  } catch (error) { return next(error); }
});

learningPracticeRouter.get("/mistakes", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const rawLimit = req.query.limit;
    const pageSize = rawLimit === undefined ? 50 : Number(rawLimit);
    if ((rawLimit !== undefined && (typeof rawLimit !== "string" || !/^[1-9][0-9]*$/.test(rawLimit))) ||
        !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) {
      return fail(res, 400, "INVALID_PRACTICE_CURSOR_LIMIT", "The saved mistakes page limit must be an integer from 1 to 100.");
    }
    const cursor = req.query.cursor;
    if (cursor !== undefined && (typeof cursor !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(cursor))) {
      return fail(res, 400, "INVALID_PRACTICE_MISTAKE_CURSOR", "The saved mistakes cursor is invalid.");
    }
    const collection = adminDb.collection("learn_practice_mistakes");
    let cursorSnapshot: FirebaseFirestore.DocumentSnapshot | null = null;
    if (typeof cursor === "string") {
      cursorSnapshot = await collection.doc(cursor).get();
      if (!cursorSnapshot.exists || cursorSnapshot.data()?.uid !== uid) {
        return fail(res, 400, "INVALID_PRACTICE_MISTAKE_CURSOR", "The saved mistakes cursor is no longer available.");
      }
    }
    const snapshot = await runIndexedQueryWithFallback(
      () => {
        let query = collection
          .where("uid", "==", uid)
          .where("status", "==", "OPEN")
          .orderBy("createdAtMs", "desc")
          .orderBy(FieldPath.documentId(), "desc")
          .limit(pageSize + 1);
        if (cursorSnapshot) query = query.startAfter(cursorSnapshot);
        return query.get();
      },
      () => {
        let query = collection.where("uid", "==", uid).orderBy(FieldPath.documentId()).limit(pageSize + 1);
        if (typeof cursor === "string") query = query.startAfter(cursor);
        return query.get();
      },
    );
    const hasMore = snapshot.size > pageSize;
    const visible = hasMore ? snapshot.docs.slice(0, pageSize) : snapshot.docs;
    const mistakes = visible.filter((doc) => doc.data().status === "OPEN").map((doc) => {
      const item = doc.data();
      return {
        id: doc.id, topicId: item.topicId, topicName: item.topicName,
        question: item.question, selectedOptionIds: item.selectedOptionIds,
        correctOptionIds: item.correctOptionIds, explanation: item.explanation,
        createdAtMs: item.createdAtMs,
      };
    }).sort((a, b) => b.createdAtMs - a.createdAtMs || b.id.localeCompare(a.id));
    return res.json({ mistakes, nextCursor: hasMore ? visible[visible.length - 1]?.id ?? null : null });
  } catch (error) { return next(error); }
});

learningPracticeRouter.post("/mistakes/retry", async (req, res, next) => {
  try {
    if (!isRecord(req.body) || Object.keys(req.body).length !== 0) return fail(res, 400, "INVALID_MISTAKE_RETRY", "This revision request is invalid.");
    const uid = req.firebaseUser!.uid;
    const mistakes = await runIndexedQueryWithFallback(
      async () => {
        const snapshot = await adminDb.collection("learn_practice_mistakes")
          .where("uid", "==", uid)
          .where("status", "==", "OPEN")
          .orderBy("createdAtMs", "asc")
          .orderBy(FieldPath.documentId(), "asc")
          .limit(20)
          .get();
        return snapshot.docs;
      },
      async () => {
        const mistakeDocs = await collectBoundedQueryPages(async (
          cursor: FirebaseFirestore.QueryDocumentSnapshot | null,
          pageSize: number,
        ) => {
          let query = adminDb.collection("learn_practice_mistakes").where("uid", "==", uid)
            .orderBy(FieldPath.documentId()).limit(pageSize);
          if (cursor) query = query.startAfter(cursor);
          const page = await query.get();
          return {
            items: page.docs,
            nextCursor: page.size === pageSize ? page.docs[page.docs.length - 1] ?? null : null,
          };
        }, 5000, 200);
        if (mistakeDocs.length > 5000) {
          throw Object.assign(
            new Error("There are too many saved mistakes to prepare a safe retry session. Review or clear older mistakes first."),
            { status: 503, code: "PRACTICE_MISTAKE_HISTORY_TOO_LARGE" },
          );
        }
        return mistakeDocs.filter((doc) => doc.data().status === "OPEN")
          .sort((a, b) => Number(a.data().createdAtMs) - Number(b.data().createdAtMs) || a.id.localeCompare(b.id))
          .slice(0, 20);
      },
    );
    if (!mistakes.length) return fail(res, 409, "NO_OPEN_MISTAKES", "There are no saved mistakes to retry.");
    const now = Date.now();
    const id = "lps_" + randomUUID().replaceAll("-", "");
    const questions = mistakes.map((doc, index) => {
      const item = doc.data();
      return {
        question: { ...item.question, index },
        correctOptionIds: [...item.correctOptionIds],
        explanation: String(item.explanation ?? ""),
        sourceMistakeId: doc.id,
        selectedOptionIds: [],
        answeredAtMs: null,
        correct: null,
      };
    });
    const topicIds = [...new Set(mistakes.map((doc) => String(doc.data().topicId)))];
    const topicNames = [...new Set(mistakes.map((doc) => String(doc.data().topicName)))];
    const session = {
      id, uid, topicId: topicIds.length === 1 ? topicIds[0] : "mixed-review",
      topicName: topicNames.length === 1 ? topicNames[0] : "Mixed mistake review",
      mode: "PRACTICE", reviewSession: true, status: "IN_PROGRESS",
      questionCount: questions.length, questions, correctCount: 0, answeredCount: 0,
      createdAtMs: now, updatedAtMs: now, completedAtMs: null, expiresAtMs: null,
    };
    await adminDb.collection("learn_practice_sessions").doc(id).create(session);
    return res.status(201).json({
      session: {
        id, topicId: session.topicId, topicName: session.topicName, mode: session.mode,
        status: session.status, questionCount: session.questionCount, correctCount: 0,
        answeredCount: 0, createdAtMs: now, expiresAtMs: null,
        questions: questions.map((item, index) => ({ ...item.question, index })),
      },
    });
  } catch (error) {
    if (error instanceof Error && "status" in error && "code" in error) {
      const value = error as Error & { status: number; code: string };
      return fail(res, value.status, value.code, value.message);
    }
    return next(error);
  }
});

learningPracticeRouter.post("/mistakes/:mistakeId/reviewed", async (req, res, next) => {
  try {
    const id = String(req.params.mistakeId ?? "");
    if (!/^[-A-Za-z0-9_]{1,200}$/.test(id) || !isRecord(req.body) || Object.keys(req.body).length !== 0) {
      return fail(res, 400, "INVALID_MISTAKE_REVIEW", "This mistake review request is invalid.");
    }
    const ref = adminDb.collection("learn_practice_mistakes").doc(id);
    const result = await adminDb.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      const item = snapshot.data();
      if (!snapshot.exists || item?.uid !== req.firebaseUser!.uid) throw Object.assign(new Error("Saved mistake not found."), { status: 404, code: "MISTAKE_NOT_FOUND" });
      if (item.status === "REVIEWED") return false;
      tx.update(ref, { status: "REVIEWED", reviewedAtMs: Date.now(), updatedAtMs: Date.now() });
      return true;
    });
    return res.json({ reviewed: true, alreadyReviewed: !result });
  } catch (error) {
    if (error instanceof Error && "status" in error && "code" in error) {
      const value = error as Error & { status: number; code: string };
      return fail(res, value.status, value.code, value.message);
    }
    return next(error);
  }
});

