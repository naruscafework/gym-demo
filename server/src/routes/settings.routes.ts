import type { Request, Response } from "express";
import { Router } from "express";
import mongoose from "mongoose";
import { authenticate, authorize } from "../middleware/auth.js";
import { validateRequest } from "../middleware/validate.js";
import { AuditLog } from "../models/AuditLog.js";
import { recordAuditLog } from "../services/audit.service.js";
import { getOrCreateGymSettings } from "../services/settings.service.js";
import { buildPaginationMeta, parsePagination } from "../utils/pagination.js";
import { updateSettingsSchema } from "../validators/gym.validators.js";

const settingsRouter = Router();
const auditLogsRouter = Router();

settingsRouter.use(authenticate, authorize("OWNER", "STAFF"));

settingsRouter.get("/", async (req: Request, res: Response) => {
  const settings = await getOrCreateGymSettings();

  if (req.auth!.role !== "OWNER") {
    res.status(200).json({
      status: "ok",
      data: {
        settings: {
          gymName: settings.gymName,
          contactPhone: settings.contactPhone,
          address: settings.address,
          currency: settings.currency,
          timezone: settings.timezone,
          expiryReminderDays: settings.expiryReminderDays,
          receiptPrefix: settings.receiptPrefix,
          receiptFooterNote: settings.receiptFooterNote,
        },
      },
    });
    return;
  }

  res.status(200).json({
    status: "ok",
    data: {
      settings: {
        gymName: settings.gymName,
        contactPhone: settings.contactPhone,
        contactEmail: settings.contactEmail,
        address: settings.address,
        currency: settings.currency,
        timezone: settings.timezone,
        expiryReminderDays: settings.expiryReminderDays,
        enableExpiringSoonAlerts: settings.enableExpiringSoonAlerts,
        enableExpiredAlerts: settings.enableExpiredAlerts,
        enableOutstandingFeeAlerts: settings.enableOutstandingFeeAlerts,
        receiptPrefix: settings.receiptPrefix,
        receiptFooterNote: settings.receiptFooterNote,
        defaultStaffPermissions: settings.defaultStaffPermissions,
        updatedAt: settings.updatedAt,
      },
    },
  });
});

settingsRouter.put(
  "/",
  authorize("OWNER"),
  validateRequest({ body: updateSettingsSchema }),
  async (req: Request, res: Response) => {
    const settings = await getOrCreateGymSettings();
    const updates = req.body as Record<string, unknown>;
    Object.assign(settings, updates);
    settings.updatedBy = new mongoose.Types.ObjectId(req.auth!.userId);
    await settings.save();

    await recordAuditLog({
      userId: req.auth!.userId,
      action: "SETTINGS_UPDATED",
      entityType: "GymSettings",
      entityId: settings._id.toString(),
      metadata: { updatedFields: Object.keys(updates) },
      ipAddress: req.ip,
    });

    res.status(200).json({
      status: "ok",
      message: "Gym settings updated.",
      data: { settings },
    });
  },
);

auditLogsRouter.use(authenticate, authorize("OWNER"));

auditLogsRouter.get("/", async (req: Request, res: Response) => {
  const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
  const action =
    typeof req.query.action === "string" ? req.query.action.trim().toUpperCase() : "";

  const filter: Record<string, unknown> = {};
  if (action && action !== "ALL") {
    filter.action = action;
  }

  const [items, total] = await Promise.all([
    AuditLog.find(filter)
      .populate("user", "name role phone")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    AuditLog.countDocuments(filter),
  ]);

  res.status(200).json({
    status: "ok",
    data: {
      items: items.map((a) => ({
        id: a._id.toString(),
        user: a.user,
        action: a.action,
        entityType: a.entityType,
        entityId: a.entityId,
        metadata: a.metadata,
        ipAddress: a.ipAddress,
        createdAt: a.createdAt,
      })),
      pagination: buildPaginationMeta(page, limit, total),
    },
  });
});

export { auditLogsRouter, settingsRouter };
