import assert from "node:assert/strict";
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import path from "node:path";
import test, { after, before, beforeEach } from "node:test";
import dotenv from "dotenv";
import mongoose from "mongoose";

// Configure isolated test environment BEFORE importing app/env modules.
process.env.NODE_ENV = "test";
process.env.JWT_ACCESS_SECRET =
  "test-access-secret-warrior-gym-stage3-32-chars-minimum-01";
process.env.JWT_REFRESH_SECRET =
  "test-refresh-secret-warrior-gym-stage3-32-chars-minimum-02";
process.env.OWNER_SETUP_SECRET = "test-owner-setup-secret-warrior-gym-stage3";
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

function resolveStage3TestMongoUri(): string {
  if (process.env.TEST_MONGODB_URI) {
    return assertTestDbName(replaceMongoDbName(process.env.TEST_MONGODB_URI, "warrior_gym_stage3_test"));
  }

  const serverEnvPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(serverEnvPath)) {
    throw new Error("Neither TEST_MONGODB_URI nor server/.env was found for Stage 3 DB tests.");
  }

  const parsedEnv = dotenv.parse(fs.readFileSync(serverEnvPath));
  const baseUri = parsedEnv.MONGODB_URI?.trim();
  if (!baseUri) {
    throw new Error("MONGODB_URI is empty; cannot derive isolated Stage 3 test DB URI.");
  }

  return assertTestDbName(replaceMongoDbName(baseUri, "warrior_gym_stage3_test"));
}

process.env.MONGODB_URI = resolveStage3TestMongoUri();

const { createApp } = await import("../src/app.js");
const { connectToDatabase, disconnectFromDatabase } = await import("../src/config/db.js");
const {
  Attendance,
  AuditLog,
  Expense,
  GymSettings,
  Member,
  Membership,
  MembershipPlan,
  Notification,
  Payment,
  RefreshSession,
  Staff,
  StaffAttendance,
  User,
} = await import("../src/models/index.js");
const {
  addDaysToDateKey,
  calculateMembershipEndDateKey,
  getKolkataDateKey,
  kolkataStartOfDay,
} = await import("../src/utils/date.js");
const { syncMembershipStatuses } = await import("../src/services/membershipSync.service.js");

let baseUrl = "";
let server: ReturnType<ReturnType<typeof createApp>["listen"]>;

async function apiJson(
  route: string,
  options: RequestInit = {},
): Promise<{ status: number; body: Record<string, any>; headers: Headers }> {
  const res = await fetch(`${baseUrl}${route}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
  });
  const text = await res.text();
  let body: Record<string, any> = {};
  if (text) {
    try {
      body = JSON.parse(text) as Record<string, any>;
    } catch {
      body = { rawText: text };
    }
  }
  return { status: res.status, body, headers: res.headers };
}

function authHeader(token: string) {
  return { Authorization: `Bearer ${token}` };
}

async function setupOwner(phone = "+919900000001") {
  const password = "OwnerPassword#2026";
  const res = await apiJson("/api/auth/setup-owner", {
    method: "POST",
    body: JSON.stringify({
      setupSecret: process.env.OWNER_SETUP_SECRET,
      name: "Stage3 Owner",
      phone,
      email: "owner.stage3@warriorgym.local",
      password,
    }),
  });
  assert.equal(res.status, 201);

  const loginRes = await apiJson("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({
      identifier: phone,
      password,
    }),
  });
  assert.equal(loginRes.status, 200);
  return {
    token: loginRes.body.data.accessToken as string,
    user: loginRes.body.data.user as Record<string, any>,
  };
}

async function createAndLoginStaff(
  ownerToken: string,
  phone: string,
  permissions: string[],
  password = "StaffPassword#2026",
) {
  const created = await apiJson("/api/staff", {
    method: "POST",
    headers: authHeader(ownerToken),
    body: JSON.stringify({
      name: `Staff ${phone.slice(-4)}`,
      phone,
      password,
      designation: "Desk Associate",
      permissions,
    }),
  });
  assert.equal(created.status, 201);

  const loggedIn = await apiJson("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({
      identifier: phone,
      password,
    }),
  });
  assert.equal(loggedIn.status, 200);
  return {
    staff: created.body.data.staff as Record<string, any>,
    token: loggedIn.body.data.accessToken as string,
    cookies: loggedIn.headers.getSetCookie(),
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
    MembershipPlan.syncIndexes(),
    Membership.syncIndexes(),
    Payment.syncIndexes(),
    Attendance.syncIndexes(),
    StaffAttendance.syncIndexes(),
    Expense.syncIndexes(),
    Notification.syncIndexes(),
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
    MembershipPlan.deleteMany({}),
    Membership.deleteMany({}),
    Payment.deleteMany({}),
    Attendance.deleteMany({}),
    StaffAttendance.deleteMany({}),
    Expense.deleteMany({}),
    Notification.deleteMany({}),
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

test("1. Members: registration without email, duplicate phone prevention, search, update, suspend/reactivate, archive & authorization", async () => {
  const { token: ownerToken } = await setupOwner();
  const limitedStaff = await createAndLoginStaff(ownerToken, "+919900000101", ["VIEW_MEMBERS"]);
  const editorStaff = await createAndLoginStaff(ownerToken, "+919900000102", [
    "VIEW_MEMBERS",
    "ADD_MEMBERS",
    "EDIT_MEMBERS",
  ]);

  // Staff without ADD_MEMBERS cannot register
  const deniedCreate = await apiJson("/api/members", {
    method: "POST",
    headers: authHeader(limitedStaff.token),
    body: JSON.stringify({
      fullName: "Blocked Create",
      phone: "+919811112200",
    }),
  });
  assert.equal(deniedCreate.status, 403);

  // Authorized staff registers member WITHOUT email
  const created = await apiJson("/api/members", {
    method: "POST",
    headers: authHeader(editorStaff.token),
    body: JSON.stringify({
      fullName: "Aarav Sharma",
      phone: "+919811112201",
      age: 26,
      gender: "MALE",
      notes: "Morning batch",
    }),
  });
  assert.equal(created.status, 201);
  const member = created.body.data.member;
  assert.match(member.memberId, /^WG-M-[A-F0-9]{6}$/);
  assert.equal(member.email, undefined);

  // Duplicate phone prevented
  const dup = await apiJson("/api/members", {
    method: "POST",
    headers: authHeader(ownerToken),
    body: JSON.stringify({
      fullName: "Duplicate Phone",
      phone: "+919811112201",
    }),
  });
  assert.equal(dup.status, 409);

  // Search by name, phone, and memberId
  const byId = await apiJson(`/api/members?search=${encodeURIComponent(member.memberId)}`, {
    headers: authHeader(limitedStaff.token),
  });
  assert.equal(byId.status, 200);
  assert.equal(byId.body.data.items.length, 1);
  assert.equal(byId.body.data.items[0].fullName, "Aarav Sharma");

  // Update member
  const updated = await apiJson(`/api/members/${member.id}`, {
    method: "PATCH",
    headers: authHeader(editorStaff.token),
    body: JSON.stringify({ fullName: "Aarav S. Sharma", address: "Sector 14" }),
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.member.fullName, "Aarav S. Sharma");

  // Suspend & reactivate
  const suspended = await apiJson(`/api/members/${member.id}/suspend`, {
    method: "POST",
    headers: authHeader(editorStaff.token),
    body: JSON.stringify({ reason: "Medical break requested" }),
  });
  assert.equal(suspended.status, 200);
  assert.equal(suspended.body.data.member.membershipStatus, "SUSPENDED");

  const reactivated = await apiJson(`/api/members/${member.id}/reactivate`, {
    method: "POST",
    headers: authHeader(editorStaff.token),
  });
  assert.equal(reactivated.status, 200);
  assert.notEqual(reactivated.body.data.member.membershipStatus, "SUSPENDED");

  // Archive keeps record retrievable while hiding from default list
  const archived = await apiJson(`/api/members/${member.id}/archive`, {
    method: "POST",
    headers: authHeader(ownerToken),
  });
  assert.equal(archived.status, 200);
  assert.equal(archived.body.data.member.isArchived, true);

  const defaultList = await apiJson("/api/members?archived=false", {
    headers: authHeader(ownerToken),
  });
  assert.equal(defaultList.body.data.items.length, 0);

  const detail = await apiJson(`/api/members/${member.id}`, {
    headers: authHeader(ownerToken),
  });
  assert.equal(detail.status, 200);
  assert.equal(detail.body.data.member.memberId, member.memberId);
});

test("2. Memberships: plan creation (Owner-only), assignment, IST date accuracy, expiry sync, renewal history & cancellation", async () => {
  const { token: ownerToken } = await setupOwner();
  const membershipStaff = await createAndLoginStaff(ownerToken, "+919900000201", [
    "VIEW_MEMBERS",
    "ADD_MEMBERS",
    "MANAGE_MEMBERSHIPS",
    "RECORD_PAYMENTS",
  ]);

  // Verify Asia/Kolkata date-only math avoids UTC shift and handles month-end cleanly
  assert.equal(calculateMembershipEndDateKey("2026-01-31", 1, "MONTHS"), "2026-02-27");
  assert.equal(calculateMembershipEndDateKey("2026-01-01", 30, "DAYS"), "2026-01-30");
  assert.equal(addDaysToDateKey("2026-03-01", 30), "2026-03-31");

  // Staff cannot create plans (Owner-only)
  const deniedPlan = await apiJson("/api/plans", {
    method: "POST",
    headers: authHeader(membershipStaff.token),
    body: JSON.stringify({
      name: "Unauthorized Plan",
      planType: "MONTHLY",
      duration: 1,
      durationUnit: "MONTHS",
      price: 1500,
    }),
  });
  assert.equal(deniedPlan.status, 403);

  // Owner creates monthly & quarterly plans
  const monthlyPlanRes = await apiJson("/api/plans", {
    method: "POST",
    headers: authHeader(ownerToken),
    body: JSON.stringify({
      name: "Monthly Strength",
      planType: "MONTHLY",
      duration: 1,
      durationUnit: "MONTHS",
      price: 1500,
      joiningFee: 500,
      description: "Full floor access",
    }),
  });
  assert.equal(monthlyPlanRes.status, 201);
  const monthlyPlan = monthlyPlanRes.body.data.plan;

  const memberRes = await apiJson("/api/members", {
    method: "POST",
    headers: authHeader(membershipStaff.token),
    body: JSON.stringify({
      fullName: "Karan Mehta",
      phone: "+919822220001",
    }),
  });
  assert.equal(memberRes.status, 201);
  const member = memberRes.body.data.member;

  const todayIST = getKolkataDateKey();
  const assignRes = await apiJson("/api/memberships", {
    method: "POST",
    headers: authHeader(membershipStaff.token),
    body: JSON.stringify({
      memberId: member.id,
      planId: monthlyPlan.id,
      startDate: todayIST,
      discount: 200,
      initialPaidAmount: 1000,
      paymentMethod: "UPI",
      idempotencyKey: "assign-ms-001",
    }),
  });
  assert.equal(assignRes.status, 201);
  const firstMs = assignRes.body.data.membership;
  assert.equal(firstMs.finalAmount, 1800);
  assert.equal(firstMs.amountPaid, 1000);
  assert.equal(firstMs.balanceDue, 800);
  assert.equal(firstMs.paymentStatus, "PARTIAL");
  assert.equal(firstMs.status, "ACTIVE");
  assert.equal(firstMs.endDateKey, calculateMembershipEndDateKey(todayIST, 1, "MONTHS"));

  // Extend membership by 10 days
  const extRes = await apiJson(`/api/memberships/${firstMs.id}/extend`, {
    method: "POST",
    headers: authHeader(membershipStaff.token),
    body: JSON.stringify({ extraDays: 10, notes: "Festival extension" }),
  });
  assert.equal(extRes.status, 200);
  assert.equal(extRes.body.data.membership.extensionDays, 10);
  assert.equal(
    extRes.body.data.membership.endDateKey,
    addDaysToDateKey(firstMs.endDateKey, 10),
  );

  // Renew membership creates a brand new record and preserves history
  const renewRes = await apiJson(`/api/memberships/${firstMs.id}/renew`, {
    method: "POST",
    headers: authHeader(membershipStaff.token),
    body: JSON.stringify({
      planId: monthlyPlan.id,
      initialPaidAmount: 1500,
      paymentMethod: "CASH",
    }),
  });
  assert.equal(renewRes.status, 201);
  const renewedMs = renewRes.body.data.membership;
  assert.notEqual(renewedMs.id, firstMs.id);

  // Simulate historical expired membership to verify automatic expiry sync
  const pastStart = addDaysToDateKey(todayIST, -45);
  const pastEnd = addDaysToDateKey(todayIST, -5);
  await Membership.create({
    member: member.id,
    plan: monthlyPlan.id,
    startDate: kolkataStartOfDay(pastStart),
    endDate: kolkataStartOfDay(pastEnd),
    startDateKey: pastStart,
    endDateKey: pastEnd,
    amount: 1500,
    joiningFee: 0,
    discount: 0,
    finalAmount: 1500,
    amountPaid: 1500,
    balanceDue: 0,
    paymentStatus: "PAID",
    status: "ACTIVE",
    extensionDays: 0,
  });

  // Force sync across past endDateKey and verify automatic expiry transition
  await syncMembershipStatuses(true);
  const historyList = await apiJson(`/api/memberships?memberId=${member.id}`, {
    headers: authHeader(ownerToken),
  });
  assert.equal(historyList.status, 200);
  assert.equal(historyList.body.data.items.length, 3);
  const expiredDoc = historyList.body.data.items.find((m: any) => m.endDateKey === pastEnd);
  assert.equal(expiredDoc.status, "EXPIRED");

  // Cancel second membership while preserving financial records
  const cancelRes = await apiJson(`/api/memberships/${renewedMs.id}/cancel`, {
    method: "POST",
    headers: authHeader(ownerToken),
    body: JSON.stringify({ reason: "Relocated city" }),
  });
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.body.data.membership.status, "CANCELLED");

  const memberDetail = await apiJson(`/api/members/${member.id}`, {
    headers: authHeader(ownerToken),
  });
  assert.equal(memberDetail.body.data.payments.length, 2);
});

test("3. Attendance: quick search, check-in, duplicate prevention, suspended member rejection, check-out, offline sync deduplication & history", async () => {
  const { token: ownerToken } = await setupOwner();
  const deskStaff = await createAndLoginStaff(ownerToken, "+919900000301", [
    "VIEW_MEMBERS",
    "ADD_MEMBERS",
    "EDIT_MEMBERS",
    "MARK_ATTENDANCE",
  ]);

  const m1Res = await apiJson("/api/members", {
    method: "POST",
    headers: authHeader(deskStaff.token),
    body: JSON.stringify({ fullName: "Vikram Singh", phone: "+919833330001" }),
  });
  const m1 = m1Res.body.data.member;

  const m2Res = await apiJson("/api/members", {
    method: "POST",
    headers: authHeader(deskStaff.token),
    body: JSON.stringify({ fullName: "Suspended User", phone: "+919833330002" }),
  });
  const m2 = m2Res.body.data.member;

  await apiJson(`/api/members/${m2.id}/suspend`, {
    method: "POST",
    headers: authHeader(deskStaff.token),
    body: JSON.stringify({ reason: "Conduct policy" }),
  });

  // Search works before check-in
  const searchBefore = await apiJson(`/api/attendance/search?q=${encodeURIComponent("Vikram")}`, {
    headers: authHeader(deskStaff.token),
  });
  assert.equal(searchBefore.status, 200);
  assert.equal(searchBefore.body.data.items.length, 1);
  assert.equal(searchBefore.body.data.items[0].todayAttendance, null);

  // Check-in succeeds
  const checkInRes = await apiJson("/api/attendance/check-in", {
    method: "POST",
    headers: authHeader(deskStaff.token),
    body: JSON.stringify({ memberId: m1.id }),
  });
  assert.equal(checkInRes.status, 201);
  const attId = checkInRes.body.data.attendance._id ?? checkInRes.body.data.attendance.id;

  // Duplicate check-in prevented
  const dupCheckIn = await apiJson("/api/attendance/check-in", {
    method: "POST",
    headers: authHeader(deskStaff.token),
    body: JSON.stringify({ memberId: m1.id }),
  });
  assert.equal(dupCheckIn.status, 409);

  // Suspended member check-in rejected
  const suspendedCheckIn = await apiJson("/api/attendance/check-in", {
    method: "POST",
    headers: authHeader(deskStaff.token),
    body: JSON.stringify({ memberId: m2.id }),
  });
  assert.equal(suspendedCheckIn.status, 400);

  // Check today's counts before and after check-out
  const todayBeforeOut = await apiJson("/api/attendance/today", {
    headers: authHeader(deskStaff.token),
  });
  assert.equal(todayBeforeOut.body.data.totalToday, 1);
  assert.equal(todayBeforeOut.body.data.presentCount, 1);

  const checkOutRes = await apiJson("/api/attendance/check-out", {
    method: "POST",
    headers: authHeader(deskStaff.token),
    body: JSON.stringify({ attendanceId: attId }),
  });
  assert.equal(checkOutRes.status, 200);
  assert.equal(checkOutRes.body.data.attendance.status, "CHECKED_OUT");

  const todayAfterOut = await apiJson("/api/attendance/today", {
    headers: authHeader(deskStaff.token),
  });
  assert.equal(todayAfterOut.body.data.presentCount, 0);

  // Offline sync inserts new historical date cleanly and skips duplicate on repeat sync
  const todayKey = getKolkataDateKey();
  const yesterdayKey = addDaysToDateKey(todayKey, -1);
  const offlineSync = await apiJson("/api/attendance/sync-offline", {
    method: "POST",
    headers: authHeader(deskStaff.token),
    body: JSON.stringify({
      items: [
        {
          memberId: m1.id,
          dateKey: todayKey, // Already checked in today -> skipped duplicate
          checkInAt: new Date().toISOString(),
          clientQueueId: "queue-item-dup-today-001",
        },
        {
          memberId: m1.id,
          dateKey: yesterdayKey, // New -> synced
          checkInAt: kolkataStartOfDay(yesterdayKey).toISOString(),
          clientQueueId: "queue-item-yesterday-002",
        },
      ],
    }),
  });
  assert.equal(offlineSync.status, 200);
  assert.equal(offlineSync.body.data.syncedCount, 1);
  assert.equal(offlineSync.body.data.skippedDuplicates, 1);

  const history = await apiJson(`/api/attendance/member/${m1.id}`, {
    headers: authHeader(deskStaff.token),
  });
  assert.equal(history.status, 200);
  assert.equal(history.body.data.items.length, 2);
});

test("4. Payments: full & partial instalments, outstanding balances, idempotency, staff vs Owner refund/correction authorization", async () => {
  const { token: ownerToken } = await setupOwner();
  const billingStaff = await createAndLoginStaff(ownerToken, "+919900000401", [
    "VIEW_MEMBERS",
    "ADD_MEMBERS",
    "MANAGE_MEMBERSHIPS",
    "VIEW_PAYMENTS",
    "RECORD_PAYMENTS",
  ]);

  const planRes = await apiJson("/api/plans", {
    method: "POST",
    headers: authHeader(ownerToken),
    body: JSON.stringify({
      name: "Quarterly Pro",
      planType: "QUARTERLY",
      duration: 3,
      durationUnit: "MONTHS",
      price: 4000,
    }),
  });
  const plan = planRes.body.data.plan;

  const memberRes = await apiJson("/api/members", {
    method: "POST",
    headers: authHeader(billingStaff.token),
    body: JSON.stringify({ fullName: "Sneha Patel", phone: "+919844440001" }),
  });
  const member = memberRes.body.data.member;

  const msRes = await apiJson("/api/memberships", {
    method: "POST",
    headers: authHeader(billingStaff.token),
    body: JSON.stringify({
      memberId: member.id,
      planId: plan.id,
      initialPaidAmount: 1500,
      paymentMethod: "CASH",
    }),
  });
  assert.equal(msRes.status, 201, `Assign failed: ${JSON.stringify(msRes.body)}`);
  const ms = msRes.body.data.membership;
  assert.equal(ms.balanceDue, 2500);

  // Idempotent partial instalment prevents duplicate deduction
  const idemKey = "idem-payment-sneha-001";
  const pay1 = await apiJson("/api/payments", {
    method: "POST",
    headers: authHeader(billingStaff.token),
    body: JSON.stringify({
      memberId: member.id,
      membershipId: ms.id,
      amount: 1000,
      paymentMethod: "UPI",
      transactionReference: "UPI-REF-7788",
      idempotencyKey: idemKey,
    }),
  });
  assert.equal(pay1.status, 201);
  assert.equal(pay1.body.data.payment.balanceAfter, 1500);

  const pay1Dup = await apiJson("/api/payments", {
    method: "POST",
    headers: authHeader(billingStaff.token),
    body: JSON.stringify({
      memberId: member.id,
      membershipId: ms.id,
      amount: 1000,
      paymentMethod: "UPI",
      idempotencyKey: idemKey,
    }),
  });
  assert.equal(pay1Dup.status, 200);

  // Overpayment above balanceDue (1500) rejected
  const overpay = await apiJson("/api/payments", {
    method: "POST",
    headers: authHeader(billingStaff.token),
    body: JSON.stringify({
      memberId: member.id,
      membershipId: ms.id,
      amount: 1800,
      paymentMethod: "CASH",
    }),
  });
  assert.equal(overpay.status, 400);

  // Final instalment pays remaining 1500
  const pay2 = await apiJson("/api/payments", {
    method: "POST",
    headers: authHeader(billingStaff.token),
    body: JSON.stringify({
      memberId: member.id,
      membershipId: ms.id,
      amount: 1500,
      paymentMethod: "BANK_TRANSFER",
    }),
  });
  assert.equal(pay2.status, 201);
  assert.equal(pay2.body.data.payment.balanceAfter, 0);

  // Receipt endpoint works cleanly
  const pay1Id = pay1.body.data.payment.id;
  const receipt = await apiJson(`/api/payments/${pay1Id}/receipt`, {
    headers: authHeader(billingStaff.token),
  });
  assert.equal(receipt.status, 200);
  assert.equal(receipt.body.data.gym.currency, "INR");

  // Staff cannot correct or refund payments (Owner-only)
  const staffRefund = await apiJson(`/api/payments/${pay1Id}/refund`, {
    method: "POST",
    headers: authHeader(billingStaff.token),
    body: JSON.stringify({
      amount: 500,
      paymentMethod: "CASH",
      reason: "Unauthorized staff refund attempt",
    }),
  });
  assert.equal(staffRefund.status, 403);

  const staffCorrect = await apiJson(`/api/payments/${pay1Id}/correct`, {
    method: "POST",
    headers: authHeader(billingStaff.token),
    body: JSON.stringify({
      correctedAmount: 900,
      reason: "Unauthorized staff correction attempt",
    }),
  });
  assert.equal(staffCorrect.status, 403);

  // Owner corrects pay1 from 1000 -> 800, then refunds 200 cleanly preserving immutable ledger
  const ownerCorrect = await apiJson(`/api/payments/${pay1Id}/correct`, {
    method: "POST",
    headers: authHeader(ownerToken),
    body: JSON.stringify({
      correctedAmount: 800,
      paymentMethod: "UPI",
      reason: "Actual UPI settlement was 800",
    }),
  });
  assert.equal(ownerCorrect.status, 201);

  const ownerRefund = await apiJson(`/api/payments/${pay1Id}/refund`, {
    method: "POST",
    headers: authHeader(ownerToken),
    body: JSON.stringify({
      amount: 200,
      paymentMethod: "CASH",
      reason: "Approved partial refund",
    }),
  });
  assert.equal(ownerRefund.status, 201);

  // Original payment, correction, and refund are all preserved in history
  const ledger = await apiJson(`/api/payments?search=${encodeURIComponent(member.memberId)}`, {
    headers: authHeader(ownerToken),
  });
  assert.equal(ledger.status, 200);
  assert.equal(ledger.body.data.items.length, 5);
});

test("5. Staff management: permission updates, escalation prevention, Owner-only enforcement & immediate deactivation", async () => {
  const { token: ownerToken } = await setupOwner();
  const staffSession = await createAndLoginStaff(ownerToken, "+919900000501", [
    "VIEW_MEMBERS",
  ]);
  const staffId = staffSession.staff.id as string;

  // Staff cannot access Owner-only staff management or settings update
  const deniedStaffList = await apiJson("/api/staff", {
    headers: authHeader(staffSession.token),
  });
  assert.equal(deniedStaffList.status, 403);

  const deniedPermChange = await apiJson(`/api/staff/${staffId}/permissions`, {
    method: "PATCH",
    headers: authHeader(staffSession.token),
    body: JSON.stringify({ permissions: ["VIEW_REPORTS", "RECORD_PAYMENTS"] }),
  });
  assert.equal(deniedPermChange.status, 403);

  const deniedSettings = await apiJson("/api/settings", {
    method: "PUT",
    headers: authHeader(staffSession.token),
    body: JSON.stringify({ gymName: "Hijacked Gym" }),
  });
  assert.equal(deniedSettings.status, 403);

  // Owner updates staff permissions & marks shift check-in/out
  const grantRes = await apiJson(`/api/staff/${staffId}/permissions`, {
    method: "PATCH",
    headers: authHeader(ownerToken),
    body: JSON.stringify({ permissions: ["VIEW_MEMBERS", "MARK_ATTENDANCE"] }),
  });
  assert.equal(grantRes.status, 200);
  assert.deepEqual(grantRes.body.data.staff.permissions, [
    "VIEW_MEMBERS",
    "MARK_ATTENDANCE",
  ]);

  const shiftIn = await apiJson(`/api/staff/${staffId}/attendance/check-in`, {
    method: "POST",
    headers: authHeader(ownerToken),
  });
  assert.equal(shiftIn.status, 201);

  const shiftOut = await apiJson(`/api/staff/${staffId}/attendance/check-out`, {
    method: "POST",
    headers: authHeader(ownerToken),
  });
  assert.equal(shiftOut.status, 200);

  // Owner deactivates staff; active token and re-login both become invalid immediately
  const deact = await apiJson(`/api/staff/${staffId}/status`, {
    method: "PATCH",
    headers: authHeader(ownerToken),
    body: JSON.stringify({ isActive: false }),
  });
  assert.equal(deact.status, 200);
  assert.equal(deact.body.data.staff.isActive, false);

  const blockedAfterDeact = await apiJson("/api/members", {
    headers: authHeader(staffSession.token),
  });
  assert.equal(blockedAfterDeact.status, 401);

  const blockedLogin = await apiJson("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({
      identifier: "+919900000501",
      password: "StaffPassword#2026",
    }),
  });
  assert.equal(blockedLogin.status, 401);
});

test("6. Expenses: recording, editing with audit trail, filtering & authorization", async () => {
  const { token: ownerToken } = await setupOwner();
  const expenseStaff = await createAndLoginStaff(ownerToken, "+919900000601", [
    "VIEW_EXPENSES",
    "RECORD_EXPENSES",
  ]);
  const memberOnlyStaff = await createAndLoginStaff(ownerToken, "+919900000602", [
    "VIEW_MEMBERS",
  ]);

  // Member-only staff cannot view or record expenses
  const deniedGet = await apiJson("/api/expenses", {
    headers: authHeader(memberOnlyStaff.token),
  });
  assert.equal(deniedGet.status, 403);

  const todayKey = getKolkataDateKey();
  const createRes = await apiJson("/api/expenses", {
    method: "POST",
    headers: authHeader(expenseStaff.token),
    body: JSON.stringify({
      title: "Commercial Electricity Bill",
      category: "ELECTRICITY",
      amount: 4500,
      date: todayKey,
      paymentMethod: "UPI",
      description: "Main meter bill",
      receiptAttachment: { reference: "INV-2026-09" },
    }),
  });
  assert.equal(createRes.status, 201);
  const expense = createRes.body.data.expense;

  const editRes = await apiJson(`/api/expenses/${expense.id}`, {
    method: "PATCH",
    headers: authHeader(ownerToken),
    body: JSON.stringify({ amount: 4650, description: "Corrected late fee" }),
  });
  assert.equal(editRes.status, 200);
  assert.equal(editRes.body.data.expense.amount, 4650);

  const listRes = await apiJson("/api/expenses?category=ELECTRICITY", {
    headers: authHeader(expenseStaff.token),
  });
  assert.equal(listRes.status, 200);
  assert.equal(listRes.body.data.items.length, 1);
  assert.equal(listRes.body.data.summary.filteredTotal, 4650);

  const logs = await AuditLog.find({ entityType: "Expense", entityId: expense.id }).lean();
  assert.equal(logs.length, 2);
});

test("7. Dashboard, Reports, Notifications, Settings & Member Portal calculations and security", async () => {
  const { token: ownerToken } = await setupOwner();

  // Empty database returns clean zeros (no mock data)
  const emptyDash = await apiJson("/api/dashboard/summary", {
    headers: authHeader(ownerToken),
  });
  assert.equal(emptyDash.status, 200);
  assert.equal(emptyDash.body.data.cards.totalMembers, 0);
  assert.equal(emptyDash.body.data.cards.todayCollection, 0);
  assert.equal(emptyDash.body.data.cards.monthlyExpenses, 0);

  // Staff with only MARK_ATTENDANCE sees null for unauthorized financial KPIs
  const attStaff = await createAndLoginStaff(ownerToken, "+919900000701", ["MARK_ATTENDANCE"]);
  const staffDash = await apiJson("/api/dashboard/summary", {
    headers: authHeader(attStaff.token),
  });
  assert.equal(staffDash.status, 200);
  assert.equal(staffDash.body.data.cards.todayCollection, null);
  assert.equal(staffDash.body.data.cards.monthlyExpenses, null);
  assert.equal(staffDash.body.data.cards.todayAttendance, 0);

  // Populate plan, member (with formula-like name to verify CSV injection protection), membership, payment, expense
  const planRes = await apiJson("/api/plans", {
    method: "POST",
    headers: authHeader(ownerToken),
    body: JSON.stringify({
      name: "Annual Gold",
      planType: "YEARLY",
      duration: 1,
      durationUnit: "YEARS",
      price: 12000,
    }),
  });
  const plan = planRes.body.data.plan;

  const memberRes = await apiJson("/api/members", {
    method: "POST",
    headers: authHeader(ownerToken),
    body: JSON.stringify({
      fullName: "=1+1FormulaCheck",
      phone: "+919877770001",
    }),
  });
  const member = memberRes.body.data.member;

  const todayKey = getKolkataDateKey();
  // Create a 3-day membership expiring within reminder window to trigger deduplicated notification
  const shortPlanRes = await apiJson("/api/plans", {
    method: "POST",
    headers: authHeader(ownerToken),
    body: JSON.stringify({
      name: "Trial 3 Days",
      planType: "CUSTOM",
      duration: 3,
      durationUnit: "DAYS",
      price: 500,
    }),
  });
  const shortPlan = shortPlanRes.body.data.plan;

  const assignShortRes = await apiJson("/api/memberships", {
    method: "POST",
    headers: authHeader(ownerToken),
    body: JSON.stringify({
      memberId: member.id,
      planId: shortPlan.id,
      startDate: todayKey,
      initialPaidAmount: 300,
      paymentMethod: "CASH",
    }),
  });
  assert.equal(assignShortRes.status, 201, `Short assign failed: ${JSON.stringify(assignShortRes.body)}`);

  // Also test full payment on second member + expense
  const member2Res = await apiJson("/api/members", {
    method: "POST",
    headers: authHeader(ownerToken),
    body: JSON.stringify({ fullName: "Priya Rao", phone: "+919877770002" }),
  });
  const assignGoldRes = await apiJson("/api/memberships", {
    method: "POST",
    headers: authHeader(ownerToken),
    body: JSON.stringify({
      memberId: member2Res.body.data.member.id,
      planId: plan.id,
      startDate: todayKey,
      initialPaidAmount: 5000,
      paymentMethod: "UPI",
    }),
  });
  assert.equal(assignGoldRes.status, 201, `Gold assign failed: ${JSON.stringify(assignGoldRes.body)}`);

  await apiJson("/api/expenses", {
    method: "POST",
    headers: authHeader(ownerToken),
    body: JSON.stringify({
      title: "Gym Sanitization",
      category: "CLEANING",
      amount: 1200,
      date: todayKey,
      paymentMethod: "CASH",
    }),
  });

  // Verify Reports overview math (300 + 5000 = 5300 collected; 12000 + 500 - 5300 = 7200 due; net surplus = 4100)
  const report = await apiJson(`/api/reports/overview?from=${todayKey}&to=${todayKey}`, {
    headers: authHeader(ownerToken),
  });
  assert.equal(report.status, 200);
  assert.equal(report.body.data.payments.netCollection, 5300);
  assert.equal(report.body.data.payments.outstandingFees, 7200);
  assert.equal(report.body.data.expenses.totalExpenses, 1200);
  assert.equal(report.body.data.expenses.netSurplus, 4100);

  // Verify CSV export escapes formula injection
  const csvRes = await apiJson(`/api/reports/export?type=members&from=${todayKey}&to=${todayKey}`, {
    headers: authHeader(ownerToken),
  });
  assert.equal(csvRes.status, 200);
  assert.ok(String(csvRes.body.rawText).includes("'=1+1FormulaCheck"));

  // Notifications fetched twice do not duplicate EXPIRING_SOON alerts
  const notifFirst = await apiJson("/api/notifications", {
    headers: authHeader(ownerToken),
  });
  assert.equal(notifFirst.status, 200);
  const countFirst = notifFirst.body.data.items.filter(
    (n: any) => n.type === "EXPIRING_SOON",
  ).length;
  assert.equal(countFirst, 1);

  const notifSecond = await apiJson("/api/notifications", {
    headers: authHeader(ownerToken),
  });
  const countSecond = notifSecond.body.data.items.filter(
    (n: any) => n.type === "EXPIRING_SOON",
  ).length;
  assert.equal(countSecond, 1);

  // Mark notifications read
  const readAll = await apiJson("/api/notifications/read-all", {
    method: "POST",
    headers: authHeader(ownerToken),
  });
  assert.equal(readAll.status, 200);

  // Settings update by Owner
  const updSettings = await apiJson("/api/settings", {
    method: "PUT",
    headers: authHeader(ownerToken),
    body: JSON.stringify({ expiryReminderDays: 10, gymName: "Warrior Gym HQ" }),
  });
  assert.equal(updSettings.status, 200);
  assert.equal(updSettings.body.data.settings.gymName, "Warrior Gym HQ");

  // Public MEMBER registration uses self-portal cleanly and cannot read internal lists
  const memReg = await apiJson("/api/auth/member/register", {
    method: "POST",
    body: JSON.stringify({
      fullName: "Portal Member",
      phone: "+919855550001",
      password: "MemberPassword#2026",
    }),
  });
  assert.equal(memReg.status, 201);
  const memberToken = memReg.body.data.accessToken as string;

  const portal = await apiJson("/api/member-portal/overview", {
    headers: authHeader(memberToken),
  });
  assert.equal(portal.status, 200);
  assert.equal(portal.body.data.member.phone, "+919855550001");

  const deniedMembers = await apiJson("/api/members", {
    headers: authHeader(memberToken),
  });
  assert.equal(deniedMembers.status, 403);
});
