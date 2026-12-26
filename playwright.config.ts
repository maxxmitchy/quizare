import { defineConfig, devices } from '@playwright/test';

const baseURL = 'http://127.0.0.1:3000';
const inheritedEnv = { ...process.env };
// Do not carry developer/CI production credentials into the emulator process.
delete inheritedEnv.FIREBASE_SERVICE_ACCOUNT_JSON;
delete inheritedEnv.GOOGLE_APPLICATION_CREDENTIALS;
// Prevent google-auth-library/gcp-metadata from probing GCE metadata endpoints
// (169.254.169.254 / metadata.google.internal) inside local/CI Firebase Emulator runs.
if (!process.env.METADATA_SERVER_DETECTION) {
  process.env.METADATA_SERVER_DETECTION = 'none';
}

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  timeout: 30_000,
  expect: { timeout: 7_500 },
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || baseURL,
    ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH
      ? { launchOptions: { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } }
      : {}),
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium-desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'chromium-tablet', use: { ...devices['iPad (gen 7)'], browserName: 'chromium' } },
    { name: 'chromium-mobile', use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  ...(process.env.PLAYWRIGHT_SKIP_WEBSERVER === 'true'
    ? {}
    : {
        webServer: {
          command: 'firebase emulators:exec --project demo-quizare --only auth,firestore "npm run dev -- --host 127.0.0.1 --port 3000"',
          url: baseURL,
          reuseExistingServer: false,
          timeout: 180_000,
          env: {
            ...inheritedEnv,
            NODE_ENV: 'development',
            QUIZARE_E2E: 'true',
            METADATA_SERVER_DETECTION: 'none',
            FIREBASE_PROJECT_ID: 'demo-quizare',
            FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
            FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
            VITE_QUIZARE_E2E: 'true',
            VITE_QUIZARE_API_URL: '',
            VITE_FIREBASE_FIRESTORE_DATABASE_ID: '(default)',
            VITE_FIREBASE_API_KEY: 'demo-api-key',
            VITE_FIREBASE_AUTH_DOMAIN: 'demo-quizare.firebaseapp.com',
            VITE_FIREBASE_PROJECT_ID: 'demo-quizare',
            VITE_FIREBASE_APP_ID: '1:123456789:web:quizare-e2e',
          },
        },
      }),
});
