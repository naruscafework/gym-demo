import assert from "node:assert/strict";
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import path from "node:path";
import test, { after, before, beforeEach } from "node:test";
import dotenv from "dotenv";
import express from "express";
import { SignJWT } from "jose";
import mongoose from "mongoose";

// Configure isolated test environment BEFORE importing app/env modules.
process.env.NODE_ENV = "test";
process.env.JWT_ACCESS_SECRET =
  "test-access-secret-warrior-gym-stage2-32-chars-minimum-01";
process.env.JWT_REFRESH_SECRET =
  "test-refresh-secret-warrior-gym-stage2-32-chars-minimum-02";
process.env.OWNER_SETUP_SECRET = "test-owner-setup-secret-warrior-gym-stage2";
process.env.CORS_ORIGIN = "http://localhost:5173";

function assertTestDbName(uri: string): string {
  const match = /^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]+)/i.exec(uri.trim());
  const dbName = match?.[1] ?? "";
  if (!dbName || dbName === "warrior_gym" || !dbName.includes("test")) {
    throw new Error(`Refusing to run tests against non-test DB: ${dbName || "<empty>"}`);
  }
  return uri;
}

function replaceMongoDbName(uri: string, nextDbName: string): string {
  const match = /^(mongodb(?:\+srv)?:\/\/[^/]+)(?:\/([^?]*))?(\?.*)?$/i.exec(uri.trim());
  if (!match) {
    throw new Error("Invalid MongoDB URI format.");
  }
  return `${match[1]}/${nextDbName}${match[3] ?? ""}`;
}

function resolveTestMongoUri(): string {
  if (process.env.TEST_MONGODB_URI) {
    return assertTestDbName(process.env.TEST_MONGODB_URI);
  }

  const serverEnvPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(serverEnvPath)) {
    throw new Error("Neither TEST_MONGODB_URI nor server/.env was found for DB tests.");
  }

  const parsedEnv = dotenv.parse(fs.readFileSync(serverEnvPath));
  const baseUri = parsedEnv.MONGODB_URI?.trim();
  if (!baseUri) {
    throw new Error("MONGODB_URI is empty; cannot derive isolated test DB URI.");
  }

  return assertTestDbName(replaceMongoDbName(baseUri, "warrior_gym_test"));
}

const TEST_DB_URI = resolveTestMongoUri();
process.env.MONGODB_URI = TEST_DB_URI;

const { createApp } = await import("../src/app.js");
const { connectToDatabase, disconnectFromDatabase } = await import("../src/config/db.js");
const { authenticate, authorize } = await import("../src/middleware/auth.js");
const { errorHandler } = await import("../src/middleware/errorHandler.js");
const {
  AuditLog,
  Member,
  Membership,
  MembershipPlan,
  Payment,
  RefreshSession,
  Staff,
  User,
} = await import("../src/models/index.js");
const { hashPassword, verifyPassword } = await import("../src/utils/password.js");
const { hashToken } = await import("../src/utils/tokens.js");

let baseUrl = "";
let server: ReturnType<ReturnType<typeof createApp>["listen"]>;

function extractRefreshCookie(res: Response): string {
  const setCookies = res.headers.getSetCookie();
  const refreshHeader = setCookies.find((c) => c.startsWith("wg_refresh_token="));
  assert.ok(refreshHeader, "Expected wg_refresh_token Set-Cookie header");
  return refreshHeader;
}

function cookiePair(setCookieHeader: string): string {
  return setCookieHeader.split(";")[0];
}

async function apiJson(
  route: string,
  options: RequestInit = {},
): Promise<{ status: number; body: Record<string, any>; headers: Headers; res: Response }> {
  const res = await fetch(`${baseUrl}${route}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
  });
  const body = (await res.json()) as Record<string, any>;
  return { status: res.status, body, headers: res.headers, res };
}

before(async () => {
  await connectToDatabase();
  const dbName = mongoose.connection.db?.databaseName;
  assert.ok(dbName && dbName !== "warrior_gym" && dbName.includes("test"), `Unsafe test DB: ${dbName}`);

  await Promise.all([
    User.syncIndexes(),
    RefreshSession.syncIndexes(),
    Member.syncIndexes(),
    Staff.syncIndexes(),
    MembershipPlan.syncIndexes(),
    Membership.syncIndexes(),
    Payment.syncIndexes(),
    AuditLog.syncIndexes(),
  ]);

  const app = createApp();
  server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}`;
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    RefreshSession.deleteMany({}),
    Member.deleteMany({}),
    Staff.deleteMany({}),
    MembershipPlan.deleteMany({}),
    Membership.deleteMany({}),
    Payment.deleteMany({}),
    AuditLog.deleteMany({}),
  ]);
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
  const dbName = mongoose.connection.db?.databaseName;
  if (dbName && dbName !== "warrior_gym" && dbName.includes("test")) {
    await mongoose.connection.db?.dropDatabase();
  }
  await disconnectFromDatabase();
});

test("1. Password hashing and verification uses bcrypt and verifies accurately", async () => {
  const plain = "Warrior#2026Strong";
  const hash = await hashPassword(plain);

  assert.notEqual(hash, plain);
  assert.ok(hash.startsWith("$2"));
  assert.equal(await verifyPassword(plain, hash), true);
  assert.equal(await verifyPassword("WrongPassword#1", hash), false);
  assert.equal(await verifyPassword("", hash), false);
});

test("2 & 3. Owner initial setup succeeds once and prevents duplicate owner creation", async () => {
  const wrongSecret = await apiJson("/api/auth/setup-owner", {
    method: "POST",
    body: JSON.stringify({
      setupSecret: "wrong-secret",
      name: "Gym Founder",
      phone: "+919876543210",
      email: "owner@warriorgym.test",
      password: "Owner#Password1",
    }),
  });
  assert.equal(wrongSecret.status, 403);
  assert.equal(wrongSecret.body.code, "INVALID_SETUP_SECRET");

  const created = await apiJson("/api/auth/setup-owner", {
    method: "POST",
    body: JSON.stringify({
      setupSecret: process.env.OWNER_SETUP_SECRET,
      name: "Gym Founder",
      phone: "+919876543210",
      email: "owner@warriorgym.test",
      password: "Owner#Password1",
    }),
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.user.role, "OWNER");
  assert.equal(created.body.data.user.passwordHash, undefined);
  assert.equal(JSON.stringify(created.body).includes(process.env.OWNER_SETUP_SECRET!), false);

  const duplicate = await apiJson("/api/auth/setup-owner", {
    method: "POST",
    body: JSON.stringify({
      setupSecret: process.env.OWNER_SETUP_SECRET,
      name: "Second Owner",
      phone: "+919876543299",
      email: "second@warriorgym.test",
      password: "Owner#Password2",
    }),
  });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.code, "OWNER_ALREADY_INITIALIZED");

  // Direct DB unique_owner_role index enforcement
  await assert.rejects(
    () =>
      User.create({
        name: "Race Owner",
        phone: "+919876543298",
        passwordHash: "hashed",
        role: "OWNER",
      }),
    (err: any) => err?.code === 11000,
  );

  const audit = await AuditLog.findOne({ action: "OWNER_SETUP" });
  assert.ok(audit);
});

test("4 & 5. Login succeeds with hashed cookie session and fails generically on bad password", async () => {
  await apiJson("/api/auth/setup-owner", {
    method: "POST",
    body: JSON.stringify({
      setupSecret: process.env.OWNER_SETUP_SECRET,
      name: "Owner One",
      phone: "+919811111111",
      email: "owner1@warriorgym.test",
      password: "Owner#Password1",
    }),
  });

  const wrongPass = await apiJson("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({
      identifier: "+919811111111",
      password: "Wrong#Password1",
    }),
  });
  assert.equal(wrongPass.status, 401);
  assert.equal(wrongPass.body.message, "Invalid credentials.");
  assert.equal(wrongPass.headers.getSetCookie().length, 0);

  const unknownUser = await apiJson("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({
      identifier: "+919999999999",
      password: "Owner#Password1",
    }),
  });
  assert.equal(unknownUser.status, 401);
  assert.equal(unknownUser.body.message, "Invalid credentials.");

  const loginRes = await apiJson("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({
      identifier: "owner1@warriorgym.test",
      password: "Owner#Password1",
    }),
  });
  assert.equal(loginRes.status, 200);
  assert.ok(loginRes.body.data.accessToken);
  assert.equal(loginRes.body.data.user.role, "OWNER");
  assert.equal(loginRes.body.data.refreshToken, undefined);

  const rawSetCookie = extractRefreshCookie(loginRes.res);
  assert.ok(rawSetCookie.includes("HttpOnly"));
  assert.ok(rawSetCookie.includes("Path=/api/auth"));

  const cookieVal = decodeURIComponent(cookiePair(rawSetCookie).split("=")[1]);
  const storedSession = await RefreshSession.findOne({ tokenHash: hashToken(cookieVal) });
  assert.ok(storedSession);
  assert.notEqual(storedSession.tokenHash, cookieVal);
});

test("6. Refresh-token rotation issues new token and revokes family on token reuse", async () => {
  await apiJson("/api/auth/member/register", {
    method: "POST",
    body: JSON.stringify({
      fullName: "Member Rotate",
      phone: "+919822222222",
      password: "Member#Password1",
    }),
  });

  const login1 = await apiJson("/api/auth/member/login", {
    method: "POST",
    body: JSON.stringify({
      identifier: "+919822222222",
      password: "Member#Password1",
    }),
  });
  const cookie1 = cookiePair(extractRefreshCookie(login1.res));

  const rotated = await apiJson("/api/auth/refresh", {
    method: "POST",
    headers: { Cookie: cookie1 },
  });
  assert.equal(rotated.status, 200);
  assert.ok(rotated.body.data.accessToken);
  const cookie2 = cookiePair(extractRefreshCookie(rotated.res));
  assert.notEqual(cookie1, cookie2);

  // Replaying already-rotated cookie1 must trigger reuse detection and revoke family
  const reuse = await apiJson("/api/auth/refresh", {
    method: "POST",
    headers: { Cookie: cookie1 },
  });
  assert.equal(reuse.status, 401);
  assert.equal(reuse.body.code, "TOKEN_REUSE_DETECTED");

  // Cookie2 from same family must also be revoked now
  const afterReuse = await apiJson("/api/auth/refresh", {
    method: "POST",
    headers: { Cookie: cookie2 },
  });
  assert.equal(afterReuse.status, 401);
});

test("7 & 8. Logout revokes single session and logout-all invalidates all devices", async () => {
  await apiJson("/api/auth/setup-owner", {
    method: "POST",
    body: JSON.stringify({
      setupSecret: process.env.OWNER_SETUP_SECRET,
      name: "Session Owner",
      phone: "+919833333333",
      password: "Owner#Password1",
    }),
  });

  const loginA = await apiJson("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier: "+919833333333", password: "Owner#Password1" }),
  });
  const cookieA = cookiePair(extractRefreshCookie(loginA.res));

  const loginB = await apiJson("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier: "+919833333333", password: "Owner#Password1" }),
  });
  const cookieB = cookiePair(extractRefreshCookie(loginB.res));
  const tokenB = loginB.body.data.accessToken as string;

  // Logout session A only
  const logoutA = await apiJson("/api/auth/logout", {
    method: "POST",
    headers: { Cookie: cookieA },
  });
  assert.equal(logoutA.status, 200);

  const refreshA = await apiJson("/api/auth/refresh", {
    method: "POST",
    headers: { Cookie: cookieA },
  });
  assert.equal(refreshA.status, 401);

  // Session B still works until logout-all
  const meB = await apiJson("/api/auth/me", {
    method: "GET",
    headers: { Authorization: `Bearer ${tokenB}` },
  });
  assert.equal(meB.status, 200);

  const logoutAll = await apiJson("/api/auth/logout-all", {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenB}` },
  });
  assert.equal(logoutAll.status, 200);

  const meBAfter = await apiJson("/api/auth/me", {
    method: "GET",
    headers: { Authorization: `Bearer ${tokenB}` },
  });
  assert.equal(meBAfter.status, 401);

  const refreshB = await apiJson("/api/auth/refresh", {
    method: "POST",
    headers: { Cookie: cookieB },
  });
  assert.equal(refreshB.status, 401);

  // Also test change-password revokes old sessions and issues a working session
  const loginC = await apiJson("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier: "+919833333333", password: "Owner#Password1" }),
  });
  const tokenC = loginC.body.data.accessToken as string;
  const changed = await apiJson("/api/auth/change-password", {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenC}` },
    body: JSON.stringify({
      currentPassword: "Owner#Password1",
      newPassword: "Owner#Password2",
    }),
  });
  assert.equal(changed.status, 200);
  const oldMeC = await apiJson("/api/auth/me", {
    method: "GET",
    headers: { Authorization: `Bearer ${tokenC}` },
  });
  assert.equal(oldMeC.status, 401);
});

test("9, 10 & 11. Protected routes, RBAC enforcement, and privilege escalation prevention", async () => {
  // Unauthenticated / invalid bearer rejected
  const noAuth = await apiJson("/api/auth/me", { method: "GET" });
  assert.equal(noAuth.status, 401);

  const badBearer = await apiJson("/api/auth/me", {
    method: "GET",
    headers: { Authorization: "Bearer invalid.jwt.token" },
  });
  assert.equal(badBearer.status, 401);

  // Public member register rejects role parameter (privilege escalation blocked)
  const escalateMember = await apiJson("/api/auth/member/register", {
    method: "POST",
    body: JSON.stringify({
      fullName: "Attacker",
      phone: "+919844444444",
      password: "Member#Password1",
      role: "OWNER",
    }),
  });
  assert.equal(escalateMember.status, 400);
  assert.equal(escalateMember.body.code, "VALIDATION_ERROR");

  // Create OWNER, STAFF, MEMBER users
  const ownerRes = await apiJson("/api/auth/setup-owner", {
    method: "POST",
    body: JSON.stringify({
      setupSecret: process.env.OWNER_SETUP_SECRET,
      name: "Owner Rbac",
      phone: "+919844444401",
      password: "Owner#Password1",
    }),
  });
  assert.equal(ownerRes.status, 201);

  const staffUser = await User.create({
    name: "Trainer Staff",
    phone: "+919844444402",
    passwordHash: await hashPassword("Staff#Password1"),
    role: "STAFF",
    isActive: true,
    isVerified: true,
  });

  const memberReg = await apiJson("/api/auth/member/register", {
    method: "POST",
    body: JSON.stringify({
      fullName: "Member Rbac",
      phone: "+919844444403",
      password: "Member#Password1",
    }),
  });
  assert.equal(memberReg.status, 201);
  assert.equal(memberReg.body.data.user.role, "MEMBER");

  // Store private staff notes directly on Member and verify /api/auth/me omits them
  await Member.updateOne({ user: memberReg.body.data.user.id }, { notes: "VIP internal note" });

  // Owner cannot log in through /member/login
  const ownerOnMemberPortal = await apiJson("/api/auth/member/login", {
    method: "POST",
    body: JSON.stringify({ identifier: "+919844444401", password: "Owner#Password1" }),
  });
  assert.equal(ownerOnMemberPortal.status, 401);

  const ownerLogin = await apiJson("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier: "+919844444401", password: "Owner#Password1" }),
  });
  const staffLogin = await apiJson("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier: staffUser.phone, password: "Staff#Password1" }),
  });
  const memberToken = memberReg.body.data.accessToken as string;

  const memberMe = await apiJson("/api/auth/me", {
    method: "GET",
    headers: { Authorization: `Bearer ${memberToken}` },
  });
  assert.equal(memberMe.status, 200);
  assert.equal(memberMe.body.data.profile.notes, undefined);

  // Even if a token claims role="OWNER", authenticate loads true role from DB
  const forgedRoleToken = await new SignJWT({
    typ: "access",
    role: "OWNER",
    ver: 0,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(memberReg.body.data.user.id as string)
    .setIssuer("warrior-gym-api")
    .setAudience("warrior-gym-client")
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(new TextEncoder().encode(process.env.JWT_ACCESS_SECRET));

  // Mount isolated test router with authorize("OWNER") & authorize("OWNER", "STAFF")
  const rbacApp = express();
  rbacApp.get("/owner-only", authenticate, authorize("OWNER"), (req, res) => {
    res.json({ role: req.auth?.role });
  });
  rbacApp.get("/staff-area", authenticate, authorize("OWNER", "STAFF"), (req, res) => {
    res.json({ role: req.auth?.role });
  });
  rbacApp.use(errorHandler);

  const rbacSrv = rbacApp.listen(0);
  try {
    const { port } = rbacSrv.address() as AddressInfo;
    const rbacUrl = `http://127.0.0.1:${port}`;

    const oOnOwner = await fetch(`${rbacUrl}/owner-only`, {
      headers: { Authorization: `Bearer ${ownerLogin.body.data.accessToken}` },
    });
    assert.equal(oOnOwner.status, 200);

    const sOnOwner = await fetch(`${rbacUrl}/owner-only`, {
      headers: { Authorization: `Bearer ${staffLogin.body.data.accessToken}` },
    });
    assert.equal(sOnOwner.status, 403);

    const sOnStaff = await fetch(`${rbacUrl}/staff-area`, {
      headers: { Authorization: `Bearer ${staffLogin.body.data.accessToken}` },
    });
    assert.equal(sOnStaff.status, 200);

    const mOnStaff = await fetch(`${rbacUrl}/staff-area`, {
      headers: { Authorization: `Bearer ${memberToken}` },
    });
    assert.equal(mOnStaff.status, 403);

    const forgedOnOwner = await fetch(`${rbacUrl}/owner-only`, {
      headers: { Authorization: `Bearer ${forgedRoleToken}` },
    });
    assert.equal(forgedOnOwner.status, 403);
  } finally {
    await new Promise<void>((resolve, reject) => {
      rbacSrv.close((err) => (err ? reject(err) : resolve()));
    });
  }
});

test("12, 13 & 14. Input validation, duplicate DB records, and Stage 2 indexes", async () => {
  // Weak password rejected
  const weak = await apiJson("/api/auth/member/register", {
    method: "POST",
    body: JSON.stringify({
      fullName: "Weak User",
      phone: "+919855555551",
      password: "weak",
    }),
  });
  assert.equal(weak.status, 400);
  assert.equal(weak.body.code, "VALIDATION_ERROR");

  // Mongo operator injection stripped before validation
  const injection = await apiJson("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({
      identifier: { $ne: null },
      password: "Some#Password1",
    }),
  });
  assert.equal(injection.status, 400);

  // Duplicate phone returns 409 Conflict
  const first = await apiJson("/api/auth/member/register", {
    method: "POST",
    body: JSON.stringify({
      fullName: "First Member",
      phone: "+919855555552",
      email: "dup@warriorgym.test",
      password: "Member#Password1",
    }),
  });
  assert.equal(first.status, 201);

  const dup = await apiJson("/api/auth/member/register", {
    method: "POST",
    body: JSON.stringify({
      fullName: "Second Member",
      phone: "+919855555552",
      password: "Member#Password1",
    }),
  });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.code, "DUPLICATE_RECORD");

  // Duplicate MembershipPlan name triggers E11000 handled as 409 via errorHandler
  await MembershipPlan.create({
    name: "Annual Gold",
    duration: 12,
    durationUnit: "MONTHS",
    price: 12000,
  });

  const dupApp = express();
  dupApp.post("/plan", async (_req, res, next) => {
    try {
      await MembershipPlan.create({
        name: "Annual Gold",
        duration: 12,
        durationUnit: "MONTHS",
        price: 12000,
      });
      res.status(201).end();
    } catch (err) {
      next(err);
    }
  });
  dupApp.use(errorHandler);
  const dupSrv = dupApp.listen(0);
  try {
    const { port } = dupSrv.address() as AddressInfo;
    const dupRes = await fetch(`http://127.0.0.1:${port}/plan`, { method: "POST" });
    assert.equal(dupRes.status, 409);
    const dupJson = (await dupRes.json()) as { code: string };
    assert.equal(dupJson.code, "DUPLICATE_RECORD");
  } finally {
    await new Promise<void>((resolve, reject) => {
      dupSrv.close((err) => (err ? reject(err) : resolve()));
    });
  }

  // Verify Stage 2 indexes exist on MongoDB collections
  const [userIdx, memberIdx, staffIdx, membershipIdx, paymentIdx, auditIdx] =
    await Promise.all([
      User.collection.indexes(),
      Member.collection.indexes(),
      Staff.collection.indexes(),
      Membership.collection.indexes(),
      Payment.collection.indexes(),
      AuditLog.collection.indexes(),
    ]);

  assert.ok(userIdx.some((i) => i.name === "unique_user_phone" && i.unique));
  assert.ok(memberIdx.some((i) => i.name === "unique_member_id" && i.unique));
  assert.ok(staffIdx.some((i) => i.name === "unique_staff_id" && i.unique));
  assert.ok(membershipIdx.some((i) => i.name === "membership_member_status"));
  assert.ok(membershipIdx.some((i) => i.name === "membership_end_date"));
  assert.ok(paymentIdx.some((i) => i.name === "payment_member_date"));
  assert.ok(auditIdx.some((i) => i.name === "audit_user_date"));
});
