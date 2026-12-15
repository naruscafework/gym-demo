import type { Request, Response } from "express";
import { Router } from "express";
import { authenticate, requirePermission } from "../middleware/auth.js";
import { Attendance } from "../models/Attendance.js";
import { Expense } from "../models/Expense.js";
import { Member } from "../models/Member.js";
import { Membership } from "../models/Membership.js";
import { Payment } from "../models/Payment.js";
import { syncMembershipStatuses } from "../services/membershipSync.service.js";
import {
  addDaysToDateKey,
  getKolkataDateKey,
  isValidDateKey,
  kolkataEndOfDay,
  kolkataStartOfDay,
} from "../utils/date.js";

const reportsRouter = Router();

reportsRouter.use(authenticate, requirePermission("VIEW_REPORTS"));

function csvSafeCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  const escaped = formulaSafe.replace(/"/g, '""');
  return `"${escaped}"`;
}

function parseDateRange(query: Record<string, unknown>) {
  const todayKey = getKolkataDateKey();
  const defaultFrom = addDaysToDateKey(todayKey, -29);
  const from =
    typeof query.from === "string" && isValidDateKey(query.from) ? query.from : defaultFrom;
  const to =
    typeof query.to === "string" && isValidDateKey(query.to) ? query.to : todayKey;
  return {
    from: from <= to ? from : to,
    to: from <= to ? to : from,
  };
}

reportsRouter.get("/overview", async (req: Request, res: Response) => {
  await syncMembershipStatuses();
  const { from, to } = parseDateRange(req.query as Record<string, unknown>);
  const startDt = kolkataStartOfDay(from);
  const endDt = kolkataEndOfDay(to);

  const [
    totalMembers,
    activeMembers,
    expiredMembers,
    suspendedMembers,
    newRegistrations,
    attendanceDaily,
    paymentTotalsAgg,
    paymentByMethod,
    paymentDaily,
    outstandingAgg,
    expenseByCategory,
    expenseDaily,
  ] = await Promise.all([
    Member.countDocuments({ isArchived: false }),
    Member.countDocuments({ isArchived: false, membershipStatus: "ACTIVE" }),
    Member.countDocuments({ isArchived: false, membershipStatus: "EXPIRED" }),
    Member.countDocuments({ isArchived: false, membershipStatus: "SUSPENDED" }),
    Member.countDocuments({
      isArchived: false,
      joinedAt: { $gte: startDt, $lte: endDt },
    }),
    Attendance.aggregate([
      { $match: { dateKey: { $gte: from, $lte: to } } },
      { $group: { _id: "$dateKey", count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    Payment.aggregate([
      { $match: { dateKey: { $gte: from, $lte: to } } },
      {
        $group: {
          _id: null,
          netCollection: { $sum: "$signedDelta" },
          grossPayments: {
            $sum: { $cond: [{ $eq: ["$recordType", "PAYMENT"] }, "$amount", 0] },
          },
          totalRefunds: {
            $sum: { $cond: [{ $eq: ["$recordType", "REFUND"] }, "$amount", 0] },
          },
          transactionCount: { $sum: 1 },
        },
      },
    ]),
    Payment.aggregate([
      { $match: { dateKey: { $gte: from, $lte: to } } },
      {
        $group: {
          _id: "$paymentMethod",
          netTotal: { $sum: "$signedDelta" },
          count: { $sum: 1 },
        },
      },
      { $sort: { netTotal: -1 } },
    ]),
    Payment.aggregate([
      { $match: { dateKey: { $gte: from, $lte: to } } },
      {
        $group: {
          _id: "$dateKey",
          netTotal: { $sum: "$signedDelta" },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Membership.aggregate([
      { $match: { balanceDue: { $gt: 0 }, status: { $ne: "CANCELLED" } } },
      { $group: { _id: null, totalOutstanding: { $sum: "$balanceDue" } } },
    ]),
    Expense.aggregate([
      { $match: { dateKey: { $gte: from, $lte: to } } },
      {
        $group: {
          _id: "$category",
          total: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
      { $sort: { total: -1 } },
    ]),
    Expense.aggregate([
      { $match: { dateKey: { $gte: from, $lte: to } } },
      { $group: { _id: "$dateKey", total: { $sum: "$amount" } } },
      { $sort: { _id: 1 } },
    ]),
  ]);

  const paymentSummary = paymentTotalsAgg[0] ?? {
    netCollection: 0,
    grossPayments: 0,
    totalRefunds: 0,
    transactionCount: 0,
  };
  const totalExpenses = expenseByCategory.reduce(
    (sum, item) => sum + (item.total as number),
    0,
  );
  const totalCheckIns = attendanceDaily.reduce((sum, d) => sum + (d.count as number), 0);

  res.status(200).json({
    status: "ok",
    data: {
      range: { from, to },
      members: {
        totalMembers,
        activeMembers,
        expiredMembers,
        suspendedMembers,
        newRegistrations,
      },
      attendance: {
        totalCheckIns,
        daily: attendanceDaily.map((d) => ({
          dateKey: d._id as string,
          count: d.count as number,
        })),
      },
      payments: {
        netCollection: Number(paymentSummary.netCollection),
        grossPayments: Number(paymentSummary.grossPayments),
        totalRefunds: Number(paymentSummary.totalRefunds),
        transactionCount: Number(paymentSummary.transactionCount),
        outstandingFees: (outstandingAgg[0]?.totalOutstanding as number | undefined) ?? 0,
        byMethod: paymentByMethod.map((m) => ({
          method: m._id as string,
          netTotal: m.netTotal as number,
          count: m.count as number,
        })),
        daily: paymentDaily.map((d) => ({
          dateKey: d._id as string,
          netTotal: d.netTotal as number,
          count: d.count as number,
        })),
      },
      expenses: {
        totalExpenses,
        netSurplus: Number((Number(paymentSummary.netCollection) - totalExpenses).toFixed(2)),
        byCategory: expenseByCategory.map((c) => ({
          category: c._id as string,
          total: c.total as number,
          count: c.count as number,
        })),
        daily: expenseDaily.map((d) => ({
          dateKey: d._id as string,
          total: d.total as number,
        })),
      },
    },
  });
});

reportsRouter.get("/export", async (req: Request, res: Response) => {
  const reportType =
    typeof req.query.type === "string" ? req.query.type.trim().toLowerCase() : "payments";
  const { from, to } = parseDateRange(req.query as Record<string, unknown>);

  let headers: string[] = [];
  let rows: string[][] = [];

  if (reportType === "members") {
    headers = ["Member ID", "Full Name", "Phone", "Email", "Status", "Archived", "Joined At"];
    const members = await Member.find().sort({ joinedAt: -1 }).limit(2000).lean();
    rows = members.map((m) => [
      m.memberId,
      m.fullName,
      m.phone,
      m.email ?? "",
      m.membershipStatus,
      String(m.isArchived),
      m.joinedAt.toISOString(),
    ]);
  } else if (reportType === "attendance") {
    headers = ["Date", "Member ID", "Member Name", "Status", "Source", "Check In", "Check Out"];
    const items = await Attendance.find({ dateKey: { $gte: from, $lte: to } })
      .populate("member", "memberId fullName")
      .sort({ dateKey: -1, checkInAt: -1 })
      .limit(5000)
      .lean();
    rows = items.map((a) => {
      const m = a.member as unknown as { memberId?: string; fullName?: string } | null;
      return [
        a.dateKey,
        m?.memberId ?? "",
        m?.fullName ?? "",
        a.status,
        a.source,
        a.checkInAt.toISOString(),
        a.checkOutAt ? a.checkOutAt.toISOString() : "",
      ];
    });
  } else if (reportType === "expenses") {
    headers = ["Date", "Title", "Category", "Amount (INR)", "Method", "Description"];
    const items = await Expense.find({ dateKey: { $gte: from, $lte: to } })
      .sort({ dateKey: -1 })
      .limit(5000)
      .lean();
    rows = items.map((e) => [
      e.dateKey,
      e.title,
      e.category,
      String(e.amount),
      e.paymentMethod,
      e.description,
    ]);
  } else {
    headers = [
      "Date",
      "Receipt Number",
      "Member ID",
      "Member Name",
      "Type",
      "Method",
      "Amount",
      "Signed Net Delta",
      "Balance After",
      "Reference",
    ];
    const items = await Payment.find({ dateKey: { $gte: from, $lte: to } })
      .populate("member", "memberId fullName")
      .sort({ dateKey: -1, createdAt: -1 })
      .limit(5000)
      .lean();
    rows = items.map((p) => {
      const m = p.member as unknown as { memberId?: string; fullName?: string } | null;
      return [
        p.dateKey,
        p.receiptNumber ?? "",
        m?.memberId ?? "",
        m?.fullName ?? "",
        p.recordType,
        p.paymentMethod,
        String(p.amount),
        String(p.signedDelta),
        p.balanceAfter !== undefined ? String(p.balanceAfter) : "",
        p.transactionReference ?? "",
      ];
    });
  }

  const csvLines = [
    headers.map(csvSafeCell).join(","),
    ...rows.map((row) => row.map(csvSafeCell).join(",")),
  ];

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="warrior-gym-${reportType}-${from}-to-${to}.csv"`,
  );
  res.status(200).send(csvLines.join("\r\n"));
});

export { reportsRouter };
