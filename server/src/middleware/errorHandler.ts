import type { NextFunction, Request, Response } from "express";
import mongoose from "mongoose";
import { env } from "../config/env.js";

interface MongoDuplicateKeyError {
  code: number;
  keyPattern?: Record<string, unknown>;
}

function isMongoDuplicateKeyError(err: unknown): err is MongoDuplicateKeyError {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === 11000
  );
}

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;
  readonly isOperational: boolean;

  constructor(
    message: string,
    statusCode = 500,
    code = "INTERNAL_ERROR",
    details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = statusCode < 500;
  }
}

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404, "NOT_FOUND"));
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  let statusCode = 500;
  let code = "INTERNAL_ERROR";
  let message = "An unexpected server error occurred.";
  let details: unknown;

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    code = err.code;
    message = err.message;
    details = err.details;
  } else if (err instanceof SyntaxError && "body" in err) {
    statusCode = 400;
    code = "INVALID_JSON";
    message = "Malformed JSON request payload.";
  } else if (err instanceof mongoose.Error.ValidationError) {
    statusCode = 400;
    code = "DATABASE_VALIDATION_ERROR";
    message = "Database validation failed.";
    const validationItems = Object.values(err.errors) as Array<
      mongoose.Error.ValidatorError | mongoose.Error.CastError
    >;
    details = validationItems.map((item) => ({
      path: item.path,
      message: item instanceof Error ? item.message : String(item),
    }));
  } else if (err instanceof mongoose.Error.CastError) {
    statusCode = 400;
    code = "INVALID_IDENTIFIER";
    message = `Invalid value for ${err.path}.`;
  } else if (isMongoDuplicateKeyError(err)) {
    statusCode = 409;
    code = "DUPLICATE_RECORD";
    const duplicateFields = err.keyPattern ? Object.keys(err.keyPattern) : [];
    message = duplicateFields.includes("role")
      ? "Initial owner account already exists."
      : "A record with that unique value already exists.";
    if (duplicateFields.length > 0 && !duplicateFields.includes("role")) {
      details = duplicateFields.map((field) => ({
        field,
        message: `${field} is already in use.`,
      }));
    }
  } else if (err instanceof Error) {
    if (!env.isProd) {
      message = err.message;
    }
  }

  if (statusCode >= 500 && !env.isTest) {
    console.error("[error]", err);
  }

  res.status(statusCode).json({
    status: "error",
    code,
    message,
    ...(details !== undefined ? { details } : {}),
    ...(!env.isProd && err instanceof Error ? { stack: err.stack } : {}),
  });
}
