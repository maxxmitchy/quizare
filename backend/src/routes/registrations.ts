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
    res.json({
      registrations: visible.map((item) => {
        const data = item.data();
        return {
          id: item.id,
          quizId: String(data.quizId ?? ""),
          userId: uid,
          userName,
          paymentStatus: data.paymentStatus,
          transactionId: typeof data.transactionId === "string" ? data.transactionId : undefined,
          registeredAtMs: data.createdAt?.toMillis?.() ?? 0,
        };
      }),
      nextCursor: hasMore ? visible[visible.length - 1]?.id ?? null : null,
    });
  } catch (error) {
    next(error);
  }
});
