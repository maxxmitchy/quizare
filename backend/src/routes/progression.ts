import { Router } from "express";
import { FieldPath, FieldValue } from "firebase-admin/firestore";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import { adminDb } from "../firebase.js";
import { calculateMilestoneProgress, calculateProgressionLevel, eligibleProgressionEntries, progressionAwardId, validateProgressionRuleset, type MilestoneDefinition, type ProgressionEvent } from "../domain/progression.js";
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
      const accountRef = adminDb.collection("progression_accounts").doc(uid);
      const milestoneQuery = adminDb.collection("progression_milestones").where("uid", "==", uid).limit(100);
      const [existing, account, milestoneSnapshot] = await Promise.all([
        tx.get(reversalRef),
        tx.get(accountRef),
        tx.get(milestoneQuery),
      ]);
      if (existing.exists) {
        const previous = existing.data()!;
        if (previous.sourceEntryId !== sourceEntryId || previous.idempotencyKey !== idempotencyKey || previous.reason !== reason) {
          throw Object.assign(new Error("This award already has a reversal with different request details."), { status: 409, code: "REVERSAL_ALREADY_EXISTS" });
        }
        alreadyApplied = true;
        return;
      }
      const delta = -Number(sourceData.pointsDelta);
      const accountData = account.data() ?? {};
      const total = Number(accountData.totalPoints ?? 0) + delta;
      if (!Number.isSafeInteger(total) || total < 0) throw Object.assign(new Error("The reversal would make the participant's points balance negative or unsafe."), { status: 409, code: "INVALID_RESULTING_BALANCE" });
      const counterField = sourceData.event === "QUIZ_WON" ? "quizzesWon" : "quizzesCompleted";
      const currentCounter = Number(accountData[counterField] ?? 0);
      if (!Number.isSafeInteger(currentCounter) || currentCounter < 1) throw Object.assign(new Error("The participant's progression counter is inconsistent with this award; manual reconciliation is required."), { status: 409, code: "INVALID_PROGRESSION_COUNTER" });
      const nextCounter = currentCounter - 1;
      const updatedCounters = {
        quizzesCompleted: counterField === "quizzesCompleted" ? nextCounter : Number(accountData.quizzesCompleted ?? 0),
        quizzesWon: counterField === "quizzesWon" ? nextCounter : Number(accountData.quizzesWon ?? 0),
      };
      const revokedMilestones = milestoneSnapshot.docs.filter((doc) => {
        const milestone = doc.data();
        const eventCounter = milestone.event === "QUIZZES_WON" ? updatedCounters.quizzesWon : updatedCounters.quizzesCompleted;
        return milestone.status !== "REVOKED" && Number.isSafeInteger(milestone.threshold) && eventCounter < Number(milestone.threshold);
      });
      tx.create(reversalRef, {
        uid, pointsDelta: delta, event: "AWARD_REVERSAL", sourceId: sourceData.sourceId ?? sourceEntryId,
        sourceEntryId, reversalOf: sourceEntryId, idempotencyKey, reason, actorId: actor.uid,
        ruleVersion: sourceData.ruleVersion ?? "UNKNOWN", createdAt: FieldValue.serverTimestamp(),
      });
      tx.set(accountRef, { uid, totalPoints: total, ...updatedCounters, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      for (const milestone of revokedMilestones) tx.update(milestone.ref, { status: "REVOKED", revokedAt: FieldValue.serverTimestamp(), revokedBy: actor.uid, reversalEntryId: reversalRef.id });
      tx.create(adminDb.collection("audit_logs").doc(), {
        actorId: actor.uid, actorName: actorName(actor), action: "PROGRESSION_AWARD_REVERSED", targetId: uid,
        summary: `Reversed ${Math.abs(delta)} points from ledger entry ${sourceEntryId}; decremented ${counterField} and revoked ${revokedMilestones.length} milestone(s). Reason: ${reason}`,
        createdAt: FieldValue.serverTimestamp(),
      });
    });
    return res.json({ sourceEntryId, alreadyApplied, message: alreadyApplied ? "This award reversal was already applied." : "A compensating award-reversal entry was recorded." });
  } catch (error) { next(error); }
});

progressionRouter.get("/admin/assessment-periods", async (req, res, next) => {
  try {
    if (!isAdmin(req.firebaseUser!)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required.");
    const snapshot = await adminDb.collection("assessment_periods").limit(100).get();
    return res.json({ periods: snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() })) });
  } catch (error) { next(error); }
});

progressionRouter.post("/admin/assessment-periods", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    if (!isAdmin(actor)) return fail(res, 403, "ADMIN_REQUIRED", "Administrator access is required.");
    const name = clean(req.body?.name, 80);
    const startAtMs = req.body?.startAtMs;
    const endAtMs = req.body?.endAtMs;
    const timezone = clean(req.body?.timezone, 80);
    if (name.length < 3 || !Number.isSafeInteger(startAtMs) || !Number.isSafeInteger(endAtMs) || Number(endAtMs) <= Number(startAtMs) || !timezone) return fail(res, 400, "INVALID_ASSESSMENT_PERIOD", "Provide a name, valid start/end timestamps and an IANA timezone.");
    try { new Intl.DateTimeFormat("en", { timeZone: timezone }); } catch { return fail(res, 400, "INVALID_TIMEZONE", "Provide a valid IANA timezone."); }
    const ref = adminDb.collection("assessment_periods").doc();
    await adminDb.runTransaction(async (tx) => {
      tx.create(ref, { id: ref.id, name, startAtMs, endAtMs, timezone, status: "DRAFT", standingsFormula: null, createdBy: actor.uid, createdAt: FieldValue.serverTimestamp() });
      tx.create(adminDb.collection("audit_logs").doc(), { actorId: actor.uid, actorName: actorName(actor), action: "ASSESSMENT_PERIOD_CREATED", targetId: ref.id, summary: `Created draft assessment period ${name}; standings remain inactive until a formula is approved.`, createdAt: FieldValue.serverTimestamp() });
    });
    return res.status(201).json({ id: ref.id, status: "DRAFT", message: "Draft assessment period created. Standings are not active without an approved aggregation formula." });
  } catch (error) { next(error); }
});

progressionRouter.post("/admin/process-quiz/:quizId", async (req, res, next) => {
  try {
    const actor = req.firebaseUser!;
    const quizId = clean(req.params.quizId, 128);
    const [quiz, board] = await Promise.all([
      adminDb.collection("quizzes").doc(quizId).get(),
      adminDb.collection("leaderboards").doc(quizId).get(),
    ]);
    if (!quiz.exists || quiz.data()?.status !== "RESULTS_FINALIZED" || !board.exists || board.data()?.status !== "FINALIZED") return fail(res, 409, "RESULTS_NOT_FINALIZED", "Progression can only process a finalized quiz with a verified leaderboard.");
    if (!isModerator(actor) && quiz.data()?.moderatorId !== actor.uid) return fail(res, 403, "MODERATOR_REQUIRED", "The appointed quiz moderator or a platform moderator is required to process progression.");
    const jobRef = adminDb.collection("progression_jobs").doc(quizId);
    const requestedProcessingDayUtc = new Date().toISOString().slice(0, 10);
    const job = await adminDb.runTransaction(async (tx) => {
      const [existingJob, global] = await Promise.all([tx.get(jobRef), tx.get(configRef())]);
      if (existingJob.exists) return { rulesetId: String(existingJob.data()?.rulesetId ?? ""), version: String(existingJob.data()?.rulesetVersion ?? ""), processingDayUtc: String(existingJob.data()?.processingDayUtc ?? requestedProcessingDayUtc) };
      if (global.data()?.enabled !== true || typeof global.data()?.activeRulesetId !== "string") return null;
      const rulesetRef = adminDb.collection("progression_rulesets").doc(global.data()!.activeRulesetId);
      const rulesetSnapshot = await tx.get(rulesetRef);
      if (!rulesetSnapshot.exists || rulesetSnapshot.data()?.status !== "ACTIVE") throw Object.assign(new Error("The active progression ruleset is unavailable."), { status: 409, code: "ACTIVE_RULESET_MISSING" });
      const version = String(rulesetSnapshot.data()?.version ?? "");
      tx.create(jobRef, { quizId, rulesetId: rulesetRef.id, rulesetVersion: version, processingDayUtc: requestedProcessingDayUtc, createdAt: FieldValue.serverTimestamp() });
      return { rulesetId: rulesetRef.id, version, processingDayUtc: requestedProcessingDayUtc };
    });
    if (!job) return res.json({ processed: 0, skipped: true, message: "Progression is disabled; no awards were created." });
    const rulesetSnapshot = await adminDb.collection("progression_rulesets").doc(job.rulesetId).get();
    if (!rulesetSnapshot.exists) return fail(res, 409, "PINNED_RULESET_MISSING", "The ruleset pinned to this finalized quiz is unavailable.");
    const ruleset = rulesetSnapshot.data()!;
    // Current finalization writes one document per standing under entries/.
    // Read that canonical subcollection with stable keyset pagination; retain
    // legacy embedded arrays only as a compatibility fallback.
    const leaderboardEntryDocs = await collectBoundedQueryPages(async (
      cursor: FirebaseFirestore.QueryDocumentSnapshot | null, pageSize: number,
    ) => {
      let query = adminDb.collection("leaderboards").doc(quizId).collection("entries")
        .orderBy(FieldPath.documentId()).limit(pageSize);
      if (cursor) query = query.startAfter(cursor);
      const page = await query.get();
      return {
        items: page.docs,
        nextCursor: page.size === pageSize ? page.docs[page.docs.length - 1] ?? null : null,
      };
    }, 5000, 500);
    if (leaderboardEntryDocs.length > 5000) {
      throw Object.assign(new Error("This finalized leaderboard exceeds the safe progression processing limit."), {
        status: 503, code: "PROGRESSION_LEADERBOARD_TOO_LARGE",
      });
    }
    const storedEntries = leaderboardEntryDocs.length
      ? leaderboardEntryDocs.map((doc) => doc.data())
      : Array.isArray(board.data()?.entries) ? board.data()!.entries as Array<Record<string, unknown>> : [];
    const entries = eligibleProgressionEntries(storedEntries);
    const utcDay = job.processingDayUtc;
    let processed = 0;
    let alreadyProcessed = 0;
    for (const entry of entries) {
      const uid = clean(entry.userId, 128);
      if (!uid) continue;
      const accountRef = adminDb.collection("progression_accounts").doc(uid);
      const processedRef = adminDb.collection("progression_processed_events").doc(`quiz_${quizId}_${uid}`);
      const dailyRef = adminDb.collection("progression_daily_totals").doc(`${uid}_${utcDay}`);
      const events: ProgressionEvent[] = ["QUIZ_COMPLETED", ...(Number(entry.rank) === 1 ? ["QUIZ_WON" as const] : [])];
      const awardRefs = events.map((event) => adminDb.collection("progression_ledger").doc(progressionAwardId(quizId, uid, String(ruleset.version), event)));
      const didProcess = await adminDb.runTransaction(async (tx) => {
        const [account, marker, dailySnapshot, ...snapshots] = await Promise.all([tx.get(accountRef), tx.get(processedRef), tx.get(dailyRef), ...awardRefs.map((ref) => tx.get(ref))]);
        if (marker.exists) return false;
        const awards = snapshots.slice(0, awardRefs.length);
        const current = account.data() ?? {};
        const nextCompleted = Number(current.quizzesCompleted ?? 0) + 1;
        const nextWon = Number(current.quizzesWon ?? 0) + (Number(entry.rank) === 1 ? 1 : 0);
        let totalPoints = Number(current.totalPoints ?? 0);
        const dailyBefore = Number(dailySnapshot.data()?.pointsAwarded ?? 0);
        let dailyRemaining = Math.max(0, Number(ruleset.caps?.dailyPoints ?? 0) - dailyBefore);
        let quizRemaining = Math.max(0, Number(ruleset.caps?.perQuizPoints ?? 0));
        const awardWrites = events.map((event, index) => {
          const requested = Number(ruleset.pointsByEvent?.[event] ?? 0);
          const granted = Math.min(requested, quizRemaining, dailyRemaining);
          quizRemaining -= granted;
          dailyRemaining -= granted;
          return { event, points: granted, exists: awards[index]?.exists === true, ref: awardRefs[index]! };
        });
        const milestoneDefs = Array.isArray(ruleset.milestones) ? ruleset.milestones as Array<{ id: string; title: string; description: string; event: string; threshold: number }> : [];
        const milestoneRefs = milestoneDefs.map((item) => adminDb.collection("progression_milestones").doc(`${uid}_${item.id}`));
        const milestoneSnapshots = await Promise.all(milestoneRefs.map((ref) => tx.get(ref)));
        for (const item of awardWrites) {
          if (item.points > 0 && !item.exists) {
            totalPoints += item.points;
            tx.create(item.ref, { uid, pointsDelta: item.points, event: item.event, sourceId: quizId, idempotencyKey: item.ref.id, ruleVersion: String(ruleset.version), createdAt: FieldValue.serverTimestamp() });
          }
        }
        if (!Number.isSafeInteger(totalPoints) || totalPoints < 0) throw new Error("Progression balance is invalid.");
        const levels = Array.isArray(ruleset.levels) ? ruleset.levels as Array<{ level: number; title: string; pointsRequired: number }> : [];
        const level = calculateProgressionLevel(totalPoints, levels);
        milestoneDefs.forEach((item, index) => {
          const count = item.event === "QUIZZES_WON" ? nextWon : nextCompleted;
          if (count >= item.threshold && !milestoneSnapshots[index]?.exists) tx.create(milestoneRefs[index]!, { uid, milestoneId: item.id, title: item.title, description: item.description, threshold: item.threshold, event: item.event, earnedFromQuizId: quizId, earnedAt: FieldValue.serverTimestamp(), rulesetVersion: String(ruleset.version) });
        });
        const pointsGranted = awardWrites.reduce((sum, item) => sum + (item.exists ? 0 : item.points), 0);
        tx.set(accountRef, { uid, totalPoints, quizzesCompleted: nextCompleted, quizzesWon: nextWon, level: level ? { level: level.level, title: level.title } : null, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        if (pointsGranted > 0) tx.set(dailyRef, { uid, dayUtc: utcDay, pointsAwarded: dailyBefore + pointsGranted, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        tx.create(processedRef, { uid, quizId, rulesetVersion: String(ruleset.version), processedAt: FieldValue.serverTimestamp() });
        return true;
      });
      if (didProcess) processed += 1;
      else alreadyProcessed += 1;
    }
    await adminDb.collection("audit_logs").add({ actorId: actor.uid, actorName: actorName(actor), action: "PROGRESSION_QUIZ_PROCESSED", targetId: quizId, summary: `Processed progression for ${processed} participant(s); ${alreadyProcessed} were already processed.`, createdAt: FieldValue.serverTimestamp() });
    return res.json({ processed, alreadyProcessed, rulesetVersion: String(ruleset.version), message: "Finalized quiz progression processing completed." });
  } catch (error) { next(error); }
});
