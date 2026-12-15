import type { Request, Response } from "express";
import { Router } from "express";
import { authenticate, requirePermission } from "../middleware/auth.js";
import { validateRequest } from "../middleware/validate.js";
import {
  archiveMember,
  createMember,
  getMemberDetail,
  listMembers,
  reactivateMember,
  suspendMember,
  updateMember,
} from "../services/members.service.js";
import {
  createMemberSchema,
  suspendMemberSchema,
  updateMemberSchema,
} from "../validators/gym.validators.js";

const membersRouter = Router();

membersRouter.use(authenticate);

membersRouter.get(
  "/",
  requirePermission("VIEW_MEMBERS"),
  async (req: Request, res: Response) => {
    const result = await listMembers(req.query as Record<string, unknown>);
    res.status(200).json({ status: "ok", data: result });
  },
);

membersRouter.post(
  "/",
  requirePermission("ADD_MEMBERS"),
  validateRequest({ body: createMemberSchema }),
  async (req: Request, res: Response) => {
    const member = await createMember(req.body, req.auth!.userId, req.ip);
    res.status(201).json({
      status: "ok",
      message: "Member registered successfully.",
      data: { member },
    });
  },
);

membersRouter.get(
  "/:id",
  requirePermission("VIEW_MEMBERS"),
  async (req: Request, res: Response) => {
    const detail = await getMemberDetail(String(req.params.id));
    res.status(200).json({ status: "ok", data: detail });
  },
);

membersRouter.patch(
  "/:id",
  requirePermission("EDIT_MEMBERS"),
  validateRequest({ body: updateMemberSchema }),
  async (req: Request, res: Response) => {
    const member = await updateMember(
      String(req.params.id),
      req.body,
      req.auth!.userId,
      req.ip,
    );
    res.status(200).json({
      status: "ok",
      message: "Member profile updated.",
      data: { member },
    });
  },
);

membersRouter.post(
  "/:id/suspend",
  requirePermission("EDIT_MEMBERS"),
  validateRequest({ body: suspendMemberSchema }),
  async (req: Request, res: Response) => {
    const { reason } = req.body as { reason: string };
    const member = await suspendMember(
      String(req.params.id),
      reason,
      req.auth!.userId,
      req.ip,
    );
    res.status(200).json({
      status: "ok",
      message: "Member suspended.",
      data: { member },
    });
  },
);

membersRouter.post(
  "/:id/reactivate",
  requirePermission("EDIT_MEMBERS"),
  async (req: Request, res: Response) => {
    const member = await reactivateMember(
      String(req.params.id),
      req.auth!.userId,
      req.ip,
    );
    res.status(200).json({
      status: "ok",
      message: "Member reactivated.",
      data: { member },
    });
  },
);

membersRouter.post(
  "/:id/archive",
  requirePermission("EDIT_MEMBERS"),
  async (req: Request, res: Response) => {
    const member = await archiveMember(
      String(req.params.id),
      req.auth!.userId,
      req.ip,
    );
    res.status(200).json({
      status: "ok",
      message: "Member archived safely with financial history preserved.",
      data: { member },
    });
  },
);

export { membersRouter };
