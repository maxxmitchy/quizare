import { getApps, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, GoogleAuthProvider } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { connectStorageEmulator, getStorage } from 'firebase/storage';
import { getValidatedFirebaseClientConfig } from '../config/firebaseEnv';

const validatedConfig = getValidatedFirebaseClientConfig(
  { ...(import.meta.env as unknown as Record<string, unknown>), MODE: import.meta.env.MODE }
);
const { firebaseConfig, firestoreDatabaseId } = validatedConfig;

const existingDefaultApp = getApps().find((candidate) => candidate.name === '[DEFAULT]');
if (existingDefaultApp && existingDefaultApp.options.projectId !== firebaseConfig.projectId) {
  throw new Error(
    `Firebase app is already initialized for project "${existingDefaultApp.options.projectId}"; QUIZARE expects "${firebaseConfig.projectId}".`
  );
}
const app = existingDefaultApp ?? initializeApp(firebaseConfig);

export const firebaseProjectId = firebaseConfig.projectId;
export const firestoreDatabase = firestoreDatabaseId;
export const quizareApiBaseUrl = validatedConfig.apiBaseUrl ?? '';
export const db =
  firestoreDatabaseId === '(default)'
    ? getFirestore(app)
    : getFirestore(app, firestoreDatabaseId);
export const auth = getAuth(app);
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();

if (validatedConfig.useEmulators) {
  // This branch is reachable only when the explicit E2E flag and demo project
  // are both present; production configuration cannot select this project.
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: { providerId?: string | null; email?: string | null }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map((provider) => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;
export async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();
