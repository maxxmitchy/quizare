import { createApp, getFirebaseAdminStartupInfo } from "./app.js";
import { config } from "./config.js";

const app = createApp();
const server = app.listen(config.port, "0.0.0.0", () => {
  const startupInfo = getFirebaseAdminStartupInfo();
  console.info(
    `QUIZARE API listening on port ${config.port} (${config.nodeEnv}) [firebaseAdminMode=${startupInfo.credentialMode}, projectId=${startupInfo.projectId}].`
  );
});

const shutdown = (signal: string) => {
  console.info(`Received ${signal}; closing HTTP server.`);
  server.close((error) => {
    if (error) {
      console.error("Graceful shutdown failed", error);
      process.exitCode = 1;
    }
  });
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));