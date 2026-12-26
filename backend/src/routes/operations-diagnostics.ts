import { Router, type Request, type RequestHandler, type Response } from "express";
import { adminDb } from "../firebase.js";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";

export type DiagnosticSignalStatus = "HEALTHY" | "ATTENTION" | "CRITICAL" | "UNAVAILABLE";

export type OperationalSignalSummary = {
  id: string;
  label: string;
  status: DiagnosticSignalStatus;
  count: number;
  oldestAgeMinutes: number | null;
  sampleIds: string[];
  errorCode: string | null;
  recoveryGuidance: string;
};

export type OperationsDiagnosticsPayload = {
  generatedAtMs: number;
  readOnly: true;
  piiRedacted: true;
  liveMoneyEnabled: false;
  datastoreAuthority: "FIRESTORE";
  scope: "BOUNDED_RECENT_SAMPLE";
  sampleLimitPerCollection: number;
  overallStatus: DiagnosticSignalStatus;
  signals: {
    pendingFinalizations: OperationalSignalSummary;
    expiredLeases: OperationalSignalSummary;
    failedAttempts: OperationalSignalSummary;
    fundingBacklog: OperationalSignalSummary;
    payoutAndRefundBacklog: OperationalSignalSummary;
    unknownProviderOutcomes: OperationalSignalSummary;
    deferredEvents: OperationalSignalSummary;
    unresolvedFairPlayCases: OperationalSignalSummary;
    failedNotificationDelivery: OperationalSignalSummary;
    backgroundOperationStatus: OperationalSignalSummary;
  };
};

type DocLike = { id: string; data: () => Record<string, unknown> };
type CollectionReader = (collectionName: string, limit: number) => Promise<DocLike[]>;
type AuditWriter = (entry: {
  actorUid: string;
  actorRoles: string[];
  overallStatus: DiagnosticSignalStatus;
  attentionSignalIds: string[];
  generatedAtMs: number;
}) => Promise<void>;

export type OperationsDiagnosticsDeps = {
  readCollection?: CollectionReader;
  writeAccessAudit?: AuditWriter;
  authMiddleware?: RequestHandler[];
  now?: () => number;
};

const cleanCode = (value: unknown, fallback = ""): string => {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim().toUpperCase().replace(/[^A-Z0-9_:-]/g, "");
  return trimmed.slice(0, 64) || fallback;
};

const cleanOpaqueId = (value: unknown): string => {
  if (typeof value !== "string") return "";
  return value.trim().replace(/[^a-zA-Z0-9_:-]/g, "").slice(0, 64);
};

const toMs = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
  if (value && typeof value === "object" && "toMillis" in value && typeof (value as { toMillis: unknown }).toMillis === "function") {
    const ms = (value as { toMillis: () => number }).toMillis();
    return Number.isFinite(ms) && ms > 0 ? ms : null;
  }
  return null;
};

const oldestAgeMinutes = (timestamps: Array<number | null>, nowMs: number): number | null => {
  const valid = timestamps.filter((t): t is number => t !== null && t <= nowMs);
  if (!valid.length) return null;
  const oldest = Math.min(...valid);
  return Math.max(0, Math.floor((nowMs - oldest) / 60_000));
};

const getActorRoles = (req: Request): string[] => {
  const user = req.firebaseUser;
  const roles = Array.isArray(user?.roles) ? user.roles.filter((r): r is string => typeof r === "string") : [];
  const set = new Set<string>(roles);
  if (user?.admin === true) set.add("ADMIN");
  if (user?.moderator === true) set.add("MODERATOR");
  return Array.from(set);
};

const isOperator = (req: Request): boolean => {
  const roles = getActorRoles(req);
  return roles.includes("ADMIN") || roles.includes("MODERATOR");
};

const defaultCollectionReader: CollectionReader = async (collectionName, limit) => {
  const snap = await adminDb.collection(collectionName).limit(limit).get();
  return snap.docs.map((doc) => ({ id: doc.id, data: () => (doc.data() ?? {}) as Record<string, unknown> }));
};

const defaultAuditWriter: AuditWriter = async (entry) => {
  await adminDb.collection("audit_logs").add({
    action: "OPERATIONS_DIAGNOSTICS_VIEWED",
    actorUid: entry.actorUid,
    actorRoles: entry.actorRoles,
    targetType: "OPERATIONS_DIAGNOSTICS",
    targetId: "platform",
    summary: `Read-only diagnostics inspected (status=${entry.overallStatus}, flagged=${entry.attentionSignalIds.length})`,
    metadata: {
      overallStatus: entry.overallStatus,
      attentionSignalIds: entry.attentionSignalIds,
      piiRedacted: true,
    },
    createdAtMs: entry.generatedAtMs,
  });
};

async function safeRead(
  reader: CollectionReader,
  collectionName: string,
  limit: number,
): Promise<{ ok: true; docs: DocLike[] } | { ok: false; errorCode: string }> {
  try {
    const docs = await reader(collectionName, limit);
    return { ok: true, docs };
  } catch {
    return { ok: false, errorCode: `READ_FAILED_${collectionName.toUpperCase()}` };
  }
}

export function createOperationsDiagnosticsRouter(deps: OperationsDiagnosticsDeps = {}): Router {
  const router = Router();
  const readCollection = deps.readCollection ?? defaultCollectionReader;
  const writeAccessAudit = deps.writeAccessAudit ?? defaultAuditWriter;
  const authMiddleware = deps.authMiddleware ?? [requireAuth, requireVerifiedEmail];
  const now = deps.now ?? (() => Date.now());

  router.use(...authMiddleware);

  /**
   * Strictly read-only, PII-redacted operational diagnostics for Admins & Platform Moderators.
   * Never mutates domain or financial records and never exposes emails, bank details, or tokens.
   */
  router.get("/diagnostics", async (req: Request, res: Response, next) => {
    try {
      if (!isOperator(req)) {
        res.status(403).json({
          error: {
            code: "OPERATOR_ACCESS_REQUIRED",
            message: "Administrator or platform moderator access is required to view operational diagnostics.",
          },
        });
        return;
      }

      const nowMs = now();
      const sampleLimit = 100;

      const [
        finalizationJobsRes,
        quizzesRes,
        attemptsRes,
        fundingRes,
        payoutsRes,
        refundsRes,
        webhooksRes,
        fairPlayCasesRes,
        fairPlayAppealsRes,
        notificationsRes,
        reconciliationRunsRes,
      ] = await Promise.all([
        safeRead(readCollection, "result_finalization_jobs", sampleLimit),
        safeRead(readCollection, "quizzes", sampleLimit),
        safeRead(readCollection, "quiz_attempts", sampleLimit),
        safeRead(readCollection, "reward_funding", sampleLimit),
        safeRead(readCollection, "reward_payouts", sampleLimit),
        safeRead(readCollection, "reward_refunds", sampleLimit),
        safeRead(readCollection, "reward_provider_webhooks", sampleLimit),
        safeRead(readCollection, "fairplay_cases", sampleLimit),
        safeRead(readCollection, "fairplay_appeals", sampleLimit),
        safeRead(readCollection, "user_notifications", sampleLimit),
        safeRead(readCollection, "reconciliation_runs", sampleLimit),
      ]);

      // 1. Pending finalizations
      const pendingFinalizations: OperationalSignalSummary = (() => {
        if (!finalizationJobsRes.ok && !quizzesRes.ok) {
          return {
            id: "pendingFinalizations",
            label: "Pending result finalizations",
            status: "UNAVAILABLE",
            count: 0,
            oldestAgeMinutes: null,
            sampleIds: [],
            errorCode: finalizationJobsRes.errorCode,
            recoveryGuidance: "Verify Firestore read permissions for result_finalization_jobs and quizzes.",
          };
        }
        const pendingJobs = finalizationJobsRes.ok
          ? finalizationJobsRes.docs.filter((doc) => {
              const status = cleanCode(doc.data().status);
              return ["PENDING", "IN_PROGRESS", "LEASED", "FAILED", "RETRY_SCHEDULED"].includes(status);
            })
          : [];
        const awaitingQuizzes = quizzesRes.ok
          ? quizzesRes.docs.filter((doc) => cleanCode(doc.data().status) === "AWAITING_RESULTS")
          : [];
        const ids = Array.from(
          new Set([
            ...pendingJobs.map((d) => cleanOpaqueId(d.id)),
            ...awaitingQuizzes.map((d) => cleanOpaqueId(d.id)),
          ].filter(Boolean)),
        );
        const ages = [
          ...pendingJobs.map((d) => toMs(d.data().updatedAtMs) ?? toMs(d.data().createdAtMs)),
          ...awaitingQuizzes.map((d) => toMs(d.data().updatedAtMs) ?? toMs(d.data().endTimeMs)),
        ];
        const ageMin = oldestAgeMinutes(ages, nowMs);
        const count = ids.length;
        return {
          id: "pendingFinalizations",
          label: "Pending result finalizations",
          status: count === 0 ? "HEALTHY" : (ageMin !== null && ageMin > 60 ? "CRITICAL" : "ATTENTION"),
          count,
          oldestAgeMinutes: ageMin,
          sampleIds: ids.slice(0, 8),
          errorCode: count > 0 ? "FINALIZATION_BACKLOG_PRESENT" : null,
          recoveryGuidance: count === 0
            ? "No quizzes are stalled awaiting finalization."
            : "Inspect the affected quiz IDs in Results & Governance. Trigger idempotent finalization only after confirming all in-flight attempts are closed.",
        };
      })();

      // 2. Expired leases
      const expiredLeases: OperationalSignalSummary = (() => {
        if (!finalizationJobsRes.ok) {
          return {
            id: "expiredLeases",
            label: "Expired finalization leases",
            status: "UNAVAILABLE",
            count: 0,
            oldestAgeMinutes: null,
            sampleIds: [],
            errorCode: finalizationJobsRes.errorCode,
            recoveryGuidance: "Verify Firestore read access for result_finalization_jobs.",
          };
        }
        const expired = finalizationJobsRes.docs.filter((doc) => {
          const data = doc.data();
          const status = cleanCode(data.status);
          const leaseExpiresAtMs = toMs(data.leaseExpiresAtMs);
          return !["COMPLETED", "FINALIZED", "CANCELLED"].includes(status)
            && leaseExpiresAtMs !== null
            && leaseExpiresAtMs < nowMs;
        });
        const count = expired.length;
        return {
          id: "expiredLeases",
          label: "Expired finalization leases",
          status: count === 0 ? "HEALTHY" : "CRITICAL",
          count,
          oldestAgeMinutes: oldestAgeMinutes(expired.map((d) => toMs(d.data().leaseExpiresAtMs)), nowMs),
          sampleIds: expired.map((d) => cleanOpaqueId(d.id)).filter(Boolean).slice(0, 8),
          errorCode: count > 0 ? "FINALIZATION_LEASE_EXPIRED" : null,
          recoveryGuidance: count === 0
            ? "All active worker leases are within TTL."
            : "Re-run the idempotent finalization worker to reclaim expired leases safely without duplicating results.",
        };
      })();

      // 3. Failed or stale attempts
      const failedAttempts: OperationalSignalSummary = (() => {
        if (!attemptsRes.ok) {
          return {
            id: "failedAttempts",
            label: "Failed or stale attempts",
            status: "UNAVAILABLE",
            count: 0,
            oldestAgeMinutes: null,
            sampleIds: [],
            errorCode: attemptsRes.errorCode,
            recoveryGuidance: "Verify Firestore read access for quiz_attempts.",
          };
        }
        const problematic = attemptsRes.docs.filter((doc) => {
          const data = doc.data();
          const status = cleanCode(data.status);
          if (["FAILED", "ERROR", "SCORING_FAILED"].includes(status)) return true;
          const expiresAtMs = toMs(data.expiresAtMs);
          return status === "IN_PROGRESS" && expiresAtMs !== null && expiresAtMs + 10 * 60_000 < nowMs;
        });
        const count = problematic.length;
        return {
          id: "failedAttempts",
          label: "Failed or stale attempts",
          status: count === 0 ? "HEALTHY" : "ATTENTION",
          count,
          oldestAgeMinutes: oldestAgeMinutes(
            problematic.map((d) => toMs(d.data().updatedAtMs) ?? toMs(d.data().startedAtMs)),
            nowMs,
          ),
          sampleIds: problematic.map((d) => cleanOpaqueId(d.id)).filter(Boolean).slice(0, 8),
          errorCode: count > 0 ? "ATTEMPTS_REQUIRE_SCORING_REVIEW" : null,
          recoveryGuidance: count === 0
            ? "No failed or abandoned stale attempts detected in the recent sample."
            : "Verify whether stale IN_PROGRESS attempts have expired and run finalization scoring; never alter submitted answers manually.",
        };
      })();

      // 4. Funding verification backlog
      const fundingBacklog: OperationalSignalSummary = (() => {
        if (!fundingRes.ok) {
          return {
            id: "fundingBacklog",
            label: "Reward funding backlog",
            status: "UNAVAILABLE",
            count: 0,
            oldestAgeMinutes: null,
            sampleIds: [],
            errorCode: fundingRes.errorCode,
            recoveryGuidance: "Verify Firestore read access for reward_funding.",
          };
        }
        const pending = fundingRes.docs.filter((doc) => {
          const status = cleanCode(doc.data().status);
          return ["PENDING", "INITIATED", "VERIFYING", "RECONCILIATION_REQUIRED"].includes(status);
        });
        const count = pending.length;
        const ageMin = oldestAgeMinutes(
          pending.map((d) => toMs(d.data().updatedAtMs) ?? toMs(d.data().createdAtMs)),
          nowMs,
        );
        return {
          id: "fundingBacklog",
          label: "Reward funding backlog",
          status: count === 0 ? "HEALTHY" : (ageMin !== null && ageMin > 1440 ? "CRITICAL" : "ATTENTION"),
          count,
          oldestAgeMinutes: ageMin,
          sampleIds: pending.map((d) => cleanOpaqueId(d.id)).filter(Boolean).slice(0, 8),
          errorCode: count > 0 ? "FUNDING_VERIFICATION_BACKLOG" : null,
          recoveryGuidance: count === 0
            ? "No reward funding intents are waiting for verification."
            : "Re-query TransactPay using the recorded provider reference; never mark funding verified without provider confirmation.",
        };
      })();

      // 5. Payout & refund backlog
      const payoutAndRefundBacklog: OperationalSignalSummary = (() => {
        if (!payoutsRes.ok && !refundsRes.ok) {
          return {
            id: "payoutAndRefundBacklog",
            label: "Payout & refund backlog",
            status: "UNAVAILABLE",
            count: 0,
            oldestAgeMinutes: null,
            sampleIds: [],
            errorCode: payoutsRes.errorCode,
            recoveryGuidance: "Verify Firestore read access for reward_payouts and reward_refunds.",
          };
        }
        const openPayouts = payoutsRes.ok
          ? payoutsRes.docs.filter((doc) =>
              ["PENDING", "PROCESSING", "RECONCILIATION_REQUIRED", "FAILED"].includes(cleanCode(doc.data().status)),
            )
          : [];
        const openRefunds = refundsRes.ok
          ? refundsRes.docs.filter((doc) =>
              ["PENDING", "REFUND_PENDING", "RECONCILIATION_REQUIRED", "FAILED"].includes(cleanCode(doc.data().status)),
            )
          : [];
        const combined = [...openPayouts, ...openRefunds];
        const count = combined.length;
        const ageMin = oldestAgeMinutes(
          combined.map((d) => toMs(d.data().updatedAtMs) ?? toMs(d.data().createdAtMs)),
          nowMs,
        );
        return {
          id: "payoutAndRefundBacklog",
          label: "Payout & refund backlog",
          status: count === 0 ? "HEALTHY" : (ageMin !== null && ageMin > 1440 ? "CRITICAL" : "ATTENTION"),
          count,
          oldestAgeMinutes: ageMin,
          sampleIds: combined.map((d) => cleanOpaqueId(d.id)).filter(Boolean).slice(0, 8),
          errorCode: count > 0 ? "SETTLEMENT_BACKLOG_PRESENT" : null,
          recoveryGuidance: count === 0
            ? "No unresolved payout or refund obligations in the sampled queues."
            : "Inspect the Reward Payouts and Reward Refunds tabs. Re-query existing references rather than issuing duplicate transfers.",
        };
      })();

      // 6. Unknown provider outcomes
      const unknownProviderOutcomes: OperationalSignalSummary = (() => {
        const flagged: DocLike[] = [];
        for (const res of [fundingRes, payoutsRes, refundsRes]) {
          if (!res.ok) continue;
          for (const doc of res.docs) {
            const data = doc.data();
            const status = cleanCode(data.status);
            const updatedAt = toMs(data.updatedAtMs) ?? toMs(data.createdAtMs);
            const staleProcessing = status === "PROCESSING" && updatedAt !== null && nowMs - updatedAt > 24 * 60 * 60_000;
            if (status === "RECONCILIATION_REQUIRED" || staleProcessing) {
              flagged.push(doc);
            }
          }
        }
        if (webhooksRes.ok) {
          for (const doc of webhooksRes.docs) {
            if (cleanCode(doc.data().disposition) === "RECONCILIATION_REQUIRED") {
              flagged.push(doc);
            }
          }
        }
        const count = flagged.length;
        return {
          id: "unknownProviderOutcomes",
          label: "Unknown provider outcomes",
          status: count === 0 ? "HEALTHY" : "CRITICAL",
          count,
          oldestAgeMinutes: oldestAgeMinutes(
            flagged.map((d) => toMs(d.data().updatedAtMs) ?? toMs(d.data().receivedAtMs) ?? toMs(d.data().createdAtMs)),
            nowMs,
          ),
          sampleIds: flagged.map((d) => cleanOpaqueId(d.id)).filter(Boolean).slice(0, 8),
          errorCode: count > 0 ? "PROVIDER_OUTCOME_AMBIGUOUS" : null,
          recoveryGuidance: count === 0
            ? "No ambiguous or mismatched provider responses detected."
            : "Freeze duplicate transfer attempts immediately and reconcile the original provider reference with dual-admin verification.",
        };
      })();

      // 7. Deferred events
      const deferredEvents: OperationalSignalSummary = (() => {
        if (!webhooksRes.ok && !reconciliationRunsRes.ok) {
          return {
            id: "deferredEvents",
            label: "Deferred webhook / reconciliation events",
            status: "UNAVAILABLE",
            count: 0,
            oldestAgeMinutes: null,
            sampleIds: [],
            errorCode: webhooksRes.errorCode,
            recoveryGuidance: "Verify Firestore read access for reward_provider_webhooks and reconciliation_runs.",
          };
        }
        const deferredWebhooks = webhooksRes.ok
          ? webhooksRes.docs.filter((doc) => {
              const status = cleanCode(doc.data().status);
              const disposition = cleanCode(doc.data().disposition);
              return status === "DEFERRED" || disposition === "DEFERRED";
            })
          : [];
        const deferredRuns = reconciliationRunsRes.ok
          ? reconciliationRunsRes.docs.filter((doc) => Number(doc.data().deferredCount ?? 0) > 0)
          : [];
        const combined = [...deferredWebhooks, ...deferredRuns];
        const count = combined.length;
        return {
          id: "deferredEvents",
          label: "Deferred webhook / reconciliation events",
          status: count === 0 ? "HEALTHY" : "ATTENTION",
          count,
          oldestAgeMinutes: oldestAgeMinutes(
            combined.map((d) => toMs(d.data().receivedAtMs) ?? toMs(d.data().createdAtMs)),
            nowMs,
          ),
          sampleIds: combined.map((d) => cleanOpaqueId(d.id)).filter(Boolean).slice(0, 8),
          errorCode: count > 0 ? "DEFERRED_EVENTS_PENDING" : null,
          recoveryGuidance: count === 0
            ? "No deferred provider webhook or reconciliation events are waiting."
            : "Run the read-only financial reconciliation scan and replay deferred verified events once upstream prerequisites settle.",
        };
      })();

      // 8. Unresolved FairPlay cases & Stage-2 disqualification appeals
      const unresolvedFairPlayCases: OperationalSignalSummary = (() => {
        if (!fairPlayCasesRes.ok && !fairPlayAppealsRes.ok) {
          return {
            id: "unresolvedFairPlayCases",
            label: "Unresolved FairPlay cases & appeals",
            status: "UNAVAILABLE",
            count: 0,
            oldestAgeMinutes: null,
            sampleIds: [],
            errorCode: fairPlayCasesRes.errorCode,
            recoveryGuidance: "Verify Firestore read access for fairplay_cases and fairplay_appeals.",
          };
        }
        const openCases = fairPlayCasesRes.ok
          ? fairPlayCasesRes.docs.filter((doc) => {
              const status = cleanCode(doc.data().status);
              return !["RESOLVED", "CLOSED", "DISMISSED", "UPHELD", "CLEARED"].includes(status);
            })
          : [];
        const openAppeals = fairPlayAppealsRes.ok
          ? fairPlayAppealsRes.docs.filter((doc) => cleanCode(doc.data().status) === "SUBMITTED")
          : [];
        const combined = [...openCases, ...openAppeals];
        const count = combined.length;
        const ageMin = oldestAgeMinutes(
          combined.map((d) => toMs(d.data().submittedAtMs) ?? toMs(d.data().createdAtMs)),
          nowMs,
        );
        return {
          id: "unresolvedFairPlayCases",
          label: "Unresolved FairPlay cases & appeals",
          status: count === 0 ? "HEALTHY" : (ageMin !== null && ageMin > 2880 ? "CRITICAL" : "ATTENTION"),
          count,
          oldestAgeMinutes: ageMin,
          sampleIds: combined.map((d) => cleanOpaqueId(d.id)).filter(Boolean).slice(0, 8),
          errorCode: count > 0 ? "FAIRPLAY_REVIEW_QUEUE_OPEN" : null,
          recoveryGuidance: count === 0
            ? "No open FairPlay cases or post-disqualification appeals require review."
            : "Assign an independent moderator (not the creator, reviewer, or original decision-maker) to review open FairPlay appeals.",
        };
      })();

      // 9. Failed notification delivery
      const failedNotificationDelivery: OperationalSignalSummary = (() => {
        if (!notificationsRes.ok) {
          return {
            id: "failedNotificationDelivery",
            label: "Failed notification delivery",
            status: "UNAVAILABLE",
            count: 0,
            oldestAgeMinutes: null,
            sampleIds: [],
            errorCode: notificationsRes.errorCode,
            recoveryGuidance: "Verify Firestore read access for user_notifications.",
          };
        }
        const failed = notificationsRes.docs.filter((doc) => {
          const data = doc.data();
          const deliveryStatus = cleanCode(data.deliveryStatus);
          if (deliveryStatus === "FAILED") return true;
          const createdAt = toMs(data.createdAtMs);
          return deliveryStatus === "PENDING" && createdAt !== null && nowMs - createdAt > 30 * 60_000;
        });
        const count = failed.length;
        return {
          id: "failedNotificationDelivery",
          label: "Failed notification delivery",
          status: count === 0 ? "HEALTHY" : "ATTENTION",
          count,
          oldestAgeMinutes: oldestAgeMinutes(failed.map((d) => toMs(d.data().createdAtMs)), nowMs),
          sampleIds: failed.map((d) => cleanOpaqueId(d.id)).filter(Boolean).slice(0, 8),
          errorCode: count > 0 ? "NOTIFICATION_DELIVERY_FAILURE" : null,
          recoveryGuidance: count === 0
            ? "All sampled participant notifications delivered cleanly."
            : "Inspect notification error codes (without exposing recipient PII) and re-enqueue delivery via the notification worker.",
        };
      })();

      // 10. Background operation status
      const backgroundOperationStatus: OperationalSignalSummary = (() => {
        if (!reconciliationRunsRes.ok && !finalizationJobsRes.ok) {
          return {
            id: "backgroundOperationStatus",
            label: "Background operation health",
            status: "UNAVAILABLE",
            count: 0,
            oldestAgeMinutes: null,
            sampleIds: [],
            errorCode: reconciliationRunsRes.errorCode,
            recoveryGuidance: "Verify Firestore read access for reconciliation_runs and result_finalization_jobs.",
          };
        }
        const failedRuns = [
          ...(reconciliationRunsRes.ok
            ? reconciliationRunsRes.docs.filter((doc) =>
                ["FAILED", "ERROR", "PARTIAL_FAILURE"].includes(cleanCode(doc.data().status)),
              )
            : []),
          ...(finalizationJobsRes.ok
            ? finalizationJobsRes.docs.filter((doc) =>
                ["FAILED", "ERROR"].includes(cleanCode(doc.data().status)),
              )
            : []),
        ];
        const count = failedRuns.length;
        const firstErrorCode = failedRuns
          .map((doc) => cleanCode(doc.data().errorCode))
          .find(Boolean) ?? (count > 0 ? "BACKGROUND_JOB_FAILED" : null);
        return {
          id: "backgroundOperationStatus",
          label: "Background operation health",
          status: count === 0 ? "HEALTHY" : "CRITICAL",
          count,
          oldestAgeMinutes: oldestAgeMinutes(
            failedRuns.map((d) => toMs(d.data().updatedAtMs) ?? toMs(d.data().createdAtMs)),
            nowMs,
          ),
          sampleIds: failedRuns.map((d) => cleanOpaqueId(d.id)).filter(Boolean).slice(0, 8),
          errorCode: firstErrorCode,
          recoveryGuidance: count === 0
            ? "No failed reconciliation runs or finalization jobs in the recent sample."
            : "Review the failed job error codes in server logs and execute the corresponding idempotent recovery script.",
        };
      })();

      const signals = {
        pendingFinalizations,
        expiredLeases,
        failedAttempts,
        fundingBacklog,
        payoutAndRefundBacklog,
        unknownProviderOutcomes,
        deferredEvents,
        unresolvedFairPlayCases,
        failedNotificationDelivery,
        backgroundOperationStatus,
      };

      const signalList = Object.values(signals);
      const overallStatus: DiagnosticSignalStatus = signalList.some((s) => s.status === "CRITICAL")
        ? "CRITICAL"
        : signalList.some((s) => s.status === "ATTENTION" || s.status === "UNAVAILABLE")
          ? "ATTENTION"
          : "HEALTHY";

      const attentionSignalIds = signalList
        .filter((s) => s.status !== "HEALTHY")
        .map((s) => s.id);

      const actorUid = req.firebaseUser?.uid ?? "unknown";
      void writeAccessAudit({
        actorUid,
        actorRoles: getActorRoles(req),
        overallStatus,
        attentionSignalIds,
        generatedAtMs: nowMs,
      }).catch(() => undefined);

      const payload: OperationsDiagnosticsPayload = {
        generatedAtMs: nowMs,
        readOnly: true,
        piiRedacted: true,
        liveMoneyEnabled: false,
        datastoreAuthority: "FIRESTORE",
        scope: "BOUNDED_RECENT_SAMPLE",
        sampleLimitPerCollection: sampleLimit,
        overallStatus,
        signals,
      };

      res.status(200).json(payload);
    } catch (error) {
      next(error);
    }
  });

  return router;
}

export const operationsDiagnosticsRouter = createOperationsDiagnosticsRouter();
