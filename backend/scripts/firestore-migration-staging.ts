import "dotenv/config";
import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { once } from "node:events";
import { dirname, resolve } from "node:path";
import { tmpdir } from "node:os";
import { createInterface } from "node:readline";
import { spawnSync } from "node:child_process";
import { FieldPath } from "firebase-admin/firestore";

process.umask(0o077);

type ExportRow = {
  documentPath: string;
  collectionName: string;
  parentPath: string;
  documentId: string;
  payload: unknown;
  payloadSha256: string;
  sourceProjectId: string;
  sourceDatabaseId: string;
  exportedAt: string;
};

type ExportManifest = {
  formatVersion: 1;
  runId: string;
  sourceProjectId: string;
  sourceDatabaseId: string;
  exportedAt: string;
  documentCount: number;
  collectionCounts: Record<string, number>;
  exportSha256: string;
};

const PAGE_SIZE = 400;
const MAX_NESTING_DEPTH = 8;
const args = process.argv.slice(2);
const command = args[0] ?? "help";
const flag = (name: string) => args.includes(name);
const option = (name: string) => args.find((value) => value.startsWith(`${name}=`))?.slice(name.length + 1);
const fail = (message: string): never => { throw new Error(message); };

function serializeFirestoreValue(value: unknown): unknown {
  if (value === null || value === undefined) return value ?? null;
  if (value instanceof Date) return { __firestoreType: "date", iso: value.toISOString() };
  if (Buffer.isBuffer(value)) return { __firestoreType: "bytes", base64: value.toString("base64") };
  if (Array.isArray(value)) return value.map(serializeFirestoreValue);
  if (typeof value === "object") {
    const item = value as Record<string, unknown> & {
      seconds?: number; nanoseconds?: number; toDate?: () => Date;
      latitude?: number; longitude?: number; path?: string;
    };
    if (typeof item.seconds === "number" && typeof item.nanoseconds === "number" && typeof item.toDate === "function") {
      return { __firestoreType: "timestamp", seconds: item.seconds, nanoseconds: item.nanoseconds };
    }
    if (typeof item.latitude === "number" && typeof item.longitude === "number") {
      return { __firestoreType: "geopoint", latitude: item.latitude, longitude: item.longitude };
    }
    if (typeof item.path === "string" && typeof (item as { get?: unknown }).get === "function") {
      return { __firestoreType: "document_reference", path: item.path };
    }
    return Object.fromEntries(Object.entries(item).map(([key, nested]) => [key, serializeFirestoreValue(nested)]));
  }
  return value;
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

async function writeLine(stream: ReturnType<typeof createWriteStream>, line: string): Promise<void> {
  if (!stream.write(line)) await once(stream, "drain");
}

async function walkCollection(
  collection: FirebaseFirestore.CollectionReference,
  parentPath: string,
  depth: number,
  exportedAt: string,
  sourceProjectId: string,
  sourceDatabaseId: string,
  collectionCounts: Record<string, number>,
  emit: (row: ExportRow) => Promise<void>,
): Promise<number> {
  if (depth > MAX_NESTING_DEPTH) fail(`Firestore nesting exceeds the safe depth limit at ${collection.path}.`);
  let last: FirebaseFirestore.QueryDocumentSnapshot | null = null;
  let count = 0;
  while (true) {
    let query = collection.orderBy(FieldPath.documentId()).limit(PAGE_SIZE);
    if (last) query = query.startAfter(last);
    const page = await query.get();
    for (const document of page.docs) {
      const documentPath = document.ref.path;
      const payload = serializeFirestoreValue(document.data());
      const payloadText = JSON.stringify(payload);
      const row: ExportRow = {
        documentPath,
        collectionName: collection.id,
        parentPath,
        documentId: document.id,
        payload,
        payloadSha256: hash(payloadText),
        sourceProjectId,
        sourceDatabaseId,
        exportedAt,
      };
      await emit(row);
      count += 1;
      collectionCounts[collection.id] = (collectionCounts[collection.id] ?? 0) + 1;
      const children = await document.ref.listCollections();
      for (const child of children) {
        count += await walkCollection(child, documentPath, depth + 1, exportedAt, sourceProjectId, sourceDatabaseId, collectionCounts, emit);
      }
    }
    if (page.size < PAGE_SIZE) break;
    last = page.docs[page.docs.length - 1] ?? null;
    if (!last) break;
  }
  return count;
}

async function getSourceRuntime() {
  const [firebase, configModule, initModule] = await Promise.all([
    import("../src/firebase.js"),
    import("../src/config.js"),
    import("../src/firebase-init.js"),
  ]);
  return {
    adminDb: firebase.adminDb,
    projectId: configModule.config.projectId,
    databaseId: configModule.config.firestoreDatabaseId,
    authoritativeProjectId: initModule.AUTHORITATIVE_FIREBASE_PROJECT_ID,
  };
}

function assertProductionSourceApproval(projectId: string, authoritativeProjectId: string): void {
  if (projectId !== authoritativeProjectId) return;
  if (!flag("--allow-production-source") ||
      option("--confirm-source") !== authoritativeProjectId ||
      process.env.QUIZARE_MIGRATION_APPROVED !== "true") {
    fail("Production Firestore export is blocked. A separately approved run requires --allow-production-source, --confirm-source=quizare-prod and QUIZARE_MIGRATION_APPROVED=true.");
  }
}

async function inventory(): Promise<void> {
  const source = await getSourceRuntime();
  assertProductionSourceApproval(source.projectId, source.authoritativeProjectId);
  const counts: Record<string, number> = {};
  let documentCount = 0;
  const collections = await source.adminDb.listCollections();
  for (const collection of collections) {
    documentCount += await walkCollection(collection, "", 0, new Date().toISOString(),
      source.projectId, source.databaseId, counts, async () => {});
  }
  process.stdout.write(JSON.stringify({
    mode: "READ_ONLY_INVENTORY",
    sourceProjectId: source.projectId,
    sourceDatabaseId: source.databaseId,
    documentCount,
    collectionCounts: counts,
  }, null, 2) + "\n");
}

async function exportSnapshot(): Promise<void> {
  const source = await getSourceRuntime();
  assertProductionSourceApproval(source.projectId, source.authoritativeProjectId);
  if (!flag("--write")) fail("Export writes are disabled by default. Add --write to create a local JSONL snapshot.");
  const output = resolve(option("--output") ?? fail("Provide --output=/absolute/or/relative/path.jsonl."));
  const manifestPath = resolve(option("--manifest") ?? `${output}.manifest.json`);
  await mkdir(dirname(output), { recursive: true });
  const exportedAt = new Date().toISOString();
  const runId = randomUUID();
  const collectionCounts: Record<string, number> = {};
  const fileHash = createHash("sha256");
  const stream = createWriteStream(output, { encoding: "utf8", flags: "wx", mode: 0o600 });
  let documentCount = 0;
  try {
    for (const collection of await source.adminDb.listCollections()) {
      documentCount += await walkCollection(collection, "", 0, exportedAt,
        source.projectId, source.databaseId, collectionCounts, async (row) => {
          const line = JSON.stringify(row) + "\n";
          fileHash.update(line);
          await writeLine(stream, line);
        });
    }
    stream.end();
    await once(stream, "finish");
  } catch (error) {
    stream.destroy();
    throw error;
  }
  const manifest: ExportManifest = {
    formatVersion: 1,
    runId,
    sourceProjectId: source.projectId,
    sourceDatabaseId: source.databaseId,
    exportedAt,
    documentCount,
    collectionCounts,
    exportSha256: fileHash.digest("hex"),
  };
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  process.stdout.write(JSON.stringify({ output, manifestPath, ...manifest }, null, 2) + "\n");
}


async function validateSnapshot(): Promise<ExportManifest> {
  const input = resolve(option("--input") ?? fail("Provide --input=export.jsonl."));
  const manifestPath = resolve(option("--manifest") ?? `${input}.manifest.json`);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as ExportManifest;
  if (manifest.formatVersion !== 1 || !manifest.runId || !manifest.sourceProjectId ||
      !manifest.sourceDatabaseId || !/^[a-f0-9]{64}$/.test(manifest.exportSha256)) {
    fail("Export manifest is invalid or unsupported.");
  }
  const digest = createHash("sha256");
  const counts: Record<string, number> = {};
  let documentCount = 0;
  const lines = createInterface({ input: createReadStream(input), crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line.trim()) continue;
    const row = JSON.parse(line) as ExportRow;
    if (!row.documentPath || !row.collectionName || !row.documentId ||
        row.sourceProjectId !== manifest.sourceProjectId ||
        row.sourceDatabaseId !== manifest.sourceDatabaseId ||
        hash(JSON.stringify(row.payload)) !== row.payloadSha256) {
      fail(`Export row failed identity or payload checksum validation at line ${documentCount + 1}.`);
    }
    digest.update(line + "\n");
    counts[row.collectionName] = (counts[row.collectionName] ?? 0) + 1;
    documentCount += 1;
  }
  if (documentCount !== manifest.documentCount || digest.digest("hex") !== manifest.exportSha256 ||
      JSON.stringify(counts) !== JSON.stringify(manifest.collectionCounts)) {
    fail("Export manifest count, collection summary or file checksum does not match the JSONL snapshot.");
  }
  process.stdout.write(JSON.stringify({ valid: true, documentCount, collectionCounts: counts, exportSha256: manifest.exportSha256 }, null, 2) + "\n");
  return manifest;
}

function sqlLiteral(value: string): string {
  return "'" + value.replace(/'/g, "''") + "'";
}

async function stageSnapshot(): Promise<void> {
  const manifest = await validateSnapshot();
  if (!flag("--apply") || process.env.QUIZARE_MIGRATION_APPROVED !== "true" ||
      option("--confirm-target") !== "quizare-migration-staging") {
    fail("PostgreSQL staging writes are blocked. Require --apply, --confirm-target=quizare-migration-staging and QUIZARE_MIGRATION_APPROVED=true.");
  }
  const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
  if (!databaseUrl) fail("DATABASE_URL is required for the explicitly approved staging import.");
  const parsed = new URL(databaseUrl);
  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (!/(migration|staging|sandbox|test)/i.test(databaseName) || /production|prod/i.test(databaseName)) {
    fail("Refusing to stage into a database whose name is not clearly marked migration, staging, sandbox or test.");
  }
  const input = resolve(option("--input")!);
  const tempDir = await import("node:fs/promises").then((fs) => fs.mkdtemp(resolve(tmpdir(), "quizare-migration-")));
  const sqlPath = resolve(tempDir, "stage.sql");
  try {
    const sql = createWriteStream(sqlPath, { encoding: "utf8", flags: "wx" });
    await writeLine(sql, `BEGIN;\nCREATE TABLE IF NOT EXISTS migration_staging_documents (document_path text PRIMARY KEY, run_id text NOT NULL, collection_name text NOT NULL, parent_path text NOT NULL, document_id text NOT NULL, payload jsonb NOT NULL, payload_sha256 char(64) NOT NULL, source_project_id text NOT NULL, source_database_id text NOT NULL, exported_at timestamptz NOT NULL, staged_at timestamptz NOT NULL DEFAULT now());\nCREATE TABLE IF NOT EXISTS migration_staging_runs (run_id text PRIMARY KEY, source_project_id text NOT NULL, source_database_id text NOT NULL, exported_at timestamptz NOT NULL, document_count bigint NOT NULL CHECK (document_count >= 0), collection_counts jsonb NOT NULL, export_sha256 char(64) NOT NULL, status text NOT NULL CHECK (status IN ('EXPORTED','STAGED','RECONCILED','REJECTED')), created_at timestamptz NOT NULL DEFAULT now());\nCREATE INDEX IF NOT EXISTS migration_staging_run_id_idx ON migration_staging_documents (run_id, document_path);\n`);
    const lines = createInterface({ input: createReadStream(input), crlfDelay: Infinity });
    for await (const line of lines) {
      if (!line.trim()) continue;
      const row = JSON.parse(line) as ExportRow;
      await writeLine(sql,
        `INSERT INTO migration_staging_documents (document_path, run_id, collection_name, parent_path, document_id, payload, payload_sha256, source_project_id, source_database_id, exported_at) VALUES (${sqlLiteral(row.documentPath)}, ${sqlLiteral(manifest.runId)}, ${sqlLiteral(row.collectionName)}, ${sqlLiteral(row.parentPath)}, ${sqlLiteral(row.documentId)}, ${sqlLiteral(JSON.stringify(row.payload))}::jsonb, ${sqlLiteral(row.payloadSha256)}, ${sqlLiteral(row.sourceProjectId)}, ${sqlLiteral(row.sourceDatabaseId)}, ${sqlLiteral(row.exportedAt)}) ON CONFLICT (document_path) DO UPDATE SET run_id = EXCLUDED.run_id, payload = EXCLUDED.payload, payload_sha256 = EXCLUDED.payload_sha256, source_project_id = EXCLUDED.source_project_id, source_database_id = EXCLUDED.source_database_id, exported_at = EXCLUDED.exported_at, staged_at = now();\n`,
      );
    }
    await writeLine(sql,
      `INSERT INTO migration_staging_runs (run_id, source_project_id, source_database_id, exported_at, document_count, collection_counts, export_sha256, status) VALUES (${sqlLiteral(manifest.runId)}, ${sqlLiteral(manifest.sourceProjectId)}, ${sqlLiteral(manifest.sourceDatabaseId)}, ${sqlLiteral(manifest.exportedAt)}, ${manifest.documentCount}, ${sqlLiteral(JSON.stringify(manifest.collectionCounts))}::jsonb, ${sqlLiteral(manifest.exportSha256)}, 'STAGED') ON CONFLICT (run_id) DO NOTHING;\nCOMMIT;\n`,
    );
    sql.end();
    await once(sql, "finish");
    const result = spawnSync("psql", [databaseUrl, "-v", "ON_ERROR_STOP=1", "-f", sqlPath], { stdio: "inherit" });
    if (result.error) throw result.error;
    if (result.status !== 0) fail(`psql staging import failed with exit code ${result.status}.`);
    process.stdout.write(JSON.stringify({ staged: true, runId: manifest.runId, documentCount: manifest.documentCount, targetDatabase: databaseName }, null, 2) + "\n");
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

async function main(): Promise<void> {
  if (command === "inventory") return inventory();
  if (command === "export") return exportSnapshot();
  if (command === "validate") { await validateSnapshot(); return; }
  if (command === "stage") return stageSnapshot();
  process.stdout.write(
    "Quizare Firestore migration staging tool\n\n" +
    "Commands:\n" +
    "  inventory                         Read-only recursive collection/document counts\n" +
    "  export --write --output=FILE      Write JSONL + checksum manifest locally\n" +
    "  validate --input=FILE             Verify payload hashes, counts and file checksum\n" +
    "  stage --input=FILE --apply        Import to PostgreSQL staging_documents only\n\n" +
    "Production export requires --allow-production-source, --confirm-source=quizare-prod and QUIZARE_MIGRATION_APPROVED=true.\n" +
    "PostgreSQL staging requires --confirm-target=quizare-migration-staging and QUIZARE_MIGRATION_APPROVED=true.\n" +
    "No command migrates into live application tables or changes the active Firestore source.\n",
  );
}

main().catch((error: unknown) => {
  process.stderr.write(`Migration tool failed: ${error instanceof Error ? error.message : "Unknown error"}\n`);
  process.exitCode = 1;
});
