import mongoose, { type ClientSession } from "mongoose";
import type { z } from "zod";
import type { StaffPermission } from "../constants/permissions.js";
import { AppError } from "../middleware/errorHandler.js";
import { Member } from "../models/Member.js";
import { Membership } from "../models/Membership.js";
import { MembershipPlan } from "../models/MembershipPlan.js";
import { Payment } from "../models/Payment.js";
import {
  addDaysToDateKey,
  calculateMembershipEndDateKey,
  getKolkataDateKey,
  kolkataEndOfDay,
  kolkataStartOfDay,
} from "../utils/date.js";
import { generatePrefixedUniqueCode } from "../utils/idGenerator.js";
import { buildPaginationMeta, parsePagination } from "../utils/pagination.js";
import { withOptionalTransaction } from "../utils/transaction.js";
import {
  assignMembershipSchema,
  renewMembershipSchema,
} from "../validators/gym.validators.js";
import { recordAuditLog } from "./audit.service.js";
import { syncMembershipStatuses } from "./membershipSync.service.js";
import { createNotificationSafe } from "./notification.service.js";
import { getOrCreateGymSettings } from "./settings.service.js";

type AssignMembershipInput = z.infer<typeof assignMembershipSchema>;
type RenewMembershipInput = z.infer<typeof renewMembershipSchema>;

function computePaymentStatus(finalAmount: number, amountPaid: number) {
  if (finalAmount === 0 || amountPaid >= finalAmount) return "PAID" as const;
  if (amountPaid > 0) return "PARTIAL" as const;
  return "PENDING" as const;
}

function resolveMembershipStatusForDates(startDateKey: string, endDateKey: string, todayKey: string) {
  if (endDateKey < todayKey) return "EXPIRED" as const;
  if (startDateKey > todayKey) return "UPCOMING" as const;
  return "ACTIVE" as const;
}

async function createMembershipWithOptionalInitialPayment(params: {
  memberId: string;
  planId: string;
  startDateKey: string;
  discount: number;
  initialPaidAmount: number;
  paymentMethod: "CASH" | "UPI" | "BANK_TRANSFER" | "OTHER";
  transactionReference?: string;
  idempotencyKey?: string;
  notes?: string;
  renewedFromId?: mongoose.Types.ObjectId;
  actorId: string;
  actorRole: string;
  actorPermissions: StaffPermission[];
  ipAddress?: string;
  includeJoiningFee: boolean;
}) {
  if (
    params.initialPaidAmount > 0 &&
    params.actorRole !== "OWNER" &&
    !params.actorPermissions.includes("RECORD_PAYMENTS")
  ) {
    throw new AppError(
      "You need RECORD_PAYMENTS permission to collect fees during assignment.",
      403,
      "FORBIDDEN",
    );
  }

  if (
    !mongoose.Types.ObjectId.isValid(params.memberId) ||
    !mongoose.Types.ObjectId.isValid(params.planId)
  ) {
    throw new AppError("Invalid member or plan identifier.", 400, "INVALID_IDENTIFIER");
  }

  return withOptionalTransaction(async (session: ClientSession | null) => {
    if (params.idempotencyKey) {
      const dupQuery = Payment.findOne({ idempotencyKey: params.idempotencyKey });
      if (session) dupQuery.session(session);
      const existingPayment = await dupQuery;
      if (existingPayment && existingPayment.membership) {
        const msQuery = Membership.findById(existingPayment.membership).populate("plan").populate("member");
        if (session) msQuery.session(session);
        const existingMs = await msQuery;
        if (existingMs) {
          return { membership: existingMs, deduplicated: true };
        }
      }
    }

    const memberQuery = Member.findById(params.memberId);
    if (session) memberQuery.session(session);
    const member = await memberQuery;

    const planQuery = MembershipPlan.findById(params.planId);
    if (session) planQuery.session(session);
    const plan = await planQuery;

    if (!member) throw new AppError("Member not found.", 404, "MEMBER_NOT_FOUND");
    if (member.isArchived) {
      throw new AppError("Cannot assign membership to an archived member.", 400, "MEMBER_ARCHIVED");
    }
    if (!plan || !plan.isActive) {
      throw new AppError("Membership plan not found or inactive.", 404, "PLAN_UNAVAILABLE");
    }

    const todayKey = getKolkataDateKey();
    const endDateKey = calculateMembershipEndDateKey(
      params.startDateKey,
      plan.duration,
      plan.durationUnit,
    );

    const amount = plan.price;
    const joiningFee = params.includeJoiningFee ? plan.joiningFee : 0;
    const gross = amount + joiningFee;

    if (params.discount > gross) {
      throw new AppError("Discount cannot exceed plan amount plus joining fee.", 400, "INVALID_DISCOUNT");
    }

    const finalAmount = Math.max(0, Number((gross - params.discount).toFixed(2)));
    if (params.initialPaidAmount > finalAmount) {
      throw new AppError(
        "Paid amount cannot exceed final payable amount.",
        400,
        "OVERPAYMENT_NOT_ALLOWED",
      );
    }

    const amountPaid = Number(params.initialPaidAmount.toFixed(2));
    const balanceDue = Number((finalAmount - amountPaid).toFixed(2));
    const paymentStatus = computePaymentStatus(finalAmount, amountPaid);
    const status = resolveMembershipStatusForDates(params.startDateKey, endDateKey, todayKey);

    const [membership] = await Membership.create(
      [
        {
          member: member._id,
          plan: plan._id,
          startDate: kolkataStartOfDay(params.startDateKey),
          endDate: kolkataEndOfDay(endDateKey),
          startDateKey: params.startDateKey,
          endDateKey,
          amount,
          joiningFee,
          discount: params.discount,
          finalAmount,
          amountPaid,
          balanceDue,
          paymentStatus,
          status,
          ...(params.renewedFromId ? { renewedFrom: params.renewedFromId } : {}),
          ...(params.notes ? { notes: params.notes } : {}),
          createdBy: new mongoose.Types.ObjectId(params.actorId),
        },
      ],
      session ? { session } : undefined,
    );

    if (status === "ACTIVE" && member.membershipStatus !== "SUSPENDED") {
      member.membershipStatus = "ACTIVE";
      await member.save(session ? { session } : undefined);
    } else if (status === "EXPIRED" && member.membershipStatus === "PENDING") {
      member.membershipStatus = "EXPIRED";
      await member.save(session ? { session } : undefined);
    }

    if (amountPaid > 0) {
      const settings = await getOrCreateGymSettings(session);
      const receiptNumber = await generatePrefixedUniqueCode(
        settings.receiptPrefix,
        "receiptNumber",
        Payment,
        session,
      );

      const [payment] = await Payment.create(
        [
          {
            receiptNumber,
            member: member._id,
            membership: membership._id,
            recordType: "PAYMENT",
            status: "COMPLETED",
            amount: amountPaid,
            signedDelta: amountPaid,
            totalAmountSnapshot: finalAmount,
            balanceAfter: balanceDue,
            paymentMethod: params.paymentMethod,
            paymentDate: new Date(),
            dateKey: todayKey,
            ...(params.transactionReference
              ? { transactionReference: params.transactionReference }
              : {}),
            ...(params.idempotencyKey ? { idempotencyKey: params.idempotencyKey } : {}),
            recordedBy: new mongoose.Types.ObjectId(params.actorId),
            notes: params.notes || `${params.renewedFromId ? "Renewal" : "Initial"} fee payment`,
          },
        ],
        session ? { session } : undefined,
      );

      await recordAuditLog({
        userId: params.actorId,
        action: "PAYMENT_RECORDED",
        entityType: "Payment",
        entityId: payment._id.toString(),
        metadata: {
          memberId: member.memberId,
          membershipId: membership._id.toString(),
          amount: amountPaid,
          balanceAfter: balanceDue,
          paymentMethod: params.paymentMethod,
        },
        ipAddress: params.ipAddress,
        session,
      });

      await createNotificationSafe({
        type: "PAYMENT_RECORDED",
        title: "Payment recorded",
        message: `Received INR ${amountPaid} from ${member.fullName} (${member.memberId}).`,
        recipientRole: "OWNER",
        entityType: "Payment",
        entityId: payment._id.toString(),
        dedupeKey: `payment:${payment._id.toString()}`,
        session,
      });
    }

    await recordAuditLog({
      userId: params.actorId,
      action: params.renewedFromId ? "MEMBERSHIP_RENEWED" : "MEMBERSHIP_ASSIGNED",
      entityType: "Membership",
      entityId: membership._id.toString(),
      metadata: {
        memberId: member.memberId,
        planName: plan.name,
        startDateKey: params.startDateKey,
        endDateKey,
        finalAmount,
        amountPaid,
      },
      ipAddress: params.ipAddress,
      session,
    });

    const populatedQuery = Membership.findById(membership._id)
      .populate("member", "memberId fullName phone membershipStatus")
      .populate("plan", "name planType duration durationUnit price joiningFee");
    if (session) populatedQuery.session(session);
    const populated = await populatedQuery;

    return { membership: populated, deduplicated: false };
  });
}

export async function assignMembership(
  input: AssignMembershipInput,
  actorId: string,
  actorRole: string,
  actorPermissions: StaffPermission[],
  ipAddress?: string,
) {
  const startDateKey = input.startDate ?? getKolkataDateKey();
  return createMembershipWithOptionalInitialPayment({
    memberId: input.memberId,
    planId: input.planId,
    startDateKey,
    discount: input.discount,
    initialPaidAmount: input.initialPaidAmount,
    paymentMethod: input.paymentMethod,
    transactionReference: input.transactionReference,
    idempotencyKey: input.idempotencyKey,
    notes: input.notes,
    actorId,
    actorRole,
    actorPermissions,
    ipAddress,
    includeJoiningFee: true,
  });
}

export async function renewMembership(
  membershipId: string,
  input: RenewMembershipInput,
  actorId: string,
  actorRole: string,
  actorPermissions: StaffPermission[],
  ipAddress?: string,
) {
  if (!mongoose.Types.ObjectId.isValid(membershipId)) {
    throw new AppError("Invalid membership identifier.", 400, "INVALID_IDENTIFIER");
  }

  await syncMembershipStatuses(true);

  const previous = await Membership.findById(membershipId);
  if (!previous) {
    throw new AppError("Previous membership not found.", 404, "MEMBERSHIP_NOT_FOUND");
  }

  const todayKey = getKolkataDateKey();
  const defaultStart =
    previous.status === "ACTIVE" && previous.endDateKey >= todayKey
      ? addDaysToDateKey(previous.endDateKey, 1)
      : todayKey;

  return createMembershipWithOptionalInitialPayment({
    memberId: previous.member.toString(),
    planId: input.planId ?? previous.plan.toString(),
    startDateKey: input.startDate ?? defaultStart,
    discount: input.discount,
    initialPaidAmount: input.initialPaidAmount,
    paymentMethod: input.paymentMethod,
    transactionReference: input.transactionReference,
    idempotencyKey: input.idempotencyKey,
    notes: input.notes,
    renewedFromId: previous._id,
    actorId,
    actorRole,
    actorPermissions,
    ipAddress,
    includeJoiningFee: false,
  });
}

export async function extendMembership(
  membershipId: string,
  extraDays: number,
  notes: string | undefined,
  actorId: string,
  ipAddress?: string,
) {
  if (!mongoose.Types.ObjectId.isValid(membershipId)) {
    throw new AppError("Invalid membership identifier.", 400, "INVALID_IDENTIFIER");
  }

  await syncMembershipStatuses(true);

  return withOptionalTransaction(async (session) => {
    const msQuery = Membership.findById(membershipId);
    if (session) msQuery.session(session);
    const membership = await msQuery;
    if (!membership) {
      throw new AppError("Membership not found.", 404, "MEMBERSHIP_NOT_FOUND");
    }
    if (membership.status === "CANCELLED") {
      throw new AppError("Cannot extend a cancelled membership.", 400, "MEMBERSHIP_CANCELLED");
    }

    const todayKey = getKolkataDateKey();
    const baseEndKey =
      membership.endDateKey >= todayKey ? membership.endDateKey : addDaysToDateKey(todayKey, -1);
    const nextEndKey = addDaysToDateKey(baseEndKey, extraDays);

    membership.endDateKey = nextEndKey;
    membership.endDate = kolkataEndOfDay(nextEndKey);
    membership.extensionDays += extraDays;
    if (nextEndKey >= todayKey && membership.startDateKey <= todayKey) {
      membership.status = "ACTIVE";
    }
    if (notes) {
      membership.notes = notes;
    }
    await membership.save(session ? { session } : undefined);

    if (membership.status === "ACTIVE") {
      const mQuery = Member.findById(membership.member);
      if (session) mQuery.session(session);
      const member = await mQuery;
      if (member && member.membershipStatus !== "SUSPENDED" && !member.isArchived) {
        member.membershipStatus = "ACTIVE";
        await member.save(session ? { session } : undefined);
      }
    }

    await recordAuditLog({
      userId: actorId,
      action: "MEMBERSHIP_EXTENDED",
      entityType: "Membership",
      entityId: membership._id.toString(),
      metadata: { extraDays, newEndDateKey: nextEndKey },
      ipAddress,
      session,
    });

    const populated = Membership.findById(membership._id)
      .populate("member", "memberId fullName phone membershipStatus")
      .populate("plan", "name duration durationUnit");
    if (session) populated.session(session);
    return populated;
  });
}

export async function cancelMembership(
  membershipId: string,
  reason: string,
  actorId: string,
  ipAddress?: string,
) {
  if (!mongoose.Types.ObjectId.isValid(membershipId)) {
    throw new AppError("Invalid membership identifier.", 400, "INVALID_IDENTIFIER");
  }

  return withOptionalTransaction(async (session) => {
    const msQuery = Membership.findById(membershipId);
    if (session) msQuery.session(session);
    const membership = await msQuery;
    if (!membership) {
      throw new AppError("Membership not found.", 404, "MEMBERSHIP_NOT_FOUND");
    }
    if (membership.status === "CANCELLED") {
      throw new AppError("Membership is already cancelled.", 400, "ALREADY_CANCELLED");
    }

    membership.status = "CANCELLED";
    membership.cancellationReason = reason;
    membership.cancelledAt = new Date();
    membership.cancelledBy = new mongoose.Types.ObjectId(actorId);
    await membership.save(session ? { session } : undefined);

    const activeCheck = Membership.exists({
      member: membership.member,
      _id: { $ne: membership._id },
      status: "ACTIVE",
    });
    if (session) activeCheck.session(session);
    const stillActive = await activeCheck;

    if (!stillActive) {
      const mQuery = Member.findById(membership.member);
      if (session) mQuery.session(session);
      const member = await mQuery;
      if (member && member.membershipStatus === "ACTIVE") {
        member.membershipStatus = "CANCELLED";
        await member.save(session ? { session } : undefined);
      }
    }

    await recordAuditLog({
      userId: actorId,
      action: "MEMBERSHIP_CANCELLED",
      entityType: "Membership",
      entityId: membership._id.toString(),
      metadata: { reason },
      ipAddress,
      session,
    });

    const populated = Membership.findById(membership._id)
      .populate("member", "memberId fullName phone membershipStatus")
      .populate("plan", "name duration durationUnit");
    if (session) populated.session(session);
    return populated;
  });
}

export async function listMemberships(query: Record<string, unknown>) {
  await syncMembershipStatuses();

  const { page, limit, skip } = parsePagination(query);
  const status = typeof query.status === "string" ? query.status.trim().toUpperCase() : "ALL";
  const memberId = typeof query.memberId === "string" ? query.memberId.trim() : "";
  const balanceDueOnly = query.balanceDueOnly === "true";

  const filter: Record<string, unknown> = {};
  const todayKey = getKolkataDateKey();

  if (memberId && mongoose.Types.ObjectId.isValid(memberId)) {
    filter.member = new mongoose.Types.ObjectId(memberId);
  }

  if (status === "EXPIRING_SOON") {
    const settings = await getOrCreateGymSettings();
    const soonKey = addDaysToDateKey(todayKey, settings.expiryReminderDays);
    filter.status = "ACTIVE";
    filter.endDateKey = { $gte: todayKey, $lte: soonKey };
  } else if (status && status !== "ALL") {
    filter.status = status;
  }

  if (balanceDueOnly) {
    filter.balanceDue = { $gt: 0 };
    filter.status = { $ne: "CANCELLED" };
  }

  const [items, total] = await Promise.all([
    Membership.find(filter)
      .populate("member", "memberId fullName phone membershipStatus isArchived")
      .populate("plan", "name planType duration durationUnit price joiningFee")
      .sort({ endDateKey: status === "EXPIRING_SOON" ? 1 : -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Membership.countDocuments(filter),
  ]);

  return {
    items: items.map((ms) => ({
      id: ms._id.toString(),
      member: ms.member,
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
      renewedFrom: ms.renewedFrom?.toString(),
      createdAt: ms.createdAt,
    })),
    pagination: buildPaginationMeta(page, limit, total),
  };
}

export async function getMembershipDetail(membershipId: string) {
  if (!mongoose.Types.ObjectId.isValid(membershipId)) {
    throw new AppError("Invalid membership identifier.", 400, "INVALID_IDENTIFIER");
  }

  await syncMembershipStatuses();

  const membership = await Membership.findById(membershipId)
    .populate("member", "memberId fullName phone email membershipStatus")
    .populate("plan", "name planType duration durationUnit price joiningFee")
    .lean();
  if (!membership) {
    throw new AppError("Membership not found.", 404, "MEMBERSHIP_NOT_FOUND");
  }

  const payments = await Payment.find({ membership: membership._id })
    .populate("recordedBy", "name role")
    .sort({ paymentDate: -1 })
    .lean();

  return {
    membership: {
      id: membership._id.toString(),
      member: membership.member,
      plan: membership.plan,
      startDateKey: membership.startDateKey,
      endDateKey: membership.endDateKey,
      amount: membership.amount,
      joiningFee: membership.joiningFee,
      discount: membership.discount,
      finalAmount: membership.finalAmount,
      amountPaid: membership.amountPaid,
      balanceDue: membership.balanceDue,
      paymentStatus: membership.paymentStatus,
      status: membership.status,
      extensionDays: membership.extensionDays,
      cancellationReason: membership.cancellationReason,
      notes: membership.notes,
      createdAt: membership.createdAt,
    },
    payments,
  };
}
