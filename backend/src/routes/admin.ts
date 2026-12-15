import { randomUUID } from "node:crypto";
import { Router } from "express";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "../firebase.js";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";

export const adminRouter = Router();
adminRouter.use(requireAuth, requireVerifiedEmail);

const fail = (res: import("express").Response, status: number, code: string, message: string) =>
  res.status(status).json({ error: { code, message } });
const clean = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";
const roles = ["REVIEWER", "MODERATOR", "ADMIN"] as const;
type ManagedRole = typeof roles[number];
type Actor = NonNullable<Express.Request["firebaseUser"]>;
const hasRole = (user: Actor, role: ManagedRole) =>
  user.admin === true || (Array.isArray(user.roles) && user.roles.includes(role));
const isAdmin = (user: Actor) => hasRole(user, "ADMIN");
const isModerator = (user: Actor) => isAdmin(user) || hasRole(user, "MODERATOR");
const hasAdminClaim = (user: { customClaims?: Record<string, unknown> }): boolean => {
  const claims = user.customClaims ?? {};
  return claims.admin === true || (Array.isArray(claims.roles) && claims.roles.includes("ADMIN"));
};

async function hasAnotherAdministrator(excludedUid: string): Promise<boolean> {
  let pageToken: string | undefined;
  do {
    const page = await adminAuth.listUsers(1000, pageToken);
    if (page.users.some((user) => user.uid !== excludedUid && hasAdminClaim(user))) return true;
    pageToken = page.pageToken;
  } while (pageToken);
  return false;
}

const actorName = (user: Actor) => clean(user.name || user.email?.split("@")[0] || "QUIZARE administrator", 80);
const audit = (actor: Actor, action: string, targetId: string, summary: string) => ({
  actorId: actor.uid, actorName: actorName(actor), action, targetId, summary,
  createdAt: FieldValue.serverTimestamp(),
});

adminRouter.get("/users", async (req, res, next) => {
  try {
    if (!isAdmin(req.firebaseUser!)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required.");
    const snapshot = await adminDb.collection("users").orderBy("displayName").limit(200).get();
    const users = await Promise.all(snapshot.docs.map(async (doc) => {
      const [authUser, assignment] = await Promise.all([
        adminAuth.getUser(doc.id).catch((error: unknown) => {
          // A stale Firestore profile must not make the entire administrator directory unavailable.
          // Keep the orphan visible and fail closed until the account is reconciled.
          if (typeof error === "object" && error !== null && "code" in error
            && error.code === "auth/user-not-found") return null;
          throw error;
        }),
        adminDb.collection("role_assignments").doc(doc.id).get(),
      ]);
      const data = doc.data();
      return {
        uid: doc.id, displayName: clean(data.displayName, 80) || "QUIZARE member",
        handle: clean(data.handle, 40), email: authUser?.email ?? null,
        emailVerified: authUser?.emailVerified ?? false, disabled: authUser ? authUser.disabled : true,
        suspended: data.suspended === true,
        roles: Array.isArray(assignment.data()?.roles) ? assignment.data()!.roles : [],
      };
    }));
    return res.json({ users });
  } catch (error) { next(error); }
});

adminRouter.get("/transactions", async (req, res, next) => {
  try {
    if (!isAdmin(req.firebaseUser!)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required.");
    const snapshot = await adminDb.collection("transactions").orderBy("createdAt", "desc").limit(250).get();
    const transactions = snapshot.docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        quizId: String(data.quizId ?? ""),
        userId: String(data.userId ?? ""),
        provider: String(data.provider ?? "UNKNOWN"),
        status: String(data.status ?? "UNKNOWN"),
        reference: String(data.reference ?? data.idempotencyKey ?? doc.id),
        amountMinor: Number.isSafeInteger(data.amountMinor) ? data.amountMinor : 0,
        currency: String(data.currency ?? "NGN"),
        createdAtMs: data.createdAt?.toMillis?.() ?? 0,
      };
    });
    return res.json({ transactions });
  } catch (error) { next(error); }
});

adminRouter.patch("/users/:uid/roles", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!isAdmin(actor)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required.");
    const uid = clean(req.params.uid, 128);
    if (!uid || uid === actor.uid) return fail(res, 400, "SELF_ROLE_CHANGE_BLOCKED", "Administrators cannot change their own role assignments.");
    if (!Array.isArray(req.body?.roles) || req.body.roles.some((role: unknown) => !roles.includes(role as ManagedRole))) {
      return fail(res, 400, "INVALID_ROLES", "Roles must contain only REVIEWER, MODERATOR or ADMIN.");
    }
    const reason = clean(req.body?.reason, 500);
    if (reason.length < 8) return fail(res, 400, "ROLE_CHANGE_REASON_REQUIRED", "Provide an explanation of at least eight characters for every privileged role change.");
    const nextRoles = [...new Set(req.body.roles as ManagedRole[])];
    const target = await adminAuth.getUser(uid);
    const currentClaims = target.customClaims ?? {};
    const currentRoles = Array.isArray(currentClaims.roles) ? currentClaims.roles.filter((role): role is string => typeof role === "string") : [];
    const wasAdmin = currentClaims.admin === true || currentRoles.includes("ADMIN");
    const willAdmin = nextRoles.includes("ADMIN");
    const assignmentSnapshot = await adminDb.collection("role_assignments").doc(uid).get();
    const assignedRoles = Array.isArray(assignmentSnapshot.data()?.roles)
      ? assignmentSnapshot.data()!.roles.filter((role: unknown): role is ManagedRole => roles.includes(role as ManagedRole))
      : [];
    const sameRoles = (left: string[], right: string[]) =>
      left.length === right.length && left.every((role, index) => role === right[index]);
    if (assignmentSnapshot.exists && sameRoles(assignedRoles, nextRoles)
      && sameRoles(currentRoles.filter((role) => roles.includes(role as ManagedRole)), nextRoles)
      && wasAdmin === willAdmin) {
      return res.json({ uid, roles: nextRoles, alreadyApplied: true, message: "These role assignments are already in effect." });
    }
    if (nextRoles.length > 0 && (target.disabled || !target.emailVerified)) {
      return fail(res, 422, "ACCOUNT_NOT_ELIGIBLE", "Only active, email-verified accounts can hold privileged roles.");
    }
    if (wasAdmin && !willAdmin && !(await hasAnotherAdministrator(uid))) {
      return fail(res, 409, "LAST_ADMIN_PROTECTED", "Assign administrator access to another eligible account before revoking the final administrator.");
    }
    const preservedRoles = currentRoles.filter((role) => !roles.includes(role as ManagedRole));
    const claimsRoles = [...new Set([...preservedRoles, ...nextRoles])];
    const nextClaims = { ...currentClaims, roles: claimsRoles, admin: willAdmin };
    const batch = adminDb.batch();
    const assignmentRef = adminDb.collection("role_assignments").doc(uid);
    batch.set(assignmentRef, {
      uid, roles: nextRoles, updatedBy: actor.uid, updatedAt: FieldValue.serverTimestamp(),
    });
    batch.create(adminDb.collection("audit_logs").doc(), audit(actor, "USER_ROLES_UPDATED", uid, `Updated privileged roles for ${uid}: ${nextRoles.join(", ") || "none"}. Reason: ${reason}`));
    try {
      await adminAuth.setCustomUserClaims(uid, nextClaims);
      await adminAuth.revokeRefreshTokens(uid);
      await batch.commit();
    } catch (error) {
      try {
        await adminAuth.setCustomUserClaims(uid, currentClaims);
        await adminAuth.revokeRefreshTokens(uid);
      } catch (rollbackError) {
        console.error("Role assignment rollback failed; manual reconciliation required.", { uid, rollbackError });
      }
      throw error;
    }
    return res.json({ uid, roles: nextRoles, message: "Role assignments updated. The member must sign in again to receive the updated privileges." });
  } catch (error) { next(error); }
});

adminRouter.patch("/users/:uid/suspension", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!isAdmin(actor)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required.");
    const uid = clean(req.params.uid, 128);
    const suspended = req.body?.suspended;
    const reason = clean(req.body?.reason, 500);
    if (!uid || uid === actor.uid) return fail(res, 400, "SELF_SUSPENSION_BLOCKED", "Administrators cannot suspend or reinstate their own account.");
    if (typeof suspended !== "boolean" || (suspended && reason.length < 8)) return fail(res, 400, "INVALID_SUSPENSION", "Provide a suspension state and a reason of at least eight characters when suspending.");

    const target = await adminAuth.getUser(uid);
    if (suspended && hasAdminClaim(target)) return fail(res, 409, "ADMIN_SUSPENSION_REQUIRES_TRANSFER", "Transfer administrator access before suspending this administrator.");

    // Auth and Firestore cannot share a transaction. Persist a durable,
    // fail-closed pending operation first so a retry can finish safely after
    // interruption. The original requester remains immutable across retries.
    const stateRef = adminDb.collection("account_security_states").doc(uid);
    const profileRef = adminDb.collection("users").doc(uid);
    const proposedOperationId = randomUUID();
    const normalizedReason = suspended ? reason : "";
    const operation = await adminDb.runTransaction(async (transaction) => {
      const [stateSnapshot, profileSnapshot] = await Promise.all([
        transaction.get(stateRef), transaction.get(profileRef),
      ]);
      const state = stateSnapshot.data();

      if (state?.status === "PENDING") {
        const pendingOperationId = clean(state.operationId, 80);
        if (!pendingOperationId) {
          throw Object.assign(new Error("The pending account security operation is incomplete and requires operator reconciliation."), {
            status: 503, code: "SUSPENSION_OPERATION_CORRUPT",
          });
        }
        // Repair legacy/inconsistent pending records too: a retry must restore
        // the Firestore access block before touching Firebase Auth. Commit this
        // repair even when the caller supplied a conflicting operation.
        transaction.set(profileRef, {
          suspended: true,
          suspensionSyncStatus: "PENDING",
          suspensionOperationId: pendingOperationId,
          suspensionRequestedBy: clean(state.requestedBy, 128) || actor.uid,
          ...(state.targetSuspended === true ? { suspensionReason: clean(state.reason, 500) } : {}),
        }, { merge: true });
        if (state.targetSuspended !== suspended || clean(state.reason, 500) !== normalizedReason) {
          return { operationId: pendingOperationId, resumed: false, alreadyApplied: false, conflict: true };
        }
        return { operationId: pendingOperationId, resumed: true, alreadyApplied: false };
      }

      const profile = profileSnapshot.data();
      if (
        state?.status === "COMPLETED" &&
        state.targetSuspended === suspended &&
        target.disabled === suspended &&
        (profile?.suspended === true) === suspended &&
        profile?.suspensionSyncStatus !== "PENDING"
      ) {
        return { operationId: clean(state.operationId, 80), resumed: false, alreadyApplied: true };
      }

      const operationId = proposedOperationId;
      const operationRef = adminDb.collection("account_security_operations").doc(operationId);
      transaction.create(operationRef, {
        id: operationId, uid, targetSuspended: suspended, reason: normalizedReason || null,
        requestedBy: actor.uid, status: "PENDING",
        createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
      });
      transaction.set(stateRef, {
        uid, operationId, targetSuspended: suspended, reason: normalizedReason,
        status: "PENDING", requestedBy: actor.uid, updatedAt: FieldValue.serverTimestamp(),
      });
      const pendingProfile: Record<string, unknown> = {
        // Every cross-system transition remains fail-closed until Auth and the
        // final Firestore completion batch have both succeeded. This also
        // repairs inconsistent profiles before a reinstatement is attempted.
        suspended: true,
        suspensionSyncStatus: "PENDING",
        suspensionOperationId: operationId,
        suspensionRequestedBy: actor.uid,
        suspensionRequestedAt: FieldValue.serverTimestamp(),
      };
      if (suspended) pendingProfile.suspensionReason = reason;
      else if (!profileSnapshot.exists) pendingProfile.suspensionReason = null;
      transaction.set(profileRef, pendingProfile, { merge: true });
      transaction.create(
        adminDb.collection("audit_logs").doc(`security_${operationId}_requested`),
        audit(actor, suspended ? "USER_SUSPENSION_REQUESTED" : "USER_REINSTATEMENT_REQUESTED", uid,
          suspended ? `Suspension requested: ${reason}` : "Reinstatement requested."),
      );
      return { operationId, resumed: false, alreadyApplied: false };
    });

    if ("conflict" in operation && operation.conflict) {
      return fail(res, 409, "SUSPENSION_OPERATION_PENDING", "A different account security operation is already pending. Retry or reconcile that operation first.");
    }

    if (operation.alreadyApplied) {
      return res.json({
        uid, suspended, operationId: operation.operationId, alreadyApplied: true,
        message: suspended ? "Account is already suspended and synchronized." : "Account is already reinstated and synchronized.",
      });
    }

    try {
      await adminAuth.updateUser(uid, { disabled: suspended });
      if (suspended) await adminAuth.revokeRefreshTokens(uid);

      const operationId = operation.operationId;
      const operationRef = adminDb.collection("account_security_operations").doc(operationId);
      const batch = adminDb.batch();
      batch.set(profileRef, {
        suspended,
        suspensionReason: suspended ? reason : null,
        suspensionUpdatedBy: actor.uid,
        suspensionUpdatedAt: FieldValue.serverTimestamp(),
        suspensionSyncStatus: "SYNCED",
        suspensionOperationId: operationId,
        suspensionRequestedBy: FieldValue.delete(),
        suspensionRequestedAt: FieldValue.delete(),
      }, { merge: true });
      batch.set(stateRef, {
        uid, operationId, targetSuspended: suspended, reason: normalizedReason,
        // Preserve the original requester written by the durable pending
        // operation. A different administrator may be completing recovery.
        completedBy: actor.uid,
        status: "COMPLETED",
        completedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
      batch.set(operationRef, {
        status: "COMPLETED",
        completedBy: actor.uid,
        completedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
      batch.set(
        adminDb.collection("audit_logs").doc(`security_${operationId}_completed`),
        audit(actor, suspended ? "USER_SUSPENDED" : "USER_REINSTATED", uid,
          suspended ? `Suspended account: ${reason}` : "Reinstated account."),
      );
      await batch.commit();
      return res.json({
        uid, suspended, operationId, alreadyApplied: false,
        resumedPendingOperation: operation.resumed,
        message: suspended ? "Account suspended and refresh tokens revoked." : "Account reinstated.",
      });
    } catch (error) {
      console.error("Account security synchronization remains pending; retry the same request.", {
        uid, operationId: operation.operationId, error,
      });
      return res.status(503).json({
        error: {
          code: "SUSPENSION_RECONCILIATION_REQUIRED",
          message: "The account security change is pending synchronization. Retry the same request to complete it.",
        },
        operation: { id: operation.operationId, status: "PENDING", retrySameRequest: true },
      });
    }
  } catch (error) { next(error); }
});

adminRouter.post("/categories/proposals", async (req, res, next) => {
  try {
    const user = req.firebaseUser!;
    const name = clean(req.body?.name, 70);
    const description = clean(req.body?.description, 300);
    const tags = Array.isArray(req.body?.tags) ? req.body.tags.map((tag: unknown) => clean(tag, 30)).filter(Boolean).slice(0, 8) : [];
    if (name.length < 3 || description.length < 15) return fail(res, 400, "INVALID_CATEGORY_PROPOSAL", "Provide a category name and a description of at least 15 characters.");
    const duplicate = await adminDb.collection("categories").where("nameLower", "==", name.toLowerCase()).limit(1).get();
    if (!duplicate.empty) return fail(res, 409, "CATEGORY_EXISTS", "An approved or pending category with this name already exists.");
    const ref = adminDb.collection("category_proposals").doc();
    const batch = adminDb.batch();
    batch.create(ref, {
      id: ref.id, name, nameLower: name.toLowerCase(), description, tags, status: "PENDING",
      proposedBy: user.uid, proposedByName: actorName(user),
      createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
    });
    batch.create(adminDb.collection("audit_logs").doc(), audit(user, "CATEGORY_PROPOSAL_SUBMITTED", ref.id, `Submitted category proposal “${name}”.`));
    await batch.commit();
    return res.status(201).json({ proposal: { id: ref.id, name, description, tags, status: "PENDING" } });
  } catch (error) { next(error); }
});

adminRouter.get("/categories/proposals/mine", async (req, res, next) => {
  try {
    const snapshot = await adminDb.collection("category_proposals").where("proposedBy", "==", req.firebaseUser!.uid).limit(100).get();
    return res.json({ proposals: snapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id })) });
  } catch (error) { next(error); }
});

adminRouter.get("/categories/proposals", async (req, res, next) => {
  try {
    if (!isModerator(req.firebaseUser!)) return fail(res, 403, "MODERATOR_REQUIRED", "Moderator access is required.");
    const snapshot = await adminDb.collection("category_proposals").orderBy("createdAt", "desc").limit(200).get();
    return res.json({ proposals: snapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id })) });
  } catch (error) { next(error); }
});

adminRouter.patch("/categories/proposals/:proposalId", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!isModerator(actor)) return fail(res, 403, "MODERATOR_REQUIRED", "Moderator access is required.");
    const proposalId = clean(req.params.proposalId, 128);
    const decision = req.body?.decision;
    const note = clean(req.body?.note, 500);
    if (!["APPROVED", "REJECTED"].includes(decision)) return fail(res, 400, "INVALID_DECISION", "Choose APPROVED or REJECTED.");
    if (note.length < 8) return fail(res, 400, "MODERATION_NOTE_REQUIRED", "Provide a moderation reason of at least eight characters.");
    const ref = adminDb.collection("category_proposals").doc(proposalId);
    await adminDb.runTransaction(async (tx) => {
      const proposal = await tx.get(ref);
      if (!proposal.exists) throw Object.assign(new Error("Category proposal not found."), { status: 404, code: "PROPOSAL_NOT_FOUND" });
      if (proposal.data()?.status !== "PENDING") throw Object.assign(new Error("This proposal has already been decided."), { status: 409, code: "PROPOSAL_ALREADY_DECIDED" });
      const data = proposal.data()!;
      tx.update(ref, { status: decision, decisionNote: note, reviewedBy: actor.uid, reviewedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      if (decision === "APPROVED") {
        const categoryRef = adminDb.collection("categories").doc(`cat_${proposalId}`);
        tx.create(categoryRef, {
          id: categoryRef.id, name: data.name, nameLower: clean(data.nameLower ?? data.name, 70).toLowerCase(), description: data.description,
          tags: data.tags ?? [], subcategories: [], isOfficial: false, moderationStatus: "APPROVED",
          createdBy: data.proposedBy, approvedBy: actor.uid, createdAt: FieldValue.serverTimestamp(),
        });
      }
      tx.create(adminDb.collection("audit_logs").doc(), audit(actor, `CATEGORY_PROPOSAL_${decision}`, proposalId, `${decision.toLowerCase()} category proposal “${data.name}”. ${note}`.trim()));
    });
    return res.json({ proposalId, status: decision, message: `Category proposal ${decision.toLowerCase()}.` });
  } catch (error) { next(error); }
});

adminRouter.patch("/homepage/featured-quiz", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!isAdmin(actor)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required.");
    const quizId = req.body?.quizId === null ? null : clean(req.body?.quizId, 128);
    if (req.body?.quizId !== null && !quizId) return fail(res, 400, "INVALID_QUIZ_ID", "Choose a valid quiz or clear the featured selection.");

    await adminDb.runTransaction(async (tx) => {
      const featuredQuery = adminDb.collection("quizzes").where("featuredOnHome", "==", true);
      const featuredSnapshot = await tx.get(featuredQuery);
      const targetRef = quizId ? adminDb.collection("quizzes").doc(quizId) : null;
      const targetSnapshot = targetRef ? await tx.get(targetRef) : null;
      if (targetRef && !targetSnapshot?.exists) throw Object.assign(new Error("The selected quiz was not found."), { status: 404, code: "QUIZ_NOT_FOUND" });
      if (targetSnapshot?.exists) {
        const quiz = targetSnapshot.data()!;
        const eligible = quiz.visibility === "PUBLIC" &&
          ["REGISTRATION_OPEN", "LIVE"].includes(String(quiz.status)) &&
          quiz.reviewerApproved === true && quiz.moderatorApproved === true;
        if (!eligible) throw Object.assign(new Error("Only publicly visible, reviewer-approved and moderator-approved quizzes can be featured."), { status: 409, code: "QUIZ_NOT_ELIGIBLE" });
      }
      for (const doc of featuredSnapshot.docs) {
        if (doc.id !== quizId) tx.update(doc.ref, { featuredOnHome: false, updatedAt: FieldValue.serverTimestamp() });
      }
      if (targetRef && targetSnapshot?.exists) tx.update(targetRef, { featuredOnHome: true, updatedAt: FieldValue.serverTimestamp() });
      tx.create(adminDb.collection("audit_logs").doc(), audit(actor, "HOMEPAGE_FEATURED_QUIZ_UPDATED", quizId ?? "none", quizId ? `Set homepage featured quiz to ${quizId}.` : "Cleared the manually featured homepage quiz."));
    });
    return res.json({ quizId, message: quizId ? "Homepage featured quiz updated." : "Manual homepage feature cleared; automatic selection is active." });
  } catch (error) { next(error); }
});

adminRouter.get("/audit", async (req, res, next) => {
  try {
    if (!isAdmin(req.firebaseUser!)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required.");
    const snapshot = await adminDb.collection("audit_logs").orderBy("createdAt", "desc").limit(250).get();
    return res.json({ entries: snapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id, createdAtMs: doc.data().createdAt?.toMillis?.() ?? 0 })) });
  } catch (error) { next(error); }
});
