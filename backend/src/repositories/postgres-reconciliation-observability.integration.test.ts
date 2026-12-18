import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import type { SqlPool } from "./postgres-learning-progress.repository.js";
import { PostgresReconciliationObservabilityRepository } from "./postgres-reconciliation-observability.repository.js";

const databaseUrl = process.env.QUIZARE_TEST_DATABASE_URL;

test("PostgreSQL reconciliation observability records bounded runs and exposes aggregate-only backlog", { skip: !databaseUrl }, async () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 4 });
  const suffix = randomUUID().replace(/-/g, "");
  const quizId = `ops-quiz-${suffix}`;
  const runId = `ops-run-${suffix}`;
  const attemptId = `ops-funding-${suffix}`;
  const nowMs = 1_800_000_000_000;
  const repository = new PostgresReconciliationObservabilityRepository(pool as unknown as SqlPool);
  try {
    for (const name of ["0004_quiz_attempts.sql","0005_results_publication.sql","0010_reward_funding_checkout.sql","0013_attempt_and_reward_settlement_ledgers.sql"]) {
      await pool.query(await readFile(new URL(`../../migrations/${name}`, import.meta.url), "utf8"));
    }
    const leaseConstraint = await pool.query(
      "SELECT 1 FROM pg_constraint WHERE conname='reward_funding_reconciliation_claim_pair_check' AND conrelid='reward_funding_attempts'::regclass",
    );
    if (leaseConstraint.rows.length === 0) {
      await pool.query(await readFile(new URL("../../migrations/0011_reward_funding_reconciliation_leases.sql", import.meta.url), "utf8"));
    }
    await pool.query("INSERT INTO quizzes (id,status,challenge_type,reward_challenge) VALUES ($1,'APPROVED','REWARD','{}'::jsonb)",[quizId]);
    await pool.query(
      `INSERT INTO reward_funding_attempts
       (id,quiz_id,creator_id,provider,merchant_reference,provider_reference,idempotency_key,amount_minor,currency,status,created_at_ms,updated_at_ms,reconciliation_claim_token,reconciliation_claim_expires_at_ms)
       VALUES ($1,$2,'creator','TRANSACTPAY',$3,NULL,'ops-key',50000,'NGN','AWAITING_PAYMENT',$4,$4,'expired-worker',$5)`,
      [attemptId,quizId,`ops-merchant-${suffix}`,nowMs,nowMs-1],
    );
    await pool.query(
      `INSERT INTO reward_funding (quiz_id,creator_id,provider,amount_minor,currency,status,current_attempt_id)
       VALUES ($1,'creator','TRANSACTPAY',50000,'NGN','PENDING',$2)`,
      [quizId,attemptId],
    );
    await repository.startRun({id:runId,subsystem:"ALL",startedAtMs:nowMs});
    await repository.completeRun({
      id:runId,completedAtMs:nowMs+10,
      outcome:{scannedCount:3,verifiedCount:1,failedCount:0,deferredCount:1,expiredLeaseCount:1},
    });
    const snapshot=await repository.snapshot({nowMs:nowMs+20,sinceMs:nowMs,runLimit:5});
    assert.equal(snapshot.fundingPending,1);
    assert.equal(snapshot.fundingExpiredLeases,1);
    assert.equal(snapshot.latestRuns[0]?.id,runId);
    assert.equal(snapshot.latestRuns[0]?.outcome.deferredCount,1);
    await assert.rejects(()=>repository.completeRun({
      id:runId,completedAtMs:nowMs+30,
      outcome:{scannedCount:1,verifiedCount:1,failedCount:0,deferredCount:0,expiredLeaseCount:0},
    }));
  } finally {
    await pool.query("DELETE FROM reward_reconciliation_runs WHERE id=$1",[runId]);
    await pool.query("DELETE FROM reward_funding WHERE quiz_id=$1",[quizId]);
    await pool.query("DELETE FROM reward_funding_attempts WHERE quiz_id=$1",[quizId]);
    await pool.query("DELETE FROM quizzes WHERE id=$1",[quizId]);
    await pool.end();
  }
});
