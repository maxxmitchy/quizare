import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { config } from "./config.js";
import { healthRouter } from "./routes/health.js";
import { meRouter } from "./routes/me.js";

export const createApp = () => {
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
  app.use("/health", healthRouter);

  app.use("/v1", rateLimit({
    windowMs: config.rateLimitWindowMs,
    limit: config.rateLimitMax,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: { code: "RATE_LIMITED", message: "Too many requests. Please try again shortly." } },
  }));
  app.use("/v1/me", meRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "The requested API route does not exist." } });
  });

  const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    if (error instanceof SyntaxError) {
      res.status(400).json({ error: { code: "INVALID_JSON", message: "The request body contains invalid JSON." } });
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