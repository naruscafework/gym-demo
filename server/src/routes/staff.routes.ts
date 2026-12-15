import type { Request, Response } from "express";
import { Router } from "express";
import mongoose from "mongoose";
import type { StaffPermission } from "../constants/permissions.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";
import { validateRequest } from "../middleware/validate.js";
import { AuditLog } from "../models/AuditLog.js";
import { RefreshSession } from "../models/RefreshSession.js";
import { Staff } from "../models/Staff.js";
import { StaffAttendance } from "../models/StaffAttendance.js";
import { User } from "../models/User.js";
import { recordAuditLog } from "../services/audit.service.js";
import { getKolkataDateKey } from "../utils/date.js";
import { generatePrefixedUniqueCode } from "../utils/idGenerator.js";
import { buildPaginationMeta, parsePagination } from "../utils/pagination.js";
import { hashPassword } from "../utils/password.js";
import { withOptionalTransaction } from "../utils/transaction.js";
import {
  createStaffSchema,
  updateStaffPermissionsSchema,
  updateStaffSchema,
  updateStaffStatusSchema,
} from "../validators/gym.validators.js";

const staffRouter = Router();

staffRouter.use(authenticate, authorize("OWNER"));

staffRouter.get("/", async (_req: Request, res: Response) => {
  const todayKey = getKolkataDateKey();
  const [staffList, todayAttendance] = await Promise.all([
    Staff.find().sort({ isActive: -1, createdAt: -1 }).lean(),
    StaffAttendance.find({ dateKey: todayKey }).lean(),
  ]);

  const attMap = new Map(todayAttendance.map((a) => [a.staff.toString(), a]));

  res.status(200).json({
    status: "ok",
    data: {
      items: staffList.map((s) => {
        const att = attMap.get(s._id.toString());
        return {
          id: s._id.toString(),
          userId: s.user.toString(),
          staffId: s.staffId,
          name: s.name,
          phone: s.phone,
          email: s.email,
          designation: s.designation,
          permissions: s.permissions,
          joiningDate: s.joiningDate,
          salary: s.salary,
          notes: s.notes,
          isActive: s.isActive,
          deactivatedAt: s.deactivatedAt,
          todayAttendance: att
            ? {
                id: att._id.toString(),
                status: att.status,
                checkInAt: att.checkInAt,
                checkOutAt: att.checkOutAt,
              }
            : null,
        };
      }),
    },
  });
});

staffRouter.post(
  "/",
  validateRequest({ body: createStaffSchema }),
  async (req: Request, res: Response) => {
    const body = req.body as {
      name: string;
      phone: string;
      email?: string;
      password: string;
      designation: string;
      permissions: StaffPermission[];
      joiningDate?: Date;
      salary?: number;
      notes?: string;
    };

    const passwordHash = await hashPassword(body.password);

    const created = await withOptionalTransaction(async (session) => {
      const dupUserQuery = User.exists({
        $or: [{ phone: body.phone }, ...(body.email ? [{ email: body.email }] : [])],
      });
      if (session) dupUserQuery.session(session);
      if (await dupUserQuery) {
        throw new AppError(
          "An account with this phone number or email already exists.",
          409,
          "DUPLICATE_RECORD",
        );
      }

      const [user] = await User.create(
        [
          {
            name: body.name,
            phone: body.phone,
            ...(body.email ? { email: body.email } : {}),
            passwordHash,
            role: "STAFF",
            isActive: true,
            isVerified: true,
          },
        ],
        session ? { session } : undefined,
      );

      const staffId = await generatePrefixedUniqueCode("WG-S", "staffId", Staff, session);

      const [staff] = await Staff.create(
        [
          {
            staffId,
            user: user._id,
            name: body.name,
            phone: body.phone,
            ...(body.email ? { email: body.email } : {}),
            designation: body.designation,
            permissions: body.permissions,
            joiningDate: body.joiningDate ?? new Date(),
            ...(body.salary !== undefined ? { salary: body.salary } : {}),
            ...(body.notes ? { notes: body.notes } : {}),
            isActive: true,
            createdBy: new mongoose.Types.ObjectId(req.auth!.userId),
          },
        ],
        session ? { session } : undefined,
      );

      await recordAuditLog({
        userId: req.auth!.userId,
        action: "STAFF_CREATED",
        entityType: "Staff",
        entityId: staff._id.toString(),
        metadata: {
          staffId: staff.staffId,
          designation: staff.designation,
          permissions: staff.permissions,
        },
        ipAddress: req.ip,
        session,
      });

      return staff;
    });

    res.status(201).json({
      status: "ok",
      message: "Staff account created.",
      data: {
        staff: {
          id: created._id.toString(),
          userId: created.user.toString(),
          staffId: created.staffId,
          name: created.name,
          phone: created.phone,
          email: created.email,
          designation: created.designation,
          permissions: created.permissions,
          joiningDate: created.joiningDate,
          salary: created.salary,
          isActive: created.isActive,
        },
      },
    });
  },
);

staffRouter.get("/attendance/list", async (req: Request, res: Response) => {
  const dateKey =
    typeof req.query.dateKey === "string" ? req.query.dateKey.trim() : getKolkataDateKey();
  const records = await StaffAttendance.find({ dateKey })
    .populate("staff", "staffId name designation phone isActive")
    .sort({ checkInAt: -1 })
    .lean();

  res.status(200).json({
    status: "ok",
    data: {
      dateKey,
      items: records.map((r) => ({
        id: r._id.toString(),
        dateKey: r.dateKey,
        checkInAt: r.checkInAt,
        checkOutAt: r.checkOutAt,
        status: r.status,
        staff: r.staff,
      })),
    },
  });
});

staffRouter.get("/:id", async (req: Request, res: Response) => {
  const id = String(req.params.id);
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError("Invalid staff identifier.", 400, "INVALID_IDENTIFIER");
  }

  const staff = await Staff.findById(id).lean();
  if (!staff) {
    throw new AppError("Staff account not found.", 404, "STAFF_NOT_FOUND");
  }

  const [attendance, activity] = await Promise.all([
    StaffAttendance.find({ staff: staff._id }).sort({ dateKey: -1 }).limit(30).lean(),
    AuditLog.find({ user: staff.user }).sort({ createdAt: -1 }).limit(40).lean(),
  ]);

  res.status(200).json({
    status: "ok",
    data: {
      staff: {
        id: staff._id.toString(),
        userId: staff.user.toString(),
        staffId: staff.staffId,
        name: staff.name,
        phone: staff.phone,
        email: staff.email,
        designation: staff.designation,
        permissions: staff.permissions,
        joiningDate: staff.joiningDate,
        salary: staff.salary,
        notes: staff.notes,
        isActive: staff.isActive,
        deactivatedAt: staff.deactivatedAt,
      },
      attendance,
      activity: activity.map((a) => ({
        id: a._id.toString(),
        action: a.action,
        entityType: a.entityType,
        entityId: a.entityId,
        metadata: a.metadata,
        createdAt: a.createdAt,
      })),
    },
  });
});

staffRouter.get("/:id/activity", async (req: Request, res: Response) => {
  const id = String(req.params.id);
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError("Invalid staff identifier.", 400, "INVALID_IDENTIFIER");
  }

  const staff = await Staff.findById(id).lean();
  if (!staff) {
    throw new AppError("Staff account not found.", 404, "STAFF_NOT_FOUND");
  }

  const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
  const [items, total] = await Promise.all([
    AuditLog.find({ user: staff.user }).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AuditLog.countDocuments({ user: staff.user }),
  ]);

  res.status(200).json({
    status: "ok",
    data: {
      items: items.map((a) => ({
        id: a._id.toString(),
        action: a.action,
        entityType: a.entityType,
        entityId: a.entityId,
        metadata: a.metadata,
        createdAt: a.createdAt,
      })),
      pagination: buildPaginationMeta(page, limit, total),
    },
  });
});

staffRouter.patch(
  "/:id",
  validateRequest({ body: updateStaffSchema }),
  async (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid staff identifier.", 400, "INVALID_IDENTIFIER");
    }

    const body = req.body as Record<string, unknown>;
    const updated = await withOptionalTransaction(async (session) => {
      const sQuery = Staff.findById(id);
      if (session) sQuery.session(session);
      const staff = await sQuery;
      if (!staff) throw new AppError("Staff account not found.", 404, "STAFF_NOT_FOUND");

      Object.assign(staff, body);
      await staff.save(session ? { session } : undefined);

      const userUpdates: Record<string, unknown> = {};
      if (typeof body.name === "string") userUpdates.name = body.name;
      if (typeof body.phone === "string") userUpdates.phone = body.phone;
      if (typeof body.email === "string") userUpdates.email = body.email;
      if (Object.keys(userUpdates).length > 0) {
        const uUpdate = User.updateOne({ _id: staff.user }, { $set: userUpdates });
        if (session) uUpdate.session(session);
        await uUpdate;
      }

      await recordAuditLog({
        userId: req.auth!.userId,
        action: "STAFF_UPDATED",
        entityType: "Staff",
        entityId: staff._id.toString(),
        metadata: { updatedFields: Object.keys(body) },
        ipAddress: req.ip,
        session,
      });

      return staff;
    });

    res.status(200).json({
      status: "ok",
      message: "Staff profile updated.",
      data: {
        staff: {
          id: updated._id.toString(),
          staffId: updated.staffId,
          name: updated.name,
          phone: updated.phone,
          email: updated.email,
          designation: updated.designation,
          permissions: updated.permissions,
          salary: updated.salary,
          isActive: updated.isActive,
        },
      },
    });
  },
);

staffRouter.patch(
  "/:id/permissions",
  validateRequest({ body: updateStaffPermissionsSchema }),
  async (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid staff identifier.", 400, "INVALID_IDENTIFIER");
    }

    const { permissions } = req.body as { permissions: StaffPermission[] };
    const staff = await Staff.findByIdAndUpdate(
      id,
      { $set: { permissions } },
      { returnDocument: "after", runValidators: true },
    );
    if (!staff) {
      throw new AppError("Staff account not found.", 404, "STAFF_NOT_FOUND");
    }

    await recordAuditLog({
      userId: req.auth!.userId,
      action: "STAFF_PERMISSIONS_UPDATED",
      entityType: "Staff",
      entityId: staff._id.toString(),
      metadata: { staffId: staff.staffId, permissions: staff.permissions },
      ipAddress: req.ip,
    });

    res.status(200).json({
      status: "ok",
      message: "Staff permissions updated.",
      data: { staff: { id: staff._id.toString(), permissions: staff.permissions } },
    });
  },
);

staffRouter.patch(
  "/:id/status",
  validateRequest({ body: updateStaffStatusSchema }),
  async (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid staff identifier.", 400, "INVALID_IDENTIFIER");
    }

    const { isActive } = req.body as { isActive: boolean };

    const updated = await withOptionalTransaction(async (session) => {
      const sQuery = Staff.findById(id);
      if (session) sQuery.session(session);
      const staff = await sQuery;
      if (!staff) throw new AppError("Staff account not found.", 404, "STAFF_NOT_FOUND");

      staff.isActive = isActive;
      staff.deactivatedAt = isActive ? undefined : new Date();
      await staff.save(session ? { session } : undefined);

      const userUpdate = User.updateOne(
        { _id: staff.user },
        {
          $set: { isActive },
          ...(!isActive ? { $inc: { tokenVersion: 1 } } : {}),
        },
      );
      if (session) userUpdate.session(session);
      await userUpdate;

      if (!isActive) {
        const revokeSessions = RefreshSession.updateMany(
          { user: staff.user, revokedAt: null },
          { $set: { revokedAt: new Date(), revokedReason: "account_deactivated" } },
        );
        if (session) revokeSessions.session(session);
        await revokeSessions;
      }

      await recordAuditLog({
        userId: req.auth!.userId,
        action: isActive ? "STAFF_ACTIVATED" : "STAFF_DEACTIVATED",
        entityType: "Staff",
        entityId: staff._id.toString(),
        metadata: { staffId: staff.staffId, isActive },
        ipAddress: req.ip,
        session,
      });

      return staff;
    });

    res.status(200).json({
      status: "ok",
      message: `Staff account ${isActive ? "activated" : "deactivated"}.`,
      data: { staff: { id: updated._id.toString(), isActive: updated.isActive } },
    });
  },
);

staffRouter.post("/:id/attendance/check-in", async (req: Request, res: Response) => {
  const id = String(req.params.id);
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError("Invalid staff identifier.", 400, "INVALID_IDENTIFIER");
  }

  const staff = await Staff.findById(id);
  if (!staff || !staff.isActive) {
    throw new AppError("Active staff account not found.", 404, "STAFF_NOT_FOUND");
  }

  const dateKey = getKolkataDateKey();
  const existing = await StaffAttendance.exists({ staff: staff._id, dateKey });
  if (existing) {
    throw new AppError("Staff already checked in today.", 409, "ALREADY_CHECKED_IN");
  }

  const record = await StaffAttendance.create({
    staff: staff._id,
    dateKey,
    checkInAt: new Date(),
    status: "PRESENT",
    markedBy: new mongoose.Types.ObjectId(req.auth!.userId),
  });

  res.status(201).json({
    status: "ok",
    message: "Staff checked in.",
    data: { attendance: record },
  });
});

staffRouter.post("/:id/attendance/check-out", async (req: Request, res: Response) => {
  const id = String(req.params.id);
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError("Invalid staff identifier.", 400, "INVALID_IDENTIFIER");
  }

  const dateKey = getKolkataDateKey();
  const record = await StaffAttendance.findOne({
    staff: new mongoose.Types.ObjectId(id),
    dateKey,
  });
  if (!record) {
    throw new AppError("Staff check-in record not found for today.", 404, "ATTENDANCE_NOT_FOUND");
  }
  if (record.status === "CHECKED_OUT") {
    throw new AppError("Staff is already checked out.", 400, "ALREADY_CHECKED_OUT");
  }

  record.status = "CHECKED_OUT";
  record.checkOutAt = new Date();
  await record.save();

  res.status(200).json({
    status: "ok",
    message: "Staff checked out.",
    data: { attendance: record },
  });
});

export { staffRouter };
