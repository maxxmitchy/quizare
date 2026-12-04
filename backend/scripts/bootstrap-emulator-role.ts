import { initializeQuizareAdmin } from "../src/firebase-init.js";

type LocalRole = "AUTHOR" | "LEARNER" | "REVIEWER" | "MODERATOR" | "ADMIN";

const email = process.argv[2]?.trim().toLowerCase();
const role = process.argv[3]?.trim().toUpperCase() as LocalRole | undefined;

if (!email || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) ||
    !role || !["AUTHOR", "LEARNER", "REVIEWER", "MODERATOR", "ADMIN"].includes(role)) {
  throw new Error(
    "Usage: npm run role:bootstrap:emulator -- <existing-local-account-email> <AUTHOR|LEARNER|REVIEWER|MODERATOR|ADMIN>",
  );
}

// Force every Admin SDK operation in this helper to the local demo emulators.
// Do not accept project IDs, credentials, or emulator hosts from the caller.
process.env.NODE_ENV = "development";
process.env.FIREBASE_PROJECT_ID = "demo-quizare";
process.env.FIRESTORE_DATABASE_ID = "(default)";
process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099";
process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
delete process.env.FIREBASE_USE_ADC;

const { adminAuth } = initializeQuizareAdmin({
  env: process.env,
  projectId: "demo-quizare",
  firestoreDatabaseId: "(default)",
  nodeEnv: "development",
});

const user = await adminAuth.getUserByEmail(email);
if (user.disabled) {
  throw new Error("The local test account is disabled. Enable it in the emulator before assigning a role.");
}

const existingClaims = user.customClaims ?? {};
const existingRoles = Array.isArray(existingClaims.roles)
  ? existingClaims.roles.filter((value): value is string => typeof value === "string")
  : [];
// Keep local test identities least-privileged and mutually exclusive across
// author, learner, reviewer, moderator and publisher roles.
const unrelatedRoles = existingRoles.filter((value) =>
  !["AUTHOR", "LEARNER", "REVIEWER", "MODERATOR", "ADMIN"].includes(value),
);
const roles = [...unrelatedRoles, role];

await adminAuth.updateUser(user.uid, { emailVerified: true });
await adminAuth.setCustomUserClaims(user.uid, {
  ...existingClaims,
  admin: false,
  roles: [...new Set(roles)],
});

console.info(`Configured local ${role} identity for ${email}.`);
console.info("Sign out and sign back in so the browser receives the updated verified-email and role claims.");
