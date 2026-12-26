import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import type { SqlPool } from "./postgres-learning-progress.repository.js";
import { PostgresAttemptResultFinalizationRepository } from "./postgres-attempt-result-finalization.repository.js";
import { PostgresRewardSettlementRepository } from "./postgres-reward-settlement.repository.js";

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

type QueryLog = Array<{ sql: string; params: unknown[] }>;
type QueryHandler = (sql: string, params: unknown[]) => { rows: unknown[]; rowCount?: number };

function createMockPool(handler: QueryHandler): { pool: SqlPool; queries: QueryLog } {
  const queries: QueryLog = [];
  const run = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
    queries.push({ sql, params });
    const result = handler(sql, params);
    return {
      rows: result.rows as T[],
      rowCount: result.rowCount ?? result.rows.length,
    };
  };
  const pool: SqlPool = {
    query: run,
    connect: async () => ({
      query: run,
      release: () => undefined,
    }),
  };
  return { pool, queries };
}

test("PostgreSQL attempt finalization strictly rejects administrator preview attempts before any official writes", async () => {
  const { pool, queries } = createMockPool((sql) => {
    if (sql.includes("FROM quiz_attempts WHERE id=$1 FOR UPDATE")) {
      return {
        rows: [{
          id: "preview-attempt-1",
          quiz_id: "quiz-1",
          user_id: "admin-1",
          status: "SUBMITTED",
          question_order: ["q1"],
          completed_at_ms: 1_800_000_010_000,
          focus_loss_count: 0,
          reward_accepted_ordinal: null,
          reward_accepted_at_ms: null,
          is_admin_preview: true,
          result_finalized_at_ms: null,
        }],
      };
    }
    return { rows: [] };
  });

  const repo = new PostgresAttemptResultFinalizationRepository(pool);
  await assert.rejects(
    () => repo.finalize({
      attemptId: "preview-attempt-1",
      userId: "admin-1",
      userName: "Admin User",
      handle: "admin",
      finalizedAtMs: 1_800_000_020_000,
    }),
    (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && error.code === "ADMIN_PREVIEW_ISOLATED"),
  );

  const mutatingQueries = queries.filter((entry) => /^\s*(INSERT|UPDATE|DELETE)/i.test(entry.sql));
  assert.equal(mutatingQueries.length, 0, "Admin preview rejection must not write to any official table.");
  assert.ok(queries.some((entry) => entry.sql === "ROLLBACK"));
});

test("PostgreSQL attempt finalization atomically awards first perfect Admin Instant Competition winner and handles racing losers", async () => {
  let winnerRow: Record<string, unknown> | null = null;
  let quizzesWonUpdates = 0;
  let quizFinalizedUpdates = 0;

  const createPoolForAttempt = (attemptId: string, userId: string, completedAtMs: number) =>
    createMockPool((sql, params) => {
      if (sql.includes("FROM quiz_attempts WHERE id=$1 FOR UPDATE")) {
        return {
          rows: [{
            id: attemptId,
            quiz_id: "instant-quiz-1",
            user_id: userId,
            status: "SUBMITTED",
            question_order: ["q1", "q2"],
            completed_at_ms: completedAtMs,
            focus_loss_count: 0,
            reward_accepted_ordinal: null,
            reward_accepted_at_ms: null,
            is_admin_preview: false,
            result_finalized_at_ms: null,
          }],
        };
      }
      if (sql.includes("FROM quiz_results WHERE attempt_id=$1")) return { rows: [] };
      if (sql.includes("FROM quizzes WHERE id=$1 FOR UPDATE")) {
        return {
          rows: [{
            scoring_config: { pointsPerCorrect: 10, negativeMarking: 0 },
            challenge_type: "FREE",
            reward_challenge: {},
            creator_id: "admin-creator",
            status: "LIVE",
            start_time_ms: 1_800_000_000_000,
            end_time_ms: 1_800_003_600_000,
            duration_seconds: 120,
            competition_mode: "ADMIN_INSTANT_COMPETITION",
            instant_competition: {
              closingTimeMs: 1_800_003_600_000,
              zeroModeratorReviewAcknowledged: true,
              publishedAtMs: 1_799_999_000_000,
              publishedBy: "admin-creator",
            },
          }],
        };
      }
      if (sql.includes("FROM quiz_answers WHERE attempt_id=$1")) {
        return {
          rows: [
            { question_id: "q1", selected_option_index: 1, response_ms: 900, timed_out: false },
            { question_id: "q2", selected_option_index: 0, response_ms: 1100, timed_out: false },
          ],
        };
      }
      if (sql.includes("FROM quiz_answer_keys WHERE quiz_id=$1")) {
        return {
          rows: [
            { question_id: "q1", correct_option_index: 1 },
            { question_id: "q2", correct_option_index: 0 },
          ],
        };
      }
      if (sql.startsWith("UPDATE quiz_attempts SET result_finalized_at_ms=$2")) {
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes("INSERT INTO quiz_competition_winners")) {
        if (!winnerRow) {
          winnerRow = {
            quiz_id: params[0],
            attempt_id: params[1],
            user_id: params[2],
            user_name: params[3],
            handle: params[4],
            score: params[5],
            correct_count: params[6],
            total_questions: params[7],
            total_response_ms: params[8],
            accepted_at_ms: params[9],
            confirmed_at_ms: params[10],
          };
          return { rows: [winnerRow], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      }
      if (sql.includes("FROM quiz_competition_winners WHERE quiz_id=$1")) {
        return { rows: winnerRow ? [winnerRow] : [] };
      }
      if (sql.includes("SET status='RESULTS_FINALIZED'")) {
        quizFinalizedUpdates += 1;
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes("SET quizzes_won=quizzes_won+1")) {
        quizzesWonUpdates += 1;
        return { rows: [], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    });

  const first = new PostgresAttemptResultFinalizationRepository(
    createPoolForAttempt("attempt-a", "user-a", 1_800_000_010_000).pool,
  );
  const second = new PostgresAttemptResultFinalizationRepository(
    createPoolForAttempt("attempt-b", "user-b", 1_800_000_010_500).pool,
  );

  const firstResult = await first.finalize({
    attemptId: "attempt-a",
    userId: "user-a",
    userName: "First Winner",
    handle: "first-winner",
    finalizedAtMs: 1_800_000_011_000,
  });
  const secondResult = await second.finalize({
    attemptId: "attempt-b",
    userId: "user-b",
    userName: "Second Perfect",
    handle: "second-perfect",
    finalizedAtMs: 1_800_000_011_500,
  });

  assert.equal(firstResult.isInstantCompetitionWinner, true);
  assert.equal(firstResult.instantCompetitionWinner?.attemptId, "attempt-a");
  assert.equal(firstResult.instantCompetitionWinner?.userName, "First Winner");
  assert.equal(secondResult.isInstantCompetitionWinner, false);
  assert.equal(secondResult.instantCompetitionWinner?.attemptId, "attempt-a");
  assert.equal(quizFinalizedUpdates, 1);
  assert.equal(quizzesWonUpdates, 1);
});

test("PostgreSQL reward settlement enforces private beneficiary destination ownership and rejects raw account numbers", async () => {
  const { pool } = createMockPool((sql) => {
    if (sql.includes("FROM reward_payouts WHERE quiz_id=$1 FOR UPDATE")) {
      return {
        rows: [{
          winner_user_id: "winner-1",
          beneficiary_user_id: "winner-1",
          status: "PENDING",
        }],
      };
    }
    return { rows: [], rowCount: 1 };
  });

  const repo = new PostgresRewardSettlementRepository(pool);

  // Raw numeric bank account string must be rejected in favor of an opaque provider ref.
  await assert.rejects(
    () => repo.recordPrivateBeneficiaryDestination({
      quizId: "quiz-reward-1",
      beneficiaryUserId: "winner-1",
      provider: "TRANSACTPAY",
      providerRecipientRef: "0123456789",
      destinationFingerprintSha256: sha256("dest-1"),
      verifiedByAdminId: "admin-1",
      verifiedAtMs: 1_800_000_000_000,
    }),
    (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && error.code === "INVALID_PRIVATE_BENEFICIARY_DESTINATION"),
  );

  // Mismatched beneficiary must be rejected.
  await assert.rejects(
    () => repo.recordPrivateBeneficiaryDestination({
      quizId: "quiz-reward-1",
      beneficiaryUserId: "other-user",
      provider: "TRANSACTPAY",
      providerRecipientRef: "tp_rcpt_abc12345",
      destinationFingerprintSha256: sha256("dest-1"),
      verifiedByAdminId: "admin-1",
      verifiedAtMs: 1_800_000_000_000,
    }),
    (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && error.code === "BENEFICIARY_MISMATCH"),
  );

  const saved = await repo.recordPrivateBeneficiaryDestination({
    quizId: "quiz-reward-1",
    beneficiaryUserId: "winner-1",
    provider: "TRANSACTPAY",
    providerRecipientRef: "tp_rcpt_abc12345",
    destinationFingerprintSha256: sha256("dest-1"),
    verifiedByAdminId: "admin-1",
    verifiedAtMs: 1_800_000_000_000,
  });
  assert.equal(saved.quizId, "quiz-reward-1");
  assert.equal(saved.beneficiaryUserId, "winner-1");
});

test("PostgreSQL signed provider webhook ingestion fails closed on unverified signatures, deduplicates replays, and flags mismatches for reconciliation", async () => {
  const recordedWebhooks = new Map<string, { payload_sha256: string; disposition: "APPLIED" | "RECONCILIATION_REQUIRED" | "IGNORED" }>();
  let payoutStatus = "PROCESSING";
  let payoutAmountMinor = 250_000;
  let payoutProviderRef = "tp_ref_12345";

  const { pool } = createMockPool((sql, params) => {
    if (sql.includes("FROM reward_provider_webhooks WHERE event_id=$1")) {
      const found = recordedWebhooks.get(String(params[0]));
      return { rows: found ? [found] : [] };
    }
    if (sql.includes("FROM reward_payouts WHERE quiz_id=$1 FOR UPDATE")) {
      return {
        rows: [{
          status: payoutStatus,
          amount_minor: payoutAmountMinor,
          currency: "NGN",
          provider_reference: payoutProviderRef,
          current_attempt_id: "payout-attempt-1",
        }],
      };
    }
    if (sql.includes("UPDATE reward_payouts") && sql.includes("SET status='RECONCILIATION_REQUIRED'")) {
      payoutStatus = "RECONCILIATION_REQUIRED";
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes("UPDATE reward_payouts") && sql.includes("SET status=$2")) {
      payoutStatus = String(params[1]);
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes("INSERT INTO reward_provider_webhooks")) {
      recordedWebhooks.set(String(params[0]), {
        payload_sha256: String(params[9]),
        disposition: params[12] as "APPLIED" | "RECONCILIATION_REQUIRED" | "IGNORED",
      });
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 1 };
  });

  const repo = new PostgresRewardSettlementRepository(pool);
  const digest1 = sha256("webhook-event-1");

  // 1. Fail-closed on unverified signature
  await assert.rejects(
    () => repo.ingestVerifiedProviderWebhook({
      eventId: "wh_evt_0001",
      provider: "TRANSACTPAY",
      subsystem: "PAYOUT",
      quizId: "quiz-reward-1",
      attemptId: "payout-attempt-1",
      providerReference: "tp_ref_12345",
      eventType: "transfer.success",
      amountMinor: 250_000,
      currency: "NGN",
      signatureVerified: false,
      payloadSha256: digest1,
      occurredAtMs: 1_800_000_000_000,
      receivedAtMs: 1_800_000_001_000,
      targetStatus: "PAID",
    }),
    (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && error.code === "WEBHOOK_SIGNATURE_UNVERIFIED"),
  );

  // 2. Valid signed payout webhook applies transition
  const applied = await repo.ingestVerifiedProviderWebhook({
    eventId: "wh_evt_0001",
    provider: "TRANSACTPAY",
    subsystem: "PAYOUT",
    quizId: "quiz-reward-1",
    attemptId: "payout-attempt-1",
    providerReference: "tp_ref_12345",
    eventType: "transfer.success",
    amountMinor: 250_000,
    currency: "NGN",
    signatureVerified: true,
    payloadSha256: digest1,
    occurredAtMs: 1_800_000_000_000,
    receivedAtMs: 1_800_000_001_000,
    targetStatus: "PAID",
  });
  assert.equal(applied.duplicate, false);
  assert.equal(applied.disposition, "APPLIED");
  assert.equal(applied.resultingStatus, "PAID");
  assert.equal(payoutStatus, "PAID");

  // 3. Duplicate replay with same digest is idempotent
  const replay = await repo.ingestVerifiedProviderWebhook({
    eventId: "wh_evt_0001",
    provider: "TRANSACTPAY",
    subsystem: "PAYOUT",
    quizId: "quiz-reward-1",
    attemptId: "payout-attempt-1",
    providerReference: "tp_ref_12345",
    eventType: "transfer.success",
    amountMinor: 250_000,
    currency: "NGN",
    signatureVerified: true,
    payloadSha256: digest1,
    occurredAtMs: 1_800_000_000_000,
    receivedAtMs: 1_800_000_002_000,
    targetStatus: "PAID",
  });
  assert.equal(replay.duplicate, true);
  assert.equal(replay.disposition, "APPLIED");

  // 4. Conflicting payload digest under same event ID is rejected
  await assert.rejects(
    () => repo.ingestVerifiedProviderWebhook({
      eventId: "wh_evt_0001",
      provider: "TRANSACTPAY",
      subsystem: "PAYOUT",
      quizId: "quiz-reward-1",
      attemptId: "payout-attempt-1",
      providerReference: "tp_ref_12345",
      eventType: "transfer.success",
      amountMinor: 250_000,
      currency: "NGN",
      signatureVerified: true,
      payloadSha256: sha256("tampered-payload"),
      occurredAtMs: 1_800_000_000_000,
      receivedAtMs: 1_800_000_003_000,
      targetStatus: "PAID",
    }),
    (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && error.code === "WEBHOOK_PAYLOAD_CONFLICT"),
  );

  // 5. Amount mismatch transitions to RECONCILIATION_REQUIRED
  payoutStatus = "PROCESSING";
  payoutAmountMinor = 250_000;
  payoutProviderRef = "tp_ref_12345";
  const mismatched = await repo.ingestVerifiedProviderWebhook({
    eventId: "wh_evt_0002",
    provider: "TRANSACTPAY",
    subsystem: "PAYOUT",
    quizId: "quiz-reward-1",
    attemptId: "payout-attempt-1",
    providerReference: "tp_ref_12345",
    eventType: "transfer.success",
    amountMinor: 100_000,
    currency: "NGN",
    signatureVerified: true,
    payloadSha256: sha256("webhook-event-2"),
    occurredAtMs: 1_800_000_004_000,
    receivedAtMs: 1_800_000_005_000,
    targetStatus: "PAID",
  });
  assert.equal(mismatched.duplicate, false);
  assert.equal(mismatched.disposition, "RECONCILIATION_REQUIRED");
  assert.equal(mismatched.resultingStatus, "RECONCILIATION_REQUIRED");
  assert.equal(payoutStatus, "RECONCILIATION_REQUIRED");
});

test("PostgreSQL FairPlay appeal repository enforces 7-day window, conflict of interest, immutability, and non-mutating manual correction procedure", async () => {
  const appeals = new Map<string, Record<string, unknown>>();
  const notifications: Record<string, unknown>[] = [];
  let mutatedForbiddenTables = false;

  const { pool } = createMockPool((sql, params) => {
    if (/\b(INSERT|UPDATE|DELETE)\b.*\b(quiz_results|reward_payouts|reward_refunds|reward_funding)\b/i.test(sql)) {
      mutatedForbiddenTables = true;
    }
    if (sql.includes("SELECT id FROM fairplay_disqualification_appeals WHERE attempt_id=$1")) {
      const existing = Array.from(appeals.values()).find((row) => row.attempt_id === params[0]);
      return { rows: existing ? [{ id: existing.id }] : [] };
    }
    if (sql.includes("INSERT INTO fairplay_disqualification_appeals")) {
      const row = {
        id: params[0],
        attempt_id: params[1],
        quiz_id: params[2],
        user_id: params[3],
        stage: "POST_DISQUALIFICATION_APPEAL",
        status: "SUBMITTED",
        reason: params[4],
        evidence_references: JSON.parse(String(params[5])),
        disqualification_reason: params[6],
        disqualified_at_ms: params[7],
        appeal_deadline_ms: params[8],
        original_decision_by: params[9],
        quiz_creator_id: params[10],
        quiz_reviewer_id: params[11],
        submitted_at_ms: params[12],
        decided_at_ms: null,
        decided_by: null,
        decision_note: null,
        correction_procedure: null,
      };
      appeals.set(String(params[0]), row);
      return { rows: [row], rowCount: 1 };
    }
    if (sql.includes("SELECT * FROM fairplay_disqualification_appeals WHERE id=$1")) {
      const row = appeals.get(String(params[0]));
      return { rows: row ? [row] : [] };
    }
    if (sql.includes("UPDATE fairplay_disqualification_appeals")) {
      const existing = appeals.get(String(params[0]))!;
      const updated = {
        ...existing,
        status: params[1],
        decided_at_ms: params[2],
        decided_by: params[3],
        decision_note: params[4],
        correction_procedure: params[5] ? JSON.parse(String(params[5])) : null,
      };
      appeals.set(String(params[0]), updated);
      return { rows: [updated], rowCount: 1 };
    }
    if (sql.includes("INSERT INTO user_notifications")) {
      notifications.push({ id: params[0], userId: params[1], type: params[2] });
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 1 };
  });

  const { PostgresFairPlayAppealRepository } = await import("./postgres-fairplay-appeal.repository.js");
  const repo = new PostgresFairPlayAppealRepository(pool);
  const disqualifiedAt = 1_800_000_000_000;

  // Expired window rejected
  await assert.rejects(
    () => repo.submitAppeal({
      attemptId: "att-expired",
      quizId: "quiz-1",
      userId: "user-1",
      reason: "Requesting an independent review after the appeal window closed.",
      evidenceReferences: ["ev_ref_123456"],
      disqualificationReason: "Excessive tab switching",
      disqualifiedAtMs: disqualifiedAt,
      originalDecisionBy: "mod-original",
      quizCreatorId: "creator-1",
      quizReviewerId: "reviewer-1",
      nowMs: disqualifiedAt + 8 * 24 * 60 * 60 * 1000,
    }),
    (err: unknown) => Boolean(err && typeof err === "object" && "code" in err && err.code === "FAIRPLAY_APPEAL_EXPIRED"),
  );

  // Valid submission succeeds + emits participant notification
  const submitted = await repo.submitAppeal({
    attemptId: "att-1",
    quizId: "quiz-1",
    userId: "user-1",
    reason: "My browser experienced an OS update banner that triggered a brief focus loss.",
    evidenceReferences: ["ev_ref_diag_01"],
    disqualificationReason: "Focus loss threshold exceeded",
    disqualifiedAtMs: disqualifiedAt,
    originalDecisionBy: "mod-original",
    quizCreatorId: "creator-1",
    quizReviewerId: "reviewer-1",
    nowMs: disqualifiedAt + 3_600_000,
  });
  assert.equal(submitted.appeal.status, "SUBMITTED");
  assert.equal(notifications.length, 1);

  // Duplicate submission rejected
  await assert.rejects(
    () => repo.submitAppeal({
      attemptId: "att-1",
      quizId: "quiz-1",
      userId: "user-1",
      reason: "Submitting a second appeal for the same disqualified attempt.",
      evidenceReferences: [],
      disqualificationReason: "Focus loss threshold exceeded",
      disqualifiedAtMs: disqualifiedAt,
      originalDecisionBy: "mod-original",
      quizCreatorId: "creator-1",
      quizReviewerId: "reviewer-1",
      nowMs: disqualifiedAt + 7_200_000,
    }),
    (err: unknown) => Boolean(err && typeof err === "object" && "code" in err && err.code === "FAIRPLAY_APPEAL_ALREADY_EXISTS"),
  );

  // Conflict of interest: original decision maker rejected
  await assert.rejects(
    () => repo.decideAppeal({
      appealId: submitted.appeal.id,
      actorUid: "mod-original",
      outcome: "UPHELD",
      note: "Attempted review by original decision maker should fail.",
      nowMs: disqualifiedAt + 9_000_000,
    }),
    (err: unknown) => Boolean(err && typeof err === "object" && "code" in err && err.code === "FAIRPLAY_APPEAL_REVIEW_CONFLICT"),
  );

  // Independent moderator overturns -> produces explicit non-mutating correction procedure
  const decided = await repo.decideAppeal({
    appealId: submitted.appeal.id,
    actorUid: "mod-independent",
    outcome: "OVERTURNED_CORRECTION_REQUIRED",
    note: "Verified evidence confirms involuntary OS prompt rather than unauthorized assistance.",
    nowMs: disqualifiedAt + 10_000_000,
  });
  assert.equal(decided.appeal.status, "OVERTURNED_CORRECTION_REQUIRED");
  assert.equal(decided.correctionProcedure.mutatedFinalizedResult, false);
  assert.equal(decided.correctionProcedure.mutatedFinancialLedger, false);
  assert.equal(decided.correctionProcedure.status, "MANUAL_CORRECTION_REQUIRED");
  assert.equal(mutatedForbiddenTables, false);
  assert.equal(notifications.length, 2);

  // Immutability: second decision on terminal appeal is rejected
  await assert.rejects(
    () => repo.decideAppeal({
      appealId: submitted.appeal.id,
      actorUid: "mod-another",
      outcome: "DISMISSED",
      note: "Attempted modification of an already decided appeal.",
      nowMs: disqualifiedAt + 12_000_000,
    }),
    (err: unknown) => Boolean(err && typeof err === "object" && "code" in err && err.code === "FAIRPLAY_APPEAL_ALREADY_DECIDED"),
  );
});

test("PostgreSQL identity admin repository enforces RBAC, prevents self-lockout, and writes append-only audit events", async () => {
  const auditEvents: Record<string, unknown>[] = [];
  const { pool } = createMockPool((sql, params) => {
    if (sql.includes("INSERT INTO identity_role_assignments")) {
      return {
        rows: [{
          user_id: params[0],
          roles: Array.isArray(params[1]) ? params[1] : ["PARTICIPANT"],
          suspended: typeof params[1] === "boolean" ? params[1] : false,
          suspension_reason: typeof params[2] === "string" ? params[2] : null,
          updated_by: typeof params[1] === "boolean" ? params[3] : params[2],
          updated_at_ms: typeof params[1] === "boolean" ? params[4] : params[3],
        }],
        rowCount: 1,
      };
    }
    if (sql.includes("INSERT INTO identity_audit_events")) {
      const event = {
        id: params[0],
        actor_uid: params[1],
        actor_roles: params[2],
        target_uid: params[3],
        action: sql.includes("ROLE_ASSIGNMENT_UPDATED") ? "ROLE_ASSIGNMENT_UPDATED" : params[4],
        summary: sql.includes("ROLE_ASSIGNMENT_UPDATED") ? params[4] : params[5],
        reason: sql.includes("ROLE_ASSIGNMENT_UPDATED") ? params[5] : params[6],
        metadata: JSON.parse(String(sql.includes("ROLE_ASSIGNMENT_UPDATED") ? params[6] : params[7])),
        created_at_ms: sql.includes("ROLE_ASSIGNMENT_UPDATED") ? params[7] : params[8],
      };
      auditEvents.push(event);
      return { rows: [event], rowCount: 1 };
    }
    return { rows: [], rowCount: 1 };
  });

  const { PostgresIdentityAdminRepository } = await import("./postgres-identity-admin.repository.js");
  const repo = new PostgresIdentityAdminRepository(pool);

  await assert.rejects(
    () => repo.updateRoleAssignment({
      actorUid: "mod-1",
      actorRoles: ["MODERATOR"],
      targetUid: "user-1",
      nextRoles: ["REVIEWER"],
      reason: "Unauthorized role escalation attempt",
      nowMs: 1_800_000_000_000,
    }),
    (err: unknown) => Boolean(err && typeof err === "object" && "code" in err && err.code === "ADMIN_REQUIRED"),
  );

  await assert.rejects(
    () => repo.updateRoleAssignment({
      actorUid: "admin-1",
      actorRoles: ["ADMIN"],
      targetUid: "admin-1",
      nextRoles: ["PARTICIPANT"],
      reason: "Attempting to remove own admin claim",
      nowMs: 1_800_000_000_000,
    }),
    (err: unknown) => Boolean(err && typeof err === "object" && "code" in err && err.code === "SELF_ADMIN_LOCKOUT"),
  );

  const result = await repo.updateRoleAssignment({
    actorUid: "admin-1",
    actorRoles: ["ADMIN"],
    targetUid: "user-2",
    nextRoles: ["PARTICIPANT", "REVIEWER"],
    reason: "Approved independent question reviewer onboarding",
    nowMs: 1_800_000_000_000,
  });
  assert.deepEqual(result.assignment.roles, ["PARTICIPANT", "REVIEWER"]);
  assert.equal(auditEvents.length, 1);
  assert.equal(result.auditEvent.action, "ROLE_ASSIGNMENT_UPDATED");
});

test("PostgreSQL migration files 0001..0020 are sequentially numbered, non-empty, and contain no destructive DROP TABLE statements", async () => {
  const migrationDir = new URL("../../migrations/", import.meta.url);
  const files = (await readdir(migrationDir))
    .filter((name) => /^\d{4}_[a-z0-9_-]+\.sql$/i.test(name))
    .sort();
  assert.ok(files.length >= 20, `Expected at least 20 migrations, found ${files.length}`);

  for (let i = 0; i < files.length; i += 1) {
    const file = files[i]!;
    const expectedPrefix = String(i + 1).padStart(4, "0");
    assert.ok(file.startsWith(`${expectedPrefix}_`), `Migration ${file} breaks sequential numbering at ${expectedPrefix}`);
    const sql = await readFile(new URL(file, migrationDir), "utf8");
    assert.ok(sql.trim().length > 0, `Migration ${file} is empty`);
    assert.equal(/\bDROP\s+TABLE\b/i.test(sql), false, `Migration ${file} must not drop tables`);
    assert.equal(/\bTRUNCATE\b/i.test(sql), false, `Migration ${file} must not truncate tables`);
  }
});
