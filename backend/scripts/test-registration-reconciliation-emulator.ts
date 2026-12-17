import "dotenv/config";
import { spawnSync } from "node:child_process";

const scenarios = [
  { name: "clean", expectedExitCode: 0, expected: (summary: Record<string, unknown>) => summary.clean === true },
  { name: "drift", expectedExitCode: 2, expected: (summary: Record<string, unknown>) => Number(summary.paymentStatusConflicts) > 0 && Number(summary.counterDiscrepancies) > 0 },
  { name: "missing-in-postgres", expectedExitCode: 2, expected: (summary: Record<string, unknown>) => Number(summary.missingInPostgres) > 0 },
  { name: "missing-in-firestore", expectedExitCode: 2, expected: (summary: Record<string, unknown>) => Number(summary.missingInFirestore) > 0 },
  { name: "duplicate-firestore", expectedExitCode: 2, expected: (summary: Record<string, unknown>) => Number(summary.duplicateFirestorePairs) > 0 },
  { name: "transaction", expectedExitCode: 2, expected: (summary: Record<string, unknown>) => Number(summary.transactionReferenceConflicts) > 0 },
  { name: "timestamp", expectedExitCode: 2, expected: (summary: Record<string, unknown>) => Number(summary.timestampConflicts) > 0 },
] as const;

function run(args: string[]) {
  const result = spawnSync("npx", ["tsx", ...args], {
    encoding: "utf8",
    env: process.env,
    maxBuffer: 10 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  return { status: result.status ?? 1, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

function cleanup(): void {
  const result = run(["scripts/seed-registration-reconciliation-fixtures.ts", "--cleanup"]);
  if (result.status !== 0) {
    throw new Error("Fixture cleanup failed (" + result.status + "): " + result.stderr + result.stdout);
  }
}

async function main(): Promise<void> {
  if (process.env.QUIZARE_E2E !== "true" ||
      process.env.FIREBASE_PROJECT_ID !== "demo-quizare" ||
      !process.env.FIREBASE_AUTH_EMULATOR_HOST ||
      !process.env.FIRESTORE_EMULATOR_HOST ||
      !process.env.QUIZARE_TEST_DATABASE_URL) {
    throw new Error("Emulator acceptance requires the demo-quizare Auth/Firestore emulators and QUIZARE_TEST_DATABASE_URL.");
  }

  const results: Array<{ scenario: string; exitCode: number; issueCount: number }> = [];
  try {
    for (const scenario of scenarios) {
      const seeded = run([
        "scripts/seed-registration-reconciliation-fixtures.ts",
        "--scenario=" + scenario.name,
        "--replace",
      ]);
      if (seeded.status !== 0) {
        throw new Error("Fixture scenario " + scenario.name + " failed to seed: " + seeded.stderr + seeded.stdout);
      }

      const reconciled = run(["scripts/reconcile-quiz-registrations.ts"]);
      if (reconciled.status !== scenario.expectedExitCode) {
        throw new Error("Scenario " + scenario.name + " expected exit " + scenario.expectedExitCode +
          " but received " + reconciled.status + ": " + reconciled.stderr + reconciled.stdout);
      }

      let report: { summary?: Record<string, unknown> };
      try { report = JSON.parse(reconciled.stdout) as { summary?: Record<string, unknown> }; }
      catch { throw new Error("Scenario " + scenario.name + " did not emit a JSON report: " + reconciled.stdout); }
      const summary = report.summary ?? {};
      if (!scenario.expected(summary)) {
        throw new Error("Scenario " + scenario.name + " did not produce its expected discrepancy: " + JSON.stringify(summary));
      }
      results.push({
        scenario: scenario.name,
        exitCode: reconciled.status,
        issueCount: Number(summary.issueCount ?? 0),
      });
    }
  } finally {
    cleanup();
  }

  process.stdout.write(JSON.stringify({
    accepted: true,
    scenarios: results,
    cleanup: "exact fixture IDs only",
    firestoreProject: "demo-quizare emulator",
    postgresTarget: "loopback quizare_test",
    productionAccess: false,
  }, null, 2) + "\n");
}

main().catch((error: unknown) => {
  process.stderr.write("Registration reconciliation emulator acceptance failed: " +
    (error instanceof Error ? error.message : "Unknown error") + "\n");
  process.exitCode = 1;
});
