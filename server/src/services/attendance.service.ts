import mongoose from "mongoose";
import { AppError } from "../middleware/errorHandler.js";
import { Attendance } from "../models/Attendance.js";
import { Member } from "../models/Member.js";
import { getKolkataDateKey, isValidDateKey } from "../utils/date.js";
import { escapeRegex } from "../utils/idGenerator.js";
import { buildPaginationMeta, parsePagination } from "../utils/pagination.js";
import { recordAuditLog } from "./audit.service.js";
import { syncMembershipStatuses } from "./membershipSync.service.js";

export async function searchMembersForAttendance(queryText: string) {
  await syncMembershipStatuses();
  const todayKey = getKolkataDateKey();
  const trimmed = queryText.trim();

  const filter: Record<string, unknown> = {
    isArchived: false,
  };

  if (trimmed) {
    const regex = new RegExp(escapeRegex(trimmed), "i");
    filter.$or = [{ fullName: regex }, { phone: regex }, { memberId: regex }];
  }

  const members = await Member.find(filter)
    .sort({ fullName: 1 })
    .limit(20)
    .lean();

  const memberIds = members.map((m) => m._id);
  const todayRecords = memberIds.length
    ? await Attendance.find({
        member: { $in: memberIds },
        dateKey: todayKey,
      }).lean()
    : [];

  const todayMap = new Map(todayRecords.map((a) => [a.member.toString(), a]));

  return members.map((m) => {
    const rec = todayMap.get(m._id.toString());
    return {
      id: m._id.toString(),
      memberId: m.memberId,
      fullName: m.fullName,
      phone: m.phone,
      membershipStatus: m.membershipStatus,
      todayAttendance: rec
        ? {
            id: rec._id.toString(),
            status: rec.status,
            checkInAt: rec.checkInAt,
            checkOutAt: rec.checkOutAt,
          }
        : null,
    };
  });
}

export async function getTodayAttendance() {
  await syncMembershipStatuses();
  const todayKey = getKolkataDateKey();

  const records = await Attendance.find({ dateKey: todayKey })
    .populate("member", "memberId fullName phone membershipStatus")
    .populate("markedBy", "name role")
    .populate("kioskDevice", "deviceCode name")
    .sort({ checkInAt: -1 })
    .lean();

  const presentCount = records.filter((r) => r.status === "PRESENT").length;

  return {
    dateKey: todayKey,
    totalToday: records.length,
    presentCount,
    items: records.map((r) => ({
      id: r._id.toString(),
      dateKey: r.dateKey,
      checkInAt: r.checkInAt,
      checkOutAt: r.checkOutAt,
      status: r.status,
      source: r.source,
      notes: r.notes,
      member: r.member,
      markedBy: r.markedBy,
      kioskDevice: r.kioskDevice,
    })),
  };
}

export async function checkInMember(
  memberObjectId: string,
  notes: string | undefined,
  actorId: string,
  ipAddress?: string,
) {
  if (!mongoose.Types.ObjectId.isValid(memberObjectId)) {
    throw new AppError("Invalid member identifier.", 400, "INVALID_IDENTIFIER");
  }

  await syncMembershipStatuses();
  const todayKey = getKolkataDateKey();

  const member = await Member.findById(memberObjectId);
  if (!member) {
    throw new AppError("Member not found.", 404, "MEMBER_NOT_FOUND");
  }
  if (member.isArchived) {
    throw new AppError("Archived members cannot be checked in.", 400, "MEMBER_ARCHIVED");
  }
  if (member.membershipStatus === "SUSPENDED") {
    throw new AppError("Suspended members cannot be checked in.", 400, "MEMBER_SUSPENDED");
  }

  const existing = await Attendance.exists({ member: member._id, dateKey: todayKey });
  if (existing) {
    throw new AppError(
      "Member already has an attendance check-in for today.",
      409,
      "ALREADY_CHECKED_IN",
    );
  }

  const record = await Attendance.create({
    member: member._id,
    dateKey: todayKey,
    checkInAt: new Date(),
    status: "PRESENT",
    source: "MANUAL",
    markedBy: new mongoose.Types.ObjectId(actorId),
    ...(notes ? { notes } : {}),
  });

  await recordAuditLog({
    userId: actorId,
    action: "ATTENDANCE_CHECK_IN",
    entityType: "Attendance",
    entityId: record._id.toString(),
    metadata: { memberId: member.memberId, dateKey: todayKey, membershipStatus: member.membershipStatus },
    ipAddress,
  });

  const populated = await Attendance.findById(record._id)
    .populate("member", "memberId fullName phone membershipStatus")
    .populate("markedBy", "name role")
    .lean();

  return populated;
}

export async function checkOutMember(
  input: { attendanceId?: string; memberId?: string; notes?: string },
  actorId: string,
  ipAddress?: string,
) {
  const todayKey = getKolkataDateKey();
  let filter: Record<string, unknown>;

  if (input.attendanceId) {
    if (!mongoose.Types.ObjectId.isValid(input.attendanceId)) {
      throw new AppError("Invalid attendance identifier.", 400, "INVALID_IDENTIFIER");
    }
    filter = { _id: new mongoose.Types.ObjectId(input.attendanceId) };
  } else if (input.memberId) {
    if (!mongoose.Types.ObjectId.isValid(input.memberId)) {
      throw new AppError("Invalid member identifier.", 400, "INVALID_IDENTIFIER");
    }
    filter = { member: new mongoose.Types.ObjectId(input.memberId), dateKey: todayKey };
  } else {
    throw new AppError("Attendance or member ID is required.", 400, "VALIDATION_ERROR");
  }

  const record = await Attendance.findOne(filter);
  if (!record) {
    throw new AppError("Active check-in record not found.", 404, "ATTENDANCE_NOT_FOUND");
  }
  if (record.status === "CHECKED_OUT") {
    throw new AppError("Member is already checked out.", 400, "ALREADY_CHECKED_OUT");
  }

  record.status = "CHECKED_OUT";
  record.checkOutAt = new Date();
  if (input.notes) {
    record.notes = input.notes;
  }
  await record.save();

  await recordAuditLog({
    userId: actorId,
    action: "ATTENDANCE_CHECK_OUT",
    entityType: "Attendance",
    entityId: record._id.toString(),
    metadata: { dateKey: record.dateKey },
    ipAddress,
  });

  return Attendance.findById(record._id)
    .populate("member", "memberId fullName phone membershipStatus")
    .populate("markedBy", "name role")
    .lean();
}

export async function syncOfflineAttendanceQueue(
  items: Array<{
    memberId: string;
    dateKey: string;
    checkInAt: Date;
    clientQueueId: string;
    notes?: string;
  }>,
  actorId: string,
  ipAddress?: string,
) {
  let syncedCount = 0;
  let skippedDuplicates = 0;
  const errors: Array<{ clientQueueId: string; message: string }> = [];

  for (const item of items) {
    if (!mongoose.Types.ObjectId.isValid(item.memberId)) {
      errors.push({ clientQueueId: item.clientQueueId, message: "Invalid memberId" });
      continue;
    }

    const member = await Member.findById(item.memberId);
    if (!member || member.isArchived || member.membershipStatus === "SUSPENDED") {
      errors.push({
        clientQueueId: item.clientQueueId,
        message: "Member unavailable or suspended",
      });
      continue;
    }

    const existing = await Attendance.exists({
      $or: [
        { clientQueueId: item.clientQueueId },
        { member: member._id, dateKey: item.dateKey },
      ],
    });

    if (existing) {
      skippedDuplicates += 1;
      continue;
    }

    try {
      await Attendance.create({
        member: member._id,
        dateKey: item.dateKey,
        checkInAt: item.checkInAt,
        status: "PRESENT",
        source: "OFFLINE_SYNC",
        clientQueueId: item.clientQueueId,
        markedBy: new mongoose.Types.ObjectId(actorId),
        ...(item.notes ? { notes: item.notes } : {}),
      });
      syncedCount += 1;
    } catch (err: unknown) {
      const isDup =
        typeof err === "object" &&
        err !== null &&
        "code" in err &&
        (err as { code?: unknown }).code === 11000;
      if (isDup) {
        skippedDuplicates += 1;
      } else {
        errors.push({
          clientQueueId: item.clientQueueId,
          message: err instanceof Error ? err.message : "Sync error",
        });
      }
    }
  }

  if (syncedCount > 0) {
    await recordAuditLog({
      userId: actorId,
      action: "ATTENDANCE_OFFLINE_SYNC",
      entityType: "Attendance",
      metadata: { syncedCount, skippedDuplicates, errorCount: errors.length },
      ipAddress,
    });
  }

  return { syncedCount, skippedDuplicates, errors };
}

export async function listAttendanceHistory(query: Record<string, unknown>) {
  const { page, limit, skip } = parsePagination(query);
  const from = typeof query.from === "string" && isValidDateKey(query.from) ? query.from : undefined;
  const to = typeof query.to === "string" && isValidDateKey(query.to) ? query.to : undefined;
  const search = typeof query.search === "string" ? query.search.trim() : "";

  const filter: Record<string, unknown> = {};
  if (from || to) {
    filter.dateKey = {
      ...(from ? { $gte: from } : {}),
      ...(to ? { $lte: to } : {}),
    };
  }

  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    const matchedIds = await Member.find(
      { $or: [{ fullName: regex }, { phone: regex }, { memberId: regex }] },
      { _id: 1 },
    ).lean();
    filter.member = { $in: matchedIds.map((m) => m._id) };
  }

  const [items, total] = await Promise.all([
    Attendance.find(filter)
      .populate("member", "memberId fullName phone membershipStatus")
      .populate("markedBy", "name role")
      .populate("kioskDevice", "deviceCode name")
      .sort({ dateKey: -1, checkInAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Attendance.countDocuments(filter),
  ]);

  return {
    items: items.map((r) => ({
      id: r._id.toString(),
      dateKey: r.dateKey,
      checkInAt: r.checkInAt,
      checkOutAt: r.checkOutAt,
      status: r.status,
      source: r.source,
      notes: r.notes,
      member: r.member,
      markedBy: r.markedBy,
      kioskDevice: r.kioskDevice,
    })),
    pagination: buildPaginationMeta(page, limit, total),
  };
}

export async function getMemberAttendanceHistory(memberObjectId: string) {
  if (!mongoose.Types.ObjectId.isValid(memberObjectId)) {
    throw new AppError("Invalid member identifier.", 400, "INVALID_IDENTIFIER");
  }
  const records = await Attendance.find({ member: new mongoose.Types.ObjectId(memberObjectId) })
    .populate("markedBy", "name role")
    .sort({ checkInAt: -1 })
    .limit(100)
    .lean();

  return records.map((r) => ({
    id: r._id.toString(),
    dateKey: r.dateKey,
    checkInAt: r.checkInAt,
    checkOutAt: r.checkOutAt,
    status: r.status,
    source: r.source,
    notes: r.notes,
    markedBy: r.markedBy,
  }));
}

export async function getAttendanceReport(fromKey?: string, toKey?: string) {
  const match: Record<string, unknown> = {};
  if (fromKey || toKey) {
    match.dateKey = {
      ...(fromKey && isValidDateKey(fromKey) ? { $gte: fromKey } : {}),
      ...(toKey && isValidDateKey(toKey) ? { $lte: toKey } : {}),
    };
  }

  const daily = await Attendance.aggregate([
    { $match: match },
    {
      $group: {
        _id: "$dateKey",
        totalCheckIns: { $sum: 1 },
        checkedOutCount: {
          $sum: { $cond: [{ $eq: ["$status", "CHECKED_OUT"] }, 1, 0] },
        },
      },
    },
    { $sort: { _id: -1 } },
    { $limit: 60 },
  ]);

  return daily.map((d) => ({
    dateKey: d._id as string,
    totalCheckIns: d.totalCheckIns as number,
    checkedOutCount: d.checkedOutCount as number,
  }));
}
