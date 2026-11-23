import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { config } from "./config.js";
import { adminDb } from "./firebase.js";
import { createHealthRouter, type FirestoreReadinessProbe } from "./routes/health.js";
import { meRouter } from "./routes/me.js";
import { quizzesRouter } from "./routes/quizzes.js";
import { usersRouter } from "./routes/users.js";
import { registrationsRouter } from "./routes/registrations.js";
import { attemptsRouter } from "./routes/attempts.js";
import { resultsRouter } from "./routes/results.js";
import { communityRouter } from "./routes/community.js";
import { adminRouter } from "./routes/admin.js";

export type AppDependencies = {
  firestoreReadinessProbe?: FirestoreReadinessProbe;
};

const defaultFirestoreReadinessProbe: FirestoreReadinessProbe = async () => {
  // A read-only point lookup verifies Firestore reachability and the runtime
  // identity's read permission without creating or mutating a health document.
  await adminDb.doc("_system/health").get();
};

export const createApp = (dependencies: AppDependencies = {}) => {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use(helmet());
  app.use(cors({
    origin(origin, callback) {
      // Requests without an Origin header are non-browser clients (e.g. health probes).
      if (!origin || config.allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error("Origin is not allowed by CORS."));
    },
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type", "Idempotency-Key"],
    maxAge: 600,
  }));
  app.use(express.json({ limit: config.jsonLimit, strict: true }));

  app.get("/", (_req, res) => res.status(200).json({ service: "quizare-api", version: "v1" }));
  app.use("/health", createHealthRouter(dependencies.firestoreReadinessProbe ?? defaultFirestoreReadinessProbe));

  app.use("/v1", rateLimit({
    windowMs: config.rateLimitWindowMs,
    limit: config.rateLimitMax,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: { code: "RATE_LIMITED", message: "Too many requests. Please try again shortly." } },
  }));
  app.use("/v1/me", meRouter);
  app.use("/v1/quizzes", quizzesRouter);
  app.use("/v1/users", usersRouter);
  app.use("/v1/registrations", registrationsRouter);
  app.use("/v1/attempts", attemptsRouter);
  app.use("/v1/results", resultsRouter);
  app.use("/v1/community", communityRouter);
  app.use("/v1/admin", adminRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "The requested API route does not exist." } });
  });

  const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    if (error instanceof SyntaxError) {
      res.status(400).json({ error: { code: "INVALID_JSON", message: "The request body contains invalid JSON." } });
      return;
    }

    if (typeof error === "object" && error !== null && "status" in error && typeof error.status === "number") {
      const code = "code" in error && typeof error.code === "string" ? error.code : "REQUEST_REJECTED";
      const message = error instanceof Error ? error.message : "The request could not be completed.";
      res.status(error.status).json({ error: { code, message } });
      return;
    }
    if (error instanceof Error && error.message === "Origin is not allowed by CORS.") {
      res.status(403).json({ error: { code: "ORIGIN_NOT_ALLOWED", message: "This origin is not allowed." } });
      return;
    }
    // Never return stack traces, provider payloads, or internal error details to clients.
    console.error("Unhandled API error", error);
    res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "An unexpected server error occurred." } });
  };
  app.use(errorHandler);

  return app;
};
