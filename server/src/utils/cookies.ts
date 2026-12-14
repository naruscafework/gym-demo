import type { CookieOptions, Response } from "express";
import { env } from "../config/env.js";

export const REFRESH_COOKIE_NAME = "wg_refresh_token";
const REFRESH_COOKIE_PATH = "/api/auth";

export function getRefreshCookieOptions(maxAgeMs?: number): CookieOptions {
  return {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.isProd ? "none" : "lax",
    path: REFRESH_COOKIE_PATH,
    ...(env.cookieDomain ? { domain: env.cookieDomain } : {}),
    ...(typeof maxAgeMs === "number" ? { maxAge: maxAgeMs } : {}),
  };
}

export function setRefreshCookie(res: Response, token: string, maxAgeMs: number): void {
  res.cookie(REFRESH_COOKIE_NAME, token, getRefreshCookieOptions(maxAgeMs));
}

export function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieOptions());
}
