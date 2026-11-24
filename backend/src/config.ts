import "dotenv/config";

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
const projectId = process.env.FIREBASE_PROJECT_ID?.trim() || "quizare-prod";
const firestoreDatabaseId = process.env.FIRESTORE_DATABASE_ID?.trim() || "(default)";

if (e2eMode && (nodeEnv === "production" || projectId !== "demo-quizare")) {
  throw new Error('E2E mode requires non-production NODE_ENV and FIREBASE_PROJECT_ID="demo-quizare".');
}
if (e2eMode && (!process.env.FIREBASE_AUTH_EMULATOR_HOST || !process.env.FIRESTORE_EMULATOR_HOST)) {
  throw new Error("E2E mode requires both Firebase Auth and Firestore emulator hosts.");
}
if (!e2eMode && nodeEnv === "production" && projectId !== "quizare-prod") {
  throw new Error('Production API must connect to the authoritative "quizare-prod" Firebase project.');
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

export const config = Object.freeze({
  nodeEnv,
  isProduction: nodeEnv === "production",
  e2eMode,
  port: parsedPort,
  projectId,
  firestoreDatabaseId,
  allowedOrigins,
  sameOriginMode,
  jsonLimit: "32kb",
  rateLimitWindowMs: 60_000,
  rateLimitMax: 120,
});
