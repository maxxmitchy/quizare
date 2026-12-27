import { randomUUID } from "node:crypto";
import { Router } from "express";
import { FieldPath, FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "../firebase.js";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";

export const adminRouter = Router();
adminRouter.use(requireAuth, requireVerifiedEmail);

const CONTENT_TRASH_COLLECTIONS: Record<string, string> = {
  challenges: "quizzes", courses: "learn_courses", lessons: "learn_lessons", taxonomy: "question_taxonomy",
};

adminRouter.get("/content-trash", async (req, res, next) => {
  try {
    const user = req.firebaseUser!;
    if (!isAdmin(user)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required.");
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const entries: Array<Record<string, unknown>> = [];
    for (const [kind, collection] of Object.entries(CONTENT_TRASH_COLLECTIONS)) {
      const page = await adminDb.collection(collection).where("deletedAtMs", ">", 0).orderBy("deletedAtMs", "desc").limit(limit).get();
      for (const doc of page.docs) entries.push({ id: doc.id, kind, title: String(doc.data().title ?? doc.data().name ?? doc.id), deletedAtMs: doc.data().deletedAtMs, deletedBy: doc.data().deletedBy ?? null, deleteReason: doc.data().deleteReason ?? "", previousStatus: doc.data().deletedPreviousStatus ?? null });
    }
    const questionPage = await adminDb.collectionGroup("questions").where("deletedAtMs", ">", 0).orderBy("deletedAtMs", "desc").limit(limit).get();
    for (const doc of questionPage.docs) entries.push({ id: doc.id, kind: "questions", parentId: doc.ref.parent.parent?.id ?? "", title: String(doc.data().prompt ?? doc.data().question ?? doc.id), deletedAtMs: doc.data().deletedAtMs, deletedBy: doc.data().deletedBy ?? null, deleteReason: doc.data().deleteReason ?? "" });
    entries.sort((a,b) => Number(b.deletedAtMs) - Number(a.deletedAtMs));
    return res.json({ items: entries.slice(0, limit), count: entries.length });
  } catch (error) { next(error); }
});

adminRouter.post("/content-trash/:kind/:id", async (req, res, next) => {
  try {
    const user = req.firebaseUser!;
    if (!isAdmin(user)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required.");
    const kind = String(req.params.kind), id = clean(req.params.id, 128), reason = clean(req.body?.reason, 500);
    if (!id || reason.length < 8) return fail(res, 400, "DELETE_REASON_REQUIRED", "Provide a deletion reason of at least eight characters.");
    const now = Date.now();
    const metadata = { deletedAtMs: now, deletedBy: user.uid, deleteReason: reason, updatedAtMs: now, updatedBy: user.uid };
    let ref: FirebaseFirestore.DocumentReference;
    if (kind === "questions") {
      const parentId = clean(req.body?.parentId, 128);
      if (!parentId) return fail(res, 400, "QUESTION_PARENT_REQUIRED", "The parent challenge is required to delete a challenge question.");
      ref = adminDb.collection("quizzes").doc(parentId).collection("questions").doc(id);
      await adminDb.runTransaction(async tx => {
        const [question, quiz] = await Promise.all([tx.get(ref), tx.get(ref.parent.parent!)]);
        if (!question.exists || !quiz.exists) throw Object.assign(new Error("Question or parent challenge not found."), { status: 404, code: "CONTENT_NOT_FOUND" });
        tx.update(ref, metadata);
        tx.create(adminDb.collection("audit_logs").doc(), { ...audit(user, "CONTENT_SOFT_DELETED", id, `Soft-deleted question from challenge ${parentId}: ${reason}`), createdAt: FieldValue.serverTimestamp() });
      });
      return res.json({ deleted: true, kind, id });
    }
    const collection = CONTENT_TRASH_COLLECTIONS[kind];
    if (!collection) return fail(res, 404, "CONTENT_KIND_NOT_FOUND", "This content type cannot be soft-deleted.");
    ref = adminDb.collection(collection).doc(id);
    await adminDb.runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw Object.assign(new Error("Content not found."), { status: 404, code: "CONTENT_NOT_FOUND" });
      const old = snap.data()!;
      if (old.deletedAtMs) throw Object.assign(new Error("This content is already in Recently Deleted."), { status: 409, code: "CONTENT_ALREADY_DELETED" });
      const update: Record<string, unknown> = { ...metadata };
      if (kind === "courses" || kind === "lessons") {
        update.deletedPreviousStatus = old.status ?? "DRAFT";
        update.status = "ARCHIVED";
        update.version = Number(old.version ?? 0) + 1;
      }
      if (kind === "taxonomy") { update.deletedPreviousActive = old.active === true; update.active = false; }
      tx.update(ref, update);
      tx.create(adminDb.collection("audit_logs").doc(), { ...audit(user, "CONTENT_SOFT_DELETED", id, `Soft-deleted ${kind.slice(0,-1)} ${String(old.title ?? old.name ?? id)}: ${reason}`), createdAt: FieldValue.serverTimestamp() });
    });
    return res.json({ deleted: true, kind, id });
  } catch (error) { next(error); }
});

adminRouter.post("/content-trash/:kind/:id/restore", async (req, res, next) => {
  try {
    const user = req.firebaseUser!;
    if (!isAdmin(user)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required.");
    const kind = String(req.params.kind), id = clean(req.params.id, 128), reason = clean(req.body?.reason, 500);
    if (reason.length < 8) return fail(res, 400, "RESTORE_REASON_REQUIRED", "Provide a restoration reason of at least eight characters.");
    const now = Date.now();
    if (kind === "questions") {
      const parentId = clean(req.body?.parentId, 128);
      if (!parentId) return fail(res, 400, "QUESTION_PARENT_REQUIRED", "The parent challenge is required to restore this question.");
      const quizRef = adminDb.collection("quizzes").doc(parentId), questionRef = quizRef.collection("questions").doc(id);
      await adminDb.runTransaction(async tx => {
        const [question, quiz] = await Promise.all([tx.get(questionRef), tx.get(quizRef)]);
        if (!question.exists || !quiz.exists || !question.data()?.deletedAtMs) throw Object.assign(new Error("Deleted question or parent challenge not found."), { status: 404, code: "DELETED_CONTENT_NOT_FOUND" });
        // The original questionDocumentIds array and orderIndex are intentionally unchanged.
        tx.update(questionRef, { deletedAtMs: FieldValue.delete(), deletedBy: FieldValue.delete(), deleteReason: FieldValue.delete(), updatedAtMs: now });
        tx.create(adminDb.collection("audit_logs").doc(), { ...audit(user, "CONTENT_RESTORED", id, `Restored question in challenge ${parentId}: ${reason}`), createdAt: FieldValue.serverTimestamp() });
      });
      return res.json({ restored: true, kind, id });
    }
    const collection = CONTENT_TRASH_COLLECTIONS[kind];
    if (!collection) return fail(res, 404, "CONTENT_KIND_NOT_FOUND", "This content type cannot be restored.");
    const ref = adminDb.collection(collection).doc(id);
    await adminDb.runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists || !snap.data()?.deletedAtMs) throw Object.assign(new Error("Deleted content not found."), { status: 404, code: "DELETED_CONTENT_NOT_FOUND" });
      const old = snap.data()!;
      const update: Record<string, unknown> = { deletedAtMs: FieldValue.delete(), deletedBy: FieldValue.delete(), deleteReason: FieldValue.delete(), updatedAtMs: now, updatedBy: user.uid };
      if (kind === "courses" || kind === "lessons") { update.status = old.deletedPreviousStatus ?? "DRAFT"; update.deletedPreviousStatus = FieldValue.delete(); update.version = Number(old.version ?? 0) + 1; }
      if (kind === "taxonomy") { update.active = old.deletedPreviousActive === true; update.deletedPreviousActive = FieldValue.delete(); }
      tx.update(ref, update);
      tx.create(adminDb.collection("audit_logs").doc(), { ...audit(user, "CONTENT_RESTORED", id, `Restored ${kind.slice(0,-1)} ${String(old.title ?? old.name ?? id)}: ${reason}`), createdAt: FieldValue.serverTimestamp() });
    });
    return res.json({ restored: true, kind, id });
  } catch (error) { next(error); }
});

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

const pageSizeFrom = (value: unknown, fallback = 50) => {
  const parsed = Number.parseInt(String(value ?? fallback), 10);
  return Number.isFinite(parsed) ? Math.min(50, Math.max(1, parsed)) : Math.min(50, Math.max(1, fallback));
};
const matchesAdminSearch = (values: unknown[], query: string) =>
  !query || values.some((value) => String(value ?? "").toLowerCase().includes(query));

adminRouter.get("/users", async (req, res, next) => {
  try {
    if (!isAdmin(req.firebaseUser!)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required.");
    const pageSize = pageSizeFrom(req.query.limit);
    const queryText = clean(req.query.q, 100).toLowerCase();
    const cursor = typeof req.query.cursor === "string" ? req.query.cursor : "";
    if (cursor && !/^[A-Za-z0-9_-]{1,128}$/.test(cursor)) return fail(res, 400, "INVALID_ADMIN_CURSOR", "The member directory cursor is invalid. Refresh the directory.");
    const scanLimit = queryText ? 250 : pageSize + 1;
    let query = adminDb.collection("users").orderBy(FieldPath.documentId()).limit(scanLimit + 1);
    if (cursor) query = query.startAfter(cursor);
    const snapshot = await query.get();
    const docs = snapshot.docs.slice(0, scanLimit);
    const hasMoreDocs = snapshot.size > scanLimit;
    const authUsers = new Map<string, import("firebase-admin/auth").UserRecord>();
    for (let offset = 0; offset < docs.length; offset += 100) {
      const chunk = docs.slice(offset, offset + 100);
      const result = await adminAuth.getUsers(chunk.map((doc) => ({ uid: doc.id })));
      for (const account of result.users) authUsers.set(account.uid, account);
    }
    const candidates = docs.map((doc) => {
      const data = doc.data();
      const account = authUsers.get(doc.id) ?? null;
      const claimRoles = Array.isArray(account?.customClaims?.roles)
        ? account.customClaims.roles.filter((role: unknown): role is ManagedRole => roles.includes(role as ManagedRole))
        : [];
      const effectiveRoles = [...new Set([
        ...claimRoles,
        ...(account?.customClaims?.admin === true && !claimRoles.includes("ADMIN") ? ["ADMIN" as const] : []),
      ])];
      return {
        uid: doc.id, displayName: clean(data.displayName, 80) || "QUIZARE member",
        handle: clean(data.handle, 40), email: account?.email ?? null,
        emailVerified: account?.emailVerified ?? false, disabled: account ? account.disabled : true,
        suspended: data.suspended === true,
        roles: effectiveRoles,
      };
    }).filter((member) => matchesAdminSearch([member.uid, member.displayName, member.handle, member.email], queryText));
    const users = candidates.slice(0, pageSize);
    const hasExtraMatch = candidates.length > pageSize;
    const nextCursor = hasExtraMatch
      ? users[users.length - 1]?.uid ?? null
      : docs.length === scanLimit && hasMoreDocs ? docs[docs.length - 1]?.id ?? null : null;
    return res.json({ users, scanned: docs.length, nextCursor, scope: "CURRENT_PAGE_ONLY" });
  } catch (error) { next(error); }
});

adminRouter.get("/transactions", async (req, res, next) => {
  try {
    if (!isAdmin(req.firebaseUser!)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required.");
    const pageSize = pageSizeFrom(req.query.limit);
    const queryText = clean(req.query.q, 120).toLowerCase();
    const status = clean(req.query.status, 40).toUpperCase();
    const provider = clean(req.query.provider, 40).toUpperCase();
    const cursor = clean(req.query.cursor, 180);
    if (req.query.cursor && (!cursor || !/^[A-Za-z0-9_-]{1,180}$/.test(cursor))) return fail(res, 400, "INVALID_ADMIN_CURSOR", "The transaction cursor is invalid. Refresh the directory.");
    const scanLimit = queryText || status || provider ? 250 : pageSize + 1;
    let query = adminDb.collection("transactions").orderBy("createdAt", "desc").limit(scanLimit + 1);
    if (cursor) {
      const cursorSnapshot = await adminDb.collection("transactions").doc(cursor).get();
      if (!cursorSnapshot.exists || !cursorSnapshot.get("createdAt")) return fail(res, 400, "INVALID_ADMIN_CURSOR", "The transaction cursor is no longer available. Refresh the directory.");
      query = query.startAfter(cursorSnapshot);
    }
    const snapshot = await query.get();
    const docs = snapshot.docs.slice(0, scanLimit);
    const hasMoreDocs = snapshot.size > scanLimit;
    const candidates = docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id, quizId: String(data.quizId ?? ""), userId: String(data.userId ?? ""),
        provider: String(data.provider ?? "UNKNOWN"), status: String(data.status ?? "UNKNOWN"),
        reference: String(data.reference ?? data.idempotencyKey ?? doc.id),
        amountMinor: Number.isSafeInteger(data.amountMinor) ? data.amountMinor : 0,
        currency: String(data.currency ?? "NGN"), createdAtMs: data.createdAt?.toMillis?.() ?? 0,
        _createdAt: data.createdAt,
      };
    }).filter((item) =>
      (!status || item.status.toUpperCase() === status)
      && (!provider || item.provider.toUpperCase() === provider)
      && matchesAdminSearch([item.id, item.quizId, item.userId, item.provider, item.status, item.reference], queryText));
    const visible = candidates.slice(0, pageSize);
    const hasExtraMatch = candidates.length > pageSize;
    const lastVisible = visible[visible.length - 1];
    const lastScanned = docs[docs.length - 1];
    const cursorDoc = hasExtraMatch && lastVisible
      ? docs.find((doc) => doc.id === lastVisible.id)
      : docs.length === scanLimit && hasMoreDocs ? lastScanned : undefined;
    return res.json({
      transactions: visible.map(({ _createdAt, ...item }) => item),
      scanned: docs.length, nextCursor: cursorDoc?.id ?? null,
      scope: "CURRENT_PAGE_ONLY",
    });
  } catch (error) { next(error); }
});

adminRouter.get("/audit-history", async (req, res, next) => {
  try {
    if (!isAdmin(req.firebaseUser!)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required.");
    const pageSize = pageSizeFrom(req.query.limit, 100);
    const queryText = clean(req.query.q, 120).toLowerCase();
    const action = clean(req.query.action, 100).toUpperCase();
    const actorId = clean(req.query.actorId, 128);
    const targetId = clean(req.query.targetId, 128);
    const cursor = clean(req.query.cursor, 180);
    if (req.query.cursor && (!cursor || !/^[A-Za-z0-9_-]{1,180}$/.test(cursor))) return fail(res, 400, "INVALID_ADMIN_CURSOR", "The audit cursor is invalid. Refresh audit history.");
    const scanLimit = queryText || action || actorId || targetId ? 250 : pageSize + 1;
    let query = adminDb.collection("audit_logs").orderBy("createdAt", "desc").limit(scanLimit + 1);
    if (cursor) {
      const cursorSnapshot = await adminDb.collection("audit_logs").doc(cursor).get();
      if (!cursorSnapshot.exists || !cursorSnapshot.get("createdAt")) return fail(res, 400, "INVALID_ADMIN_CURSOR", "The audit cursor is no longer available. Refresh audit history.");
      query = query.startAfter(cursorSnapshot);
    }
    const snapshot = await query.get();
    const docs = snapshot.docs.slice(0, scanLimit);
    const hasMoreDocs = snapshot.size > scanLimit;
    const candidates = docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id, actorId: String(data.actorId ?? ""), actorName: String(data.actorName ?? "QUIZARE member"),
        action: String(data.action ?? "ACCOUNT_ACTIVITY"), targetId: String(data.targetId ?? ""),
        summary: String(data.summary ?? "Activity recorded."), createdAtMs: data.createdAt?.toMillis?.() ?? 0,
      };
    }).filter((entry) =>
      (!action || entry.action.toUpperCase().includes(action))
      && (!actorId || entry.actorId === actorId)
      && (!targetId || entry.targetId === targetId)
      && matchesAdminSearch([entry.actorName, entry.action, entry.targetId, entry.summary], queryText));
    const visible = candidates.slice(0, pageSize);
    const hasExtraMatch = candidates.length > pageSize;
    const lastVisible = visible[visible.length - 1];
    const lastScanned = docs[docs.length - 1];
    const cursorDoc = hasExtraMatch && lastVisible
      ? docs.find((doc) => doc.id === lastVisible.id)
      : docs.length === scanLimit && hasMoreDocs ? lastScanned : undefined;
    return res.json({
      entries: visible, scanned: docs.length, nextCursor: cursorDoc?.id ?? null,
      scope: "CURRENT_PAGE_ONLY",
    });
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
    const uid = req.firebaseUser!.uid;
    const pageSize = pageSizeFrom(req.query.limit);
    const cursor = typeof req.query.cursor === "string" ? req.query.cursor : "";
    if (req.query.cursor !== undefined && (typeof req.query.cursor !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(cursor))) {
      return fail(res, 400, "INVALID_CATEGORY_PROPOSAL_CURSOR", "The category proposal cursor is invalid. Refresh your submissions.");
    }
    const collection = adminDb.collection("category_proposals");
    if (cursor) {
      const cursorSnapshot = await collection.doc(cursor).get();
      if (!cursorSnapshot.exists || cursorSnapshot.data()?.proposedBy !== uid) {
        return fail(res, 400, "INVALID_CATEGORY_PROPOSAL_CURSOR", "The category proposal cursor is no longer available. Refresh your submissions.");
      }
    }
    let query = collection.where("proposedBy", "==", uid).orderBy(FieldPath.documentId()).limit(pageSize + 1);
    if (cursor) query = query.startAfter(cursor);
    const snapshot = await query.get();
    const hasMore = snapshot.size > pageSize;
    const proposals = (hasMore ? snapshot.docs.slice(0, pageSize) : snapshot.docs)
      .map((doc) => ({ ...doc.data(), id: doc.id }));
    const nextCursor = hasMore ? proposals[proposals.length - 1]?.id ?? null : null;
    return res.json({ proposals, nextCursor });
  } catch (error) { next(error); }
});

adminRouter.get("/categories/proposals", async (req, res, next) => {
  try {
    if (!isModerator(req.firebaseUser!)) return fail(res, 403, "MODERATOR_REQUIRED", "Moderator access is required.");
    const pageSize = pageSizeFrom(req.query.limit);
    const queryText = clean(req.query.q, 100).toLowerCase();
    const status = clean(req.query.status, 40).toUpperCase();
    const cursor = typeof req.query.cursor === "string" ? req.query.cursor : "";
    if (cursor && !/^[A-Za-z0-9_-]{1,128}$/.test(cursor)) return fail(res, 400, "INVALID_ADMIN_CURSOR", "The category moderation cursor is invalid. Refresh the queue.");
    const scanLimit = queryText || status ? 250 : pageSize + 1;
    let query = adminDb.collection("category_proposals").orderBy(FieldPath.documentId()).limit(scanLimit + 1);
    if (cursor) query = query.startAfter(cursor);
    const snapshot = await query.get();
    const docs = snapshot.docs.slice(0, scanLimit);
    const hasMoreDocs = snapshot.size > scanLimit;
    const candidates = docs.map((doc) => {
      const data = doc.data();
      return {
        ...data, id: doc.id,
        name: clean(data.name, 70), description: clean(data.description, 300),
        proposedByName: clean(data.proposedByName, 100),
        tags: Array.isArray(data.tags) ? data.tags.filter((tag: unknown): tag is string => typeof tag === "string").slice(0, 8) : [],
        status: clean(data.status, 20).toUpperCase(),
      };
    }).filter((proposal) =>
      (!status || proposal.status === status)
      && matchesAdminSearch([proposal.name, proposal.description, proposal.proposedByName, ...(proposal.tags ?? [])], queryText));
    const proposals = candidates.slice(0, pageSize);
    const hasExtraMatch = candidates.length > pageSize;
    const nextCursor = hasExtraMatch
      ? proposals[proposals.length - 1]?.id ?? null
      : docs.length === scanLimit && hasMoreDocs ? docs[docs.length - 1]?.id ?? null : null;
    return res.json({ proposals, scanned: docs.length, nextCursor, scope: "CURRENT_PAGE_ONLY" });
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
    const reason = clean(req.body?.reason, 500);
    if (reason.length < 8) return fail(res, 400, "FEATURED_QUIZ_REASON_REQUIRED", "Provide an explanation of at least eight characters for this homepage governance change.");
    const quizId = req.body?.quizId === null ? null : clean(req.body?.quizId, 128);
    if (req.body?.quizId !== null && !quizId) return fail(res, 400, "INVALID_QUIZ_ID", "Choose a valid quiz or clear the featured selection.");

    const outcome = await adminDb.runTransaction(async (tx) => {
      const featuredQuery = adminDb.collection("quizzes").where("featuredOnHome", "==", true);
      const featuredSnapshot = await tx.get(featuredQuery);
      const targetRef = quizId ? adminDb.collection("quizzes").doc(quizId) : null;
      const targetSnapshot = targetRef ? await tx.get(targetRef) : null;
      if (targetRef && !targetSnapshot?.exists) throw Object.assign(new Error("The selected quiz was not found."), { status: 404, code: "QUIZ_NOT_FOUND" });
      if (targetSnapshot?.exists) {
        const quiz = targetSnapshot.data()!;
        const eligible = quiz.visibility === "PUBLIC" &&
          ["REGISTRATION_OPEN", "LIVE"].includes(String(quiz.status)) &&
          quiz.reviewerApproved === true;
        if (!eligible) throw Object.assign(new Error("Only publicly visible, independently reviewer-approved quizzes can be featured."), { status: 409, code: "QUIZ_NOT_ELIGIBLE" });
      }
      const alreadyFeatured = quizId
        ? featuredSnapshot.size === 1 && featuredSnapshot.docs[0]?.id === quizId
        : featuredSnapshot.empty;
      if (alreadyFeatured) return { alreadyApplied: true };
      for (const doc of featuredSnapshot.docs) {
        if (doc.id !== quizId) tx.update(doc.ref, { featuredOnHome: false, updatedAt: FieldValue.serverTimestamp() });
      }
      if (targetRef && targetSnapshot?.exists) tx.update(targetRef, { featuredOnHome: true, updatedAt: FieldValue.serverTimestamp() });
      tx.create(adminDb.collection("audit_logs").doc(), audit(actor, "HOMEPAGE_FEATURED_QUIZ_UPDATED", quizId ?? "none", quizId ? `Set homepage featured quiz to ${quizId}. Reason: ${reason}` : `Cleared the manually featured homepage quiz. Reason: ${reason}`));
      return { alreadyApplied: false };
    });
    return res.json({ quizId, alreadyApplied: outcome.alreadyApplied, message: outcome.alreadyApplied
      ? "The requested homepage feature is already active."
      : quizId ? "Homepage featured quiz updated." : "Manual homepage feature cleared; automatic selection is active." });
  } catch (error) { next(error); }
});
