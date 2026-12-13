import type { NextFunction, Request, Response } from "express";
import { type ZodType } from "zod";
import { AppError } from "./errorHandler.js";

interface ValidationSchemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

/**
 * Validate request body, query, and/or route params with Zod schemas.
 * Parsed values replace the corresponding request fields cleanly.
 */
export function validateRequest(schemas: ValidationSchemas) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const issues: Array<{ location: string; path: string; message: string }> = [];

    if (schemas.body) {
      const result = schemas.body.safeParse(req.body);
      if (!result.success) {
        for (const issue of result.error.issues) {
          issues.push({
            location: "body",
            path: issue.path.join("."),
            message: issue.message,
          });
        }
      } else {
        req.body = result.data;
      }
    }

    if (schemas.query) {
      const result = schemas.query.safeParse(req.query);
      if (!result.success) {
        for (const issue of result.error.issues) {
          issues.push({
            location: "query",
            path: issue.path.join("."),
            message: issue.message,
          });
        }
      }
    }

    if (schemas.params) {
      const result = schemas.params.safeParse(req.params);
      if (!result.success) {
        for (const issue of result.error.issues) {
          issues.push({
            location: "params",
            path: issue.path.join("."),
            message: issue.message,
          });
        }
      }
    }

    if (issues.length > 0) {
      next(new AppError("Request validation failed.", 400, "VALIDATION_ERROR", issues));
      return;
    }

    next();
  };
}
