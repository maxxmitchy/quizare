import "dotenv/config";
import { getApps, initializeApp } from "firebase-admin/app";
import { FieldPath, FieldValue, getFirestore } from "firebase-admin/firestore";
import { buildQuestionDuplicateFingerprint } from "../src/domain/master-question-duplicate.js";

const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
const databaseId = process.env.FIRESTORE_DATABASE_ID?.trim() || "(default)";
const apply = process.argv.includes("--apply");

if (!projectId) {
  throw new Error("Set FIREBASE_PROJECT_ID explicitly. This migration never guesses the target project.");
}
if (databaseId !== "(default)") {
  throw new Error("The fingerprint backfill currently supports only the default Firestore database.");
}

const app = getApps()[0] ?? initializeApp({ projectId });
const db = getFirestore(app, databaseId);

type CanonicalRecord = {
  id?: string;
  questionType?: string;
  stem?: string;
  options?: Array<{ id?: string; text?: string }>;
  publicationState?: string;
  contentFingerprint?: string;
};

async function main() {
  let scanned = 0;
  let planned = 0;
  let indexed = 0;
  let alreadyIndexed = 0;
  let collisions = 0;
  let skipped = 0;
  let cursor: FirebaseFirestore.QueryDocumentSnapshot | null = null;
  const collisionExamples: string[] = [];
  const seenFingerprints = new Map<string, string>();

  process.stdout.write(`Master-question fingerprint backfill · ${projectId}/${databaseId} · ${apply ? "APPLY" : "DRY RUN"}\n`);
  if (!apply) process.stdout.write("Dry run only. Re-run with --apply to write fingerprint fields and registry documents.\n");

  while (true) {
    let query: FirebaseFirestore.Query = db.collection("master_questions")
      .orderBy(FieldPath.documentId()).limit(200);
    if (cursor) query = query.startAfter(cursor);
    const page = await query.get();
    if (page.empty) break;

    for (const doc of page.docs) {
      scanned += 1;
      const record = doc.data() as CanonicalRecord;
      if (typeof record.questionType !== "string" || typeof record.stem !== "string" ||
          !Array.isArray(record.options) || record.options.length < 2 ||
          record.options.some((option) => typeof option?.text !== "string")) {
        skipped += 1;
        continue;
      }

      const fingerprint = buildQuestionDuplicateFingerprint({
        questionType: record.questionType as never,
        stem: record.stem,
        options: record.options as Array<{ id: string; text: string }>,
      });
      const fingerprintRef = db.collection("master_question_fingerprints").doc(fingerprint);

      if (!apply) {
        const seenOwner = seenFingerprints.get(fingerprint);
        const existingIndex = await fingerprintRef.get();
        const indexedOwner = existingIndex.exists ? existingIndex.data()?.questionId : null;
        const owner = typeof indexedOwner === "string" ? indexedOwner : seenOwner;
        if ((existingIndex.exists && indexedOwner !== doc.id) || (owner && owner !== doc.id) || (seenOwner && seenOwner !== doc.id)) {
          collisions += 1;
          if (collisionExamples.length < 25) collisionExamples.push(doc.id + " duplicates " + String(owner) + " → " + fingerprint);
        } else {
          planned += 1;
        }
        seenFingerprints.set(fingerprint, owner && owner !== doc.id ? owner : doc.id);
        continue;
      }

      const outcome = await db.runTransaction(async (transaction) => {
        const [currentQuestion, fingerprintSnapshot] = await Promise.all([
          transaction.get(doc.ref),
          transaction.get(fingerprintRef),
        ]);
        if (!currentQuestion.exists) return "SKIPPED" as const;
        const current = currentQuestion.data() as CanonicalRecord;
        if (fingerprintSnapshot.exists) {
          const owner = fingerprintSnapshot.data()?.questionId;
          if (owner !== doc.id) return "COLLISION" as const;
          if (current.contentFingerprint !== fingerprint) {
            transaction.update(doc.ref, { contentFingerprint: fingerprint });
          }
          return "ALREADY_INDEXED" as const;
        }
        transaction.create(fingerprintRef, {
          fingerprint,
          questionId: doc.id,
          currentVersion: Number.isSafeInteger((current as { version?: number }).version)
            ? (current as { version: number }).version : 1,
          createdAtMs: Number.isSafeInteger((current as { createdAtMs?: number }).createdAtMs)
            ? (current as { createdAtMs: number }).createdAtMs : Date.now(),
          updatedAtMs: Date.now(),
          backfilledAtMs: Date.now(),
        });
        transaction.update(doc.ref, { contentFingerprint: fingerprint });
        return "INDEXED" as const;
      });

      if (outcome === "INDEXED") indexed += 1;
      else if (outcome === "ALREADY_INDEXED") alreadyIndexed += 1;
      else if (outcome === "COLLISION") {
        collisions += 1;
        if (collisionExamples.length < 25) collisionExamples.push(doc.id + " → " + fingerprint);
      } else skipped += 1;
    }

    cursor = page.docs.at(-1) ?? null;
    process.stdout.write(`Scanned ${scanned} · indexed ${indexed} · existing ${alreadyIndexed} · collisions ${collisions} · skipped ${skipped}\n`);
    if (page.size < 200) break;
  }

  if (apply) {
    await db.collection("master_question_fingerprint_meta").doc("registry").set({
      backfillComplete: collisions === 0 && skipped === 0,
      scanned, indexed, collisions, skipped,
      completedAtMs: Date.now(),
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  }

  process.stdout.write("\nBackfill summary\n");
  process.stdout.write(JSON.stringify({ projectId, databaseId, apply, scanned, planned, indexed, alreadyIndexed, collisions, skipped, collisionExamples }, null, 2) + "\n");
  if (collisions > 0) {
    process.stderr.write("Duplicate fingerprint collisions were found. Resolve these records manually before relying on the registry as a complete legacy-library guard.\n");
    process.exitCode = 2;
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`Fingerprint backfill failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
