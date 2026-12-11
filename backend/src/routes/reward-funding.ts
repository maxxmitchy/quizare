import { computeEnforcedRegistrationDeadline } from "../domain/quiz-lifecycle.js";
import { createHash, randomUUID } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { FieldValue } from "firebase-admin/firestore";
import { config } from "../config.js";
import { adminDb } from "../firebase.js";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import {
  applyRewardFundingLookup,
  canResolveRewardFundingStatus,
  createRewardPaymentAttempt,
  markRewardCheckoutCreated,
  markRewardCheckoutOutcomeUnknown,
  type RewardPaymentAttempt,
} from "../domain/reward-payment-attempts.js";
import { TransactPaySandboxClient } from "../integrations/transactpay-sandbox-client.js";
import { canCreateOrActivateRewardChallenges } from "../domain/reward-challenges.js";
import { emitRewardReconciliationEvent } from "../observability/operational-events.js";
import { normalizeNigerianPhoneNumber } from "../domain/profile.js";

export const rewardFundingRouter = Router();
rewardFundingRouter.use("/quizzes", requireAuth, requireVerifiedEmail);

const fail = (res: Response, status: number, code: string, message: string) =>
  res.status(status).json({ error: { code, message } });

const asText = (value: unknown, max = 180): string =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

const validId = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);

type CheckoutReservation =
  | { error: { status: number; code: string; message: string } }
  | { existing: RewardPaymentAttempt }
  | { attempt: RewardPaymentAttempt };

const sandboxClient = (): TransactPaySandboxClient => {
  if (process.env.TRANSACTPAY_ENABLED !== "true" || (process.env.TRANSACTPAY_MODE ?? "sandbox") !== "sandbox") {
    throw Object.assign(new Error("Reward Challenge checkout is not enabled."), { status: 503, code: "REWARD_CHECKOUT_DISABLED" });
  }
  if (!asText(process.env.TRANSACTPAY_PUBLIC_KEY, 500) || !asText(process.env.TRANSACTPAY_ENCRYPTION_PUBLIC_KEY, 8_000)) {
    throw Object.assign(new Error("TransactPay sandbox public and encryption keys are not configured."), { status: 503, code: "REWARD_CHECKOUT_NOT_CONFIGURED" });
  }
  return new TransactPaySandboxClient(process.env);
};

const resolveReturnUrl = (quizId: string, attemptId: string): string => {
  const configured = asText(process.env.QUIZARE_REWARD_RETURN_URL, 500);
  if (!configured) throw Object.assign(new Error("Reward checkout return URL is not configured."), { status: 503, code: "REWARD_RETURN_URL_NOT_CONFIGURED" });
  let parsed: URL;
  try { parsed = new URL(configured); } catch {
    throw Object.assign(new Error("Reward checkout return URL is invalid."), { status: 503, code: "REWARD_RETURN_URL_INVALID" });
  }
  if (parsed.protocol !== "https:" || !config.allowedOrigins.includes(parsed.origin)) {
    throw Object.assign(new Error("Reward checkout return URL must be HTTPS and belong to a configured trusted application origin."), { status: 503, code: "REWARD_RETURN_URL_INVALID" });
  }
  parsed.searchParams.set("quizId", quizId);
  parsed.searchParams.set("attemptId", attemptId);
  return parsed.toString();
};

const profileCustomer = (profile: FirebaseFirestore.DocumentData, tokenEmail: string) => {
  const fullName = asText(profile.displayName, 160) || asText(profile.name, 160);
  const parts = fullName.split(/\s+/).filter(Boolean);
  const email = asText(profile.email, 160) || tokenEmail;
  const mobile = normalizeNigerianPhoneNumber(profile.phoneNumber);
  if (!parts[0] || !parts[1] || !email.includes("@") || !mobile) return null;
  return { firstName: parts[0], lastName: parts.slice(1).join(" "), email, mobile };
};

rewardFundingRouter.post("/quizzes/:quizId/reward-funding/checkout", async (req: Request, res: Response, next) => {
  try {
    const uid = req.firebaseUser?.uid;
    const quizId = asText(req.params.quizId, 128);
    const idempotencyKey = asText(req.header("Idempotency-Key"), 128);
    if (!uid) return fail(res, 401, "UNAUTHENTICATED", "Authentication is required.");
    if (!validId(quizId)) return fail(res, 400, "INVALID_QUIZ_REFERENCE", "A valid Reward Challenge reference is required.");
    if (!canCreateOrActivateRewardChallenges(process.env)) return fail(res, 503, "REWARD_CHALLENGES_DISABLED", "New Reward Challenge funding is disabled outside the approved non-production testing environment.");
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(idempotencyKey)) {
      return fail(res, 400, "IDEMPOTENCY_KEY_REQUIRED", "A unique Idempotency-Key header is required for each checkout attempt.");
    }

    let client: TransactPaySandboxClient;
    try {
      client = sandboxClient();
    } catch (error) {
      const typed = error as { status?: number; code?: string; message?: string };
      return fail(res, typed.status ?? 503, typed.code ?? "REWARD_CHECKOUT_UNAVAILABLE", typed.message ?? "Reward checkout is unavailable.");
    }

    const [quizSnapshot, profileSnapshot] = await Promise.all([
      adminDb.collection("quizzes").doc(quizId).get(),
      adminDb.collection("users").doc(uid).get(),
    ]);
    if (!quizSnapshot.exists) return fail(res, 404, "QUIZ_NOT_FOUND", "The requested Reward Challenge was not found.");
    const quiz = quizSnapshot.data()!;
    const reward = quiz.rewardChallenge;
    if (quiz.creatorId !== uid) return fail(res, 403, "REWARD_FUNDING_FORBIDDEN", "Only the challenge creator can fund this reward.");
    if (quiz.challengeType !== "REWARD" || !reward || typeof reward !== "object") {
      return fail(res, 409, "NOT_A_REWARD_CHALLENGE", "This challenge does not have a creator-funded reward.");
    }
    if (quiz.status !== "APPROVED" || reward.status !== "AWAITING_FUNDING" || reward.fundingStatus !== "PENDING") {
      return fail(res, 409, "REWARD_NOT_AWAITING_FUNDING", "Only an approved Reward Challenge awaiting funding can start checkout.");
    }
    const amountMinor = Number(reward.amountMinor);
    const currency = asText(reward.currency, 3).toUpperCase();
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0 || currency !== "NGN") {
      return fail(res, 409, "INVALID_REWARD_FUNDING", "The stored reward amount or currency is invalid.");
    }
    const customer = profileSnapshot.exists
      ? profileCustomer(profileSnapshot.data()!, asText(req.firebaseUser?.email, 160))
      : null;
    if (!customer) return fail(res, 422, "CREATOR_PAYMENT_PROFILE_INCOMPLETE", "Add a valid Nigerian mobile number to your account profile before starting payment checkout.");

    const idempotencyId = createHash("sha256").update(`${uid}:${quizId}:${idempotencyKey}`).digest("hex");
    const idempotencyRef = adminDb.collection("reward_funding_idempotency").doc(idempotencyId);
    const fundingRef = adminDb.collection("reward_funding").doc(quizId);
    const attemptId = randomUUID().replace(/-/g, "");
    const merchantReference = `qrf_${randomUUID().replace(/-/g, "")}`;
    const attemptRef = fundingRef.collection("attempts").doc(attemptId);
    let returnUrl: string;
    try {
      returnUrl = resolveReturnUrl(quizId, attemptId);
    } catch (error) {
      const typed = error as { status?: number; code?: string; message?: string };
      return fail(res, typed.status ?? 503, typed.code ?? "REWARD_RETURN_URL_INVALID", typed.message ?? "Reward checkout return URL is unavailable.");
    }
    const nowMs = Date.now();

    const created = createRewardPaymentAttempt({
      id: attemptId, quizId, creatorId: uid, merchantReference, idempotencyKey,
      amountMinor, currency, challengeStatus: reward.status, fundingStatus: reward.fundingStatus, nowMs,
    });
    if (!created.ok) return fail(res, 409, created.code, created.message);

    const reservation: CheckoutReservation = await adminDb.runTransaction<CheckoutReservation>(async (tx) => {
      const [freshQuiz, fundingSnapshot, idempotencySnapshot, activeAttempts] = await Promise.all([
        tx.get(adminDb.collection("quizzes").doc(quizId)),
        tx.get(fundingRef),
        tx.get(idempotencyRef),
        tx.get(fundingRef.collection("attempts").where("status", "in", ["CREATED", "AWAITING_PAYMENT"]).limit(1)),
      ]);
      if (!freshQuiz.exists || freshQuiz.data()?.creatorId !== uid) {
        return { error: { status: 404, code: "REWARD_NOT_FOUND", message: "The Reward Challenge is unavailable." } } as const;
      }
      const freshReward = freshQuiz.data()?.rewardChallenge;
      if (freshQuiz.data()?.status !== "APPROVED" || freshReward?.status !== "AWAITING_FUNDING"
        || freshReward?.fundingStatus !== "PENDING" || freshReward?.amountMinor !== amountMinor
        || String(freshReward?.currency).toUpperCase() !== currency) {
        return { error: { status: 409, code: "REWARD_FUNDING_STATE_CHANGED", message: "The Reward Challenge funding state changed. Refresh and try again." } } as const;
      }
      if (fundingSnapshot.exists && fundingSnapshot.data()?.status === "VERIFIED") {
        return { error: { status: 409, code: "REWARD_ALREADY_FUNDED", message: "This Reward Challenge has already been funded." } } as const;
      }
      if (idempotencySnapshot.exists) {
        const existingAttemptId = asText(idempotencySnapshot.data()?.attemptId, 128);
        if (!validId(existingAttemptId)) {
          return { error: { status: 409, code: "IDEMPOTENCY_RECORD_INVALID", message: "The previous checkout request requires support reconciliation." } } as const;
        }
        const existingAttemptRef = fundingRef.collection("attempts").doc(existingAttemptId);
        const existingAttemptSnapshot = await tx.get(existingAttemptRef);
        if (!existingAttemptSnapshot.exists) {
          return { error: { status: 409, code: "IDEMPOTENCY_RECORD_INCOMPLETE", message: "The previous checkout request requires support reconciliation." } } as const;
        }
        return { existing: existingAttemptSnapshot.data() as RewardPaymentAttempt } as const;
      }
      if (fundingSnapshot.exists && fundingSnapshot.data()?.status === "RECONCILIATION_REQUIRED") {
        return { error: { status: 409, code: "FUNDING_RECONCILIATION_REQUIRED", message: "The previous provider request has an unknown outcome and must be reconciled before another checkout." } } as const;
      }
      if (!activeAttempts.empty) {
        return { error: { status: 409, code: "CHECKOUT_ALREADY_IN_PROGRESS", message: "A payment attempt is already awaiting payment. Complete or verify it before starting another attempt." } } as const;
      }
      tx.create(attemptRef, {
        ...created.value,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.set(fundingRef, {
        id: quizId, quizId, creatorId: uid, provider: "TRANSACTPAY",
        amountMinor, currency, status: "PENDING",
        currentAttemptId: attemptId, updatedAt: FieldValue.serverTimestamp(),
        ...(fundingSnapshot.exists ? {} : { createdAt: FieldValue.serverTimestamp() }),
      }, { merge: true });
      tx.create(idempotencyRef, {
        userId: uid, quizId, attemptId, idempotencyKey,
        createdAt: FieldValue.serverTimestamp(),
      });
      return { attempt: created.value } as const;
    });

    if ("error" in reservation) {
      return fail(res, reservation.error.status, reservation.error.code, reservation.error.message);
    }
    if ("existing" in reservation) {
      const existing = reservation.existing;
      if (existing.checkoutUrl && existing.status === "AWAITING_PAYMENT") {
        return res.status(200).json({
          attemptId: existing.id, status: existing.status,
          checkoutUrl: existing.checkoutUrl, reused: true,
        });
      }
      return fail(res, 409, "CHECKOUT_ATTEMPT_REQUIRES_RECONCILIATION", "This idempotent checkout attempt is already in progress or requires reconciliation. Do not create another payment attempt yet.");
    }

    try {
      const checkout = await client.createCheckout({
        reference: merchantReference, amountMinor, currency: "NGN",
        description: `QUIZARE Reward Challenge ${quizId}`,
        redirectUrl: returnUrl,
        customer,
      });
      const marked = markRewardCheckoutCreated(created.value, {
        checkoutUrl: checkout.checkoutUrl, providerReference: checkout.reference, nowMs: Date.now(),
      });
      if (!marked.ok) throw new Error(marked.message);
      await adminDb.runTransaction(async (tx) => {
        const [attemptSnapshot, freshQuiz] = await Promise.all([
          tx.get(attemptRef),
          tx.get(adminDb.collection("quizzes").doc(quizId)),
        ]);
        if (!attemptSnapshot.exists || !canResolveRewardFundingStatus(String(freshQuiz.data()?.rewardChallenge?.fundingStatus ?? ""))) {
          throw new Error("Reward funding state changed while checkout was being created.");
        }
        tx.update(attemptRef, {
          ...marked.value,
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.set(fundingRef, { currentAttemptId: attemptId, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      });
      return res.status(201).json({
        attemptId, status: marked.value.status, checkoutUrl: marked.value.checkoutUrl, reused: false,
      });
    } catch {
      const uncertain = markRewardCheckoutOutcomeUnknown(created.value, Date.now());
      await adminDb.runTransaction(async (tx) => {
        tx.set(attemptRef, { ...uncertain, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        tx.set(fundingRef, { status: "RECONCILIATION_REQUIRED", currentAttemptId: attemptId, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      });
      emitRewardReconciliationEvent({ subsystem: "FUNDING", quizId, operationId: attemptId, reasonCode: "CHECKOUT_OUTCOME_UNKNOWN" });
      return res.status(503).json({ error: { code: "CHECKOUT_OUTCOME_UNKNOWN", message: "The provider checkout outcome could not be confirmed. QUIZARE has locked further attempts until this payment is reconciled.", attemptId } });
    }
  } catch (error) {
    next(error);
  }
});

rewardFundingRouter.post("/quizzes/:quizId/reward-funding/attempts/:attemptId/verify", async (req: Request, res: Response, next) => {
  try {
    const uid = req.firebaseUser?.uid;
    const quizId = asText(req.params.quizId, 128);
    const attemptId = asText(req.params.attemptId, 128);
    if (!uid) return fail(res, 401, "UNAUTHENTICATED", "Authentication is required.");
    if (!validId(quizId) || !validId(attemptId)) return fail(res, 400, "INVALID_PAYMENT_REFERENCE", "A valid challenge and payment attempt reference are required.");

    const [quizSnapshot, attemptSnapshot] = await Promise.all([
      adminDb.collection("quizzes").doc(quizId).get(),
      adminDb.collection("reward_funding").doc(quizId).collection("attempts").doc(attemptId).get(),
    ]);
    if (!quizSnapshot.exists || quizSnapshot.data()?.creatorId !== uid) return fail(res, 404, "REWARD_NOT_FOUND", "The Reward Challenge is unavailable.");
    if (!attemptSnapshot.exists) return fail(res, 404, "PAYMENT_ATTEMPT_NOT_FOUND", "The payment attempt was not found.");
    const attempt = attemptSnapshot.data() as RewardPaymentAttempt;
    if (attempt.creatorId !== uid || attempt.quizId !== quizId) return fail(res, 403, "PAYMENT_ATTEMPT_FORBIDDEN", "This payment attempt does not belong to your Reward Challenge.");
    if (attempt.status === "VERIFIED") return res.json({ attemptId, status: "VERIFIED", verified: true, duplicate: true });
    if (attempt.status === "FAILED") {
      return res.status(409).json({ attemptId, status: attempt.status, verified: false, reconciliationRequired: false });
    }
    if (!["AWAITING_PAYMENT", "CHECKOUT_CREATED", "RECONCILIATION_REQUIRED"].includes(attempt.status)) {
      return fail(res, 409, "PAYMENT_ATTEMPT_NOT_VERIFIABLE", "This payment attempt is not ready for provider verification.");
    }

    let lookup: Awaited<ReturnType<TransactPaySandboxClient["verifyFundingOrder"]>>;
    try {
      lookup = await sandboxClient().verifyFundingOrder(attempt.merchantReference);
    } catch {
      return fail(res, 503, "PROVIDER_VERIFICATION_UNAVAILABLE", "TransactPay could not confirm this payment yet. The attempt remains pending; retry verification later.");
    }
    const lookupInput = {
      merchantReference: lookup.reference,
      providerReference: lookup.processorReference,
      status: lookup.status,
      amountMinor: lookup.amountMinor,
      currency: lookup.currency,
    };
    const nextAttempt = await adminDb.runTransaction(async (tx) => {
      const [freshQuiz, freshAttempt, freshFunding] = await Promise.all([
        tx.get(adminDb.collection("quizzes").doc(quizId)),
        tx.get(adminDb.collection("reward_funding").doc(quizId).collection("attempts").doc(attemptId)),
        tx.get(adminDb.collection("reward_funding").doc(quizId)),
      ]);
      if (!freshQuiz.exists || !freshAttempt.exists) throw new Error("Reward funding records changed during verification.");
      const current = freshAttempt.data() as RewardPaymentAttempt;
      if (current.merchantReference !== attempt.merchantReference || current.amountMinor !== attempt.amountMinor) {
        throw new Error("Reward funding attempt identity changed during verification.");
      }
      // A failed attempt may already have been replaced by a newer checkout.
      // Its late verification response must not clear or overwrite the newer attempt.
      if (!freshFunding.exists || freshFunding.data()?.currentAttemptId !== attemptId) return current;
      if (freshQuiz.data()?.creatorId !== uid || !canResolveRewardFundingStatus(String(freshQuiz.data()?.rewardChallenge?.fundingStatus ?? ""))) {
        throw new Error("Reward Challenge funding state changed during verification.");
      }
      // Apply the provider result to the transaction's fresh record, never the stale pre-lookup snapshot.
      // Concurrent verification must not overwrite a terminal result from another request.
      const applied = applyRewardFundingLookup(current, lookupInput, Date.now());
      if (!applied.ok) throw Object.assign(new Error(applied.message), { status: 409, code: applied.code });
      const resolved = applied.value;
      if (current.status === "VERIFIED") return current;
      tx.update(freshAttempt.ref, { ...resolved, updatedAt: FieldValue.serverTimestamp() });
      if (resolved.status === "VERIFIED") {
        tx.set(freshFunding.ref, {
          status: "VERIFIED", provider: "TRANSACTPAY",
          providerReference: resolved.providerReference,
          verifiedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        }, { merge: true });
        const freshQuizData = freshQuiz.data()!;
        const startTimeMs = Number(freshQuizData.startTimeMs);
        const registrationDeadlineMs = computeEnforcedRegistrationDeadline(startTimeMs, freshQuizData.registrationDeadlineMs);
        tx.update(freshQuiz.ref, {
          "rewardChallenge.fundingStatus": "VERIFIED",
          "rewardChallenge.status": "LIVE",
          "rewardChallenge.fundedAt": FieldValue.serverTimestamp(),
          status: startTimeMs <= Date.now() || registrationDeadlineMs <= Date.now() ? "REGISTRATION_CLOSED" : "REGISTRATION_OPEN",
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else if (resolved.status === "RECONCILIATION_REQUIRED") {
        tx.set(freshFunding.ref, { status: "RECONCILIATION_REQUIRED", updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      } else if (resolved.status === "FAILED") {
        tx.set(freshFunding.ref, {
          status: "PENDING", currentAttemptId: FieldValue.delete(),
          lastFailedAttemptId: attemptId, updatedAt: FieldValue.serverTimestamp(),
        }, { merge: true });
      }
      return resolved;
    });
    const verified = nextAttempt.status === "VERIFIED";

    if (nextAttempt.status === "RECONCILIATION_REQUIRED") {
      emitRewardReconciliationEvent({ subsystem: "FUNDING", quizId, operationId: attemptId, reasonCode: "FUNDING_LOOKUP_NOT_EXACT" });
    }
    return res.json({
      attemptId, status: nextAttempt.status, verified,
      reconciliationRequired: nextAttempt.status === "RECONCILIATION_REQUIRED",
    });
  } catch (error) {
    next(error);
  }
});
