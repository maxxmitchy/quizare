import { config } from "./config.js";
import { initializeQuizareAdmin } from "./firebase-init.js";

const { adminAuth, adminDb, credentialMode } = initializeQuizareAdmin({
  env: process.env,
  projectId: config.projectId,
  firestoreDatabaseId: config.firestoreDatabaseId,
  nodeEnv: config.nodeEnv,
});

export { adminAuth, adminDb, credentialMode };