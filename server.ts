import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { createFullStackApp, resolveServerHost, resolveServerPort, type MountApiFn } from "./server-runtime.ts";

// Enable same-origin full-stack mode before loading backend config so same-origin
// deployments do not require a separate external CORS_ORIGINS URL.
process.env.QUIZARE_SAME_ORIGIN_MODE = "true";

const rootDir = import.meta.dirname;
const isProduction = process.env.NODE_ENV === "production";
const distDir = path.resolve(rootDir, "dist");

async function loadBackendApi(): Promise<{ mountQuizareApi: MountApiFn }> {
  const compiledAppPath = path.resolve(rootDir, "backend/dist/app.js");
  if (isProduction && fs.existsSync(compiledAppPath)) {
    return (await import("./backend/dist/app.js")) as { mountQuizareApi: MountApiFn };
  }

  try {
    return (await import("./backend/src/app.ts")) as { mountQuizareApi: MountApiFn };
  } catch (error) {
    if (fs.existsSync(compiledAppPath)) {
      return (await import("./backend/dist/app.js")) as { mountQuizareApi: MountApiFn };
    }
    throw error;
  }
}

const { mountQuizareApi } = await loadBackendApi();

let viteServer: { close: () => Promise<void> } | null = null;

const app = await createFullStackApp({
  mountApi: mountQuizareApi,
  isProduction,
  distDir,
  attachViteMiddlewares: async (expressApp) => {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== "true",
        watch: process.env.DISABLE_HMR === "true" ? null : {},
      },
      appType: "spa",
    });
    viteServer = vite;
    expressApp.use(vite.middlewares);
  },
});

const port = resolveServerPort(process.argv.slice(2), process.env);
const host = resolveServerHost(process.argv.slice(2), process.env);

const server = app.listen(port, host, () => {
  console.info(
    `QUIZARE full-stack server listening on http://${host}:${port} (${isProduction ? "production" : "development"}).`
  );
});

const shutdown = (signal: string) => {
  console.info(`Received ${signal}; shutting down QUIZARE server.`);
  server.close(async (error) => {
    if (error) {
      console.error("HTTP server shutdown failed", error);
      process.exitCode = 1;
    }
    if (viteServer) {
      try {
        await viteServer.close();
      } catch (viteError) {
        console.error("Vite dev server shutdown failed", viteError);
        process.exitCode = 1;
      }
    }
  });
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
