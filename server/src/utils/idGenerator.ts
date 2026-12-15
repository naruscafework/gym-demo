import crypto from "node:crypto";
import type { ClientSession } from "mongoose";
import { AppError } from "../middleware/errorHandler.js";

export interface UniqueExistsModel {
  exists: (filter: Record<string, unknown>) => {
    session: (session: ClientSession) => Promise<unknown>;
  } & Promise<unknown>;
}

export async function generatePrefixedUniqueCode(
  prefix: string,
  field: string,
  model: UniqueExistsModel,
  session: ClientSession | null = null,
): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
    const candidate = `${prefix}-${suffix}`;
    const query = model.exists({ [field]: candidate });
    const exists = session ? await query.session(session) : await query;
    if (!exists) {
      return candidate;
    }
  }
  throw new AppError(`Failed to generate unique ${prefix} identifier.`, 500, "ID_GENERATION_FAILED");
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
