import type { SqlPool } from "./postgres-learning-progress.repository.js";
import type {
  RewardSettlementRepository, ReserveSettlementCommand, SettlementTransitionCommand, SettlementStatus,
} from "./reward-settlement.repository.js";

type Row = Record<string, unknown> & { status: SettlementStatus; current_attempt_id: string | null };
const reject = (message: string, code: string, status = 409) =>
  Object.assign(new Error(message), { code, status });
const validHash = (value: string) => /^[a-f0-9]{64}$/.test(value);
const payoutTransitions: Record<SettlementStatus, SettlementStatus[]> = {
  PENDING: ["PROCESSING", "FAILED", "RECONCILIATION_REQUIRED"],
  PROCESSING: ["PAID", "FAILED", "REVERSED", "RECONCILIATION_REQUIRED"],
  PAID: ["REVERSED", "RECONCILIATION_REQUIRED"],
  FAILED: ["PROCESSING", "RECONCILIATION_REQUIRED"],
  REVERSED: ["RECONCILIATION_REQUIRED"],
  REFUNDED: [],
  RECONCILIATION_REQUIRED: ["PROCESSING", "PAID", "FAILED", "REVERSED"],
};
const refundTransitions: Record<SettlementStatus, SettlementStatus[]> = {
  PENDING: ["PROCESSING", "FAILED", "RECONCILIATION_REQUIRED"],
  PROCESSING: ["REFUNDED", "FAILED", "RECONCILIATION_REQUIRED"],
  PAID: [],
  FAILED: ["PROCESSING", "RECONCILIATION_REQUIRED"],
  REVERSED: [],
  REFUNDED: [],
  RECONCILIATION_REQUIRED: ["PROCESSING", "REFUNDED", "FAILED"],
};

function assertReservation(command: ReserveSettlementCommand, refund: boolean): void {
  if (!command.quizId || !command.attemptId || !validHash(command.idempotencyKeyHash)
    || !Number.isSafeInteger(command.amountMinor) || command.amountMinor <= 0
    || command.currency !== "NGN" || !Number.isSafeInteger(command.nowMs) || command.nowMs < 1
    || (refund && (!command.originalFundingAttemptId || !command.originalProviderReference))
    || (!refund && (!command.winnerUserId || !command.beneficiaryUserId || command.winnerUserId !== command.beneficiaryUserId))) {
    throw reject("Settlement reservation is invalid.", "INVALID_SETTLEMENT_RESERVATION", 400);
  }
}

export class PostgresRewardSettlementRepository implements RewardSettlementRepository {
  constructor(private readonly pool: SqlPool) {}

  reservePayout(command: ReserveSettlementCommand) {
    return this.reserve(command, false);
  }
  reserveRefund(command: ReserveSettlementCommand) {
    return this.reserve(command, true);
  }

  private async reserve(command: ReserveSettlementCommand, refund: boolean): Promise<{ reused: boolean; status: SettlementStatus }> {
    assertReservation(command, refund);
    const table = refund ? "reward_refunds" : "reward_payouts";
    const attempts = refund ? "reward_refund_attempts" : "reward_payout_attempts";
    const connection = await this.pool.connect();
    try {
      await connection.query("BEGIN");
      await connection.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [command.quizId]);
      const quiz = await connection.query("SELECT id FROM quizzes WHERE id=$1 FOR UPDATE", [command.quizId]);
      if (!quiz.rows[0]) throw reject("Reward Challenge not found.", "REWARD_CHALLENGE_NOT_FOUND", 404);
      const priorAttempt = await connection.query<{
        id: string; quiz_id: string; status: SettlementStatus; amount_minor: number | string; currency: string;
        winner_user_id: string | null; beneficiary_user_id: string | null;
      }>(
        `SELECT a.id,a.quiz_id,a.status,a.amount_minor,a.currency,
          ${refund ? "NULL::text" : "p.winner_user_id"} AS winner_user_id,
          ${refund ? "NULL::text" : "p.beneficiary_user_id"} AS beneficiary_user_id
         FROM ${attempts} a ${refund ? "" : "JOIN reward_payouts p ON p.quiz_id=a.quiz_id"}
         WHERE a.idempotency_key_hash=$1 FOR UPDATE`,
        [command.idempotencyKeyHash],
      );
      if (priorAttempt.rows[0]) {
        const prior = priorAttempt.rows[0];
        if (prior.quiz_id !== command.quizId || Number(prior.amount_minor) !== command.amountMinor
          || prior.currency.trim() !== command.currency
          || (!refund && (prior.winner_user_id !== command.winnerUserId || prior.beneficiary_user_id !== command.beneficiaryUserId))) {
          throw reject("The idempotency key is already bound to a different settlement.", "SETTLEMENT_IDEMPOTENCY_CONFLICT");
        }
        await connection.query("COMMIT");
        return { reused: true, status: prior.status };
      }
      const existing = await connection.query<Row>(
        `SELECT status,current_attempt_id FROM ${table} WHERE quiz_id=$1 FOR UPDATE`, [command.quizId],
      );
      if (existing.rows[0]) {
        const current = existing.rows[0];
        if (current.current_attempt_id) {
          const prior = await connection.query<{ id: string; status: SettlementStatus; idempotency_key_hash: string }>(
            `SELECT id,status,idempotency_key_hash FROM ${attempts} WHERE quiz_id=$1 AND id=$2 FOR UPDATE`,
            [command.quizId, current.current_attempt_id],
          );
          const row = prior.rows[0];
          if (row?.idempotency_key_hash === command.idempotencyKeyHash) {
            await connection.query("COMMIT");
            return { reused: true, status: row.status };
          }
        }
        if (["PENDING","PROCESSING","RECONCILIATION_REQUIRED"].includes(current.status)) {
          throw reject("An unresolved settlement already exists for this challenge.", "SETTLEMENT_ALREADY_ACTIVE");
        }
        if (refund && current.status === "REFUNDED") throw reject("This challenge has already been refunded.", "REFUND_ALREADY_SETTLED");
        if (!refund && current.status === "PAID") throw reject("This payout has already been paid.", "PAYOUT_ALREADY_SETTLED");
      }

      const opposite = await connection.query<{ status: string }>(
        `SELECT status FROM ${refund ? "reward_payouts" : "reward_refunds"} WHERE quiz_id=$1 FOR UPDATE`,
        [command.quizId],
      );
      const oppositeStatus = opposite.rows[0]?.status;
      if (oppositeStatus && (["PENDING","PROCESSING","RECONCILIATION_REQUIRED","PAID"].includes(oppositeStatus)
        || (refund && oppositeStatus === "PAID") || (!refund && oppositeStatus === "REFUNDED"))) {
        throw reject("A conflicting payout or refund state prevents this settlement.", "SETTLEMENT_CONFLICTS_WITH_OPPOSITE_LEDGER");
      }

      if (refund) {
        const funding = await connection.query<{ status: string; provider: string; amount_minor: number | string; currency: string; current_attempt_id: string | null; provider_reference: string | null }>(
          `SELECT f.status,f.provider,f.amount_minor,f.currency,f.current_attempt_id,f.provider_reference
           FROM reward_funding f
           WHERE f.quiz_id=$1 FOR UPDATE`, [command.quizId],
        );
        const f = funding.rows[0];
        if (!f || f.status !== "VERIFIED" || f.provider !== "TRANSACTPAY"
          || f.current_attempt_id !== command.originalFundingAttemptId
          || f.provider_reference !== command.originalProviderReference
          || Number(f.amount_minor) !== command.amountMinor || f.currency.trim() !== command.currency) {
          throw reject("Refund does not match the currently verified funding record.", "REFUND_FUNDING_MISMATCH");
        }
      }

      await connection.query(
        `INSERT INTO ${table}
          (quiz_id,${refund ? "original_funding_attempt_id,original_provider_reference," : "winner_user_id,beneficiary_user_id,"}
           amount_minor,currency,provider,status,current_attempt_id,provider_reference,created_at_ms,updated_at_ms)
         VALUES ($1,${refund ? "$2,$3,$4,$5,'TRANSACTPAY','PENDING',$6,$7,$8,$8" : "$2,$3,$4,$5,'TRANSACTPAY','PENDING',$6,$7,$8,$8"})
         ON CONFLICT (quiz_id) DO NOTHING`,
        refund
          ? [command.quizId, command.originalFundingAttemptId, command.originalProviderReference, command.amountMinor, command.currency, command.attemptId, command.providerReference, command.nowMs]
          : [command.quizId, command.winnerUserId, command.beneficiaryUserId, command.amountMinor, command.currency, command.attemptId, command.providerReference, command.nowMs],
      );
      await connection.query(
        `INSERT INTO ${attempts}
          (id,quiz_id,idempotency_key_hash,provider_reference,amount_minor,currency,status,created_at_ms,updated_at_ms)
         VALUES ($1,$2,$3,$4,$5,$6,'CREATED',$7,$7)`,
        [command.attemptId, command.quizId, command.idempotencyKeyHash, command.providerReference,
          command.amountMinor, command.currency, command.nowMs],
      );
      await connection.query(
        `UPDATE ${table} SET current_attempt_id=$2,status='PENDING',updated_at_ms=$3 WHERE quiz_id=$1`,
        [command.quizId, command.attemptId, command.nowMs],
      );
      await connection.query("COMMIT");
      return { reused: false, status: "PENDING" as const };
    } catch (error) {
      try { await connection.query("ROLLBACK"); } catch { /* preserve original */ }
      throw error;
    } finally { connection.release(); }
  }

  transitionPayout(command: SettlementTransitionCommand) { return this.transition(command, false); }
  transitionRefund(command: SettlementTransitionCommand) { return this.transition(command, true); }

  private async transition(command: SettlementTransitionCommand, refund: boolean): Promise<SettlementStatus> {
    if (!validHash(command.eventKeyHash) || !Number.isSafeInteger(command.nowMs) || command.nowMs < 1) {
      throw reject("Settlement transition is invalid.", "INVALID_SETTLEMENT_TRANSITION", 400);
    }
    const table = refund ? "reward_refunds" : "reward_payouts";
    const attempts = refund ? "reward_refund_attempts" : "reward_payout_attempts";
    const allowed = refund ? refundTransitions : payoutTransitions;
    if (!allowed[command.expectedStatus]?.includes(command.nextStatus)) {
      throw reject("Settlement state transition is not permitted.", "INVALID_SETTLEMENT_TRANSITION");
    }
    const connection = await this.pool.connect();
    try {
      await connection.query("BEGIN");
      await connection.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [command.eventKeyHash]);
      const current = await connection.query<Row>(
        `SELECT status,current_attempt_id FROM ${table} WHERE quiz_id=$1 FOR UPDATE`, [command.quizId],
      );
      const priorEvent = await connection.query<{
        quiz_id: string; subsystem: string; attempt_id: string;
        from_status: string | null; to_status: string;
      }>(
        "SELECT quiz_id,subsystem,attempt_id,from_status,to_status FROM reward_financial_events WHERE event_key_hash=$1",
        [command.eventKeyHash],
      );
      const recordedEvent = priorEvent.rows[0];
      if (recordedEvent) {
        if (recordedEvent.quiz_id !== command.quizId
          || recordedEvent.subsystem !== (refund ? "REFUND" : "PAYOUT")
          || recordedEvent.attempt_id !== command.attemptId
          || recordedEvent.from_status !== command.expectedStatus
          || recordedEvent.to_status !== command.nextStatus) {
          throw reject("The idempotency event key was already used for a different settlement transition.", "SETTLEMENT_EVENT_KEY_CONFLICT");
        }
        // A retry of an already-recorded transition remains successful even if a
        // later transition has since advanced the aggregate beyond this event.
        await connection.query("COMMIT");
        return command.nextStatus;
      }
      const row = current.rows[0];
      if (!row || row.current_attempt_id !== command.attemptId) throw reject("Settlement attempt is no longer current.", "STALE_SETTLEMENT_ATTEMPT");
      if (row.status !== command.expectedStatus) {
        if (row.status === command.nextStatus) {
          await connection.query("COMMIT");
          return row.status;
        }
        throw reject("Settlement status changed before this transition.", "SETTLEMENT_STATE_CONFLICT");
      }
      const attemptResult = await connection.query<{ status: string }>(
        `UPDATE ${attempts} SET status=$3,provider_reference=COALESCE($4,provider_reference),
           outcome_code=$5,updated_at_ms=$6 WHERE quiz_id=$1 AND id=$2 AND status IN ('CREATED','PROCESSING','UNKNOWN','FAILED','REVERSED','RECONCILIATION_REQUIRED')
           RETURNING status`,
        [command.quizId, command.attemptId, command.nextStatus, command.providerReference, command.outcomeCode, command.nowMs],
      );
      if (!attemptResult.rows[0]) throw reject("Settlement attempt is not transitionable.", "SETTLEMENT_ATTEMPT_CONFLICT");
      await connection.query(
        `UPDATE ${table} SET status=$3,current_attempt_id=$2,
           provider_reference=COALESCE($4,provider_reference),updated_at_ms=$5,
           ${refund ? "refunded_at_ms=CASE WHEN $3='REFUNDED' THEN $5 ELSE refunded_at_ms END" : "paid_at_ms=CASE WHEN $3='PAID' THEN $5 ELSE paid_at_ms END"}
         WHERE quiz_id=$1`,
        [command.quizId, command.attemptId, command.nextStatus, command.providerReference, command.nowMs],
      );
      if (refund && command.nextStatus === "REFUNDED") {
        const fundingUpdate = await connection.query(
          `UPDATE reward_funding SET status='REFUNDED',updated_at=now()
           WHERE quiz_id=$1 AND status='VERIFIED'`,
          [command.quizId],
        );
        if (fundingUpdate.rowCount !== 1) {
          throw reject("Verified funding could not be transitioned with the refund.", "REFUND_FUNDING_STATE_CONFLICT");
        }
      }
      await connection.query(
        `INSERT INTO reward_financial_events
          (id,quiz_id,subsystem,attempt_id,event_key_hash,from_status,to_status,provider_reference,amount_minor,currency,occurred_at_ms,payload)
         SELECT $1,$2,$3,$4,$5,$6,$7,$8,a.amount_minor,a.currency,$9,jsonb_build_object('outcomeCode',$10::text)
         FROM ${attempts} a WHERE a.quiz_id=$2 AND a.id=$4
         ON CONFLICT (event_key_hash) DO NOTHING`,
        [`evt_${command.eventKeyHash.slice(0,48)}`, command.quizId, refund ? "REFUND" : "PAYOUT",
          command.attemptId, command.eventKeyHash, command.expectedStatus, command.nextStatus,
          command.providerReference, command.nowMs, command.outcomeCode],
      );
      await connection.query("COMMIT");
      return command.nextStatus;
    } catch (error) {
      try { await connection.query("ROLLBACK"); } catch { /* preserve original */ }
      throw error;
    } finally { connection.release(); }
  }

  async getSettlementHealth(nowMs: number, sinceMs: number) {
    if (!Number.isSafeInteger(nowMs) || nowMs < 1 || !Number.isSafeInteger(sinceMs) || sinceMs < 1 || sinceMs > nowMs) {
      throw reject("A valid reconciliation reporting window is required.", "INVALID_RECONCILIATION_WINDOW", 400);
    }
    const result = await this.pool.query<{
      payout_pending: number | string; payout_reconciliation: number | string;
      refund_pending: number | string; refund_reconciliation: number | string; recent_deferred: number | string;
    }>(
      `SELECT
        (SELECT COUNT(*) FROM reward_payouts WHERE status IN ('PENDING','PROCESSING')) AS payout_pending,
        (SELECT COUNT(*) FROM reward_payouts WHERE status='RECONCILIATION_REQUIRED') AS payout_reconciliation,
        (SELECT COUNT(*) FROM reward_refunds WHERE status IN ('PENDING','PROCESSING')) AS refund_pending,
        (SELECT COUNT(*) FROM reward_refunds WHERE status='RECONCILIATION_REQUIRED') AS refund_reconciliation,
        (SELECT COUNT(*) FROM reward_financial_events WHERE occurred_at_ms >= $1::bigint
          AND to_status='RECONCILIATION_REQUIRED') AS recent_deferred`,
      [sinceMs],
    );
    const row = result.rows[0];
    if (!row) throw new Error("Settlement health aggregate returned no row.");
    return {
      sampledAtMs: nowMs, payoutPending: Number(row.payout_pending),
      payoutReconciliationRequired: Number(row.payout_reconciliation),
      refundPending: Number(row.refund_pending),
      refundReconciliationRequired: Number(row.refund_reconciliation),
      recentDeferredEvents: Number(row.recent_deferred),
    };
  }
}
