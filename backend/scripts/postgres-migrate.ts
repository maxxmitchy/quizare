import "dotenv/config";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const option = (name: string) => args.find((value) => value.startsWith(`${name}=`))?.slice(name.length + 1);
const fail = (message: string): never => { throw new Error(message); };
const sqlLiteral = (value: string) => "'" + value.replace(/'/g, "''") + "'";

function targetDatabase() {
  const url = (process.env.DATABASE_URL ?? process.env.QUIZARE_TEST_DATABASE_URL)?.trim();
  if (!url) fail("DATABASE_URL (or QUIZARE_TEST_DATABASE_URL) is required.");
  const parsed = new URL(url);
  const name = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (!/(migration|staging|sandbox|test)/i.test(name) || /production|prod/i.test(name)) {
    fail("Refusing to apply migrations to a database not clearly named migration, staging, sandbox or test.");
  }
  return { url, name };
}

function psql(url: string, commandArgs: string[]): string {
  const result = spawnSync("psql", [url, "-v", "ON_ERROR_STOP=1", ...commandArgs], {
    encoding: "utf8",
    stdio: "pipe",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) fail(`psql failed with exit code ${result.status}: ${String(result.stderr).slice(-2000)}`);
  return typeof result.stdout === "string" ? result.stdout.trim() : "";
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

  let applied = new Map<string, string>();
  const tableExists = psql(target.url, ["-At", "-c", "SELECT to_regclass('public.schema_migrations') IS NOT NULL"]);
  if (tableExists === "t") {
    const rows = psql(target.url, ["-At", "-F", "\t", "-c", "SELECT version, checksum FROM schema_migrations ORDER BY version"]);
    for (const line of rows.split("\n").filter(Boolean)) {
      const [version, checksum] = line.split("\t");
      if (version && checksum) applied.set(version, checksum);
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

  psql(target.url, ["-c", "CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, checksum char(64) NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())"]);
  const tempDir = await import("node:fs/promises").then((fs) => fs.mkdtemp(resolve(tmpdir(), "quizare-db-migrations-")));
  const completed: string[] = [];
  try {
    for (const migration of pending) {
      const file = resolve(tempDir, `${migration.version}.sql`);
      const sql = `BEGIN;\n${migration.sql}\nINSERT INTO schema_migrations (version, checksum) VALUES (${sqlLiteral(migration.version)}, ${sqlLiteral(migration.checksum)});\nCOMMIT;\n`;
      await writeFile(file, sql, { flag: "wx" });
      psql(target.url, ["-f", file]);
      completed.push(migration.version);
    }
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
  process.stdout.write(JSON.stringify({
    applied: completed,
    alreadyApplied: [...applied.keys()],
    targetDatabase: target.name,
  }, null, 2) + "\n");
}

main().catch((error: unknown) => {
  process.stderr.write(`PostgreSQL migration runner failed: ${error instanceof Error ? error.message : "Unknown error"}\n`);
  process.exitCode = 1;
});
