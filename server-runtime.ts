import fs from "node:fs";
import path from "node:path";
import express, { type Express } from "express";
import helmet from "helmet";

export type MountApiFn = (
  app: Express,
  dependencies?: Record<string, unknown>,
  options?: {
    mountRootStatusRoute?: boolean;
    mountGlobalSecurityMiddleware?: boolean;
    mountCatchAllNotFound?: boolean;
    allowSameOrigin?: boolean;
  }
) => void;

function readCliFlag(argv: string[], flagName: string): string | undefined {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg) continue;
    if (arg === flagName && i + 1 < argv.length) {
      return argv[i + 1];
    }
    if (arg.startsWith(`${flagName}=`)) {
      return arg.slice(flagName.length + 1);
    }
  }
  return undefined;
}

export function resolveServerPort(
  argv: string[],
  env: Record<string, string | undefined>
): number {
  const cliPort = readCliFlag(argv, "--port");
  let rawPort = cliPort;

  if (!rawPort) {
    // In AI Studio preview containers, nginx listens on PORT/NGINX_PORT (8080)
    // and forwards to the Node app on DEFAULT_APP_PORT (3000).
    const nginxOwnsPort =
      Boolean(env.NGINX_PORT) && Boolean(env.PORT) && env.NGINX_PORT === env.PORT;
    rawPort = nginxOwnsPort
      ? env.DEFAULT_APP_PORT || "3000"
      : env.PORT || env.DEFAULT_APP_PORT || "3000";
  }

  const parsed = Number.parseInt(rawPort, 10);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65_535) {
    throw new Error("Server port must be a valid TCP port between 1 and 65535.");
  }
  return parsed;
}

export function resolveServerHost(
  argv: string[],
  env: Record<string, string | undefined>
): string {
  return readCliFlag(argv, "--host")?.trim() || env.HOST?.trim() || "0.0.0.0";
}

export async function createFullStackApp(options: {
  mountApi: MountApiFn;
  apiDependencies?: Record<string, unknown>;
  isProduction: boolean;
  distDir: string;
  attachViteMiddlewares?: (app: Express) => Promise<void>;
}): Promise<Express> {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  // Allow AI Studio iframe embedding and Firebase Google Auth popup handshakes
  // on HTML/asset routes while /health and /v1 retain strict helmet() headers.
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
      xFrameOptions: false,
    })
  );

  options.mountApi(app, options.apiDependencies ?? {}, {
    mountRootStatusRoute: false,
    mountGlobalSecurityMiddleware: false,
    mountCatchAllNotFound: false,
    allowSameOrigin: true,
  });

  if (options.isProduction) {
    const indexHtmlPath = path.join(options.distDir, "index.html");
    if (!fs.existsSync(indexHtmlPath)) {
      throw new Error(
        "Frontend production bundle (dist/index.html) is missing. Run npm run build before starting in production."
      );
    }

    app.use(express.static(options.distDir, { index: false, maxAge: "1h" }));
    app.get("*", (req, res, next) => {
      if (
        req.path === "/v1" ||
        req.path.startsWith("/v1/") ||
        req.path === "/health" ||
        req.path.startsWith("/health/")
      ) {
        next();
        return;
      }
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(indexHtmlPath);
    });
  } else if (options.attachViteMiddlewares) {
    await options.attachViteMiddlewares(app);
  }

  return app;
}
