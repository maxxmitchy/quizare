import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { adminAuth, adminDb } from "./firebase.js";
import { ArtifactFileStore, ArtifactFileStoreError } from "./repositories/artifact-file-store.js";

if (!process.env.FIREBASE_AUTH_EMULATOR_HOST || !process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error("Auth and Firestore emulators are required. Run through npm run test:authz.");
}
const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
const uids: string[] = [];
const refs: Array<{ delete: () => Promise<unknown> }> = [];
const track = (collection: string, id: string) => {
  const ref = adminDb.collection(collection).doc(id);
  refs.push(ref);
  return ref;
};
after(async () => {
  await Promise.all(refs.reverse().map((ref) => ref.delete().catch(() => undefined)));
  await Promise.all(uids.map((uid) => adminAuth.deleteUser(uid).catch(() => undefined)));
});

test("artifact file metadata lifecycle enforces artifact ownership and owner-only access", async () => {
  const owner = await adminAuth.createUser({ email: `artifact-owner-${suffix}@example.test`, password: `Artifact-${suffix}-Pass!` });
  const other = await adminAuth.createUser({ email: `artifact-other-${suffix}@example.test`, password: `Artifact-${suffix}-Pass!` });
  uids.push(owner.uid, other.uid);
  const opportunityId = `opportunity_${suffix}`;
  const artifactId = `artifact_${suffix}`;
  const opportunity = track("upshift_opportunities", opportunityId);
  const artifact = track("upshift_sample_artifacts", artifactId);
  await opportunity.set({ id: opportunityId, uid: owner.uid, title: "Owner project" });
  await artifact.set({ id: artifactId, uid: owner.uid, opportunityId, title: "Owner artifact" });
  const store = new ArtifactFileStore(adminDb, () => 1_800_000_000_000);
  const input = {
    opportunityId, artifactId, fileName: "evidence.pdf",
    contentType: "application/pdf", sizeBytes: 128,
  };
  await assert.rejects(() => store.createPending(other.uid, input),
    (error: unknown) => error instanceof ArtifactFileStoreError && error.code === "OPPORTUNITY_NOT_FOUND");
  const pending = await store.createPending(owner.uid, input);
  refs.push(adminDb.collection("upshift_artifact_files").doc(pending.id));
  assert.equal(pending.status, "upload_pending");
  assert.match(pending.objectPath, new RegExp(`^upshift/private/${owner.uid}/`));
  await assert.rejects(() => store.getOwned(other.uid, opportunityId, artifactId, pending.id),
    (error: unknown) => error instanceof ArtifactFileStoreError && error.code === "ARTIFACT_FILE_NOT_FOUND");
  const available = await store.markAvailable(owner.uid, pending.id, "a".repeat(44));
  assert.equal(available.status, "available");
  assert.equal((await store.listOwned(owner.uid, opportunityId, artifactId)).length, 1);
  await assert.rejects(() => store.markAvailable(owner.uid, pending.id, "b".repeat(44)),
    (error: unknown) => error instanceof ArtifactFileStoreError && error.code === "INVALID_FILE_STATE");
  const deleting = await store.beginDelete(owner.uid, opportunityId, artifactId, pending.id);
  assert.equal(deleting.status, "deleting");
  await store.finishDelete(owner.uid, pending.id);
  assert.equal((await store.getOwned(owner.uid, opportunityId, artifactId, pending.id)).status, "deleted");
  await assert.rejects(() => store.beginDelete(other.uid, opportunityId, artifactId, pending.id),
    (error: unknown) => error instanceof ArtifactFileStoreError && error.code === "ARTIFACT_FILE_NOT_FOUND");

  const interrupted = await store.createPending(owner.uid, input);
  refs.push(adminDb.collection("upshift_artifact_files").doc(interrupted.id));
  const stale = await store.listReconciliationCandidates(1_800_000_000_000, 10);
  assert.ok(stale.some((item) => item.id === interrupted.id));
  const tombstone = await store.beginReconciliationDelete(owner.uid, interrupted.id);
  assert.equal(tombstone.status, "deleting");
  await store.finishDelete(owner.uid, interrupted.id);
  assert.equal((await store.getOwned(owner.uid, opportunityId, artifactId, interrupted.id)).status, "deleted");
});
