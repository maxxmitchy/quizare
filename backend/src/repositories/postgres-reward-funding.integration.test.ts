import assert from "node:assert/strict";
import test from "node:test";
import { createHash, randomUUID } from "node:crypto";
import { Pool } from "pg";
import type { SqlPool } from "./postgres-learning-progress.repository.js";
import { PostgresRewardFundingRepository } from "./postgres-reward-funding.repository.js";
import { createRewardPaymentAttempt } from "../domain/reward-payment-attempts.js";

const databaseUrl = process.env.QUIZARE_TEST_DATABASE_URL;

function attempt(input: { quizId: string; creatorId: string; idempotencyKey: string; nowMs: number }) {
  const result = createRewardPaymentAttempt({
    id: randomUUID().replace(/-/g, ""),
    quizId: input.quizId,
    creatorId: input.creatorId,
    merchantReference: `qrf_${randomUUID().replace(/-/g, "")}`,
    idempotencyKey: input.idempotencyKey,
    amountMinor: 500_000,
    currency: "NGN",
    challengeStatus: "AWAITING_FUNDING",
    fundingStatus: "PENDING",
    nowMs: input.nowMs,
  });
  if (!result.ok) throw new Error(result.message);
  return result.value;
}

test("PostgreSQL reward funding reserves one idempotent checkout and completes it atomically", { skip: !databaseUrl }, async () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 8 });
  const suffix = randomUUID().replace(/-/g, "");
  const quizId = `reward-funding-${suffix}`;
  const creatorId = `reward-creator-${suffix}`;
  const nowMs = 1_800_000_000_000;
  const repository = new PostgresRewardFundingRepository(pool as unknown as SqlPool);
  const idempotencyKey = "checkout-key-123456";
  const hash = createHash("sha256").update(`${creatorId}:${quizId}:${idempotencyKey}`).digest("hex");
  const created = attempt({ quizId, creatorId, idempotencyKey, nowMs });
  try {
    await pool.query(
      `INSERT INTO quizzes (id,status,challenge_type,creator_id,reward_challenge,title)
       VALUES ($1,'APPROVED','REWARD',$2,$3::jsonb,'Reward funding integration')`,
      [quizId, creatorId, JSON.stringify({ status: "AWAITING_FUNDING", fundingStatus: "PENDING", amountMinor: 500_000, currency: "NGN" })],
    );
    const reserved = await repository.reserveCheckout({ attempt: created, idempotencyKeyHash: hash });
    assert.equal(reserved.reused, false);
    assert.equal(reserved.attempt.status, "CREATED");
    const duplicate = await repository.reserveCheckout({ attempt: created, idempotencyKeyHash: hash });
    assert.equal(duplicate.reused, true);
    assert.equal(duplicate.attempt.id, created.id);

    const completed = await repository.completeCheckout({
      quizId, creatorId, attemptId: created.id,
      checkoutUrl: "https://checkout.example.test/session/opaque",
      providerReference: "provider-ref-12345678",
      nowMs: nowMs + 1,
    });
    assert.equal(completed.status, "AWAITING_PAYMENT");
    assert.equal(completed.checkoutUrl, "https://checkout.example.test/session/opaque");

    const stored = await pool.query(
      "SELECT status,current_attempt_id FROM reward_funding WHERE quiz_id=$1", [quizId],
    );
    assert.equal(stored.rows[0]?.status, "PENDING");
    assert.equal(stored.rows[0]?.current_attempt_id, created.id);
  } finally {
    await pool.query("DELETE FROM reward_funding_idempotency WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM reward_funding WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM reward_funding_attempts WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM quizzes WHERE id=$1", [quizId]);
    await pool.end();
  }
});

test("PostgreSQL reward funding locks unknown checkout outcomes against duplicate attempts", { skip: !databaseUrl }, async () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 8 });
  const suffix = randomUUID().replace(/-/g, "");
  const quizId = `reward-unknown-${suffix}`;
  const creatorId = `reward-creator-${suffix}`;
  const nowMs = 1_800_000_000_000;
  const repository = new PostgresRewardFundingRepository(pool as unknown as SqlPool);
  const first = attempt({ quizId, creatorId, idempotencyKey: "unknown-key-123456", nowMs });
  const firstHash = createHash("sha256").update(`${creatorId}:${quizId}:unknown-key-123456`).digest("hex");
  const second = attempt({ quizId, creatorId, idempotencyKey: "second-key-123456", nowMs: nowMs + 2 });
  const secondHash = createHash("sha256").update(`${creatorId}:${quizId}:second-key-123456`).digest("hex");
  try {
    await pool.query(
      `INSERT INTO quizzes (id,status,challenge_type,creator_id,reward_challenge,title)
       VALUES ($1,'APPROVED','REWARD',$2,$3::jsonb,'Unknown funding integration')`,
      [quizId, creatorId, JSON.stringify({ status: "AWAITING_FUNDING", fundingStatus: "PENDING", amountMinor: 500_000, currency: "NGN" })],
    );
    await repository.reserveCheckout({ attempt: first, idempotencyKeyHash: firstHash });
    const unknown = await repository.markCheckoutOutcomeUnknown({
      quizId, creatorId, attemptId: first.id, nowMs: nowMs + 1,
    });
    assert.equal(unknown.status, "RECONCILIATION_REQUIRED");
    await assert.rejects(
      () => repository.reserveCheckout({ attempt: second, idempotencyKeyHash: secondHash }),
      (error: unknown) => Boolean(error && typeof error === "object" && "code" in error
        && error.code === "FUNDING_RECONCILIATION_REQUIRED"),
    );
    const funding = await pool.query("SELECT status FROM reward_funding WHERE quiz_id=$1", [quizId]);
    assert.equal(funding.rows[0]?.status, "RECONCILIATION_REQUIRED");
  } finally {
    await pool.query("DELETE FROM reward_funding_idempotency WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM reward_funding WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM reward_funding_attempts WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM quizzes WHERE id=$1", [quizId]);
    await pool.end();
  }
});

test("PostgreSQL reward funding verifies exact provider identity atomically and is idempotent", { skip: !databaseUrl }, async () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 8 });
  const suffix = randomUUID().replace(/-/g, "");
  const quizId = `reward-verify-${suffix}`;
  const creatorId = `reward-creator-${suffix}`;
  const nowMs = 1_800_000_000_000;
  const repository = new PostgresRewardFundingRepository(pool as unknown as SqlPool);
  const created = attempt({ quizId, creatorId, idempotencyKey: "verify-key-123456", nowMs });
  try {
    await pool.query(
      `INSERT INTO quizzes (id,status,challenge_type,creator_id,reward_challenge,title)
       VALUES ($1,'APPROVED','REWARD',$2,$3::jsonb,'Verified funding integration')`,
      [quizId, creatorId, JSON.stringify({ status: "AWAITING_FUNDING", fundingStatus: "PENDING", amountMinor: 500_000, currency: "NGN" })],
    );
    await repository.reserveCheckout({
      attempt: created,
      idempotencyKeyHash: createHash("sha256").update(`${creatorId}:${quizId}:verify-key-123456`).digest("hex"),
    });
    await repository.completeCheckout({
      quizId, creatorId, attemptId: created.id,
      checkoutUrl: "https://checkout.example.test/session/verify",
      providerReference: "provider-order-verify-123",
      nowMs: nowMs + 1,
    });

    const verified = await repository.verifyFunding({
      quizId, creatorId, attemptId: created.id, nowMs: nowMs + 2,
      lookup: {
        merchantReference: created.merchantReference,
        providerReference: "provider-transaction-verify-123",
        status: "PAID", amountMinor: 500_000, currency: "NGN",
      },
    });
    assert.equal(verified.status, "VERIFIED");
    assert.equal(verified.verifiedAtMs, nowMs + 2);

    const duplicate = await repository.verifyFunding({
      quizId, creatorId, attemptId: created.id, nowMs: nowMs + 3,
      lookup: {
        merchantReference: created.merchantReference,
        providerReference: "provider-transaction-verify-123",
        status: "PAID", amountMinor: 500_000, currency: "NGN",
      },
    });
    assert.equal(duplicate.status, "VERIFIED");
    assert.equal(duplicate.verifiedAtMs, nowMs + 2);

    const state = await pool.query(
      "SELECT q.status AS quiz_status,q.reward_challenge->>'fundingStatus' AS funding_status,f.status AS ledger_status,a.status AS attempt_status FROM quizzes q JOIN reward_funding f ON f.quiz_id=q.id JOIN reward_funding_attempts a ON a.id=f.current_attempt_id WHERE q.id=$1",
      [quizId],
    );
    assert.deepEqual(state.rows[0], {
      quiz_status: "PUBLISHED", funding_status: "VERIFIED",
      ledger_status: "VERIFIED", attempt_status: "VERIFIED",
    });
  } finally {
    await pool.query("DELETE FROM reward_funding_idempotency WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM reward_funding WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM reward_funding_attempts WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM quizzes WHERE id=$1", [quizId]);
    await pool.end();
  }
});

test("PostgreSQL reward funding sends provider identity mismatches to reconciliation", { skip: !databaseUrl }, async () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 8 });
  const suffix = randomUUID().replace(/-/g, "");
  const quizId = `reward-mismatch-${suffix}`;
  const creatorId = `reward-creator-${suffix}`;
  const nowMs = 1_800_000_000_000;
  const repository = new PostgresRewardFundingRepository(pool as unknown as SqlPool);
  const created = attempt({ quizId, creatorId, idempotencyKey: "mismatch-key-123456", nowMs });
  try {
    await pool.query(
      `INSERT INTO quizzes (id,status,challenge_type,creator_id,reward_challenge,title)
       VALUES ($1,'APPROVED','REWARD',$2,$3::jsonb,'Mismatched funding integration')`,
      [quizId, creatorId, JSON.stringify({ status: "AWAITING_FUNDING", fundingStatus: "PENDING", amountMinor: 500_000, currency: "NGN" })],
    );
    await repository.reserveCheckout({
      attempt: created,
      idempotencyKeyHash: createHash("sha256").update(`${creatorId}:${quizId}:mismatch-key-123456`).digest("hex"),
    });
    await repository.completeCheckout({
      quizId, creatorId, attemptId: created.id,
      checkoutUrl: "https://checkout.example.test/session/mismatch",
      providerReference: "provider-order-mismatch-123",
      nowMs: nowMs + 1,
    });

    const result = await repository.verifyFunding({
      quizId, creatorId, attemptId: created.id, nowMs: nowMs + 2,
      lookup: {
        merchantReference: "different-merchant-reference",
        providerReference: "provider-transaction-mismatch-123",
        status: "PAID", amountMinor: 500_000, currency: "NGN",
      },
    });
    assert.equal(result.status, "RECONCILIATION_REQUIRED");
    const state = await pool.query(
      "SELECT q.reward_challenge->>'fundingStatus' AS funding_status,f.status AS ledger_status,a.status AS attempt_status FROM quizzes q JOIN reward_funding f ON f.quiz_id=q.id JOIN reward_funding_attempts a ON a.id=f.current_attempt_id WHERE q.id=$1",
      [quizId],
    );
    assert.deepEqual(state.rows[0], {
      funding_status: "RECONCILIATION_REQUIRED",
      ledger_status: "RECONCILIATION_REQUIRED",
      attempt_status: "RECONCILIATION_REQUIRED",
    });
  } finally {
    await pool.query("DELETE FROM reward_funding_idempotency WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM reward_funding WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM reward_funding_attempts WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM quizzes WHERE id=$1", [quizId]);
    await pool.end();
  }
});

test("PostgreSQL reward funding verifies exact provider identity atomically and is idempotent", { skip: !databaseUrl }, async () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 8 });
  const suffix = randomUUID().replace(/-/g, "");
  const quizId = `reward-verify-${suffix}`;
  const creatorId = `reward-creator-${suffix}`;
  const nowMs = 1_800_000_000_000;
  const repository = new PostgresRewardFundingRepository(pool as unknown as SqlPool);
  const created = attempt({ quizId, creatorId, idempotencyKey: "verify-key-123456", nowMs });
  try {
    await pool.query(
      `INSERT INTO quizzes (id,status,challenge_type,creator_id,reward_challenge,title)
       VALUES ($1,'APPROVED','REWARD',$2,$3::jsonb,'Verified funding integration')`,
      [quizId, creatorId, JSON.stringify({ status: "AWAITING_FUNDING", fundingStatus: "PENDING", amountMinor: 500_000, currency: "NGN" })],
    );
    await repository.reserveCheckout({
      attempt: created,
      idempotencyKeyHash: createHash("sha256").update(`${creatorId}:${quizId}:verify-key-123456`).digest("hex"),
    });
    await repository.completeCheckout({
      quizId, creatorId, attemptId: created.id,
      checkoutUrl: "https://checkout.example.test/session/verify",
      providerReference: "provider-order-verify-123",
      nowMs: nowMs + 1,
    });
    const lookup = {
      merchantReference: created.merchantReference,
      providerReference: "provider-transaction-verify-123",
      status: "PAID" as const, amountMinor: 500_000, currency: "NGN",
    };
    const verified = await repository.verifyFunding({ quizId, creatorId, attemptId: created.id, lookup, nowMs: nowMs + 2 });
    assert.equal(verified.status, "VERIFIED");
    assert.equal(verified.verifiedAtMs, nowMs + 2);
    const duplicate = await repository.verifyFunding({ quizId, creatorId, attemptId: created.id, lookup, nowMs: nowMs + 3 });
    assert.equal(duplicate.status, "VERIFIED");
    assert.equal(duplicate.verifiedAtMs, nowMs + 2);
    const state = await pool.query(
      "SELECT q.status AS quiz_status,q.reward_challenge->>'fundingStatus' AS funding_status,f.status AS ledger_status,a.status AS attempt_status FROM quizzes q JOIN reward_funding f ON f.quiz_id=q.id JOIN reward_funding_attempts a ON a.id=f.current_attempt_id WHERE q.id=$1",
      [quizId],
    );
    assert.deepEqual(state.rows[0], {
      quiz_status: "PUBLISHED", funding_status: "VERIFIED",
      ledger_status: "VERIFIED", attempt_status: "VERIFIED",
    });
  } finally {
    await pool.query("DELETE FROM reward_funding_idempotency WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM reward_funding WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM reward_funding_attempts WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM quizzes WHERE id=$1", [quizId]);
    await pool.end();
  }
});

test("PostgreSQL reward funding quarantines merchant-reference and amount mismatches", { skip: !databaseUrl }, async () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 8 });
  const suffix = randomUUID().replace(/-/g, "");
  const quizId = `reward-mismatch-${suffix}`;
  const creatorId = `reward-creator-${suffix}`;
  const nowMs = 1_800_000_000_000;
  const repository = new PostgresRewardFundingRepository(pool as unknown as SqlPool);
  const created = attempt({ quizId, creatorId, idempotencyKey: "mismatch-key-123456", nowMs });
  try {
    await pool.query(
      `INSERT INTO quizzes (id,status,challenge_type,creator_id,reward_challenge,title)
       VALUES ($1,'APPROVED','REWARD',$2,$3::jsonb,'Mismatched funding integration')`,
      [quizId, creatorId, JSON.stringify({ status: "AWAITING_FUNDING", fundingStatus: "PENDING", amountMinor: 500_000, currency: "NGN" })],
    );
    await repository.reserveCheckout({
      attempt: created,
      idempotencyKeyHash: createHash("sha256").update(`${creatorId}:${quizId}:mismatch-key-123456`).digest("hex"),
    });
    await repository.completeCheckout({
      quizId, creatorId, attemptId: created.id,
      checkoutUrl: "https://checkout.example.test/session/mismatch",
      providerReference: "provider-order-mismatch-123",
      nowMs: nowMs + 1,
    });
    const mismatch = await repository.verifyFunding({
      quizId, creatorId, attemptId: created.id, nowMs: nowMs + 2,
      lookup: {
        merchantReference: "different-merchant-reference",
        providerReference: "provider-transaction-mismatch-123",
        status: "PAID", amountMinor: 499_999, currency: "NGN",
      },
    });
    assert.equal(mismatch.status, "RECONCILIATION_REQUIRED");
    const state = await pool.query(
      "SELECT q.reward_challenge->>'fundingStatus' AS funding_status,f.status AS ledger_status,a.status AS attempt_status FROM quizzes q JOIN reward_funding f ON f.quiz_id=q.id JOIN reward_funding_attempts a ON a.id=f.current_attempt_id WHERE q.id=$1",
      [quizId],
    );
    assert.deepEqual(state.rows[0], {
      funding_status: "RECONCILIATION_REQUIRED",
      ledger_status: "RECONCILIATION_REQUIRED",
      attempt_status: "RECONCILIATION_REQUIRED",
    });
    await assert.rejects(
      () => repository.reserveCheckout({
        attempt: attempt({ quizId, creatorId, idempotencyKey: "blocked-key-123456", nowMs: nowMs + 3 }),
        idempotencyKeyHash: createHash("sha256").update(`${creatorId}:${quizId}:blocked-key-123456`).digest("hex"),
      }),
      (error: unknown) => Boolean(error && typeof error === "object" && "code" in error
        && error.code === "FUNDING_RECONCILIATION_REQUIRED"),
    );
  } finally {
    await pool.query("DELETE FROM reward_funding_idempotency WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM reward_funding WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM reward_funding_attempts WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM quizzes WHERE id=$1", [quizId]);
    await pool.end();
  }
});
