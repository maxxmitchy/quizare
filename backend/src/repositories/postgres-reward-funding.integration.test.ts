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

test("PostgreSQL reward funding keeps pending attempts current and ignores stale provider outcomes", { skip: !databaseUrl }, async () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 8 });
  const suffix = randomUUID().replace(/-/g, "");
  const quizId = `reward-late-${suffix}`;
  const creatorId = `reward-creator-${suffix}`;
  const nowMs = 1_800_000_000_000;
  const repository = new PostgresRewardFundingRepository(pool as unknown as SqlPool);
  const first = attempt({ quizId, creatorId, idempotencyKey: "late-first-key-123", nowMs });
  const second = attempt({ quizId, creatorId, idempotencyKey: "late-second-key-123", nowMs: nowMs + 10 });
  try {
    await pool.query(
      `INSERT INTO quizzes (id,status,challenge_type,creator_id,reward_challenge,title)
       VALUES ($1,'APPROVED','REWARD',$2,$3::jsonb,'Late response integration')`,
      [quizId, creatorId, JSON.stringify({ status: "AWAITING_FUNDING", fundingStatus: "PENDING", amountMinor: 500_000, currency: "NGN", startTimeMs: nowMs + 86_400_000, registrationDeadlineMs: nowMs + 43_200_000 })],
    );
    await repository.reserveCheckout({
      attempt: first,
      idempotencyKeyHash: createHash("sha256").update(`${creatorId}:${quizId}:late-first-key-123`).digest("hex"),
    });
    await repository.completeCheckout({
      quizId, creatorId, attemptId: first.id,
      checkoutUrl: "https://checkout.example.test/session/late-first",
      providerReference: "provider-order-late-first",
      nowMs: nowMs + 1,
    });
    const failed = await repository.verifyFunding({
      quizId, creatorId, attemptId: first.id, nowMs: nowMs + 2,
      lookup: {
        merchantReference: first.merchantReference,
        providerReference: "provider-transaction-late-first",
        status: "FAILED", amountMinor: 500_000, currency: "NGN",
      },
    });
    assert.equal(failed.status, "FAILED");

    await repository.reserveCheckout({
      attempt: second,
      idempotencyKeyHash: createHash("sha256").update(`${creatorId}:${quizId}:late-second-key-123`).digest("hex"),
    });
    await repository.completeCheckout({
      quizId, creatorId, attemptId: second.id,
      checkoutUrl: "https://checkout.example.test/session/late-second",
      providerReference: "provider-order-late-second",
      nowMs: nowMs + 11,
    });

    // A late paid response for the first attempt cannot replace the second attempt.
    const stale = await repository.verifyFunding({
      quizId, creatorId, attemptId: first.id, nowMs: nowMs + 12,
      lookup: {
        merchantReference: first.merchantReference,
        providerReference: "provider-transaction-late-first",
        status: "PAID", amountMinor: 500_000, currency: "NGN",
      },
    });
    assert.equal(stale.status, "FAILED");
    const current = await pool.query(
      "SELECT current_attempt_id,status FROM reward_funding WHERE quiz_id=$1",
      [quizId],
    );
    assert.equal(current.rows[0]?.current_attempt_id, second.id);
    assert.equal(current.rows[0]?.status, "PENDING");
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
      [quizId, creatorId, JSON.stringify({
        status: "AWAITING_FUNDING", fundingStatus: "PENDING", amountMinor: 500_000, currency: "NGN",
        startTimeMs: nowMs + 86_400_000, registrationDeadlineMs: nowMs + 43_200_000,
      })],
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

    const duplicateResults = await Promise.all([1, 2, 3].map(() => repository.verifyFunding({
      quizId, creatorId, attemptId: created.id, nowMs: nowMs + 3,
      lookup: {
        merchantReference: created.merchantReference,
        providerReference: "provider-transaction-verify-123",
        status: "PAID", amountMinor: 500_000, currency: "NGN",
      },
    })));
    for (const duplicate of duplicateResults) {
      assert.equal(duplicate.status, "VERIFIED");
      assert.equal(duplicate.verifiedAtMs, nowMs + 2);
    }

    const state = await pool.query(
      "SELECT q.status AS quiz_status,q.reward_challenge->>'fundingStatus' AS funding_status,f.status AS ledger_status,a.status AS attempt_status FROM quizzes q JOIN reward_funding f ON f.quiz_id=q.id JOIN reward_funding_attempts a ON a.id=f.current_attempt_id WHERE q.id=$1",
      [quizId],
    );
    assert.deepEqual(state.rows[0], {
      quiz_status: "REGISTRATION_OPEN", funding_status: "VERIFIED",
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

test("PostgreSQL reconciliation scan returns only current unresolved reward attempts", { skip: !databaseUrl }, async () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 8 });
  const suffix = randomUUID().replace(/-/g, "");
  const quizId = `reward-reconcile-${suffix}`;
  const creatorId = `reward-creator-${suffix}`;
  const nowMs = 1_800_000_000_000;
  const repository = new PostgresRewardFundingRepository(pool as unknown as SqlPool);
  const first = attempt({ quizId, creatorId, idempotencyKey: "reconcile-first-123", nowMs });
  try {
    await pool.query(
      `INSERT INTO quizzes (id,status,challenge_type,creator_id,reward_challenge,title)
       VALUES ($1,'APPROVED','REWARD',$2,$3::jsonb,'Reconciliation candidate integration')`,
      [quizId, creatorId, JSON.stringify({
        status: "AWAITING_FUNDING", fundingStatus: "PENDING",
        amountMinor: 500_000, currency: "NGN",
      })],
    );
    await repository.reserveCheckout({
      attempt: first,
      idempotencyKeyHash: createHash("sha256").update(`${creatorId}:${quizId}:reconcile-first-123`).digest("hex"),
    });
    await repository.completeCheckout({
      quizId, creatorId, attemptId: first.id,
      checkoutUrl: "https://checkout.example.test/session/reconcile-first",
      providerReference: "provider-order-reconcile-first",
      nowMs: nowMs + 1,
    });
    await repository.markCheckoutOutcomeUnknown({ quizId, creatorId, attemptId: first.id, nowMs: nowMs + 2 });

    const candidates = await repository.listReconciliationCandidates(10);
    assert.equal(candidates.length, 1);
    assert.equal(candidates[0]?.id, first.id);
    assert.equal(candidates[0]?.status, "RECONCILIATION_REQUIRED");
    await assert.rejects(() => repository.listReconciliationCandidates(101), {
      code: "INVALID_RECONCILIATION_LIMIT",
    });
  } finally {
    await pool.query("DELETE FROM reward_funding_idempotency WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM reward_funding WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM reward_funding_attempts WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM quizzes WHERE id=$1", [quizId]);
    await pool.end();
  }
});


test("PostgreSQL reconciliation claims prevent concurrent workers from taking the same attempt", { skip: !databaseUrl }, async () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 8 });
  const suffix = randomUUID().replace(/-/g, "");
  const quizId = `reward-claim-${suffix}`;
  const creatorId = `reward-creator-${suffix}`;
  const nowMs = 1_800_000_000_000;
  const repository = new PostgresRewardFundingRepository(pool as unknown as SqlPool);
  const candidate = attempt({ quizId, creatorId, idempotencyKey: "claim-candidate-123", nowMs });
  const firstToken = randomUUID();
  const secondToken = randomUUID();
  try {
    await pool.query(
      `INSERT INTO quizzes (id,status,challenge_type,creator_id,reward_challenge,title)
       VALUES ($1,'APPROVED','REWARD',$2,$3::jsonb,'Reconciliation lease integration')`,
      [quizId, creatorId, JSON.stringify({
        status: "AWAITING_FUNDING", fundingStatus: "PENDING",
        amountMinor: 500_000, currency: "NGN",
      })],
    );
    await repository.reserveCheckout({
      attempt: candidate,
      idempotencyKeyHash: createHash("sha256").update(`${creatorId}:${quizId}:claim-candidate-123`).digest("hex"),
    });
    await repository.completeCheckout({
      quizId, creatorId, attemptId: candidate.id,
      checkoutUrl: "https://checkout.example.test/session/claim-candidate",
      providerReference: "provider-order-claim-candidate",
      nowMs: nowMs + 1,
    });
    await repository.markCheckoutOutcomeUnknown({ quizId, creatorId, attemptId: candidate.id, nowMs: nowMs + 2 });

    const [first, second] = await Promise.all([
      repository.claimReconciliationCandidates({
        limit: 10, claimToken: firstToken, nowMs: nowMs + 3, leaseDurationMs: 60_000,
      }),
      repository.claimReconciliationCandidates({
        limit: 10, claimToken: secondToken, nowMs: nowMs + 3, leaseDurationMs: 60_000,
      }),
    ]);
    assert.equal(first.length + second.length, 1);
    assert.equal([...first, ...second][0]?.id, candidate.id);

    const healthWhileClaimed = await repository.getReconciliationHealth(nowMs + 4);
    assert.deepEqual(healthWhileClaimed, {
      sampledAtMs: nowMs + 4, pendingCount: 1, claimableCount: 0,
      activeLeaseCount: 1, expiredLeaseCount: 0, oldestPendingUpdatedAtMs: nowMs + 2,
    });

    const winner = first.length ? firstToken : secondToken;
    const loser = first.length ? secondToken : firstToken;
    await repository.releaseReconciliationClaim(candidate.id, loser);
    const stillClaimed = await repository.claimReconciliationCandidates({
      limit: 10, claimToken: loser, nowMs: nowMs + 4, leaseDurationMs: 60_000,
    });
    assert.equal(stillClaimed.length, 0);

    await repository.releaseReconciliationClaim(candidate.id, winner);
    const afterRelease = await repository.claimReconciliationCandidates({
      limit: 10, claimToken: loser, nowMs: nowMs + 5, leaseDurationMs: 60_000,
    });
    assert.equal(afterRelease.length, 1);
    assert.equal(afterRelease[0]?.id, candidate.id);

    const healthAfterExpiry = await repository.getReconciliationHealth(nowMs + 60_005);
    assert.deepEqual(healthAfterExpiry, {
      sampledAtMs: nowMs + 60_005, pendingCount: 1, claimableCount: 1,
      activeLeaseCount: 0, expiredLeaseCount: 1, oldestPendingUpdatedAtMs: nowMs + 2,
    });

    // The health snapshot above observes the expired lease before recovery.
    // Claiming it again below must create a fresh active lease.
    const afterExpiry = await repository.claimReconciliationCandidates({
      limit: 10, claimToken: firstToken, nowMs: nowMs + 60_005, leaseDurationMs: 60_000,
    });
    assert.equal(afterExpiry.length, 1);
    assert.equal(afterExpiry[0]?.id, candidate.id);
    const healthAfterReclaim = await repository.getReconciliationHealth(nowMs + 60_006);
    assert.deepEqual(healthAfterReclaim, {
      sampledAtMs: nowMs + 60_006, pendingCount: 1, claimableCount: 0,
      activeLeaseCount: 1, expiredLeaseCount: 0, oldestPendingUpdatedAtMs: nowMs + 2,
    });
  } finally {
    await pool.query("DELETE FROM reward_funding_idempotency WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM reward_funding WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM reward_funding_attempts WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM quizzes WHERE id=$1", [quizId]);
    await pool.end();
  }
});
