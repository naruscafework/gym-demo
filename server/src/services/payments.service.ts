import mongoose from "mongoose";
import type { z } from "zod";
import { AppError } from "../middleware/errorHandler.js";
import { Member } from "../models/Member.js";
import { Membership } from "../models/Membership.js";
import { Payment, type PaymentMethod } from "../models/Payment.js";
import {
  getKolkataDateKey,
  getKolkataMonthKey,
  getMonthDateKeyRange,
  isValidDateKey,
  toKolkataDateKey,
} from "../utils/date.js";
import { escapeRegex, generatePrefixedUniqueCode } from "../utils/idGenerator.js";
import { buildPaginationMeta, parsePagination } from "../utils/pagination.js";
import { withOptionalTransaction } from "../utils/transaction.js";
import type { recordPaymentSchema } from "../validators/gym.validators.js";
import { recordAuditLog } from "./audit.service.js";
import { createNotificationSafe } from "./notification.service.js";
import { getOrCreateGymSettings } from "./settings.service.js";

type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;

function recomputeMembershipPaymentStatus(finalAmount: number, amountPaid: number) {
  if (amountPaid <= 0 && finalAmount > 0) return "PENDING" as const;
  if (amountPaid >= finalAmount) return "PAID" as const;
  return "PARTIAL" as const;
}

export async function recordManualPayment(
  input: RecordPaymentInput,
  actorId: string,
  ipAddress?: string,
) {
  if (!mongoose.Types.ObjectId.isValid(input.memberId)) {
    throw new AppError("Invalid member identifier.", 400, "INVALID_IDENTIFIER");
  }
  if (input.membershipId && !mongoose.Types.ObjectId.isValid(input.membershipId)) {
    throw new AppError("Invalid membership identifier.", 400, "INVALID_IDENTIFIER");
  }

  return withOptionalTransaction(async (session) => {
    if (input.idempotencyKey) {
      const dupQuery = Payment.findOne({ idempotencyKey: input.idempotencyKey })
        .populate("member", "memberId fullName phone")
        .populate("membership", "startDateKey endDateKey finalAmount amountPaid balanceDue paymentStatus");
      if (session) dupQuery.session(session);
      const existing = await dupQuery;
      if (existing) {
        return { payment: existing, deduplicated: true };
      }
    }

    const memberQuery = Member.findById(input.memberId);
    if (session) memberQuery.session(session);
    const member = await memberQuery;
    if (!member) {
      throw new AppError("Member not found.", 404, "MEMBER_NOT_FOUND");
    }

    let membership = null;
    if (input.membershipId) {
      const msQuery = Membership.findOne({
        _id: new mongoose.Types.ObjectId(input.membershipId),
        member: member._id,
      });
      if (session) msQuery.session(session);
      membership = await msQuery;
      if (!membership) {
        throw new AppError("Membership not found for this member.", 404, "MEMBERSHIP_NOT_FOUND");
      }
    } else {
      const latestDueQuery = Membership.findOne({
        member: member._id,
        status: { $ne: "CANCELLED" },
        balanceDue: { $gt: 0 },
      }).sort({ createdAt: -1 });
      if (session) latestDueQuery.session(session);
      membership = await latestDueQuery;
    }

    let totalSnapshot: number | undefined;
    let balanceAfter: number | undefined;

    if (membership) {
      if (membership.status === "CANCELLED") {
        throw new AppError("Cannot record payment on a cancelled membership.", 400, "MEMBERSHIP_CANCELLED");
      }
      if (input.amount > membership.balanceDue) {
        throw new AppError(
          `Payment exceeds outstanding balance of INR ${membership.balanceDue}.`,
          400,
          "OVERPAYMENT_NOT_ALLOWED",
        );
      }

      membership.amountPaid = Number((membership.amountPaid + input.amount).toFixed(2));
      membership.balanceDue = Number(
        Math.max(0, membership.finalAmount - membership.amountPaid).toFixed(2),
      );
      membership.paymentStatus = recomputeMembershipPaymentStatus(
        membership.finalAmount,
        membership.amountPaid,
      );
      await membership.save(session ? { session } : undefined);

      totalSnapshot = membership.finalAmount;
      balanceAfter = membership.balanceDue;
    }

    const settings = await getOrCreateGymSettings(session);
    const receiptNumber = await generatePrefixedUniqueCode(
      settings.receiptPrefix,
      "receiptNumber",
      Payment,
      session,
    );
    const paymentDate = input.paymentDate ?? new Date();
    const dateKey = toKolkataDateKey(paymentDate);

    const [payment] = await Payment.create(
      [
        {
          receiptNumber,
          member: member._id,
          ...(membership ? { membership: membership._id } : {}),
          recordType: "PAYMENT",
          status: "COMPLETED",
          amount: Number(input.amount.toFixed(2)),
          signedDelta: Number(input.amount.toFixed(2)),
          ...(totalSnapshot !== undefined ? { totalAmountSnapshot: totalSnapshot } : {}),
          ...(balanceAfter !== undefined ? { balanceAfter } : {}),
          paymentMethod: input.paymentMethod,
          paymentDate,
          dateKey,
          ...(input.transactionReference ? { transactionReference: input.transactionReference } : {}),
          ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
          recordedBy: new mongoose.Types.ObjectId(actorId),
          ...(input.notes ? { notes: input.notes } : {}),
        },
      ],
      session ? { session } : undefined,
    );

    await recordAuditLog({
      userId: actorId,
      action: "PAYMENT_RECORDED",
      entityType: "Payment",
      entityId: payment._id.toString(),
      metadata: {
        receiptNumber,
        memberId: member.memberId,
        amount: payment.amount,
        paymentMethod: payment.paymentMethod,
        balanceAfter,
      },
      ipAddress,
      session,
    });

    await createNotificationSafe({
      type: "PAYMENT_RECORDED",
      title: "Payment recorded",
      message: `INR ${payment.amount} (${payment.paymentMethod}) recorded for ${member.fullName}.`,
      recipientRole: "OWNER",
      entityType: "Payment",
      entityId: payment._id.toString(),
      dedupeKey: `payment:${payment._id.toString()}`,
      session,
    });

    const populated = await (session
      ? Payment.findById(payment._id)
          .populate("member", "memberId fullName phone")
          .populate("membership", "startDateKey endDateKey finalAmount amountPaid balanceDue paymentStatus")
          .populate("recordedBy", "name role")
          .session(session)
      : Payment.findById(payment._id)
          .populate("member", "memberId fullName phone")
          .populate("membership", "startDateKey endDateKey finalAmount amountPaid balanceDue paymentStatus")
          .populate("recordedBy", "name role"));

    return { payment: populated, deduplicated: false };
  });
}

export async function correctPaymentRecord(
  paymentId: string,
  input: { correctedAmount: number; paymentMethod?: PaymentMethod; reason: string },
  actorId: string,
  ipAddress?: string,
) {
  if (!mongoose.Types.ObjectId.isValid(paymentId)) {
    throw new AppError("Invalid payment identifier.", 400, "INVALID_IDENTIFIER");
  }

  return withOptionalTransaction(async (session) => {
    const origQuery = Payment.findById(paymentId);
    if (session) origQuery.session(session);
    const original = await origQuery;
    if (!original) {
      throw new AppError("Payment record not found.", 404, "PAYMENT_NOT_FOUND");
    }
    if (original.recordType !== "PAYMENT") {
      throw new AppError("Only primary payment records can be corrected.", 400, "INVALID_CORRECTION");
    }
    if (original.status === "REFUNDED") {
      throw new AppError("Cannot correct an already refunded payment.", 400, "PAYMENT_REFUNDED");
    }

    const delta = Number((input.correctedAmount - original.amount).toFixed(2));
    if (delta === 0) {
      throw new AppError("Corrected amount equals current amount.", 400, "NO_CHANGE");
    }

    let balanceAfter = original.balanceAfter;
    if (original.membership) {
      const msQuery = Membership.findById(original.membership);
      if (session) msQuery.session(session);
      const membership = await msQuery;
      if (membership) {
        const nextPaid = Number((membership.amountPaid + delta).toFixed(2));
        if (nextPaid < 0 || nextPaid > membership.finalAmount) {
          throw new AppError(
            "Corrected amount produces invalid membership balance.",
            400,
            "INVALID_BALANCE",
          );
        }
        membership.amountPaid = nextPaid;
        membership.balanceDue = Number(Math.max(0, membership.finalAmount - nextPaid).toFixed(2));
        membership.paymentStatus = recomputeMembershipPaymentStatus(
          membership.finalAmount,
          membership.amountPaid,
        );
        await membership.save(session ? { session } : undefined);
        balanceAfter = membership.balanceDue;
      }
    }

    original.status = "CORRECTED";
    await original.save(session ? { session } : undefined);

    const todayKey = getKolkataDateKey();
    const settings = await getOrCreateGymSettings(session);
    const receiptNumber = await generatePrefixedUniqueCode(
      settings.receiptPrefix,
      "receiptNumber",
      Payment,
      session,
    );

    const [adjustment] = await Payment.create(
      [
        {
          receiptNumber,
          member: original.member,
          ...(original.membership ? { membership: original.membership } : {}),
          recordType: "CORRECTION",
          status: "COMPLETED",
          amount: Math.abs(delta),
          signedDelta: delta,
          ...(original.totalAmountSnapshot !== undefined
            ? { totalAmountSnapshot: original.totalAmountSnapshot }
            : {}),
          ...(balanceAfter !== undefined ? { balanceAfter } : {}),
          paymentMethod: input.paymentMethod ?? original.paymentMethod,
          paymentDate: new Date(),
          dateKey: todayKey,
          relatedPayment: original._id,
          reason: input.reason,
          recordedBy: new mongoose.Types.ObjectId(actorId),
          notes: `Correction on ${original.receiptNumber ?? original._id.toString()}: ${input.reason}`,
        },
      ],
      session ? { session } : undefined,
    );

    await recordAuditLog({
      userId: actorId,
      action: "PAYMENT_CORRECTED",
      entityType: "Payment",
      entityId: original._id.toString(),
      metadata: {
        originalAmount: original.amount,
        correctedAmount: input.correctedAmount,
        signedDelta: delta,
        reason: input.reason,
        adjustmentId: adjustment._id.toString(),
      },
      ipAddress,
      session,
    });

    return { original, adjustment };
  });
}

export async function refundPaymentRecord(
  paymentId: string,
  input: {
    amount: number;
    paymentMethod: PaymentMethod;
    reason: string;
    transactionReference?: string;
  },
  actorId: string,
  ipAddress?: string,
) {
  if (!mongoose.Types.ObjectId.isValid(paymentId)) {
    throw new AppError("Invalid payment identifier.", 400, "INVALID_IDENTIFIER");
  }

  return withOptionalTransaction(async (session) => {
    const origQuery = Payment.findById(paymentId);
    if (session) origQuery.session(session);
    const original = await origQuery;
    if (!original) {
      throw new AppError("Payment record not found.", 404, "PAYMENT_NOT_FOUND");
    }
    if (original.recordType !== "PAYMENT") {
      throw new AppError("Only payment records can be refunded.", 400, "INVALID_REFUND");
    }

    const priorRefundsQuery = Payment.find({
      relatedPayment: original._id,
      recordType: "REFUND",
    });
    if (session) priorRefundsQuery.session(session);
    const priorRefunds = await priorRefundsQuery;
    const alreadyRefunded = priorRefunds.reduce((sum, r) => sum + r.amount, 0);
    const refundableRemaining = Number((original.amount - alreadyRefunded).toFixed(2));

    if (input.amount > refundableRemaining) {
      throw new AppError(
        `Refund exceeds remaining refundable amount of INR ${refundableRemaining}.`,
        400,
        "REFUND_EXCEEDS_PAYMENT",
      );
    }

    let balanceAfter = original.balanceAfter;
    if (original.membership) {
      const msQuery = Membership.findById(original.membership);
      if (session) msQuery.session(session);
      const membership = await msQuery;
      if (membership) {
        const nextPaid = Number(Math.max(0, membership.amountPaid - input.amount).toFixed(2));
        membership.amountPaid = nextPaid;
        membership.balanceDue = Number(Math.max(0, membership.finalAmount - nextPaid).toFixed(2));
        membership.paymentStatus = nextPaid === 0 ? "REFUNDED" : "PARTIAL";
        await membership.save(session ? { session } : undefined);
        balanceAfter = membership.balanceDue;
      }
    }

    if (input.amount === refundableRemaining) {
      original.status = "REFUNDED";
      await original.save(session ? { session } : undefined);
    }

    const todayKey = getKolkataDateKey();
    const settings = await getOrCreateGymSettings(session);
    const receiptNumber = await generatePrefixedUniqueCode(
      settings.receiptPrefix,
      "receiptNumber",
      Payment,
      session,
    );

    const [refund] = await Payment.create(
      [
        {
          receiptNumber,
          member: original.member,
          ...(original.membership ? { membership: original.membership } : {}),
          recordType: "REFUND",
          status: "COMPLETED",
          amount: Number(input.amount.toFixed(2)),
          signedDelta: -Number(input.amount.toFixed(2)),
          ...(original.totalAmountSnapshot !== undefined
            ? { totalAmountSnapshot: original.totalAmountSnapshot }
            : {}),
          ...(balanceAfter !== undefined ? { balanceAfter } : {}),
          paymentMethod: input.paymentMethod,
          paymentDate: new Date(),
          dateKey: todayKey,
          ...(input.transactionReference ? { transactionReference: input.transactionReference } : {}),
          relatedPayment: original._id,
          reason: input.reason,
          recordedBy: new mongoose.Types.ObjectId(actorId),
          notes: `Refund for ${original.receiptNumber ?? original._id.toString()}: ${input.reason}`,
        },
      ],
      session ? { session } : undefined,
    );

    await recordAuditLog({
      userId: actorId,
      action: "PAYMENT_REFUNDED",
      entityType: "Payment",
      entityId: refund._id.toString(),
      metadata: {
        originalPaymentId: original._id.toString(),
        refundAmount: input.amount,
        reason: input.reason,
      },
      ipAddress,
      session,
    });

    return refund;
  });
}

export async function listPayments(query: Record<string, unknown>) {
  const { page, limit, skip } = parsePagination(query);
  const method = typeof query.method === "string" ? query.method.trim().toUpperCase() : "ALL";
  const recordType =
    typeof query.recordType === "string" ? query.recordType.trim().toUpperCase() : "ALL";
  const from = typeof query.from === "string" && isValidDateKey(query.from) ? query.from : undefined;
  const to = typeof query.to === "string" && isValidDateKey(query.to) ? query.to : undefined;
  const search = typeof query.search === "string" ? query.search.trim() : "";

  const filter: Record<string, unknown> = {};
  if (method && method !== "ALL") filter.paymentMethod = method;
  if (recordType && recordType !== "ALL") filter.recordType = recordType;
  if (from || to) {
    filter.dateKey = {
      ...(from ? { $gte: from } : {}),
      ...(to ? { $lte: to } : {}),
    };
  }

  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    const matchedMembers = await Member.find(
      { $or: [{ fullName: regex }, { phone: regex }, { memberId: regex }] },
      { _id: 1 },
    ).lean();
    filter.$or = [
      { receiptNumber: regex },
      { transactionReference: regex },
      ...(matchedMembers.length > 0
        ? [{ member: { $in: matchedMembers.map((m) => m._id) } }]
        : []),
    ];
  }

  const todayKey = getKolkataDateKey();
  const monthRange = getMonthDateKeyRange(getKolkataMonthKey());

  const [items, total, filteredSumAgg, todayAgg, monthAgg] = await Promise.all([
    Payment.find(filter)
      .populate("member", "memberId fullName phone")
      .populate("membership", "startDateKey endDateKey finalAmount amountPaid balanceDue paymentStatus")
      .populate("recordedBy", "name role")
      .sort({ paymentDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Payment.countDocuments(filter),
    Payment.aggregate([
      { $match: filter },
      { $group: { _id: null, netTotal: { $sum: "$signedDelta" } } },
    ]),
    Payment.aggregate([
      { $match: { dateKey: todayKey } },
      { $group: { _id: null, total: { $sum: "$signedDelta" } } },
    ]),
    Payment.aggregate([
      { $match: { dateKey: { $gte: monthRange.startKey, $lte: monthRange.endKey } } },
      { $group: { _id: null, total: { $sum: "$signedDelta" } } },
    ]),
  ]);

  return {
    items: items.map((p) => ({
      id: p._id.toString(),
      receiptNumber: p.receiptNumber,
      recordType: p.recordType,
      status: p.status,
      amount: p.amount,
      signedDelta: p.signedDelta,
      totalAmountSnapshot: p.totalAmountSnapshot,
      balanceAfter: p.balanceAfter,
      paymentMethod: p.paymentMethod,
      paymentDate: p.paymentDate,
      dateKey: p.dateKey,
      transactionReference: p.transactionReference,
      reason: p.reason,
      notes: p.notes,
      member: p.member,
      membership: p.membership,
      recordedBy: p.recordedBy,
    })),
    summary: {
      filteredNetTotal: (filteredSumAgg[0]?.netTotal as number | undefined) ?? 0,
      todayCollection: (todayAgg[0]?.total as number | undefined) ?? 0,
      monthlyCollection: (monthAgg[0]?.total as number | undefined) ?? 0,
    },
    pagination: buildPaginationMeta(page, limit, total),
  };
}

export async function listOutstandingBalances(query: Record<string, unknown>) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {
    balanceDue: { $gt: 0 },
    status: { $ne: "CANCELLED" as const },
  };

  const [items, total, sumAgg] = await Promise.all([
    Membership.find(filter)
      .populate("member", "memberId fullName phone membershipStatus")
      .populate("plan", "name duration durationUnit")
      .sort({ balanceDue: -1, endDateKey: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Membership.countDocuments(filter),
    Membership.aggregate([
      { $match: filter },
      { $group: { _id: null, totalOutstanding: { $sum: "$balanceDue" } } },
    ]),
  ]);

  return {
    totalOutstanding: (sumAgg[0]?.totalOutstanding as number | undefined) ?? 0,
    items: items.map((ms) => ({
      id: ms._id.toString(),
      member: ms.member,
      plan: ms.plan,
      startDateKey: ms.startDateKey,
      endDateKey: ms.endDateKey,
      finalAmount: ms.finalAmount,
      amountPaid: ms.amountPaid,
      balanceDue: ms.balanceDue,
      paymentStatus: ms.paymentStatus,
      status: ms.status,
    })),
    pagination: buildPaginationMeta(page, limit, total),
  };
}

export async function getPaymentReceipt(paymentId: string) {
  if (!mongoose.Types.ObjectId.isValid(paymentId)) {
    throw new AppError("Invalid payment identifier.", 400, "INVALID_IDENTIFIER");
  }

  const [payment, settings] = await Promise.all([
    Payment.findById(paymentId)
      .populate("member", "memberId fullName phone email address")
      .populate({
        path: "membership",
        select: "startDateKey endDateKey finalAmount amountPaid balanceDue paymentStatus plan",
        populate: { path: "plan", select: "name duration durationUnit" },
      })
      .populate("recordedBy", "name role")
      .lean(),
    getOrCreateGymSettings(),
  ]);

  if (!payment) {
    throw new AppError("Payment not found.", 404, "PAYMENT_NOT_FOUND");
  }

  return {
    receipt: {
      id: payment._id.toString(),
      receiptNumber: payment.receiptNumber,
      recordType: payment.recordType,
      status: payment.status,
      amount: payment.amount,
      signedDelta: payment.signedDelta,
      totalAmountSnapshot: payment.totalAmountSnapshot,
      balanceAfter: payment.balanceAfter,
      paymentMethod: payment.paymentMethod,
      paymentDate: payment.paymentDate,
      dateKey: payment.dateKey,
      transactionReference: payment.transactionReference,
      notes: payment.notes,
      reason: payment.reason,
      member: payment.member,
      membership: payment.membership,
      recordedBy: payment.recordedBy,
    },
    gym: {
      gymName: settings.gymName,
      contactPhone: settings.contactPhone,
      contactEmail: settings.contactEmail,
      address: settings.address,
      currency: settings.currency,
      receiptFooterNote: settings.receiptFooterNote,
    },
  };
}
