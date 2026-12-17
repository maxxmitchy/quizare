export const REGISTRATION_RECONCILIATION_FIXTURE_PREFIX = "quizare_local_reconcile_fixture_v1";

export const REGISTRATION_RECONCILIATION_SCENARIOS = [
  "clean",
  "drift",
  "missing-in-postgres",
  "missing-in-firestore",
  "duplicate-firestore",
  "transaction",
  "timestamp",
] as const;

export const registrationReconciliationFixture = {
  quiz: {
    id: REGISTRATION_RECONCILIATION_FIXTURE_PREFIX + "_quiz",
    status: "REGISTRATION_OPEN",
    challengeType: "FREE",
    creatorId: REGISTRATION_RECONCILIATION_FIXTURE_PREFIX + "_creator",
    visibility: "PUBLIC",
    startTimeMs: 1_800_000_100_000,
    registrationDeadlineMs: 1_800_000_050_000,
    entryFeeMinor: 0,
    registeredCount: 2,
    title: "Local registration reconciliation fixture",
  },
  registrations: [
    {
      id: REGISTRATION_RECONCILIATION_FIXTURE_PREFIX + "_registration_1",
      quizId: REGISTRATION_RECONCILIATION_FIXTURE_PREFIX + "_quiz",
      userId: REGISTRATION_RECONCILIATION_FIXTURE_PREFIX + "_user_1",
      paymentStatus: "FREE_CONFIRMED",
      transactionId: null,
      registeredAtMs: 1_800_000_000_000,
    },
    {
      id: REGISTRATION_RECONCILIATION_FIXTURE_PREFIX + "_registration_2",
      quizId: REGISTRATION_RECONCILIATION_FIXTURE_PREFIX + "_quiz",
      userId: REGISTRATION_RECONCILIATION_FIXTURE_PREFIX + "_user_2",
      paymentStatus: "VERIFIED_PAID",
      transactionId: "local-fixture-transaction-2",
      registeredAtMs: 1_800_000_010_000,
    },
  ],
} as const;

export const registrationReconciliationFixtureDocumentIds = [
  { collection: "quizzes", id: registrationReconciliationFixture.quiz.id },
  ...registrationReconciliationFixture.registrations.map((registration) => ({
    collection: "quiz_registrations",
    id: registration.id,
  })),
  {
    collection: "quiz_registrations",
    id: REGISTRATION_RECONCILIATION_FIXTURE_PREFIX + "_duplicate_registration",
  },
] as const;
