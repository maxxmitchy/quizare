import { adminDb } from "../firebase.js";
import { config } from "../config.js";
import { ArtifactFileStore } from "../repositories/artifact-file-store.js";
import { createPrivateObjectStorage } from "../storage/private-object-storage.js";
import { classifyArtifactFileForReconciliation } from "../domain/artifact-file-reconciliation.js";

const args = new Set(process.argv.slice(2));
const apply = args.has("--apply");
const readNumber = (prefix: string, fallback: number, min: number, max: number) => {
  const raw = process.argv.slice(2).find((arg) => arg.startsWith(prefix));
  if (!raw) return fallback;
  const value = Number(raw.slice(prefix.length));
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`Invalid ${prefix.slice(0, -1)} value.`);
  }
  return value;
};

async function main() {
  const limit = readNumber("--limit=", 100, 1, 500);
  const ageMinutes = readNumber("--age-minutes=", 60, 1, 60 * 24 * 30);
  const cutoffMs = Date.now() - ageMinutes * 60_000;
  const store = new ArtifactFileStore(adminDb);
  const storage = createPrivateObjectStorage(config.privateStorage);
  const candidates = await store.listReconciliationCandidates(cutoffMs, limit);
  const summary = { inspected: candidates.length, recovered: 0, deleted: 0, wouldRecover: 0, wouldDelete: 0, failed: 0 };

  for (const file of candidates) {
    try {
      const object = file.status === "upload_pending" ? await storage.headObject(file.objectPath) : null;
      const action = classifyArtifactFileForReconciliation(file, object);
      if (action === "ignore") continue;
      if (action === "recover_available") {
        if (apply) {
          await store.markAvailable(file.ownerUid, file.id, object!.checksumSha256!);
          summary.recovered += 1;
        } else {
          summary.wouldRecover += 1;
        }
        continue;
      }
      if (apply) {
        const tombstone = await store.beginReconciliationDelete(file.ownerUid, file.id);
        await storage.deleteObject(tombstone.objectPath);
        await store.finishDelete(file.ownerUid, file.id);
        summary.deleted += 1;
      } else {
        summary.wouldDelete += 1;
      }
    } catch (error) {
      summary.failed += 1;
      process.stderr.write(`Reconciliation failed for record ${file.id}: ${error instanceof Error ? error.message : "unknown error"}\n`);
    }
  }

  process.stdout.write(JSON.stringify({ mode: apply ? "apply" : "dry-run", cutoffMs, limit, summary }, null, 2) + "\n");
  if (summary.failed > 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  process.stderr.write(`Artifact reconciliation could not start: ${error instanceof Error ? error.message : "unknown error"}\n`);
  process.exitCode = 1;
});
