import "dotenv/config";
import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  configureAiStudioServerEnv,
  createFullStackApp,
  createUnconfiguredDevApiMount,
  resolveServerHost,
  resolveServerPort,
  type MountApiFn,
} from "./server-runtime.ts";

const rootDir = import.meta.dirname;
// Load ignored server-only backend/.env without overriding hosting runtime secrets.
dotenv.config({ path: path.resolve(rootDir, "backend/.env") });
configureAiStudioServerEnv(process.env);
const isProduction = process.env.NODE_ENV === "production";
const distDir = path.resolve(rootDir, "dist");

type BackendAppModule = {
  mountQuizareApi: MountApiFn;
  getFirebaseAdminStartupInfo: () => {
    credentialMode: "service_account" | "adc";
    projectId: string;
  };
};

async function importCompiledBackend(compiledAppPath: string): Promise<BackendAppModule> {
  return (await import(pathToFileURL(compiledAppPath).href)) as BackendAppModule;
}

async function loadBackendApi(): Promise<BackendAppModule> {
  const compiledAppPath = path.resolve(rootDir, "backend/dist/app.js");
  if (isProduction && fs.existsSync(compiledAppPath)) {
    return importCompiledBackend(compiledAppPath);
  }

  try {
    return (await import("./backend/src/app.ts")) as BackendAppModule;
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
    if ((code === "ERR_UNKNOWN_FILE_EXTENSION" || code === "ERR_MODULE_NOT_FOUND") && fs.existsSync(compiledAppPath)) {
      return importCompiledBackend(compiledAppPath);
    }
    throw error;
  }
}

let mountApi: MountApiFn;
let startupInfo: { credentialMode: string; projectId: string };

if (isProduction) {
  const backendModule = await loadBackendApi();
  mountApi = backendModule.mountQuizareApi;
  startupInfo = backendModule.getFirebaseAdminStartupInfo();
} else {
  try {
    const backendModule = await loadBackendApi();
    mountApi = backendModule.mountQuizareApi;
    startupInfo = backendModule.getFirebaseAdminStartupInfo();
  } catch (error) {
    const safeReason = error instanceof Error ? error.message : "Backend API configuration unavailable.";
    console.warn(`Starting QUIZARE development server without trusted /v1 API: ${safeReason}`);
    mountApi = createUnconfiguredDevApiMount();
    startupInfo = { credentialMode: "disabled", projectId: "unconfigured" };
  }
}

let viteServer: { close: () => Promise<void> } | null = null;

const app = await createFullStackApp({
  mountApi,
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
    `QUIZARE full-stack server listening on http://${host}:${port} (${isProduction ? "production" : "development"}) [firebaseAdminMode=${startupInfo.credentialMode}, projectId=${startupInfo.projectId}].`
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
