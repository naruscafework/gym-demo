import type { NextFunction, Request, Response } from "express";
import { User, type UserDocument, type UserRole } from "../models/User.js";
import { AppError } from "./errorHandler.js";
import { verifyAccessToken } from "../utils/tokens.js";

export interface AuthenticatedContext {
  userId: string;
  role: UserRole;
  tokenVersion: number;
  user: UserDocument;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedContext;
    }
  }
}

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    next(new AppError("Authentication required.", 401, "UNAUTHORIZED"));
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    next(new AppError("Authentication required.", 401, "UNAUTHORIZED"));
    return;
  }

  try {
    const claims = await verifyAccessToken(token);
    const user = await User.findById(claims.sub);

    if (!user || !user.isActive || user.tokenVersion !== claims.ver) {
      next(new AppError("Invalid or expired session.", 401, "SESSION_INVALID"));
      return;
    }

    // Always resolve role from verified server-side user document, never from client input.
    req.auth = {
      userId: user._id.toString(),
      role: user.role,
      tokenVersion: user.tokenVersion,
      user,
    };

    next();
  } catch {
    next(new AppError("Invalid or expired access token.", 401, "INVALID_TOKEN"));
  }
}

export function authorize(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new AppError("Authentication required.", 401, "UNAUTHORIZED"));
      return;
    }

    if (!allowedRoles.includes(req.auth.role)) {
      next(new AppError("You do not have permission to access this resource.", 403, "FORBIDDEN"));
      return;
    }

    next();
  };
}
