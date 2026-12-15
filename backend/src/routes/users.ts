import { Router } from "express";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import { adminAuth, adminDb } from "../firebase.js";

async function mapWithConcurrency<T, R>(items: readonly T[], concurrency: number, mapper: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(items.length, Math.max(1, Math.floor(concurrency)));
  await Promise.all(Array.from({ length: workerCount }, async () => {
    while (true) {
      const index = nextIndex++;
      if (index >= items.length) return;
      results[index] = await mapper(items[index]!, index);
    }
  }));
  return results;
}



export const usersRouter = Router();
usersRouter.use(requireAuth, requireVerifiedEmail);

usersRouter.get("/eligible", async (req, res, next) => {
  try {
    const uid = req.firebaseUser?.uid;
    if (!uid) {
      res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Authentication is required." } });
      return;
    }

    // Only platform-designated, active reviewers can be assigned to a publishing
    // workflow. Profile existence alone does not grant reviewer authority.
    const assignments = await adminDb.collection("role_assignments")
      .where("roles", "array-contains", "REVIEWER")
      .limit(100)
      .get();
    const candidates = await mapWithConcurrency(assignments.docs, 8, async (assignment) => {
      const candidateId = assignment.id;
      if (candidateId === uid) return null;
      const [profile, account] = await Promise.all([
        adminDb.collection("users").doc(candidateId).get(),
        adminAuth.getUser(candidateId).catch((error: unknown) => {
          if (typeof error === "object" && error !== null && "code" in error
            && error.code === "auth/user-not-found") return null;
          throw error;
        }),
      ]);
      if (!profile.exists || !account || account.disabled || !account.emailVerified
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
    const users = candidates.filter((candidate): candidate is NonNullable<typeof candidate> => candidate !== null)
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
    res.json({ users });
  } catch (error) {
    next(error);
  }
});
