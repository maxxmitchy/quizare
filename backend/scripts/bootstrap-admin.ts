import "dotenv/config";
import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

const APPROVED_BOOTSTRAP_EMAIL = "chinedumaduemezia6@gmail.com";
const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
const requestedEmail = process.argv[2]?.trim().toLowerCase();

if (projectId !== "quizare-prod") {
  throw new Error('Refusing to bootstrap an administrator unless FIREBASE_PROJECT_ID is exactly "quizare-prod".');
}
if (!requestedEmail || requestedEmail !== APPROVED_BOOTSTRAP_EMAIL) {
  throw new Error(`Usage: npm run admin:bootstrap -- ${APPROVED_BOOTSTRAP_EMAIL}`);
}

const app = getApps()[0] ?? initializeApp({
  credential: applicationDefault(),
  projectId,
});
const auth = getAuth(app);

const user = await auth.getUserByEmail(requestedEmail);
if (user.disabled) {
  throw new Error("The target Firebase account is disabled. Enable it before granting administrator access.");
}
if (!user.emailVerified) {
  throw new Error("The target Firebase account must verify its email before administrator access can be granted.");
}

const existingClaims = user.customClaims ?? {};
const existingRoles = Array.isArray(existingClaims.roles)
  ? existingClaims.roles.filter((role): role is string => typeof role === "string")
  : [];
await auth.setCustomUserClaims(user.uid, {
  ...existingClaims,
  admin: true,
  roles: [...new Set([...existingRoles, "ADMIN"])],
});

console.log(`Administrator claim granted to ${requestedEmail} (uid: ${user.uid}) in project ${projectId}.`);
console.log("The user must sign out and sign in again, or force-refresh their Firebase ID token, before the new claim appears.");
