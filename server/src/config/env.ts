import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

const cwdEnvPath = path.resolve(process.cwd(), ".env");
const rootEnvPath = path.resolve(process.cwd(), "../.env");

if (fs.existsSync(cwdEnvPath)) {
  dotenv.config({ path: cwdEnvPath });
} else if (fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
}

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  MONGODB_URI: z.string().trim().optional(),
  JWT_ACCESS_SECRET: z.string().trim().optional(),
  JWT_REFRESH_SECRET: z.string().trim().optional(),
  JWT_ACCESS_EXPIRES_IN: z.string().trim().default("15m"),
  JWT_REFRESH_EXPIRES_IN: z.string().trim().default("7d"),
  CORS_ORIGIN: z.string().trim().default("http://localhost:5173"),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
  LOG_LEVEL: z.enum(["tiny", "dev", "combined"]).optional(),
});

function parseEnvironment(): z.infer<typeof envSchema> {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error("Invalid backend environment configuration:", parsed.error.issues);
    process.exit(1);
    throw new Error("Invalid backend environment configuration.");
  }
  return parsed.data;
}

const data = parseEnvironment();

if (data.NODE_ENV === "production") {
  const missing: string[] = [];
  if (!data.MONGODB_URI) missing.push("MONGODB_URI");
  if (!data.JWT_ACCESS_SECRET || data.JWT_ACCESS_SECRET.length < 32) {
    missing.push("JWT_ACCESS_SECRET (min 32 chars)");
  }
  if (!data.JWT_REFRESH_SECRET || data.JWT_REFRESH_SECRET.length < 32) {
    missing.push("JWT_REFRESH_SECRET (min 32 chars)");
  }
  if (!data.CORS_ORIGIN) missing.push("CORS_ORIGIN");

  if (missing.length > 0) {
    const message = `Missing or weak production environment variable(s): ${missing.join(", ")}`;
    console.error(message);
    process.exit(1);
    throw new Error(message);
  }
}

export const corsOrigins = data.CORS_ORIGIN.split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);

export const env = {
  nodeEnv: data.NODE_ENV,
  isProd: data.NODE_ENV === "production",
  isTest: data.NODE_ENV === "test",
  port: data.PORT,
  mongoUri: data.MONGODB_URI || "",
  jwtAccessSecret: data.JWT_ACCESS_SECRET || "",
  jwtRefreshSecret: data.JWT_REFRESH_SECRET || "",
  jwtAccessExpiresIn: data.JWT_ACCESS_EXPIRES_IN,
  jwtRefreshExpiresIn: data.JWT_REFRESH_EXPIRES_IN,
  corsOrigins,
  rateLimitWindowMs: data.RATE_LIMIT_WINDOW_MS,
  rateLimitMax: data.RATE_LIMIT_MAX,
  logFormat: data.LOG_LEVEL ?? (data.NODE_ENV === "production" ? "combined" : "dev"),
} as const;
