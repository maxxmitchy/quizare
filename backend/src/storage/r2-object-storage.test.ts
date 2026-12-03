import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { test } from "node:test";
import { CloudflareR2PrivateObjectStorage } from "./r2-object-storage.js";
import type { CloudflareR2StorageConfig } from "./storage-config.js";

const config: CloudflareR2StorageConfig = {
  provider: "cloudflare_r2",
  accountId: "0123456789abcdef0123456789abcdef",
  bucket: "quizare-private",
  endpoint: "https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com",
  accessKeyId: "test-access-key",
  secretAccessKey: "test-secret-key",
  region: "auto",
};
const key = "upshift/private/owner_1/opp_1/artifact_1/file_1";
const checksum = Buffer.from("verified-checksum").toString("base64");
const objectHeaders = {
  "content-length": "13",
  "content-type": "application/pdf",
  etag: '"etag-1"',
  "x-amz-meta-checksum-sha256": checksum,
  "x-amz-meta-owneruid": "owner_1",
};

test("R2 adapter signs requests and verifies persisted object metadata after upload", async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetcher = async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return new Response(null, { status: 200, headers: objectHeaders });
  };
  const storage = new CloudflareR2PrivateObjectStorage(config, fetcher);
  const result = await storage.putObject({
    key, body: Readable.from(["private bytes"]), contentLength: 13,
    contentType: "application/pdf", checksumSha256: checksum, metadata: { ownerUid: "owner_1" },
  });
  assert.equal(result.contentLength, 13);
  assert.equal(result.checksumSha256, checksum);
  assert.equal(calls.length, 2);
  assert.equal(calls[0]?.init?.method, "PUT");
  assert.equal(calls[1]?.init?.method, "HEAD");
  assert.match(String((calls[0]?.init?.headers as Record<string, string>).authorization), /^AWS4-HMAC-SHA256 /);
  assert.match(calls[0]?.url ?? "", /quizare-private\/upshift\/private\/owner_1/);
});

test("R2 adapter streams private downloads and treats missing objects as absent", async () => {
  const storage = new CloudflareR2PrivateObjectStorage(config, async (_url, init) =>
    init?.method === "GET"
      ? new Response("private bytes", { status: 200, headers: objectHeaders })
      : new Response(null, { status: 404 }));
  const result = await storage.getObject(key);
  assert.ok(result);
  let body = "";
  for await (const chunk of result.body) body += chunk.toString();
  assert.equal(body, "private bytes");
  assert.equal(await storage.headObject(key), null);
  await assert.doesNotReject(storage.deleteObject(key));
});

test("R2 adapter rejects non-private object keys before making a request", async () => {
  let requested = false;
  const storage = new CloudflareR2PrivateObjectStorage(config, async () => {
    requested = true;
    return new Response(null, { status: 200 });
  });
  await assert.rejects(storage.headObject("public/report.pdf"), /owner-scoped private/);
  assert.equal(requested, false);
});
