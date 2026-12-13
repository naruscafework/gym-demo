import mongoose, { type ConnectOptions } from "mongoose";
import { env } from "./env.js";

const READY_STATE_LABELS: Record<number, string> = {
  0: "disconnected",
  1: "connected",
  2: "connecting",
  3: "disconnecting",
};

let connectionPromise: Promise<typeof mongoose> | null = null;
let listenersBound = false;

function bindConnectionListeners(): void {
  if (listenersBound) return;
  listenersBound = true;

  mongoose.connection.on("connected", () => {
    if (!env.isTest) {
      console.log("[db] MongoDB connection established.");
    }
  });

  mongoose.connection.on("error", (err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[db] MongoDB connection error:", message);
  });

  mongoose.connection.on("disconnected", () => {
    if (!env.isTest) {
      console.warn("[db] MongoDB connection disconnected.");
    }
  });
}

/**
 * Connect to MongoDB Atlas using a cached singleton connection promise.
 * Safe to invoke on startup; never reconnects per request.
 */
export async function connectToDatabase(): Promise<typeof mongoose | null> {
  if (!env.mongoUri) {
    if (!env.isTest) {
      console.warn(
        "[db] MONGODB_URI is not set. Skipping database connection in Stage 1 local mode.",
      );
    }
    return null;
  }

  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }

  if (connectionPromise) {
    return connectionPromise;
  }

  bindConnectionListeners();

  const connectOptions: ConnectOptions = {
    maxPoolSize: 10,
    minPoolSize: 2,
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 45000,
    family: 4,
  };

  connectionPromise = mongoose
    .connect(env.mongoUri, connectOptions)
    .catch((err: unknown) => {
      connectionPromise = null;
      throw err;
    });

  return connectionPromise;
}

export async function disconnectFromDatabase(): Promise<void> {
  connectionPromise = null;
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export function getDatabaseHealth() {
  const stateCode = mongoose.connection.readyState;
  return {
    configured: Boolean(env.mongoUri),
    state: READY_STATE_LABELS[stateCode] ?? "unknown",
    stateCode,
  };
}
