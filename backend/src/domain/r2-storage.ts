import { createHash, createHmac } from "node:crypto";

export const MAX_LEARN_IMAGE_BYTES = 10 * 1024 * 1024;
export const LEARN_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
export const R2_UPLOAD_URL_TTL_SECONDS = 300;

export type R2Environment = {
  R2_CONFIG_JSON?: string;
  R2_ACCOUNT_ID?: string;
  R2_BUCKET?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_PUBLIC_BASE_URL?: string;
};

export type R2Config = {
  accountId: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBaseUrl: string;
  endpointHost: string;
};

function readStringField(record: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

export function readR2Config(env: R2Environment = process.env): R2Config | null {
  let accountId = env.R2_ACCOUNT_ID?.trim() ?? "";
  let bucket = env.R2_BUCKET?.trim() ?? "";
  let accessKeyId = env.R2_ACCESS_KEY_ID?.trim() ?? "";
  let secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim() ?? "";
  let publicBaseUrl = env.R2_PUBLIC_BASE_URL?.trim().replace(/\/+$/, "") ?? "";

  const rawJson = env.R2_CONFIG_JSON?.trim() ?? "";
  if (rawJson) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new Error("R2_CONFIG_JSON must be valid JSON.");
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("R2_CONFIG_JSON must be a JSON object.");
    }
    const record = parsed as Record<string, unknown>;
    accountId = readStringField(record, "accountId", "R2_ACCOUNT_ID");
    bucket = readStringField(record, "bucket", "R2_BUCKET");
    accessKeyId = readStringField(record, "accessKeyId", "R2_ACCESS_KEY_ID");
    secretAccessKey = readStringField(record, "secretAccessKey", "R2_SECRET_ACCESS_KEY");
    publicBaseUrl = readStringField(record, "publicBaseUrl", "R2_PUBLIC_BASE_URL").replace(/\/+$/, "");
  }

  if (!rawJson && ![accountId, bucket, accessKeyId, secretAccessKey, publicBaseUrl].some(Boolean)) return null;
  if (!accountId || !bucket || !accessKeyId || !secretAccessKey || !publicBaseUrl) {
    throw new Error("R2 storage is not fully configured. Set R2_CONFIG_JSON or all five R2_* variables (R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_PUBLIC_BASE_URL).");
  }
  if (!/^[a-f0-9]{32}$/i.test(accountId)) throw new Error("R2_ACCOUNT_ID must be the 32-character Cloudflare account ID.");
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)) throw new Error("R2_BUCKET is not a valid bucket name.");
  let publicUrl: URL;
  try { publicUrl = new URL(publicBaseUrl); } catch { throw new Error("R2_PUBLIC_BASE_URL must be a valid HTTPS URL."); }
  if (publicUrl.protocol !== "https:" || publicUrl.search || publicUrl.hash || publicUrl.username || publicUrl.password) {
    throw new Error("R2_PUBLIC_BASE_URL must be an HTTPS base URL without credentials, query or fragment.");
  }
  const endpointHost = bucket + "." + accountId + ".r2.cloudflarestorage.com";
  return { accountId, bucket, accessKeyId, secretAccessKey, publicBaseUrl, endpointHost };
}

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const hmac = (key: Buffer | string, value: string) => createHmac("sha256", key).update(value).digest();
const encode = (value: string) => encodeURIComponent(value).replace(/[!'()*]/g, (character) => "%" + character.charCodeAt(0).toString(16).toUpperCase());
const encodedKey = (key: string) => key.split("/").map(encode).join("/");
const timestamp = (date: Date) => date.toISOString().replace(/[:-]|\.\d{3}/g, "");
const canonicalQuery = (entries: Array<[string, string]>) => entries
  .map(([key, value]) => [encode(key), encode(value)] as const)
  .sort(([aKey, aValue], [bKey, bValue]) => aKey < bKey ? -1 : aKey > bKey ? 1 : aValue < bValue ? -1 : aValue > bValue ? 1 : 0)
  .map(([key, value]) => key + "=" + value)
  .join("&");

function signingKey(secret: string, date: string): Buffer {
  const dateKey = hmac("AWS4" + secret, date);
  const regionKey = hmac(dateKey, "auto");
  const serviceKey = hmac(regionKey, "s3");
  return hmac(serviceKey, "aws4_request");
}

export function buildLearnAssetKey(uid: string, assetId: string): string {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid) || !/^[a-f0-9-]{36}$/i.test(assetId)) throw new Error("Invalid Learn asset identity.");
  return "learn-assets/" + uid + "/" + assetId;
}

export function buildSponsorLogoKey(uid: string, assetId: string): string {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid) || !/^[a-f0-9-]{36}$/i.test(assetId)) throw new Error("Invalid sponsor logo identity.");
  return "sponsor-logos/" + uid + "/" + assetId;
}

function assertLearnAssetKey(key: string): void {
  if (!/^(?:learn-assets|sponsor-logos)\/[A-Za-z0-9_-]{1,128}\/[a-f0-9-]{36}$/i.test(key)) throw new Error("Invalid managed image key.");
}

export function isSponsorLogoKeyForId(key: string, assetId: string): boolean {
  return /^sponsor-logos\/[A-Za-z0-9_-]{1,128}\/[a-f0-9-]{36}$/i.test(key) && /^[a-f0-9-]{36}$/i.test(assetId) && key.toLowerCase().endsWith("/" + assetId.toLowerCase());
}

export function isLearnAssetKeyForId(key: string, assetId: string): boolean {
  return /^learn-assets\/[A-Za-z0-9_-]{1,128}\/[a-f0-9-]{36}$/i.test(key) &&
    /^[a-f0-9-]{36}$/i.test(assetId) &&
    key.toLowerCase().endsWith("/" + assetId.toLowerCase());
}

export function getR2PublicUrl(key: string, config: Pick<R2Config, "publicBaseUrl">): string {
  assertLearnAssetKey(key);
  return config.publicBaseUrl + "/" + encodedKey(key);
}

export function createR2PresignedUrl(
  method: "PUT" | "GET" | "HEAD" | "DELETE",
  key: string,
  config: R2Config,
  options: { contentType?: string; expiresIn?: number; now?: Date } = {},
): { url: string; headers: Record<string, string> } {
  assertLearnAssetKey(key);
  const now = options.now ?? new Date();
  const dateTime = timestamp(now);
  const date = dateTime.slice(0, 8);
  const scope = date + "/auto/s3/aws4_request";
  const uri = "/" + encodedKey(key);
  const expiresIn = options.expiresIn ?? R2_UPLOAD_URL_TTL_SECONDS;
  if (!Number.isInteger(expiresIn) || expiresIn < 1 || expiresIn > 604800) throw new Error("Invalid R2 presigned URL expiry.");
  const contentType = options.contentType ?? "";
  const headers: Record<string, string> = method === "PUT"
    ? { "content-type": contentType, "if-none-match": "*", host: config.endpointHost }
    : { host: config.endpointHost };
  if (method === "PUT" && !LEARN_IMAGE_TYPES.has(contentType)) throw new Error("Unsupported Learn image content type.");
  const signedHeaders = Object.keys(headers).sort().join(";");
  const canonicalHeaders = Object.keys(headers).sort().map((name) => name + ":" + headers[name]!.trim() + "\n").join("");
  const query: Array<[string, string]> = [
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Content-Sha256", "UNSIGNED-PAYLOAD"],
    ["X-Amz-Credential", config.accessKeyId + "/" + scope],
    ["X-Amz-Date", dateTime],
    ["X-Amz-Expires", String(expiresIn)],
    ["X-Amz-SignedHeaders", signedHeaders],
  ];
  const canonicalRequest = [
    method,
    uri,
    canonicalQuery(query),
    canonicalHeaders,
    signedHeaders,
    "UNSIGNED-PAYLOAD",
  ].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", dateTime, scope, sha256(canonicalRequest)].join("\n");
  const signature = createHmac("sha256", signingKey(config.secretAccessKey, date)).update(stringToSign).digest("hex");
  const url = "https://" + config.endpointHost + uri + "?" + canonicalQuery([...query, ["X-Amz-Signature", signature]]);
  return {
    url,
    headers: method === "PUT" ? { "Content-Type": contentType, "If-None-Match": "*" } : {},
  };
}

function matchesImageSignature(contentType: string, bytes: Uint8Array): boolean {
  const matches = (offset: number, ...signature: number[]) => signature.every((byte, index) => bytes[offset + index] === byte);
  switch (contentType) {
    case "image/jpeg": return matches(0, 0xff, 0xd8, 0xff);
    case "image/png": return matches(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case "image/gif": return matches(0, 0x47, 0x49, 0x46, 0x38, 0x37, 0x61) || matches(0, 0x47, 0x49, 0x46, 0x38, 0x39, 0x61);
    case "image/webp": return bytes.length >= 12 && matches(0, 0x52, 0x49, 0x46, 0x46) && matches(8, 0x57, 0x45, 0x42, 0x50);
    default: return false;
  }
}

export async function verifyR2Object(
  key: string,
  config: R2Config,
): Promise<{ sizeBytes: number; contentType: string } | null> {
  const signed = createR2PresignedUrl("HEAD", key, config);
  const response = await fetch(signed.url, { method: "HEAD" });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("R2 could not verify the uploaded Learn image.");
  const sizeBytes = Number(response.headers.get("content-length"));
  const contentType = (response.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > MAX_LEARN_IMAGE_BYTES || !LEARN_IMAGE_TYPES.has(contentType)) return null;
  const preview = createR2PresignedUrl("GET", key, config);
  const sample = await fetch(preview.url, { headers: { Range: "bytes=0-11" } });
  if (sample.status !== 206 && sample.status !== 200) return null;
  const signature = new Uint8Array(await sample.arrayBuffer()).subarray(0, 12);
  if (!matchesImageSignature(contentType, signature)) return null;
  return { sizeBytes, contentType };
}

export async function deleteR2Object(key: string, config: R2Config): Promise<void> {
  const signed = createR2PresignedUrl("DELETE", key, config);
  const response = await fetch(signed.url, { method: "DELETE" });
  if (!response.ok) throw new Error("R2 could not remove the unregistered Learn image.");
}
