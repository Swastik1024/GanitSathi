import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import { env } from "../config/env.js";
import { processOmrScanJob } from "./omrClient.js";

const QUEUE_NAME = "omr-scan-processing";

let connection: Redis | null = null;
let omrQueue: Queue<{ scanId: string }> | null = null;
let omrWorker: Worker<{ scanId: string }> | null = null;

function getRedisConnection(): Redis | null {
  if (!env.REDIS_URL) return null;
  if (!connection) {
    connection = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });
  }
  return connection;
}

/**
 * Starts the BullMQ worker when REDIS_URL is configured.
 * When REDIS_URL is unset, processing falls back automatically to in-process execution.
 */
export function startOmrWorker(): void {
  const conn = getRedisConnection();
  if (!conn || omrWorker) return;

  omrWorker = new Worker<{ scanId: string }>(
    QUEUE_NAME,
    async (job) => {
      await processOmrScanJob(job.data.scanId);
    },
    {
      connection: conn,
      concurrency: 2,
    },
  );
}

/**
 * Enqueues an OMR scan job (QUEUED -> PROCESSING -> MANUAL_REVIEW | RESCAN_REQUIRED | APPROVED).
 * Uses BullMQ + Redis when REDIS_URL is set, otherwise runs asynchronously in-process.
 */
export async function enqueueOmrScanJob(scanId: string): Promise<"bullmq" | "in-process"> {
  const conn = getRedisConnection();
  if (!conn) {
    setImmediate(() => {
      void processOmrScanJob(scanId);
    });
    return "in-process";
  }

  if (!omrQueue) {
    omrQueue = new Queue<{ scanId: string }>(QUEUE_NAME, {
      connection: conn,
      defaultJobOptions: {
        attempts: 2,
        backoff: { type: "exponential", delay: 2000 },
        removeOnComplete: 100,
        removeOnFail: 200,
      },
    });
  }

  await omrQueue.add("process-scan", { scanId }, { jobId: `scan-${scanId}` });
  return "bullmq";
}

export async function closeOmrQueue(): Promise<void> {
  await omrWorker?.close();
  await omrQueue?.close();
  if (connection) {
    await connection.quit();
  }
  omrWorker = null;
  omrQueue = null;
  connection = null;
}
