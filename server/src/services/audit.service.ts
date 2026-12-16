import mongoose, { type ClientSession, type Types } from "mongoose";
import { AuditLog } from "../models/AuditLog.js";

const REDACTED_KEYS = new Set([
  "password",
  "passwordhash",
  "currentpassword",
  "newpassword",
  "setupsecret",
  "accesstoken",
  "refreshtoken",
  "token",
  "tokenhash",
  "secret",
  "pin",
  "kioskpin",
  "kioskpinhash",
  "maintenancepin",
  "activationcode",
  "devicetoken",
]);

function scrubMetadata(input: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  if (!input) return undefined;
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (REDACTED_KEYS.has(key.toLowerCase())) {
      output[key] = "[REDACTED]";
      continue;
    }
    output[key] = value;
  }
  return output;
}

export interface AuditEntryInput {
  userId?: Types.ObjectId | string;
  action: string;
  entityType: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
  session?: ClientSession | null;
}

export async function recordAuditLog(entry: AuditEntryInput): Promise<void> {
  try {
    const resolvedUserId =
      typeof entry.userId === "string"
        ? mongoose.Types.ObjectId.isValid(entry.userId)
          ? new mongoose.Types.ObjectId(entry.userId)
          : undefined
        : entry.userId;

    await AuditLog.create(
      [
        {
          user: resolvedUserId,
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId,
          metadata: scrubMetadata(entry.metadata),
          ipAddress: entry.ipAddress,
        },
      ],
      entry.session ? { session: entry.session } : undefined,
    );
  } catch (err: unknown) {
    // Audit logging failures should never mask primary auth errors unless inside an aborted tx.
    const message = err instanceof Error ? err.message : String(err);
    console.error("[audit] Failed to record audit entry:", message);
  }
}
