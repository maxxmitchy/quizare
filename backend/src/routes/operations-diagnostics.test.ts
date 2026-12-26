import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import request from "supertest";
import { createOperationsDiagnosticsRouter } from "./operations-diagnostics.js";

function buildTestApp(options: {
  user?: { uid: string; roles?: string[]; admin?: boolean; moderator?: boolean } | null;
  fixtures?: Record<string, Array<{ id: string; data: Record<string, unknown> }>>;
  nowMs?: number;
}) {
  const app = express();
  const auditWrites: unknown[] = [];
  const fixtures = options.fixtures ?? {};

  const router = createOperationsDiagnosticsRouter({
    now: () => options.nowMs ?? 1_800_000_000_000,
    authMiddleware: [
      (req, res, next) => {
        if (!options.user) {
          res.status(401).json({ error: { code: "AUTH_REQUIRED", message: "Authentication required." } });
          return;
        }
        req.firebaseUser = {
          uid: options.user.uid,
          roles: options.user.roles,
          admin: options.user.admin,
          moderator: options.user.moderator,
          email_verified: true,
        } as unknown as typeof req.firebaseUser;
        next();
      },
    ],
    readCollection: async (name) =>
      (fixtures[name] ?? []).map((item) => ({
        id: item.id,
        data: () => item.data,
      })),
    writeAccessAudit: async (entry) => {
      auditWrites.push(entry);
    },
  });

  app.use("/v1/admin/operations", router);
  return { app, auditWrites };
}

test("GET /v1/admin/operations/diagnostics denies unauthenticated, participant, creator, and reviewer actors", async () => {
  const unauth = buildTestApp({ user: null });
  const r401 = await request(unauth.app).get("/v1/admin/operations/diagnostics");
  assert.equal(r401.status, 401);

  for (const role of ["PARTICIPANT", "CREATOR", "REVIEWER"]) {
    const { app, auditWrites } = buildTestApp({
      user: { uid: `uid-${role.toLowerCase()}`, roles: [role] },
    });
    const res = await request(app).get("/v1/admin/operations/diagnostics");
    assert.equal(res.status, 403, `Role ${role} must be denied`);
    assert.equal(res.body.error.code, "OPERATOR_ACCESS_REQUIRED");
    assert.equal(auditWrites.length, 0);
  }
});

test("GET /v1/admin/operations/diagnostics aggregates all 10 signals accurately and redacts all PII and financial destinations", async () => {
  const nowMs = 1_800_000_000_000;
  const sensitiveEmail = "winner.private@example.com";
  const sensitiveAccount = "0123456789";
  const sensitiveBank = "First Confidential Bank";
  const sensitiveToken = "sk_live_secret_token_do_not_leak";

  const { app, auditWrites } = buildTestApp({
    user: { uid: "admin-ops-1", roles: ["ADMIN"], admin: true },
    nowMs,
    fixtures: {
      result_finalization_jobs: [
        {
          id: "job_expired_1",
          data: {
            status: "LEASED",
            leaseExpiresAtMs: nowMs - 120_000,
            createdAtMs: nowMs - 600_000,
            email: sensitiveEmail,
          },
        },
        {
          id: "job_failed_2",
          data: {
            status: "FAILED",
            errorCode: "SCORING_LOCK_TIMEOUT",
            updatedAtMs: nowMs - 300_000,
          },
        },
      ],
      quizzes: [
        { id: "quiz_wait_1", data: { status: "AWAITING_RESULTS", updatedAtMs: nowMs - 4_000_000 } },
      ],
      quiz_attempts: [
        {
          id: "att_stale_1",
          data: {
            status: "IN_PROGRESS",
            expiresAtMs: nowMs - 1_200_000,
            startedAtMs: nowMs - 1_800_000,
            userEmail: sensitiveEmail,
          },
        },
      ],
      reward_funding: [
        {
          id: "fund_1",
          data: {
            status: "PENDING",
            createdAtMs: nowMs - 1_800_000,
            creatorEmail: sensitiveEmail,
          },
        },
      ],
      reward_payouts: [
        {
          id: "payout_1",
          data: {
            status: "RECONCILIATION_REQUIRED",
            updatedAtMs: nowMs - 3_600_000,
            accountNumber: sensitiveAccount,
            bankName: sensitiveBank,
            providerToken: sensitiveToken,
          },
        },
      ],
      reward_refunds: [
        {
          id: "refund_1",
          data: {
            status: "REFUND_PENDING",
            updatedAtMs: nowMs - 900_000,
            accountNumber: sensitiveAccount,
          },
        },
      ],
      reward_provider_webhooks: [
        {
          id: "wh_deferred_1",
          data: {
            status: "DEFERRED",
            disposition: "RECONCILIATION_REQUIRED",
            receivedAtMs: nowMs - 600_000,
            rawPayload: sensitiveToken,
          },
        },
      ],
      fairplay_cases: [
        { id: "fp_case_1", data: { status: "OPEN", createdAtMs: nowMs - 1_200_000 } },
      ],
      fairplay_appeals: [
        {
          id: "fpa_att_99",
          data: {
            status: "SUBMITTED",
            submittedAtMs: nowMs - 1_000_000,
            reason: `Contact me at ${sensitiveEmail}`,
          },
        },
      ],
      user_notifications: [
        {
          id: "notif_fail_1",
          data: {
            deliveryStatus: "FAILED",
            createdAtMs: nowMs - 900_000,
            recipientEmail: sensitiveEmail,
          },
        },
      ],
      reconciliation_runs: [
        {
          id: "rec_run_1",
          data: {
            status: "PARTIAL_FAILURE",
            deferredCount: 2,
            errorCode: "PROVIDER_TIMEOUT",
            updatedAtMs: nowMs - 600_000,
          },
        },
      ],
    },
  });

  const res = await request(app).get("/v1/admin/operations/diagnostics");
  assert.equal(res.status, 200);
  assert.equal(res.body.readOnly, true);
  assert.equal(res.body.piiRedacted, true);
  assert.equal(res.body.liveMoneyEnabled, false);
  assert.equal(res.body.datastoreAuthority, "FIRESTORE");
  assert.equal(res.body.overallStatus, "CRITICAL");

  const signals = res.body.signals;
  assert.equal(signals.pendingFinalizations.count, 3);
  assert.equal(signals.expiredLeases.count, 1);
  assert.equal(signals.failedAttempts.count, 1);
  assert.equal(signals.fundingBacklog.count, 1);
  assert.equal(signals.payoutAndRefundBacklog.count, 2);
  assert.equal(signals.unknownProviderOutcomes.count, 2);
  assert.equal(signals.deferredEvents.count, 2);
  assert.equal(signals.unresolvedFairPlayCases.count, 2);
  assert.equal(signals.failedNotificationDelivery.count, 1);
  assert.equal(signals.backgroundOperationStatus.count, 2);
  assert.equal(auditWrites.length, 1);

  // Strict PII & secret redaction check across the entire serialized JSON response
  const serialized = JSON.stringify(res.body);
  assert.equal(serialized.includes(sensitiveEmail), false, "Response must never include user emails");
  assert.equal(serialized.includes(sensitiveAccount), false, "Response must never include bank account numbers");
  assert.equal(serialized.includes(sensitiveBank), false, "Response must never include bank names");
  assert.equal(serialized.includes(sensitiveToken), false, "Response must never include raw provider tokens");
});

test("GET /v1/admin/operations/diagnostics allows platform moderators and reports HEALTHY when queues are clear", async () => {
  const { app, auditWrites } = buildTestApp({
    user: { uid: "mod-ops-1", roles: ["MODERATOR"], moderator: true },
    fixtures: {},
  });

  const res = await request(app).get("/v1/admin/operations/diagnostics");
  assert.equal(res.status, 200);
  assert.equal(res.body.overallStatus, "HEALTHY");
  assert.equal(Object.keys(res.body.signals).length, 10);
  assert.equal(auditWrites.length, 1);
});
