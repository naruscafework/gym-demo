import type { Request, Response } from "express";
import { AppError } from "../middleware/errorHandler.js";
import {
  authenticateUser,
  changeUserPassword,
  getCurrentUserProfile,
  registerMemberAccount,
  revokeAllUserSessions,
  revokeRefreshSession,
  rotateRefreshSession,
  setupInitialOwner,
  type RequestMeta,
} from "../services/auth.service.js";
import {
  REFRESH_COOKIE_NAME,
  clearRefreshCookie,
  setRefreshCookie,
} from "../utils/cookies.js";
import type {
  ChangePasswordInput,
  LoginInput,
  MemberRegisterInput,
  SetupOwnerInput,
} from "../validators/auth.validators.js";

function getRequestMeta(req: Request): RequestMeta {
  return {
    ipAddress: req.ip,
    userAgent: req.get("user-agent")?.slice(0, 256),
  };
}

function readRefreshCookie(req: Request): string | undefined {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const raw = cookies?.[REFRESH_COOKIE_NAME];
  return typeof raw === "string" && raw.length > 0 ? raw : undefined;
}

export async function setupOwnerController(req: Request, res: Response): Promise<void> {
  const user = await setupInitialOwner(req.body as SetupOwnerInput, getRequestMeta(req));
  res.status(201).json({
    status: "ok",
    message: "Initial owner account created successfully.",
    data: { user },
  });
}

export async function loginController(req: Request, res: Response): Promise<void> {
  const session = await authenticateUser(req.body as LoginInput, getRequestMeta(req));
  setRefreshCookie(res, session.refreshToken, session.refreshExpiresInMs);
  res.status(200).json({
    status: "ok",
    data: {
      accessToken: session.accessToken,
      user: session.user,
      ...(session.member ? { member: session.member } : {}),
    },
  });
}

export async function memberRegisterController(req: Request, res: Response): Promise<void> {
  const session = await registerMemberAccount(
    req.body as MemberRegisterInput,
    getRequestMeta(req),
  );
  setRefreshCookie(res, session.refreshToken, session.refreshExpiresInMs);
  res.status(201).json({
    status: "ok",
    message: "Member account registered successfully.",
    data: {
      accessToken: session.accessToken,
      user: session.user,
      member: session.member,
    },
  });
}

export async function memberLoginController(req: Request, res: Response): Promise<void> {
  const session = await authenticateUser(req.body as LoginInput, getRequestMeta(req), {
    requiredRole: "MEMBER",
  });
  setRefreshCookie(res, session.refreshToken, session.refreshExpiresInMs);
  res.status(200).json({
    status: "ok",
    data: {
      accessToken: session.accessToken,
      user: session.user,
      ...(session.member ? { member: session.member } : {}),
    },
  });
}

export async function refreshController(req: Request, res: Response): Promise<void> {
  try {
    const session = await rotateRefreshSession(
      readRefreshCookie(req),
      getRequestMeta(req),
    );
    setRefreshCookie(res, session.refreshToken, session.refreshExpiresInMs);
    res.status(200).json({
      status: "ok",
      data: {
        accessToken: session.accessToken,
        user: session.user,
      },
    });
  } catch (err: unknown) {
    clearRefreshCookie(res);
    throw err;
  }
}

export async function logoutController(req: Request, res: Response): Promise<void> {
  await revokeRefreshSession(readRefreshCookie(req), getRequestMeta(req));
  clearRefreshCookie(res);
  res.status(200).json({
    status: "ok",
    message: "Logged out successfully.",
  });
}

export async function logoutAllController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError("Authentication required.", 401, "UNAUTHORIZED");
  }
  await revokeAllUserSessions(req.auth.userId, getRequestMeta(req));
  clearRefreshCookie(res);
  res.status(200).json({
    status: "ok",
    message: "All active sessions revoked.",
  });
}

export async function meController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError("Authentication required.", 401, "UNAUTHORIZED");
  }
  const current = await getCurrentUserProfile(req.auth.user);
  res.status(200).json({
    status: "ok",
    data: current,
  });
}

export async function changePasswordController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError("Authentication required.", 401, "UNAUTHORIZED");
  }
  const { currentPassword, newPassword } = req.body as ChangePasswordInput;
  const session = await changeUserPassword(
    req.auth.userId,
    currentPassword,
    newPassword,
    getRequestMeta(req),
  );
  setRefreshCookie(res, session.refreshToken, session.refreshExpiresInMs);
  res.status(200).json({
    status: "ok",
    message: "Password updated successfully.",
    data: {
      accessToken: session.accessToken,
      user: session.user,
    },
  });
}
