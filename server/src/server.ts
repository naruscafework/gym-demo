import { createApp } from "./app.js";
import { connectToDatabase, disconnectFromDatabase } from "./config/db.js";
import { env } from "./config/env.js";

async function startServer(): Promise<void> {
  await connectToDatabase();

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(
      `[server] Warrior Gym API listening on port ${env.port} (${env.nodeEnv})`,
    );
  });

  const shutdown = async (signal: string) => {
    console.log(`[server] Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await disconnectFromDatabase();
      process.exit(0);
    });

    const forceShutdownTimer: NodeJS.Timeout = setTimeout(() => {
      console.error("[server] Forced shutdown after timeout.");
      process.exit(1);
    }, 10000);
    forceShutdownTimer.unref();
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

void startServer().catch((err) => {
  console.error("[server] Fatal startup error:", err);
  process.exit(1);
});
