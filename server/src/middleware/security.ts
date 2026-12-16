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
  allowedHeaders: ["Content-Type", "Authorization", "X-Kiosk-Device"],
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
  skip: (req) => req.path === "/health" || env.isTest,
  message: {
    status: "error",
    code: "RATE_LIMITED",
    message: "Too many requests. Please try again later.",
  },
});

export const authRateLimiter = rateLimit({
  windowMs: env.rateLimitWindowMs,
  limit: env.authRateLimitMax,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: () => env.isTest,
  message: {
    status: "error",
    code: "AUTH_RATE_LIMITED",
    message: "Too many authentication requests. Please try again later.",
  },
});

export const loginRateLimiter = rateLimit({
  windowMs: env.rateLimitWindowMs,
  limit: env.loginRateLimitMax,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  skip: () => env.isTest,
  message: {
    status: "error",
    code: "LOGIN_RATE_LIMITED",
    message: "Too many failed login attempts. Please wait and try again.",
  },
});

export const kioskPinRateLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: () => env.isTest,
  message: {
    status: "error",
    code: "KIOSK_PIN_RATE_LIMITED",
    message: "Too many PIN verification attempts. Wait a few minutes before retrying.",
  },
});

export const kioskSyncRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: () => env.isTest,
  message: {
    status: "error",
    code: "KIOSK_SYNC_RATE_LIMITED",
    message: "Kiosk synchronization rate limit exceeded.",
  },
});
