import { Router } from "express";
import { FieldPath } from "firebase-admin/firestore";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import { adminAuth, adminDb } from "../firebase.js";
import { readInBatches } from "../domain/firestore-queries.js";

export const usersRouter = Router();
usersRouter.use(requireAuth, requireVerifiedEmail);

usersRouter.get("/eligible", async (req, res, next) => {
  try {
    const uid = req.firebaseUser?.uid;
    if (!uid) {
      res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Authentication is required." } });
      return;
    }
    const rawLimit = req.query.limit === undefined ? 50 : Number(req.query.limit);
    if (!Number.isSafeInteger(rawLimit) || rawLimit < 1 || rawLimit > 50) {
      res.status(400).json({ error: { code: "INVALID_PAGE_SIZE", message: "Choose a reviewer page size between 1 and 50." } });
      return;
    }
    const cursor = typeof req.query.cursor === "string" ? req.query.cursor : "";
    if (req.query.cursor !== undefined && (!cursor || !/^[A-Za-z0-9_-]{1,128}$/.test(cursor))) {
      res.status(400).json({ error: { code: "INVALID_REVIEWER_CURSOR", message: "The reviewer cursor is invalid. Refresh the reviewer list." } });
      return;
    }

    const users: { uid: string; displayName: string; handle: string }[] = [];
    let scanCursor = cursor;
    let hasMore = false;
    const scanSize = 50;
    const maxScans = 2;
    for (let scan = 0; scan < maxScans && users.length <= rawLimit; scan += 1) {
      let query = adminDb.collection("role_assignments")
        .where("roles", "array-contains", "REVIEWER")
        .orderBy(FieldPath.documentId())
        .limit(scanSize);
      if (scanCursor) query = query.startAfter(scanCursor);
      const assignments = await query.get();
      if (assignments.empty) {
        hasMore = false;
        break;
      }
      const candidateIds = assignments.docs
        .map((assignment) => assignment.id)
        .filter((candidateId) => candidateId !== uid);
      const [profileSnapshots, authResult] = candidateIds.length
        ? await Promise.all([
            readInBatches(
              candidateIds.map((candidateId) => adminDb.collection("users").doc(candidateId)),
              (refs) => adminDb.getAll(...refs),
              100,
            ),
            adminAuth.getUsers(candidateIds.map((candidateId) => ({ uid: candidateId }))),
          ])
        : [[], { users: [] }];
      const profilesById = new Map(profileSnapshots.map((snapshot) => [snapshot.id, snapshot]));
      const accountsById = new Map(authResult.users.map((account) => [account.uid, account]));
      const candidates = assignments.docs.map((assignment) => {
        const candidateId = assignment.id;
        if (candidateId === uid) return null;
        const profile = profilesById.get(candidateId);
        const account = accountsById.get(candidateId) ?? null;
        if (!profile?.exists || !account || account.disabled || !account.emailVerified
          || profile.data()?.suspended === true
          || !Array.isArray(account.customClaims?.roles)
          || !account.customClaims.roles.includes("REVIEWER")) return null;
        const data = profile.data()!;
        return {
          uid: candidateId,
          displayName: typeof data.displayName === "string" ? data.displayName : "QUIZARE member",
          handle: typeof data.handle === "string" ? data.handle : "",
        };
      });
      for (let index = 0; index < candidates.length; index += 1) {
        const candidate = candidates[index];
        if (!candidate) continue;
        if (users.length === rawLimit) {
          hasMore = true;
          break;
        }
        users.push(candidate);
        scanCursor = assignments.docs[index]!.id;
      }
      if (hasMore) break;
      scanCursor = assignments.docs[assignments.docs.length - 1]!.id;
      if (assignments.size < scanSize) {
        hasMore = false;
        break;
      }
      hasMore = true;
    }
    users.sort((a, b) => a.displayName.localeCompare(b.displayName));
    res.json({ users, nextCursor: hasMore ? scanCursor : null });
  } catch (error) {
    next(error);
  }
});
