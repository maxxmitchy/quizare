import "dotenv/config";
import { Pool } from "pg";
import { PostgresReconciliationObservabilityRepository } from "../src/repositories/postgres-reconciliation-observability.repository.js";
import type { SqlPool } from "../src/repositories/postgres-learning-progress.repository.js";

function safeTarget(): { url: string; database: string } {
  const url = (process.env.QUIZARE_TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? "").trim();
  if (!url) throw new Error("QUIZARE_TEST_DATABASE_URL or DATABASE_URL is required.");
  const parsed = new URL(url);
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (!/(test|staging|migration|sandbox)/i.test(database) || /prod(uction)?/i.test(database)) {
    throw new Error("Refusing operational inspection of a database not clearly named test, staging, migration or sandbox.");
  }
  return { url, database };
}

async function main(): Promise<void> {
  const target = safeTarget();
  const pool = new Pool({ connectionString: target.url, max: 2, connectionTimeoutMillis: 5_000 });
  try {
    const nowMs = Date.now();
    const repository = new PostgresReconciliationObservabilityRepository(pool as unknown as SqlPool);
    const snapshot = await repository.snapshot({ nowMs, sinceMs: nowMs - 24 * 60 * 60 * 1000, runLimit: 20 });
    process.stdout.write(JSON.stringify({
      mode: "READ_ONLY",
      database: target.database,
      windowHours: 24,
      snapshot,
    }, null, 2) + "\n");
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`PostgreSQL reconciliation report failed: ${error instanceof Error ? error.message : "Unknown error"}\n`);
  process.exitCode = 1;
});
