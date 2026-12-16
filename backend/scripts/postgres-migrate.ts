import "dotenv/config";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { Pool } from "pg";

process.umask(0o077);

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const option = (name: string) => args.find((value) => value.startsWith(`${name}=`))?.slice(name.length + 1);
const fail = (message: string): never => { throw new Error(message); };

function targetDatabase() {
  const url = (process.env.QUIZARE_LOCAL_DATABASE === "true"
    ? process.env.QUIZARE_TEST_DATABASE_URL ?? ""
    : process.env.DATABASE_URL ?? process.env.QUIZARE_TEST_DATABASE_URL ?? "").trim();
  if (!url) fail("DATABASE_URL (or QUIZARE_TEST_DATABASE_URL) is required.");
  const parsed = new URL(url);
  const name = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (!/(migration|staging|sandbox|test)/i.test(name) || /production|prod/i.test(name)) {
    fail("Refusing to apply migrations to a database not clearly named migration, staging, sandbox or test.");
  }
  return { url, name };
}

async function main(): Promise<void> {
  const target = targetDatabase();
  const migrationDirectory = resolve(process.cwd(), "migrations");
  const files = (await readdir(migrationDirectory))
    .filter((name) => /^\d{4}_[a-z0-9_-]+\.sql$/i.test(name))
    .sort();
  if (files.length === 0) fail("No numbered SQL migration files were found.");

  const applying = flag("--apply");
  if (applying && (option("--confirm-target") !== "quizare-migration-staging" ||
      process.env.QUIZARE_MIGRATION_APPROVED !== "true")) {
    fail("Migration writes require --confirm-target=quizare-migration-staging and QUIZARE_MIGRATION_APPROVED=true.");
  }

  const pool = new Pool({ connectionString: target.url, max: 2 });
  try {
    const exists = await pool.query("SELECT to_regclass('public.schema_migrations') IS NOT NULL AS present");
    const tableExists = exists.rows[0]?.present === true;
    const applied = new Map<string, string>();
    if (tableExists) {
      const rows = await pool.query("SELECT version, checksum FROM schema_migrations ORDER BY version");
      for (const row of rows.rows) {
        if (typeof row.version === "string" && typeof row.checksum === "string") {
          applied.set(row.version, row.checksum);
        }
      }
    }

    const pending: Array<{ version: string; checksum: string; sql: string }> = [];
    for (const file of files) {
      const version = file.replace(/\.sql$/i, "");
      const sql = await readFile(join(migrationDirectory, file), "utf8");
      const checksum = createHash("sha256").update(sql).digest("hex");
      const existing = applied.get(version);
      if (existing && existing !== checksum) {
        fail(`Applied migration ${version} has a different checksum. Do not edit applied migrations; create a new numbered migration.`);
      }
      if (!existing) pending.push({ version, checksum, sql });
    }

    if (!applying) {
      process.stdout.write(JSON.stringify({
        mode: "DRY_RUN",
        targetDatabase: target.name,
        applied: [...applied.keys()],
        pending: pending.map(({ version, checksum }) => ({ version, checksum })),
        message: "No database schema changes were made. Add explicit approval flags to apply against an isolated staging/test database.",
      }, null, 2) + "\n");
      return;
    }

    await pool.query("CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, checksum char(64) NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())");
    const completed: string[] = [];
    for (const migration of pending) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query(migration.sql);
        await client.query(
          "INSERT INTO schema_migrations (version, checksum) VALUES ($1,$2)",
          [migration.version, migration.checksum],
        );
        await client.query("COMMIT");
        completed.push(migration.version);
      } catch (error) {
        try { await client.query("ROLLBACK"); } catch { /* preserve original migration error */ }
        throw error;
      } finally {
        client.release();
      }
    }
    process.stdout.write(JSON.stringify({
      applied: completed,
      alreadyApplied: [...applied.keys()],
      targetDatabase: target.name,
    }, null, 2) + "\n");
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`PostgreSQL migration runner failed: ${error instanceof Error ? error.message : "Unknown error"}\n`);
  process.exitCode = 1;
});
