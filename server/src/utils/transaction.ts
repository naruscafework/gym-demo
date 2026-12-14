import mongoose, { type ClientSession } from "mongoose";

function isTransactionUnsupportedError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const message = error.message;
  return (
    message.includes("Transaction numbers are only allowed on a replica set member or mongos") ||
    message.includes("does not support transactions") ||
    message.includes("Sessions are not supported")
  );
}

/**
 * Execute multi-document writes inside a MongoDB transaction when supported by
 * the connected deployment (replica set / Atlas / mongos), falling back safely
 * to non-transactional execution on standalone instances.
 */
export async function withOptionalTransaction<T>(
  work: (session: ClientSession | null) => Promise<T>,
): Promise<T> {
  if (mongoose.connection.readyState !== 1) {
    return work(null);
  }

  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } catch (error: unknown) {
    if (isTransactionUnsupportedError(error)) {
      return work(null);
    }
    throw error;
  } finally {
    await session.endSession();
  }
}
