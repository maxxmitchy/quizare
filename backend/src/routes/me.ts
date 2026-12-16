import { Router } from "express";
import { FieldPath, FieldValue, Timestamp } from "firebase-admin/firestore";
import { requireAuth } from "../middleware/require-auth.js";
import { adminDb } from "../firebase.js";
import { serializeOwnProfile, validateProfileInput } from "../domain/profile.js";
import { collectBoundedQueryPages, isFirestoreIndexUnavailableError } from "../domain/firestore-queries.js";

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
meRouter.get("/activity", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const requestedLimit = Number.parseInt(String(req.query.limit ?? "20"), 10);
    const pageSize = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 20;
    const rawCursor = typeof req.query.cursor === "string" ? req.query.cursor : "";
    let cursor: { mode: "indexed"; seconds: number; nanoseconds: number; id: string } | { mode: "fallback"; id: string } | null = null;
    if (rawCursor) {
      try {
        const decoded = JSON.parse(Buffer.from(rawCursor, "base64url").toString("utf8")) as Record<string, unknown>;
        if (decoded.mode === "indexed"
          && Number.isSafeInteger(decoded.seconds) && Number(decoded.seconds) >= 0
          && Number.isInteger(decoded.nanoseconds) && Number(decoded.nanoseconds) >= 0 && Number(decoded.nanoseconds) < 1_000_000_000
          && typeof decoded.id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(decoded.id)) {
          cursor = {
            mode: "indexed", seconds: Number(decoded.seconds),
            nanoseconds: Number(decoded.nanoseconds), id: decoded.id,
          };
        } else if (decoded.mode === "fallback" && typeof decoded.id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(decoded.id)) {
          cursor = { mode: "fallback", id: decoded.id };
        } else {
          return res.status(400).json({ error: { code: "INVALID_ACTIVITY_CURSOR", message: "The activity cursor is invalid." } });
        }
      } catch {
        return res.status(400).json({ error: { code: "INVALID_ACTIVITY_CURSOR", message: "The activity cursor is invalid." } });
      }
    }

    const encodeCursor = (value: Record<string, unknown>) => Buffer.from(JSON.stringify(value)).toString("base64url");
    let pageDocs: FirebaseFirestore.QueryDocumentSnapshot[] = [];
    let nextCursor: string | null = null;
    let useFallback = cursor?.mode === "fallback";

    if (!useFallback) {
      try {
        let query = adminDb.collection("audit_logs")
          .where("actorId", "==", uid)
          .orderBy("createdAt", "desc")
          .orderBy(FieldPath.documentId(), "asc")
          .limit(pageSize + 1);
        if (cursor?.mode === "indexed") {
          query = query.startAfter(new Timestamp(cursor.seconds, cursor.nanoseconds), cursor.id);
        }
        const page = await query.get();
        const visible = page.docs.slice(0, pageSize);
        pageDocs = visible;
        if (page.docs.length > pageSize && visible.length > 0) {
          const last = visible[visible.length - 1]!;
          const createdAt = last.data().createdAt;
          if (!createdAt || !Number.isInteger(createdAt.seconds) || !Number.isInteger(createdAt.nanoseconds)) {
            throw new Error("An activity record is missing its ordering timestamp.");
          }
          nextCursor = encodeCursor({
            mode: "indexed", seconds: createdAt.seconds,
            nanoseconds: createdAt.nanoseconds, id: last.id,
          });
        }
      } catch (error) {
        if (!isFirestoreIndexUnavailableError(error)) throw error;
        useFallback = true;
      }
    }

    if (useFallback) {
      const documents = await collectBoundedQueryPages(async (
        after: FirebaseFirestore.QueryDocumentSnapshot | null, pageSize: number,
      ) => {
        let query = adminDb.collection("audit_logs")
          .where("actorId", "==", uid)
          .orderBy(FieldPath.documentId())
          .limit(pageSize);
        if (after) query = query.startAfter(after);
        const page = await query.get();
        return {
          items: page.docs,
          nextCursor: page.size === pageSize ? page.docs[page.docs.length - 1] ?? null : null,
        };
      }, 5000, 500);
      if (documents.length > 5000) {
        throw Object.assign(new Error("Account activity is temporarily unavailable while its Firestore index is being prepared. Please retry shortly."), {
          status: 503, code: "ACCOUNT_ACTIVITY_INDEX_REQUIRED",
        });
      }
      const sorted = documents.map((doc) => ({
        id: doc.id,
        createdAtMs: doc.data().createdAt?.toMillis?.() ?? 0,
        doc,
      })).sort((a, b) => {
        const timeDifference = b.createdAtMs - a.createdAtMs;
        return timeDifference !== 0 ? timeDifference : a.id.localeCompare(b.id);
      });
      let offset = 0;
      if (cursor?.mode === "fallback" || cursor?.mode === "indexed") {
        const afterId = cursor.id;
        const index = sorted.findIndex((item) => item.id === afterId);
        if (index < 0) return res.status(400).json({ error: { code: "INVALID_ACTIVITY_CURSOR", message: "The activity cursor is no longer valid. Refresh account activity." } });
        offset = index + 1;
      }
      pageDocs = sorted.slice(offset, offset + pageSize).map((item) => item.doc);
      if (offset + pageDocs.length < sorted.length && pageDocs.length > 0) {
        nextCursor = encodeCursor({ mode: "fallback", id: pageDocs[pageDocs.length - 1]!.id });
      }
    }

    const entries = pageDocs.map((doc) => {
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
    });
    return res.status(200).json({ entries, nextCursor });
  } catch (error) { next(error); }
});

meRouter.get("/profile", async (req, res, next) => {
  try {
    const user = req.firebaseUser!;
    const ref = adminDb.collection("users").doc(user.uid);
    const initialSnapshot = await ref.get();
    let profile: FirebaseFirestore.DocumentData | null = null;

    if (initialSnapshot.exists) {
      const existing = initialSnapshot.data()!;
      const existingHandle = typeof existing.handle === "string" ? existing.handle : "";
      if (existingHandle.length >= 2) {
        if (existing.handleReserved === true) {
          profile = existing;
        } else {
          const handleSnapshot = await adminDb.collection("user_handles").doc(existingHandle).get();
          if (handleSnapshot.exists && handleSnapshot.data()?.uid === user.uid) {
            profile = existing;
          }
        }
      }
    }

    if (!profile) {
      profile = await adminDb.runTransaction(async (tx) => {
        const snapshot = await tx.get(ref);
        if (snapshot.exists) {
          const existing = snapshot.data()!;
          const handle = typeof existing.handle === "string" && existing.handle.length >= 2
            ? existing.handle
            : defaultHandle(user.email, user.uid);
          const handleRef = adminDb.collection("user_handles").doc(handle);
          const handleSnapshot = await tx.get(handleRef);
          if (!handleSnapshot.exists) {
            tx.create(handleRef, { uid: user.uid, createdAt: FieldValue.serverTimestamp() });
            tx.update(ref, { handle, handleReserved: true, updatedAt: FieldValue.serverTimestamp() });
            return { ...existing, handle, handleReserved: true };
          } else if (handleSnapshot.data()?.uid !== user.uid) {
            const replacementHandle = defaultHandle(user.email, user.uid);
            const replacementRef = adminDb.collection("user_handles").doc(replacementHandle);
            const replacementSnapshot = await tx.get(replacementRef);
            if (replacementSnapshot.exists && replacementSnapshot.data()?.uid !== user.uid) {
              throw new Error("Unable to provision a unique username. Please contact support.");
            }
            if (!replacementSnapshot.exists) tx.create(replacementRef, { uid: user.uid, createdAt: FieldValue.serverTimestamp() });
            tx.update(ref, { handle: replacementHandle, handleReserved: true, updatedAt: FieldValue.serverTimestamp() });
            return { ...existing, handle: replacementHandle, handleReserved: true };
          }
          if (existing.handle !== handle || existing.handleReserved !== true) {
            tx.update(ref, { handle, handleReserved: true, updatedAt: FieldValue.serverTimestamp() });
          }
          return { ...existing, handle, handleReserved: true };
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
          handleReserved: true,
          bio: "",
          quizzesPlayed: 0,
          quizzesWon: 0,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        };
        tx.create(ref, initialProfile);
        return initialProfile;
      });
    }

    return res.status(200).json(serializeOwnProfile(profile, {
      uid: user.uid,
      email: typeof user.email === "string" ? user.email : null,
      emailVerified: user.email_verified === true,
      ...roleResponse(user),
    }));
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

    return res.status(200).json(serializeOwnProfile(result, {
      uid: user.uid,
      email: typeof user.email === "string" ? user.email : null,
      emailVerified: user.email_verified === true,
      ...roleResponse(user),
    }));
  } catch (error) {
    next(error);
  }
});
