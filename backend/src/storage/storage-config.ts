import type { ObjectStorageProviderName } from "./object-storage.js";

export type FirebaseStorageConfig = {
  provider: "firebase";
  bucket?: string;
};

export type CloudflareR2StorageConfig = {
  provider: "cloudflare_r2";
  accountId: string;
  bucket: string;
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  region: "auto";
};

export type PrivateStorageConfig = FirebaseStorageConfig | CloudflareR2StorageConfig;

export class StorageConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StorageConfigError";
  }
}

const required = (env: Record<string, string | undefined>, key: string): string => {
  const value = env[key]?.trim();
  if (!value) throw new StorageConfigError(`${key} is required for the selected private storage provider.`);
  return value;
};

export function resolvePrivateStorageConfig(
  env: Record<string, string | undefined>,
  projectId: string,
): PrivateStorageConfig {
  const rawProvider = env.UPSHIFT_STORAGE_PROVIDER?.trim().toLowerCase() || "firebase";
  if (rawProvider !== "firebase" && rawProvider !== "cloudflare_r2") {
    throw new StorageConfigError("UPSHIFT_STORAGE_PROVIDER must be firebase or cloudflare_r2.");
  }

  if (rawProvider === "firebase") {
    const bucket = env.FIREBASE_STORAGE_BUCKET?.trim() || env.VITE_FIREBASE_STORAGE_BUCKET?.trim()
      || (projectId === "quizare-prod" ? "quizare-prod.firebasestorage.app" : "");
    if (bucket && (/^(https?:|gs:\/\/)/i.test(bucket) || /[\\s/]/.test(bucket))) {
      throw new StorageConfigError("FIREBASE_STORAGE_BUCKET must be a bucket name, not a URL.");
    }
    return { provider: "firebase", ...(bucket ? { bucket } : {}) };
  }

  const accountId = required(env, "CLOUDFLARE_R2_ACCOUNT_ID");
  if (!/^[a-f0-9]{32}$/i.test(accountId)) {
    throw new StorageConfigError("CLOUDFLARE_R2_ACCOUNT_ID must be a 32-character account identifier.");
  }
  const bucket = required(env, "CLOUDFLARE_R2_BUCKET");
  if (!/^[a-z0-9][a-z0-9._-]{1,61}[a-z0-9]$/.test(bucket)) {
    throw new StorageConfigError("CLOUDFLARE_R2_BUCKET must be a valid R2 bucket name.");
  }
  const endpoint = `https://${accountId}.r2.cloudflarestorage.com`;
  const configuredEndpoint = env.CLOUDFLARE_R2_ENDPOINT?.trim();
  if (configuredEndpoint && configuredEndpoint.replace(/\/$/, "") !== endpoint) {
    throw new StorageConfigError("CLOUDFLARE_R2_ENDPOINT must use the account-scoped Cloudflare R2 S3 endpoint.");
  }
  return {
    provider: "cloudflare_r2",
    accountId,
    bucket,
    endpoint,
    accessKeyId: required(env, "CLOUDFLARE_R2_ACCESS_KEY_ID"),
    secretAccessKey: required(env, "CLOUDFLARE_R2_SECRET_ACCESS_KEY"),
    region: "auto",
  };
}

export function isStorageProviderName(value: string): value is ObjectStorageProviderName {
  return value === "firebase" || value === "cloudflare_r2";
}
