import type { NextFunction, Request, Response } from "express";
import {
  STAFF_PERMISSIONS,
  type StaffPermission,
} from "../constants/permissions.js";
import { Staff } from "../models/Staff.js";
import { User, type UserDocument, type UserRole } from "../models/User.js";
import { verifyAccessToken } from "../utils/tokens.js";
import { AppError } from "./errorHandler.js";

export interface AuthenticatedContext {
  userId: string;
  role: UserRole;
  permissions: StaffPermission[];
  staffId?: string;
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

export async function resolveUserPermissions(
  user: UserDocument,
): Promise<{ permissions: StaffPermission[]; staffId?: string }> {
  if (user.role === "OWNER") {
    return { permissions: [...STAFF_PERMISSIONS] };
  }

  if (user.role === "STAFF") {
    const staff = await Staff.findOne({ user: user._id });
    if (staff && !staff.isActive) {
      throw new AppError("Staff account is inactive.", 403, "STAFF_INACTIVE");
    }
    return {
      permissions: (staff?.permissions ?? []) as StaffPermission[],
      ...(staff ? { staffId: staff._id.toString() } : {}),
    };
  }

  return { permissions: [] };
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

    const { permissions, staffId } = await resolveUserPermissions(user);

    // Always resolve role and permissions from verified server-side DB records.
    req.auth = {
      userId: user._id.toString(),
      role: user.role,
      permissions,
      ...(staffId ? { staffId } : {}),
      tokenVersion: user.tokenVersion,
      user,
    };

    next();
  } catch (err: unknown) {
    if (err instanceof AppError) {
      next(err);
      return;
    }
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

export function requirePermission(...requiredPermissions: StaffPermission[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new AppError("Authentication required.", 401, "UNAUTHORIZED"));
      return;
    }

    if (req.auth.role === "OWNER") {
      next();
      return;
    }

    if (req.auth.role !== "STAFF") {
      next(new AppError("Staff or Owner access required.", 403, "FORBIDDEN"));
      return;
    }

    const hasAll = requiredPermissions.every((perm) =>
      req.auth!.permissions.includes(perm),
    );
    if (!hasAll) {
      next(
        new AppError(
          "You lack the required permission for this action.",
          403,
          "FORBIDDEN",
        ),
      );
      return;
    }

    next();
  };
}

export function requireAnyPermission(...acceptedPermissions: StaffPermission[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new AppError("Authentication required.", 401, "UNAUTHORIZED"));
      return;
    }

    if (req.auth.role === "OWNER") {
      next();
      return;
    }

    if (
      req.auth.role === "STAFF" &&
      acceptedPermissions.some((perm) => req.auth!.permissions.includes(perm))
    ) {
      next();
      return;
    }

    next(
      new AppError(
        "You lack the required permission for this resource.",
        403,
        "FORBIDDEN",
      ),
    );
  };
}
