import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { promisify } from "node:util";
import test, { beforeEach } from "node:test";

const pbkdf2Async = promisify(crypto.pbkdf2);

// Minimal browser globals for Node verification of Dexie + Web Crypto + kioskService.
const windowMock = {
  setTimeout: globalThis.setTimeout.bind(globalThis),
  clearTimeout: globalThis.clearTimeout.bind(globalThis),
};
Object.defineProperty(globalThis, "window", {
  value: windowMock,
  configurable: true,
  writable: true,
});
const mockNav = { onLine: false };
Object.defineProperty(globalThis, "navigator", {
  value: mockNav,
  configurable: true,
  writable: true,
});

const { kioskDb } = await import("../src/lib/kioskDb.ts");
const { todayDateKeyIST } = await import("../src/lib/format.ts");
const {
  flushKioskSyncQueue,
  getKioskSyncSummary,
  recordLocalAttendanceEvent,
  searchKioskDirectory,
  verifyKioskMemberPin,
} = await import("../src/lib/kioskService.ts");

async function buildVerifier(pin: string) {
  const salt = crypto.randomBytes(16);
  const derived = await pbkdf2Async(pin, salt, 100_000, 32, "sha256");
  return {
    saltHex: salt.toString("hex"),
    hashHex: derived.toString("hex"),
    iterations: 100_000,
  };
}

beforeEach(async () => {
  mockNav.onLine = false;
  await kioskDb.transaction(
    "rw",
    kioskDb.config,
    kioskDb.members,
    kioskDb.events,
    kioskDb.pinAttempts,
    async () => {
      await kioskDb.config.clear();
      await kioskDb.members.clear();
      await kioskDb.events.clear();
      await kioskDb.pinAttempts.clear();
    },
  );
});

test("1. Offline PIN verification uses Web Crypto PBKDF2, masks search & locks after 5 wrong attempts", async () => {
  const verifier = await buildVerifier("518293");
  const phoneHash = crypto.createHash("sha256").update("+919800112233").digest("hex");

  await kioskDb.config.put({
    key: "device",
    deviceCode: "KSK-TEST01",
    name: "Test Tablet",
    deviceCredential: "KSK-TEST01.secret123",
    revoked: false,
  });

  await kioskDb.members.put({
    id: "65f000000000000000000001",
    memberId: "WG-M-TEST01",
    fullName: "Riya Deshmukh",
    phoneHash,
    phoneLast4: "2233",
    phoneMasked: "••••••2233",
    membershipStatus: "ACTIVE",
    currentMembershipEndDateKey: "2027-01-01",
    hasPin: true,
    pinVerifier: verifier,
    todayAttendance: null,
  });

  // Search works offline by name, WG code, or exact phone
  const byPhone = await searchKioskDirectory("+919800112233");
  assert.equal(byPhone.length, 1);
  assert.equal(byPhone[0].phoneMasked, "••••••2233");

  // Correct PIN verifies offline cleanly
  const validRes = await verifyKioskMemberPin(byPhone[0], "518293");
  assert.equal(validRes.mode, "OFFLINE");

  // 5 wrong PINs trigger persistent IndexedDB lockout even for valid PIN afterward
  for (let i = 0; i < 5; i++) {
    await assert.rejects(() => verifyKioskMemberPin(byPhone[0], "000000"));
  }
  await assert.rejects(
    () => verifyKioskMemberPin(byPhone[0], "518293"),
    /Too many wrong PIN attempts/i,
  );
});

test("2. Offline check-in/check-out, failed sync retention, and automatic sync on internet return", async () => {
  const verifier = await buildVerifier("123456");
  const todayKey = todayDateKeyIST();

  await kioskDb.config.put({
    key: "device",
    deviceCode: "KSK-TEST02",
    name: "Test Tablet 2",
    deviceCredential: "KSK-TEST02.secret456",
    revoked: false,
  });

  const member = {
    id: "65f000000000000000000002",
    memberId: "WG-M-TEST02",
    fullName: "Arjun Nair",
    phoneHash: crypto.createHash("sha256").update("+919800114455").digest("hex"),
    phoneLast4: "4455",
    phoneMasked: "••••••4455",
    membershipStatus: "ACTIVE" as const,
    currentMembershipEndDateKey: "2027-01-01",
    hasPin: true,
    pinVerifier: verifier,
    todayAttendance: null,
  };
  await kioskDb.members.put(member);

  // Checkout before check-in rejected offline
  await assert.rejects(
    () => recordLocalAttendanceEvent(member, "CHECK_OUT"),
    /Cannot check out without an active check-in/i,
  );

  // Offline Check-In persists PENDING event & updates Dexie todayAttendance
  const checkInEvt = await recordLocalAttendanceEvent(member, "CHECK_IN");
  assert.equal(checkInEvt.syncStatus, "PENDING");
  assert.equal(checkInEvt.dateKey, todayKey);

  const afterInMember = (await kioskDb.members.get(member.id))!;
  assert.equal(afterInMember.todayAttendance?.status, "PRESENT");

  // Duplicate Check-In rejected offline
  await assert.rejects(
    () => recordLocalAttendanceEvent(afterInMember, "CHECK_IN"),
    /Already checked in today/i,
  );

  // Offline Check-Out persists second PENDING event
  const checkOutEvt = await recordLocalAttendanceEvent(afterInMember, "CHECK_OUT");
  assert.equal(checkOutEvt.syncStatus, "PENDING");

  const offlineSummary = await getKioskSyncSummary();
  assert.equal(offlineSummary.state, "OFFLINE");
  assert.equal(offlineSummary.pendingCount, 2);

  // Internet returns briefly, but backend request fails -> events are RETAINED as PENDING cleanly
  mockNav.onLine = true;
  (globalThis as any).fetch = async () => {
    throw new TypeError("Simulated connection drop");
  };

  await flushKioskSyncQueue();
  const afterFailedSync = await getKioskSyncSummary();
  assert.equal(afterFailedSync.pendingCount, 2);
  assert.equal(afterFailedSync.state, "SYNCING");

  // Connection genuinely succeeds -> chronological batch sent & events marked SYNCED cleanly
  const postedBatches: any[] = [];
  (globalThis as any).fetch = async (url: string, init?: RequestInit) => {
    if (url.endsWith("/api/kiosk/sync")) {
      const payload = JSON.parse(String(init?.body ?? "{}"));
      postedBatches.push(payload);
      return new Response(
        JSON.stringify({
          status: "ok",
          data: {
            results: payload.items.map((i: any) => ({
              eventId: i.eventId,
              outcome: "SYNCED",
              serverReceivedAt: new Date().toISOString(),
            })),
            lastSyncAt: new Date().toISOString(),
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    if (url.endsWith("/api/kiosk/directory")) {
      return new Response(
        JSON.stringify({
          status: "ok",
          data: {
            gym: {
              gymName: "Warrior Gym",
              timezone: "Asia/Kolkata",
              dateKey: todayKey,
              directoryRefreshedAt: new Date().toISOString(),
            },
            device: { deviceCode: "KSK-TEST02", name: "Test Tablet 2", location: "Main" },
            members: [afterInMember],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  await flushKioskSyncQueue();
  assert.equal(postedBatches.length, 1);
  assert.equal(postedBatches[0].items.length, 2);
  assert.equal(postedBatches[0].items[0].eventType, "CHECK_IN");
  assert.equal(postedBatches[0].items[1].eventType, "CHECK_OUT");

  const finalSummary = await getKioskSyncSummary();
  assert.equal(finalSummary.pendingCount, 0);
  assert.equal(finalSummary.state, "SYNCED");
});
