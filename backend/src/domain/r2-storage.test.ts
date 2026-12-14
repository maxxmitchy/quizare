import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildLearnAssetKey,
  createR2PresignedUrl,
  getR2PublicUrl,
  readR2Config,
} from "./r2-storage.js";

const env = {
  R2_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
  R2_BUCKET: "quizare-learn-assets",
  R2_ACCESS_KEY_ID: "test-access-key",
  R2_SECRET_ACCESS_KEY: "test-secret-key",
  R2_PUBLIC_BASE_URL: "https://assets.quizare.example",
};
const config = readR2Config(env)!;
const assetId = "11111111-1111-4111-8111-111111111111";

test("R2 configuration requires complete credentials and a public HTTPS base URL", () => {
  assert.equal(readR2Config({}), null);
  assert.throws(() => readR2Config({ ...env, R2_SECRET_ACCESS_KEY: "" }), /not fully configured/);
  assert.throws(() => readR2Config({ ...env, R2_PUBLIC_BASE_URL: "http://assets.example" }), /HTTPS/);
  assert.throws(() => readR2Config({ ...env, R2_ACCOUNT_ID: "bad" }), /32-character/);
});

test("Learn object keys are scoped to a valid user and immutable asset ID", () => {
  assert.equal(buildLearnAssetKey("user_123", assetId), "learn-assets/user_123/" + assetId);
  assert.throws(() => buildLearnAssetKey("../other-user", assetId), /identity/);
  assert.throws(() => buildLearnAssetKey("user_123", "not-an-id"), /identity/);
});

test("R2 upload URLs are short-lived, content-type bound and cannot overwrite an existing object", () => {
  const signed = createR2PresignedUrl("PUT", buildLearnAssetKey("user_123", assetId), config, {
    contentType: "image/png",
    expiresIn: 300,
    now: new Date("2026-12-14T12:00:00.000Z"),
  });
  const url = new URL(signed.url);
  assert.equal(url.hostname, "quizare-learn-assets.0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com");
  assert.equal(url.pathname, "/learn-assets/user_123/" + assetId);
  assert.equal(url.searchParams.get("X-Amz-Expires"), "300");
  assert.equal(url.searchParams.get("X-Amz-Algorithm"), "AWS4-HMAC-SHA256");
  assert.equal(url.searchParams.get("X-Amz-Content-Sha256"), "UNSIGNED-PAYLOAD");
  assert.equal(url.searchParams.get("X-Amz-SignedHeaders"), "content-type;host;if-none-match");
  assert.match(url.searchParams.get("X-Amz-Signature") ?? "", /^[a-f0-9]{64}$/);
  assert.deepEqual(signed.headers, { "Content-Type": "image/png", "If-None-Match": "*" });
  assert.throws(() => createR2PresignedUrl("PUT", buildLearnAssetKey("user_123", assetId), config, { contentType: "text/plain" }), /Unsupported/);
});

test("public Learn asset URLs use the configured custom domain and encoded key", () => {
  assert.equal(
    getR2PublicUrl(buildLearnAssetKey("user_123", assetId), config),
    "https://assets.quizare.example/learn-assets/user_123/" + assetId,
  );
});
