import type { Readable } from "node:stream";

export type ObjectStorageProviderName = "firebase" | "cloudflare_r2";

export interface StoredObjectMetadata {
  contentLength: number;
  contentType: string;
  etag?: string;
  checksumSha256?: string;
  generation?: string;
  customMetadata?: Record<string, string>;
}

export interface PutPrivateObjectInput {
  key: string;
  body: Readable;
  contentLength: number;
  contentType: string;
  checksumSha256: string;
  metadata: Record<string, string>;
}

export interface PrivateObjectStorage {
  readonly provider: ObjectStorageProviderName;
  putObject(input: PutPrivateObjectInput): Promise<StoredObjectMetadata>;
  getObject(key: string): Promise<{ body: Readable; metadata: StoredObjectMetadata } | null>;
  headObject(key: string): Promise<StoredObjectMetadata | null>;
  deleteObject(key: string): Promise<void>;
}

/**
 * Storage providers implement this contract. Callers supply only server-derived,
 * owner-scoped object keys; this interface deliberately exposes no public URL or
 * provider credentials. Uploads and downloads are proxied by the trusted API.
 */
export function assertPrivateObjectKey(key: string): void {
  if (typeof key !== "string" || !/^upshift\/private\/[A-Za-z0-9_-]{1,128}\/[A-Za-z0-9_-]{1,128}\/[A-Za-z0-9_-]{1,128}\/[A-Za-z0-9_-]{1,128}$/.test(key)) {
    throw new Error("A valid owner-scoped private UPSHIFT object key is required.");
  }
}
