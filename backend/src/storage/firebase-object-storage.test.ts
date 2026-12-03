import assert from "node:assert/strict";
import { PassThrough, Readable, Writable } from "node:stream";
import { test } from "node:test";
import {
  FirebasePrivateObjectStorage,
  type FirebaseStorageBucket,
} from "./firebase-object-storage.js";

const key = "upshift/private/owner_1/opp_1/artifact_1/file_1";
const checksum = Buffer.from("verified-checksum").toString("base64");

function fakeBucket(options: { mismatch?: boolean; missing?: boolean } = {}) {
  let metadata: Record<string, unknown> | undefined;
  let deleted = false;
  const file = {
    createWriteStream: (_options: unknown) => new Writable({
      write(_chunk, _encoding, callback) { callback(); },
      final(callback) { callback(); },
    }),
    createReadStream: () => Readable.from(["private bytes"]),
    getMetadata: async () => {
      if (options.missing || deleted) throw Object.assign(new Error("not found"), { code: 404 });
      return [{
        size: options.mismatch ? "99" : "14",
        contentType: "application/pdf",
        etag: "etag-1",
        generation: "generation-1",
        metadata: metadata ?? { checksumSha256: checksum, ownerUid: "owner_1" },
      }];
    },
    delete: async () => { deleted = true; },
  };
  const bucket: FirebaseStorageBucket = { file: () => file };
  return { bucket, setMetadata: (value: Record<string, unknown>) => { metadata = value as Record<string, unknown>; }, isDeleted: () => deleted };
}

test("Firebase adapter stores only owner-scoped private keys and verifies persisted metadata", async () => {
  const fake = fakeBucket();
  const storage = new FirebasePrivateObjectStorage(fake.bucket);
  const result = await storage.putObject({
    key, body: Readable.from(["private bytes"]), contentLength: 14,
    contentType: "application/pdf", checksumSha256: checksum, metadata: { ownerUid: "owner_1" },
  });
  assert.equal(result.contentLength, 14);
  assert.equal(result.contentType, "application/pdf");
  assert.equal(result.checksumSha256, checksum);
  assert.equal(result.generation, "generation-1");
});

test("Firebase adapter deletes an object when persisted metadata does not match", async () => {
  const fake = fakeBucket({ mismatch: true });
  const storage = new FirebasePrivateObjectStorage(fake.bucket);
  await assert.rejects(storage.putObject({
    key, body: Readable.from(["private bytes"]), contentLength: 14,
    contentType: "application/pdf", checksumSha256: checksum, metadata: {},
  }), /metadata did not match/);
  assert.equal(fake.isDeleted(), true);
});

test("Firebase adapter returns null for missing objects and makes deletion idempotent", async () => {
  const fake = fakeBucket({ missing: true });
  const storage = new FirebasePrivateObjectStorage(fake.bucket);
  assert.equal(await storage.headObject(key), null);
  assert.equal(await storage.getObject(key), null);
  await assert.doesNotReject(storage.deleteObject(key));
});

test("Firebase adapter rejects keys outside the private owner-scoped namespace", async () => {
  const storage = new FirebasePrivateObjectStorage(fakeBucket().bucket);
  await assert.rejects(storage.headObject("public/file.pdf"), /owner-scoped private/);
});
