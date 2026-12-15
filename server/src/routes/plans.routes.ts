import type { Request, Response } from "express";
import { Router } from "express";
import mongoose from "mongoose";
import {
  authenticate,
  authorize,
  requireAnyPermission,
} from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";
import { validateRequest } from "../middleware/validate.js";
import { MembershipPlan } from "../models/MembershipPlan.js";
import { recordAuditLog } from "../services/audit.service.js";
import {
  createPlanSchema,
  updatePlanSchema,
  updatePlanStatusSchema,
} from "../validators/gym.validators.js";

const plansRouter = Router();

plansRouter.use(authenticate);

plansRouter.get(
  "/",
  requireAnyPermission(
    "MANAGE_MEMBERSHIPS",
    "VIEW_MEMBERS",
    "VIEW_PAYMENTS",
    "RECORD_PAYMENTS",
  ),
  async (req: Request, res: Response) => {
    const activeOnly = req.query.activeOnly === "true";
    const filter = activeOnly ? { isActive: true } : {};
    const plans = await MembershipPlan.find(filter).sort({ isActive: -1, price: 1, duration: 1 });
    res.status(200).json({
      status: "ok",
      data: {
        items: plans.map((p) => ({
          id: p._id.toString(),
          name: p.name,
          planType: p.planType,
          duration: p.duration,
          durationUnit: p.durationUnit,
          price: p.price,
          joiningFee: p.joiningFee,
          description: p.description,
          isActive: p.isActive,
          createdAt: p.createdAt,
          updatedAt: p.updatedAt,
        })),
      },
    });
  },
);

plansRouter.post(
  "/",
  authorize("OWNER"),
  validateRequest({ body: createPlanSchema }),
  async (req: Request, res: Response) => {
    const plan = await MembershipPlan.create({
      ...req.body,
      createdBy: new mongoose.Types.ObjectId(req.auth!.userId),
    });

    await recordAuditLog({
      userId: req.auth!.userId,
      action: "PLAN_CREATED",
      entityType: "MembershipPlan",
      entityId: plan._id.toString(),
      metadata: { name: plan.name, price: plan.price, duration: plan.duration, durationUnit: plan.durationUnit },
      ipAddress: req.ip,
    });

    res.status(201).json({
      status: "ok",
      message: "Membership plan created.",
      data: {
        plan: {
          id: plan._id.toString(),
          name: plan.name,
          planType: plan.planType,
          duration: plan.duration,
          durationUnit: plan.durationUnit,
          price: plan.price,
          joiningFee: plan.joiningFee,
          description: plan.description,
          isActive: plan.isActive,
        },
      },
    });
  },
);

plansRouter.patch(
  "/:id",
  authorize("OWNER"),
  validateRequest({ body: updatePlanSchema }),
  async (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid plan identifier.", 400, "INVALID_IDENTIFIER");
    }

    const plan = await MembershipPlan.findByIdAndUpdate(
      id,
      { $set: req.body },
      { returnDocument: "after", runValidators: true },
    );
    if (!plan) {
      throw new AppError("Membership plan not found.", 404, "PLAN_NOT_FOUND");
    }

    await recordAuditLog({
      userId: req.auth!.userId,
      action: "PLAN_UPDATED",
      entityType: "MembershipPlan",
      entityId: plan._id.toString(),
      metadata: { updatedFields: Object.keys(req.body as Record<string, unknown>) },
      ipAddress: req.ip,
    });

    res.status(200).json({
      status: "ok",
      message: "Membership plan updated.",
      data: {
        plan: {
          id: plan._id.toString(),
          name: plan.name,
          planType: plan.planType,
          duration: plan.duration,
          durationUnit: plan.durationUnit,
          price: plan.price,
          joiningFee: plan.joiningFee,
          description: plan.description,
          isActive: plan.isActive,
        },
      },
    });
  },
);

plansRouter.patch(
  "/:id/status",
  authorize("OWNER"),
  validateRequest({ body: updatePlanStatusSchema }),
  async (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError("Invalid plan identifier.", 400, "INVALID_IDENTIFIER");
    }

    const { isActive } = req.body as { isActive: boolean };
    const plan = await MembershipPlan.findByIdAndUpdate(
      id,
      { $set: { isActive } },
      { returnDocument: "after" },
    );
    if (!plan) {
      throw new AppError("Membership plan not found.", 404, "PLAN_NOT_FOUND");
    }

    await recordAuditLog({
      userId: req.auth!.userId,
      action: isActive ? "PLAN_ACTIVATED" : "PLAN_DEACTIVATED",
      entityType: "MembershipPlan",
      entityId: plan._id.toString(),
      metadata: { name: plan.name, isActive },
      ipAddress: req.ip,
    });

    res.status(200).json({
      status: "ok",
      message: `Plan ${isActive ? "activated" : "deactivated"}.`,
      data: { plan: { id: plan._id.toString(), isActive: plan.isActive } },
    });
  },
);

export { plansRouter };
