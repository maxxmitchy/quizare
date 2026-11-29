import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  getValidatedFirebaseClientConfig,
  REQUIRED_FIREBASE_ENV_KEYS,
} from './firebaseEnv';

const VALID_ENV = {
  VITE_FIREBASE_API_KEY: 'test-public-firebase-web-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'quizare-prod.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'quizare-prod',
  VITE_FIREBASE_STORAGE_BUCKET: 'quizare-prod.firebasestorage.app',
  VITE_FIREBASE_APP_ID: '1:162299343645:web:87cc35ce224ba15c1c67f4',
  VITE_QUIZARE_API_URL: 'https://quizare-api.example.run.app/',
};

test('parses valid Firebase client environment variables and defaults database to (default)', () => {
  const result = getValidatedFirebaseClientConfig(VALID_ENV);
  assert.deepEqual(result.firebaseConfig, {
    apiKey: 'test-public-firebase-web-key',
    authDomain: 'quizare-prod.firebaseapp.com',
    projectId: 'quizare-prod',
    storageBucket: 'quizare-prod.firebasestorage.app',
    appId: '1:162299343645:web:87cc35ce224ba15c1c67f4',
  });
  assert.equal(result.firestoreDatabaseId, '(default)');
  assert.equal(result.apiBaseUrl, 'https://quizare-api.example.run.app');
});

test('fails when any required VITE_FIREBASE_* variable is missing or blank', () => {
  for (const key of REQUIRED_FIREBASE_ENV_KEYS) {
    const partial: Record<string, unknown> = { ...VALID_ENV, [key]: '   ' };
    assert.throws(
      () => getValidatedFirebaseClientConfig(partial),
      new RegExp(key),
      `Expected missing ${key} to throw`
    );
  }
});

test('rejects Firebase configuration for a non-production project', () => {
  assert.throws(
    () => getValidatedFirebaseClientConfig({ ...VALID_ENV, VITE_FIREBASE_PROJECT_ID: 'cryptic-ward-440ks' }),
    /QUIZARE is configured for quizare-prod/
  );
});

test('rejects placeholder values from .env.example', () => {
  assert.throws(
    () =>
      getValidatedFirebaseClientConfig({
        ...VALID_ENV,
        VITE_FIREBASE_API_KEY: 'your_api_key',
        VITE_FIREBASE_APP_ID: 'your_app_id',
      }),
    /VITE_FIREBASE_API_KEY, VITE_FIREBASE_APP_ID/
  );
});

test('rejects invalid VITE_QUIZARE_API_URL values while allowing blank', () => {
  assert.equal(
    getValidatedFirebaseClientConfig({ ...VALID_ENV, VITE_QUIZARE_API_URL: '' }).apiBaseUrl,
    undefined
  );
  assert.throws(
    () => getValidatedFirebaseClientConfig({ ...VALID_ENV, VITE_QUIZARE_API_URL: 'not-a-url' }),
    /VITE_QUIZARE_API_URL/
  );
});

test('src/services/firebase.ts has no hardcoded firebase-applet-config.json dependency', () => {
  const firebaseSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/firebase.ts'),
    'utf8'
  );
  assert.equal(firebaseSource.includes('firebase-applet-config.json'), false);
  assert.match(firebaseSource, /getValidatedFirebaseClientConfig/);
});

test('allows the demo project only with the explicit non-production E2E flag', () => {
  const result = getValidatedFirebaseClientConfig({
    ...VALID_ENV,
    VITE_QUIZARE_E2E: 'true',
    VITE_FIREBASE_AUTH_DOMAIN: 'demo-quizare.firebaseapp.com',
    VITE_FIREBASE_PROJECT_ID: 'demo-quizare',
    VITE_FIREBASE_STORAGE_BUCKET: 'demo-quizare.appspot.com',
    MODE: 'development',
  });
  assert.equal(result.firebaseConfig.projectId, 'demo-quizare');
  assert.equal(result.useEmulators, true);
});

test('allows a dedicated non-production Firebase project only in an explicit staging build', () => {
  const stagingEnv = {
    ...VALID_ENV,
    VITE_QUIZARE_ENV: 'staging',
    VITE_FIREBASE_AUTH_DOMAIN: 'quizare-staging.firebaseapp.com',
    VITE_FIREBASE_PROJECT_ID: 'quizare-staging',
    VITE_FIREBASE_STORAGE_BUCKET: 'quizare-staging.firebasestorage.app',
    MODE: 'staging',
  };
  assert.equal(getValidatedFirebaseClientConfig(stagingEnv).firebaseConfig.projectId, 'quizare-staging');
  assert.throws(
    () => getValidatedFirebaseClientConfig({ ...stagingEnv, MODE: 'production' }),
    /requires a Vite staging build/
  );
  assert.throws(
    () => getValidatedFirebaseClientConfig({ ...stagingEnv, VITE_FIREBASE_PROJECT_ID: 'quizare-prod' }),
    /dedicated Firebase project/
  );
  assert.throws(
    () => getValidatedFirebaseClientConfig({ ...stagingEnv, VITE_FIREBASE_PROJECT_ID: 'demo-quizare' }),
    /dedicated Firebase project/
  );
  assert.throws(
    () => getValidatedFirebaseClientConfig({ ...stagingEnv, VITE_QUIZARE_ENV: undefined }),
    /VITE_QUIZARE_ENV=staging/
  );
});

test('rejects the demo project without the explicit E2E flag', () => {
  assert.throws(
    () => getValidatedFirebaseClientConfig({ ...VALID_ENV, VITE_FIREBASE_PROJECT_ID: 'demo-quizare' }),
    /QUIZARE is configured for quizare-prod/
  );
});

test('rejects E2E emulator configuration in production mode', () => {
  assert.throws(
    () => getValidatedFirebaseClientConfig({
      ...VALID_ENV,
      VITE_QUIZARE_E2E: 'true',
      VITE_FIREBASE_AUTH_DOMAIN: 'demo-quizare.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'demo-quizare',
      VITE_FIREBASE_STORAGE_BUCKET: 'demo-quizare.appspot.com',
      MODE: 'production',
    }),
    /cannot be enabled in a production or staging build/
  );
});

test('rejects E2E mode when it targets the production project', () => {
  assert.throws(
    () => getValidatedFirebaseClientConfig({ ...VALID_ENV, VITE_QUIZARE_E2E: 'true', MODE: 'development' }),
    /E2E mode requires demo-quizare/
  );
});
