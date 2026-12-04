import express, { type ErrorRequestHandler, type Express, type Request, type RequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { config } from "./config.js";
import { adminDb, credentialMode } from "./firebase.js";
import { createHealthRouter, type FirestoreReadinessProbe } from "./routes/health.js";
import { meRouter } from "./routes/me.js";
import { advancementRouter } from "./routes/advancement.js";
import { opportunitiesRouter } from "./routes/opportunities.js";
import { peerReviewsRouter } from "./routes/peer-reviews.js";
import { artifactFilesRouter } from "./routes/artifact-files.js";
import { publicProfilesRouter } from "./routes/public-profiles.js";
import { learningRouter } from "./routes/learning.js";
import { learningEditorialRouter } from "./routes/learning-editorial.js";
import { coachRouter } from "./routes/coach.js";
import { aiWorkforceRouter } from "./routes/ai-workforce.js";
import { communityRouter } from "./routes/community.js";
import { quizzesRouter } from "./routes/quizzes.js";
import { usersRouter } from "./routes/users.js";
import { registrationsRouter } from "./routes/registrations.js";
import { attemptsRouter } from "./routes/attempts.js";
import { resultsRouter } from "./routes/results.js";
import { adminRouter } from "./routes/admin.js";
import { progressionRouter } from "./routes/progression.js";
import { questionBankRouter } from "./routes/question-bank.js";
import { questionTaxonomyRouter } from "./routes/question-taxonomy.js";
import { masterQuestionsRouter } from "./routes/master-questions.js";
import { rewardFundingRouter } from "./routes/reward-funding.js";
import { rewardPayoutRouter } from "./routes/reward-payouts.js";
import { rewardRefundRouter } from "./routes/reward-refunds.js";
import { rewardReconciliationRouter } from "./routes/reward-reconciliation.js";
import { campaignOversightRouter } from "./routes/campaign-oversight.js";
import { rewardGovernanceRouter } from "./routes/reward-governance.js";

export type AppDependencies = {
  firestoreReadinessProbe?: FirestoreReadinessProbe;
};

export type MountQuizareApiOptions = {
  mountRootStatusRoute?: boolean;
  mountGlobalSecurityMiddleware?: boolean;
  mountCatchAllNotFound?: boolean;
  allowSameOrigin?: boolean;
};

const defaultFirestoreReadinessProbe: FirestoreReadinessProbe = async () => {
  // A read-only point lookup verifies Firestore reachability and the runtime
  // identity's read permission without creating or mutating a health document.
  await adminDb.doc("_system/health").get();
};

export function isSameOriginRequest(req: Request, origin: string): boolean {
  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    return false;
  }
  if (parsedOrigin.protocol !== "http:" && parsedOrigin.protocol !== "https:") {
    return false;
  }

  const forwardedHost = req.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || req.get("host")?.trim();
  if (!host) return false;

  const forwardedProto = req.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const protocol = forwardedProto || req.protocol;
  if (!protocol) return false;

  return parsedOrigin.origin === `${protocol}://${host}`;
}

export function createApiErrorHandler(): ErrorRequestHandler {
  return (error: unknown, _req, res, _next) => {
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
}

export function mountQuizareApi(
  app: Express,
  dependencies: AppDependencies = {},
  options: MountQuizareApiOptions = {}
): void {
  const {
    mountRootStatusRoute = false,
    mountGlobalSecurityMiddleware = false,
    mountCatchAllNotFound = false,
    allowSameOrigin = false,
  } = options;

  const corsMiddleware: RequestHandler = (req, res, next) => {
    const origin = req.header("origin");
    // Requests without an Origin header are same-origin GETs or non-browser probes.
    if (!origin) {
      cors({ origin: false })(req, res, next);
      return;
    }
    if (
      config.allowedOrigins.includes(origin) ||
      (allowSameOrigin && isSameOriginRequest(req, origin))
    ) {
      cors({
        origin: true,
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allowedHeaders: ["Authorization", "Content-Type", "Idempotency-Key", "X-File-Name"],
        maxAge: 600,
      })(req, res, next);
      return;
    }
    next(new Error("Origin is not allowed by CORS."));
  };

  const apiSecurityMiddleware: RequestHandler[] = [
    helmet(),
    corsMiddleware,
    express.json({ limit: config.jsonLimit, strict: true }),
  ];

  if (mountGlobalSecurityMiddleware) {
    app.use(...apiSecurityMiddleware);
  } else {
    app.use("/health", ...apiSecurityMiddleware);
    app.use("/v1", ...apiSecurityMiddleware);
  }

  if (mountRootStatusRoute) {
    app.get("/", (_req, res) => res.status(200).json({ service: "quizare-api", version: "v1" }));
  }

  app.use("/health", createHealthRouter(dependencies.firestoreReadinessProbe ?? defaultFirestoreReadinessProbe));

  app.use("/v1", rateLimit({
    windowMs: config.rateLimitWindowMs,
    // Emulator integration suites exercise many authenticated requests from one test client.
    // Keep production and development throttling unchanged while preventing test-order coupling.
    limit: config.e2eMode ? 1_000 : config.rateLimitMax,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: { code: "RATE_LIMITED", message: "Too many requests. Please try again shortly." } },
  }));
  app.use("/v1/public/profiles", publicProfilesRouter);
  app.use("/v1/me", meRouter);
  app.use("/v1/advancement", advancementRouter);
  app.use("/v1/opportunities", opportunitiesRouter);
  app.use("/v1/peer-reviews", peerReviewsRouter);
  app.use("/v1/upshift/files", artifactFilesRouter);
  app.use("/v1/learn", learningRouter);
  app.use("/v1/learn/editorial", learningEditorialRouter);
  app.use("/v1/coach", coachRouter);
  app.use("/v1/ai-workforce", aiWorkforceRouter);
  app.use("/v1/community", communityRouter);
  app.use("/v1/quizzes", quizzesRouter);
  app.use("/v1/users", usersRouter);
  app.use("/v1/registrations", registrationsRouter);
  app.use("/v1/attempts", attemptsRouter);
  app.use("/v1/results", resultsRouter);
  app.use("/v1/admin", adminRouter);
  app.use("/v1/progression", progressionRouter);
  app.use("/v1/question-bank", questionBankRouter);
  app.use("/v1/question-taxonomy", questionTaxonomyRouter);
  app.use("/v1/master-questions", masterQuestionsRouter);
  app.use("/v1", rewardFundingRouter);
  app.use("/v1", rewardPayoutRouter);
  app.use("/v1", rewardRefundRouter);
  app.use("/v1", rewardReconciliationRouter);
  app.use("/v1", campaignOversightRouter);
  app.use("/v1", rewardGovernanceRouter);

  const apiNotFoundHandler: RequestHandler = (_req, res) => {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "The requested API route does not exist." } });
  };

  if (mountCatchAllNotFound) {
    app.use(apiNotFoundHandler);
  } else {
    app.use("/health", apiNotFoundHandler);
    app.use("/v1", apiNotFoundHandler);
  }

  app.use(createApiErrorHandler());
}

export const createApp = (dependencies: AppDependencies = {}) => {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  mountQuizareApi(app, dependencies, {
    mountRootStatusRoute: true,
    mountGlobalSecurityMiddleware: true,
    mountCatchAllNotFound: true,
    allowSameOrigin: false,
  });

  return app;
};

export function getFirebaseAdminStartupInfo(): {
  credentialMode: "service_account" | "adc";
  projectId: string;
} {
  return {
    credentialMode,
    projectId: config.projectId,
  };
}

