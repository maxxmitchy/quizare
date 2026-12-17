import type { RewardPaymentAttempt } from "../domain/reward-payment-attempts.js";
import { applyRewardFundingLookup } from "../domain/reward-payment-attempts.js";
import { applyRewardFundingLookup } from "../domain/reward-payment-attempts.js";
import type { SqlPool } from "./postgres-learning-progress.repository.js";
import type {
  CompleteRewardCheckoutCommand,
  MarkRewardCheckoutUnknownCommand,
  VerifyRewardFundingCommand,
  VerifyRewardFundingCommand,
  ReserveRewardCheckoutCommand,
  RewardCheckoutReservation,
  RewardFundingRepository,
} from "./reward-funding.repository.js";

type FundingAttemptRow = Record<string, unknown> & {
  id: string;
  quiz_id: string;
  creator_id: string;
  provider: "TRANSACTPAY";
  merchant_reference: string;
  provider_reference: string | null;
  idempotency_key: string;
  amount_minor: number | string;
  currency: "NGN";
  status: RewardPaymentAttempt["status"];
  checkout_url: string | null;
  created_at_ms: number | string;
  updated_at_ms: number | string;
  verified_at_ms: number | string | null;
};

type QuizFundingRow = {
  id: string;
  status: string;
  creator_id: string | null;
  challenge_type: string | null;
  reward_challenge: unknown;
};

const fail = (message: string, code: string, status = 409) =>
  Object.assign(new Error(message), { code, status });

const SELECT_ATTEMPT = `id, quiz_id, creator_id, provider, merchant_reference,
  provider_reference, idempotency_key, amount_minor, currency, status, checkout_url,
  created_at_ms, updated_at_ms, verified_at_ms`;

function toAttempt(row: FundingAttemptRow): RewardPaymentAttempt {
  return {
    id: row.id,
    quizId: row.quiz_id,
    creatorId: row.creator_id,
    provider: row.provider,
    merchantReference: row.merchant_reference,
    providerReference: row.provider_reference,
    idempotencyKey: row.idempotency_key,
    amountMinor: Number(row.amount_minor),
    currency: row.currency,
    status: row.status,
    checkoutUrl: row.checkout_url,
    createdAtMs: Number(row.created_at_ms),
    updatedAtMs: Number(row.updated_at_ms),
    verifiedAtMs: row.verified_at_ms === null ? null : Number(row.verified_at_ms),
  };
}

function rewardSnapshot(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed as Record<string, unknown> : {};
    } catch { return {}; }
  }
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}

function assertValidCommand(command: ReserveRewardCheckoutCommand): void {
  const attempt = command.attempt;
  if (!/^[a-f0-9]{64}$/.test(command.idempotencyKeyHash)
    || !attempt.id || !attempt.quizId || !attempt.creatorId
    || attempt.provider !== "TRANSACTPAY"
    || !Number.isSafeInteger(attempt.amountMinor) || attempt.amountMinor <= 0
    || attempt.currency !== "NGN"
    || attempt.status !== "CREATED"
    || !Number.isSafeInteger(attempt.createdAtMs) || attempt.createdAtMs < 1
    || attempt.updatedAtMs !== attempt.createdAtMs) {
    throw fail("The reward checkout reservation is invalid.", "INVALID_REWARD_CHECKOUT_RESERVATION", 400);
  }
}

export class PostgresRewardFundingRepository implements RewardFundingRepository {
  constructor(private readonly pool: SqlPool) {}

  async reserveCheckout(command: ReserveRewardCheckoutCommand): Promise<RewardCheckoutReservation> {
    assertValidCommand(command);
    const attempt = command.attempt;
    const connection = await this.pool.connect();
    try {
      await connection.query("BEGIN");
      // Lock the quiz first. This serializes all checkout reservations for one
      // reward aggregate, including the first funding row which does not exist yet.
      const quizResult = await connection.query<QuizFundingRow>(
        "SELECT id,status,creator_id,challenge_type,reward_challenge FROM quizzes WHERE id=$1 FOR UPDATE",
        [attempt.quizId],
      );
      const quiz = quizResult.rows[0];
      if (!quiz || quiz.creator_id !== attempt.creatorId) {
        throw fail("The Reward Challenge is unavailable.", "REWARD_NOT_FOUND", 404);
      }
      const reward = rewardSnapshot(quiz.reward_challenge);
      const amountMinor = Number(reward.amountMinor);
      const currency = String(reward.currency ?? "").toUpperCase();
      if (quiz.status !== "APPROVED" || quiz.challenge_type !== "REWARD"
        || reward.status !== "AWAITING_FUNDING" || reward.fundingStatus !== "PENDING"
        || amountMinor !== attempt.amountMinor || currency !== attempt.currency) {
        throw fail("The Reward Challenge funding state changed. Refresh and try again.", "REWARD_FUNDING_STATE_CHANGED");
      }

      const fundingResult = await connection.query<{ status: string; current_attempt_id: string | null }>(
        "SELECT status,current_attempt_id FROM reward_funding WHERE quiz_id=$1 FOR UPDATE",
        [attempt.quizId],
      );
      const funding = fundingResult.rows[0];
      if (funding?.status === "VERIFIED") {
        throw fail("This Reward Challenge has already been funded.", "REWARD_ALREADY_FUNDED");
      }

      const idempotencyResult = await connection.query<FundingAttemptRow & {
        idempotency_user_id: string; idempotency_quiz_id: string;
      }>(
        `SELECT a.id, a.quiz_id, a.creator_id, a.provider, a.merchant_reference,
          a.provider_reference, a.idempotency_key, a.amount_minor, a.currency, a.status,
          a.checkout_url, a.created_at_ms, a.updated_at_ms, a.verified_at_ms,
          i.user_id AS idempotency_user_id, i.quiz_id AS idempotency_quiz_id
         FROM reward_funding_idempotency i
         JOIN reward_funding_attempts a ON a.id=i.attempt_id
         WHERE i.idempotency_key_hash=$1
         FOR UPDATE OF i,a`,
        [command.idempotencyKeyHash],
      );
      if (idempotencyResult.rows[0]) {
        const existing = idempotencyResult.rows[0];
        if (existing.idempotency_user_id !== attempt.creatorId || existing.idempotency_quiz_id !== attempt.quizId) {
          throw fail("The idempotency reference belongs to another checkout.", "IDEMPOTENCY_SCOPE_CONFLICT");
        }
        await connection.query("COMMIT");
        return { attempt: toAttempt(existing), reused: true };
      }

      if (funding?.status === "RECONCILIATION_REQUIRED") {
        throw fail("The previous provider request has an unknown outcome and must be reconciled before another checkout.", "FUNDING_RECONCILIATION_REQUIRED");
      }
      if (funding && funding.status === "PENDING" && funding.current_attempt_id) {
        const prior = await connection.query<{ status: string }>(
          "SELECT status FROM reward_funding_attempts WHERE quiz_id=$1 AND id=$2 FOR UPDATE",
          [attempt.quizId, funding.current_attempt_id],
        );
        if (prior.rows[0]?.status !== "FAILED") {
          throw fail("The current funding attempt must be reconciled before another checkout can be reserved.", "FUNDING_ATTEMPT_NOT_TERMINAL");
        }
      }
      const active = await connection.query<{ id: string }>(
        "SELECT id FROM reward_funding_attempts WHERE quiz_id=$1 AND status IN ('CREATED','AWAITING_PAYMENT') LIMIT 1 FOR UPDATE",
        [attempt.quizId],
      );
      if (active.rows[0]) {
        throw fail("A payment attempt is already awaiting payment. Complete or verify it before starting another attempt.", "CHECKOUT_ALREADY_IN_PROGRESS");
      }

      await connection.query(
        `INSERT INTO reward_funding_attempts
          (id,quiz_id,creator_id,provider,merchant_reference,provider_reference,idempotency_key,
           amount_minor,currency,status,checkout_url,created_at_ms,updated_at_ms,verified_at_ms)
         VALUES ($1,$2,$3,'TRANSACTPAY',$4,NULL,$5,$6,'NGN','CREATED',NULL,$7,$7,NULL)`,
        [attempt.id, attempt.quizId, attempt.creatorId, attempt.merchantReference,
          attempt.idempotencyKey, attempt.amountMinor, attempt.createdAtMs],
      );
      await connection.query(
        `INSERT INTO reward_funding
          (quiz_id,creator_id,provider,amount_minor,currency,status,current_attempt_id,
           provider_reference,created_at,updated_at,verified_at)
         VALUES ($1,$2,'TRANSACTPAY',$3,'NGN','PENDING',$4,NULL,now(),now(),NULL)
         ON CONFLICT (quiz_id) DO UPDATE SET
           creator_id=EXCLUDED.creator_id, provider=EXCLUDED.provider,
           amount_minor=EXCLUDED.amount_minor, currency=EXCLUDED.currency,
           status='PENDING', current_attempt_id=EXCLUDED.current_attempt_id,
           provider_reference=NULL, updated_at=now(), verified_at=NULL`,
        [attempt.quizId, attempt.creatorId, attempt.amountMinor, attempt.id],
      );
      await connection.query(
        `INSERT INTO reward_funding_idempotency
          (idempotency_key_hash,user_id,quiz_id,attempt_id,created_at)
         VALUES ($1,$2,$3,$4,now())`,
        [command.idempotencyKeyHash, attempt.creatorId, attempt.quizId, attempt.id],
      );
      await connection.query("COMMIT");
      return { attempt, reused: false };
    } catch (error) {
      try { await connection.query("ROLLBACK"); } catch { /* preserve original error */ }
      throw error;
    } finally {
      connection.release();
    }
  }

  async completeCheckout(command: CompleteRewardCheckoutCommand): Promise<RewardPaymentAttempt> {
    const connection = await this.pool.connect();
    try {
      await connection.query("BEGIN");
      const quizResult = await connection.query<QuizFundingRow>(
        "SELECT id,status,creator_id,challenge_type,reward_challenge FROM quizzes WHERE id=$1 FOR UPDATE",
        [command.quizId],
      );
      const quiz = quizResult.rows[0];
      const reward = rewardSnapshot(quiz?.reward_challenge);
      if (!quiz || quiz.creator_id !== command.creatorId || quiz.challenge_type !== "REWARD"
        || !["PENDING","RECONCILIATION_REQUIRED"].includes(String(reward.fundingStatus ?? ""))) {
        throw fail("Reward Challenge funding state changed while checkout was being created.", "REWARD_FUNDING_STATE_CHANGED");
      }
      const fundingResult = await connection.query<{ status: string; current_attempt_id: string | null }>(
        "SELECT status,current_attempt_id FROM reward_funding WHERE quiz_id=$1 FOR UPDATE", [command.quizId],
      );
      const funding = fundingResult.rows[0];
      const attemptResult = await connection.query<FundingAttemptRow>(
        `SELECT ${SELECT_ATTEMPT} FROM reward_funding_attempts
         WHERE quiz_id=$1 AND id=$2 FOR UPDATE`, [command.quizId, command.attemptId],
      );
      const row = attemptResult.rows[0];
      if (!funding || funding.current_attempt_id !== command.attemptId || !row
        || row.creator_id !== command.creatorId) {
        throw fail("The current reward checkout attempt could not be confirmed.", "REWARD_CHECKOUT_ATTEMPT_CHANGED");
      }
      const current = toAttempt(row);
      if (current.status === "AWAITING_PAYMENT"
        && current.checkoutUrl === command.checkoutUrl
        && current.providerReference === command.providerReference) {
        await connection.query("COMMIT");
        return current;
      }
      if (current.status !== "CREATED" || !/^https:\/\//i.test(command.checkoutUrl)
        || !Number.isSafeInteger(command.nowMs) || command.nowMs < current.createdAtMs) {
        throw fail("Only a newly reserved attempt can receive a secure checkout URL.", "INVALID_CHECKOUT_RESPONSE");
      }
      const updated = await connection.query<FundingAttemptRow>(
        `UPDATE reward_funding_attempts
         SET checkout_url=$3,provider_reference=$4,status='AWAITING_PAYMENT',updated_at_ms=$5
         WHERE quiz_id=$1 AND id=$2 RETURNING ${SELECT_ATTEMPT}`,
        [command.quizId, command.attemptId, command.checkoutUrl, command.providerReference, command.nowMs],
      );
      await connection.query("UPDATE reward_funding SET updated_at=now() WHERE quiz_id=$1", [command.quizId]);
      await connection.query("COMMIT");
      const updatedRow = updated.rows[0];
      if (!updatedRow) throw fail("The checkout attempt update was not persisted.", "REWARD_CHECKOUT_UPDATE_FAILED", 500);
      return toAttempt(updatedRow);
    } catch (error) {
      try { await connection.query("ROLLBACK"); } catch { /* preserve original error */ }
      throw error;
    } finally {
      connection.release();
    }
  }

  async markCheckoutOutcomeUnknown(command: MarkRewardCheckoutUnknownCommand): Promise<RewardPaymentAttempt> {
    const connection = await this.pool.connect();
    try {
      await connection.query("BEGIN");
      await connection.query("SELECT id FROM quizzes WHERE id=$1 FOR UPDATE", [command.quizId]);
      const fundingResult = await connection.query<{ current_attempt_id: string | null }>(
        "SELECT current_attempt_id FROM reward_funding WHERE quiz_id=$1 FOR UPDATE", [command.quizId],
      );
      const attemptResult = await connection.query<FundingAttemptRow>(
        `SELECT ${SELECT_ATTEMPT} FROM reward_funding_attempts
         WHERE quiz_id=$1 AND id=$2 FOR UPDATE`, [command.quizId, command.attemptId],
      );
      const row = attemptResult.rows[0];
      if (!row || row.creator_id !== command.creatorId
        || fundingResult.rows[0]?.current_attempt_id !== command.attemptId) {
        throw fail("The current reward checkout attempt could not be confirmed.", "REWARD_CHECKOUT_ATTEMPT_CHANGED");
      }
      const current = toAttempt(row);
      if (["VERIFIED","FAILED"].includes(current.status)) {
        await connection.query("COMMIT");
        return current;
      }
      if (!Number.isSafeInteger(command.nowMs) || command.nowMs < current.createdAtMs) {
        throw fail("A trusted checkout timestamp is required.", "INVALID_ATTEMPT_TIMESTAMP", 400);
      }
      const updated = await connection.query<FundingAttemptRow>(
        `UPDATE reward_funding_attempts
         SET status='RECONCILIATION_REQUIRED',updated_at_ms=$3
         WHERE quiz_id=$1 AND id=$2 RETURNING ${SELECT_ATTEMPT}`,
        [command.quizId, command.attemptId, command.nowMs],
      );
      await connection.query(
        "UPDATE reward_funding SET status='RECONCILIATION_REQUIRED',updated_at=now() WHERE quiz_id=$1",
        [command.quizId],
      );
      await connection.query("COMMIT");
      const updatedRow = updated.rows[0];
      if (!updatedRow) throw fail("The unknown checkout outcome was not persisted.", "REWARD_CHECKOUT_UPDATE_FAILED", 500);
      return toAttempt(updatedRow);
    } catch (error) {
      try { await connection.query("ROLLBACK"); } catch { /* preserve original error */ }
      throw error;
    } finally {
      connection.release();
    }
  }

  /**
   * Applies a provider lookup to the current SQL funding attempt and quiz aggregate.
   * The provider call itself is deliberately performed by the caller before this
   * transaction. A stale attempt can never mutate the current funding pointer.
   */
  async verifyFunding(command: VerifyRewardFundingCommand): Promise<RewardPaymentAttempt> {
    const lookup = command.lookup;
    if (!Number.isSafeInteger(command.nowMs) || command.nowMs < 1
      || !command.quizId || !command.creatorId || !command.attemptId
      || typeof lookup.merchantReference !== "string"
      || !["PAID", "FAILED", "INITIATED", "UNKNOWN"].includes(lookup.status)) {
      throw fail("The reward funding verification request is invalid.", "INVALID_FUNDING_VERIFICATION", 400);
    }

    const connection = await this.pool.connect();
    try {
      await connection.query("BEGIN");
      const quizResult = await connection.query<QuizFundingRow>(
        "SELECT id,status,creator_id,challenge_type,reward_challenge FROM quizzes WHERE id=$1 FOR UPDATE",
        [command.quizId],
      );
      const quiz = quizResult.rows[0];
      if (!quiz || quiz.creator_id !== command.creatorId || quiz.challenge_type !== "REWARD") {
        throw fail("The Reward Challenge is unavailable.", "REWARD_NOT_FOUND", 404);
      }

      const fundingResult = await connection.query<{
        status: string;
        current_attempt_id: string | null;
        amount_minor: number | string;
        currency: string;
        provider: string;
        provider_reference: string | null;
      }>(
        "SELECT status,current_attempt_id,amount_minor,currency,provider,provider_reference FROM reward_funding WHERE quiz_id=$1 FOR UPDATE",
        [command.quizId],
      );
      const funding = fundingResult.rows[0];
      const attemptResult = await connection.query<FundingAttemptRow>(
        `SELECT ${SELECT_ATTEMPT} FROM reward_funding_attempts WHERE quiz_id=$1 AND id=$2 FOR UPDATE`,
        [command.quizId, command.attemptId],
      );
      const row = attemptResult.rows[0];
      if (!funding || !row || row.creator_id !== command.creatorId) {
        throw fail("The reward checkout attempt could not be confirmed.", "REWARD_CHECKOUT_ATTEMPT_CHANGED");
      }

      const current = toAttempt(row);
      // A delayed response for an older attempt is returned for audit visibility,
      // but must never mutate funding or quiz state after a replacement checkout.
      if (funding.current_attempt_id !== command.attemptId) {
        await connection.query("COMMIT");
        return current;
      }

      if (current.status === "VERIFIED" || current.status === "FAILED") {
        await connection.query("COMMIT");
        return current;
      }

      const expectedReward = rewardSnapshot(quiz.reward_challenge);
      const expectedAmount = Number(expectedReward.amountMinor);
      const expectedCurrency = String(expectedReward.currency ?? "").toUpperCase();
      const identityMatches = Number(funding.amount_minor) === current.amountMinor
        && Number(funding.amount_minor) === expectedAmount
        && String(funding.currency).trim().toUpperCase() === current.currency
        && expectedCurrency === current.currency;
      const providerMatches = lookup.merchantReference === current.merchantReference
        && lookup.amountMinor === current.amountMinor
        && lookup.currency?.trim().toUpperCase() === current.currency
        && typeof lookup.providerReference === "string"
        && lookup.providerReference.trim().length > 0;
      if (!identityMatches || !providerMatches) {
        const mismatch = {
          ...current,
          status: "RECONCILIATION_REQUIRED" as const,
          updatedAtMs: command.nowMs,
        };
        await connection.query(
          `UPDATE reward_funding_attempts SET status=$3,updated_at_ms=$4
           WHERE quiz_id=$1 AND id=$2`,
          [command.quizId, command.attemptId, mismatch.status, command.nowMs],
        );
        await connection.query(
          "UPDATE reward_funding SET status='RECONCILIATION_REQUIRED',updated_at=now() WHERE quiz_id=$1",
          [command.quizId],
        );
        await connection.query(
          "UPDATE quizzes SET reward_challenge=jsonb_set(reward_challenge,'{fundingStatus}','\"RECONCILIATION_REQUIRED\"'::jsonb),updated_at=now() WHERE id=$1",
          [command.quizId],
        );
        await connection.query("COMMIT");
        return mismatch;
      }

      const applied = applyRewardFundingLookup(current, lookup, command.nowMs);
      if (!applied.ok) throw fail(applied.message, applied.code);
      const resolved = applied.value;

      if (resolved.status === "VERIFIED") {
        const publicationStatus = quiz.status === "APPROVED" ? "PUBLISHED" : quiz.status;
        const rewardStatus = publicationStatus === "PUBLISHED" ? "LIVE" : "AWAITING_FUNDING";
        await connection.query(
          `UPDATE reward_funding_attempts
           SET status='VERIFIED',provider_reference=$3,verified_at_ms=$4,updated_at_ms=$4
           WHERE quiz_id=$1 AND id=$2`,
          [command.quizId, command.attemptId, resolved.providerReference, command.nowMs],
        );
        await connection.query(
          `UPDATE reward_funding SET status='VERIFIED',provider_reference=$2,
           verified_at=to_timestamp($3 / 1000.0),updated_at=now() WHERE quiz_id=$1`,
          [command.quizId, resolved.providerReference, command.nowMs],
        );
        await connection.query(
          `UPDATE quizzes SET
             reward_challenge=jsonb_set(
               jsonb_set(
                 jsonb_set(reward_challenge,'{fundingStatus}','"VERIFIED"'::jsonb),
                 '{status}',to_jsonb($2::text)
               ),
               '{fundedAtMs}',to_jsonb($3::bigint)
             ),
             status=$4,updated_at=now()
           WHERE id=$1`,
          [command.quizId, rewardStatus, command.nowMs, publicationStatus],
        );
        await connection.query("COMMIT");
        return resolved;
      }

      if (resolved.status === "FAILED") {
        await connection.query(
          `UPDATE reward_funding_attempts SET status='FAILED',provider_reference=$3,updated_at_ms=$4
           WHERE quiz_id=$1 AND id=$2`,
          [command.quizId, command.attemptId, resolved.providerReference, command.nowMs],
        );
        await connection.query(
          `UPDATE reward_funding SET status='PENDING',current_attempt_id=NULL,provider_reference=NULL,
           verified_at=NULL,updated_at=now() WHERE quiz_id=$1`,
          [command.quizId],
        );
        await connection.query(
          "UPDATE quizzes SET reward_challenge=jsonb_set(reward_challenge,'{fundingStatus}','\"PENDING\"'::jsonb),updated_at=now() WHERE id=$1",
          [command.quizId],
        );
        await connection.query("COMMIT");
        return resolved;
      }

      const nextStatus = resolved.status === "RECONCILIATION_REQUIRED"
        ? "RECONCILIATION_REQUIRED" : "AWAITING_PAYMENT";
      await connection.query(
        "UPDATE reward_funding_attempts SET status=$3,provider_reference=$4,updated_at_ms=$5 WHERE quiz_id=$1 AND id=$2",
        [command.quizId, command.attemptId, nextStatus, resolved.providerReference, command.nowMs],
      );
      if (nextStatus === "RECONCILIATION_REQUIRED") {
        await connection.query(
          "UPDATE reward_funding SET status='RECONCILIATION_REQUIRED',updated_at=now() WHERE quiz_id=$1",
          [command.quizId],
        );
        await connection.query(
          "UPDATE quizzes SET reward_challenge=jsonb_set(reward_challenge,'{fundingStatus}','\"RECONCILIATION_REQUIRED\"'::jsonb),updated_at=now() WHERE id=$1",
          [command.quizId],
        );
      }
      await connection.query("COMMIT");
      return resolved;
    } catch (error) {
      try { await connection.query("ROLLBACK"); } catch { /* preserve original error */ }
      throw error;
    } finally {
      connection.release();
    }
  }


  /**
   * Applies an independently obtained provider lookup to the current SQL
   * attempt and quiz aggregate. Provider I/O must remain outside this transaction.
   */
  async verifyFunding(command: VerifyRewardFundingCommand): Promise<RewardPaymentAttempt> {
    const lookup = command.lookup;
    if (!Number.isSafeInteger(command.nowMs) || command.nowMs < 1
      || !command.quizId || !command.creatorId || !command.attemptId
      || typeof lookup.merchantReference !== "string"
      || !["PAID", "FAILED", "INITIATED", "UNKNOWN"].includes(lookup.status)) {
      throw fail("The reward funding verification request is invalid.", "INVALID_FUNDING_VERIFICATION", 400);
    }

    const connection = await this.pool.connect();
    try {
      await connection.query("BEGIN");
      const quizResult = await connection.query<QuizFundingRow>(
        "SELECT id,status,creator_id,challenge_type,reward_challenge FROM quizzes WHERE id=$1 FOR UPDATE",
        [command.quizId],
      );
      const quiz = quizResult.rows[0];
      if (!quiz || quiz.creator_id !== command.creatorId || quiz.challenge_type !== "REWARD") {
        throw fail("The Reward Challenge is unavailable.", "REWARD_NOT_FOUND", 404);
      }

      const fundingResult = await connection.query<{
        status: string;
        current_attempt_id: string | null;
        amount_minor: number | string;
        currency: string;
      }>(
        "SELECT status,current_attempt_id,amount_minor,currency FROM reward_funding WHERE quiz_id=$1 FOR UPDATE",
        [command.quizId],
      );
      const funding = fundingResult.rows[0];
      const attemptResult = await connection.query<FundingAttemptRow>(
        `SELECT ${SELECT_ATTEMPT} FROM reward_funding_attempts WHERE quiz_id=$1 AND id=$2 FOR UPDATE`,
        [command.quizId, command.attemptId],
      );
      const row = attemptResult.rows[0];
      if (!funding || !row || row.creator_id !== command.creatorId) {
        throw fail("The reward checkout attempt could not be confirmed.", "REWARD_CHECKOUT_ATTEMPT_CHANGED");
      }

      const current = toAttempt(row);
      // A stale provider response can be observed but must never mutate a newer attempt.
      if (funding.current_attempt_id !== command.attemptId) {
        await connection.query("COMMIT");
        return current;
      }
      // Terminal attempts are immutable. This also makes duplicate webhooks safe.
      if (current.status === "VERIFIED" || current.status === "FAILED") {
        await connection.query("COMMIT");
        return current;
      }

      const reward = rewardSnapshot(quiz.reward_challenge);
      const identityMatches = Number(funding.amount_minor) === current.amountMinor
        && Number(reward.amountMinor) === current.amountMinor
        && String(funding.currency).trim().toUpperCase() === current.currency
        && String(reward.currency ?? "").trim().toUpperCase() === current.currency;
      const providerMatches = lookup.merchantReference === current.merchantReference
        && lookup.amountMinor === current.amountMinor
        && lookup.currency?.trim().toUpperCase() === current.currency
        && typeof lookup.providerReference === "string"
        && lookup.providerReference.trim().length > 0;

      if (!identityMatches || !providerMatches) {
        const mismatch = { ...current, status: "RECONCILIATION_REQUIRED" as const, updatedAtMs: command.nowMs };
        await connection.query(
          "UPDATE reward_funding_attempts SET status='RECONCILIATION_REQUIRED',updated_at_ms=$3 WHERE quiz_id=$1 AND id=$2",
          [command.quizId, command.attemptId, command.nowMs],
        );
        await connection.query(
          "UPDATE reward_funding SET status='RECONCILIATION_REQUIRED',updated_at=now() WHERE quiz_id=$1",
          [command.quizId],
        );
        await connection.query(
          "UPDATE quizzes SET reward_challenge=jsonb_set(reward_challenge,'{fundingStatus}','\"RECONCILIATION_REQUIRED\"'::jsonb),updated_at=now() WHERE id=$1",
          [command.quizId],
        );
        await connection.query("COMMIT");
        return mismatch;
      }

      const applied = applyRewardFundingLookup(current, lookup, command.nowMs);
      if (!applied.ok) throw fail(applied.message, applied.code);
      const resolved = applied.value;

      if (resolved.status === "VERIFIED") {
        const publicationStatus = quiz.status === "APPROVED" ? "PUBLISHED" : quiz.status;
        const rewardStatus = publicationStatus === "PUBLISHED" ? "LIVE" : "AWAITING_FUNDING";
        await connection.query(
          "UPDATE reward_funding_attempts SET status='VERIFIED',provider_reference=$3,verified_at_ms=$4,updated_at_ms=$4 WHERE quiz_id=$1 AND id=$2",
          [command.quizId, command.attemptId, resolved.providerReference, command.nowMs],
        );
        await connection.query(
          "UPDATE reward_funding SET status='VERIFIED',provider_reference=$2,verified_at=to_timestamp($3 / 1000.0),updated_at=now() WHERE quiz_id=$1",
          [command.quizId, resolved.providerReference, command.nowMs],
        );
        await connection.query(
          `UPDATE quizzes SET
             reward_challenge=jsonb_set(
               jsonb_set(
                 jsonb_set(reward_challenge,'{fundingStatus}','"VERIFIED"'::jsonb),
                 '{status}',to_jsonb($2::text)
               ),
               '{fundedAtMs}',to_jsonb($3::bigint)
             ),
             status=$4,updated_at=now()
           WHERE id=$1`,
          [command.quizId, rewardStatus, command.nowMs, publicationStatus],
        );
        await connection.query("COMMIT");
        return resolved;
      }

      if (resolved.status === "FAILED") {
        await connection.query(
          "UPDATE reward_funding_attempts SET status='FAILED',provider_reference=$3,updated_at_ms=$4 WHERE quiz_id=$1 AND id=$2",
          [command.quizId, command.attemptId, resolved.providerReference, command.nowMs],
        );
        await connection.query(
          "UPDATE reward_funding SET status='PENDING',current_attempt_id=NULL,provider_reference=NULL,verified_at=NULL,updated_at=now() WHERE quiz_id=$1",
          [command.quizId],
        );
        await connection.query(
          "UPDATE quizzes SET reward_challenge=jsonb_set(reward_challenge,'{fundingStatus}','\"PENDING\"'::jsonb),updated_at=now() WHERE id=$1",
          [command.quizId],
        );
        await connection.query("COMMIT");
        return resolved;
      }

      const attemptStatus = resolved.status === "RECONCILIATION_REQUIRED" ? "RECONCILIATION_REQUIRED" : "AWAITING_PAYMENT";
      await connection.query(
        "UPDATE reward_funding_attempts SET status=$3,provider_reference=$4,updated_at_ms=$5 WHERE quiz_id=$1 AND id=$2",
        [command.quizId, command.attemptId, attemptStatus, resolved.providerReference, command.nowMs],
      );
      if (attemptStatus === "RECONCILIATION_REQUIRED") {
        await connection.query(
          "UPDATE reward_funding SET status='RECONCILIATION_REQUIRED',updated_at=now() WHERE quiz_id=$1",
          [command.quizId],
        );
        await connection.query(
          "UPDATE quizzes SET reward_challenge=jsonb_set(reward_challenge,'{fundingStatus}','\"RECONCILIATION_REQUIRED\"'::jsonb),updated_at=now() WHERE id=$1",
          [command.quizId],
        );
      }
      await connection.query("COMMIT");
      return resolved;
    } catch (error) {
      try { await connection.query("ROLLBACK"); } catch { /* preserve original error */ }
      throw error;
    } finally {
      connection.release();
    }
  }

}
