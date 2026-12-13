import { Router } from "express";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import { adminDb } from "../firebase.js";

export const usersRouter = Router();
usersRouter.use(requireAuth, requireVerifiedEmail);

usersRouter.get("/eligible", async (req, res, next) => {
  try {
    const uid = req.firebaseUser?.uid;
    if (!uid) {
      res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Authentication is required." } });
      return;
    }
    const snapshot = await adminDb.collection("users").orderBy("displayName").limit(100).get();
    const users = snapshot.docs
      .filter((item) => item.id !== uid && item.data().suspended !== true)
      .map((item) => ({
        uid: item.id,
        displayName: typeof item.data().displayName === "string" ? item.data().displayName : "QUIZARE member",
        handle: typeof item.data().handle === "string" ? item.data().handle : "",
      }));
    res.json({ users });
  } catch (error) {
    next(error);
  }
});
