import assert from "node:assert/strict";
import { test } from "node:test";
import { createPrivateObjectStorage } from "./private-object-storage.js";
import type { FirebaseStorageBucket } from "./firebase-object-storage.js";
import type { CloudflareR2StorageConfig } from "./storage-config.js";

const firebaseConfig = { provider: "firebase" as const, bucket: "quizare-test.appspot.com" };
const r2Config: CloudflareR2StorageConfig = {
  provider: "cloudflare_r2", accountId: "0123456789abcdef0123456789abcdef",
  bucket: "quizare-private",
  endpoint: "https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com",
  accessKeyId: "test-key", secretAccessKey: "test-secret", region: "auto",
};

test("storage factory selects Firebase and uses the configured bucket", () => {
  let selectedBucket = "";
  const bucket = { file: () => { throw new Error("not used"); } } as unknown as FirebaseStorageBucket;
  const storage = createPrivateObjectStorage(firebaseConfig, {
    firebaseBucket: (name) => { selectedBucket = name; return bucket; },
  });
  assert.equal(selectedBucket, firebaseConfig.bucket);
  assert.equal(storage.provider, "firebase");
});

test("storage factory selects Cloudflare R2 from validated provider configuration", () => {
  const storage = createPrivateObjectStorage(r2Config);
  assert.equal(storage.provider, "cloudflare_r2");
});

test("storage factory fails closed when Firebase bucket configuration is absent", () => {
  assert.throws(() => createPrivateObjectStorage({ provider: "firebase" }), /FIREBASE_STORAGE_BUCKET/);
});
