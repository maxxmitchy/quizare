export const REQUIRED_FIREBASE_ENV_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_APP_ID',
] as const;

export type RequiredFirebaseEnvKey = (typeof REQUIRED_FIREBASE_ENV_KEYS)[number];

export interface ValidatedFirebaseClientConfig {
  firebaseConfig: {
    apiKey: string;
    authDomain: string;
    projectId: string;
    storageBucket: string;
    appId: string;
  };
  firestoreDatabaseId: string;
  apiBaseUrl?: string;
}

const PLACEHOLDER_VALUES = new Set([
  'your_api_key',
  'your_app_id',
  'my_api_key',
  'my_gemini_api_key',
  'my_app_url',
  'replace_me',
  'changeme',
  'placeholder',
]);

function isMissingOrPlaceholder(rawValue: unknown): boolean {
  if (typeof rawValue !== 'string') return true;
  const trimmed = rawValue.trim();
  if (!trimmed) return true;
  const normalized = trimmed.toLowerCase();
  if (PLACEHOLDER_VALUES.has(normalized)) return true;
  if (normalized.startsWith('<') && normalized.endsWith('>')) return true;
  return false;
}

function readOptionalTrimmed(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

export function getValidatedFirebaseClientConfig(
  env: Record<string, unknown>
): ValidatedFirebaseClientConfig {
  const invalidKeys = REQUIRED_FIREBASE_ENV_KEYS.filter((key) =>
    isMissingOrPlaceholder(env[key])
  );

  if (invalidKeys.length > 0) {
    throw new Error(
      `Missing or placeholder Firebase frontend configuration: ${invalidKeys.join(', ')}. ` +
        'Copy .env.example to .env.local for local development or configure these VITE_FIREBASE_* variables in your build environment.'
    );
  }

  const apiKey = String(env.VITE_FIREBASE_API_KEY).trim();
  const authDomain = String(env.VITE_FIREBASE_AUTH_DOMAIN).trim();
  const projectId = String(env.VITE_FIREBASE_PROJECT_ID).trim();
  if (projectId !== 'quizare-prod') {
    throw new Error(
      `Invalid VITE_FIREBASE_PROJECT_ID: QUIZARE is configured for quizare-prod, not "${projectId}". Check the AI Studio or local environment variables.`
    );
  }
  const storageBucket = String(env.VITE_FIREBASE_STORAGE_BUCKET).trim();
  const appId = String(env.VITE_FIREBASE_APP_ID).trim();

  if (!authDomain.includes('.') && authDomain !== 'localhost') {
    throw new Error(
      'Invalid VITE_FIREBASE_AUTH_DOMAIN: expected a Firebase auth domain (e.g., quizare-prod.firebaseapp.com).'
    );
  }

  const apiBaseUrl = readOptionalTrimmed(env.VITE_QUIZARE_API_URL);
  if (apiBaseUrl) {
    let parsed: URL;
    try {
      parsed = new URL(apiBaseUrl);
    } catch {
      throw new Error(
        'Invalid VITE_QUIZARE_API_URL: must be a full http:// or https:// URL when configured.'
      );
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(
        'Invalid VITE_QUIZARE_API_URL: protocol must be http: or https:.'
      );
    }
  }

  const firestoreDatabaseId =
    readOptionalTrimmed(env.VITE_FIREBASE_FIRESTORE_DATABASE_ID) || '(default)';

  return {
    firebaseConfig: {
      apiKey,
      authDomain,
      projectId,
      storageBucket,
      appId,
    },
    firestoreDatabaseId,
    ...(apiBaseUrl ? { apiBaseUrl: apiBaseUrl.replace(/\/$/, '') } : {}),
  };
}
