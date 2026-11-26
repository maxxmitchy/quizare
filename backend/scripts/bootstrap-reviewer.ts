import "dotenv/config";
import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

// This allowlist intentionally limits production reviewer provisioning to the
// separately designated reviewer identity approved for the current workflow.
const APPROVED_REVIEWER_EMAIL = "maxiimitch@gmail.com";
const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
const requestedEmail = process.argv[2]?.trim().toLowerCase();

if (projectId !== "quizare-prod") {
  throw new Error('Refusing to provision a reviewer unless FIREBASE_PROJECT_ID is exactly "quizare-prod".');
}
if (!requestedEmail || requestedEmail !== APPROVED_REVIEWER_EMAIL) {
  throw new Error(`Usage: npm run reviewer:bootstrap -- ${APPROVED_REVIEWER_EMAIL}`);
}

const app = getApps()[0] ?? initializeApp({
  credential: applicationDefault(),
  projectId,
});
const auth = getAuth(app);

const user = await auth.getUserByEmail(requestedEmail);
if (user.disabled) {
  throw new Error("The target Firebase account is disabled. Enable it before granting reviewer access.");
}
if (!user.emailVerified) {
  throw new Error("The target Firebase account must verify its email before reviewer access can be granted.");
}

const existingClaims = user.customClaims ?? {};
const existingRoles = Array.isArray(existingClaims.roles)
  ? existingClaims.roles.filter((role): role is string => typeof role === "string")
  : [];
if (existingClaims.admin === true || existingRoles.includes("ADMIN")) {
  throw new Error("The reviewer identity must not have administrator privileges.");
}
if (existingRoles.includes("MODERATOR")) {
  throw new Error("The reviewer identity must not have the MODERATOR role.");
}

await auth.setCustomUserClaims(user.uid, {
  ...existingClaims,
  admin: false,
  roles: [...new Set([...existingRoles, "REVIEWER"])],
});

console.log(`Reviewer claim granted to ${requestedEmail} (uid: ${user.uid}) in project ${projectId}.`);
console.log("The user must sign out and sign in again, or force-refresh their Firebase ID token, before the new claim appears.");
