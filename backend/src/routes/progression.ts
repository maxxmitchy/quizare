import { Router } from "express";
import { FieldPath, FieldValue } from "firebase-admin/firestore";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import { adminDb } from "../firebase.js";
import { calculateMilestoneProgress, calculateProgressionLevel, eligibleProgressionEntries, validateProgressionRuleset } from "../domain/progression.js";
import { FirestoreProgressionAwardRepository } from "../repositories/firestore-progression-award.repository.js";
import type { ProgressionAwardRuleset } from "../repositories/progression-award.repository.js";
import { ProgressionAwardService } from "../services/progression-award.service.js";
import { collectBoundedQueryPages, normalizeCreatedItems, runIndexedQueryWithFallback } from "../domain/firestore-queries.js";

export const progressionRouter = Router();
progressionRouter.use(requireAuth, requireVerifiedEmail);
type Actor = NonNullable<Express.Request["firebaseUser"]>;
const fail = (res: import("express").Response, status: number, code: string, message: string) => res.status(status).json({ error: { code, message } });
const clean = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";
const isAdmin = (user: Actor) => user.admin === true || (Array.isArray(user.roles) && user.roles.includes("ADMIN"));
const isModerator = (user: Actor) => isAdmin(user) || (Array.isArray(user.roles) && user.roles.includes("MODERATOR"));
const actorName = (user: Actor) => clean(user.name || user.email?.split("@")[0] || "QUIZARE administrator", 80);
const configRef = () => adminDb.collection("progression_config").doc("global");
const progressionAwardService = new ProgressionAwardService(new FirestoreProgressionAwardRepository(adminDb));

progressionRouter.get("/me", async (req, res, next) => {
  try {
    const uid = req.firebaseUser!.uid;
    const [account, ledger, milestones, config] = await Promise.all([
      adminDb.collection("progression_accounts").doc(uid).get(),
      runIndexedQueryWithFallback(
        () => adminDb.collection("progression_ledger").where("uid", "==", uid).orderBy("createdAt", "desc").limit(50).get(),
        async () => {
          const docs = await collectBoundedQueryPages(async (
            cursor: FirebaseFirestore.QueryDocumentSnapshot | null, pageSize: number,
          ) => {
            let query = adminDb.collection("progression_ledger").where("uid", "==", uid).limit(pageSize);
            if (cursor) query = query.startAfter(cursor);
            const snapshot = await query.get();
            return {
              items: snapshot.docs,
              nextCursor: snapshot.size === pageSize ? snapshot.docs[snapshot.docs.length - 1] ?? null : null,
            };
          }, 5000, 500);
          if (docs.length > 5000) {
            throw Object.assign(new Error("Progression history is temporarily unavailable while its Firestore index is being prepared. Please retry shortly."), {
              status: 503, code: "PROGRESSION_HISTORY_INDEX_REQUIRED",
            });
          }
          return { docs };
        },
      ),
      adminDb.collection("progression_milestones").where("uid", "==", uid).limit(100).get(),
      configRef().get(),
    ]);
    const data = account.data() ?? { uid, totalPoints: 0, quizzesCompleted: 0, quizzesWon: 0 };
    const activeRulesetId = config.data()?.activeRulesetId;
    const rulesetSnapshot = typeof activeRulesetId === "string" ? await adminDb.collection("progression_rulesets").doc(activeRulesetId).get() : null;
    const ruleset = rulesetSnapshot?.data();
    const enabled = config.data()?.enabled === true && Boolean(ruleset);
    const quizzesCompleted = Number(data.quizzesCompleted ?? 0);
    const quizzesWon = Number(data.quizzesWon ?? 0);
    const level = ruleset ? calculateProgressionLevel(Number(data.totalPoints ?? 0), Array.isArray(ruleset.levels) ? ruleset.levels : []) : null;
    const activeMilestones = milestones.docs.filter((doc) => doc.data().status !== "REVOKED");
    const earnedByMilestoneId = new Map(activeMilestones.map((doc) => [String(doc.data().milestoneId ?? ""), doc.data()]));
    const milestoneDefinitions = enabled && Array.isArray(ruleset?.milestones) ? ruleset.milestones as MilestoneDefinition[] : [];
    const milestoneProgress = calculateMilestoneProgress(
      milestoneDefinitions,
      { quizzesCompleted, quizzesWon },
      [...earnedByMilestoneId.keys()].filter(Boolean),
    ).map((item) => ({
      ...item,
      earnedAtMs: earnedByMilestoneId.get(item.id)?.earnedAt?.toMillis?.() ?? null,
    }));
    return res.json({
      enabled,
      totalPoints: Number(data.totalPoints ?? 0),
      quizzesCompleted,
      quizzesWon,
      level,
      milestones: activeMilestones.map((doc) => ({ id: doc.id, ...doc.data() })),
      milestoneProgress,
      ledger: normalizeCreatedItems(
        ledger.docs.map((doc) => ({ id: doc.id, ...doc.data(), createdAtMs: doc.data().createdAt?.toMillis?.() ?? 0 })),
        50,
      ),
    });
  } catch (error) { next(error); }
});

progressionRouter.get("/admin/status", async (req, res, next) => {
  try {
    if (!isAdmin(req.firebaseUser!)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required.");
    const global = await configRef().get();
    return res.json({ enabled: global.data()?.enabled === true, activeRulesetId: global.data()?.activeRulesetId ?? null });
  } catch (error) { next(error); }
});

progressionRouter.get("/admin/rulesets", async (req, res, next) => {
  try {
    if (!isAdmin(req.firebaseUser!)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required.");
    const snapshot = await adminDb.collection("progression_rulesets").limit(100).get();
    return res.json({ rulesets: snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() })) });
  } catch (error) { next(error); }
});

progressionRouter.post("/admin/rulesets", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!isAdmin(actor)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required.");
    const validation = validateProgressionRuleset(req.body);
    if (!validation.ok) return fail(res, 400, "INVALID_RULESET", validation.message);
    const rulesetId = `ruleset_${validation.value.version}`.replace(/[^a-zA-Z0-9_-]/g, "_");
    const ref = adminDb.collection("progression_rulesets").doc(rulesetId);
    await adminDb.runTransaction(async (tx) => {
      const existing = await tx.get(ref);
      if (existing.exists) throw Object.assign(new Error("That progression ruleset version already exists."), { status: 409, code: "RULESET_VERSION_EXISTS" });
      tx.create(ref, { ...validation.value, status: "DRAFT", createdBy: actor.uid, createdAt: FieldValue.serverTimestamp(), createdAtMs: Date.now() });
      tx.create(adminDb.collection("audit_logs").doc(), {
        actorId: actor.uid, actorName: actorName(actor), action: "PROGRESSION_RULESET_CREATED", targetId: ref.id,
        summary: `Created draft progression ruleset ${validation.value.name} (${validation.value.version}).`,
        createdAt: FieldValue.serverTimestamp(),
      });
    });
    return res.status(201).json({ id: ref.id, status: "DRAFT", message: "Draft ruleset saved. It has not been activated and awards remain disabled." });
  } catch (error) { next(error); }
});

progressionRouter.post("/admin/rulesets/:rulesetId/activate", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!isAdmin(actor)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required.");
    if (req.body?.confirm !== true) return fail(res, 400, "EXPLICIT_CONFIRMATION_REQUIRED", "Explicit confirmation is required to activate progression.");
    const reason = clean(req.body?.reason, 500);
    if (reason.length < 8) return fail(res, 400, "PROGRESSION_REASON_REQUIRED", "Provide an explanation of at least eight characters before activating progression.");
    const rulesetId = clean(req.params.rulesetId, 128);
    const ref = adminDb.collection("progression_rulesets").doc(rulesetId);
    const globalRef = configRef();
    const alreadyApplied = await adminDb.runTransaction(async (tx) => {
      const [rulesetSnapshot, globalSnapshot] = await Promise.all([tx.get(ref), tx.get(globalRef)]);
      if (!rulesetSnapshot.exists) throw Object.assign(new Error("Progression ruleset not found."), { status: 404, code: "RULESET_NOT_FOUND" });
      const ruleset = rulesetSnapshot.data()!;
      if (ruleset.status === "ACTIVE" && globalSnapshot.data()?.activeRulesetId === rulesetId && globalSnapshot.data()?.enabled === true) return true;
      const validation = validateProgressionRuleset(ruleset);
      if (!validation.ok || !Object.prototype.hasOwnProperty.call(ruleset.pointsByEvent ?? {}, "QUIZ_COMPLETED") || !Object.prototype.hasOwnProperty.call(ruleset.pointsByEvent ?? {}, "QUIZ_WON")) {
        throw Object.assign(new Error("Complete and valid event awards, level thresholds and milestone definitions are required before activation."), { status: 409, code: "RULESET_INCOMPLETE" });
      }
      if (ruleset.status !== "DRAFT" && ruleset.status !== "ACTIVE") throw Object.assign(new Error("Only a draft ruleset can be activated."), { status: 409, code: "RULESET_NOT_DRAFT" });
      const previousId = globalSnapshot.data()?.activeRulesetId;
      const previousRef = typeof previousId === "string" && previousId !== rulesetId ? adminDb.collection("progression_rulesets").doc(previousId) : null;
      const previous = previousRef ? await tx.get(previousRef) : null;
      if (previousRef && previous?.exists) tx.update(previousRef, { status: "ARCHIVED", archivedAt: FieldValue.serverTimestamp() });
      tx.update(ref, { status: "ACTIVE", activatedBy: actor.uid, activatedAt: FieldValue.serverTimestamp() });
      tx.set(globalRef, { enabled: true, activeRulesetId: rulesetId, updatedBy: actor.uid, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      tx.create(adminDb.collection("audit_logs").doc(), {
        actorId: actor.uid, actorName: actorName(actor), action: "PROGRESSION_ACTIVATED", targetId: rulesetId,
        summary: `Activated progression ruleset ${ruleset.version}; previous ruleset: ${String(previousId ?? "none")}. Reason: ${reason}`,
        createdAt: FieldValue.serverTimestamp(),
      });
      return false;
    });
    return res.json({ rulesetId, enabled: true, alreadyApplied, message: alreadyApplied ? "This progression ruleset is already active." : "Progression ruleset activated." });
  } catch (error) { next(error); }
});

progressionRouter.post("/admin/enable", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!isAdmin(actor)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required.");
    if (req.body?.confirm !== true) return fail(res, 400, "EXPLICIT_CONFIRMATION_REQUIRED", "Explicit confirmation is required to enable progression.");
    const reason = clean(req.body?.reason, 500);
    if (reason.length < 8) return fail(res, 400, "PROGRESSION_REASON_REQUIRED", "Provide an explanation of at least eight characters before enabling progression.");
    const alreadyApplied = await adminDb.runTransaction(async (tx) => {
      const global = await tx.get(configRef());
      const rulesetId = global.data()?.activeRulesetId;
      if (typeof rulesetId !== "string") throw Object.assign(new Error("There is no active progression ruleset to enable."), { status: 409, code: "ACTIVE_RULESET_MISSING" });
      const rulesetRef = adminDb.collection("progression_rulesets").doc(rulesetId);
      const ruleset = await tx.get(rulesetRef);
      if (!ruleset.exists || ruleset.data()?.status !== "ACTIVE") throw Object.assign(new Error("The configured progression ruleset is unavailable."), { status: 409, code: "ACTIVE_RULESET_MISSING" });
      if (global.data()?.enabled === true) return true;
      tx.set(configRef(), { enabled: true, updatedBy: actor.uid, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      tx.create(adminDb.collection("audit_logs").doc(), { actorId: actor.uid, actorName: actorName(actor), action: "PROGRESSION_ENABLED", targetId: rulesetId, summary: `Re-enabled progression using ruleset ${String(ruleset.data()?.version)}. Reason: ${reason}`, createdAt: FieldValue.serverTimestamp() });
      return false;
    });
    return res.json({ enabled: true, alreadyApplied, message: alreadyApplied ? "Progression awards are already enabled." : "Progression awards enabled using the currently active ruleset." });
  } catch (error) { next(error); }
});

progressionRouter.post("/admin/disable", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!isAdmin(actor)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required.");
    if (req.body?.confirm !== true) return fail(res, 400, "EXPLICIT_CONFIRMATION_REQUIRED", "Explicit confirmation is required to disable progression.");
    const reason = clean(req.body?.reason, 500);
    if (reason.length < 8) return fail(res, 400, "PROGRESSION_REASON_REQUIRED", "Provide an explanation of at least eight characters before disabling progression.");
    const alreadyApplied = await adminDb.runTransaction(async (tx) => {
      const global = await tx.get(configRef());
      if (global.data()?.enabled !== true) return true;
      tx.set(configRef(), { enabled: false, activeRulesetId: global.data()?.activeRulesetId ?? null, updatedBy: actor.uid, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      tx.create(adminDb.collection("audit_logs").doc(), { actorId: actor.uid, actorName: actorName(actor), action: "PROGRESSION_DISABLED", targetId: "global", summary: `Disabled new progression awards. Historical ledger entries remain unchanged. Reason: ${reason}`, createdAt: FieldValue.serverTimestamp() });
      return false;
    });
    return res.json({ enabled: false, alreadyApplied, message: alreadyApplied ? "Progression awards are already disabled." : "Progression awards disabled. Historical records were preserved." });
  } catch (error) { next(error); }
});

progressionRouter.get("/admin/accounts/:uid", async (req, res, next) => {
  try {
    if (!isAdmin(req.firebaseUser!)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required.");
    const uid = clean(req.params.uid, 128);
    const [account, ledger, milestones] = await Promise.all([
      adminDb.collection("progression_accounts").doc(uid).get(),
      runIndexedQueryWithFallback(
        () => adminDb.collection("progression_ledger").where("uid", "==", uid).orderBy("createdAt", "desc").limit(100).get(),
        async () => {
          const docs = await collectBoundedQueryPages(async (
            cursor: FirebaseFirestore.QueryDocumentSnapshot | null, pageSize: number,
          ) => {
            let query = adminDb.collection("progression_ledger").where("uid", "==", uid).limit(pageSize);
            if (cursor) query = query.startAfter(cursor);
            const snapshot = await query.get();
            return {
              items: snapshot.docs,
              nextCursor: snapshot.size === pageSize ? snapshot.docs[snapshot.docs.length - 1] ?? null : null,
            };
          }, 5000, 500);
          if (docs.length > 5000) {
            throw Object.assign(new Error("Progression history is temporarily unavailable while its Firestore index is being prepared. Please retry shortly."), {
              status: 503, code: "PROGRESSION_HISTORY_INDEX_REQUIRED",
            });
          }
          return { docs };
        },
      ),
      adminDb.collection("progression_milestones").where("uid", "==", uid).limit(100).get(),
    ]);
    return res.json({
      uid,
      account: account.data() ?? { totalPoints: 0, quizzesCompleted: 0, quizzesWon: 0 },
      ledger: normalizeCreatedItems(
        ledger.docs.map((doc) => ({ id: doc.id, ...doc.data(), createdAtMs: doc.data().createdAt?.toMillis?.() ?? 0 })),
        100,
      ),
      milestones: milestones.docs.map((doc) => ({ id: doc.id, ...doc.data() })),
    });
  } catch (error) { next(error); }
});

progressionRouter.post("/admin/accounts/:uid/adjustments", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!isAdmin(actor)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required.");
    const uid = clean(req.params.uid, 128);
    const delta = req.body?.pointsDelta;
    const reason = clean(req.body?.reason, 500);
    const idempotencyKey = clean(req.header("Idempotency-Key"), 100);
    if (!uid || !Number.isSafeInteger(delta) || delta === 0 || Math.abs(Number(delta)) > 100_000 || reason.length < 8 || !/^[a-zA-Z0-9_-]{8,100}$/.test(idempotencyKey)) {
      return fail(res, 400, "INVALID_ADJUSTMENT", "Provide a non-zero whole-number pointsDelta, an explanation of at least eight characters and a valid Idempotency-Key header.");
    }
    const accountRef = adminDb.collection("progression_accounts").doc(uid);
    const ledgerRef = adminDb.collection("progression_ledger").doc(`adjust_${uid}_${idempotencyKey}`);
    let alreadyApplied = false;
    await adminDb.runTransaction(async (tx) => {
      const [account, existing] = await Promise.all([tx.get(accountRef), tx.get(ledgerRef)]);
      if (existing.exists) {
        const previous = existing.data()!;
        if (previous.uid !== uid || previous.pointsDelta !== Number(delta) || previous.reason !== reason) throw Object.assign(new Error("This idempotency key was already used for a different adjustment."), { status: 409, code: "IDEMPOTENCY_CONFLICT" });
        alreadyApplied = true;
        return;
      }
      const total = Number(account.data()?.totalPoints ?? 0) + Number(delta);
      if (!Number.isSafeInteger(total) || total < 0) throw Object.assign(new Error("This adjustment would make the participant's points balance negative or unsafe."), { status: 409, code: "INVALID_RESULTING_BALANCE" });
      tx.create(ledgerRef, { uid, pointsDelta: Number(delta), event: "ADMIN_ADJUSTMENT", sourceId: ledgerRef.id, idempotencyKey, reason, actorId: actor.uid, ruleVersion: "ADMIN_ADJUSTMENT_V1", createdAt: FieldValue.serverTimestamp() });
      tx.set(accountRef, { uid, totalPoints: total, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      tx.create(adminDb.collection("audit_logs").doc(), { actorId: actor.uid, actorName: actorName(actor), action: "PROGRESSION_POINTS_ADJUSTED", targetId: uid, summary: `Adjusted points by ${delta}. Reason: ${reason}`, createdAt: FieldValue.serverTimestamp() });
    });
    return res.json({ uid, alreadyApplied, message: alreadyApplied ? "This adjustment was already applied." : "Points adjustment recorded." });
  } catch (error) { next(error); }
});

progressionRouter.post("/admin/ledger/:entryId/reversal", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!isAdmin(actor)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required.");
    const sourceEntryId = clean(req.params.entryId, 180);
    const reason = clean(req.body?.reason, 500);
    const idempotencyKey = clean(req.header("Idempotency-Key"), 100);
    if (!/^[a-zA-Z0-9_-]{1,180}$/.test(sourceEntryId) || reason.length < 8 || !/^[a-zA-Z0-9_-]{8,100}$/.test(idempotencyKey)) {
      return fail(res, 400, "INVALID_REVERSAL", "Provide a valid ledger entry ID, an explanation of at least eight characters and a valid Idempotency-Key header.");
    }
    const sourceRef = adminDb.collection("progression_ledger").doc(sourceEntryId);
    const reversalRef = adminDb.collection("progression_ledger").doc(`reversal_${sourceEntryId}`);
    let alreadyApplied = false;
    await adminDb.runTransaction(async (tx) => {
      const source = await tx.get(sourceRef);
      if (!source.exists) throw Object.assign(new Error("The source points award was not found."), { status: 404, code: "LEDGER_ENTRY_NOT_FOUND" });
      const sourceData = source.data()!;
      if (!["QUIZ_COMPLETED", "QUIZ_WON"].includes(String(sourceData.event)) || !Number.isSafeInteger(sourceData.pointsDelta) || Number(sourceData.pointsDelta) <= 0 || sourceData.reversalOf) {
        throw Object.assign(new Error("Only unreversed positive quiz awards can be reversed through this workflow."), { status: 409, code: "LEDGER_ENTRY_NOT_REVERSIBLE" });
      }
      const uid = clean(sourceData.uid, 128);
      if (!uid) throw Object.assign(new Error("The source ledger entry has no participant."), { status: 409, code: "INVALID_SOURCE_ENTRY" });
      const progressionRuleset: ProgressionAwardRuleset = {
        version: String(ruleset.version),
        pointsByEvent: ruleset.pointsByEvent ?? {},
        caps: {
          perQuizPoints: Number(ruleset.caps?.perQuizPoints ?? 0),
          dailyPoints: Number(ruleset.caps?.dailyPoints ?? 0),
        },
        levels: Array.isArray(ruleset.levels) ? ruleset.levels : [],
        milestones: Array.isArray(ruleset.milestones) ? ruleset.milestones : [],
      };
      const didProcess = await progressionAwardService.processEntry({
        uid,
        quizId,
        rank: Number(entry.rank),
        processingDayUtc: utcDay,
        ruleset: progressionRuleset,
      });
      if (didProcess) processed += 1;
      else alreadyProcessed += 1;
    }
    await adminDb.collection("audit_logs").add({ actorId: actor.uid, actorName: actorName(actor), action: "PROGRESSION_QUIZ_PROCESSED", targetId: quizId, summary: `Processed progression for ${processed} participant(s); ${alreadyProcessed} were already processed.`, createdAt: FieldValue.serverTimestamp() });
    return res.json({ processed, alreadyProcessed, rulesetVersion: String(ruleset.version), message: "Finalized quiz progression processing completed." });
  } catch (error) { next(error); }
});
