import assert from "node:assert/strict";
import test from "node:test";
import { buildRegistrationReconciliationReport, type ReconciliationRegistration } from "./registration-reconciliation.js";

const firestoreRegistration = (overrides: Partial<ReconciliationRegistration> = {}) => ({
  id: "reg_q1_user1",
  quizId: "q1",
  userId: "user1",
  paymentStatus: "FREE_CONFIRMED",
  transactionId: null,
  registeredAtMs: 1_800_000_000_000,
  ...overrides,
});

const postgresRegistration = (overrides: Record<string, unknown> = {}) => ({
  id: "reg_q1_user1",
  quizId: "q1",
  userId: "user1",
  paymentStatus: "FREE_CONFIRMED",
  transactionId: null,
  registeredAtMs: 1_800_000_000_000,
  ...overrides,
});

test("registration reconciliation reports a clean matching snapshot", () => {
  const report = buildRegistrationReconciliationReport({
    firestoreRegistrations: [firestoreRegistration()],
    postgresRegistrations: [postgresRegistration()],
    firestoreQuizzes: [{ id: "q1", registeredCount: 1 }],
    postgresQuizzes: [{ id: "q1", registeredCount: 1 }],
    generatedAt: "2026-12-16T00:00:00.000Z",
  });
  assert.equal(report.summary.clean, true);
  assert.equal(report.summary.matchedPairs, 1);
  assert.equal(report.summary.issueCount, 0);
});

test("registration reconciliation identifies missing rows, state conflicts and counter drift", () => {
  const report = buildRegistrationReconciliationReport({
    firestoreRegistrations: [
      firestoreRegistration(),
      firestoreRegistration({ id: "reg_q1_user2", userId: "user2" }),
    ],
    postgresRegistrations: [
      postgresRegistration({ paymentStatus: "PENDING" }),
      postgresRegistration({ id: "reg_q1_user3", userId: "user3" }),
    ],
    firestoreQuizzes: [{ id: "q1", registeredCount: 4 }],
    postgresQuizzes: [{ id: "q1", registeredCount: 1 }],
  });
  assert.equal(report.summary.missingInPostgres, 1);
  assert.equal(report.summary.missingInFirestore, 1);
  assert.equal(report.summary.paymentStatusConflicts, 1);
  assert.equal(report.summary.counterDiscrepancies, 1);
  assert.equal(report.summary.clean, false);
  assert.equal(JSON.stringify(report).includes("user1"), false);
  assert.equal(JSON.stringify(report).includes("user2"), false);
  assert.equal(JSON.stringify(report).includes("\"quizId\":\"q1\""), false);
  assert.equal(JSON.stringify(report).includes("\"quizFingerprint\""), true);
});

test("registration reconciliation detects duplicate pairs and timestamp/transaction drift", () => {
  const report = buildRegistrationReconciliationReport({
    firestoreRegistrations: [
      firestoreRegistration(),
      firestoreRegistration({ id: "z-duplicate-firestore-id" }),
    ],
    postgresRegistrations: [
      postgresRegistration({ transactionId: "tx-1", registeredAtMs: 1_800_000_010_000 }),
      postgresRegistration({ id: "z-duplicate-postgres-id", transactionId: "tx-1" }),
    ],
    firestoreQuizzes: [{ id: "q1", registeredCount: 2 }],
    postgresQuizzes: [{ id: "q1", registeredCount: 2 }],
    timestampToleranceMs: 1_000,
  });
  assert.equal(report.summary.duplicateFirestorePairs, 1);
  assert.equal(report.summary.duplicatePostgresPairs, 1);
  assert.equal(report.summary.transactionReferenceConflicts, 1);
  assert.equal(report.summary.timestampConflicts, 1);
  assert.equal(JSON.stringify(report).includes("tx-1"), false);
});

test("registration reconciliation rejects invalid timestamp tolerance", () => {
  assert.throws(() => buildRegistrationReconciliationReport({
    firestoreRegistrations: [],
    postgresRegistrations: [],
    firestoreQuizzes: [],
    postgresQuizzes: [],
    timestampToleranceMs: -1,
  }), /non-negative safe integer/);
});

test("registration reconciliation treats malformed source rows as discrepancies", () => {
  const report = buildRegistrationReconciliationReport({
    firestoreRegistrations: [],
    postgresRegistrations: [],
    firestoreQuizzes: [],
    postgresQuizzes: [],
    invalidFirestoreRegistrationCount: 2,
    invalidPostgresRegistrationCount: 1,
  });
  assert.equal(report.summary.invalidFirestoreRegistrationRecords, 2);
  assert.equal(report.summary.invalidPostgresRegistrationRecords, 1);
  assert.equal(report.summary.issueCount, 3);
  assert.equal(report.summary.clean, false);
});
