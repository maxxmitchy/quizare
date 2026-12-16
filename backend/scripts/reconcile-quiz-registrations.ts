import "dotenv/config";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { FieldPath } from "firebase-admin/firestore";
import { Pool } from "pg";
import { adminDb } from "../src/firebase.js";
import { config } from "../src/config.js";
import {
  AUTHORITATIVE_FIREBASE_PROJECT_ID,
} from "../src/firebase-init.js";
import {
  buildRegistrationReconciliationReport,
  type ReconciliationQuiz,
  type ReconciliationRegistration,
} from "../src/domain/registration-reconciliation.js";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const option = (name: string) => args.find((value) => value.startsWith(`${name}=`))?.slice(name.length + 1);
const fail = (message: string): never => { throw new Error(message); };
const PAGE_SIZE = 500;

function assertSourceApproval(): void {
  if (config.projectId !== AUTHORITATIVE_FIREBASE_PROJECT_ID) return;
  if (!flag("--allow-production-source") ||
      option("--confirm-source") !== AUTHORITATIVE_FIREBASE_PROJECT_ID ||
      process.env.QUIZARE_MIGRATION_APPROVED !== "true") {
    fail("Production Firestore reads require --allow-production-source, --confirm-source=quizare-prod and QUIZARE_MIGRATION_APPROVED=true.");
  }
}

function getStagingDatabase(): { url: string; name: string } {
  // DATABASE_URL takes precedence for explicit targets. Local development and CI
  // may use the isolated QUIZARE_TEST_DATABASE_URL without creating a cloud DB.
  const url = (process.env.DATABASE_URL ?? process.env.QUIZARE_TEST_DATABASE_URL ?? "").trim();
  if (!url) fail("DATABASE_URL or QUIZARE_TEST_DATABASE_URL is required for the PostgreSQL comparison target.");
  const parsed = new URL(url);
  const name = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (!/(migration|staging|sandbox|test)/i.test(name) || /production|prod/i.test(name)) {
    fail("Refusing to compare against a database not clearly named migration, staging, sandbox or test.");
  }
  return { url, name };
}

function timestampMs(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value && typeof value === "object" && "toMillis" in value &&
      typeof (value as { toMillis?: unknown }).toMillis === "function") {
    const result = (value as { toMillis: () => number }).toMillis();
    return Number.isFinite(result) ? result : null;
  }
  return null;
}

async function readFirestoreCollection(collectionName: string): Promise<FirebaseFirestore.QueryDocumentSnapshot[]> {
  const collection = adminDb.collection(collectionName);
  const documents: FirebaseFirestore.QueryDocumentSnapshot[] = [];
  let cursor: FirebaseFirestore.QueryDocumentSnapshot | null = null;
  while (true) {
    let query = collection.orderBy(FieldPath.documentId()).limit(PAGE_SIZE);
    if (cursor) query = query.startAfter(cursor);
    const page = await query.get();
    documents.push(...page.docs);
    if (page.size < PAGE_SIZE) break;
    cursor = page.docs[page.docs.length - 1] ?? null;
    if (!cursor) break;
  }
  return documents;
}

async function readFirestoreSnapshot(): Promise<{
  registrations: ReconciliationRegistration[];
  quizzes: ReconciliationQuiz[];
  invalidRegistrationCount: number;
}> {
  const [registrationDocs, quizDocs] = await Promise.all([
    readFirestoreCollection("quiz_registrations"),
    readFirestoreCollection("quizzes"),
  ]);
  const registrations: ReconciliationRegistration[] = [];
  let invalidRegistrationCount = 0;
  for (const doc of registrationDocs) {
    const data = doc.data();
    const quizId = typeof data.quizId === "string" ? data.quizId.trim() : "";
    const userId = typeof data.userId === "string" ? data.userId.trim() : "";
    if (!quizId || !userId) { invalidRegistrationCount += 1; continue; }
    registrations.push({
      id: doc.id,
      quizId,
      userId,
      paymentStatus: typeof data.paymentStatus === "string" ? data.paymentStatus : "UNKNOWN",
      transactionId: typeof data.transactionId === "string" ? data.transactionId : null,
      registeredAtMs: timestampMs(data.createdAt) ?? timestampMs(data.registeredAtMs) ?? timestampMs(data.createdAtMs),
    });
  }
  const quizzes = quizDocs.map((doc) => {
    const count = doc.data().registeredCount;
    return {
      id: doc.id,
      registeredCount: typeof count === "number" && Number.isSafeInteger(count) ? count : null,
    };
  });
  return { registrations, quizzes, invalidRegistrationCount };
}

async function readPostgresSnapshot(url: string): Promise<{
  registrations: ReconciliationRegistration[];
  quizzes: ReconciliationQuiz[];
  invalidRegistrationCount: number;
}> {
  const pool = new Pool({ connectionString: url, max: 2 });
  const client = await pool.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const [registrationsResult, quizzesResult] = await Promise.all([
      client.query<{
        id: string; quiz_id: string; user_id: string; payment_status: string;
        transaction_id: string | null; registered_at_ms: number | string;
      }>(
        "SELECT id, quiz_id, user_id, payment_status, transaction_id, registered_at_ms FROM quiz_registrations ORDER BY quiz_id, user_id, id",
      ),
      client.query<{ id: string; registered_count: number | string | null }>(
        "SELECT id, registered_count FROM quizzes ORDER BY id",
      ),
    ]);
    await client.query("COMMIT");
    const validRows = registrationsResult.rows.filter((row) =>
      typeof row.quiz_id === "string" && row.quiz_id.trim().length > 0 &&
      typeof row.user_id === "string" && row.user_id.trim().length > 0 &&
      typeof row.id === "string" && row.id.length > 0 &&
      typeof row.payment_status === "string" && row.payment_status.trim().length > 0 &&
      Number.isFinite(Number(row.registered_at_ms)),
    );
    return {
      invalidRegistrationCount: registrationsResult.rows.length - validRows.length,
      registrations: validRows.map((row) => ({
        id: row.id,
        quizId: row.quiz_id,
        userId: row.user_id,
        paymentStatus: row.payment_status,
        transactionId: row.transaction_id,
        registeredAtMs: Number(row.registered_at_ms),
      })),
      quizzes: quizzesResult.rows.map((row) => ({
        id: row.id,
        registeredCount: row.registered_count === null ? null : Number(row.registered_count),
      })),
    };
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch { /* preserve original error */ }
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

async function main(): Promise<void> {
  assertSourceApproval();
  const target = getStagingDatabase();
  const rawTolerance = option("--timestamp-tolerance-ms");
  const tolerance = rawTolerance === undefined ? 5_000 : Number(rawTolerance);
  if (!Number.isSafeInteger(tolerance) || tolerance < 0) {
    fail("--timestamp-tolerance-ms must be a non-negative safe integer.");
  }

  const [firestore, postgres] = await Promise.all([
    readFirestoreSnapshot(),
    readPostgresSnapshot(target.url),
  ]);
  const report = buildRegistrationReconciliationReport({
    firestoreRegistrations: firestore.registrations,
    postgresRegistrations: postgres.registrations,
    firestoreQuizzes: firestore.quizzes,
    postgresQuizzes: postgres.quizzes,
    timestampToleranceMs: tolerance,
    invalidFirestoreRegistrationCount: firestore.invalidRegistrationCount,
    invalidPostgresRegistrationCount: postgres.invalidRegistrationCount,
  });
  const output = {
    ...report,
    source: {
      firestoreProjectId: config.projectId,
      firestoreDatabaseId: config.firestoreDatabaseId,
      postgresTargetDatabase: target.name,
    },
  };
  const serialized = JSON.stringify(output, null, 2) + "\n";
  const outputPath = option("--output");
  if (outputPath) {
    const destination = resolve(outputPath);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, serialized, { flag: "wx", mode: 0o600 });
    process.stdout.write(JSON.stringify({
      reportWritten: true,
      output: destination,
      summary: report.summary,
      mode: report.mode,
    }, null, 2) + "\n");
  } else {
    process.stdout.write(serialized);
  }
  if (!report.summary.clean) process.exitCode = 2;
}

main().catch((error: unknown) => {
  process.stderr.write(`Registration reconciliation failed: ${error instanceof Error ? error.message : "Unknown error"}\n`);
  process.exitCode = 1;
});
