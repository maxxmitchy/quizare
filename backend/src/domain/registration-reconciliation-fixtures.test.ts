import assert from "node:assert/strict";
import test from "node:test";
import {
  REGISTRATION_RECONCILIATION_FIXTURE_PREFIX,
  REGISTRATION_RECONCILIATION_SCENARIOS,
  registrationReconciliationFixture,
  registrationReconciliationFixtureDocumentIds,
} from "./registration-reconciliation-fixtures.js";

test("local reconciliation fixtures use stable, isolated IDs and matching quiz references", () => {
  const { quiz, registrations } = registrationReconciliationFixture;
  assert.ok(quiz.id.startsWith(REGISTRATION_RECONCILIATION_FIXTURE_PREFIX));
  assert.equal(quiz.registeredCount, registrations.length);
  assert.equal(new Set(registrationReconciliationFixtureDocumentIds.map(({ collection, id }) => collection + "/" + id)).size, registrationReconciliationFixtureDocumentIds.length);
  for (const registration of registrations) {
    assert.ok(registration.id.startsWith(REGISTRATION_RECONCILIATION_FIXTURE_PREFIX));
    assert.equal(registration.quizId, quiz.id);
    assert.ok(registration.registeredAtMs >= 0);
    assert.ok(["FREE_CONFIRMED", "VERIFIED_PAID"].includes(registration.paymentStatus));
  }
});

test("the local seeder exposes the complete reconciliation scenario matrix", () => {
  assert.deepEqual(REGISTRATION_RECONCILIATION_SCENARIOS, [
    "clean",
    "drift",
    "missing-in-postgres",
    "missing-in-firestore",
    "duplicate-firestore",
    "transaction",
    "timestamp",
  ]);
  assert.equal(
    registrationReconciliationFixtureDocumentIds.at(-1)?.id,
    REGISTRATION_RECONCILIATION_FIXTURE_PREFIX + "_duplicate_registration",
  );
});
