import type { SqlPool } from "./postgres-learning-progress.repository.js";
import type {
  ReconciliationObservabilityRepository, ReconciliationOperationalSnapshot,
  ReconciliationRunOutcome, ReconciliationSubsystem,
} from "./reconciliation-observability.repository.js";

const reject = (message: string, code: string, status = 409) =>
  Object.assign(new Error(message), { code, status });
const validCount = (value: number) => Number.isSafeInteger(value) && value >= 0;
const validId = (value: string) => /^[A-Za-z0-9_-]{1,100}$/.test(value);
const normalizeOutcome = (value: ReconciliationRunOutcome) => {
  if (![value.scannedCount,value.verifiedCount,value.failedCount,value.deferredCount,value.expiredLeaseCount].every(validCount)
    || value.verifiedCount + value.failedCount + value.deferredCount > value.scannedCount) {
    throw reject("Reconciliation run counters are inconsistent.", "INVALID_RECONCILIATION_COUNTERS", 400);
  }
  return value;
};

export class PostgresReconciliationObservabilityRepository implements ReconciliationObservabilityRepository {
  constructor(private readonly pool: SqlPool) {}

  async startRun(input: { id: string; subsystem: ReconciliationSubsystem; startedAtMs: number }): Promise<void> {
    if (!validId(input.id) || !["FUNDING","PAYOUT","REFUND","ALL"].includes(input.subsystem)
      || !Number.isSafeInteger(input.startedAtMs) || input.startedAtMs < 1) {
      throw reject("Reconciliation run identity is invalid.", "INVALID_RECONCILIATION_RUN", 400);
    }
    await this.pool.query(
      `INSERT INTO reward_reconciliation_runs (id,subsystem,started_at_ms,status)
       VALUES ($1,$2,$3,'RUNNING') ON CONFLICT (id) DO NOTHING`,
      [input.id,input.subsystem,input.startedAtMs],
    );
    const current = await this.pool.query<{ subsystem: string; started_at_ms: number | string; status: string }>(
      "SELECT subsystem,started_at_ms,status FROM reward_reconciliation_runs WHERE id=$1",[input.id],
    );
    const row = current.rows[0];
    if (!row || row.subsystem !== input.subsystem || Number(row.started_at_ms) !== input.startedAtMs) {
      throw reject("Reconciliation run ID is already bound to another run.", "RECONCILIATION_RUN_CONFLICT");
    }
  }

  completeRun(input: { id: string; completedAtMs: number; outcome: ReconciliationRunOutcome }): Promise<void> {
    return this.finishRun(input.id,input.completedAtMs,input.outcome,"COMPLETED");
  }
  failRun(input: { id: string; completedAtMs: number; outcome: ReconciliationRunOutcome }): Promise<void> {
    return this.finishRun(input.id,input.completedAtMs,input.outcome,"FAILED");
  }

  private async finishRun(id: string, completedAtMs: number, raw: ReconciliationRunOutcome, status: "COMPLETED" | "FAILED") {
    const outcome = normalizeOutcome(raw);
    if (!validId(id) || !Number.isSafeInteger(completedAtMs) || completedAtMs < 1) {
      throw reject("Reconciliation completion is invalid.", "INVALID_RECONCILIATION_COMPLETION", 400);
    }
    const result = await this.pool.query(
      `UPDATE reward_reconciliation_runs SET status=$2,completed_at_ms=$3,
        scanned_count=$4,verified_count=$5,failed_count=$6,deferred_count=$7,expired_lease_count=$8
       WHERE id=$1 AND status='RUNNING' AND started_at_ms <= $3`,
      [id,status,completedAtMs,outcome.scannedCount,outcome.verifiedCount,outcome.failedCount,
        outcome.deferredCount,outcome.expiredLeaseCount],
    );
    if (result.rowCount !== 1) throw reject("Reconciliation run is not running or completion is stale.", "RECONCILIATION_RUN_NOT_ACTIVE");
  }

  async snapshot(input: { nowMs: number; sinceMs: number; runLimit?: number }): Promise<ReconciliationOperationalSnapshot> {
    const limit = input.runLimit ?? 10;
    if (!Number.isSafeInteger(input.nowMs) || input.nowMs < 1 || !Number.isSafeInteger(input.sinceMs)
      || input.sinceMs < 1 || input.sinceMs > input.nowMs || !Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
      throw reject("Reconciliation snapshot window is invalid.", "INVALID_RECONCILIATION_WINDOW", 400);
    }
    const aggregate = await this.pool.query<Record<string, number | string>>(
      `SELECT
        (SELECT COUNT(*) FROM quiz_attempts a LEFT JOIN quiz_results r ON r.attempt_id=a.id
          WHERE a.status='SUBMITTED' AND r.attempt_id IS NULL) AS attempts_pending_finalization,
        (SELECT COUNT(*) FROM reward_funding f JOIN reward_funding_attempts a
          ON a.quiz_id=f.quiz_id AND a.id=f.current_attempt_id
          WHERE f.status='PENDING' AND a.status IN ('AWAITING_PAYMENT','RECONCILIATION_REQUIRED')) AS funding_pending,
        (SELECT COUNT(*) FROM reward_funding f JOIN reward_funding_attempts a
          ON a.quiz_id=f.quiz_id AND a.id=f.current_attempt_id WHERE f.status='RECONCILIATION_REQUIRED') AS funding_reconciliation,
        (SELECT COUNT(*) FROM reward_funding_attempts WHERE status IN ('AWAITING_PAYMENT','RECONCILIATION_REQUIRED')
          AND reconciliation_claim_expires_at_ms IS NOT NULL AND reconciliation_claim_expires_at_ms <= $1) AS funding_expired_leases,
        (SELECT COUNT(*) FROM reward_payouts WHERE status IN ('PENDING','PROCESSING')) AS payout_pending,
        (SELECT COUNT(*) FROM reward_payouts WHERE status='RECONCILIATION_REQUIRED') AS payout_reconciliation,
        (SELECT COUNT(*) FROM reward_payout_attempts WHERE status='UNKNOWN') AS payout_unknown,
        (SELECT COUNT(*) FROM reward_refunds WHERE status IN ('PENDING','PROCESSING')) AS refund_pending,
        (SELECT COUNT(*) FROM reward_refunds WHERE status='RECONCILIATION_REQUIRED') AS refund_reconciliation,
        (SELECT COUNT(*) FROM reward_refund_attempts WHERE status='UNKNOWN') AS refund_unknown,
        (SELECT COUNT(*) FROM reward_financial_events WHERE occurred_at_ms >= $2
          AND to_status='RECONCILIATION_REQUIRED') AS deferred_events`,
      [input.nowMs,input.sinceMs],
    );
    const row = aggregate.rows[0];
    if (!row) throw new Error("Reconciliation operational aggregate returned no row.");
    const runs = await this.pool.query<{
      id: string; subsystem: ReconciliationSubsystem; status: "RUNNING"|"COMPLETED"|"FAILED";
      started_at_ms: number|string; completed_at_ms: number|string|null;
      scanned_count: number|string; verified_count: number|string; failed_count: number|string;
      deferred_count: number|string; expired_lease_count: number|string;
    }>(
      `SELECT id,subsystem,status,started_at_ms,completed_at_ms,scanned_count,verified_count,
        failed_count,deferred_count,expired_lease_count
       FROM reward_reconciliation_runs ORDER BY started_at_ms DESC,id DESC LIMIT $1`,[limit],
    );
    const n=(key:string)=>Number(row[key] ?? 0);
    return {
      sampledAtMs: input.nowMs,
      attemptsPendingFinalization:n("attempts_pending_finalization"),
      fundingPending:n("funding_pending"), fundingReconciliationRequired:n("funding_reconciliation"),
      fundingExpiredLeases:n("funding_expired_leases"),
      payoutPending:n("payout_pending"), payoutReconciliationRequired:n("payout_reconciliation"),
      payoutUnknownAttempts:n("payout_unknown"),
      refundPending:n("refund_pending"), refundReconciliationRequired:n("refund_reconciliation"),
      refundUnknownAttempts:n("refund_unknown"), deferredEventsSinceWindow:n("deferred_events"),
      latestRuns:runs.rows.map((item)=>({
        id:item.id,subsystem:item.subsystem,status:item.status,startedAtMs:Number(item.started_at_ms),
        completedAtMs:item.completed_at_ms===null?null:Number(item.completed_at_ms),
        outcome:{scannedCount:Number(item.scanned_count),verifiedCount:Number(item.verified_count),
          failedCount:Number(item.failed_count),deferredCount:Number(item.deferred_count),
          expiredLeaseCount:Number(item.expired_lease_count)},
      })),
    };
  }
}
