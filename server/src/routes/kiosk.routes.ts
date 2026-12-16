import type { Request, Response } from "express";
import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import { authenticateKioskDevice } from "../middleware/kioskAuth.js";
import {
  authRateLimiter,
  kioskPinRateLimiter,
  kioskSyncRateLimiter,
} from "../middleware/security.js";
import { validateRequest } from "../middleware/validate.js";
import {
  activateKioskDevice,
  getKioskDirectory,
  listKioskDevices,
  listKioskSyncEvents,
  regenerateKioskActivationCode,
  registerKioskDevice,
  resolveKioskSyncConflict,
  revokeKioskDevice,
  setKioskMaintenancePin,
  setMemberKioskPin,
  syncKioskEvents,
  verifyKioskMaintenancePin,
  verifyKioskMemberPinOnline,
} from "../services/kiosk.service.js";
import {
  activateKioskSchema,
  kioskSyncBatchSchema,
  registerKioskDeviceSchema,
  resolveSyncConflictSchema,
  setMaintenancePinSchema,
  setMemberKioskPinSchema,
  verifyKioskMemberPinSchema,
  verifyMaintenancePinSchema,
} from "../validators/kiosk.validators.js";

const kioskRouter = Router();

// ---------------------------------------------------------------------------
// Tablet Device Activation (One-time Owner-issued activation code; no User JWT)
// ---------------------------------------------------------------------------
kioskRouter.post(
  "/activate",
  authRateLimiter,
  validateRequest({ body: activateKioskSchema }),
  async (req: Request, res: Response) => {
    const { deviceCode, activationCode } = req.body as {
      deviceCode: string;
      activationCode: string;
    };
    const activated = await activateKioskDevice(
      deviceCode,
      activationCode,
      req.get("user-agent"),
      req.ip,
    );
    res.status(200).json({
      status: "ok",
      message: "Kiosk tablet activated.",
      data: activated,
    });
  },
);

// ---------------------------------------------------------------------------
// Restricted Kiosk Tablet API (Device Token ONLY; zero Owner/Staff access)
// ---------------------------------------------------------------------------
kioskRouter.get("/status", authenticateKioskDevice, async (req: Request, res: Response) => {
  res.status(200).json({
    status: "ok",
    data: {
      device: req.kiosk,
      serverTime: new Date().toISOString(),
    },
  });
});

kioskRouter.get("/directory", authenticateKioskDevice, async (req: Request, res: Response) => {
  const data = await getKioskDirectory(req.kiosk!);
  res.status(200).json({ status: "ok", data });
});

kioskRouter.post(
  "/verify-pin",
  authenticateKioskDevice,
  kioskPinRateLimiter,
  validateRequest({ body: verifyKioskMemberPinSchema }),
  async (req: Request, res: Response) => {
    const { memberId, pin } = req.body as { memberId: string; pin: string };
    const result = await verifyKioskMemberPinOnline(memberId, pin, req.kiosk!, req.ip);
    res.status(200).json({ status: "ok", data: result });
  },
);

kioskRouter.post(
  "/sync",
  authenticateKioskDevice,
  kioskSyncRateLimiter,
  validateRequest({ body: kioskSyncBatchSchema }),
  async (req: Request, res: Response) => {
    const { items } = req.body as Parameters<typeof syncKioskEvents>[0] extends infer T
      ? { items: T }
      : never;
    const result = await syncKioskEvents(items, req.kiosk!, req.ip);
    res.status(200).json({
      status: "ok",
      message: `Processed ${items.length} kiosk attendance event(s).`,
      data: result,
    });
  },
);

kioskRouter.post(
  "/verify-maintenance-pin",
  authenticateKioskDevice,
  kioskPinRateLimiter,
  validateRequest({ body: verifyMaintenancePinSchema }),
  async (req: Request, res: Response) => {
    const { pin } = req.body as { pin: string };
    const result = await verifyKioskMaintenancePin(pin, req.kiosk!, req.ip);
    res.status(200).json({ status: "ok", data: result });
  },
);

// ---------------------------------------------------------------------------
// Owner-Only Kiosk Administration API (Requires Owner JWT via `authenticate`)
// ---------------------------------------------------------------------------
kioskRouter.use("/admin", authenticate, authorize("OWNER"));

kioskRouter.get("/admin/devices", async (_req: Request, res: Response) => {
  const data = await listKioskDevices();
  res.status(200).json({ status: "ok", data });
});

kioskRouter.post(
  "/admin/devices",
  validateRequest({ body: registerKioskDeviceSchema }),
  async (req: Request, res: Response) => {
    const created = await registerKioskDevice(req.body, req.auth!.userId, req.ip);
    res.status(201).json({
      status: "ok",
      message: "Kiosk device registered. Use the one-time activation code on the tablet.",
      data: created,
    });
  },
);

kioskRouter.post(
  "/admin/devices/:id/regenerate-code",
  async (req: Request, res: Response) => {
    const result = await regenerateKioskActivationCode(
      String(req.params.id),
      req.auth!.userId,
      req.ip,
    );
    res.status(200).json({
      status: "ok",
      message: "Generated new single-use kiosk activation code.",
      data: result,
    });
  },
);

kioskRouter.post("/admin/devices/:id/revoke", async (req: Request, res: Response) => {
  const device = await revokeKioskDevice(
    String(req.params.id),
    req.auth!.userId,
    req.ip,
  );
  res.status(200).json({
    status: "ok",
    message: "Kiosk device revoked.",
    data: { device },
  });
});

kioskRouter.get("/admin/sync-events", async (req: Request, res: Response) => {
  const data = await listKioskSyncEvents(req.query as Record<string, unknown>);
  res.status(200).json({ status: "ok", data });
});

kioskRouter.post(
  "/admin/sync-events/:id/resolve",
  validateRequest({ body: resolveSyncConflictSchema }),
  async (req: Request, res: Response) => {
    const { note } = req.body as { note: string };
    const event = await resolveKioskSyncConflict(
      String(req.params.id),
      note,
      req.auth!.userId,
      req.ip,
    );
    res.status(200).json({
      status: "ok",
      message: "Conflict marked resolved.",
      data: { event },
    });
  },
);

kioskRouter.post(
  "/admin/members/:memberId/pin",
  validateRequest({ body: setMemberKioskPinSchema }),
  async (req: Request, res: Response) => {
    const { pin } = req.body as { pin: string };
    const result = await setMemberKioskPin(
      String(req.params.memberId),
      pin,
      req.auth!.userId,
      req.ip,
    );
    res.status(200).json({
      status: "ok",
      message: "Member kiosk attendance PIN saved.",
      data: result,
    });
  },
);

kioskRouter.post(
  "/admin/maintenance-pin",
  validateRequest({ body: setMaintenancePinSchema }),
  async (req: Request, res: Response) => {
    const { pin } = req.body as { pin: string };
    const result = await setKioskMaintenancePin(pin, req.auth!.userId, req.ip);
    res.status(200).json({
      status: "ok",
      message: "Kiosk maintenance PIN updated.",
      data: result,
    });
  },
);

export { kioskRouter };
