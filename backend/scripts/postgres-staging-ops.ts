import "dotenv/config";
import { access, mkdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { spawnSync } from "node:child_process";

process.umask(0o077);

const args = process.argv.slice(2);
const command = args[0] ?? "help";
const flag = (name: string) => args.includes(name);
const option = (name: string) => args.find((value) => value.startsWith(`${name}=`))?.slice(name.length + 1);
const fail = (message: string): never => { throw new Error(message); };
const sqlLiteral = (value: string) => "'" + value.replace(/'/g, "''") + "'";

function targetDatabase(): { url: string; name: string } {
  const url = (process.env.DATABASE_URL ?? "").trim();
  if (!url) fail("DATABASE_URL is required.");
  const parsed = new URL(url);
  const name = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (!/(migration|staging|sandbox|test)/i.test(name) || /production|prod/i.test(name)) {
    fail("Refusing to operate on a database not clearly named migration, staging, sandbox or test.");
  }
  return { url, name };
}

function requireApproval(confirmTarget: string): void {
  if (!flag("--apply") || option("--confirm-target") !== confirmTarget ||
      process.env.QUIZARE_MIGRATION_APPROVED !== "true") {
    fail(`This operation requires --apply, --confirm-target=${confirmTarget} and QUIZARE_MIGRATION_APPROVED=true.`);
  }
}

function run(binary: string, commandArgs: string[], inherit = true): string {
  const result = spawnSync(binary, commandArgs, {
    encoding: "utf8",
    stdio: inherit ? "inherit" : "pipe",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) fail(`${binary} failed with exit code ${result.status}.`);
  return typeof result.stdout === "string" ? result.stdout.trim() : "";
}

function psqlQuery(url: string, query: string): string {
  return run("psql", [url, "-v", "ON_ERROR_STOP=1", "-At", "-F", "\t", "-c", query], false);
}

async function backup(): Promise<void> {
  requireApproval("quizare-backup-staging");
  const target = targetDatabase();
  const output = resolve(option("--output") ?? fail("Provide --output=/path/to/backup.dump."));
  await mkdir(dirname(output), { recursive: true });
  try { await access(output); fail("Backup output already exists; choose a new path rather than overwriting it."); }
  catch (error) {
    if (error instanceof Error && error.message.startsWith("Backup output already exists")) throw error;
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  run("pg_dump", ["--format=custom", "--no-owner", "--no-acl", "--file", output, target.url]);
  run("pg_restore", ["--list", output], false);
  process.stdout.write(JSON.stringify({ backupCreated: true, verified: true, targetDatabase: target.name, output }, null, 2) + "\n");
}

function verifyBackup(): void {
  const input = resolve(option("--input") ?? fail("Provide --input=/path/to/backup.dump."));
  run("pg_restore", ["--list", input], false);
  process.stdout.write(JSON.stringify({ backupReadable: true, input }, null, 2) + "\n");
}

async function reconcile(): Promise<void> {
  const target = targetDatabase();
  const runId = option("--run-id") ?? fail("Provide --run-id=... .");
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(runId)) fail("Migration run ID has an invalid format.");
  const manifestPath = resolve(option("--manifest") ?? fail("Provide --manifest=/path/to/export.manifest.json."));
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as {
    runId?: string;
    sourceProjectId?: string;
    sourceDatabaseId?: string;
    documentCount?: number;
    exportSha256?: string;
  };
  if (manifest.runId !== runId) fail("The supplied manifest runId does not match --run-id.");
  const query = `SELECT r.document_count::text, r.export_sha256, r.source_project_id, r.source_database_id, COUNT(d.document_path)::text, COUNT(DISTINCT d.document_path)::text, COUNT(*) FILTER (WHERE d.source_project_id = r.source_project_id)::text, COUNT(*) FILTER (WHERE d.source_database_id = r.source_database_id)::text, COUNT(*) FILTER (WHERE d.payload_sha256 ~ '^[0-9a-f]{64}$')::text FROM migration_staging_runs r LEFT JOIN migration_staging_documents d ON d.run_id = r.run_id WHERE r.run_id = ${sqlLiteral(runId)} GROUP BY r.run_id`;
  const output = psqlQuery(target.url, query);
  if (!output) fail("The requested migration run does not exist in this staging database.");
  const [expectedRaw, storedHash, sourceProject, sourceDatabase, actualRaw, distinctRaw, projectMatchesRaw, databaseMatchesRaw, validHashesRaw] = output.split("\\t");
  const expected = Number(expectedRaw);
  const actual = Number(actualRaw);
  const distinctPaths = Number(distinctRaw);
  const projectMatches = Number(projectMatchesRaw);
  const databaseMatches = Number(databaseMatchesRaw);
  const validHashes = Number(validHashesRaw);
  const manifestMatches = manifest.documentCount === expected &&
    manifest.exportSha256 === storedHash &&
    manifest.sourceProjectId === sourceProject &&
    manifest.sourceDatabaseId === sourceDatabase;
  const valid = manifestMatches && expected === actual && actual === distinctPaths &&
    projectMatches === actual && databaseMatches === actual && validHashes === actual;
  process.stdout.write(JSON.stringify({
    reconciled: valid,
    runId,
    targetDatabase: target.name,
    manifestMatches,
    expectedDocuments: expected,
    stagedDocuments: actual,
    distinctDocumentPaths: distinctPaths,
    sourceProjectMatches: projectMatches,
    sourceDatabaseMatches: databaseMatches,
    rowsWithValidPayloadHashes: validHashes,
  }, null, 2) + "\\n");
  if (!valid) process.exitCode = 2;
}

async function rollbackStagingRun(): Promise<void> {
  requireApproval("quizare-migration-staging");
  const target = targetDatabase();
  const runId = option("--run-id") ?? fail("Provide --run-id=... .");
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(runId)) fail("Migration run ID has an invalid format.");
  const sql = `BEGIN; DELETE FROM migration_staging_documents WHERE run_id = ${sqlLiteral(runId)}; UPDATE migration_staging_runs SET status = 'REJECTED' WHERE run_id = ${sqlLiteral(runId)}; COMMIT;`;
  run("psql", [target.url, "-v", "ON_ERROR_STOP=1", "-c", sql]);
  process.stdout.write(JSON.stringify({ stagingRollback: true, runId, targetDatabase: target.name }, null, 2) + "\n");
}

function restoreTestBackup(): void {
  requireApproval("quizare-restore-test");
  const target = targetDatabase();
  if (!/restore-test/i.test(target.name)) fail("Restore target database name must explicitly contain restore-test.");
  const input = resolve(option("--input") ?? fail("Provide --input=/path/to/backup.dump."));
  run("pg_restore", ["--no-owner", "--no-acl", "--clean", "--if-exists", "--dbname", target.url, input]);
  process.stdout.write(JSON.stringify({ restoredToIsolatedTarget: true, targetDatabase: target.name, input }, null, 2) + "\n");
}

function help(): void {
  process.stdout.write(
    "Quizare PostgreSQL staging operations\n\n" +
    "  reconcile --run-id=ID                   Read-only counts/path/source reconciliation\n" +
    "  backup --apply --confirm-target=quizare-backup-staging --output=FILE\n" +
    "  verify-backup --input=FILE              Verify custom-format dump readability\n" +
    "  restore-test --apply --confirm-target=quizare-restore-test --input=FILE\n" +
    "  rollback --apply --confirm-target=quizare-migration-staging --run-id=ID\n\n" +
    "All database operations are restricted to database names containing migration, staging, sandbox, test or restore-test; production targets are rejected.\n" +
    "Write operations require QUIZARE_MIGRATION_APPROVED=true and explicit confirmation flags.\n" +
    "Rollback deletes only staging rows for the named run; it never touches application tables or Firestore.\n",
  );
}

async function main(): Promise<void> {
  if (command === "reconcile") return reconcile();
  if (command === "backup") return backup();
  if (command === "verify-backup") return verifyBackup();
  if (command === "restore-test") return restoreTestBackup();
  if (command === "rollback") return rollbackStagingRun();
  help();
}

main().catch((error: unknown) => {
  process.stderr.write(`PostgreSQL staging operation failed: ${error instanceof Error ? error.message : "Unknown error"}\n`);
  process.exitCode = 1;
});
