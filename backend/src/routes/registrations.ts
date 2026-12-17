import { Router } from "express";
import { FieldPath } from "firebase-admin/firestore";
import { requireAuth } from "../middleware/require-auth.js";
import { adminDb } from "../firebase.js";

export const registrationsRouter = Router();
registrationsRouter.use(requireAuth);

registrationsRouter.get("/mine", async (req, res, next) => {
  try {
    const uid = req.firebaseUser?.uid;
    if (!uid) {
      res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Authentication is required." } });
      return;
    }
    const rawLimit = req.query.limit;
    const pageSize = rawLimit === undefined ? 50 : Number(rawLimit);
    if ((rawLimit !== undefined && (typeof rawLimit !== "string" || !/^[1-9][0-9]*$/.test(rawLimit))) ||
        !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) {
      res.status(400).json({ error: { code: "INVALID_REGISTRATION_LIMIT", message: "The registration page limit must be an integer from 1 to 100." } });
      return;
    }
    const cursor = req.query.cursor;
    if (cursor !== undefined && (typeof cursor !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(cursor))) {
      res.status(400).json({ error: { code: "INVALID_REGISTRATION_CURSOR", message: "The registration cursor is invalid." } });
      return;
    }
    const collection = adminDb.collection("quiz_registrations");
    if (typeof cursor === "string") {
      const cursorSnapshot = await collection.doc(cursor).get();
      if (!cursorSnapshot.exists || cursorSnapshot.data()?.userId !== uid) {
        res.status(400).json({ error: { code: "INVALID_REGISTRATION_CURSOR", message: "The registration cursor is no longer available." } });
        return;
      }
    }
    let query = collection.where("userId", "==", uid).orderBy(FieldPath.documentId()).limit(pageSize + 1);
    if (typeof cursor === "string") query = query.startAfter(cursor);
    const [registrations, profile] = await Promise.all([query.get(), adminDb.collection("users").doc(uid).get()]);
    const hasMore = registrations.size > pageSize;
    const visible = hasMore ? registrations.docs.slice(0, pageSize) : registrations.docs;
    const userName = typeof profile.data()?.displayName === "string" ? profile.data()!.displayName : "QUIZARE member";

    // Resolve only the unique quiz documents referenced by this bounded page.
    // A page can contain at most 100 registrations, so this adds at most 100
    // document reads and never performs an unbounded collection scan.
    const quizIds = [...new Set(visible
      .map((item) => item.data().quizId)
      .filter((quizId): quizId is string => typeof quizId === "string" && quizId.length > 0 && quizId.length <= 128))];
    const quizSnapshots = quizIds.length
      ? await adminDb.getAll(...quizIds.map((quizId) => adminDb.collection("quizzes").doc(quizId)))
      : [];
    const quizSummaries = new Map(quizSnapshots.filter((snapshot) => snapshot.exists).map((snapshot) => {
      const data = snapshot.data() ?? {};
      const finiteNumber = (value: unknown, fallback = 0) =>
        typeof value === "number" && Number.isFinite(value) ? value : fallback;
      const stringValue = (value: unknown, fallback = "") =>
        typeof value === "string" ? value : fallback;
      const stringArray = (value: unknown) =>
        Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
      // Explicit allowlist: never serialize inviteCode, question documents,
      // answer keys, moderation notes, or other private quiz fields here.
      return [snapshot.id, {
        id: snapshot.id,
        title: stringValue(data.title, "Untitled challenge"),
        description: stringValue(data.description),
        categoryId: stringValue(data.categoryId),
        categoryName: stringValue(data.categoryName, "QUIZARE"),
        difficulty: stringValue(data.difficulty, "INTERMEDIATE"),
        visibility: data.visibility === "PRIVATE" ? "PRIVATE" : "PUBLIC",
        status: stringValue(data.status, "DRAFT"),
        coverImage: stringValue(data.coverImage) || undefined,
        challengeType: stringValue(data.challengeType) || undefined,
        creatorId: stringValue(data.creatorId),
        creatorName: stringValue(data.creatorName, "QUIZARE member"),
        reviewerId: stringValue(data.reviewerId),
        reviewerName: stringValue(data.reviewerName),
        moderatorId: stringValue(data.moderatorId) || undefined,
        moderatorName: stringValue(data.moderatorName) || undefined,
        startTimeMs: finiteNumber(data.startTimeMs),
        registrationDeadlineMs: finiteNumber(data.registrationDeadlineMs),
        durationSeconds: finiteNumber(data.durationSeconds) || undefined,
        endTimeMs: finiteNumber(data.endTimeMs) || undefined,
        questionTimerSeconds: finiteNumber(data.questionTimerSeconds),
        entryFeeMinor: finiteNumber(data.entryFeeMinor),
        currency: stringValue(data.currency, "NGN"),
        questionCount: finiteNumber(data.questionCount),
        registeredCount: finiteNumber(data.registeredCount),
        learningCourseIds: stringArray(data.learningCourseIds),
        learningLessonIds: stringArray(data.learningLessonIds),
        learningTopicIds: stringArray(data.learningTopicIds),
        createdAtMs: finiteNumber(data.createdAtMs, data.createdAt?.toMillis?.() ?? 0),
        updatedAtMs: finiteNumber(data.updatedAtMs, data.updatedAt?.toMillis?.() ?? 0),
      }] as const;
    }));

    res.json({
      registrations: visible.map((item) => {
        const data = item.data();
        const quizId = String(data.quizId ?? "");
        return {
          id: item.id,
          quizId,
          userId: uid,
          userName,
          paymentStatus: data.paymentStatus,
          transactionId: typeof data.transactionId === "string" ? data.transactionId : undefined,
          registeredAtMs: data.createdAt?.toMillis?.() ?? 0,
          quiz: quizSummaries.get(quizId),
        };
      }),
      nextCursor: hasMore ? visible[visible.length - 1]?.id ?? null : null,
    });
  } catch (error) {
    next(error);
  }
});
