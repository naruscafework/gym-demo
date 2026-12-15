import type { ClientSession } from "mongoose";
import { DEFAULT_STAFF_PERMISSIONS } from "../constants/permissions.js";
import { GymSettings } from "../models/GymSettings.js";

export async function getOrCreateGymSettings(
  session: ClientSession | null = null,
) {
  const findQuery = GymSettings.findOne({ key: "DEFAULT" });
  if (session) findQuery.session(session);
  const existing = await findQuery;
  if (existing) return existing;

  const created = await GymSettings.findOneAndUpdate(
    { key: "DEFAULT" },
    {
      $setOnInsert: {
        key: "DEFAULT",
        gymName: "Warrior Gym",
        currency: "INR",
        timezone: "Asia/Kolkata",
        expiryReminderDays: 7,
        enableExpiringSoonAlerts: true,
        enableExpiredAlerts: true,
        enableOutstandingFeeAlerts: true,
        receiptPrefix: "WG-RCP",
        receiptFooterNote: "Thank you for training with Warrior Gym.",
        defaultStaffPermissions: [...DEFAULT_STAFF_PERMISSIONS],
      },
    },
    {
      upsert: true,
      returnDocument: "after",
      ...(session ? { session } : {}),
    },
  );

  return created!;
}
