import { Router } from "express";
import { getDatabaseHealth } from "../config/db.js";
import { env } from "../config/env.js";

const healthRouter = Router();

healthRouter.get("/", (_req, res) => {
  const database = getDatabaseHealth();
  const isHealthy = !database.configured || database.stateCode === 1;

  res.status(isHealthy ? 200 : 503).json({
    status: isHealthy ? "ok" : "degraded",
    service: "warrior-gym-api",
    environment: env.nodeEnv,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    database,
  });
});

export { healthRouter };
