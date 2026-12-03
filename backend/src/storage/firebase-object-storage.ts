import { pipeline } from "node:stream/promises";
import type { Readable, Writable } from "node:stream";
import {
  assertPrivateObjectKey,
  type PrivateObjectStorage,
  type PutPrivateObjectInput,
  type StoredObjectMetadata,
} from "./object-storage.js";

type FirebaseObjectMetadata = {
  size?: string | number;
  contentType?: string;
  etag?: string;
  generation?: string;
  metadata?: Record<string, string>;
};

type FirebaseObjectFile = {
  createWriteStream(options: {
    resumable: false;
    metadata: { contentType: string; metadata: Record<string, string> };
  }): Writable;
  createReadStream(): Readable;
  getMetadata(): Promise<[FirebaseObjectMetadata]>;
  delete(): Promise<unknown>;
};

export type FirebaseStorageBucket = {
  file(key: string): FirebaseObjectFile;
};

const notFound = (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error
  && (error.code === 404 || error.code === "404" || error.code === "storage/object-not-found");

const toStoredMetadata = (value: FirebaseObjectMetadata): StoredObjectMetadata => ({
  contentLength: Number(value.size ?? 0),
  contentType: value.contentType ?? "application/octet-stream",
  ...(value.etag ? { etag: value.etag } : {}),
  ...(value.generation ? { generation: value.generation } : {}),
  ...(value.metadata?.checksumSha256 ? { checksumSha256: value.metadata.checksumSha256 } : {}),
  ...(value.metadata ? { customMetadata: value.metadata } : {}),
});

/** Firebase Admin-backed private storage. Browser Storage rules remain default-deny. */
export class FirebasePrivateObjectStorage implements PrivateObjectStorage {
  readonly provider = "firebase" as const;

  constructor(private readonly bucket: FirebaseStorageBucket) {}

  async putObject(input: PutPrivateObjectInput): Promise<StoredObjectMetadata> {
    assertPrivateObjectKey(input.key);
    const file = this.bucket.file(input.key);
    const writer = file.createWriteStream({
      resumable: false,
      metadata: {
        contentType: input.contentType,
        metadata: { ...input.metadata, checksumSha256: input.checksumSha256 },
      },
    });
    await pipeline(input.body, writer);
    const [metadata] = await file.getMetadata();
    const stored = toStoredMetadata(metadata);
    if (stored.contentLength !== input.contentLength || stored.contentType !== input.contentType
      || stored.checksumSha256 !== input.checksumSha256) {
      await file.delete().catch(() => undefined);
      throw new Error("Stored artifact metadata did not match the verified upload.");
    }
    return stored;
  }

  async getObject(key: string): Promise<{ body: Readable; metadata: StoredObjectMetadata } | null> {
    assertPrivateObjectKey(key);
    const file = this.bucket.file(key);
    try {
      const [metadata] = await file.getMetadata();
      return { body: file.createReadStream(), metadata: toStoredMetadata(metadata) };
    } catch (error) {
      if (notFound(error)) return null;
      throw error;
    }
  }

  async headObject(key: string): Promise<StoredObjectMetadata | null> {
    assertPrivateObjectKey(key);
    try {
      const [metadata] = await this.bucket.file(key).getMetadata();
      return toStoredMetadata(metadata);
    } catch (error) {
      if (notFound(error)) return null;
      throw error;
    }
  }

  async deleteObject(key: string): Promise<void> {
    assertPrivateObjectKey(key);
    try {
      await this.bucket.file(key).delete();
    } catch (error) {
      if (!notFound(error)) throw error;
    }
  }
}
