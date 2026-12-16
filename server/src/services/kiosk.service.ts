import mongoose from "mongoose";
import { AppError } from "../middleware/errorHandler.js";
import type { KioskDeviceContext } from "../middleware/kioskAuth.js";
import { Attendance } from "../models/Attendance.js";
import { GymSettings } from "../models/GymSettings.js";
import { KioskDevice } from "../models/KioskDevice.js";
import { KioskSyncEvent } from "../models/KioskSyncEvent.js";
import { Member } from "../models/Member.js";
import { Membership } from "../models/Membership.js";
import { getKolkataDateKey, isValidDateKey } from "../utils/date.js";
import { generatePrefixedUniqueCode } from "../utils/idGenerator.js";
import { buildPaginationMeta, parsePagination } from "../utils/pagination.js";
import { hashPassword, verifyPassword } from "../utils/password.js";
import {
  createMemberPinVerifier,
  generateKioskActivationCode,
  generateKioskDeviceSecret,
  PIN_PBKDF2_ITERATIONS,
  safeCompareHexOrString,
  sha256Hex,
  verifyMemberPinVerifier,
} from "../utils/pin.js";
import { recordAuditLog } from "./audit.service.js";
import { syncMembershipStatuses } from "./membershipSync.service.js";
import { getOrCreateGymSettings } from "./settings.service.js";

const ACTIVATION_TTL_MS = 24 * 60 * 60 * 1000;
const PIN_MAX_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 5 * 60 * 1000;
const MAX_FUTURE_CLOCK_SKEW_MS = 5 * 60 * 1000;
const MAX_PAST_SYNC_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export async function registerKioskDevice(
  input: { name: string; location?: string },
  ownerId: string,
  ipAddress?: string,
) {
  const deviceCode = await generatePrefixedUniqueCode("KSK", "deviceCode", KioskDevice);
  const activationCode = generateKioskActivationCode();
  const activationCodeHash = sha256Hex(activationCode);
  const expiresAt = new Date(Date.now() + ACTIVATION_TTL_MS);

  const device = await KioskDevice.create({
    deviceCode,
    name: input.name,
    location: input.location || "Main Gym Entrance",
    status: "PENDING_ACTIVATION",
    activationCodeHash,
    activationCodeExpiresAt: expiresAt,
    registeredBy: new mongoose.Types.ObjectId(ownerId),
  });

  await recordAuditLog({
    userId: ownerId,
    action: "KIOSK_DEVICE_REGISTERED",
    entityType: "KioskDevice",
    entityId: device._id.toString(),
    metadata: { deviceCode: device.deviceCode, name: device.name },
    ipAddress,
  });

  return {
    device: {
      id: device._id.toString(),
      deviceCode: device.deviceCode,
      name: device.name,
      location: device.location,
      status: device.status,
      activationCodeExpiresAt: device.activationCodeExpiresAt,
      createdAt: device.createdAt,
    },
    // Displayed once to the Owner so they can enter it on the physical gym tablet.
    activationCode,
  };
}

export async function regenerateKioskActivationCode(
  deviceId: string,
  ownerId: string,
  ipAddress?: string,
) {
  if (!mongoose.Types.ObjectId.isValid(deviceId)) {
    throw new AppError("Invalid kiosk device identifier.", 400, "INVALID_IDENTIFIER");
  }

  const device = await KioskDevice.findById(deviceId).select("+deviceTokenHash +activationCodeHash");
  if (!device) {
    throw new AppError("Kiosk device not found.", 404, "KIOSK_NOT_FOUND");
  }
  if (device.status === "REVOKED") {
    throw new AppError(
      "Revoked devices cannot be re-activated. Register a new device instead.",
      400,
      "KIOSK_DEVICE_REVOKED",
    );
  }

  const activationCode = generateKioskActivationCode();
  device.status = "PENDING_ACTIVATION";
  device.deviceTokenHash = undefined;
  device.activationCodeHash = sha256Hex(activationCode);
  device.activationCodeExpiresAt = new Date(Date.now() + ACTIVATION_TTL_MS);
  await device.save();

  await recordAuditLog({
    userId: ownerId,
    action: "KIOSK_ACTIVATION_ROTATED",
    entityType: "KioskDevice",
    entityId: device._id.toString(),
    metadata: { deviceCode: device.deviceCode },
    ipAddress,
  });

  return {
    device: {
      id: device._id.toString(),
      deviceCode: device.deviceCode,
      name: device.name,
      location: device.location,
      status: device.status,
      activationCodeExpiresAt: device.activationCodeExpiresAt,
    },
    activationCode,
  };
}

export async function activateKioskDevice(
  deviceCodeInput: string,
  activationCodeInput: string,
  userAgent?: string,
  ipAddress?: string,
) {
  const deviceCode = deviceCodeInput.trim().toUpperCase();
  const normalizedCode = activationCodeInput.trim().toUpperCase();

  const device = await KioskDevice.findOne({ deviceCode }).select(
    "+activationCodeHash +deviceTokenHash",
  );
  if (!device || device.status === "REVOKED") {
    throw new AppError("Invalid or unavailable kiosk activation details.", 403, "ACTIVATION_DENIED");
  }

  if (
    !device.activationCodeHash ||
    !device.activationCodeExpiresAt ||
    device.activationCodeExpiresAt.getTime() < Date.now()
  ) {
    throw new AppError(
      "Activation code is missing or expired. Ask the gym owner to generate a new code.",
      403,
      "ACTIVATION_EXPIRED",
    );
  }

  const candidateHash = sha256Hex(normalizedCode);
  if (!safeCompareHexOrString(candidateHash, device.activationCodeHash)) {
    throw new AppError("Invalid activation code.", 403, "ACTIVATION_DENIED");
  }

  const rawSecret = generateKioskDeviceSecret();
  const now = new Date();

  device.status = "ACTIVE";
  device.deviceTokenHash = sha256Hex(rawSecret);
  device.activationCodeHash = undefined;
  device.activationCodeExpiresAt = undefined;
  device.activatedAt = now;
  device.lastSeenAt = now;
  if (userAgent) {
    device.userAgent = userAgent.slice(0, 300);
  }
  await device.save();

  await recordAuditLog({
    action: "KIOSK_DEVICE_ACTIVATED",
    entityType: "KioskDevice",
    entityId: device._id.toString(),
    metadata: { deviceCode: device.deviceCode, name: device.name },
    ipAddress,
  });

  return {
    device: {
      id: device._id.toString(),
      deviceCode: device.deviceCode,
      name: device.name,
      location: device.location,
      status: device.status,
      activatedAt: device.activatedAt,
    },
    deviceCredential: `${device.deviceCode}.${rawSecret}`,
  };
}

export async function revokeKioskDevice(
  deviceId: string,
  ownerId: string,
  ipAddress?: string,
) {
  if (!mongoose.Types.ObjectId.isValid(deviceId)) {
    throw new AppError("Invalid kiosk device identifier.", 400, "INVALID_IDENTIFIER");
  }

  const device = await KioskDevice.findById(deviceId).select("+deviceTokenHash +activationCodeHash");
  if (!device) {
    throw new AppError("Kiosk device not found.", 404, "KIOSK_NOT_FOUND");
  }

  device.status = "REVOKED";
  device.revokedAt = new Date();
  device.revokedBy = new mongoose.Types.ObjectId(ownerId);
  device.deviceTokenHash = undefined;
  device.activationCodeHash = undefined;
  device.activationCodeExpiresAt = undefined;
  await device.save();

  await recordAuditLog({
    userId: ownerId,
    action: "KIOSK_DEVICE_REVOKED",
    entityType: "KioskDevice",
    entityId: device._id.toString(),
    metadata: { deviceCode: device.deviceCode, name: device.name },
    ipAddress,
  });

  return {
    id: device._id.toString(),
    deviceCode: device.deviceCode,
    name: device.name,
    location: device.location,
    status: device.status,
    revokedAt: device.revokedAt,
  };
}

export async function listKioskDevices() {
  const settings = await getOrCreateGymSettings();
  const devices = await KioskDevice.find()
    .populate("registeredBy", "name")
    .populate("revokedBy", "name")
    .sort({ status: 1, createdAt: -1 })
    .lean();

  return {
    hasMaintenancePin: Boolean(settings.kioskMaintenancePinUpdatedAt),
    maintenancePinUpdatedAt: settings.kioskMaintenancePinUpdatedAt ?? null,
    items: devices.map((d) => ({
      id: d._id.toString(),
      deviceCode: d.deviceCode,
      name: d.name,
      location: d.location,
      status: d.status,
      activatedAt: d.activatedAt,
      revokedAt: d.revokedAt,
      lastSeenAt: d.lastSeenAt,
      lastSyncAt: d.lastSyncAt,
      directoryRefreshedAt: d.directoryRefreshedAt,
      userAgent: d.userAgent,
      registeredBy: d.registeredBy,
      revokedBy: d.revokedBy,
      createdAt: d.createdAt,
    })),
  };
}

export async function setMemberKioskPin(
  memberId: string,
  pin: string,
  ownerId: string,
  ipAddress?: string,
) {
  if (!mongoose.Types.ObjectId.isValid(memberId)) {
    throw new AppError("Invalid member identifier.", 400, "INVALID_IDENTIFIER");
  }

  const member = await Member.findById(memberId).select(
    "+kioskPinHash +kioskPinSalt +kioskPinIterations",
  );
  if (!member) {
    throw new AppError("Member not found.", 404, "MEMBER_NOT_FOUND");
  }

  const verifier = await createMemberPinVerifier(pin);
  member.kioskPinHash = verifier.hashHex;
  member.kioskPinSalt = verifier.saltHex;
  member.kioskPinIterations = verifier.iterations;
  member.kioskPinUpdatedAt = new Date();
  member.kioskPinFailedAttempts = 0;
  member.kioskPinLockedUntil = undefined;
  await member.save();

  await recordAuditLog({
    userId: ownerId,
    action: "MEMBER_KIOSK_PIN_SET",
    entityType: "Member",
    entityId: member._id.toString(),
    metadata: { memberCode: member.memberId },
    ipAddress,
  });

  return {
    memberId: member._id.toString(),
    memberCode: member.memberId,
    hasKioskPin: true,
    kioskPinUpdatedAt: member.kioskPinUpdatedAt,
  };
}

export async function setKioskMaintenancePin(
  pin: string,
  ownerId: string,
  ipAddress?: string,
) {
  const settings = await getOrCreateGymSettings();
  const pinHash = await hashPassword(pin);
  settings.kioskMaintenancePinHash = pinHash;
  settings.kioskMaintenancePinUpdatedAt = new Date();
  settings.updatedBy = new mongoose.Types.ObjectId(ownerId);
  await settings.save();

  await recordAuditLog({
    userId: ownerId,
    action: "KIOSK_MAINTENANCE_PIN_SET",
    entityType: "GymSettings",
    entityId: settings._id.toString(),
    ipAddress,
  });

  return {
    hasMaintenancePin: true,
    maintenancePinUpdatedAt: settings.kioskMaintenancePinUpdatedAt,
  };
}

export async function verifyKioskMaintenancePin(
  pin: string,
  device: KioskDeviceContext,
  ipAddress?: string,
) {
  const settings = await getOrCreateGymSettings();
  const withHash = await GymSettings.findById(settings._id).select("+kioskMaintenancePinHash");

  const storedHash = withHash?.kioskMaintenancePinHash;

  if (!storedHash) {
    throw new AppError(
      "Kiosk maintenance PIN has not been set by the gym owner yet.",
      403,
      "MAINTENANCE_PIN_NOT_SET",
    );
  }

  const valid = await verifyPassword(pin, storedHash);
  await recordAuditLog({
    action: valid ? "KIOSK_MAINTENANCE_UNLOCKED" : "KIOSK_MAINTENANCE_PIN_FAILED",
    entityType: "KioskDevice",
    entityId: device.id,
    metadata: { deviceCode: device.deviceCode },
    ipAddress,
  });

  if (!valid) {
    throw new AppError("Invalid maintenance PIN.", 401, "INVALID_MAINTENANCE_PIN");
  }

  return { verified: true };
}

export async function getKioskDirectory(device: KioskDeviceContext) {
  await syncMembershipStatuses();
  const todayKey = getKolkataDateKey();
  const now = new Date();

  const [settings, members, todayAttendance] = await Promise.all([
    getOrCreateGymSettings(),
    Member.find({ isArchived: false })
      .select("+kioskPinHash +kioskPinSalt +kioskPinIterations")
      .sort({ fullName: 1 })
      .lean(),
    Attendance.find({ dateKey: todayKey }).lean(),
  ]);

  const memberIds = members.map((m) => m._id);
  const memberships = memberIds.length
    ? await Membership.find({
        member: { $in: memberIds },
        status: { $in: ["ACTIVE", "EXPIRED", "UPCOMING"] },
      })
        .select("member endDateKey status")
        .sort({ endDateKey: -1 })
        .lean()
    : [];

  const endDateByMember = new Map<string, string>();
  for (const ms of memberships) {
    const key = ms.member.toString();
    if (!endDateByMember.has(key)) {
      endDateByMember.set(key, ms.endDateKey);
    }
  }

  const attByMember = new Map(todayAttendance.map((a) => [a.member.toString(), a]));

  await KioskDevice.updateOne(
    { _id: device.id },
    { $set: { directoryRefreshedAt: now, lastSeenAt: now } },
  );

  return {
    gym: {
      gymName: settings.gymName,
      timezone: "Asia/Kolkata",
      dateKey: todayKey,
      serverTime: now.toISOString(),
      directoryRefreshedAt: now.toISOString(),
    },
    device: {
      deviceCode: device.deviceCode,
      name: device.name,
      location: device.location,
    },
    members: members.map((m) => {
      const mId = m._id.toString();
      const att = attByMember.get(mId);
      const normalizedDigits = m.phone.replace(/[^\d+]/g, "");
      const phoneLast4 = normalizedDigits.slice(-4);
      const hasVerifier = Boolean(m.kioskPinHash && m.kioskPinSalt);

      return {
        id: mId,
        memberId: m.memberId,
        fullName: m.fullName,
        phoneHash: sha256Hex(normalizedDigits),
        phoneLast4,
        phoneMasked: `••••••${phoneLast4}`,
        membershipStatus: m.membershipStatus,
        currentMembershipEndDateKey: endDateByMember.get(mId) ?? null,
        hasPin: hasVerifier,
        pinVerifier: hasVerifier
          ? {
              saltHex: m.kioskPinSalt!,
              hashHex: m.kioskPinHash!,
              iterations: m.kioskPinIterations ?? PIN_PBKDF2_ITERATIONS,
            }
          : null,
        todayAttendance: att
          ? {
              id: att._id.toString(),
              dateKey: att.dateKey,
              status: att.status,
              checkInAt: att.checkInAt,
              checkOutAt: att.checkOutAt,
            }
          : null,
      };
    }),
  };
}

export async function verifyKioskMemberPinOnline(
  memberObjectId: string,
  pin: string,
  device: KioskDeviceContext,
  ipAddress?: string,
) {
  if (!mongoose.Types.ObjectId.isValid(memberObjectId)) {
    throw new AppError("Invalid member identifier.", 400, "INVALID_IDENTIFIER");
  }

  const member = await Member.findById(memberObjectId).select(
    "+kioskPinHash +kioskPinSalt +kioskPinIterations",
  );
  if (!member || member.isArchived) {
    throw new AppError("Invalid member verification PIN.", 401, "INVALID_PIN");
  }

  const now = new Date();
  if (member.kioskPinLockedUntil && member.kioskPinLockedUntil.getTime() > now.getTime()) {
    throw new AppError(
      "PIN verification temporarily locked due to failed attempts. Try again shortly.",
      429,
      "KIOSK_PIN_LOCKED",
    );
  }

  const valid =
    Boolean(member.kioskPinHash && member.kioskPinSalt) &&
    (await verifyMemberPinVerifier(
      pin,
      member.kioskPinSalt!,
      member.kioskPinHash!,
      member.kioskPinIterations ?? PIN_PBKDF2_ITERATIONS,
    ));

  if (!valid) {
    const nextAttempts = (member.kioskPinFailedAttempts ?? 0) + 1;
    member.kioskPinFailedAttempts = nextAttempts;
    if (nextAttempts >= PIN_MAX_ATTEMPTS) {
      member.kioskPinLockedUntil = new Date(now.getTime() + PIN_LOCKOUT_MS);
    }
    await member.save();

    await recordAuditLog({
      action: "KIOSK_PIN_VERIFY_FAILED",
      entityType: "Member",
      entityId: member._id.toString(),
      metadata: { deviceCode: device.deviceCode, attempts: nextAttempts },
      ipAddress,
    });

    if (nextAttempts >= PIN_MAX_ATTEMPTS) {
      throw new AppError(
        "PIN verification temporarily locked due to failed attempts. Try again shortly.",
        429,
        "KIOSK_PIN_LOCKED",
      );
    }

    // Uniform generic error regardless of whether PIN matched or is unset.
    throw new AppError("Invalid member verification PIN.", 401, "INVALID_PIN");
  }

  if (member.kioskPinFailedAttempts > 0 || member.kioskPinLockedUntil) {
    member.kioskPinFailedAttempts = 0;
    member.kioskPinLockedUntil = undefined;
    await member.save();
  }

  const todayKey = getKolkataDateKey();
  const att = await Attendance.findOne({ member: member._id, dateKey: todayKey }).lean();

  return {
    verified: true,
    memberId: member._id.toString(),
    membershipStatus: member.membershipStatus,
    todayAttendance: att
      ? {
          id: att._id.toString(),
          dateKey: att.dateKey,
          status: att.status,
          checkInAt: att.checkInAt,
          checkOutAt: att.checkOutAt,
        }
      : null,
  };
}

export interface KioskSyncItemInput {
  eventId: string;
  memberId: string;
  eventType: "CHECK_IN" | "CHECK_OUT";
  deviceTimestamp: Date;
  timezone: "Asia/Kolkata";
  source: "KIOSK_ONLINE" | "KIOSK_OFFLINE";
  metadata?: Record<string, unknown>;
}

export interface KioskSyncItemResult {
  eventId: string;
  outcome: "SYNCED" | "DUPLICATE" | "CONFLICT" | "REJECTED";
  dateKey?: string;
  attendanceStatus?: "PRESENT" | "CHECKED_OUT";
  reason?: string;
  serverReceivedAt: string;
}

export async function syncKioskEvents(
  items: KioskSyncItemInput[],
  device: KioskDeviceContext,
  ipAddress?: string,
) {
  await syncMembershipStatuses();
  const serverNow = new Date();
  const deviceObjId = new mongoose.Types.ObjectId(device.id);

  // Process events strictly chronologically; CHECK_IN precedes CHECK_OUT if timestamps tie.
  const ordered = [...items].sort((a, b) => {
    const diff = a.deviceTimestamp.getTime() - b.deviceTimestamp.getTime();
    if (diff !== 0) return diff;
    if (a.eventType === b.eventType) return 0;
    return a.eventType === "CHECK_IN" ? -1 : 1;
  });

  const results: KioskSyncItemResult[] = [];
  let syncedCount = 0;
  let duplicateCount = 0;
  let conflictCount = 0;
  let rejectedCount = 0;

  for (const item of ordered) {
    const eventTimeMs = item.deviceTimestamp.getTime();

    // 1. Server-side idempotency guarantee by immutable eventId.
    const existingEvent = await KioskSyncEvent.findOne({ eventId: item.eventId }).lean();
    if (existingEvent) {
      duplicateCount += 1;
      results.push({
        eventId: item.eventId,
        outcome: "DUPLICATE",
        dateKey: existingEvent.dateKey,
        reason: existingEvent.conflictReason ?? "Event already synchronized.",
        serverReceivedAt: existingEvent.serverReceivedAt.toISOString(),
      });
      continue;
    }

    const computedDateKey = getKolkataDateKey(item.deviceTimestamp);

    // 2. Reject spoofed/tampered device clock timestamps (future > 5m or stale > 30d).
    if (
      Number.isNaN(eventTimeMs) ||
      eventTimeMs > serverNow.getTime() + MAX_FUTURE_CLOCK_SKEW_MS ||
      eventTimeMs < serverNow.getTime() - MAX_PAST_SYNC_AGE_MS
    ) {
      rejectedCount += 1;
      const reason = "Device clock timestamp outside allowed synchronization window.";
      await KioskSyncEvent.create({
        eventId: item.eventId,
        device: deviceObjId,
        deviceCode: device.deviceCode,
        member: mongoose.Types.ObjectId.isValid(item.memberId)
          ? new mongoose.Types.ObjectId(item.memberId)
          : undefined,
        eventType: item.eventType,
        dateKey: isValidDateKey(computedDateKey) ? computedDateKey : getKolkataDateKey(serverNow),
        deviceTimestamp: Number.isNaN(eventTimeMs) ? serverNow : item.deviceTimestamp,
        serverReceivedAt: serverNow,
        timezone: "Asia/Kolkata",
        source: item.source,
        outcome: "REJECTED",
        conflictReason: reason,
        resolved: false,
        metadata: item.metadata,
      });
      results.push({
        eventId: item.eventId,
        outcome: "REJECTED",
        dateKey: computedDateKey,
        reason,
        serverReceivedAt: serverNow.toISOString(),
      });
      continue;
    }

    if (!mongoose.Types.ObjectId.isValid(item.memberId)) {
      rejectedCount += 1;
      const reason = "Invalid member reference on kiosk event.";
      await KioskSyncEvent.create({
        eventId: item.eventId,
        device: deviceObjId,
        deviceCode: device.deviceCode,
        eventType: item.eventType,
        dateKey: computedDateKey,
        deviceTimestamp: item.deviceTimestamp,
        serverReceivedAt: serverNow,
        timezone: "Asia/Kolkata",
        source: item.source,
        outcome: "REJECTED",
        conflictReason: reason,
        resolved: false,
      });
      results.push({
        eventId: item.eventId,
        outcome: "REJECTED",
        dateKey: computedDateKey,
        reason,
        serverReceivedAt: serverNow.toISOString(),
      });
      continue;
    }

    const member = await Member.findById(item.memberId);
    if (!member || member.isArchived || member.membershipStatus === "SUSPENDED") {
      conflictCount += 1;
      const reason = !member
        ? "Member does not exist on server."
        : member.isArchived
          ? "Member was archived on server."
          : "Member is suspended on server.";

      await KioskSyncEvent.create({
        eventId: item.eventId,
        device: deviceObjId,
        deviceCode: device.deviceCode,
        member: member?._id ?? new mongoose.Types.ObjectId(item.memberId),
        memberCode: member?.memberId,
        eventType: item.eventType,
        dateKey: computedDateKey,
        deviceTimestamp: item.deviceTimestamp,
        serverReceivedAt: serverNow,
        timezone: "Asia/Kolkata",
        source: item.source,
        outcome: "CONFLICT",
        conflictReason: reason,
        resolved: false,
        metadata: item.metadata,
      });
      results.push({
        eventId: item.eventId,
        outcome: "CONFLICT",
        dateKey: computedDateKey,
        reason,
        serverReceivedAt: serverNow.toISOString(),
      });
      continue;
    }

    const existingAttendance = await Attendance.findOne({
      member: member._id,
      dateKey: computedDateKey,
    });

    if (item.eventType === "CHECK_IN") {
      if (existingAttendance) {
        conflictCount += 1;
        const reason = `Member already has attendance (${existingAttendance.status}) recorded on ${computedDateKey}.`;
        await KioskSyncEvent.create({
          eventId: item.eventId,
          device: deviceObjId,
          deviceCode: device.deviceCode,
          member: member._id,
          memberCode: member.memberId,
          eventType: item.eventType,
          dateKey: computedDateKey,
          deviceTimestamp: item.deviceTimestamp,
          serverReceivedAt: serverNow,
          timezone: "Asia/Kolkata",
          source: item.source,
          outcome: "CONFLICT",
          conflictReason: reason,
          attendanceRecord: existingAttendance._id,
          resolved: false,
          metadata: item.metadata,
        });
        results.push({
          eventId: item.eventId,
          outcome: "CONFLICT",
          dateKey: computedDateKey,
          reason,
          serverReceivedAt: serverNow.toISOString(),
        });
        continue;
      }

      try {
        const createdAttendance = await Attendance.create({
          member: member._id,
          dateKey: computedDateKey,
          checkInAt: item.deviceTimestamp,
          status: "PRESENT",
          source: item.source,
          kioskDevice: deviceObjId,
          kioskEventId: item.eventId,
          serverReceivedAt: serverNow,
        });

        await KioskSyncEvent.create({
          eventId: item.eventId,
          device: deviceObjId,
          deviceCode: device.deviceCode,
          member: member._id,
          memberCode: member.memberId,
          eventType: "CHECK_IN",
          dateKey: computedDateKey,
          deviceTimestamp: item.deviceTimestamp,
          serverReceivedAt: serverNow,
          timezone: "Asia/Kolkata",
          source: item.source,
          outcome: "SYNCED",
          attendanceRecord: createdAttendance._id,
          resolved: true,
          metadata: item.metadata,
        });

        syncedCount += 1;
        results.push({
          eventId: item.eventId,
          outcome: "SYNCED",
          dateKey: computedDateKey,
          attendanceStatus: "PRESENT",
          serverReceivedAt: serverNow.toISOString(),
        });
      } catch (err: unknown) {
        const isDup =
          typeof err === "object" &&
          err !== null &&
          "code" in err &&
          (err as { code?: unknown }).code === 11000;
        if (isDup) {
          conflictCount += 1;
          const reason = `Concurrent attendance write conflict on ${computedDateKey}.`;
          await KioskSyncEvent.updateOne(
            { eventId: item.eventId },
            {
              $setOnInsert: {
                eventId: item.eventId,
                device: deviceObjId,
                deviceCode: device.deviceCode,
                member: member._id,
                memberCode: member.memberId,
                eventType: "CHECK_IN",
                dateKey: computedDateKey,
                deviceTimestamp: item.deviceTimestamp,
                serverReceivedAt: serverNow,
                timezone: "Asia/Kolkata",
                source: item.source,
                outcome: "CONFLICT",
                conflictReason: reason,
                resolved: false,
              },
            },
            { upsert: true },
          );
          results.push({
            eventId: item.eventId,
            outcome: "CONFLICT",
            dateKey: computedDateKey,
            reason,
            serverReceivedAt: serverNow.toISOString(),
          });
        } else {
          throw err;
        }
      }
      continue;
    }

    // Event type: CHECK_OUT
    if (!existingAttendance) {
      conflictCount += 1;
      const reason = `Cannot check out: no check-in found for ${computedDateKey}.`;
      await KioskSyncEvent.create({
        eventId: item.eventId,
        device: deviceObjId,
        deviceCode: device.deviceCode,
        member: member._id,
        memberCode: member.memberId,
        eventType: "CHECK_OUT",
        dateKey: computedDateKey,
        deviceTimestamp: item.deviceTimestamp,
        serverReceivedAt: serverNow,
        timezone: "Asia/Kolkata",
        source: item.source,
        outcome: "CONFLICT",
        conflictReason: reason,
        resolved: false,
        metadata: item.metadata,
      });
      results.push({
        eventId: item.eventId,
        outcome: "CONFLICT",
        dateKey: computedDateKey,
        reason,
        serverReceivedAt: serverNow.toISOString(),
      });
      continue;
    }

    if (existingAttendance.status === "CHECKED_OUT") {
      conflictCount += 1;
      const reason = `Member is already checked out for ${computedDateKey}.`;
      await KioskSyncEvent.create({
        eventId: item.eventId,
        device: deviceObjId,
        deviceCode: device.deviceCode,
        member: member._id,
        memberCode: member.memberId,
        eventType: "CHECK_OUT",
        dateKey: computedDateKey,
        deviceTimestamp: item.deviceTimestamp,
        serverReceivedAt: serverNow,
        timezone: "Asia/Kolkata",
        source: item.source,
        outcome: "CONFLICT",
        conflictReason: reason,
        attendanceRecord: existingAttendance._id,
        resolved: false,
        metadata: item.metadata,
      });
      results.push({
        eventId: item.eventId,
        outcome: "CONFLICT",
        dateKey: computedDateKey,
        reason,
        serverReceivedAt: serverNow.toISOString(),
      });
      continue;
    }

    if (item.deviceTimestamp.getTime() < existingAttendance.checkInAt.getTime()) {
      conflictCount += 1;
      const reason = "Check-out timestamp precedes recorded check-in time.";
      await KioskSyncEvent.create({
        eventId: item.eventId,
        device: deviceObjId,
        deviceCode: device.deviceCode,
        member: member._id,
        memberCode: member.memberId,
        eventType: "CHECK_OUT",
        dateKey: computedDateKey,
        deviceTimestamp: item.deviceTimestamp,
        serverReceivedAt: serverNow,
        timezone: "Asia/Kolkata",
        source: item.source,
        outcome: "CONFLICT",
        conflictReason: reason,
        attendanceRecord: existingAttendance._id,
        resolved: false,
        metadata: item.metadata,
      });
      results.push({
        eventId: item.eventId,
        outcome: "CONFLICT",
        dateKey: computedDateKey,
        reason,
        serverReceivedAt: serverNow.toISOString(),
      });
      continue;
    }

    existingAttendance.status = "CHECKED_OUT";
    existingAttendance.checkOutAt = item.deviceTimestamp;
    existingAttendance.serverReceivedAt = serverNow;
    await existingAttendance.save();

    await KioskSyncEvent.create({
      eventId: item.eventId,
      device: deviceObjId,
      deviceCode: device.deviceCode,
      member: member._id,
      memberCode: member.memberId,
      eventType: "CHECK_OUT",
      dateKey: computedDateKey,
      deviceTimestamp: item.deviceTimestamp,
      serverReceivedAt: serverNow,
      timezone: "Asia/Kolkata",
      source: item.source,
      outcome: "SYNCED",
      attendanceRecord: existingAttendance._id,
      resolved: true,
      metadata: item.metadata,
    });

    syncedCount += 1;
    results.push({
      eventId: item.eventId,
      outcome: "SYNCED",
      dateKey: computedDateKey,
      attendanceStatus: "CHECKED_OUT",
      serverReceivedAt: serverNow.toISOString(),
    });
  }

  await KioskDevice.updateOne(
    { _id: device.id },
    { $set: { lastSyncAt: serverNow, lastSeenAt: serverNow } },
  );

  if (syncedCount > 0 || conflictCount > 0 || rejectedCount > 0) {
    await recordAuditLog({
      action: "KIOSK_SYNC_PROCESSED",
      entityType: "KioskDevice",
      entityId: device.id,
      metadata: {
        deviceCode: device.deviceCode,
        syncedCount,
        duplicateCount,
        conflictCount,
        rejectedCount,
      },
      ipAddress,
    });
  }

  return {
    results,
    summary: {
      syncedCount,
      duplicateCount,
      conflictCount,
      rejectedCount,
    },
    lastSyncAt: serverNow.toISOString(),
  };
}

export async function listKioskSyncEvents(query: Record<string, unknown>) {
  const { page, limit, skip } = parsePagination(query);
  const outcome =
    typeof query.outcome === "string" ? query.outcome.trim().toUpperCase() : "ALL";
  const unresolvedOnly = query.unresolvedOnly === "true";

  const filter: Record<string, unknown> = {};
  if (outcome && outcome !== "ALL") {
    filter.outcome = outcome;
  }
  if (unresolvedOnly) {
    filter.resolved = false;
  }

  const [items, total, unresolvedConflicts] = await Promise.all([
    KioskSyncEvent.find(filter)
      .populate("member", "memberId fullName phone membershipStatus")
      .populate("device", "deviceCode name location")
      .populate("resolvedBy", "name")
      .sort({ serverReceivedAt: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    KioskSyncEvent.countDocuments(filter),
    KioskSyncEvent.countDocuments({ outcome: { $in: ["CONFLICT", "REJECTED"] }, resolved: false }),
  ]);

  return {
    unresolvedConflicts,
    items: items.map((e) => ({
      id: e._id.toString(),
      eventId: e.eventId,
      device: e.device,
      deviceCode: e.deviceCode,
      member: e.member,
      memberCode: e.memberCode,
      eventType: e.eventType,
      dateKey: e.dateKey,
      deviceTimestamp: e.deviceTimestamp,
      serverReceivedAt: e.serverReceivedAt,
      source: e.source,
      outcome: e.outcome,
      conflictReason: e.conflictReason,
      resolved: e.resolved,
      resolvedAt: e.resolvedAt,
      resolvedBy: e.resolvedBy,
      resolutionNote: e.resolutionNote,
    })),
    pagination: buildPaginationMeta(page, limit, total),
  };
}

export async function resolveKioskSyncConflict(
  syncEventId: string,
  note: string,
  ownerId: string,
  ipAddress?: string,
) {
  if (!mongoose.Types.ObjectId.isValid(syncEventId)) {
    throw new AppError("Invalid sync event identifier.", 400, "INVALID_IDENTIFIER");
  }

  const event = await KioskSyncEvent.findById(syncEventId);
  if (!event) {
    throw new AppError("Sync event not found.", 404, "EVENT_NOT_FOUND");
  }

  event.resolved = true;
  event.resolvedAt = new Date();
  event.resolvedBy = new mongoose.Types.ObjectId(ownerId);
  event.resolutionNote = note;
  await event.save();

  await recordAuditLog({
    userId: ownerId,
    action: "KIOSK_CONFLICT_RESOLVED",
    entityType: "KioskSyncEvent",
    entityId: event._id.toString(),
    metadata: { eventId: event.eventId, note },
    ipAddress,
  });

  return {
    id: event._id.toString(),
    resolved: event.resolved,
    resolvedAt: event.resolvedAt,
    resolutionNote: event.resolutionNote,
  };
}

export async function correctAttendanceRecord(
  attendanceId: string,
  input: {
    status?: "PRESENT" | "CHECKED_OUT";
    checkInAt?: Date;
    checkOutAt?: Date | null;
    reason: string;
    notes?: string;
  },
  ownerId: string,
  ipAddress?: string,
) {
  if (!mongoose.Types.ObjectId.isValid(attendanceId)) {
    throw new AppError("Invalid attendance identifier.", 400, "INVALID_IDENTIFIER");
  }

  const record = await Attendance.findById(attendanceId);
  if (!record) {
    throw new AppError("Attendance record not found.", 404, "ATTENDANCE_NOT_FOUND");
  }

  const previousState = {
    status: record.status,
    checkInAt: record.checkInAt,
    checkOutAt: record.checkOutAt,
  };

  if (input.checkInAt) {
    record.checkInAt = input.checkInAt;
  }
  if (input.checkOutAt === null) {
    record.checkOutAt = undefined;
  } else if (input.checkOutAt) {
    record.checkOutAt = input.checkOutAt;
  }
  if (input.status) {
    record.status = input.status;
    if (input.status === "CHECKED_OUT" && !record.checkOutAt) {
      record.checkOutAt = new Date();
    }
    if (input.status === "PRESENT" && input.checkOutAt === undefined) {
      record.checkOutAt = undefined;
    }
  }
  if (
    record.checkOutAt &&
    record.checkOutAt.getTime() < record.checkInAt.getTime()
  ) {
    throw new AppError(
      "Check-out timestamp cannot precede check-in time.",
      400,
      "INVALID_TIME_RANGE",
    );
  }
  if (input.notes !== undefined) {
    record.notes = input.notes || undefined;
  }

  await record.save();

  await recordAuditLog({
    userId: ownerId,
    action: "ATTENDANCE_CORRECTED",
    entityType: "Attendance",
    entityId: record._id.toString(),
    metadata: {
      dateKey: record.dateKey,
      reason: input.reason,
      previous: previousState,
      updated: {
        status: record.status,
        checkInAt: record.checkInAt,
        checkOutAt: record.checkOutAt,
      },
    },
    ipAddress,
  });

  return Attendance.findById(record._id)
    .populate("member", "memberId fullName phone membershipStatus")
    .populate("markedBy", "name role")
    .populate("kioskDevice", "deviceCode name")
    .lean();
}
