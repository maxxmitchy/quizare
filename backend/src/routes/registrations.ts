import { Router } from "express";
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
    const [registrations, profile] = await Promise.all([
      adminDb.collection("quiz_registrations").where("userId", "==", uid).limit(100).get(),
      adminDb.collection("users").doc(uid).get(),
    ]);
    const userName = typeof profile.data()?.displayName === "string" ? profile.data()!.displayName : "QUIZARE member";
    res.json({
      registrations: registrations.docs.map((item) => {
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
    });
  } catch (error) {
    next(error);
  }
});
