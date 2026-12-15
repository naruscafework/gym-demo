import type { Request, Response } from "express";
import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import { Attendance } from "../models/Attendance.js";
import { Member } from "../models/Member.js";
import { Membership } from "../models/Membership.js";
import { Payment } from "../models/Payment.js";
import { syncMembershipStatuses } from "../services/membershipSync.service.js";

const memberPortalRouter = Router();

memberPortalRouter.use(authenticate, authorize("MEMBER"));

memberPortalRouter.get("/overview", async (req: Request, res: Response) => {
  await syncMembershipStatuses();

  const member = await Member.findOne({ user: req.auth!.user._id }).lean();
  if (!member) {
    res.status(200).json({
      status: "ok",
      data: { member: null, memberships: [], payments: [], attendance: [] },
    });
    return;
  }

  const [memberships, payments, attendance] = await Promise.all([
    Membership.find({ member: member._id })
      .populate("plan", "name duration durationUnit")
      .sort({ createdAt: -1 })
      .limit(20)
      .lean(),
    Payment.find({ member: member._id })
      .sort({ paymentDate: -1 })
      .limit(20)
      .lean(),
    Attendance.find({ member: member._id })
      .sort({ checkInAt: -1 })
      .limit(30)
      .lean(),
  ]);

  res.status(200).json({
    status: "ok",
    data: {
      member: {
        id: member._id.toString(),
        memberId: member.memberId,
        fullName: member.fullName,
        phone: member.phone,
        email: member.email,
        membershipStatus: member.membershipStatus,
        joinedAt: member.joinedAt,
      },
      memberships: memberships.map((ms) => ({
        id: ms._id.toString(),
        plan: ms.plan,
        startDateKey: ms.startDateKey,
        endDateKey: ms.endDateKey,
        finalAmount: ms.finalAmount,
        amountPaid: ms.amountPaid,
        balanceDue: ms.balanceDue,
        paymentStatus: ms.paymentStatus,
        status: ms.status,
      })),
      payments: payments.map((p) => ({
        id: p._id.toString(),
        receiptNumber: p.receiptNumber,
        recordType: p.recordType,
        amount: p.amount,
        paymentMethod: p.paymentMethod,
        dateKey: p.dateKey,
        paymentDate: p.paymentDate,
      })),
      attendance: attendance.map((a) => ({
        id: a._id.toString(),
        dateKey: a.dateKey,
        checkInAt: a.checkInAt,
        checkOutAt: a.checkOutAt,
        status: a.status,
      })),
    },
  });
});

export { memberPortalRouter };
