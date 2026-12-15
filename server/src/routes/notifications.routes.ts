import type { Request, Response } from "express";
import { Router } from "express";
import mongoose from "mongoose";
import { authenticate, requireAnyPermission } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";
import { Notification } from "../models/Notification.js";
import { syncMembershipNotifications } from "../services/notification.service.js";
import { buildPaginationMeta, parsePagination } from "../utils/pagination.js";

const notificationsRouter = Router();

notificationsRouter.use(
  authenticate,
  requireAnyPermission("VIEW_NOTIFICATIONS", "VIEW_MEMBERS", "VIEW_PAYMENTS"),
);

notificationsRouter.get("/", async (req: Request, res: Response) => {
  await syncMembershipNotifications();

  const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
  const unreadOnly = req.query.unreadOnly === "true";

  const staffRecipientRoles: Array<"STAFF" | "ALL"> = ["STAFF", "ALL"];
  const roleFilter =
    req.auth!.role === "OWNER" ? {} : { recipientRole: { $in: staffRecipientRoles } };

  const filter: Record<string, unknown> = {
    ...roleFilter,
    ...(unreadOnly ? { isRead: false } : {}),
  };

  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter)
      .sort({ isRead: 1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ ...roleFilter, isRead: false }),
  ]);

  res.status(200).json({
    status: "ok",
    data: {
      unreadCount,
      items: items.map((n) => ({
        id: n._id.toString(),
        type: n.type,
        title: n.title,
        message: n.message,
        recipientRole: n.recipientRole,
        entityType: n.entityType,
        entityId: n.entityId,
        isRead: n.isRead,
        readAt: n.readAt,
        createdAt: n.createdAt,
      })),
      pagination: buildPaginationMeta(page, limit, total),
    },
  });
});

notificationsRouter.patch("/:id/read", async (req: Request, res: Response) => {
  const id = String(req.params.id);
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError("Invalid notification identifier.", 400, "INVALID_IDENTIFIER");
  }

  const filter: Record<string, unknown> = { _id: new mongoose.Types.ObjectId(id) };
  if (req.auth!.role !== "OWNER") {
    filter.recipientRole = { $in: ["STAFF", "ALL"] };
  }

  const notification = await Notification.findOneAndUpdate(
    filter,
    {
      $set: {
        isRead: true,
        readAt: new Date(),
        readBy: new mongoose.Types.ObjectId(req.auth!.userId),
      },
    },
    { returnDocument: "after" },
  );

  if (!notification) {
    throw new AppError("Notification not found.", 404, "NOTIFICATION_NOT_FOUND");
  }

  res.status(200).json({
    status: "ok",
    data: { id: notification._id.toString(), isRead: notification.isRead },
  });
});

notificationsRouter.post("/read-all", async (req: Request, res: Response) => {
  const filter: Record<string, unknown> = { isRead: false };
  if (req.auth!.role !== "OWNER") {
    filter.recipientRole = { $in: ["STAFF", "ALL"] };
  }

  const result = await Notification.updateMany(filter, {
    $set: {
      isRead: true,
      readAt: new Date(),
      readBy: new mongoose.Types.ObjectId(req.auth!.userId),
    },
  });

  res.status(200).json({
    status: "ok",
    message: `Marked ${result.modifiedCount} notification(s) as read.`,
    data: { updatedCount: result.modifiedCount },
  });
});

export { notificationsRouter };
