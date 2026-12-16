import assert from "node:assert/strict";
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import path from "node:path";
import test, { after, before, beforeEach } from "node:test";
import dotenv from "dotenv";
import mongoose from "mongoose";

process.env.NODE_ENV = "test";
process.env.JWT_ACCESS_SECRET =
  "test-access-secret-warrior-gym-kiosk-32-chars-minimum-01";
process.env.JWT_REFRESH_SECRET =
  "test-refresh-secret-warrior-gym-kiosk-32-chars-minimum-02";
process.env.OWNER_SETUP_SECRET = "test-owner-setup-secret-warrior-gym-kiosk";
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

function resolveKioskTestMongoUri(): string {
  if (process.env.TEST_MONGODB_URI) {
    return assertTestDbName(replaceMongoDbName(process.env.TEST_MONGODB_URI, "warrior_gym_kiosk_test"));
  }

  const serverEnvPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(serverEnvPath)) {
    throw new Error("Neither TEST_MONGODB_URI nor server/.env found.");
  }

  const parsedEnv = dotenv.parse(fs.readFileSync(serverEnvPath));
  const baseUri = parsedEnv.MONGODB_URI?.trim();
  if (!baseUri) {
    throw new Error("MONGODB_URI is empty.");
  }

  return assertTestDbName(replaceMongoDbName(baseUri, "warrior_gym_kiosk_test"));
}

process.env.MONGODB_URI = resolveKioskTestMongoUri();

const { createApp } = await import("../src/app.js");
const { connectToDatabase, disconnectFromDatabase } = await import("../src/config/db.js");
const {
  Attendance,
  AuditLog,
  GymSettings,
  KioskDevice,
  KioskSyncEvent,
  Member,
  RefreshSession,
  Staff,
  User,
} = await import("../src/models/index.js");

let baseUrl = "";
let server: ReturnType<ReturnType<typeof createApp>["listen"]>;

async function apiJson(
  route: string,
  options: RequestInit = {},
): Promise<{ status: number; body: Record<string, any> }> {
  const res = await fetch(`${baseUrl}${route}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
  });
  const text = await res.text();
  return {
    status: res.status,
    body: text ? (JSON.parse(text) as Record<string, any>) : {},
  };
}

async function webCryptoVerifyPin(
  pin: string,
  verifier: { saltHex: string; hashHex: string; iterations: number },
): Promise<boolean> {
  const subtle = globalThis.crypto.subtle;
  const key = await subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, [
    "deriveBits",
  ]);
  const saltBytes = Buffer.from(verifier.saltHex, "hex");
  const bits = await subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: saltBytes,
      iterations: verifier.iterations,
      hash: "SHA-256",
    },
    key,
    256,
  );
  return Buffer.from(bits).toString("hex") === verifier.hashHex;
}

async function setupOwner(phone = "+919900001001") {
  const password = "OwnerPassword#2026";
  const setup = await apiJson("/api/auth/setup-owner", {
    method: "POST",
    body: JSON.stringify({
      setupSecret: process.env.OWNER_SETUP_SECRET,
      name: "Kiosk Owner",
      phone,
      password,
    }),
  });
  assert.equal(setup.status, 201);

  const login = await apiJson("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier: phone, password }),
  });
  assert.equal(login.status, 200);
  return login.body.data.accessToken as string;
}

async function registerAndActivateTablet(ownerToken: string, name = "Entrance Tablet") {
  const reg = await apiJson("/api/kiosk/admin/devices", {
    method: "POST",
    headers: { Authorization: `Bearer ${ownerToken}` },
    body: JSON.stringify({ name, location: "Front Desk" }),
  });
  assert.equal(reg.status, 201);
  const { device, activationCode } = reg.body.data;

  const act = await apiJson("/api/kiosk/activate", {
    method: "POST",
    body: JSON.stringify({
      deviceCode: device.deviceCode,
      activationCode,
    }),
  });
  assert.equal(act.status, 200);
  return {
    deviceId: device.id as string,
    deviceCode: device.deviceCode as string,
    credential: act.body.data.deviceCredential as string,
  };
}

before(async () => {
  await connectToDatabase();
  const dbName = mongoose.connection.db?.databaseName;
  assert.ok(
    dbName && dbName !== "warrior_gym" && dbName.includes("test"),
    `Unsafe test DB: ${dbName}`,
  );

  await Promise.all([
    User.syncIndexes(),
    RefreshSession.syncIndexes(),
    Member.syncIndexes(),
    Staff.syncIndexes(),
    Attendance.syncIndexes(),
    KioskDevice.syncIndexes(),
    KioskSyncEvent.syncIndexes(),
    GymSettings.syncIndexes(),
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
    Attendance.deleteMany({}),
    KioskDevice.deleteMany({}),
    KioskSyncEvent.deleteMany({}),
    GymSettings.deleteMany({}),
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

test("1. Strict RBAC & Kiosk credential isolation blocks privileged, payment, expense, staff & member management APIs", async () => {
  const ownerToken = await setupOwner();
  const tablet = await registerAndActivateTablet(ownerToken);

  // Create Staff (with attendance perm) and Member account
  await apiJson("/api/staff", {
    method: "POST",
    headers: { Authorization: `Bearer ${ownerToken}` },
    body: JSON.stringify({
      name: "Floor Staff",
      phone: "+919900001002",
      password: "StaffPassword#2026",
      designation: "Trainer",
      permissions: ["MARK_ATTENDANCE", "VIEW_MEMBERS"],
    }),
  });
  const staffLogin = await apiJson("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier: "+919900001002", password: "StaffPassword#2026" }),
  });
  const staffToken = staffLogin.body.data.accessToken as string;

  const memberReg = await apiJson("/api/auth/member/register", {
    method: "POST",
    body: JSON.stringify({
      fullName: "Kiosk Member Role",
      phone: "+919900001003",
      password: "MemberPassword#2026",
    }),
  });
  assert.equal(memberReg.status, 201);
  const memberToken = memberReg.body.data.accessToken as string;

  // Member blocked from owner, staff, financial, audit, and kiosk admin endpoints
  for (const pathItem of [
    "/api/staff",
    "/api/members",
    "/api/payments",
    "/api/expenses",
    "/api/reports/overview",
    "/api/settings",
    "/api/audit-logs",
    "/api/kiosk/admin/devices",
  ]) {
    const r = await apiJson(pathItem, { headers: { Authorization: `Bearer ${memberToken}` } });
    assert.equal(r.status, 403, `Expected 403 for MEMBER on ${pathItem}`);
  }

  // Staff blocked from Owner-only Kiosk administration
  const staffKioskAdmin = await apiJson("/api/kiosk/admin/devices", {
    headers: { Authorization: `Bearer ${staffToken}` },
  });
  assert.equal(staffKioskAdmin.status, 403);

  // Kiosk credential blocked on EVERY operational/privileged route (both Kiosk and forged Bearer schemes)
  for (const authHeaderValue of [
    `Kiosk ${tablet.credential}`,
    `Bearer ${tablet.credential}`,
  ]) {
    for (const protectedRoute of [
      "/api/payments",
      "/api/expenses",
      "/api/members",
      "/api/staff",
      "/api/dashboard/summary",
      "/api/settings",
      "/api/auth/me",
      "/api/kiosk/admin/devices",
    ]) {
      const r = await apiJson(protectedRoute, {
        headers: { Authorization: authHeaderValue },
      });
      assert.equal(r.status, 401, `Expected 401 for kiosk credential on ${protectedRoute}`);
    }

    const createPrivileged = await apiJson("/api/staff", {
      method: "POST",
      headers: { Authorization: authHeaderValue },
      body: JSON.stringify({
        name: "Rogue Admin",
        phone: "+919999998888",
        password: "RoguePassword#1",
        designation: "Fake",
      }),
    });
    assert.equal(createPrivileged.status, 401);
  }
});

test("2. One-time activation, directory PII masking, Web Crypto offline PIN check, 5-try lockout & maintenance PIN", async () => {
  const ownerToken = await setupOwner();

  const reg = await apiJson("/api/kiosk/admin/devices", {
    method: "POST",
    headers: { Authorization: `Bearer ${ownerToken}` },
    body: JSON.stringify({ name: "Gym Tablet 1" }),
  });
  const { device, activationCode } = reg.body.data;

  // First activation succeeds
  const act1 = await apiJson("/api/kiosk/activate", {
    method: "POST",
    body: JSON.stringify({ deviceCode: device.deviceCode, activationCode }),
  });
  assert.equal(act1.status, 200);
  const credential = act1.body.data.deviceCredential as string;

  // Reusing same activation code is rejected
  const actReuse = await apiJson("/api/kiosk/activate", {
    method: "POST",
    body: JSON.stringify({ deviceCode: device.deviceCode, activationCode }),
  });
  assert.equal(actReuse.status, 403);

  // Create member with sensitive notes/email/phone and configure PIN as Owner
  const memRes = await apiJson("/api/members", {
    method: "POST",
    headers: { Authorization: `Bearer ${ownerToken}` },
    body: JSON.stringify({
      fullName: "Nikhil Verma",
      phone: "+919811112233",
      email: "nikhil@private.example",
      address: "Private Address Line",
      notes: "Owner confidential medical note",
    }),
  });
  const member = memRes.body.data.member;

  const pinSetRes = await apiJson(`/api/kiosk/admin/members/${member.id}/pin`, {
    method: "POST",
    headers: { Authorization: `Bearer ${ownerToken}` },
    body: JSON.stringify({ pin: "492715" }),
  });
  assert.equal(pinSetRes.status, 200);
  assert.equal(pinSetRes.body.data.hasKioskPin, true);

  // Directory leaks ZERO email, raw phone, address, or confidential notes
  const dirRes = await apiJson("/api/kiosk/directory", {
    headers: { Authorization: `Kiosk ${credential}` },
  });
  assert.equal(dirRes.status, 200);
  const cachedMember = dirRes.body.data.members[0];
  assert.equal(cachedMember.phone, undefined);
  assert.equal(cachedMember.email, undefined);
  assert.equal(cachedMember.notes, undefined);
  assert.equal(cachedMember.address, undefined);
  assert.equal(cachedMember.phoneMasked, "••••••2233");
  assert.ok(cachedMember.phoneHash);
  assert.equal(await webCryptoVerifyPin("492715", cachedMember.pinVerifier), true);
  assert.equal(await webCryptoVerifyPin("111111", cachedMember.pinVerifier), false);

  // 5 consecutive wrong PIN attempts trigger temporary server lockout (429)
  for (let i = 0; i < 5; i++) {
    const bad = await apiJson("/api/kiosk/verify-pin", {
      method: "POST",
      headers: { Authorization: `Kiosk ${credential}` },
      body: JSON.stringify({ memberId: member.id, pin: "000000" }),
    });
    assert.equal(bad.status, i < 4 ? 401 : 429);
  }
  const locked = await apiJson("/api/kiosk/verify-pin", {
    method: "POST",
    headers: { Authorization: `Kiosk ${credential}` },
    body: JSON.stringify({ memberId: member.id, pin: "492715" }),
  });
  assert.equal(locked.status, 429);

  // Owner maintenance PIN cannot work until configured; works once set
  const unsetMaint = await apiJson("/api/kiosk/verify-maintenance-pin", {
    method: "POST",
    headers: { Authorization: `Kiosk ${credential}` },
    body: JSON.stringify({ pin: "123456" }),
  });
  assert.equal(unsetMaint.status, 403);

  const setMaint = await apiJson("/api/kiosk/admin/maintenance-pin", {
    method: "POST",
    headers: { Authorization: `Bearer ${ownerToken}` },
    body: JSON.stringify({ pin: "884422" }),
  });
  assert.equal(setMaint.status, 200);

  const wrongMaint = await apiJson("/api/kiosk/verify-maintenance-pin", {
    method: "POST",
    headers: { Authorization: `Kiosk ${credential}` },
    body: JSON.stringify({ pin: "000000" }),
  });
  assert.equal(wrongMaint.status, 401);

  const okMaint = await apiJson("/api/kiosk/verify-maintenance-pin", {
    method: "POST",
    headers: { Authorization: `Kiosk ${credential}` },
    body: JSON.stringify({ pin: "884422" }),
  });
  assert.equal(okMaint.status, 200);

  // Revoking device blocks further sync / directory / status calls immediately
  const revoked = await apiJson(`/api/kiosk/admin/devices/${device.id}/revoke`, {
    method: "POST",
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  assert.equal(revoked.status, 200);

  const blockedAfterRevoke = await apiJson("/api/kiosk/directory", {
    headers: { Authorization: `Kiosk ${credential}` },
  });
  assert.equal(blockedAfterRevoke.status, 403);
  assert.equal(blockedAfterRevoke.body.code, "KIOSK_DEVICE_REVOKED");
});

test("3. Offline sync: chronological ordering, idempotency, partial sync, clock tampering, multi-device conflict & audit fix", async () => {
  const ownerToken = await setupOwner();
  const tabletA = await registerAndActivateTablet(ownerToken, "Tablet A");
  const tabletB = await registerAndActivateTablet(ownerToken, "Tablet B");

  const mem1 = (
    await apiJson("/api/members", {
      method: "POST",
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ fullName: "Member One", phone: "+919855551101" }),
    })
  ).body.data.member;
  const mem2 = (
    await apiJson("/api/members", {
      method: "POST",
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ fullName: "Member Two", phone: "+919855551102" }),
    })
  ).body.data.member;
  const mem3 = (
    await apiJson("/api/members", {
      method: "POST",
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ fullName: "Member Three", phone: "+919855551103" }),
    })
  ).body.data.member;

  const now = Date.now();
  const checkInTs = new Date(now - 20 * 60 * 1000).toISOString();
  const checkOutTs = new Date(now - 5 * 60 * 1000).toISOString();

  // Partial + out-of-order batch: CHECK_OUT appears before CHECK_IN for mem1,
  // orphan CHECK_OUT for mem2 conflicts cleanly, CHECK_IN for mem3 succeeds, future clock rejects.
  const futureTs = new Date(now + 2 * 60 * 60 * 1000).toISOString();
  const batchRes = await apiJson("/api/kiosk/sync", {
    method: "POST",
    headers: { Authorization: `Kiosk ${tabletA.credential}` },
    body: JSON.stringify({
      items: [
        {
          eventId: "evt-mem1-checkout-002",
          memberId: mem1.id,
          eventType: "CHECK_OUT",
          deviceTimestamp: checkOutTs,
          timezone: "Asia/Kolkata",
          source: "KIOSK_OFFLINE",
        },
        {
          eventId: "evt-mem2-orphan-out-003",
          memberId: mem2.id,
          eventType: "CHECK_OUT",
          deviceTimestamp: checkOutTs,
          timezone: "Asia/Kolkata",
          source: "KIOSK_OFFLINE",
        },
        {
          eventId: "evt-mem1-checkin-001",
          memberId: mem1.id,
          eventType: "CHECK_IN",
          deviceTimestamp: checkInTs,
          timezone: "Asia/Kolkata",
          source: "KIOSK_OFFLINE",
        },
        {
          eventId: "evt-mem3-checkin-004",
          memberId: mem3.id,
          eventType: "CHECK_IN",
          deviceTimestamp: checkInTs,
          timezone: "Asia/Kolkata",
          source: "KIOSK_OFFLINE",
        },
        {
          eventId: "evt-mem2-future-clock-005",
          memberId: mem2.id,
          eventType: "CHECK_IN",
          deviceTimestamp: futureTs,
          timezone: "Asia/Kolkata",
          source: "KIOSK_OFFLINE",
        },
      ],
    }),
  });

  assert.equal(batchRes.status, 200);
  const { summary } = batchRes.body.data;
  assert.equal(summary.syncedCount, 3);
  assert.equal(summary.conflictCount, 1);
  assert.equal(summary.rejectedCount, 1);

  // Verify original timestamps preserved for mem1 CHECKED_OUT record
  const mem1Att = await Attendance.findOne({ member: mem1.id }).lean();
  assert.ok(mem1Att);
  assert.equal(mem1Att.status, "CHECKED_OUT");
  assert.equal(mem1Att.checkInAt.toISOString(), checkInTs);
  assert.equal(mem1Att.checkOutAt?.toISOString(), checkOutTs);

  // Idempotent retry returns DUPLICATE without duplicating attendance rows
  const retryRes = await apiJson("/api/kiosk/sync", {
    method: "POST",
    headers: { Authorization: `Kiosk ${tabletA.credential}` },
    body: JSON.stringify({
      items: [
        {
          eventId: "evt-mem3-checkin-004",
          memberId: mem3.id,
          eventType: "CHECK_IN",
          deviceTimestamp: checkInTs,
          timezone: "Asia/Kolkata",
          source: "KIOSK_OFFLINE",
        },
      ],
    }),
  });
  assert.equal(retryRes.status, 200);
  assert.equal(retryRes.body.data.summary.duplicateCount, 1);
  assert.equal(retryRes.body.data.summary.syncedCount, 0);

  // Second tablet creating a duplicate check-in for mem3 produces a logged CONFLICT without overwriting Tablet A
  const conflictRes = await apiJson("/api/kiosk/sync", {
    method: "POST",
    headers: { Authorization: `Kiosk ${tabletB.credential}` },
    body: JSON.stringify({
      items: [
        {
          eventId: "evt-tabletB-dup-mem3-006",
          memberId: mem3.id,
          eventType: "CHECK_IN",
          deviceTimestamp: new Date(now - 2 * 60 * 1000).toISOString(),
          timezone: "Asia/Kolkata",
          source: "KIOSK_OFFLINE",
        },
      ],
    }),
  });
  assert.equal(conflictRes.status, 200);
  assert.equal(conflictRes.body.data.summary.conflictCount, 1);

  const mem3Att = await Attendance.findOne({ member: mem3.id }).lean();
  assert.equal(mem3Att?.checkInAt.toISOString(), checkInTs);

  // Owner views unresolved conflicts and resolves one, plus performs audited attendance fix
  const conflictsList = await apiJson("/api/kiosk/admin/sync-events?unresolvedOnly=true", {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  assert.equal(conflictsList.status, 200);
  assert.equal(conflictsList.body.data.items.length, 3);

  const conflictId = conflictsList.body.data.items[0].id as string;
  const resolved = await apiJson(`/api/kiosk/admin/sync-events/${conflictId}/resolve`, {
    method: "POST",
    headers: { Authorization: `Bearer ${ownerToken}` },
    body: JSON.stringify({ note: "Reviewed tablet conflict safely." }),
  });
  assert.equal(resolved.status, 200);

  const fixedAtt = await apiJson(`/api/attendance/${mem3Att!._id.toString()}/correct`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${ownerToken}` },
    body: JSON.stringify({
      status: "CHECKED_OUT",
      reason: "Member left early without scanning check-out.",
    }),
  });
  assert.equal(fixedAtt.status, 200);
  assert.equal(fixedAtt.body.data.attendance.status, "CHECKED_OUT");
});
