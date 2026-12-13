import cors, { type CorsOptions } from "cors";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { env } from "../config/env.js";
import { AppError } from "./errorHandler.js";

type CorsOriginCallback = (err: Error | null, allow?: boolean) => void;

const corsOptions: CorsOptions = {
  origin(requestOrigin: string | undefined, callback: CorsOriginCallback): void {
    // Allow non-browser/server-to-server health checks with no Origin header.
    if (!requestOrigin) {
      callback(null, true);
      return;
    }

    const normalized = requestOrigin.replace(/\/+$/, "");
    if (env.corsOrigins.includes(normalized)) {
      callback(null, true);
      return;
    }

    callback(new AppError(`Origin not allowed by CORS: ${requestOrigin}`, 403, "CORS_DENIED"));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  maxAge: 86400,
};

export const securityHeaders = helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
});

export const corsMiddleware = cors(corsOptions);

export const apiRateLimiter = rateLimit({
  windowMs: env.rateLimitWindowMs,
  limit: env.rateLimitMax,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: (req) => req.path === "/health",
  message: {
    status: "error",
    code: "RATE_LIMITED",
    message: "Too many requests. Please try again later.",
  },
});
