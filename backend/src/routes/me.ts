import { Router } from "express";
import { FieldValue } from "firebase-admin/firestore";
import { requireAuth } from "../middleware/require-auth.js";
import { adminDb } from "../firebase.js";
import { validateProfileInput } from "../domain/profile.js";

export const meRouter = Router();
meRouter.use(requireAuth);

const roleResponse = (user: NonNullable<Express.Request["firebaseUser"]>) => {
  const roleClaims = Array.isArray(user.roles)
    ? user.roles.filter((role): role is string => typeof role === "string")
    : [];
  const isAdmin = user.admin === true;
  return {
    admin: isAdmin,
    roles: [...new Set([...roleClaims, ...(isAdmin ? ["ADMIN"] : [])])],
  };
};

const defaultHandle = (email: string | undefined, uid: string) => {
  const base = (email?.split("@")[0] || "member").toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 20);
  return `${base || "member"}_${uid.slice(0, 6).toLowerCase()}`.slice(0, 30);
};

meRouter.get("/", (req, res) => {
  const user = req.firebaseUser;
  if (!user) {
    res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Authentication is required." } });
    return;
  }
  res.status(200).json({
    uid: user.uid,
    email: typeof user.email === "string" ? user.email : null,
    emailVerified: user.email_verified === true,
    ...roleResponse(user),
  });
});

// A profile is provisioned on first authenticated read. Public profile data is
// server-managed; account roles, counters and timestamps are never client inputs.
meRouter.get("/profile", async (req, res, next) => {
  try {
    const user = req.firebaseUser!;
    const ref = adminDb.collection("users").doc(user.uid);
    const profile = await adminDb.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (snapshot.exists) return snapshot.data()!;
      const displayName = (user.name || user.email?.split("@")[0] || "QUIZARE member").trim().slice(0, 80);
      const initialProfile = {
        uid: user.uid,
        displayName: displayName.length >= 2 ? displayName : "QUIZARE member",
        handle: defaultHandle(user.email, user.uid),
        bio: "",
        quizzesPlayed: 0,
        quizzesWon: 0,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };
      tx.create(ref, initialProfile);
      return initialProfile;
    });
    return res.status(200).json({
      ...profile,
      createdAt: profile.createdAt?.toDate?.().toISOString?.() ?? null,
      updatedAt: profile.updatedAt?.toDate?.().toISOString?.() ?? null,
      email: typeof user.email === "string" ? user.email : null,
      emailVerified: user.email_verified === true,
      ...roleResponse(user),
    });
  } catch (error) {
    next(error);
  }
});

meRouter.patch("/profile", async (req, res, next) => {
  try {
    const user = req.firebaseUser!;
    const validation = validateProfileInput(req.body);
    if (!validation.ok) {
      res.status(400).json({ error: { code: "INVALID_PROFILE", message: validation.message } });
      return;
    }

    const ref = adminDb.collection("users").doc(user.uid);
    const handleQuery = adminDb.collection("users").where("handle", "==", validation.value.handle).limit(2);
    const result = await adminDb.runTransaction(async (tx) => {
      const [profileSnapshot, handleMatches] = await Promise.all([tx.get(ref), tx.get(handleQuery)]);
      if (!profileSnapshot.exists) {
        const error = Object.assign(new Error("Profile not found. Reload your account and try again."), { status: 404, code: "PROFILE_NOT_FOUND" });
        throw error;
      }
      const duplicate = handleMatches.docs.some((item) => item.id !== user.uid);
      if (duplicate) {
        const error = Object.assign(new Error("That username is already in use. Try another one."), { status: 409, code: "HANDLE_TAKEN" });
        throw error;
      }
      tx.update(ref, {
        displayName: validation.value.displayName,
        handle: validation.value.handle,
        bio: validation.value.bio,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { ...profileSnapshot.data(), ...validation.value };
    });

    return res.status(200).json({
      ...result,
      email: typeof user.email === "string" ? user.email : null,
      emailVerified: user.email_verified === true,
      ...roleResponse(user),
    });
  } catch (error) {
    next(error);
  }
});
