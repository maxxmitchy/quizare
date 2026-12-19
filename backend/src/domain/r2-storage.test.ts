import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildLearnAssetKey,
  buildSponsorLogoKey,
  isSponsorLogoKeyForId,
  createR2PresignedUrl,
  getR2PublicUrl,
  isLearnAssetKeyForId,
  readR2Config,
  verifyR2Object,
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

  const fromCamelJson = readR2Config({
    R2_CONFIG_JSON: JSON.stringify({
      accountId: env.R2_ACCOUNT_ID,
      bucket: env.R2_BUCKET,
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      publicBaseUrl: env.R2_PUBLIC_BASE_URL + "/",
    }),
  });
  assert.deepEqual(fromCamelJson, config);

  const fromEnvKeyJson = readR2Config({ R2_CONFIG_JSON: JSON.stringify(env) });
  assert.deepEqual(fromEnvKeyJson, config);

  assert.throws(() => readR2Config({ R2_CONFIG_JSON: "{not-json" }), /valid JSON/);
  assert.throws(() => readR2Config({ R2_CONFIG_JSON: JSON.stringify({ bucket: env.R2_BUCKET }) }), /not fully configured/);
});

test("Learn object keys are scoped to a valid user and immutable asset ID", () => {
  const key = buildLearnAssetKey("user_123", assetId);
  assert.equal(key, "learn-assets/user_123/" + assetId);
  assert.equal(isLearnAssetKeyForId(key, assetId), true);
  assert.equal(isLearnAssetKeyForId(key, "22222222-2222-4222-8222-222222222222"), false);
  assert.throws(() => buildLearnAssetKey("../other-user", assetId), /identity/);
  assert.throws(() => buildLearnAssetKey("user_123", "not-an-id"), /identity/);
});


test("sponsor logo keys are isolated by creator and sponsor asset ID", () => {
  const key = buildSponsorLogoKey("creator_123", assetId);
  assert.equal(key, "sponsor-logos/creator_123/" + assetId);
  assert.equal(isSponsorLogoKeyForId(key, assetId), true);
  assert.equal(isSponsorLogoKeyForId(key, "22222222-2222-4222-8222-222222222222"), false);
  const signed = createR2PresignedUrl("PUT", key, config, { contentType: "image/png" });
  assert.equal(new URL(signed.url).pathname, "/" + key);
  assert.throws(() => buildSponsorLogoKey("../other", assetId), /identity/);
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

test("verifyR2Object validates HEAD metadata and image signatures on both 206 and 200 responses", async () => {
  const key = buildLearnAssetKey("user_123", assetId);
  const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 1, 2]);
  const forged = new Uint8Array([0x3c, 0x73, 0x76, 0x67, 0x3e, 0, 0, 0, 0, 0, 0, 0]);
  const originalFetch = globalThis.fetch;

  try {
    for (const sampleStatus of [206, 200]) {
      globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
        if (init?.method === "HEAD") {
          return new Response(null, { status: 200, headers: { "content-length": "14", "content-type": "image/png" } });
        }
        return new Response(validPng, { status: sampleStatus });
      }) as typeof fetch;

      const result = await verifyR2Object(key, config);
      assert.deepEqual(result, { sizeBytes: 14, contentType: "image/png" });
    }

    globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
      if (init?.method === "HEAD") {
        return new Response(null, { status: 200, headers: { "content-length": "12", "content-type": "image/png" } });
      }
      return new Response(forged, { status: 206 });
    }) as typeof fetch;
    assert.equal(await verifyR2Object(key, config), null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
