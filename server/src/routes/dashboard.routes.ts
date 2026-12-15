import type { Request, Response } from "express";
import { Router } from "express";
import type { StaffPermission } from "../constants/permissions.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { Attendance } from "../models/Attendance.js";
import { Expense } from "../models/Expense.js";
import { Member } from "../models/Member.js";
import { Membership } from "../models/Membership.js";
import { Notification } from "../models/Notification.js";
import { Payment } from "../models/Payment.js";
import { syncMembershipStatuses } from "../services/membershipSync.service.js";
import { getOrCreateGymSettings } from "../services/settings.service.js";
import {
  addDaysToDateKey,
  addMonthsToDateKey,
  getKolkataDateKey,
  getKolkataMonthKey,
  getMonthDateKeyRange,
  kolkataEndOfDay,
  kolkataStartOfDay,
} from "../utils/date.js";

const dashboardRouter = Router();

dashboardRouter.use(authenticate, authorize("OWNER", "STAFF"));

function hasPerm(req: Request, perm: StaffPermission): boolean {
  return req.auth?.role === "OWNER" || Boolean(req.auth?.permissions.includes(perm));
}

dashboardRouter.get("/summary", async (req: Request, res: Response) => {
  await syncMembershipStatuses();

  const settings = await getOrCreateGymSettings();
  const todayKey = getKolkataDateKey();
  const monthRange = getMonthDateKeyRange(getKolkataMonthKey());
  const monthStart = kolkataStartOfDay(monthRange.startKey);
  const monthEnd = kolkataEndOfDay(monthRange.endKey);
  const soonKey = addDaysToDateKey(todayKey, settings.expiryReminderDays);

  const canMembers = hasPerm(req, "VIEW_MEMBERS");
  const canAttendance = hasPerm(req, "MARK_ATTENDANCE") || canMembers;
  const canPayments = hasPerm(req, "VIEW_PAYMENTS");
  const canExpenses = hasPerm(req, "VIEW_EXPENSES");
  const canNotifications = hasPerm(req, "VIEW_NOTIFICATIONS") || canMembers;
  const isOwner = req.auth!.role === "OWNER";

  const [
    totalMembers,
    activeMembers,
    expiredMemberships,
    newMembersThisMonth,
    recentMembers,
    upcomingExpiries,
    todayAttendanceList,
    todayCollectionAgg,
    monthlyCollectionAgg,
    outstandingAgg,
    recentPayments,
    monthlyExpensesAgg,
    unreadNotifications,
  ] = await Promise.all([
    canMembers ? Member.countDocuments({ isArchived: false }) : null,
    canMembers ? Member.countDocuments({ isArchived: false, membershipStatus: "ACTIVE" }) : null,
    canMembers ? Membership.countDocuments({ status: "EXPIRED" }) : null,
    canMembers
      ? Member.countDocuments({
          isArchived: false,
          joinedAt: { $gte: monthStart, $lte: monthEnd },
        })
      : null,
    canMembers
      ? Member.find({ isArchived: false })
          .select("memberId fullName phone membershipStatus joinedAt")
          .sort({ joinedAt: -1 })
          .limit(6)
          .lean()
      : [],
    canMembers
      ? Membership.find({
          status: "ACTIVE",
          endDateKey: { $gte: todayKey, $lte: soonKey },
        })
          .populate("member", "memberId fullName phone")
          .populate("plan", "name")
          .sort({ endDateKey: 1 })
          .limit(8)
          .lean()
      : [],
    canAttendance
      ? Attendance.find({ dateKey: todayKey })
          .populate("member", "memberId fullName phone membershipStatus")
          .sort({ checkInAt: -1 })
          .limit(10)
          .lean()
      : [],
    canPayments
      ? Payment.aggregate([
          { $match: { dateKey: todayKey } },
          { $group: { _id: null, total: { $sum: "$signedDelta" } } },
        ])
      : [],
    canPayments
      ? Payment.aggregate([
          { $match: { dateKey: { $gte: monthRange.startKey, $lte: monthRange.endKey } } },
          { $group: { _id: null, total: { $sum: "$signedDelta" } } },
        ])
      : [],
    canPayments
      ? Membership.aggregate([
          { $match: { balanceDue: { $gt: 0 }, status: { $ne: "CANCELLED" } } },
          { $group: { _id: null, total: { $sum: "$balanceDue" } } },
        ])
      : [],
    canPayments
      ? Payment.find()
          .populate("member", "memberId fullName")
          .populate("recordedBy", "name")
          .sort({ paymentDate: -1 })
          .limit(6)
          .lean()
      : [],
    canExpenses
      ? Expense.aggregate([
          { $match: { dateKey: { $gte: monthRange.startKey, $lte: monthRange.endKey } } },
          { $group: { _id: null, total: { $sum: "$amount" } } },
        ])
      : [],
    canNotifications
      ? Notification.countDocuments({
          isRead: false,
          ...(isOwner ? {} : { recipientRole: { $in: ["STAFF", "ALL"] } }),
        })
      : null,
  ]);

  const todayCount = canAttendance
    ? await Attendance.countDocuments({ dateKey: todayKey })
    : null;
  const presentCount = canAttendance
    ? await Attendance.countDocuments({ dateKey: todayKey, status: "PRESENT" })
    : null;

  res.status(200).json({
    status: "ok",
    data: {
      dateKey: todayKey,
      timezone: settings.timezone,
      currency: settings.currency,
      cards: {
        totalMembers,
        activeMembers,
        expiredMemberships,
        newMembersThisMonth,
        todayAttendance: todayCount,
        currentlyPresentMembers: presentCount,
        todayCollection: canPayments
          ? ((todayCollectionAgg[0]?.total as number | undefined) ?? 0)
          : null,
        monthlyCollection: canPayments
          ? ((monthlyCollectionAgg[0]?.total as number | undefined) ?? 0)
          : null,
        outstandingFees: canPayments
          ? ((outstandingAgg[0]?.total as number | undefined) ?? 0)
          : null,
        monthlyExpenses: canExpenses
          ? ((monthlyExpensesAgg[0]?.total as number | undefined) ?? 0)
          : null,
        unreadNotifications,
      },
      sections: {
        todayAttendanceActivity: todayAttendanceList.map((a) => ({
          id: a._id.toString(),
          checkInAt: a.checkInAt,
          checkOutAt: a.checkOutAt,
          status: a.status,
          member: a.member,
        })),
        recentPayments: recentPayments.map((p) => ({
          id: p._id.toString(),
          receiptNumber: p.receiptNumber,
          recordType: p.recordType,
          amount: p.amount,
          signedDelta: p.signedDelta,
          paymentMethod: p.paymentMethod,
          paymentDate: p.paymentDate,
          member: p.member,
        })),
        upcomingExpiries: upcomingExpiries.map((ms) => ({
          id: ms._id.toString(),
          endDateKey: ms.endDateKey,
          balanceDue: ms.balanceDue,
          member: ms.member,
          plan: ms.plan,
        })),
        recentlyRegisteredMembers: recentMembers.map((m) => ({
          id: m._id.toString(),
          memberId: m.memberId,
          fullName: m.fullName,
          phone: m.phone,
          membershipStatus: m.membershipStatus,
          joinedAt: m.joinedAt,
        })),
      },
    },
  });
});

dashboardRouter.get("/analytics", async (req: Request, res: Response) => {
  const canPayments = hasPerm(req, "VIEW_PAYMENTS") || hasPerm(req, "VIEW_REPORTS");
  const canExpenses = hasPerm(req, "VIEW_EXPENSES") || hasPerm(req, "VIEW_REPORTS");

  const todayKey = getKolkataDateKey();
  const sixMonthsAgoFirst = getMonthDateKeyRange(addMonthsToDateKey(todayKey, -5).slice(0, 7)).startKey;

  const monthBuckets: string[] = [];
  for (let offset = -5; offset <= 0; offset++) {
    monthBuckets.push(addMonthsToDateKey(todayKey.slice(0, 8) + "01", offset).slice(0, 7));
  }

  const [revenueMonthly, expenseMonthly] = await Promise.all([
    canPayments
      ? Payment.aggregate([
          { $match: { dateKey: { $gte: sixMonthsAgoFirst } } },
          {
            $group: {
              _id: { $substrBytes: ["$dateKey", 0, 7] },
              total: { $sum: "$signedDelta" },
            },
          },
        ])
      : [],
    canExpenses
      ? Expense.aggregate([
          { $match: { dateKey: { $gte: sixMonthsAgoFirst } } },
          {
            $group: {
              _id: { $substrBytes: ["$dateKey", 0, 7] },
              total: { $sum: "$amount" },
            },
          },
        ])
      : [],
  ]);

  const revMap = new Map(revenueMonthly.map((r) => [r._id as string, r.total as number]));
  const expMap = new Map(expenseMonthly.map((e) => [e._id as string, e.total as number]));

  res.status(200).json({
    status: "ok",
    data: {
      months: monthBuckets.map((month) => ({
        month,
        revenue: canPayments ? (revMap.get(month) ?? 0) : null,
        expenses: canExpenses ? (expMap.get(month) ?? 0) : null,
      })),
    },
  });
});

export { dashboardRouter };
