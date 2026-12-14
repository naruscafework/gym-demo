import type { NextFunction, Request, Response } from "express";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function sanitizeValue(value: unknown): unknown {
  if (typeof value === "string") {
    return value.replace(/\0/g, "");
  }

  if (Array.isArray(value)) {
    return value.map(sanitizeValue);
  }

  if (isPlainObject(value)) {
    const clean: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (
        key.startsWith("$") ||
        key.includes(".") ||
        key === "__proto__" ||
        key === "constructor" ||
        key === "prototype"
      ) {
        continue;
      }
      clean[key] = sanitizeValue(entry);
    }
    return clean;
  }

  return value;
}

/**
 * Strip MongoDB query operators ($-prefixed keys), dot-notation keys,
 * prototype-pollution keys, and null bytes from request JSON payloads.
 */
export function sanitizeRequestBody(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (req.body !== undefined) {
    req.body = sanitizeValue(req.body);
  }
  next();
}
