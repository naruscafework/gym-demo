import crypto from "node:crypto";
import type { ClientSession } from "mongoose";
import { env } from "../config/env.js";
import {
  STAFF_PERMISSIONS,
  type StaffPermission,
} from "../constants/permissions.js";
import { resolveUserPermissions } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";
import { Member, type MemberDocument } from "../models/Member.js";
import { RefreshSession } from "../models/RefreshSession.js";
import { Staff, type StaffDocument } from "../models/Staff.js";
import { User, type UserDocument, type UserRole } from "../models/User.js";
import { withOptionalTransaction } from "../utils/transaction.js";
import { hashPassword, verifyPassword } from "../utils/password.js";
import {
  hashToken,
  safeCompareSecret,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from "../utils/tokens.js";
import {
  normalizePhone,
  type LoginInput,
  type MemberRegisterInput,
  type SetupOwnerInput,
} from "../validators/auth.validators.js";
import { recordAuditLog } from "./audit.service.js";

export interface RequestMeta {
  ipAddress?: string;
  userAgent?: string;
}

export interface SafeUserPayload {
  id: string;
  name: string;
  email?: string;
  phone: string;
  role: UserRole;
  permissions: StaffPermission[];
  isActive: boolean;
  isVerified: boolean;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface SafeMemberSummary {
  id: string;
  memberId: string;
  fullName: string;
  phone: string;
  email?: string;
  membershipStatus: string;
  joinedAt: Date;
}

export interface SafeStaffSummary {
  id: string;
  staffId: string;
  name: string;
  phone: string;
  designation: string;
  permissions: StaffPermission[];
  joiningDate: Date;
  isActive: boolean;
}

export function toSafeUser(
  user: UserDocument,
  permissions?: StaffPermission[],
): SafeUserPayload {
  const resolvedPermissions =
    permissions ?? (user.role === "OWNER" ? [...STAFF_PERMISSIONS] : []);

  return {
    id: user._id.toString(),
    name: user.name,
    ...(user.email ? { email: user.email } : {}),
    phone: user.phone,
    role: user.role,
    permissions: resolvedPermissions,
    isActive: user.isActive,
    isVerified: user.isVerified,
    ...(user.lastLoginAt ? { lastLoginAt: user.lastLoginAt } : {}),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export function toSafeMember(member: MemberDocument): SafeMemberSummary {
  return {
    id: member._id.toString(),
    memberId: member.memberId,
    fullName: member.fullName,
    phone: member.phone,
    ...(member.email ? { email: member.email } : {}),
    membershipStatus: member.membershipStatus,
    joinedAt: member.joinedAt,
  };
}

export function toSafeStaff(staff: StaffDocument): SafeStaffSummary {
  return {
    id: staff._id.toString(),
    staffId: staff.staffId,
    name: staff.name,
    phone: staff.phone,
    designation: staff.designation,
    permissions: (staff.permissions as StaffPermission[]) ?? [],
    joiningDate: staff.joiningDate,
    isActive: staff.isActive,
  };
}

async function generateUniqueMemberId(session: ClientSession | null): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
    const candidate = `WG-M-${suffix}`;
    const existsQuery = Member.exists({ memberId: candidate });
    if (session) existsQuery.session(session);
    const exists = await existsQuery;
    if (!exists) {
      return candidate;
    }
  }
  throw new AppError("Failed to generate unique member ID.", 500, "ID_GENERATION_FAILED");
}

async function issueSessionTokens(
  user: UserDocument,
  meta: RequestMeta,
  session: ClientSession | null,
  familyId: string = crypto.randomUUID(),
): Promise<{
  accessToken: string;
  refreshToken: string;
  refreshExpiresInMs: number;
  refreshTokenHash: string;
}> {
  const userId = user._id.toString();
  const [access, refresh] = await Promise.all([
    signAccessToken({
      userId,
      role: user.role,
      tokenVersion: user.tokenVersion,
    }),
    signRefreshToken({
      userId,
      familyId,
      tokenVersion: user.tokenVersion,
    }),
  ]);

  await RefreshSession.create(
    [
      {
        user: user._id,
        tokenHash: refresh.tokenHash,
        familyId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        expiresAt: refresh.expiresAt,
      },
    ],
    session ? { session } : undefined,
  );

  return {
    accessToken: access.token,
    refreshToken: refresh.token,
    refreshExpiresInMs: refresh.expiresInMs,
    refreshTokenHash: refresh.tokenHash,
  };
}

function buildLoginFilter(input: LoginInput): Record<string, string> {
  if (input.email) {
    return { email: input.email.trim().toLowerCase() };
  }
  if (input.phone) {
    return { phone: normalizePhone(input.phone) };
  }
  const identifier = (input.identifier ?? "").trim();
  if (identifier.includes("@")) {
    return { email: identifier.toLowerCase() };
  }
  return { phone: normalizePhone(identifier) };
}

export async function setupInitialOwner(
  input: SetupOwnerInput,
  meta: RequestMeta,
): Promise<SafeUserPayload> {
  const configuredSecret = env.ownerSetupSecret;
  if (!configuredSecret) {
    throw new AppError("Initial owner setup is disabled.", 403, "SETUP_DISABLED");
  }

  const existingOwner = await User.exists({ role: "OWNER" });
  if (existingOwner) {
    throw new AppError(
      "Initial owner account already exists.",
      409,
      "OWNER_ALREADY_INITIALIZED",
    );
  }

  if (!safeCompareSecret(input.setupSecret, configuredSecret)) {
    await recordAuditLog({
      action: "OWNER_SETUP_DENIED",
      entityType: "User",
      metadata: { reason: "invalid_setup_secret", phone: input.phone },
      ipAddress: meta.ipAddress,
    });
    throw new AppError("Invalid setup credentials.", 403, "INVALID_SETUP_SECRET");
  }

  const passwordHash = await hashPassword(input.password);

  const createdOwner = await withOptionalTransaction(async (session) => {
    const ownerCheck = User.exists({ role: "OWNER" });
    if (session) ownerCheck.session(session);
    if (await ownerCheck) {
      throw new AppError(
        "Initial owner account already exists.",
        409,
        "OWNER_ALREADY_INITIALIZED",
      );
    }

    const [owner] = await User.create(
      [
        {
          name: input.name,
          phone: input.phone,
          ...(input.email ? { email: input.email } : {}),
          passwordHash,
          role: "OWNER",
          isActive: true,
          isVerified: true,
        },
      ],
      session ? { session } : undefined,
    );

    await recordAuditLog({
      userId: owner._id,
      action: "OWNER_SETUP",
      entityType: "User",
      entityId: owner._id.toString(),
      metadata: { role: owner.role },
      ipAddress: meta.ipAddress,
      session,
    });

    return owner;
  });

  return toSafeUser(createdOwner);
}

export async function authenticateUser(
  input: LoginInput,
  meta: RequestMeta,
  options: { requiredRole?: UserRole } = {},
): Promise<{
  accessToken: string;
  refreshToken: string;
  refreshExpiresInMs: number;
  user: SafeUserPayload;
  member?: SafeMemberSummary;
}> {
  const filter = buildLoginFilter(input);
  const user = await User.findOne(filter).select("+passwordHash");

  if (!user || !user.isActive) {
    await recordAuditLog({
      userId: user?._id,
      action: "LOGIN_FAILED",
      entityType: "User",
      metadata: { reason: user ? "account_inactive" : "user_not_found" },
      ipAddress: meta.ipAddress,
    });
    throw new AppError("Invalid credentials.", 401, "INVALID_CREDENTIALS");
  }

  const passwordValid = await verifyPassword(input.password, user.passwordHash);
  if (!passwordValid) {
    await recordAuditLog({
      userId: user._id,
      action: "LOGIN_FAILED",
      entityType: "User",
      entityId: user._id.toString(),
      metadata: { reason: "invalid_password" },
      ipAddress: meta.ipAddress,
    });
    throw new AppError("Invalid credentials.", 401, "INVALID_CREDENTIALS");
  }

  if (options.requiredRole && user.role !== options.requiredRole) {
    await recordAuditLog({
      userId: user._id,
      action: "LOGIN_FAILED",
      entityType: "User",
      entityId: user._id.toString(),
      metadata: { reason: "role_portal_mismatch", expectedRole: options.requiredRole },
      ipAddress: meta.ipAddress,
    });
    throw new AppError("Invalid credentials.", 401, "INVALID_CREDENTIALS");
  }

  let resolvedPermissions: StaffPermission[] = [];
  try {
    const resolved = await resolveUserPermissions(user);
    resolvedPermissions = resolved.permissions;
  } catch {
    await recordAuditLog({
      userId: user._id,
      action: "LOGIN_FAILED",
      entityType: "User",
      entityId: user._id.toString(),
      metadata: { reason: "staff_inactive" },
      ipAddress: meta.ipAddress,
    });
    throw new AppError("Invalid credentials.", 401, "INVALID_CREDENTIALS");
  }

  const result = await withOptionalTransaction(async (session) => {
    user.lastLoginAt = new Date();
    await user.save(session ? { session } : undefined);

    const tokens = await issueSessionTokens(user, meta, session);
    let memberSummary: SafeMemberSummary | undefined;

    if (user.role === "MEMBER") {
      const memberQuery = Member.findOne({ user: user._id });
      if (session) memberQuery.session(session);
      const member = await memberQuery;
      if (member) {
        memberSummary = toSafeMember(member);
      }
    }

    await recordAuditLog({
      userId: user._id,
      action: "LOGIN_SUCCESS",
      entityType: "User",
      entityId: user._id.toString(),
      metadata: { role: user.role },
      ipAddress: meta.ipAddress,
      session,
    });

    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      refreshExpiresInMs: tokens.refreshExpiresInMs,
      user: toSafeUser(user, resolvedPermissions),
      ...(memberSummary ? { member: memberSummary } : {}),
    };
  });

  return result;
}

export async function registerMemberAccount(
  input: MemberRegisterInput,
  meta: RequestMeta,
): Promise<{
  accessToken: string;
  refreshToken: string;
  refreshExpiresInMs: number;
  user: SafeUserPayload;
  member: SafeMemberSummary;
}> {
  const passwordHash = await hashPassword(input.password);

  return withOptionalTransaction(async (session) => {
    const duplicateUserQuery = User.exists({
      $or: [{ phone: input.phone }, ...(input.email ? [{ email: input.email }] : [])],
    });
    if (session) duplicateUserQuery.session(session);
    if (await duplicateUserQuery) {
      throw new AppError(
        "An account with this phone or email already exists.",
        409,
        "DUPLICATE_RECORD",
      );
    }

    // Role is hardcoded server-side to MEMBER regardless of caller claims.
    const [user] = await User.create(
      [
        {
          name: input.fullName,
          phone: input.phone,
          ...(input.email ? { email: input.email } : {}),
          passwordHash,
          role: "MEMBER",
          isActive: true,
          isVerified: false,
          lastLoginAt: new Date(),
        },
      ],
      session ? { session } : undefined,
    );

    const memberId = await generateUniqueMemberId(session);
    const [member] = await Member.create(
      [
        {
          memberId,
          user: user._id,
          fullName: input.fullName,
          phone: input.phone,
          ...(input.email ? { email: input.email } : {}),
          ...(input.gender ? { gender: input.gender } : {}),
          ...(input.dateOfBirth ? { dateOfBirth: input.dateOfBirth } : {}),
          ...(input.address ? { address: input.address } : {}),
          membershipStatus: "PENDING",
        },
      ],
      session ? { session } : undefined,
    );

    const tokens = await issueSessionTokens(user, meta, session);

    await recordAuditLog({
      userId: user._id,
      action: "MEMBER_REGISTER",
      entityType: "Member",
      entityId: member._id.toString(),
      metadata: { memberId: member.memberId },
      ipAddress: meta.ipAddress,
      session,
    });

    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      refreshExpiresInMs: tokens.refreshExpiresInMs,
      user: toSafeUser(user),
      member: toSafeMember(member),
    };
  });
}

export async function rotateRefreshSession(
  rawRefreshToken: string | undefined,
  meta: RequestMeta,
): Promise<{
  accessToken: string;
  refreshToken: string;
  refreshExpiresInMs: number;
  user: SafeUserPayload;
}> {
  if (!rawRefreshToken) {
    throw new AppError("Refresh token missing.", 401, "REFRESH_MISSING");
  }

  let claims;
  try {
    claims = await verifyRefreshToken(rawRefreshToken);
  } catch {
    throw new AppError("Invalid or expired refresh token.", 401, "REFRESH_INVALID");
  }

  const incomingHash = hashToken(rawRefreshToken);
  const existingSession = await RefreshSession.findOne({ tokenHash: incomingHash });

  if (!existingSession) {
    throw new AppError("Session not found or expired.", 401, "SESSION_INVALID");
  }

  if (existingSession.revokedAt !== null) {
    const isRotatedReuse =
      existingSession.revokedReason === "rotated" ||
      existingSession.revokedReason === "reuse_detected";

    if (!isRotatedReuse) {
      throw new AppError("Session has been revoked.", 401, "SESSION_REVOKED");
    }

    // Reuse detection: revoke all sessions in this family and invalidate user tokens.
    await withOptionalTransaction(async (session) => {
      const updateSessions = RefreshSession.updateMany(
        { familyId: existingSession.familyId, revokedAt: null },
        { $set: { revokedAt: new Date(), revokedReason: "reuse_detected" } },
      );
      if (session) updateSessions.session(session);
      await updateSessions;

      const bumpUser = User.updateOne(
        { _id: existingSession.user },
        { $inc: { tokenVersion: 1 } },
      );
      if (session) bumpUser.session(session);
      await bumpUser;

      await recordAuditLog({
        userId: existingSession.user,
        action: "TOKEN_REUSE_DETECTED",
        entityType: "RefreshSession",
        entityId: existingSession._id.toString(),
        metadata: { familyId: existingSession.familyId },
        ipAddress: meta.ipAddress,
        session,
      });
    });

    throw new AppError(
      "Refresh token reuse detected. Please sign in again.",
      401,
      "TOKEN_REUSE_DETECTED",
    );
  }

  if (existingSession.expiresAt <= new Date()) {
    existingSession.revokedAt = new Date();
    existingSession.revokedReason = "expired";
    await existingSession.save();
    throw new AppError("Refresh session expired.", 401, "SESSION_EXPIRED");
  }

  const user = await User.findById(existingSession.user);
  if (!user || !user.isActive || user.tokenVersion !== claims.ver) {
    throw new AppError("User session is no longer valid.", 401, "SESSION_INVALID");
  }

  const { permissions: resolvedPermissions } = await resolveUserPermissions(user);

  return withOptionalTransaction(async (session) => {
    const newTokens = await issueSessionTokens(
      user,
      meta,
      session,
      existingSession.familyId,
    );

    const revokeCurrent = RefreshSession.updateOne(
      { _id: existingSession._id, revokedAt: null },
      {
        $set: {
          revokedAt: new Date(),
          revokedReason: "rotated",
          replacedByHash: newTokens.refreshTokenHash,
        },
      },
    );
    if (session) revokeCurrent.session(session);
    const updateRes = await revokeCurrent;

    if (updateRes.modifiedCount !== 1) {
      throw new AppError("Session already rotated.", 401, "SESSION_CONFLICT");
    }

    await recordAuditLog({
      userId: user._id,
      action: "TOKEN_REFRESH",
      entityType: "RefreshSession",
      entityId: existingSession._id.toString(),
      metadata: { familyId: existingSession.familyId },
      ipAddress: meta.ipAddress,
      session,
    });

    return {
      accessToken: newTokens.accessToken,
      refreshToken: newTokens.refreshToken,
      refreshExpiresInMs: newTokens.refreshExpiresInMs,
      user: toSafeUser(user, resolvedPermissions),
    };
  });
}

export async function revokeRefreshSession(
  rawRefreshToken: string | undefined,
  meta: RequestMeta,
): Promise<void> {
  if (!rawRefreshToken) return;

  const tokenHash = hashToken(rawRefreshToken);
  const existing = await RefreshSession.findOneAndUpdate(
    { tokenHash, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedReason: "logout" } },
    { returnDocument: "after" },
  );

  if (existing) {
    await recordAuditLog({
      userId: existing.user,
      action: "LOGOUT",
      entityType: "RefreshSession",
      entityId: existing._id.toString(),
      metadata: { familyId: existing.familyId },
      ipAddress: meta.ipAddress,
    });
  }
}

export async function revokeAllUserSessions(
  userId: string,
  meta: RequestMeta,
): Promise<void> {
  await withOptionalTransaction(async (session) => {
    const revokeAll = RefreshSession.updateMany(
      { user: userId, revokedAt: null },
      { $set: { revokedAt: new Date(), revokedReason: "logout_all" } },
    );
    if (session) revokeAll.session(session);
    await revokeAll;

    const bumpVersion = User.updateOne(
      { _id: userId },
      { $inc: { tokenVersion: 1 } },
    );
    if (session) bumpVersion.session(session);
    await bumpVersion;

    await recordAuditLog({
      userId,
      action: "LOGOUT_ALL",
      entityType: "User",
      entityId: userId,
      ipAddress: meta.ipAddress,
      session,
    });
  });
}

export async function getCurrentUserProfile(user: UserDocument): Promise<{
  user: SafeUserPayload;
  profile: SafeMemberSummary | SafeStaffSummary | null;
}> {
  let profile: SafeMemberSummary | SafeStaffSummary | null = null;
  let permissions: StaffPermission[] = user.role === "OWNER" ? [...STAFF_PERMISSIONS] : [];

  if (user.role === "MEMBER") {
    const member = await Member.findOne({ user: user._id });
    if (member) {
      profile = toSafeMember(member);
    }
  } else if (user.role === "STAFF") {
    const staff = await Staff.findOne({ user: user._id });
    if (staff) {
      profile = toSafeStaff(staff);
      permissions = (staff.permissions as StaffPermission[]) ?? [];
    }
  }

  return {
    user: toSafeUser(user, permissions),
    profile,
  };
}

export async function changeUserPassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
  meta: RequestMeta,
): Promise<{
  accessToken: string;
  refreshToken: string;
  refreshExpiresInMs: number;
  user: SafeUserPayload;
}> {
  const user = await User.findById(userId).select("+passwordHash");
  if (!user || !user.isActive) {
    throw new AppError("User account not found.", 404, "USER_NOT_FOUND");
  }

  const currentValid = await verifyPassword(currentPassword, user.passwordHash);
  if (!currentValid) {
    throw new AppError("Current password is incorrect.", 401, "INVALID_CURRENT_PASSWORD");
  }

  const nextHash = await hashPassword(newPassword);

  return withOptionalTransaction(async (session) => {
    user.passwordHash = nextHash;
    user.tokenVersion += 1;
    await user.save(session ? { session } : undefined);

    const revokePrior = RefreshSession.updateMany(
      { user: user._id, revokedAt: null },
      { $set: { revokedAt: new Date(), revokedReason: "password_changed" } },
    );
    if (session) revokePrior.session(session);
    await revokePrior;

    const freshTokens = await issueSessionTokens(user, meta, session);

    await recordAuditLog({
      userId: user._id,
      action: "PASSWORD_CHANGED",
      entityType: "User",
      entityId: user._id.toString(),
      ipAddress: meta.ipAddress,
      session,
    });

    return {
      accessToken: freshTokens.accessToken,
      refreshToken: freshTokens.refreshToken,
      refreshExpiresInMs: freshTokens.refreshExpiresInMs,
      user: toSafeUser(user),
    };
  });
}
