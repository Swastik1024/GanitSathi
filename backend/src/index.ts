import { env } from "./config/env.js";
import { closeOmrQueue, startOmrWorker } from "./lib/omrQueue.js";
import { prisma } from "./lib/prisma.js";
import { buildServer } from "./server.js";

async function start(): Promise<void> {
  const app = await buildServer();
  startOmrWorker();

  const shutdown = async (signal: string) => {
    app.log.info(`Received ${signal}, shutting down...`);
    await closeOmrQueue();
    await app.close();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  await app.listen({ port: env.PORT, host: env.HOST });
}

start().catch(async (error) => {
  console.error("Failed to start GanitSathi backend:", error);
  await prisma.$disconnect();
  process.exit(1);
});
