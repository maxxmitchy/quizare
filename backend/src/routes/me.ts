import { Router } from "express";
import { FieldValue } from "firebase-admin/firestore";
import { requireAuth } from "../middleware/require-auth.js";
import { adminDb } from "../firebase.js";
import { getPaidEntitlementSummary } from "../middleware/require-paid-entitlement.js";
import { validateProfileInput } from "../domain/profile.js";
import { collectAllQueryPages, normalizeCreatedItems, runIndexedQueryWithFallback } from "../domain/firestore-queries.js";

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
meRouter.get("/entitlement", async (req, res, next) => {
  try {
    const user = req.firebaseUser!;
    const roles = Array.isArray(user.roles) ? user.roles : [];
    if (user.admin === true || roles.includes("ADMIN")) {
      return res.status(200).json({ paidAccess: true, planId: "admin", expiresAtMs: null });
    }
    const entitlement = await getPaidEntitlementSummary(user.uid);
    return res.status(200).json(entitlement);
  } catch (error) { next(error); }
});

meRouter.get("/activity", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const snapshot = await runIndexedQueryWithFallback(
      () => adminDb.collection("audit_logs")
        .where("actorId", "==", uid)
        .orderBy("createdAt", "desc")
        .limit(100)
        .get(),
      async () => {
        const docs = await collectAllQueryPages(async (cursor: FirebaseFirestore.QueryDocumentSnapshot | null) => {
          let query = adminDb.collection("audit_logs").where("actorId", "==", uid).limit(500);
          if (cursor) query = query.startAfter(cursor);
          const page = await query.get();
          return {
            items: page.docs,
            nextCursor: page.size === 500 ? page.docs[page.docs.length - 1] ?? null : null,
          };
        });
        return { docs };
      },
    );
    const entries = normalizeCreatedItems(snapshot.docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        actorId: String(data.actorId ?? uid),
        actorName: String(data.actorName ?? "QUIZARE member"),
        action: String(data.action ?? "ACCOUNT_ACTIVITY"),
        targetId: String(data.targetId ?? ""),
        summary: String(data.summary ?? "Account activity recorded."),
        createdAtMs: data.createdAt?.toMillis?.() ?? 0,
      };
    }), 100);
    return res.status(200).json({ entries });
  } catch (error) { next(error); }
});

meRouter.get("/profile", async (req, res, next) => {
  try {
    const user = req.firebaseUser!;
    const ref = adminDb.collection("users").doc(user.uid);
    await adminDb.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (snapshot.exists) {
        const existing = snapshot.data()!;
        const handle = typeof existing.handle === "string" ? existing.handle : defaultHandle(user.email, user.uid);
        const handleRef = adminDb.collection("user_handles").doc(handle);
        const handleSnapshot = await tx.get(handleRef);
        if (!handleSnapshot.exists) {
          tx.create(handleRef, { uid: user.uid, createdAt: FieldValue.serverTimestamp() });
        } else if (handleSnapshot.data()?.uid !== user.uid) {
          const replacementHandle = defaultHandle(user.email, user.uid);
          const replacementRef = adminDb.collection("user_handles").doc(replacementHandle);
          const replacementSnapshot = await tx.get(replacementRef);
          if (replacementSnapshot.exists && replacementSnapshot.data()?.uid !== user.uid) {
            throw new Error("Unable to provision a unique username. Please contact support.");
          }
          if (!replacementSnapshot.exists) tx.create(replacementRef, { uid: user.uid, createdAt: FieldValue.serverTimestamp() });
          tx.update(ref, { handle: replacementHandle, updatedAt: FieldValue.serverTimestamp() });
          return { ...existing, handle: replacementHandle };
        }
        if (existing.handle !== handle) {
          tx.update(ref, { handle, updatedAt: FieldValue.serverTimestamp() });
        }
        return { ...existing, handle };
      }

      const displayName = (user.name || user.email?.split("@")[0] || "QUIZARE member").trim().slice(0, 80);
      const handle = defaultHandle(user.email, user.uid);
      const handleRef = adminDb.collection("user_handles").doc(handle);
      const handleSnapshot = await tx.get(handleRef);
      if (handleSnapshot.exists && handleSnapshot.data()?.uid !== user.uid) {
        throw new Error("Unable to provision a unique username. Please contact support.");
      }
      if (!handleSnapshot.exists) tx.create(handleRef, { uid: user.uid, createdAt: FieldValue.serverTimestamp() });
      const initialProfile = {
        uid: user.uid,
        displayName: displayName.length >= 2 ? displayName : "QUIZARE member",
        handle,
        bio: "",
        quizzesPlayed: 0,
        quizzesWon: 0,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };
      tx.create(ref, initialProfile);
    });
    const profileSnapshot = await ref.get();
    const profile = profileSnapshot.data()!;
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
    const newHandleRef = adminDb.collection("user_handles").doc(validation.value.handle);
    const result = await adminDb.runTransaction(async (tx) => {
      const [profileSnapshot, newHandleSnapshot] = await Promise.all([tx.get(ref), tx.get(newHandleRef)]);
      if (!profileSnapshot.exists) {
        throw Object.assign(new Error("Profile not found. Reload your account and try again."), { status: 404, code: "PROFILE_NOT_FOUND" });
      }
      if (newHandleSnapshot.exists && newHandleSnapshot.data()?.uid !== user.uid) {
        throw Object.assign(new Error("That username is already in use. Try another one."), { status: 409, code: "HANDLE_TAKEN" });
      }

      const existing = profileSnapshot.data()!;
      const oldHandle = typeof existing.handle === "string" ? existing.handle : "";
      const oldHandleRef = oldHandle ? adminDb.collection("user_handles").doc(oldHandle) : null;
      const oldHandleSnapshot = oldHandleRef ? await tx.get(oldHandleRef) : null;

      if (!newHandleSnapshot.exists) {
        tx.create(newHandleRef, { uid: user.uid, createdAt: FieldValue.serverTimestamp() });
      }
      if (oldHandleRef && oldHandle !== validation.value.handle && oldHandleSnapshot?.data()?.uid === user.uid) {
        tx.delete(oldHandleRef);
      }
      tx.update(ref, {
        displayName: validation.value.displayName,
        handle: validation.value.handle,
        bio: validation.value.bio,
        ...(validation.value.phoneNumber ? { phoneNumber: validation.value.phoneNumber } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { ...existing, ...validation.value };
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
