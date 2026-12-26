import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import test from "node:test";

const require = createRequire(import.meta.url);
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

async function runValidation(input: string) {
  const script = fileURLToPath(new URL("./firestore-migration-staging.ts", import.meta.url));
  const tsx = resolve(dirname(require.resolve("tsx/package.json")), "dist/cli.mjs");
  return spawnSync(process.execPath, [tsx, script, "validate", `--input=${input}`], {
    cwd: process.cwd(),
    encoding: "utf8",
    env: { ...process.env, FIREBASE_PROJECT_ID: "", NODE_ENV: "test" },
  });
}

test("migration snapshot validator accepts a matching JSONL manifest", async () => {
  const directory = await mkdtemp(resolve(tmpdir(), "quizare-migration-test-"));
  const input = resolve(directory, "snapshot.jsonl");
  try {
    const payload = { status: "completed", score: 42 };
    const row = {
      documentPath: "quizzes/q1",
      collectionName: "quizzes",
      parentPath: "",
      documentId: "q1",
      payload,
      payloadSha256: sha256(JSON.stringify(payload)),
      sourceProjectId: "demo-quizare",
      sourceDatabaseId: "(default)",
      exportedAt: "2026-12-16T00:00:00.000Z",
    };
    const line = JSON.stringify(row) + "\n";
    const manifest = {
      formatVersion: 1,
      runId: "test-run",
      sourceProjectId: "demo-quizare",
      sourceDatabaseId: "(default)",
      exportedAt: row.exportedAt,
      documentCount: 1,
      collectionCounts: { quizzes: 1 },
      exportSha256: sha256(line),
    };
    await writeFile(input, line);
    await writeFile(`${input}.manifest.json`, JSON.stringify(manifest));
    const result = await runValidation(input);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.match(result.stdout, /"valid": true/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("migration snapshot validator rejects tampered payloads", async () => {
  const directory = await mkdtemp(resolve(tmpdir(), "quizare-migration-test-"));
  const input = resolve(directory, "snapshot.jsonl");
  try {
    const payload = { status: "completed" };
    const row = {
      documentPath: "quizzes/q2",
      collectionName: "quizzes",
      parentPath: "",
      documentId: "q2",
      payload,
      payloadSha256: sha256(JSON.stringify(payload)),
      sourceProjectId: "demo-quizare",
      sourceDatabaseId: "(default)",
      exportedAt: "2026-12-16T00:00:00.000Z",
    };
    const tamperedLine = JSON.stringify({ ...row, payload: { status: "changed" } }) + "\n";
    const manifest = {
      formatVersion: 1,
      runId: "test-run-tampered",
      sourceProjectId: "demo-quizare",
      sourceDatabaseId: "(default)",
      exportedAt: row.exportedAt,
      documentCount: 1,
      collectionCounts: { quizzes: 1 },
      exportSha256: sha256(tamperedLine),
    };
    await writeFile(input, tamperedLine);
    await writeFile(`${input}.manifest.json`, JSON.stringify(manifest));
    const result = await runValidation(input);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /checksum validation/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
