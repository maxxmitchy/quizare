export const E2E_FIREBASE_PROJECT_ID = "demo-quizare";
export const PRODUCTION_FIREBASE_PROJECT_ID = "quizare-prod";

/**
 * Resolve the Admin SDK project without ever silently defaulting a local process
 * to production. Local production access requires an explicit second opt-in.
 */
export function resolveFirebaseProjectId(
  env: Record<string, string | undefined>,
  nodeEnv: string,
  e2eMode: boolean,
): string {
  const configured = env.FIREBASE_PROJECT_ID?.trim();

  if (e2eMode) {
    if (nodeEnv === "production" || nodeEnv === "staging") {
      throw new Error("E2E mode cannot run with NODE_ENV=production or staging.");
    }
    if (configured && configured !== E2E_FIREBASE_PROJECT_ID) {
      throw new Error('E2E mode requires FIREBASE_PROJECT_ID="demo-quizare".');
    }
    return E2E_FIREBASE_PROJECT_ID;
  }

  if (!configured) {
    throw new Error(
      "FIREBASE_PROJECT_ID must be explicitly configured. The backend will not guess or default to the production Firebase project.",
    );
  }

  if (nodeEnv === "staging") {
    if (configured === PRODUCTION_FIREBASE_PROJECT_ID || configured === E2E_FIREBASE_PROJECT_ID) {
      throw new Error("Staging API must use a dedicated non-production, non-emulator Firebase project.");
    }
    if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(configured)) {
      throw new Error("Staging API requires a valid dedicated Firebase project ID; replace the staging template placeholder.");
    }
  }

  if (nodeEnv === "production" && configured !== PRODUCTION_FIREBASE_PROJECT_ID) {
    throw new Error('Production API must connect to the authoritative "quizare-prod" Firebase project.');
  }

  if (
    nodeEnv !== "production" &&
    configured === PRODUCTION_FIREBASE_PROJECT_ID &&
    env.QUIZARE_ALLOW_PRODUCTION_FIREBASE !== "true"
  ) {
    throw new Error(
      'Local/non-production access to "quizare-prod" is blocked. Use a non-production Firebase project, or explicitly set QUIZARE_ALLOW_PRODUCTION_FIREBASE=true for a deliberate production-data session.',
    );
  }

  return configured;
}
