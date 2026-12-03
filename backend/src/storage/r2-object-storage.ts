import { createHash, createHmac } from "node:crypto";
import { Readable } from "node:stream";
import {
  assertPrivateObjectKey,
  type PrivateObjectStorage,
  type PutPrivateObjectInput,
  type StoredObjectMetadata,
} from "./object-storage.js";
import type { CloudflareR2StorageConfig } from "./storage-config.js";

type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

const sha256 = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const hmac = (key: Buffer | string, value: string) => createHmac("sha256", key).update(value).digest();
const awsEncode = (value: string) => encodeURIComponent(value).replace(/[!'()*]/g, (char) =>
  `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
const safeMetadataKey = (value: string) => value.toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 80);

function checksumHex(checksumBase64: string): string {
  const bytes = Buffer.from(checksumBase64, "base64");
  if (bytes.length !== 32 || bytes.toString("base64") !== checksumBase64) {
    throw new Error("A valid base64 SHA-256 checksum is required for R2 uploads.");
  }
  return bytes.toString("hex");
}

/**
 * Minimal S3 Signature V4 adapter for Cloudflare R2. Credentials are held only
 * by the server; all object operations remain private and API-mediated.
 */
export class CloudflareR2PrivateObjectStorage implements PrivateObjectStorage {
  readonly provider = "cloudflare_r2" as const;
  private readonly fetcher: FetchLike;

  constructor(private readonly config: CloudflareR2StorageConfig, fetcher: FetchLike = fetch) {
    this.fetcher = fetcher;
  }

  private objectUrl(key: string): URL {
    assertPrivateObjectKey(key);
    const base = this.config.endpoint.replace(/\/$/, "");
    return new URL(`${base}/${awsEncode(this.config.bucket)}/${key.split("/").map(awsEncode).join("/")}`);
  }

  private async request(
    method: "PUT" | "GET" | "HEAD" | "DELETE",
    key: string,
    options: { body?: Readable; contentLength?: number; contentType?: string; checksumSha256?: string; metadata?: Record<string, string> } = {},
  ): Promise<Response | null> {
    const url = this.objectUrl(key);
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = method === "PUT"
      ? checksumHex(options.checksumSha256 ?? "")
      : sha256("");
    const headers: Record<string, string> = {
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
    };
    if (method === "PUT") {
      headers["content-length"] = String(options.contentLength);
      headers["content-type"] = options.contentType ?? "application/octet-stream";
      for (const [name, value] of Object.entries(options.metadata ?? {})) {
        headers[`x-amz-meta-${safeMetadataKey(name)}`] = value;
      }
      headers["x-amz-meta-checksum-sha256"] = options.checksumSha256 ?? "";
    }

    const canonicalHeaders = Object.entries(headers)
      .map(([name, value]) => [name.toLowerCase(), value.trim().replace(/\s+/g, " ")] as const)
      .sort(([a], [b]) => a.localeCompare(b));
    const signedHeaders = ["host", ...canonicalHeaders.map(([name]) => name)].join(";");
    const canonicalHeaderBlock = [
      ["host", url.host] as const,
      ...canonicalHeaders,
    ].sort(([a], [b]) => a.localeCompare(b)).map(([name, value]) => `${name}:${value}\n`).join("");
    const canonicalRequest = [
      method,
      url.pathname,
      url.searchParams.toString(),
      canonicalHeaderBlock,
      signedHeaders,
      payloadHash,
    ].join("\n");
    const scope = `${dateStamp}/auto/s3/aws4_request`;
    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      scope,
      sha256(canonicalRequest),
    ].join("\n");
    const dateKey = hmac(`AWS4${this.config.secretAccessKey}`, dateStamp);
    const regionKey = hmac(dateKey, "auto");
    const serviceKey = hmac(regionKey, "s3");
    const signingKey = hmac(serviceKey, "aws4_request");
    const signature = createHmac("sha256", signingKey).update(stringToSign).digest("hex");
    headers.authorization = `AWS4-HMAC-SHA256 Credential=${this.config.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    const init: RequestInit & { duplex?: "half" } = {
      method,
      headers,
      ...(options.body ? { body: options.body as unknown as BodyInit, duplex: "half" as const } : {}),
    };
    const response = await this.fetcher(url, init);
    if (response.status === 404) return null;
    if (!response.ok) {
      throw new Error(`Cloudflare R2 request failed with HTTP ${response.status}.`);
    }
    return response;
  }

  private metadata(response: Response): StoredObjectMetadata {
    const customMetadata: Record<string, string> = {};
    response.headers.forEach((value, name) => {
      if (name.startsWith("x-amz-meta-")) customMetadata[name.slice("x-amz-meta-".length)] = value;
    });
    const length = Number(response.headers.get("content-length") ?? 0);
    return {
      contentLength: Number.isSafeInteger(length) && length >= 0 ? length : 0,
      contentType: response.headers.get("content-type") ?? "application/octet-stream",
      ...(response.headers.get("etag") ? { etag: response.headers.get("etag")! } : {}),
      ...(customMetadata["checksum-sha256"] ? { checksumSha256: customMetadata["checksum-sha256"] } : {}),
      ...(Object.keys(customMetadata).length ? { customMetadata } : {}),
    };
  }

  async putObject(input: PutPrivateObjectInput): Promise<StoredObjectMetadata> {
    const digest = checksumHex(input.checksumSha256);
    const response = await this.request("PUT", input.key, input);
    if (!response) throw new Error("Cloudflare R2 did not confirm the object upload.");
    const stored = await this.headObject(input.key);
    if (!stored || stored.contentLength !== input.contentLength || stored.contentType !== input.contentType
      || stored.checksumSha256 !== input.checksumSha256 || digest.length !== 64) {
      await this.deleteObject(input.key);
      throw new Error("Stored R2 artifact metadata did not match the verified upload.");
    }
    return stored;
  }

  async getObject(key: string): Promise<{ body: Readable; metadata: StoredObjectMetadata } | null> {
    const response = await this.request("GET", key);
    if (!response || !response.body) return null;
    return {
      body: Readable.fromWeb(response.body as import("node:stream/web").ReadableStream),
      metadata: this.metadata(response),
    };
  }

  async headObject(key: string): Promise<StoredObjectMetadata | null> {
    const response = await this.request("HEAD", key);
    return response ? this.metadata(response) : null;
  }

  async deleteObject(key: string): Promise<void> {
    await this.request("DELETE", key);
  }
}
