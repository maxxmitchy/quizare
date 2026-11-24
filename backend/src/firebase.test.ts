import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { afterEach, describe, it } from "node:test";
import { deleteApp, getApps } from "firebase-admin/app";
import {
  AUTHORITATIVE_FIREBASE_PROJECT_ID,
  initializeQuizareAdmin,
  parseServiceAccountJson,
  resolveAdminInitConfig,
} from "./firebase-init.js";

function createSyntheticServiceAccount(overrides: Record<string, unknown> = {}): string {
  const { privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" },
  });

  return JSON.stringify({
    type: "service_account",
    project_id: AUTHORITATIVE_FIREBASE_PROJECT_ID,
    private_key_id: "synthetic-key-id",
    private_key: privateKey,
    client_email: "quizare-server-runtime@quizare-prod.iam.gserviceaccount.com",
    client_id: "1234567890",
    ...overrides,
  });
}

afterEach(async () => {
  await Promise.all(getApps().map((app) => deleteApp(app)));
});

describe("Firebase Admin credential resolution and initialization", () => {
  it("parses valid FIREBASE_SERVICE_ACCOUNT_JSON for quizare-prod", () => {
    const raw = createSyntheticServiceAccount();
    const parsed = parseServiceAccountJson(raw);
    assert.equal(parsed.projectId, "quizare-prod");
    assert.equal(parsed.clientEmail, "quizare-server-runtime@quizare-prod.iam.gserviceaccount.com");
    assert.equal(parsed.privateKey?.includes("-----BEGIN PRIVATE KEY-----"), true);
  });

  it("normalizes escaped newlines in private_key", () => {
    const { privateKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" },
    });
    const escapedKey = privateKey.replace(/\n/g, "\\n");
    const raw = JSON.stringify({
      type: "service_account",
      project_id: "quizare-prod",
      client_email: "quizare-server-runtime@quizare-prod.iam.gserviceaccount.com",
      private_key: escapedKey,
    });

    const parsed = parseServiceAccountJson(raw);
    assert.equal(parsed.privateKey?.includes("\n"), true);
    assert.equal(parsed.privateKey?.includes("\\n"), false);
  });

  it("fails safely on malformed JSON without leaking raw secret content", () => {
    const sentinel = "TOP_SECRET_MALFORMED_PAYLOAD_12345";
    let thrown: unknown;
    try {
      parseServiceAccountJson(`{"private_key":"${sentinel}"`);
    } catch (error) {
      thrown = error;
    }
    assert.ok(thrown instanceof Error);
    assert.equal(thrown.message, "FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.");
    assert.equal(thrown.message.includes(sentinel), false);
  });

  it("fails safely when project_id belongs to another project without leaking secret fields", () => {
    const sentinelEmail = "secret-sa@other-project.iam.gserviceaccount.com";
    const raw = createSyntheticServiceAccount({
      project_id: "other-untrusted-project",
      client_email: sentinelEmail,
    });
    let thrown: unknown;
    try {
      parseServiceAccountJson(raw);
    } catch (error) {
      thrown = error;
    }
    assert.ok(thrown instanceof Error);
    assert.match(thrown.message, /belongs to another project/);
    assert.equal(thrown.message.includes("other-untrusted-project"), false);
    assert.equal(thrown.message.includes(sentinelEmail), false);
    assert.equal(thrown.message.includes("PRIVATE KEY"), false);
  });

  it("fails safely when required credential fields are missing or credential type is wrong", () => {
    assert.throws(
      () => parseServiceAccountJson(JSON.stringify({ type: "service_account", project_id: "quizare-prod" })),
      /missing required service-account credential fields/
    );
    assert.throws(
      () => parseServiceAccountJson(createSyntheticServiceAccount({ type: "authorized_user" })),
      /must be a service account credential/
    );
    assert.throws(
      () => parseServiceAccountJson(createSyntheticServiceAccount({ private_key: "not-a-pem-key" })),
      /invalid private key format/
    );
  });

  it("fails safely in production when FIREBASE_SERVICE_ACCOUNT_JSON is missing or empty", () => {
    assert.throws(
      () =>
        resolveAdminInitConfig({
          env: {},
          projectId: "quizare-prod",
          nodeEnv: "production",
        }),
      /Missing required FIREBASE_SERVICE_ACCOUNT_JSON/
    );
    assert.throws(
      () =>
        resolveAdminInitConfig({
          env: { FIREBASE_SERVICE_ACCOUNT_JSON: "   " },
          projectId: "quizare-prod",
          nodeEnv: "production",
        }),
      /empty/
    );
  });

  it("preserves local ADC fallback in development when FIREBASE_SERVICE_ACCOUNT_JSON is unset", () => {
    const resolved = resolveAdminInitConfig({
      env: {},
      projectId: "quizare-prod",
      nodeEnv: "development",
    });
    assert.deepEqual(resolved, { mode: "adc", projectId: "quizare-prod" });
  });

  it("allows ADC in production only when FIREBASE_USE_ADC=true is explicitly configured", () => {
    const resolved = resolveAdminInitConfig({
      env: { FIREBASE_USE_ADC: "true" },
      projectId: "quizare-prod",
      nodeEnv: "production",
    });
    assert.deepEqual(resolved, { mode: "adc", projectId: "quizare-prod" });
  });

  it("initializes Firebase Admin Auth and Firestore (default) from FIREBASE_SERVICE_ACCOUNT_JSON", () => {
    const secretJson = createSyntheticServiceAccount();
    const services = initializeQuizareAdmin({
      env: { FIREBASE_SERVICE_ACCOUNT_JSON: secretJson },
      projectId: "quizare-prod",
      firestoreDatabaseId: "(default)",
      nodeEnv: "production",
    });
    assert.equal(services.credentialMode, "service_account");
    assert.equal(services.app.options.projectId, "quizare-prod");
    assert.ok(services.adminAuth);
    assert.ok(services.adminDb);
    assert.equal(getApps().length, 1);

    // Reusing initializeQuizareAdmin does not create a duplicate Firebase App instance.
    const reused = initializeQuizareAdmin({
      env: { FIREBASE_SERVICE_ACCOUNT_JSON: secretJson },
      projectId: "quizare-prod",
      firestoreDatabaseId: "(default)",
      nodeEnv: "production",
    });
    assert.equal(reused.app, services.app);
    assert.equal(getApps().length, 1);
  });
});
