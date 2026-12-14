import cookieParser from "cookie-parser";
import express from "express";
import { corsMiddleware, apiRateLimiter, securityHeaders } from "./middleware/security.js";
import { requestLogger } from "./middleware/logger.js";
import { sanitizeRequestBody } from "./middleware/sanitize.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { apiRouter } from "./routes/index.js";

export function createApp() {
  const app = express();

  // Required behind Render/Netlify reverse proxies for accurate rate limiting & protocol headers.
  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  app.use(securityHeaders);
  app.use(corsMiddleware);
  app.use(requestLogger);
  app.use(cookieParser());
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true, limit: "1mb" }));
  app.use(sanitizeRequestBody);
  app.use("/api", apiRateLimiter);

  app.use("/api", apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
