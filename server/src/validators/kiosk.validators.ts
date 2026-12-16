import { z } from "zod";
import { ATTENDANCE_STATUSES } from "../models/Attendance.js";
import { KIOSK_EVENT_SOURCES, KIOSK_EVENT_TYPES } from "../models/KioskSyncEvent.js";

export const memberPinSchema = z
  .string()
  .trim()
  .regex(/^\d{4,6}$/, "Attendance PIN must be 4 to 6 numeric digits.");

export const maintenancePinSchema = z
  .string()
  .trim()
  .regex(/^\d{4,8}$/, "Maintenance PIN must be 4 to 8 numeric digits.");

export const registerKioskDeviceSchema = z
  .object({
    name: z.string().trim().min(2, "Device name is required.").max(100),
    location: z.string().trim().max(160).default("Main Gym Entrance"),
  })
  .strict();

export const activateKioskSchema = z
  .object({
    deviceCode: z.string().trim().toUpperCase().min(4).max(32),
    activationCode: z
      .string()
      .trim()
      .toUpperCase()
      .min(6)
      .max(24),
  })
  .strict();

export const setMemberKioskPinSchema = z
  .object({
    pin: memberPinSchema,
  })
  .strict();

export const setMaintenancePinSchema = z
  .object({
    pin: maintenancePinSchema,
  })
  .strict();

export const verifyMaintenancePinSchema = z
  .object({
    pin: maintenancePinSchema,
  })
  .strict();

export const verifyKioskMemberPinSchema = z
  .object({
    memberId: z.string().trim().min(1),
    pin: memberPinSchema,
  })
  .strict();

export const kioskSyncBatchSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            eventId: z.string().trim().min(8).max(100),
            memberId: z.string().trim().min(1),
            eventType: z.enum(KIOSK_EVENT_TYPES),
            deviceTimestamp: z.coerce.date(),
            timezone: z.literal("Asia/Kolkata").default("Asia/Kolkata"),
            source: z.enum(KIOSK_EVENT_SOURCES).default("KIOSK_OFFLINE"),
            metadata: z.record(z.string(), z.unknown()).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(200),
  })
  .strict();

export const correctAttendanceSchema = z
  .object({
    status: z.enum(ATTENDANCE_STATUSES).optional(),
    checkInAt: z.coerce.date().optional(),
    checkOutAt: z.union([z.coerce.date(), z.null()]).optional(),
    reason: z.string().trim().min(3, "Audit reason is required.").max(300),
    notes: z.string().trim().max(300).optional(),
  })
  .strict();

export const resolveSyncConflictSchema = z
  .object({
    note: z.string().trim().min(2, "Resolution note is required.").max(300),
  })
  .strict();
