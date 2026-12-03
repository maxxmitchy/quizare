import { getStorage } from "firebase-admin/storage";
import { FirebasePrivateObjectStorage, type FirebaseStorageBucket } from "./firebase-object-storage.js";
import { CloudflareR2PrivateObjectStorage } from "./r2-object-storage.js";
import type { PrivateObjectStorage } from "./object-storage.js";
import type { PrivateStorageConfig } from "./storage-config.js";

export type PrivateObjectStorageDependencies = {
  firebaseBucket?: (bucketName: string) => FirebaseStorageBucket;
};

/** Selects the configured private provider without exposing provider credentials to callers. */
export function createPrivateObjectStorage(
  storageConfig: PrivateStorageConfig,
  dependencies: PrivateObjectStorageDependencies = {},
): PrivateObjectStorage {
  if (storageConfig.provider === "cloudflare_r2") {
    return new CloudflareR2PrivateObjectStorage(storageConfig);
  }
  if (!storageConfig.bucket) {
    throw new Error("FIREBASE_STORAGE_BUCKET must be configured before private artifact storage can be used.");
  }
  const bucket = (dependencies.firebaseBucket ?? ((name) =>
    getStorage().bucket(name) as unknown as FirebaseStorageBucket))(storageConfig.bucket);
  return new FirebasePrivateObjectStorage(bucket);
}
