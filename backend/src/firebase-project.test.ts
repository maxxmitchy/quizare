import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  E2E_FIREBASE_PROJECT_ID,
  PRODUCTION_FIREBASE_PROJECT_ID,
  resolveFirebaseProjectId,
} from "./firebase-project.js";

describe("Firebase Admin project selection safety", () => {
  it("never guesses a project for an ordinary local process", () => {
    assert.throws(
      () => resolveFirebaseProjectId({}, "development", false),
      /must be explicitly configured/,
    );
  });

  it("accepts an explicitly selected non-production development project", () => {
    assert.equal(
      resolveFirebaseProjectId({ FIREBASE_PROJECT_ID: "quizare-dev" }, "development", false),
      "quizare-dev",
    );
  });

  it("blocks local production access unless a second explicit opt-in is present", () => {
    assert.throws(
      () => resolveFirebaseProjectId({ FIREBASE_PROJECT_ID: PRODUCTION_FIREBASE_PROJECT_ID }, "development", false),
      /QUIZARE_ALLOW_PRODUCTION_FIREBASE=true/,
    );
    assert.equal(
      resolveFirebaseProjectId({
        FIREBASE_PROJECT_ID: PRODUCTION_FIREBASE_PROJECT_ID,
        QUIZARE_ALLOW_PRODUCTION_FIREBASE: "true",
      }, "development", false),
      PRODUCTION_FIREBASE_PROJECT_ID,
    );
  });

  it("requires the authoritative project in production", () => {
    assert.throws(
      () => resolveFirebaseProjectId({ FIREBASE_PROJECT_ID: "quizare-dev" }, "production", false),
      /authoritative "quizare-prod"/,
    );
    assert.equal(
      resolveFirebaseProjectId({ FIREBASE_PROJECT_ID: PRODUCTION_FIREBASE_PROJECT_ID }, "production", false),
      PRODUCTION_FIREBASE_PROJECT_ID,
    );
  });

  it("requires a dedicated Firebase project for staging", () => {
    assert.equal(
      resolveFirebaseProjectId({ FIREBASE_PROJECT_ID: "quizare-staging" }, "staging", false),
      "quizare-staging",
    );
    assert.throws(
      () => resolveFirebaseProjectId({ FIREBASE_PROJECT_ID: PRODUCTION_FIREBASE_PROJECT_ID }, "staging", false),
      /dedicated non-production/,
    );
    assert.throws(
      () => resolveFirebaseProjectId({ FIREBASE_PROJECT_ID: E2E_FIREBASE_PROJECT_ID }, "staging", false),
      /dedicated non-production/,
    );
    assert.throws(
      () => resolveFirebaseProjectId({ FIREBASE_PROJECT_ID: "YOUR_STAGING_PROJECT_ID" }, "staging", false),
      /valid dedicated Firebase project ID/,
    );
  });

  it("pins E2E mode to the demo project and rejects production mode", () => {
    assert.equal(resolveFirebaseProjectId({}, "development", true), E2E_FIREBASE_PROJECT_ID);
    assert.throws(
      () => resolveFirebaseProjectId({ FIREBASE_PROJECT_ID: "quizare-prod" }, "development", true),
      /E2E mode requires FIREBASE_PROJECT_ID/,
    );
    assert.throws(
      () => resolveFirebaseProjectId({ FIREBASE_PROJECT_ID: E2E_FIREBASE_PROJECT_ID }, "production", true),
      /cannot run with NODE_ENV=production or staging/,
    );
    assert.throws(
      () => resolveFirebaseProjectId({ FIREBASE_PROJECT_ID: E2E_FIREBASE_PROJECT_ID }, "staging", true),
      /cannot run with NODE_ENV=production or staging/,
    );
  });
});
