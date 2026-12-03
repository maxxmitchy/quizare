import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolvePrivateStorageConfig, StorageConfigError } from "./storage-config.js";

describe("private storage provider configuration", () => {
  it("defaults production QUIZARE to its documented Firebase bucket", () => {
    assert.deepEqual(resolvePrivateStorageConfig({}, "quizare-prod"), {
      provider: "firebase",
      bucket: "quizare-prod.firebasestorage.app",
    });
  });

  it("allows development and emulator configurations to defer bucket selection to the provider adapter", () => {
    assert.deepEqual(resolvePrivateStorageConfig({}, "demo-quizare"), { provider: "firebase" });
  });

  it("accepts an explicit Firebase bucket without accepting a URL", () => {
    assert.deepEqual(resolvePrivateStorageConfig({ FIREBASE_STORAGE_BUCKET: "private-bucket.example" }, "demo"), {
      provider: "firebase", bucket: "private-bucket.example",
    });
    assert.throws(() => resolvePrivateStorageConfig({ FIREBASE_STORAGE_BUCKET: "https://bucket.example" }, "demo"), StorageConfigError);
  });

  it("requires explicit R2 credentials and constructs the account-scoped S3 endpoint", () => {
    const config = resolvePrivateStorageConfig({
      UPSHIFT_STORAGE_PROVIDER: "cloudflare_r2",
      CLOUDFLARE_R2_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
      CLOUDFLARE_R2_BUCKET: "quizare-private",
      CLOUDFLARE_R2_ACCESS_KEY_ID: "test-access-key",
      CLOUDFLARE_R2_SECRET_ACCESS_KEY: "test-secret-key",
    }, "quizare-prod");
    assert.deepEqual(config, {
      provider: "cloudflare_r2",
      accountId: "0123456789abcdef0123456789abcdef",
      bucket: "quizare-private",
      endpoint: "https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com",
      accessKeyId: "test-access-key",
      secretAccessKey: "test-secret-key",
      region: "auto",
    });
  });

  it("rejects malformed account IDs, bucket names and endpoint overrides", () => {
    const base = {
      UPSHIFT_STORAGE_PROVIDER: "cloudflare_r2",
      CLOUDFLARE_R2_ACCOUNT_ID: "bad",
      CLOUDFLARE_R2_BUCKET: "quizare-private",
      CLOUDFLARE_R2_ACCESS_KEY_ID: "key",
      CLOUDFLARE_R2_SECRET_ACCESS_KEY: "secret",
    };
    assert.throws(() => resolvePrivateStorageConfig(base, "quizare-prod"), StorageConfigError);
    assert.throws(() => resolvePrivateStorageConfig({
      ...base,
      CLOUDFLARE_R2_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
      CLOUDFLARE_R2_BUCKET: "bad bucket",
    }, "quizare-prod"), StorageConfigError);
    assert.throws(() => resolvePrivateStorageConfig({
      ...base,
      CLOUDFLARE_R2_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
      CLOUDFLARE_R2_ENDPOINT: "https://public.example",
    }, "quizare-prod"), StorageConfigError);
  });

  it("fails closed for unknown providers or incomplete R2 secrets", () => {
    assert.throws(() => resolvePrivateStorageConfig({ UPSHIFT_STORAGE_PROVIDER: "s3" }, "quizare-prod"), StorageConfigError);
    assert.throws(() => resolvePrivateStorageConfig({
      UPSHIFT_STORAGE_PROVIDER: "cloudflare_r2",
      CLOUDFLARE_R2_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
      CLOUDFLARE_R2_BUCKET: "quizare-private",
    }, "quizare-prod"), /CLOUDFLARE_R2_ACCESS_KEY_ID is required/);
  });
});
