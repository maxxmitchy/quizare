import "dotenv/config";

const parseOrigins = (value: string | undefined): string[] =>
  (value ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

const nodeEnv = process.env.NODE_ENV ?? "development";
const parsedPort = Number.parseInt(process.env.PORT ?? "8080", 10);
if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65_535) {
  throw new Error("PORT must be a valid TCP port between 1 and 65535.");
}
const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
const firestoreDatabaseId = process.env.FIRESTORE_DATABASE_ID?.trim() || "ai-studio-64b257f1-93a4-4ac2-a669-878a6d1ddc00";

if (nodeEnv === "production" && !projectId) {
  throw new Error("FIREBASE_PROJECT_ID is required in production.");
}

const allowedOrigins = parseOrigins(process.env.CORS_ORIGINS);
if (nodeEnv === "production" && allowedOrigins.length === 0) {
  throw new Error("CORS_ORIGINS must contain at least one trusted web origin in production.");
}

export const config = Object.freeze({
  nodeEnv,
  isProduction: nodeEnv === "production",
  port: parsedPort,
  projectId,
  firestoreDatabaseId,
  allowedOrigins,
  jsonLimit: "32kb",
  rateLimitWindowMs: 60_000,
  rateLimitMax: 120,
});