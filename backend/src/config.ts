const parseOrigins = (value: string | undefined): string[] =>
  (value ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

const nodeEnv = process.env.NODE_ENV ?? "development";
const projectId = process.env.FIREBASE_PROJECT_ID?.trim();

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
  port: Number.parseInt(process.env.PORT ?? "8080", 10),
  projectId,
  allowedOrigins,
  jsonLimit: "32kb",
  rateLimitWindowMs: 60_000,
  rateLimitMax: 120,
});