import type { Request, Response } from "express";
import { Router } from "express";
import {
  authenticate,
  authorize,
  requirePermission,
} from "../middleware/auth.js";
import { validateRequest } from "../middleware/validate.js";
import {
  correctPaymentRecord,
  getPaymentReceipt,
  listOutstandingBalances,
  listPayments,
  recordManualPayment,
  refundPaymentRecord,
} from "../services/payments.service.js";
import {
  correctPaymentSchema,
  recordPaymentSchema,
  refundPaymentSchema,
} from "../validators/gym.validators.js";

const paymentsRouter = Router();

paymentsRouter.use(authenticate);

paymentsRouter.get(
  "/",
  requirePermission("VIEW_PAYMENTS"),
  async (req: Request, res: Response) => {
    const data = await listPayments(req.query as Record<string, unknown>);
    res.status(200).json({ status: "ok", data });
  },
);

paymentsRouter.get(
  "/outstanding",
  requirePermission("VIEW_PAYMENTS"),
  async (req: Request, res: Response) => {
    const data = await listOutstandingBalances(req.query as Record<string, unknown>);
    res.status(200).json({ status: "ok", data });
  },
);

paymentsRouter.post(
  "/",
  requirePermission("RECORD_PAYMENTS"),
  validateRequest({ body: recordPaymentSchema }),
  async (req: Request, res: Response) => {
    const result = await recordManualPayment(req.body, req.auth!.userId, req.ip);
    res.status(result.deduplicated ? 200 : 201).json({
      status: "ok",
      message: result.deduplicated
        ? "Duplicate payment request prevented; returning existing record."
        : "Payment recorded successfully.",
      data: { payment: result.payment },
    });
  },
);

paymentsRouter.get(
  "/:id",
  requirePermission("VIEW_PAYMENTS"),
  async (req: Request, res: Response) => {
    const data = await getPaymentReceipt(String(req.params.id));
    res.status(200).json({ status: "ok", data });
  },
);

paymentsRouter.get(
  "/:id/receipt",
  requirePermission("VIEW_PAYMENTS"),
  async (req: Request, res: Response) => {
    const data = await getPaymentReceipt(String(req.params.id));
    res.status(200).json({ status: "ok", data });
  },
);

paymentsRouter.post(
  "/:id/correct",
  authorize("OWNER"),
  validateRequest({ body: correctPaymentSchema }),
  async (req: Request, res: Response) => {
    const data = await correctPaymentRecord(
      String(req.params.id),
      req.body,
      req.auth!.userId,
      req.ip,
    );
    res.status(201).json({
      status: "ok",
      message: "Payment correction recorded with audit trail.",
      data,
    });
  },
);

paymentsRouter.post(
  "/:id/refund",
  authorize("OWNER"),
  validateRequest({ body: refundPaymentSchema }),
  async (req: Request, res: Response) => {
    const refund = await refundPaymentRecord(
      String(req.params.id),
      req.body,
      req.auth!.userId,
      req.ip,
    );
    res.status(201).json({
      status: "ok",
      message: "Refund recorded safely.",
      data: { refund },
    });
  },
);

export { paymentsRouter };
