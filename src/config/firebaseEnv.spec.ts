import { describe, expect, it } from 'vitest';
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
};

describe('Firebase frontend environment validation', () => {
  it('returns clean Firebase config when all required variables are provided', () => {
    const parsed = getValidatedFirebaseClientConfig(VALID_ENV);
    expect(parsed.firebaseConfig.projectId).toBe('quizare-prod');
    expect(parsed.firestoreDatabaseId).toBe('(default)');
  });

  it('throws listing missing required VITE_FIREBASE_* keys', () => {
    for (const key of REQUIRED_FIREBASE_ENV_KEYS) {
      const envCopy: Record<string, unknown> = { ...VALID_ENV };
      delete envCopy[key];
      expect(() => getValidatedFirebaseClientConfig(envCopy)).toThrow(key);
    }
  });

  it('rejects a Firebase project other than the authoritative production project', () => {
    expect(() => getValidatedFirebaseClientConfig({
      ...VALID_ENV,
      VITE_FIREBASE_PROJECT_ID: 'cryptic-ward-440ks',
    })).toThrow(/QUIZARE is configured for quizare-prod/);
  });

  it('allows a dedicated staging project only in an explicit staging build', () => {
    const stagingEnv = {
      ...VALID_ENV,
      VITE_QUIZARE_ENV: 'staging',
      VITE_FIREBASE_AUTH_DOMAIN: 'quizare-staging.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'quizare-staging',
      VITE_FIREBASE_STORAGE_BUCKET: 'quizare-staging.firebasestorage.app',
      MODE: 'staging',
    };
    expect(getValidatedFirebaseClientConfig(stagingEnv).firebaseConfig.projectId).toBe('quizare-staging');
    expect(() => getValidatedFirebaseClientConfig({ ...stagingEnv, MODE: 'production' }))
      .toThrow(/requires a Vite staging build/);
    expect(() => getValidatedFirebaseClientConfig({ ...stagingEnv, VITE_FIREBASE_PROJECT_ID: 'quizare-prod' }))
      .toThrow(/dedicated Firebase project/);
    expect(() => getValidatedFirebaseClientConfig({ ...stagingEnv, VITE_FIREBASE_PROJECT_ID: 'demo-quizare' }))
      .toThrow(/dedicated Firebase project/);
    expect(() => getValidatedFirebaseClientConfig({ ...stagingEnv, VITE_QUIZARE_ENV: undefined }))
      .toThrow(/VITE_QUIZARE_ENV=staging/);
  });

  it('rejects placeholder template values', () => {
    expect(() =>
      getValidatedFirebaseClientConfig({
        ...VALID_ENV,
        VITE_FIREBASE_API_KEY: 'your_api_key',
      })
    ).toThrow(/VITE_FIREBASE_API_KEY/);
  });

  it('wires Vite build validation and removes firebase-applet-config.json import from firebase.ts', () => {
    const firebaseTs = fs.readFileSync(
      path.resolve(process.cwd(), 'src/services/firebase.ts'),
      'utf8'
    );
    const viteConfigTs = fs.readFileSync(
      path.resolve(process.cwd(), 'vite.config.ts'),
      'utf8'
    );
    expect(firebaseTs).not.toContain('firebase-applet-config.json');
    expect(viteConfigTs).toContain('getValidatedFirebaseClientConfig');
  });
});
