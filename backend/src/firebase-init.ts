import {
  cert,
  getApps,
  initializeApp,
  type App,
  type ServiceAccount,
} from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

export const AUTHORITATIVE_FIREBASE_PROJECT_ID = "quizare-prod";
export const AUTHORITATIVE_FIRESTORE_DATABASE_ID = "(default)";

export type AdminCredentialMode = "service_account" | "adc";

export type ResolvedAdminInitConfig =
  | {
      mode: "service_account";
      projectId: string;
      serviceAccount: ServiceAccount;
    }
  | {
      mode: "adc";
      projectId: string;
    };

export function parseServiceAccountJson(
  rawJson: string,
  expectedProjectId: string = AUTHORITATIVE_FIREBASE_PROJECT_ID
): ServiceAccount {
  const trimmed = rawJson.trim();
  if (!trimmed) {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is missing or empty.");
  }

  let parsedUnknown: unknown;
  try {
    parsedUnknown = JSON.parse(trimmed);
  } catch {
    // Never include SyntaxError excerpts or raw input so secret fragments cannot leak.
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.");
  }

  if (typeof parsedUnknown !== "object" || parsedUnknown === null || Array.isArray(parsedUnknown)) {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON must be a JSON object.");
  }

  const record = parsedUnknown as Record<string, unknown>;
  if (record.type !== undefined && record.type !== "service_account") {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON must be a service account credential.");
  }

  const rawProjectId = typeof record.project_id === "string" ? record.project_id.trim() : "";
  const rawClientEmail = typeof record.client_email === "string" ? record.client_email.trim() : "";
  const rawPrivateKey = typeof record.private_key === "string" ? record.private_key : "";

  if (!rawProjectId || !rawClientEmail || !rawPrivateKey) {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is missing required service-account credential fields.");
  }

  const normalizedPrivateKey = rawPrivateKey.includes("\\n")
    ? rawPrivateKey.replace(/\\n/g, "\n")
    : rawPrivateKey;

  if (!normalizedPrivateKey.includes("-----BEGIN") || !normalizedPrivateKey.includes("PRIVATE KEY-----")) {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON contains an invalid private key format.");
  }

  if (rawProjectId !== expectedProjectId) {
    throw new Error(`FIREBASE_SERVICE_ACCOUNT_JSON belongs to another project; expected "${expectedProjectId}".`);
  }

  return {
    projectId: rawProjectId,
    clientEmail: rawClientEmail,
    privateKey: normalizedPrivateKey,
  };
}

export function resolveAdminInitConfig(options: {
  env: Record<string, string | undefined>;
  projectId: string;
  nodeEnv: string;
}): ResolvedAdminInitConfig {
  const expectedProjectId = options.projectId || AUTHORITATIVE_FIREBASE_PROJECT_ID;
  const rawSecret = options.env.FIREBASE_SERVICE_ACCOUNT_JSON;

  if (typeof rawSecret === "string" && rawSecret.trim().length > 0) {
    return {
      mode: "service_account",
      projectId: expectedProjectId,
      serviceAccount: parseServiceAccountJson(rawSecret, expectedProjectId),
    };
  }

  if (typeof rawSecret === "string") {
    if (options.env.FIREBASE_USE_ADC === "true") {
      return { mode: "adc", projectId: expectedProjectId };
    }
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is empty.");
  }

  if (options.nodeEnv === "production" && options.env.FIREBASE_USE_ADC !== "true") {
    throw new Error(
      "Missing required FIREBASE_SERVICE_ACCOUNT_JSON server secret for production Firebase Admin initialization."
    );
  }

  return {
    mode: "adc",
    projectId: expectedProjectId,
  };
}

export interface QuizareAdminServices {
  app: App;
  adminAuth: Auth;
  adminDb: Firestore;
  credentialMode: AdminCredentialMode;
}

export function initializeQuizareAdmin(options?: {
  env?: Record<string, string | undefined>;
  projectId?: string;
  firestoreDatabaseId?: string;
  nodeEnv?: string;
}): QuizareAdminServices {
  const env = options?.env ?? process.env;
  const projectId = options?.projectId ?? (env.FIREBASE_PROJECT_ID?.trim() || AUTHORITATIVE_FIREBASE_PROJECT_ID);
  const firestoreDatabaseId =
    options?.firestoreDatabaseId ?? (env.FIRESTORE_DATABASE_ID?.trim() || AUTHORITATIVE_FIRESTORE_DATABASE_ID);
  const nodeEnv = options?.nodeEnv ?? (env.NODE_ENV ?? "development");

  const resolved = resolveAdminInitConfig({ env, projectId, nodeEnv });

  const existingApps = getApps();
  const existingDefault = existingApps.find((candidate) => candidate.name === "[DEFAULT]") ?? existingApps[0];
  if (existingDefault) {
    if (existingDefault.options.projectId && existingDefault.options.projectId !== resolved.projectId) {
      throw new Error(
        `Firebase Admin app is already initialized for another project; expected "${resolved.projectId}".`
      );
    }
    const adminAuth = getAuth(existingDefault);
    const adminDb =
      !firestoreDatabaseId || firestoreDatabaseId === AUTHORITATIVE_FIRESTORE_DATABASE_ID
        ? getFirestore(existingDefault)
        : getFirestore(existingDefault, firestoreDatabaseId);
    return {
      app: existingDefault,
      adminAuth,
      adminDb,
      credentialMode: resolved.mode,
    };
  }

  const app =
    resolved.mode === "service_account"
      ? initializeApp({
          credential: cert(resolved.serviceAccount),
          projectId: resolved.projectId,
        })
      : initializeApp({
          ...(resolved.projectId ? { projectId: resolved.projectId } : {}),
        });

  const adminAuth = getAuth(app);
  const adminDb =
    !firestoreDatabaseId || firestoreDatabaseId === AUTHORITATIVE_FIRESTORE_DATABASE_ID
      ? getFirestore(app)
      : getFirestore(app, firestoreDatabaseId);

  return {
    app,
    adminAuth,
    adminDb,
    credentialMode: resolved.mode,
  };
}
