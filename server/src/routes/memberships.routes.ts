import type { Request, Response } from "express";
import { Router } from "express";
import {
  authenticate,
  requireAnyPermission,
  requirePermission,
} from "../middleware/auth.js";
import { validateRequest } from "../middleware/validate.js";
import {
  assignMembership,
  cancelMembership,
  extendMembership,
  getMembershipDetail,
  listMemberships,
  renewMembership,
} from "../services/memberships.service.js";
import {
  assignMembershipSchema,
  cancelMembershipSchema,
  extendMembershipSchema,
  renewMembershipSchema,
} from "../validators/gym.validators.js";

const membershipsRouter = Router();

membershipsRouter.use(authenticate);

membershipsRouter.get(
  "/",
  requireAnyPermission("MANAGE_MEMBERSHIPS", "VIEW_MEMBERS", "VIEW_PAYMENTS"),
  async (req: Request, res: Response) => {
    const result = await listMemberships(req.query as Record<string, unknown>);
    res.status(200).json({ status: "ok", data: result });
  },
);

membershipsRouter.post(
  "/",
  requirePermission("MANAGE_MEMBERSHIPS"),
  validateRequest({ body: assignMembershipSchema }),
  async (req: Request, res: Response) => {
    const result = await assignMembership(
      req.body,
      req.auth!.userId,
      req.auth!.role,
      req.auth!.permissions,
      req.ip,
    );
    res.status(result.deduplicated ? 200 : 201).json({
      status: "ok",
      message: result.deduplicated
        ? "Existing membership returned (idempotent request)."
        : "Membership assigned successfully.",
      data: { membership: result.membership },
    });
  },
);

membershipsRouter.get(
  "/:id",
  requireAnyPermission("MANAGE_MEMBERSHIPS", "VIEW_MEMBERS", "VIEW_PAYMENTS"),
  async (req: Request, res: Response) => {
    const detail = await getMembershipDetail(String(req.params.id));
    res.status(200).json({ status: "ok", data: detail });
  },
);

membershipsRouter.post(
  "/:id/renew",
  requirePermission("MANAGE_MEMBERSHIPS"),
  validateRequest({ body: renewMembershipSchema }),
  async (req: Request, res: Response) => {
    const result = await renewMembership(
      String(req.params.id),
      req.body,
      req.auth!.userId,
      req.auth!.role,
      req.auth!.permissions,
      req.ip,
    );
    res.status(result.deduplicated ? 200 : 201).json({
      status: "ok",
      message: "Membership renewed without altering historical records.",
      data: { membership: result.membership },
    });
  },
);

membershipsRouter.post(
  "/:id/extend",
  requirePermission("MANAGE_MEMBERSHIPS"),
  validateRequest({ body: extendMembershipSchema }),
  async (req: Request, res: Response) => {
    const { extraDays, notes } = req.body as { extraDays: number; notes?: string };
    const membership = await extendMembership(
      String(req.params.id),
      extraDays,
      notes,
      req.auth!.userId,
      req.ip,
    );
    res.status(200).json({
      status: "ok",
      message: `Membership extended by ${extraDays} day(s).`,
      data: { membership },
    });
  },
);

membershipsRouter.post(
  "/:id/cancel",
  requirePermission("MANAGE_MEMBERSHIPS"),
  validateRequest({ body: cancelMembershipSchema }),
  async (req: Request, res: Response) => {
    const { reason } = req.body as { reason: string };
    const membership = await cancelMembership(
      String(req.params.id),
      reason,
      req.auth!.userId,
      req.ip,
    );
    res.status(200).json({
      status: "ok",
      message: "Membership cancelled.",
      data: { membership },
    });
  },
);

export { membershipsRouter };
