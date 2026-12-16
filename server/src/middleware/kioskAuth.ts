import type { NextFunction, Request, Response } from "express";
import { KioskDevice } from "../models/KioskDevice.js";
import { AppError } from "./errorHandler.js";
import { safeCompareHexOrString, sha256Hex } from "../utils/pin.js";

export interface KioskDeviceContext {
  id: string;
  deviceCode: string;
  name: string;
  location: string;
}

declare global {
  namespace Express {
    interface Request {
      kiosk?: KioskDeviceContext;
    }
  }
}

/**
 * Authenticates a dedicated Kiosk device ONLY via `Authorization: Kiosk <deviceCode>.<rawSecret>`.
 * Never accepts User Bearer JWTs and never populates `req.auth` (guaranteeing zero dashboard permissions).
 */
export async function authenticateKioskDevice(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.get("authorization");
  if (!authHeader || !authHeader.startsWith("Kiosk ")) {
    next(new AppError("Valid kiosk device credentials required.", 401, "KIOSK_UNAUTHORIZED"));
    return;
  }

  const credential = authHeader.slice(6).trim();
  const dotIdx = credential.indexOf(".");
  if (dotIdx <= 0 || dotIdx === credential.length - 1) {
    next(new AppError("Malformed kiosk device credential.", 401, "KIOSK_UNAUTHORIZED"));
    return;
  }

  const deviceCode = credential.slice(0, dotIdx).trim().toUpperCase();
  const rawSecret = credential.slice(dotIdx + 1).trim();

  if (!deviceCode || !rawSecret) {
    next(new AppError("Malformed kiosk device credential.", 401, "KIOSK_UNAUTHORIZED"));
    return;
  }

  try {
    const device = await KioskDevice.findOne({ deviceCode }).select("+deviceTokenHash");
    if (!device) {
      next(new AppError("Kiosk device is not recognized.", 401, "KIOSK_UNAUTHORIZED"));
      return;
    }

    if (device.status === "REVOKED") {
      next(
        new AppError(
          "This kiosk tablet has been revoked by the gym owner.",
          403,
          "KIOSK_DEVICE_REVOKED",
        ),
      );
      return;
    }

    if (device.status !== "ACTIVE" || !device.deviceTokenHash) {
      next(
        new AppError(
          "This kiosk device is not activated.",
          403,
          "KIOSK_NOT_ACTIVATED",
        ),
      );
      return;
    }

    const presentedHash = sha256Hex(rawSecret);
    if (!safeCompareHexOrString(presentedHash, device.deviceTokenHash)) {
      next(new AppError("Invalid kiosk device credential.", 401, "KIOSK_UNAUTHORIZED"));
      return;
    }

    req.kiosk = {
      id: device._id.toString(),
      deviceCode: device.deviceCode,
      name: device.name,
      location: device.location ?? "Main Gym",
    };

    void KioskDevice.updateOne(
      { _id: device._id },
      { $set: { lastSeenAt: new Date() } },
    ).catch(() => undefined);

    next();
  } catch (err: unknown) {
    next(err);
  }
}
