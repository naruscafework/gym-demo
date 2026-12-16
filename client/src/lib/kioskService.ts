import { clientEnv } from "@/config/env";
import { todayDateKeyIST } from "@/lib/format";
import { sha256HexClient, verifyMemberPinOffline } from "@/lib/kioskCrypto";
import {
  kioskDb,
  type KioskAttendanceEventRecord,
  type KioskCachedMember,
  type KioskDeviceConfig,
  type KioskLocalEventType,
} from "@/lib/kioskDb";

export type KioskSyncStateLabel = "OFFLINE" | "SYNCING" | "SYNCED" | "SYNC_ISSUE";

const KIOSK_PIN_MAX_ATTEMPTS = 5;
const KIOSK_PIN_LOCK_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 12_000;

export class KioskRequestError extends Error {
  readonly statusCode: number;
  readonly code?: string;

  constructor(message: string, statusCode: number, code?: string) {
    super(message);
    this.name = "KioskRequestError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

function makeUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `ksk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function kioskFetch<T>(
  path: string,
  init: RequestInit = {},
  credential?: string,
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const headers = new Headers(init.headers);
    headers.set("Accept", "application/json");
    if (init.body && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    if (credential) {
      // Uses dedicated `Kiosk` scheme; NEVER attaches User cookies or Bearer tokens.
      headers.set("Authorization", `Kiosk ${credential}`);
    }

    const res = await fetch(`${clientEnv.apiBaseUrl}${path}`, {
      ...init,
      headers,
      credentials: "omit",
      signal: controller.signal,
    });

    const isJson = res.headers.get("content-type")?.includes("application/json");
    const body = isJson ? await res.json() : null;

    if (!res.ok) {
      throw new KioskRequestError(
        body?.message || `Kiosk request failed (${res.status})`,
        res.status,
        body?.code,
      );
    }

    return body.data as T;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function registerKioskServiceWorker(): Promise<void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return;
  }
  try {
    await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  } catch {
    // Non-fatal in unsupported dev environments.
  }
}

export async function requestBackgroundSync(): Promise<void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return;
  }
  try {
    const registration = await navigator.serviceWorker.ready;
    const syncReg = registration as ServiceWorkerRegistration & {
      sync?: { register: (tag: string) => Promise<void> };
    };
    if (syncReg.sync) {
      await syncReg.sync.register("warrior-gym-kiosk-sync");
    }
  } catch {
    // Background Sync is optional; main-thread multi-trigger sync handles retries.
  }
}

export async function getKioskDeviceConfig(): Promise<KioskDeviceConfig | undefined> {
  return kioskDb.config.get("device");
}

export async function activateKioskTablet(
  deviceCode: string,
  activationCode: string,
): Promise<KioskDeviceConfig> {
  const res = await kioskFetch<{
    device: {
      id: string;
      deviceCode: string;
      name: string;
      location: string;
      activatedAt: string;
    };
    deviceCredential: string;
  }>("/api/kiosk/activate", {
    method: "POST",
    body: JSON.stringify({
      deviceCode: deviceCode.trim().toUpperCase(),
      activationCode: activationCode.trim().toUpperCase(),
    }),
  });

  const config: KioskDeviceConfig = {
    key: "device",
    deviceCode: res.device.deviceCode,
    name: res.device.name,
    location: res.device.location,
    deviceCredential: res.deviceCredential,
    revoked: false,
  };

  await kioskDb.transaction("rw", kioskDb.config, async () => {
    await kioskDb.config.put(config);
    await kioskDb.config.put({
      key: "meta",
      apiBaseUrl: clientEnv.apiBaseUrl,
    });
  });

  await refreshKioskDirectory();
  return (await kioskDb.config.get("device"))!;
}

export async function unpairKioskTabletLocally(): Promise<void> {
  await kioskDb.transaction("rw", kioskDb.config, kioskDb.members, kioskDb.pinAttempts, async () => {
    await kioskDb.config.clear();
    await kioskDb.members.clear();
    await kioskDb.pinAttempts.clear();
  });
}

function applyPendingEventsToMembers(
  serverMembers: KioskCachedMember[],
  pendingEvents: KioskAttendanceEventRecord[],
  todayKey: string,
): KioskCachedMember[] {
  const eventsByMember = new Map<string, KioskAttendanceEventRecord[]>();
  for (const evt of pendingEvents) {
    if (evt.dateKey !== todayKey) continue;
    const list = eventsByMember.get(evt.memberId) ?? [];
    list.push(evt);
    eventsByMember.set(evt.memberId, list);
  }

  return serverMembers.map((member) => {
    const localEvts = eventsByMember.get(member.id);
    if (!localEvts || localEvts.length === 0) {
      return member;
    }

    const ordered = [...localEvts].sort(
      (a, b) => new Date(a.deviceTimestamp).getTime() - new Date(b.deviceTimestamp).getTime(),
    );
    let nextAttendance = member.todayAttendance;
    for (const evt of ordered) {
      if (evt.eventType === "CHECK_IN") {
        nextAttendance = {
          dateKey: evt.dateKey,
          status: "PRESENT",
          checkInAt: evt.deviceTimestamp,
        };
      } else if (evt.eventType === "CHECK_OUT" && nextAttendance) {
        nextAttendance = {
          ...nextAttendance,
          status: "CHECKED_OUT",
          checkOutAt: evt.deviceTimestamp,
        };
      }
    }
    return { ...member, todayAttendance: nextAttendance };
  });
}

export async function refreshKioskDirectory(): Promise<void> {
  const deviceCfg = await kioskDb.config.get("device");
  if (!deviceCfg?.deviceCredential) return;

  try {
    const data = await kioskFetch<{
      gym: {
        gymName: string;
        timezone: string;
        dateKey: string;
        directoryRefreshedAt: string;
      };
      device: { deviceCode: string; name: string; location: string };
      members: KioskCachedMember[];
    }>("/api/kiosk/directory", { method: "GET" }, deviceCfg.deviceCredential);

    const pendingEvents = await kioskDb.events
      .where("syncStatus")
      .equals("PENDING")
      .toArray();
    const mergedMembers = applyPendingEventsToMembers(
      data.members,
      pendingEvents,
      data.gym.dateKey,
    );

    await kioskDb.transaction("rw", kioskDb.members, kioskDb.config, async () => {
      await kioskDb.members.clear();
      await kioskDb.members.bulkPut(mergedMembers);
      await kioskDb.config.put({
        ...deviceCfg,
        name: data.device.name,
        location: data.device.location,
        gymName: data.gym.gymName,
        revoked: false,
        directoryUpdatedAt: data.gym.directoryRefreshedAt,
      });
      await kioskDb.config.put({
        key: "meta",
        apiBaseUrl: clientEnv.apiBaseUrl,
      });
    });
  } catch (err: unknown) {
    if (err instanceof KioskRequestError && err.code === "KIOSK_DEVICE_REVOKED") {
      await kioskDb.config.put({ ...deviceCfg, revoked: true });
    }
    throw err;
  }
}

export async function searchKioskDirectory(query: string): Promise<KioskCachedMember[]> {
  const trimmed = query.trim();
  const all = await kioskDb.members.toArray();
  if (!trimmed) {
    return all.slice(0, 12);
  }

  const lower = trimmed.toLowerCase();
  const digitsOnly = trimmed.replace(/[^\d+]/g, "");
  const fullPhoneHash = digitsOnly.length >= 10 ? await sha256HexClient(digitsOnly) : "";
  const isLast4 = /^\d{4}$/.test(digitsOnly);

  return all
    .filter((m) => {
      if (m.fullName.toLowerCase().includes(lower)) return true;
      if (m.memberId.toLowerCase().includes(lower)) return true;
      if (fullPhoneHash && m.phoneHash === fullPhoneHash) return true;
      if (isLast4 && m.phoneLast4 === digitsOnly) return true;
      return false;
    })
    .slice(0, 15);
}

export async function verifyKioskMemberPin(
  member: KioskCachedMember,
  pin: string,
): Promise<{ mode: "ONLINE" | "OFFLINE" }> {
  const attemptRecord = await kioskDb.pinAttempts.get(member.id);
  const now = Date.now();
  if (attemptRecord && attemptRecord.lockedUntilMs > now) {
    const remainingSec = Math.ceil((attemptRecord.lockedUntilMs - now) / 1000);
    throw new Error(`Too many wrong PIN attempts. Wait ${remainingSec}s before trying again.`);
  }

  const deviceCfg = await kioskDb.config.get("device");
  if (!deviceCfg?.deviceCredential) {
    throw new Error("Kiosk tablet is not activated.");
  }

  // Prefer live server PIN verification when online so immediate server revocations apply cleanly.
  if (navigator.onLine) {
    try {
      await kioskFetch<{ verified: boolean }>(
        "/api/kiosk/verify-pin",
        {
          method: "POST",
          body: JSON.stringify({ memberId: member.id, pin }),
        },
        deviceCfg.deviceCredential,
      );
      await kioskDb.pinAttempts.delete(member.id);
      return { mode: "ONLINE" };
    } catch (err: unknown) {
      if (err instanceof KioskRequestError) {
        if (err.statusCode === 429) {
          await kioskDb.pinAttempts.put({
            memberId: member.id,
            failedCount: KIOSK_PIN_MAX_ATTEMPTS,
            lockedUntilMs: now + KIOSK_PIN_LOCK_MS,
          });
        } else if (err.statusCode === 401) {
          const nextFails = (attemptRecord?.failedCount ?? 0) + 1;
          await kioskDb.pinAttempts.put({
            memberId: member.id,
            failedCount: nextFails,
            lockedUntilMs: nextFails >= KIOSK_PIN_MAX_ATTEMPTS ? now + KIOSK_PIN_LOCK_MS : 0,
          });
        }
        throw new Error(err.message);
      }
      // Network failure falls back cleanly to offline cryptographic PIN verification below.
    }
  }

  // Offline PBKDF2-SHA256 verification against salted cached verifier.
  const ok = await verifyMemberPinOffline(pin, member.pinVerifier);
  if (!ok) {
    const nextFails = (attemptRecord?.failedCount ?? 0) + 1;
    const lockedUntilMs = nextFails >= KIOSK_PIN_MAX_ATTEMPTS ? now + KIOSK_PIN_LOCK_MS : 0;
    await kioskDb.pinAttempts.put({
      memberId: member.id,
      failedCount: nextFails,
      lockedUntilMs,
    });
    throw new Error(
      lockedUntilMs > 0
        ? "Too many incorrect PIN attempts. Kiosk temporarily locked for 5 minutes."
        : "Invalid member verification PIN.",
    );
  }

  await kioskDb.pinAttempts.delete(member.id);
  return { mode: "OFFLINE" };
}

export async function recordLocalAttendanceEvent(
  member: KioskCachedMember,
  eventType: KioskLocalEventType,
): Promise<KioskAttendanceEventRecord> {
  if (member.membershipStatus === "SUSPENDED") {
    throw new Error("Membership is suspended. Please contact the gym owner.");
  }

  const deviceCfg = await kioskDb.config.get("device");
  if (!deviceCfg?.deviceCredential || !deviceCfg.deviceCode) {
    throw new Error("Kiosk tablet is not paired with Warrior Gym.");
  }
  if (deviceCfg.revoked) {
    throw new Error("This kiosk tablet has been revoked. Contact the gym owner.");
  }

  const todayKey = todayDateKeyIST();
  const currentState = member.todayAttendance?.dateKey === todayKey ? member.todayAttendance : null;

  if (eventType === "CHECK_IN" && currentState) {
    throw new Error(
      currentState.status === "PRESENT"
        ? "Already checked in today."
        : "Attendance already completed today.",
    );
  }

  if (eventType === "CHECK_OUT") {
    if (!currentState) {
      throw new Error("Cannot check out without an active check-in today.");
    }
    if (currentState.status === "CHECKED_OUT") {
      throw new Error("Already checked out today.");
    }
  }

  const nowIso = new Date().toISOString();
  const evt: KioskAttendanceEventRecord = {
    eventId: makeUuid(),
    memberId: member.id,
    memberCode: member.memberId,
    fullName: member.fullName,
    eventType,
    deviceId: deviceCfg.deviceCode,
    deviceTimestamp: nowIso,
    dateKey: todayKey,
    timezone: "Asia/Kolkata",
    source: navigator.onLine ? "KIOSK_ONLINE" : "KIOSK_OFFLINE",
    syncStatus: "PENDING",
  };

  const nextTodayAttendance =
    eventType === "CHECK_IN"
      ? {
          dateKey: todayKey,
          status: "PRESENT" as const,
          checkInAt: nowIso,
        }
      : {
          ...currentState!,
          status: "CHECKED_OUT" as const,
          checkOutAt: nowIso,
        };

  await kioskDb.transaction("rw", kioskDb.events, kioskDb.members, async () => {
    await kioskDb.events.put(evt);
    await kioskDb.members.update(member.id, { todayAttendance: nextTodayAttendance });
  });

  if (navigator.onLine) {
    void flushKioskSyncQueue();
  } else {
    void requestBackgroundSync();
  }

  return evt;
}

let inflightSync: Promise<void> | null = null;

export async function flushKioskSyncQueue(): Promise<void> {
  if (inflightSync) return inflightSync;

  inflightSync = (async () => {
    const deviceCfg = await kioskDb.config.get("device");
    if (!deviceCfg?.deviceCredential || !navigator.onLine) return;

    const pending = await kioskDb.events
      .where("syncStatus")
      .equals("PENDING")
      .toArray();

    if (pending.length === 0) {
      return;
    }

    const ordered = [...pending].sort(
      (a, b) => new Date(a.deviceTimestamp).getTime() - new Date(b.deviceTimestamp).getTime(),
    );

    try {
      const response = await kioskFetch<{
        results: Array<{
          eventId: string;
          outcome: "SYNCED" | "DUPLICATE" | "CONFLICT" | "REJECTED";
          reason?: string;
          serverReceivedAt: string;
        }>;
        lastSyncAt: string;
      }>(
        "/api/kiosk/sync",
        {
          method: "POST",
          body: JSON.stringify({
            items: ordered.map((e) => ({
              eventId: e.eventId,
              memberId: e.memberId,
              eventType: e.eventType,
              deviceTimestamp: e.deviceTimestamp,
              timezone: "Asia/Kolkata",
              source: e.source,
            })),
          }),
        },
        deviceCfg.deviceCredential,
      );

      const resMap = new Map(response.results.map((r) => [r.eventId, r]));

      await kioskDb.transaction("rw", kioskDb.events, kioskDb.config, async () => {
        for (const item of ordered) {
          const outcome = resMap.get(item.eventId);
          if (!outcome) continue;
          const nextStatus =
            outcome.outcome === "SYNCED" || outcome.outcome === "DUPLICATE"
              ? "SYNCED"
              : outcome.outcome;
          await kioskDb.events.update(item.eventId, {
            syncStatus: nextStatus,
            serverReceivedAt: outcome.serverReceivedAt,
            ...(outcome.reason ? { conflictReason: outcome.reason } : {}),
          });
        }
        await kioskDb.config.put({
          ...deviceCfg,
          revoked: false,
          lastSyncAt: response.lastSyncAt,
          lastSyncMessage: "Synchronized",
        });
      });

      await refreshKioskDirectory();
    } catch (err: unknown) {
      if (err instanceof KioskRequestError && err.code === "KIOSK_DEVICE_REVOKED") {
        await kioskDb.config.put({
          ...deviceCfg,
          revoked: true,
          lastSyncMessage: "Device revoked by owner.",
        });
      }
      // Retain PENDING records untouched for safe retry later.
      void requestBackgroundSync();
    }
  })().finally(() => {
    inflightSync = null;
  });

  return inflightSync;
}

export async function verifyMaintenancePinOnServer(pin: string): Promise<void> {
  const deviceCfg = await kioskDb.config.get("device");
  if (!deviceCfg?.deviceCredential) {
    throw new Error("Tablet is not activated.");
  }
  await kioskFetch<{ verified: boolean }>(
    "/api/kiosk/verify-maintenance-pin",
    {
      method: "POST",
      body: JSON.stringify({ pin }),
    },
    deviceCfg.deviceCredential,
  );
}

export async function getKioskSyncSummary(): Promise<{
  state: KioskSyncStateLabel;
  pendingCount: number;
  conflictCount: number;
  lastSyncAt?: string;
  directoryUpdatedAt?: string;
  revoked: boolean;
}> {
  const [cfg, pendingCount, conflictCount] = await Promise.all([
    kioskDb.config.get("device"),
    kioskDb.events.where("syncStatus").equals("PENDING").count(),
    kioskDb.events.where("syncStatus").anyOf(["CONFLICT", "REJECTED"]).count(),
  ]);

  let state: KioskSyncStateLabel = "SYNCED";
  if (!navigator.onLine) {
    state = "OFFLINE";
  } else if (cfg?.revoked || conflictCount > 0) {
    state = "SYNC_ISSUE";
  } else if (pendingCount > 0) {
    state = "SYNCING";
  }

  return {
    state,
    pendingCount,
    conflictCount,
    lastSyncAt: cfg?.lastSyncAt,
    directoryUpdatedAt: cfg?.directoryUpdatedAt,
    revoked: Boolean(cfg?.revoked),
  };
}
