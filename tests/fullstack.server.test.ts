import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import request from "supertest";
import {
  configureAiStudioServerEnv,
  createFullStackApp,
  createUnconfiguredDevApiMount,
  resolveServerHost,
  resolveServerPort,
} from "../server-runtime.ts";

// Ensure same-origin mode matches server.ts runtime before loading backend/src/app.ts.
process.env.QUIZARE_SAME_ORIGIN_MODE = "true";
process.env.NODE_ENV ||= "test";
process.env.FIREBASE_PROJECT_ID ||= "demo-quizare";
const { mountQuizareApi } = await import("../backend/src/app.ts");

const tempDirs: string[] = [];

function createTempDist(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "quizare-dist-"));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, "assets"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "index.html"),
    "<!doctype html><html><head><title>QUIZARE</title></head><body><div id='root'></div></body></html>"
  );
  fs.writeFileSync(path.join(dir, "assets", "app.js"), "console.log('quizare');");
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("AI Studio full-stack server integration", () => {
  it("resolves server port cleanly across CLI flags, AI Studio nginx proxy, and Cloud Run PORT", () => {
    assert.equal(
      resolveServerPort(["--port", "3000", "--host", "0.0.0.0"], {
        PORT: "8080",
        NGINX_PORT: "8080",
        DEFAULT_APP_PORT: "3000",
      }),
      3000
    );
    assert.equal(
      resolveServerPort([], { PORT: "8080", NGINX_PORT: "8080", DEFAULT_APP_PORT: "3000" }),
      3000
    );
    assert.equal(resolveServerPort([], { PORT: "8080" }), 8080);
    assert.equal(resolveServerPort([], {}), 3000);
    assert.equal(resolveServerHost(["--host=127.0.0.1"], {}), "127.0.0.1");
  });

  it("configures AI Studio runtime env without inferring production or weakening project safeguards", () => {
    const previewWithoutProject: Record<string, string | undefined> = {
      NODE_ENV: "development",
      APPLET_ID: "applet-123",
      CONTROL_PLANE_API_DIR: "/app/control-plane-api",
    };
    configureAiStudioServerEnv(previewWithoutProject);
    assert.equal(previewWithoutProject.QUIZARE_SAME_ORIGIN_MODE, "true");
    assert.equal(previewWithoutProject.FIREBASE_PROJECT_ID, undefined);
    assert.equal(previewWithoutProject.QUIZARE_ALLOW_PRODUCTION_FIREBASE, undefined);

    const previewWithDevelopmentSecret: Record<string, string | undefined> = {
      NODE_ENV: "development",
      APPLET_ID: "applet-123",
      CONTROL_PLANE_API_DIR: "/app/control-plane-api",
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({ project_id: "quizare-dev" }),
    };
    configureAiStudioServerEnv(previewWithDevelopmentSecret);
    assert.equal(previewWithDevelopmentSecret.FIREBASE_PROJECT_ID, "quizare-dev");
    assert.equal(previewWithDevelopmentSecret.QUIZARE_ALLOW_PRODUCTION_FIREBASE, undefined);

    const explicitDevelopmentProject: Record<string, string | undefined> = {
      NODE_ENV: "development",
      FIREBASE_PROJECT_ID: "quizare-dev",
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({ project_id: "quizare-prod" }),
    };
    configureAiStudioServerEnv(explicitDevelopmentProject);
    assert.equal(explicitDevelopmentProject.FIREBASE_PROJECT_ID, "quizare-dev");

    const prodWithSecretEnv: Record<string, string | undefined> = {
      NODE_ENV: "production",
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({ project_id: "quizare-prod" }),
    };
    configureAiStudioServerEnv(prodWithSecretEnv);
    assert.equal(prodWithSecretEnv.FIREBASE_PROJECT_ID, "quizare-prod");

    const prodMissingSecretEnv: Record<string, string | undefined> = {
      NODE_ENV: "production",
      APPLET_ID: "applet-123",
      CONTROL_PLANE_API_DIR: "/app/control-plane-api",
    };
    configureAiStudioServerEnv(prodMissingSecretEnv);
    assert.equal(prodMissingSecretEnv.FIREBASE_PROJECT_ID, undefined);

    const e2eEnv: Record<string, string | undefined> = {
      NODE_ENV: "development",
      QUIZARE_E2E: "true",
      APPLET_ID: "applet-123",
      CONTROL_PLANE_API_DIR: "/app/control-plane-api",
    };
    configureAiStudioServerEnv(e2eEnv);
    assert.equal(e2eEnv.FIREBASE_PROJECT_ID, undefined);
    assert.equal(e2eEnv.QUIZARE_ALLOW_PRODUCTION_FIREBASE, undefined);
  });

  it("serves static SPA assets and index.html while handling /health/* and /v1/* on the same origin", async () => {
    const distDir = createTempDist();
    const app = await createFullStackApp({
      mountApi: mountQuizareApi,
      apiDependencies: { firestoreReadinessProbe: async () => {} },
      isProduction: true,
      distDir,
    });

    const home = await request(app).get("/");
    assert.equal(home.status, 200);
    assert.match(home.headers["content-type"] ?? "", /text\/html/);
    assert.match(home.text, /<div id='root'><\/div>/);
    assert.equal(home.headers["cross-origin-opener-policy"], "same-origin-allow-popups");
    assert.equal(home.headers["x-frame-options"], undefined);

    const spaRoute = await request(app).get("/discover/competition-123");
    assert.equal(spaRoute.status, 200);
    assert.match(spaRoute.text, /QUIZARE/);

    const staticAsset = await request(app).get("/assets/app.js");
    assert.equal(staticAsset.status, 200);
    assert.match(staticAsset.text, /quizare/);

    const live = await request(app).get("/health/live");
    assert.equal(live.status, 200);
    assert.deepEqual(live.body, { status: "ok", service: "quizare-api" });

    const ready = await request(app).get("/health/ready");
    assert.equal(ready.status, 200);
    assert.deepEqual(ready.body, { status: "ready", service: "quizare-api" });

    const apiUnauth = await request(app).get("/v1/me");
    assert.equal(apiUnauth.status, 401);
    assert.equal(apiUnauth.body.error.code, "UNAUTHENTICATED");

    const protectedRewardRoute = await request(app)
      .post("/v1/quizzes/challenge-123/reward-funding/checkout")
      .send({});
    assert.equal(protectedRewardRoute.status, 401);
    assert.equal(protectedRewardRoute.body.error.code, "UNAUTHENTICATED");

    const unknownApiRoute = await request(app).get("/v1/does-not-exist");
    assert.equal(unknownApiRoute.status, 404);
    assert.equal(unknownApiRoute.body.error.code, "NOT_FOUND");
  });

  it("allows same-origin browser API calls while blocking untrusted cross-origin requests", async () => {
    const distDir = createTempDist();
    const app = await createFullStackApp({
      mountApi: mountQuizareApi,
      apiDependencies: { firestoreReadinessProbe: async () => {} },
      isProduction: true,
      distDir,
    });

    const sameOriginPost = await request(app)
      .post("/v1/quizzes")
      .set("X-Forwarded-Proto", "https")
      .set("X-Forwarded-Host", "ais-pre-example.run.app")
      .set("Origin", "https://ais-pre-example.run.app")
      .send({});
    assert.equal(sameOriginPost.status, 401);
    assert.equal(sameOriginPost.body.error.code, "UNAUTHENTICATED");

    const crossOriginPost = await request(app)
      .post("/v1/quizzes")
      .set("X-Forwarded-Proto", "https")
      .set("X-Forwarded-Host", "ais-pre-example.run.app")
      .set("Origin", "https://evil.example")
      .send({});
    assert.equal(crossOriginPost.status, 403);
    assert.equal(crossOriginPost.body.error.code, "ORIGIN_NOT_ALLOWED");
  });

  it("reports 503 not_ready without leaking internal details when Firestore probe fails", async () => {
    const distDir = createTempDist();
    const app = await createFullStackApp({
      mountApi: mountQuizareApi,
      apiDependencies: {
        firestoreReadinessProbe: async () => {
          throw new Error("sensitive-service-account-or-iam-failure");
        },
      },
      isProduction: true,
      distDir,
    });

    const ready = await request(app).get("/health/ready");
    assert.equal(ready.status, 503);
    assert.equal(ready.body.status, "not_ready");
    assert.equal(JSON.stringify(ready.body).includes("sensitive-service-account"), false);
  });

  it("keeps the development server alive with safe 503 stubs when backend Firebase Admin config is missing", async () => {
    const distDir = createTempDist();
    const app = await createFullStackApp({
      mountApi: createUnconfiguredDevApiMount(),
      isProduction: true,
      distDir,
    });

    const home = await request(app).get("/");
    assert.equal(home.status, 200);

    const live = await request(app).get("/health/live");
    assert.equal(live.status, 200);
    assert.equal(live.body.status, "ok");
    assert.equal(live.body.apiConfigured, false);

    const ready = await request(app).get("/health/ready");
    assert.equal(ready.status, 503);
    assert.equal(ready.body.status, "not_ready");
    assert.equal(ready.body.error.code, "API_NOT_CONFIGURED");

    const api = await request(app).get("/v1/me");
    assert.equal(api.status, 503);
    assert.equal(api.body.error.code, "API_NOT_CONFIGURED");
  });
});
