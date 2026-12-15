import { Member } from "../models/Member.js";
import { Membership } from "../models/Membership.js";
import { getKolkataDateKey } from "../utils/date.js";

let lastSyncTimestamp = 0;
const SYNC_DEBOUNCE_MS = 30_000;

/**
 * Automatically promote UPCOMING memberships starting today and expire ACTIVE
 * memberships whose business endDateKey is before today (Asia/Kolkata).
 * Keeps non-expiry member states (SUSPENDED, INACTIVE, FROZEN, CANCELLED) intact.
 */
export async function syncMembershipStatuses(force = false): Promise<void> {
  const now = Date.now();
  if (!force && now - lastSyncTimestamp < SYNC_DEBOUNCE_MS) {
    return;
  }
  lastSyncTimestamp = now;

  const todayKey = getKolkataDateKey();

  // 1. Activate upcoming memberships whose start date has arrived (and not yet ended).
  const activated = await Membership.find(
    {
      status: "UPCOMING",
      startDateKey: { $lte: todayKey },
      endDateKey: { $gte: todayKey },
    },
    { _id: 1, member: 1 },
  ).lean();

  if (activated.length > 0) {
    await Membership.updateMany(
      { _id: { $in: activated.map((m) => m._id) } },
      { $set: { status: "ACTIVE" } },
    );
    await Member.updateMany(
      {
        _id: { $in: activated.map((m) => m.member) },
        membershipStatus: { $in: ["PENDING", "EXPIRED"] },
        isArchived: false,
      },
      { $set: { membershipStatus: "ACTIVE" } },
    );
  }

  // 2. Mark expired memberships (endDateKey < todayKey in Asia/Kolkata).
  const expiredDocs = await Membership.find(
    {
      status: { $in: ["ACTIVE", "UPCOMING"] },
      endDateKey: { $lt: todayKey },
    },
    { _id: 1, member: 1 },
  ).lean();

  if (expiredDocs.length > 0) {
    await Membership.updateMany(
      { _id: { $in: expiredDocs.map((m) => m._id) } },
      { $set: { status: "EXPIRED" } },
    );

    const affectedMemberIds = [...new Set(expiredDocs.map((m) => m.member))];
    const stillActiveMemberIds = await Membership.distinct("member", {
      member: { $in: affectedMemberIds },
      status: "ACTIVE",
    });
    const stillActiveSet = new Set(stillActiveMemberIds.map((id) => id.toString()));
    const toExpireMemberIds = affectedMemberIds.filter(
      (id) => !stillActiveSet.has(id.toString()),
    );

    if (toExpireMemberIds.length > 0) {
      await Member.updateMany(
        {
          _id: { $in: toExpireMemberIds },
          membershipStatus: "ACTIVE",
          isArchived: false,
        },
        { $set: { membershipStatus: "EXPIRED" } },
      );
    }
  }
}

export function resetMembershipSyncCache(): void {
  lastSyncTimestamp = 0;
}
