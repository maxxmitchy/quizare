import "dotenv/config";
import { resolveFirebaseProjectId } from "./firebase-project.js";
import { resolvePrivateStorageConfig } from "./storage/storage-config.js";
import { resolveMalwareScannerConfig } from "./security/malware-scanner-config.js";

const parseOrigins = (value: string | undefined): string[] =>
  (value ?? "").split(",").map((origin) => origin.trim().replace(/\/$/, "")).filter(Boolean);

const parseOptionalOrigin = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  if (!trimmed || trimmed === "MY_APP_URL") return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") return parsed.origin;
  } catch {
    // Ignore non-URL runtime placeholders.
  }
  return undefined;
};

const nodeEnv = process.env.NODE_ENV ?? "development";
const parsedPort = Number.parseInt(process.env.PORT ?? "8080", 10);
if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65_535) {
  throw new Error("PORT must be a valid TCP port between 1 and 65535.");
}
const e2eMode = process.env.QUIZARE_E2E === "true";
const projectId = resolveFirebaseProjectId(process.env, nodeEnv, e2eMode);
const firestoreDatabaseId = process.env.FIRESTORE_DATABASE_ID?.trim() || "(default)";
const privateStorage = resolvePrivateStorageConfig(process.env, projectId);
const artifactMalwareScanner = resolveMalwareScannerConfig(process.env);
const coachMaxOutputTokensRaw = Number.parseInt(process.env.COACH_MODEL_MAX_OUTPUT_TOKENS ?? "900", 10);
const coachMaxOutputTokens = Number.isInteger(coachMaxOutputTokensRaw)
  ? Math.min(1600, Math.max(128, coachMaxOutputTokensRaw))
  : 900;

if (e2eMode && (nodeEnv === "production" || projectId !== "demo-quizare")) {
  throw new Error('E2E mode requires non-production NODE_ENV and FIREBASE_PROJECT_ID="demo-quizare".');
}
if (e2eMode && (!process.env.FIREBASE_AUTH_EMULATOR_HOST || !process.env.FIRESTORE_EMULATOR_HOST)) {
  throw new Error("E2E mode requires both Firebase Auth and Firestore emulator hosts.");
}
if (nodeEnv === "production" && firestoreDatabaseId !== "(default)") {
  throw new Error('Production API must use the "(default)" Firestore database in quizare-prod.');
}

const appOrigin = parseOptionalOrigin(process.env.APP_URL);
const allowedOrigins = [...new Set([
  ...parseOrigins(process.env.CORS_ORIGINS),
  ...(appOrigin ? [appOrigin] : []),
])];
const sameOriginMode = process.env.QUIZARE_SAME_ORIGIN_MODE === "true";

if (nodeEnv === "production" && !sameOriginMode && allowedOrigins.length === 0) {
  throw new Error("CORS_ORIGINS must contain at least one trusted web origin in production.");
}
if (nodeEnv === "staging") {
  if (allowedOrigins.length === 0 || allowedOrigins.some((origin) => {
    try { return new URL(origin).protocol !== "https:"; } catch { return true; }
  })) {
    throw new Error("Staging API requires one or more explicit HTTPS origins in CORS_ORIGINS.");
  }
}

export const config = Object.freeze({
  nodeEnv,
  isProduction: nodeEnv === "production",
  e2eMode,
  port: parsedPort,
  projectId,
  firestoreDatabaseId,
  privateStorage,
  artifactMalwareScanner,
  allowedOrigins,
  sameOriginMode,
  // The 200-question maximum can exceed 32 KB for bulk create/import operations.
  // Routine owner edits use the targeted question-changes endpoint and send only diffs.
  jsonLimit: "2mb",
  rateLimitWindowMs: 60_000,
  rateLimitMax: 120,
  // Coach provider credentials remain server-only. An unset key/model disables generation.
  coachModel: {
    apiKey: process.env.COACH_MODEL_API_KEY?.trim() || undefined,
    baseUrl: process.env.COACH_MODEL_BASE_URL?.trim() || "https://api.openai.com/v1",
    model: process.env.COACH_MODEL_NAME?.trim() || undefined,
    maxOutputTokens: coachMaxOutputTokens,
  },
});
