import crypto from "node:crypto";
import { SignJWT, jwtVerify, type JWTPayload } from "jose";
import { env } from "../config/env.js";
import type { UserRole } from "../models/User.js";

const TOKEN_ISSUER = "warrior-gym-api";
const TOKEN_AUDIENCE = "warrior-gym-client";

const UNIT_MS: Record<string, number> = {
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
};

export function parseDurationToMs(duration: string): number {
  const match = /^(\d+)([smhd])$/.exec(duration.trim());
  if (!match) {
    throw new Error(`Invalid token expiry format: ${duration}`);
  }
  const value = Number(match[1]);
  const unit = match[2];
  return value * UNIT_MS[unit];
}

function getSecretBytes(secret: string, name: string): Uint8Array {
  if (!secret || secret.length < 32) {
    throw new Error(`${name} is not configured (minimum 32 characters required).`);
  }
  return new TextEncoder().encode(secret);
}

export interface AccessTokenClaims extends JWTPayload {
  sub: string;
  typ: "access";
  role: UserRole;
  ver: number;
}

export interface RefreshTokenClaims extends JWTPayload {
  sub: string;
  typ: "refresh";
  jti: string;
  fid: string;
  ver: number;
}

export async function signAccessToken(params: {
  userId: string;
  role: UserRole;
  tokenVersion: number;
}): Promise<{ token: string; expiresInMs: number }> {
  const key = getSecretBytes(env.jwtAccessSecret, "JWT_ACCESS_SECRET");
  const expiresInMs = parseDurationToMs(env.accessTokenExpiry);

  const token = await new SignJWT({
    typ: "access",
    role: params.role,
    ver: params.tokenVersion,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(params.userId)
    .setIssuer(TOKEN_ISSUER)
    .setAudience(TOKEN_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(env.accessTokenExpiry)
    .sign(key);

  return { token, expiresInMs };
}

export async function verifyAccessToken(token: string): Promise<AccessTokenClaims> {
  const key = getSecretBytes(env.jwtAccessSecret, "JWT_ACCESS_SECRET");
  const { payload } = await jwtVerify(token, key, {
    issuer: TOKEN_ISSUER,
    audience: TOKEN_AUDIENCE,
  });

  if (
    payload.typ !== "access" ||
    typeof payload.sub !== "string" ||
    typeof payload.ver !== "number" ||
    typeof payload.role !== "string"
  ) {
    throw new Error("Invalid access token payload.");
  }

  return payload as AccessTokenClaims;
}

export async function signRefreshToken(params: {
  userId: string;
  familyId: string;
  tokenVersion: number;
}): Promise<{
  token: string;
  tokenId: string;
  tokenHash: string;
  expiresAt: Date;
  expiresInMs: number;
}> {
  const key = getSecretBytes(env.jwtRefreshSecret, "JWT_REFRESH_SECRET");
  const tokenId = crypto.randomUUID();
  const expiresInMs = parseDurationToMs(env.refreshTokenExpiry);
  const expiresAt = new Date(Date.now() + expiresInMs);

  const token = await new SignJWT({
    typ: "refresh",
    fid: params.familyId,
    ver: params.tokenVersion,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(params.userId)
    .setJti(tokenId)
    .setIssuer(TOKEN_ISSUER)
    .setAudience(TOKEN_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(env.refreshTokenExpiry)
    .sign(key);

  return {
    token,
    tokenId,
    tokenHash: hashToken(token),
    expiresAt,
    expiresInMs,
  };
}

export async function verifyRefreshToken(token: string): Promise<RefreshTokenClaims> {
  const key = getSecretBytes(env.jwtRefreshSecret, "JWT_REFRESH_SECRET");
  const { payload } = await jwtVerify(token, key, {
    issuer: TOKEN_ISSUER,
    audience: TOKEN_AUDIENCE,
  });

  if (
    payload.typ !== "refresh" ||
    typeof payload.sub !== "string" ||
    typeof payload.jti !== "string" ||
    typeof payload.fid !== "string" ||
    typeof payload.ver !== "number"
  ) {
    throw new Error("Invalid refresh token payload.");
  }

  return payload as RefreshTokenClaims;
}

export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function safeCompareSecret(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const providedDigest = crypto.createHash("sha256").update(provided).digest();
  const expectedDigest = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}
