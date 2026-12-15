import type { ClientSession } from "mongoose";
import { Membership } from "../models/Membership.js";
import { Notification, type NotificationType } from "../models/Notification.js";
import { addDaysToDateKey, getKolkataDateKey } from "../utils/date.js";
import { syncMembershipStatuses } from "./membershipSync.service.js";
import { getOrCreateGymSettings } from "./settings.service.js";

export interface NotificationCreateInput {
  type: NotificationType;
  title: string;
  message: string;
  recipientRole?: "OWNER" | "STAFF" | "ALL";
  entityType?: string;
  entityId?: string;
  dedupeKey?: string;
  session?: ClientSession | null;
}

export async function createNotificationSafe(
  input: NotificationCreateInput,
): Promise<void> {
  try {
    if (input.dedupeKey) {
      await Notification.updateOne(
        { dedupeKey: input.dedupeKey },
        {
          $setOnInsert: {
            type: input.type,
            title: input.title,
            message: input.message,
            recipientRole: input.recipientRole ?? "OWNER",
            entityType: input.entityType,
            entityId: input.entityId,
            dedupeKey: input.dedupeKey,
            isRead: false,
          },
        },
        { upsert: true, ...(input.session ? { session: input.session } : {}) },
      );
      return;
    }

    await Notification.create(
      [
        {
          type: input.type,
          title: input.title,
          message: input.message,
          recipientRole: input.recipientRole ?? "OWNER",
          entityType: input.entityType,
          entityId: input.entityId,
          isRead: false,
        },
      ],
      input.session ? { session: input.session } : undefined,
    );
  } catch (err: unknown) {
    // Ignore duplicate dedupeKey race errors cleanly.
    const isDup =
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code?: unknown }).code === 11000;
    if (!isDup) {
      console.error("[notifications] Failed to create notification:", err);
    }
  }
}

let lastReminderSyncAt = 0;

/**
 * Scan active/expired/outstanding memberships idempotently using dedupeKey
 * so repeated visits never generate duplicate alerts for the same membership cycle.
 */
export async function syncMembershipNotifications(force = false): Promise<void> {
  const now = Date.now();
  if (!force && now - lastReminderSyncAt < 60_000) {
    return;
  }
  lastReminderSyncAt = now;

  await syncMembershipStatuses(force);
  const settings = await getOrCreateGymSettings();
  const todayKey = getKolkataDateKey();
  const soonKey = addDaysToDateKey(todayKey, settings.expiryReminderDays);

  const ops: Array<{
    updateOne: {
      filter: { dedupeKey: string };
      update: { $setOnInsert: Record<string, unknown> };
      upsert: true;
    };
  }> = [];

  if (settings.enableExpiringSoonAlerts) {
    const expiringSoon = await Membership.find({
      status: "ACTIVE",
      endDateKey: { $gte: todayKey, $lte: soonKey },
    })
      .populate("member", "fullName memberId")
      .populate("plan", "name")
      .limit(100)
      .lean();

    for (const ms of expiringSoon) {
      const m = ms.member as unknown as { fullName?: string; memberId?: string } | null;
      const p = ms.plan as unknown as { name?: string } | null;
      const name = m?.fullName ?? "Member";
      const code = m?.memberId ?? "";
      ops.push({
        updateOne: {
          filter: { dedupeKey: `expiring-soon:${ms._id.toString()}:${ms.endDateKey}` },
          update: {
            $setOnInsert: {
              type: "EXPIRING_SOON",
              title: "Membership expiring soon",
              message: `${name} (${code}) ${p?.name ?? "plan"} expires on ${ms.endDateKey}.`,
              recipientRole: "ALL",
              entityType: "Membership",
              entityId: ms._id.toString(),
              dedupeKey: `expiring-soon:${ms._id.toString()}:${ms.endDateKey}`,
              isRead: false,
            },
          },
          upsert: true,
        },
      });
    }
  }

  if (settings.enableExpiredAlerts) {
    const recentlyExpired = await Membership.find({
      status: "EXPIRED",
      endDateKey: { $gte: addDaysToDateKey(todayKey, -30), $lt: todayKey },
    })
      .populate("member", "fullName memberId")
      .limit(100)
      .lean();

    for (const ms of recentlyExpired) {
      const m = ms.member as unknown as { fullName?: string; memberId?: string } | null;
      ops.push({
        updateOne: {
          filter: { dedupeKey: `expired:${ms._id.toString()}:${ms.endDateKey}` },
          update: {
            $setOnInsert: {
              type: "EXPIRED",
              title: "Membership expired",
              message: `${m?.fullName ?? "Member"} (${m?.memberId ?? ""}) expired on ${ms.endDateKey}.`,
              recipientRole: "ALL",
              entityType: "Membership",
              entityId: ms._id.toString(),
              dedupeKey: `expired:${ms._id.toString()}:${ms.endDateKey}`,
              isRead: false,
            },
          },
          upsert: true,
        },
      });
    }
  }

  if (settings.enableOutstandingFeeAlerts) {
    const overdueBalances = await Membership.find({
      balanceDue: { $gt: 0 },
      status: { $in: ["ACTIVE", "EXPIRED", "UPCOMING"] },
    })
      .populate("member", "fullName memberId")
      .limit(100)
      .lean();

    for (const ms of overdueBalances) {
      const m = ms.member as unknown as { fullName?: string; memberId?: string } | null;
      ops.push({
        updateOne: {
          filter: { dedupeKey: `outstanding:${ms._id.toString()}:${ms.balanceDue}` },
          update: {
            $setOnInsert: {
              type: "OUTSTANDING_FEE",
              title: "Outstanding membership fee",
              message: `${m?.fullName ?? "Member"} (${m?.memberId ?? ""}) has INR ${ms.balanceDue} balance due.`,
              recipientRole: "OWNER",
              entityType: "Membership",
              entityId: ms._id.toString(),
              dedupeKey: `outstanding:${ms._id.toString()}:${ms.balanceDue}`,
              isRead: false,
            },
          },
          upsert: true,
        },
      });
    }
  }

  if (ops.length > 0) {
    await Notification.bulkWrite(ops, { ordered: false });
  }
}

export function resetNotificationSyncCache(): void {
  lastReminderSyncAt = 0;
}
