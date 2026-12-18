import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { randomUUID, createHash } from "node:crypto";
import { Pool } from "pg";
import type { SqlPool } from "./postgres-learning-progress.repository.js";
import { PostgresRewardSettlementRepository } from "./postgres-reward-settlement.repository.js";

const databaseUrl = process.env.QUIZARE_TEST_DATABASE_URL;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

test("PostgreSQL payout and refund ledgers enforce idempotency, current-attempt ownership and append-only events", {
  skip: !databaseUrl,
}, async () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 6 });
  const suffix = randomUUID().replace(/-/g, "");
  const quizId = `settlement-${suffix}`;
  const fundingAttemptId = `funding-${suffix}`;
  const refundQuizId = `settlement-refund-${suffix}`;
  const refundFundingAttemptId = `funding-refund-${suffix}`;
  const payoutAttemptId = `payout-${suffix}`;
  const refundAttemptId = `refund-${suffix}`;
  const nowMs = 1_800_000_000_000;
  const repository = new PostgresRewardSettlementRepository(pool as unknown as SqlPool);
  try {
    for (const name of ["0004_quiz_attempts.sql","0010_reward_funding_checkout.sql","0013_attempt_and_reward_settlement_ledgers.sql"]) {
      await pool.query(await readFile(new URL(`../../migrations/${name}`, import.meta.url), "utf8"));
    }
    const leaseConstraint = await pool.query(
      "SELECT 1 FROM pg_constraint WHERE conname='reward_funding_reconciliation_claim_pair_check' AND conrelid='reward_funding_attempts'::regclass",
    );
    if (leaseConstraint.rows.length === 0) {
      await pool.query(await readFile(new URL("../../migrations/0011_reward_funding_reconciliation_leases.sql", import.meta.url), "utf8"));
    }
    await pool.query("INSERT INTO quizzes (id,status,challenge_type,reward_challenge) VALUES ($1,'COMPLETED','REWARD','{}'::jsonb),($2,'COMPLETED','REWARD','{}'::jsonb)", [quizId,refundQuizId]);
    await pool.query(
      `INSERT INTO reward_funding_attempts
       (id,quiz_id,creator_id,provider,merchant_reference,provider_reference,idempotency_key,amount_minor,currency,status,created_at_ms,updated_at_ms,verified_at_ms)
       VALUES ($1,$2,'creator','TRANSACTPAY',$3,'funding-provider-ref','funding-key',250000,'NGN','VERIFIED',$4,$4,$4)`,
      [fundingAttemptId, quizId, `merchant-${suffix}`, nowMs],
    );
    await pool.query(
      `INSERT INTO reward_funding
       (quiz_id,creator_id,provider,amount_minor,currency,status,current_attempt_id,provider_reference,verified_at)
       VALUES ($1,'creator','TRANSACTPAY',250000,'NGN','VERIFIED',$2,'funding-provider-ref',now())`,
      [quizId, fundingAttemptId],
    );

    await pool.query(
      `INSERT INTO reward_funding_attempts
       (id,quiz_id,creator_id,provider,merchant_reference,provider_reference,idempotency_key,amount_minor,currency,status,created_at_ms,updated_at_ms,verified_at_ms)
       VALUES ($1,$2,'creator','TRANSACTPAY',$3,'refund-funding-provider-ref','refund-funding-key',250000,'NGN','VERIFIED',$4,$4,$4)`,
      [refundFundingAttemptId, refundQuizId, `refund-merchant-${suffix}`, nowMs],
    );
    await pool.query(
      `INSERT INTO reward_funding
       (quiz_id,creator_id,provider,amount_minor,currency,status,current_attempt_id,provider_reference,verified_at)
       VALUES ($1,'creator','TRANSACTPAY',250000,'NGN','VERIFIED',$2,'refund-funding-provider-ref',now())`,
      [refundQuizId, refundFundingAttemptId],
    );

    const payout = await repository.reservePayout({
      quizId, attemptId: payoutAttemptId, idempotencyKeyHash: hash(`payout:${suffix}`),
      providerReference: null, amountMinor: 250_000, currency: "NGN", nowMs, winnerUserId: "winner-uid",
    });
    assert.deepEqual(payout, { reused: false, status: "PENDING" });
    const replay = await repository.reservePayout({
      quizId, attemptId: `different-${payoutAttemptId}`, idempotencyKeyHash: hash(`payout:${suffix}`),
      providerReference: null, amountMinor: 250_000, currency: "NGN", nowMs, winnerUserId: "winner-uid",
    });
    assert.equal(replay.reused, true);
    await assert.rejects(() => repository.transitionPayout({
      quizId, attemptId: payoutAttemptId, expectedStatus: "PENDING", nextStatus: "PAID",
      providerReference: "paid-ref", outcomeCode: null, nowMs: nowMs + 1, eventKeyHash: hash(`bad:${suffix}`),
    }), (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && error.code === "INVALID_SETTLEMENT_TRANSITION"));
    await repository.transitionPayout({
      quizId, attemptId: payoutAttemptId, expectedStatus: "PENDING", nextStatus: "PROCESSING",
      providerReference: "transfer-ref", outcomeCode: null, nowMs: nowMs + 1, eventKeyHash: hash(`payout-processing:${suffix}`),
    });
    await repository.transitionPayout({
      quizId, attemptId: payoutAttemptId, expectedStatus: "PROCESSING", nextStatus: "PAID",
      providerReference: "transfer-ref", outcomeCode: "SUCCESS", nowMs: nowMs + 2, eventKeyHash: hash(`payout-paid:${suffix}`),
    });
    const paid = await pool.query("SELECT status,paid_at_ms FROM reward_payouts WHERE quiz_id=$1", [quizId]);
    assert.equal(paid.rows[0]?.status, "PAID");
    assert.equal(Number(paid.rows[0]?.paid_at_ms), nowMs + 2);

    await assert.rejects(() => repository.reserveRefund({
      quizId, attemptId: `blocked-${refundAttemptId}`, idempotencyKeyHash: hash(`blocked-refund:${suffix}`),
      providerReference: null, amountMinor: 250_000, currency: "NGN", nowMs: nowMs + 3,
      originalFundingAttemptId: fundingAttemptId, originalProviderReference: "funding-provider-ref",
    }));
    const refund = await repository.reserveRefund({
      quizId: refundQuizId, attemptId: refundAttemptId, idempotencyKeyHash: hash(`refund:${suffix}`),
      providerReference: null, amountMinor: 250_000, currency: "NGN", nowMs: nowMs + 3,
      originalFundingAttemptId: refundFundingAttemptId, originalProviderReference: "refund-funding-provider-ref",
    });
    assert.deepEqual(refund, { reused: false, status: "PENDING" });
    await repository.transitionRefund({
      quizId: refundQuizId, attemptId: refundAttemptId, expectedStatus: "PENDING", nextStatus: "PROCESSING",
      providerReference: "refund-ref", outcomeCode: null, nowMs: nowMs + 4, eventKeyHash: hash(`refund-processing:${suffix}`),
    });
    await repository.transitionRefund({
      quizId: refundQuizId, attemptId: refundAttemptId, expectedStatus: "PROCESSING", nextStatus: "REFUNDED",
      providerReference: "refund-ref", outcomeCode: "SUCCESS", nowMs: nowMs + 5, eventKeyHash: hash(`refund-done:${suffix}`),
    });
    const refunded = await pool.query("SELECT status,refunded_at_ms FROM reward_refunds WHERE quiz_id=$1", [refundQuizId]);
    assert.equal(refunded.rows[0]?.status, "REFUNDED");
    assert.equal(Number(refunded.rows[0]?.refunded_at_ms), nowMs + 5);
    const fundingAfterRefund = await pool.query("SELECT status FROM reward_funding WHERE quiz_id=$1", [refundQuizId]);
    assert.equal(fundingAfterRefund.rows[0]?.status, "REFUNDED");
    const health = await repository.getSettlementHealth(nowMs + 6, nowMs);
    assert.equal(health.payoutPending, 0);
    assert.equal(health.refundPending, 0);
    assert.equal(health.recentDeferredEvents, 0);
    const events = await pool.query("SELECT COUNT(*)::int AS count FROM reward_financial_events WHERE quiz_id=$1", [quizId]);
    assert.equal(Number(events.rows[0]?.count), 4);
    await assert.rejects(() => repository.reserveRefund({
      quizId, attemptId: `second-${refundAttemptId}`, idempotencyKeyHash: hash(`refund-second:${suffix}`),
      providerReference: null, amountMinor: 250_000, currency: "NGN", nowMs: nowMs + 7,
      originalFundingAttemptId: fundingAttemptId, originalProviderReference: "funding-provider-ref",
    }));
  } finally {
    await pool.query("DELETE FROM reward_financial_events WHERE quiz_id=$1 OR quiz_id=$2", [quizId,refundQuizId]);
    await pool.query("DELETE FROM reward_refund_attempts WHERE quiz_id=$1", [refundQuizId]);
    await pool.query("DELETE FROM reward_refunds WHERE quiz_id=$1", [refundQuizId]);
    await pool.query("DELETE FROM reward_payout_attempts WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM reward_payouts WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM reward_funding_idempotency WHERE quiz_id=$1 OR quiz_id=$2", [quizId,refundQuizId]);
    await pool.query("DELETE FROM reward_funding WHERE quiz_id=$1 OR quiz_id=$2", [quizId,refundQuizId]);
    await pool.query("DELETE FROM reward_funding_attempts WHERE quiz_id=$1 OR quiz_id=$2", [quizId,refundQuizId]);
    await pool.query("DELETE FROM quizzes WHERE id=$1 OR id=$2", [quizId,refundQuizId]);
    await pool.end();
  }
});
