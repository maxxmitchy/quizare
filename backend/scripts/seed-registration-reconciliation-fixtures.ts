import "dotenv/config";
import { Pool } from "pg";
import {
  REGISTRATION_RECONCILIATION_FIXTURE_PREFIX,
  REGISTRATION_RECONCILIATION_SCENARIOS,
  registrationReconciliationFixture,
  registrationReconciliationFixtureDocumentIds,
} from "../src/domain/registration-reconciliation-fixtures.js";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const option = (name: string) => args.find((value) => value.startsWith(name + "="))?.slice(name.length + 1);
const fail = (message: string): never => { throw new Error(message); };
type Scenario = typeof REGISTRATION_RECONCILIATION_SCENARIOS[number];

function assertLoopbackHost(value: string | undefined, label: string): void {
  if (!value) fail(label + " is required.");
  const parsed = new URL("http://" + value);
  const hostname = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!["localhost", "127.0.0.1", "::1"].includes(hostname)) {
    fail(label + " must point to localhost, 127.0.0.1 or ::1; remote emulator hosts are refused.");
  }
}

function assertLocalEnvironment(): { databaseUrl: string } {
  if (process.env.QUIZARE_E2E !== "true" ||
      process.env.FIREBASE_PROJECT_ID !== "demo-quizare" ||
      (process.env.NODE_ENV ?? "development") === "production" ||
      process.env.QUIZARE_ALLOW_PRODUCTION_FIREBASE === "true") {
    fail('Fixtures require QUIZARE_E2E=true, FIREBASE_PROJECT_ID="demo-quizare", non-production NODE_ENV, and no production Firebase override.');
  }
  assertLoopbackHost(process.env.FIRESTORE_EMULATOR_HOST, "FIRESTORE_EMULATOR_HOST");
  assertLoopbackHost(process.env.FIREBASE_AUTH_EMULATOR_HOST, "FIREBASE_AUTH_EMULATOR_HOST");
  const databaseUrl = (process.env.QUIZARE_TEST_DATABASE_URL ?? "").trim();
  if (!databaseUrl) fail("QUIZARE_TEST_DATABASE_URL is required; DATABASE_URL fallback is deliberately disabled.");
  const parsed = new URL(databaseUrl);
  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (!["quizare_test", "quizare_reconciliation_test"].includes(databaseName) ||
      !["localhost", "127.0.0.1", "::1"].includes(parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase())) {
    fail('The fixture seeder only permits the loopback PostgreSQL databases named "quizare_test" or "quizare_reconciliation_test".');
  }
  return { databaseUrl };
}

async function main(): Promise<void> {
  const { databaseUrl } = assertLocalEnvironment();
  const scenario = (option("--scenario") ?? "clean") as Scenario;
  if (!(REGISTRATION_RECONCILIATION_SCENARIOS as readonly string[]).includes(scenario)) {
    fail("--scenario must be one of: " + REGISTRATION_RECONCILIATION_SCENARIOS.join(", ") + ".");
  }
  const cleanupOnly = flag("--cleanup");
  const replace = flag("--replace");
  if (cleanupOnly && replace) fail("Use either --cleanup or --replace, not both.");

  const [{ adminDb }, { config }] = await Promise.all([
    import("../src/firebase.js"),
    import("../src/config.js"),
  ]);
  if (!config.e2eMode || config.projectId !== "demo-quizare") fail("Firebase configuration did not resolve to the demo-quizare emulator project.");

  const pool = new Pool({ connectionString: databaseUrl, max: 1 });
  const quiz = registrationReconciliationFixture.quiz;
  const registrations = registrationReconciliationFixture.registrations;
  const firestoreRefs = registrationReconciliationFixtureDocumentIds.map(({ collection, id }) =>
    adminDb.collection(collection).doc(id),
  );

  async function cleanup(): Promise<void> {
    const batch = adminDb.batch();
    for (const reference of firestoreRefs) batch.delete(reference);
    await batch.commit();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("DELETE FROM quiz_registrations WHERE id = ANY($1::text[])", [registrations.map((registration) => registration.id)]);
      await client.query("DELETE FROM quizzes WHERE id = $1", [quiz.id]);
      await client.query("COMMIT");
    } catch (error) {
      try { await client.query("ROLLBACK"); } catch { /* preserve original error */ }
      throw error;
    } finally { client.release(); }
  }

  try {
    if (cleanupOnly || replace) await cleanup();
    if (cleanupOnly) {
      process.stdout.write(JSON.stringify({ cleaned: true, fixturePrefix: REGISTRATION_RECONCILIATION_FIXTURE_PREFIX, scope: "exact fixture document and row IDs only" }, null, 2) + "\n");
      return;
    }
    const [existingFirestore, existingPostgres] = await Promise.all([
      Promise.all(firestoreRefs.map((reference) => reference.get())),
      pool.query("SELECT id FROM quizzes WHERE id = $1 UNION ALL SELECT id FROM quiz_registrations WHERE id = ANY($2::text[])", [quiz.id, registrations.map((registration) => registration.id)]),
    ]);
    if (existingFirestore.some((snapshot) => snapshot.exists) || existingPostgres.rowCount) fail("Fixture IDs already exist. Use --replace to replace only this fixture's exact IDs.");

    const firestoreBatch = adminDb.batch();
    firestoreBatch.set(adminDb.collection("quizzes").doc(quiz.id), {
      status: quiz.status, challengeType: quiz.challengeType, creatorId: quiz.creatorId,
      visibility: quiz.visibility, startTimeMs: quiz.startTimeMs,
      registrationDeadlineMs: quiz.registrationDeadlineMs, entryFeeMinor: quiz.entryFeeMinor,
      registeredCount: scenario === "drift" ? 1 : quiz.registeredCount, title: quiz.title,
    });
    for (const [index, registration] of registrations.entries()) {
      if (scenario === "missing-in-firestore" && index === 1) continue;
      firestoreBatch.set(adminDb.collection("quiz_registrations").doc(registration.id), {
        quizId: registration.quizId, userId: registration.userId, paymentStatus: registration.paymentStatus,
        transactionId: registration.transactionId, registeredAtMs: registration.registeredAtMs,
      });
    }
    if (scenario === "duplicate-firestore") {
      const duplicate = registrations[0]!;
      const duplicateId = registrationReconciliationFixtureDocumentIds.at(-1)!.id;
      firestoreBatch.set(adminDb.collection("quiz_registrations").doc(duplicateId), {
        quizId: duplicate.quizId, userId: duplicate.userId, paymentStatus: duplicate.paymentStatus,
        transactionId: duplicate.transactionId, registeredAtMs: duplicate.registeredAtMs,
      });
    }
    await firestoreBatch.commit();

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "INSERT INTO quizzes (id,status,challenge_type,creator_id,visibility,start_time_ms,registration_deadline_ms,entry_fee_minor,registered_count,title) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
        [quiz.id,quiz.status,quiz.challengeType,quiz.creatorId,quiz.visibility,quiz.startTimeMs,quiz.registrationDeadlineMs,quiz.entryFeeMinor,scenario === "drift" ? 1 : quiz.registeredCount,quiz.title],
      );
      for (const [index, registration] of registrations.entries()) {
        if (scenario === "missing-in-postgres" && index === 1) continue;
        const paymentStatus = scenario === "drift" && index === 0 ? "PENDING" : registration.paymentStatus;
        const transactionId = scenario === "transaction" && index === 1 ? "deliberately-different-local-reference" : registration.transactionId;
        const registeredAtMs = scenario === "timestamp" && index === 1 ? registration.registeredAtMs + 60_000 : registration.registeredAtMs;
        await client.query(
          "INSERT INTO quiz_registrations (id,quiz_id,user_id,payment_status,transaction_id,registered_at_ms,source_payload) VALUES ($1,$2,$3,$4,$5,$6,'{}'::jsonb)",
          [registration.id,registration.quizId,registration.userId,paymentStatus,transactionId,registeredAtMs],
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      try { await client.query("ROLLBACK"); } catch { /* preserve original error */ }
      const rollbackBatch=adminDb.batch(); for(const reference of firestoreRefs) rollbackBatch.delete(reference); await rollbackBatch.commit();
      throw error;
    } finally { client.release(); }

    process.stdout.write(JSON.stringify({
      seeded:true,scenario,fixturePrefix:REGISTRATION_RECONCILIATION_FIXTURE_PREFIX,
      quizCount:1,
      firestoreRegistrationCount: scenario === "missing-in-firestore" ? 1 : scenario === "duplicate-firestore" ? 3 : 2,
      postgresRegistrationCount: scenario === "missing-in-postgres" ? 1 : 2,
      nextCommand:"npm run reconcile:registrations",
      cleanupCommand:"npm run seed:reconciliation-fixtures -- --cleanup",
      productionFirestoreAccess:false,firestoreWrites:"demo-quizare emulator only",postgresTarget:"loopback quizare_test only",
    },null,2)+"\n");
  } finally { await pool.end(); }
}
main().catch((error:unknown)=>{process.stderr.write("Registration fixture seeder failed: " + (error instanceof Error?error.message:"Unknown error") + "\n");process.exitCode=1;});
