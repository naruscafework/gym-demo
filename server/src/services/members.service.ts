import mongoose from "mongoose";
import { AppError } from "../middleware/errorHandler.js";
import { Attendance } from "../models/Attendance.js";
import { Member, type MemberDocument } from "../models/Member.js";
import { Membership } from "../models/Membership.js";
import { Payment } from "../models/Payment.js";
import { escapeRegex, generatePrefixedUniqueCode } from "../utils/idGenerator.js";
import { buildPaginationMeta, parsePagination } from "../utils/pagination.js";
import { withOptionalTransaction } from "../utils/transaction.js";
import { recordAuditLog } from "../services/audit.service.js";
import { syncMembershipStatuses } from "../services/membershipSync.service.js";
import { createNotificationSafe } from "../services/notification.service.js";
import type { z } from "zod";
import type {
  createMemberSchema,
  updateMemberSchema,
} from "../validators/gym.validators.js";

type CreateMemberInput = z.infer<typeof createMemberSchema>;
type UpdateMemberInput = z.infer<typeof updateMemberSchema>;

export function formatMemberPayload(member: MemberDocument, includeNotes = true) {
  return {
    id: member._id.toString(),
    memberId: member.memberId,
    ...(member.user ? { userId: member.user.toString() } : {}),
    fullName: member.fullName,
    phone: member.phone,
    ...(member.email ? { email: member.email } : {}),
    ...(member.age !== undefined ? { age: member.age } : {}),
    ...(member.dateOfBirth ? { dateOfBirth: member.dateOfBirth } : {}),
    ...(member.gender ? { gender: member.gender } : {}),
    ...(member.address ? { address: member.address } : {}),
    ...(member.emergencyContact ? { emergencyContact: member.emergencyContact } : {}),
    ...(member.profileImage ? { profileImage: member.profileImage } : {}),
    joinedAt: member.joinedAt,
    membershipStatus: member.membershipStatus,
    isArchived: member.isArchived,
    hasKioskPin: Boolean(member.kioskPinUpdatedAt),
    ...(member.kioskPinUpdatedAt ? { kioskPinUpdatedAt: member.kioskPinUpdatedAt } : {}),
    ...(member.archivedAt ? { archivedAt: member.archivedAt } : {}),
    ...(member.suspendedReason ? { suspendedReason: member.suspendedReason } : {}),
    ...(member.suspendedAt ? { suspendedAt: member.suspendedAt } : {}),
    ...(includeNotes && member.notes !== undefined ? { notes: member.notes } : {}),
    createdAt: member.createdAt,
    updatedAt: member.updatedAt,
  };
}

export async function listMembers(query: Record<string, unknown>) {
  await syncMembershipStatuses();

  const { page, limit, skip } = parsePagination(query);
  const search = typeof query.search === "string" ? query.search.trim() : "";
  const status = typeof query.status === "string" ? query.status.trim().toUpperCase() : "ALL";
  const archived = typeof query.archived === "string" ? query.archived.trim().toLowerCase() : "false";

  const filter: Record<string, unknown> = {};

  if (archived === "true") {
    filter.isArchived = true;
  } else if (archived === "false") {
    filter.isArchived = false;
  }

  if (status && status !== "ALL") {
    filter.membershipStatus = status;
  }

  if (search) {
    const safeRegex = new RegExp(escapeRegex(search), "i");
    filter.$or = [
      { fullName: safeRegex },
      { phone: safeRegex },
      { memberId: safeRegex },
      { email: safeRegex },
    ];
  }

  const [members, total] = await Promise.all([
    Member.find(filter)
      .select("+notes")
      .sort({ joinedAt: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Member.countDocuments(filter),
  ]);

  const memberIds = members.map((m) => m._id);
  const latestMemberships = memberIds.length
    ? await Membership.find({
        member: { $in: memberIds },
        status: { $in: ["ACTIVE", "EXPIRED", "UPCOMING"] },
      })
        .populate("plan", "name duration durationUnit")
        .sort({ endDateKey: -1 })
        .lean()
    : [];

  const membershipByMember = new Map<string, (typeof latestMemberships)[number]>();
  for (const ms of latestMemberships) {
    const key = ms.member.toString();
    if (!membershipByMember.has(key)) {
      membershipByMember.set(key, ms);
    }
  }

  return {
    items: members.map((m) => {
      const currentMs = membershipByMember.get(m._id.toString());
      return {
        ...formatMemberPayload(m, true),
        currentMembership: currentMs
          ? {
              id: currentMs._id.toString(),
              planName:
                (currentMs.plan as unknown as { name?: string } | null)?.name ?? "Plan",
              startDateKey: currentMs.startDateKey,
              endDateKey: currentMs.endDateKey,
              status: currentMs.status,
              balanceDue: currentMs.balanceDue,
              paymentStatus: currentMs.paymentStatus,
            }
          : null,
      };
    }),
    pagination: buildPaginationMeta(page, limit, total),
  };
}

export async function createMember(
  input: CreateMemberInput,
  actorId: string,
  ipAddress?: string,
) {
  return withOptionalTransaction(async (session) => {
    const dupQuery = Member.exists({
      $or: [{ phone: input.phone }, ...(input.email ? [{ email: input.email }] : [])],
    });
    if (session) dupQuery.session(session);
    if (await dupQuery) {
      throw new AppError(
        "A member with this phone number or email already exists.",
        409,
        "DUPLICATE_RECORD",
      );
    }

    const memberId = await generatePrefixedUniqueCode("WG-M", "memberId", Member, session);
    const [member] = await Member.create(
      [
        {
          memberId,
          fullName: input.fullName,
          phone: input.phone,
          ...(input.email ? { email: input.email } : {}),
          ...(input.age !== undefined ? { age: input.age } : {}),
          ...(input.dateOfBirth ? { dateOfBirth: input.dateOfBirth } : {}),
          ...(input.gender ? { gender: input.gender } : {}),
          ...(input.address ? { address: input.address } : {}),
          ...(input.emergencyContact ? { emergencyContact: input.emergencyContact } : {}),
          ...(input.joinedAt ? { joinedAt: input.joinedAt } : {}),
          ...(input.profileImage ? { profileImage: input.profileImage } : {}),
          ...(input.notes ? { notes: input.notes } : {}),
          membershipStatus: "PENDING",
          createdBy: new mongoose.Types.ObjectId(actorId),
        },
      ],
      session ? { session } : undefined,
    );

    await recordAuditLog({
      userId: actorId,
      action: "MEMBER_CREATED",
      entityType: "Member",
      entityId: member._id.toString(),
      metadata: { memberId: member.memberId, fullName: member.fullName },
      ipAddress,
      session,
    });

    await createNotificationSafe({
      type: "NEW_MEMBER",
      title: "New member registered",
      message: `${member.fullName} (${member.memberId}) joined Warrior Gym.`,
      recipientRole: "OWNER",
      entityType: "Member",
      entityId: member._id.toString(),
      dedupeKey: `new-member:${member._id.toString()}`,
      session,
    });

    return formatMemberPayload(member, true);
  });
}

export async function getMemberDetail(memberObjectId: string) {
  if (!mongoose.Types.ObjectId.isValid(memberObjectId)) {
    throw new AppError("Invalid member identifier.", 400, "INVALID_IDENTIFIER");
  }

  await syncMembershipStatuses();

  const member = await Member.findById(memberObjectId).select("+notes");
  if (!member) {
    throw new AppError("Member not found.", 404, "MEMBER_NOT_FOUND");
  }

  const [memberships, payments, attendance] = await Promise.all([
    Membership.find({ member: member._id })
      .populate("plan", "name planType duration durationUnit price joiningFee")
      .sort({ createdAt: -1 })
      .limit(50)
      .lean(),
    Payment.find({ member: member._id })
      .populate("recordedBy", "name role")
      .populate("membership", "startDateKey endDateKey")
      .sort({ paymentDate: -1, createdAt: -1 })
      .limit(50)
      .lean(),
    Attendance.find({ member: member._id })
      .populate("markedBy", "name role")
      .sort({ checkInAt: -1 })
      .limit(50)
      .lean(),
  ]);

  return {
    member: formatMemberPayload(member, true),
    memberships: memberships.map((ms) => ({
      id: ms._id.toString(),
      plan: ms.plan,
      startDateKey: ms.startDateKey,
      endDateKey: ms.endDateKey,
      amount: ms.amount,
      joiningFee: ms.joiningFee,
      discount: ms.discount,
      finalAmount: ms.finalAmount,
      amountPaid: ms.amountPaid,
      balanceDue: ms.balanceDue,
      paymentStatus: ms.paymentStatus,
      status: ms.status,
      extensionDays: ms.extensionDays,
      cancellationReason: ms.cancellationReason,
      createdAt: ms.createdAt,
    })),
    payments: payments.map((p) => ({
      id: p._id.toString(),
      receiptNumber: p.receiptNumber,
      recordType: p.recordType,
      status: p.status,
      amount: p.amount,
      signedDelta: p.signedDelta,
      paymentMethod: p.paymentMethod,
      paymentDate: p.paymentDate,
      dateKey: p.dateKey,
      transactionReference: p.transactionReference,
      balanceAfter: p.balanceAfter,
      reason: p.reason,
      notes: p.notes,
      recordedBy: p.recordedBy,
    })),
    attendance: attendance.map((a) => ({
      id: a._id.toString(),
      dateKey: a.dateKey,
      checkInAt: a.checkInAt,
      checkOutAt: a.checkOutAt,
      status: a.status,
      source: a.source,
      notes: a.notes,
      markedBy: a.markedBy,
    })),
  };
}

export async function updateMember(
  memberObjectId: string,
  input: UpdateMemberInput,
  actorId: string,
  ipAddress?: string,
) {
  if (!mongoose.Types.ObjectId.isValid(memberObjectId)) {
    throw new AppError("Invalid member identifier.", 400, "INVALID_IDENTIFIER");
  }

  const member = await Member.findById(memberObjectId).select("+notes");
  if (!member) {
    throw new AppError("Member not found.", 404, "MEMBER_NOT_FOUND");
  }

  Object.assign(member, input);
  await member.save();

  await recordAuditLog({
    userId: actorId,
    action: "MEMBER_UPDATED",
    entityType: "Member",
    entityId: member._id.toString(),
    metadata: { updatedFields: Object.keys(input), memberId: member.memberId },
    ipAddress,
  });

  return formatMemberPayload(member, true);
}

export async function suspendMember(
  memberObjectId: string,
  reason: string,
  actorId: string,
  ipAddress?: string,
) {
  if (!mongoose.Types.ObjectId.isValid(memberObjectId)) {
    throw new AppError("Invalid member identifier.", 400, "INVALID_IDENTIFIER");
  }

  const member = await Member.findById(memberObjectId).select("+notes");
  if (!member) {
    throw new AppError("Member not found.", 404, "MEMBER_NOT_FOUND");
  }

  member.membershipStatus = "SUSPENDED";
  member.suspendedReason = reason;
  member.suspendedAt = new Date();
  await member.save();

  await recordAuditLog({
    userId: actorId,
    action: "MEMBER_SUSPENDED",
    entityType: "Member",
    entityId: member._id.toString(),
    metadata: { memberId: member.memberId, reason },
    ipAddress,
  });

  return formatMemberPayload(member, true);
}

export async function reactivateMember(
  memberObjectId: string,
  actorId: string,
  ipAddress?: string,
) {
  if (!mongoose.Types.ObjectId.isValid(memberObjectId)) {
    throw new AppError("Invalid member identifier.", 400, "INVALID_IDENTIFIER");
  }

  await syncMembershipStatuses(true);

  const member = await Member.findById(memberObjectId).select("+notes");
  if (!member) {
    throw new AppError("Member not found.", 404, "MEMBER_NOT_FOUND");
  }

  const [hasActive, hasAny] = await Promise.all([
    Membership.exists({ member: member._id, status: "ACTIVE" }),
    Membership.exists({ member: member._id }),
  ]);

  member.isArchived = false;
  member.archivedAt = undefined;
  member.suspendedReason = undefined;
  member.suspendedAt = undefined;
  member.membershipStatus = hasActive ? "ACTIVE" : hasAny ? "EXPIRED" : "PENDING";
  await member.save();

  await recordAuditLog({
    userId: actorId,
    action: "MEMBER_REACTIVATED",
    entityType: "Member",
    entityId: member._id.toString(),
    metadata: { memberId: member.memberId, restoredStatus: member.membershipStatus },
    ipAddress,
  });

  return formatMemberPayload(member, true);
}

export async function archiveMember(
  memberObjectId: string,
  actorId: string,
  ipAddress?: string,
) {
  if (!mongoose.Types.ObjectId.isValid(memberObjectId)) {
    throw new AppError("Invalid member identifier.", 400, "INVALID_IDENTIFIER");
  }

  const member = await Member.findById(memberObjectId).select("+notes");
  if (!member) {
    throw new AppError("Member not found.", 404, "MEMBER_NOT_FOUND");
  }

  member.isArchived = true;
  member.archivedAt = new Date();
  if (member.membershipStatus !== "SUSPENDED") {
    member.membershipStatus = "INACTIVE";
  }
  await member.save();

  await recordAuditLog({
    userId: actorId,
    action: "MEMBER_ARCHIVED",
    entityType: "Member",
    entityId: member._id.toString(),
    metadata: { memberId: member.memberId },
    ipAddress,
  });

  return formatMemberPayload(member, true);
}
