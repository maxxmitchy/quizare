import { createHash } from "node:crypto";

export type ReconciliationRegistration = {
  id: string;
  quizId: string;
  userId: string;
  paymentStatus: string;
  transactionId?: string | null;
  registeredAtMs?: number | null;
};

export type ReconciliationQuiz = {
  id: string;
  registeredCount: number | null;
};

type RegistrationIssue = {
  quizFingerprint: string;
  pairFingerprint: string;
  userFingerprint: string;
  registrationFingerprint: string;
  paymentStatus: string;
};

type StatusConflict = RegistrationIssue & {
  firestorePaymentStatus: string;
  postgresPaymentStatus: string;
};

type TimestampConflict = RegistrationIssue & {
  firestoreRegisteredAtMs: number;
  postgresRegisteredAtMs: number;
  differenceMs: number;
};

type CounterDiscrepancy = {
  quizFingerprint: string;
  firestoreReportedCount: number | null;
  firestoreObservedCount: number;
  postgresReportedCount: number | null;
  postgresObservedCount: number;
  crossStoreObservedCountDifference: number;
};

const fingerprint = (value: string): string =>
  createHash("sha256").update(value).digest("hex").slice(0, 20);

const pairKey = (row: ReconciliationRegistration): string => `${row.quizId}\0${row.userId}`;
const normalizeStatus = (value: string): string => value.trim().toUpperCase();

function group(rows: ReconciliationRegistration[]): Map<string, ReconciliationRegistration[]> {
  const grouped = new Map<string, ReconciliationRegistration[]>();
  for (const row of rows) {
    const key = pairKey(row);
    const values = grouped.get(key) ?? [];
    values.push(row);
    grouped.set(key, values);
  }
  return grouped;
}

function issue(row: ReconciliationRegistration): RegistrationIssue {
  return {
    quizFingerprint: fingerprint(row.quizId),
    pairFingerprint: fingerprint(pairKey(row)),
    userFingerprint: fingerprint(row.userId),
    registrationFingerprint: fingerprint(row.id),
    paymentStatus: normalizeStatus(row.paymentStatus),
  };
}

/**
 * Compares Firestore's authoritative registration snapshot with the isolated
 * PostgreSQL representation. Identifiers are fingerprinted in the report by
 * default; names, emails and payment transaction identifiers are never emitted.
 */
export function buildRegistrationReconciliationReport(input: {
  firestoreRegistrations: ReconciliationRegistration[];
  postgresRegistrations: ReconciliationRegistration[];
  firestoreQuizzes: ReconciliationQuiz[];
  postgresQuizzes: ReconciliationQuiz[];
  timestampToleranceMs?: number;
  invalidFirestoreRegistrationCount?: number;
  invalidPostgresRegistrationCount?: number;
  generatedAt?: string;
}) {
  const tolerance = input.timestampToleranceMs ?? 5_000;
  if (!Number.isSafeInteger(tolerance) || tolerance < 0) {
    throw new Error("Timestamp tolerance must be a non-negative safe integer.");
  }

  const firestoreGroups = group(input.firestoreRegistrations);
  const postgresGroups = group(input.postgresRegistrations);
  const missingInPostgres: RegistrationIssue[] = [];
  const missingInFirestore: RegistrationIssue[] = [];
  const duplicateFirestorePairs: Array<RegistrationIssue & { count: number }> = [];
  const duplicatePostgresPairs: Array<RegistrationIssue & { count: number }> = [];
  const statusConflicts: StatusConflict[] = [];
  const transactionConflicts: Array<RegistrationIssue & { transactionIdsDiffer: true }> = [];
  const timestampConflicts: TimestampConflict[] = [];

  for (const [key, rows] of firestoreGroups) {
    if (rows.length > 1) duplicateFirestorePairs.push({ ...issue(rows[0]!), count: rows.length });
    if (!postgresGroups.has(key)) {
      for (const row of rows) missingInPostgres.push(issue(row));
    }
  }
  for (const [key, rows] of postgresGroups) {
    if (rows.length > 1) duplicatePostgresPairs.push({ ...issue(rows[0]!), count: rows.length });
    if (!firestoreGroups.has(key)) {
      for (const row of rows) missingInFirestore.push(issue(row));
    }
  }

  for (const [key, firestoreRows] of firestoreGroups) {
    const postgresRows = postgresGroups.get(key);
    if (!postgresRows) continue;
    // Duplicate groups are reported separately. Compare a stable first row so
    // the report remains deterministic without inventing a deduplication rule.
    const firestoreRow = [...firestoreRows].sort((a, b) => a.id.localeCompare(b.id))[0]!;
    const postgresRow = [...postgresRows].sort((a, b) => a.id.localeCompare(b.id))[0]!;
    const base = issue(firestoreRow);
    const firestoreStatus = normalizeStatus(firestoreRow.paymentStatus);
    const postgresStatus = normalizeStatus(postgresRow.paymentStatus);
    if (firestoreStatus !== postgresStatus) {
      statusConflicts.push({
        ...base,
        firestorePaymentStatus: firestoreStatus,
        postgresPaymentStatus: postgresStatus,
      });
    }
    const firestoreTransaction = firestoreRow.transactionId ?? null;
    const postgresTransaction = postgresRow.transactionId ?? null;
    if (firestoreTransaction !== postgresTransaction) {
      transactionConflicts.push({ ...base, transactionIdsDiffer: true });
    }
    if (typeof firestoreRow.registeredAtMs === "number" &&
        typeof postgresRow.registeredAtMs === "number") {
      const differenceMs = Math.abs(firestoreRow.registeredAtMs - postgresRow.registeredAtMs);
      if (differenceMs > tolerance) {
        timestampConflicts.push({
          ...base,
          firestoreRegisteredAtMs: firestoreRow.registeredAtMs,
          postgresRegisteredAtMs: postgresRow.registeredAtMs,
          differenceMs,
        });
      }
    }
  }

  const firestoreQuizMap = new Map(input.firestoreQuizzes.map((quiz) => [quiz.id, quiz]));
  const postgresQuizMap = new Map(input.postgresQuizzes.map((quiz) => [quiz.id, quiz]));
  const quizIds = new Set([
    ...firestoreQuizMap.keys(),
    ...postgresQuizMap.keys(),
    ...input.firestoreRegistrations.map((row) => row.quizId),
    ...input.postgresRegistrations.map((row) => row.quizId),
  ]);
  const firestoreCounts = new Map<string, number>();
  const postgresCounts = new Map<string, number>();
  for (const row of input.firestoreRegistrations) {
    firestoreCounts.set(row.quizId, (firestoreCounts.get(row.quizId) ?? 0) + 1);
  }
  for (const row of input.postgresRegistrations) {
    postgresCounts.set(row.quizId, (postgresCounts.get(row.quizId) ?? 0) + 1);
  }

  const counterDiscrepancies: CounterDiscrepancy[] = [];
  for (const quizId of [...quizIds].sort()) {
    const firestoreObservedCount = firestoreCounts.get(quizId) ?? 0;
    const postgresObservedCount = postgresCounts.get(quizId) ?? 0;
    const firestoreReportedCount = firestoreQuizMap.get(quizId)?.registeredCount ?? null;
    const postgresReportedCount = postgresQuizMap.get(quizId)?.registeredCount ?? null;
    if (firestoreReportedCount !== firestoreObservedCount ||
        postgresReportedCount !== postgresObservedCount ||
        firestoreObservedCount !== postgresObservedCount) {
      counterDiscrepancies.push({
        quizFingerprint: fingerprint(quizId),
        firestoreReportedCount,
        firestoreObservedCount,
        postgresReportedCount,
        postgresObservedCount,
        crossStoreObservedCountDifference: firestoreObservedCount - postgresObservedCount,
      });
    }
  }

  const invalidFirestoreRegistrationCount = input.invalidFirestoreRegistrationCount ?? 0;
  const invalidPostgresRegistrationCount = input.invalidPostgresRegistrationCount ?? 0;
  const issueCount = invalidFirestoreRegistrationCount + invalidPostgresRegistrationCount +
    missingInPostgres.length + missingInFirestore.length +
    duplicateFirestorePairs.length + duplicatePostgresPairs.length +
    statusConflicts.length + transactionConflicts.length +
    timestampConflicts.length + counterDiscrepancies.length;

  return {
    reportVersion: 1,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    mode: "READ_ONLY_RECONCILIATION",
    identifierPolicy: "SHA-256 fingerprints; no names, emails or transaction identifiers included.",
    timestampToleranceMs: tolerance,
    summary: {
      firestoreRegistrations: input.firestoreRegistrations.length,
      postgresRegistrations: input.postgresRegistrations.length,
      invalidFirestoreRegistrationRecords: invalidFirestoreRegistrationCount,
      invalidPostgresRegistrationRecords: invalidPostgresRegistrationCount,
      matchedPairs: [...firestoreGroups.keys()].filter((key) => postgresGroups.has(key)).length,
      missingInPostgres: missingInPostgres.length,
      missingInFirestore: missingInFirestore.length,
      duplicateFirestorePairs: duplicateFirestorePairs.length,
      duplicatePostgresPairs: duplicatePostgresPairs.length,
      paymentStatusConflicts: statusConflicts.length,
      transactionReferenceConflicts: transactionConflicts.length,
      timestampConflicts: timestampConflicts.length,
      counterDiscrepancies: counterDiscrepancies.length,
      issueCount,
      clean: issueCount === 0,
    },
    discrepancies: {
      missingInPostgres,
      missingInFirestore,
      duplicateFirestorePairs,
      duplicatePostgresPairs,
      statusConflicts,
      transactionConflicts,
      timestampConflicts,
      counterDiscrepancies,
    },
  };
}
