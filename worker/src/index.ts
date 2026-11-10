import { config } from './config';
import { claimNextJob, processJob } from './stitcher';
import { startHealthServer, recordJobProcessed, setWorkerHealth } from './server';

let isShuttingDown = false;

async function runWorkerLoop(): Promise<void> {
  console.log(`[Worker] Started shft Video Worker polling every ${config.pollIntervalMs / 1000}s`);

  while (!isShuttingDown) {
    try {
      const job = await claimNextJob();
      if (job) {
        console.log(`[Worker] Claimed job ${job.id}. Processing...`);
        await processJob(job);
        recordJobProcessed();

        // Immediately check if there is another queued job before sleeping
        continue;
      }
    } catch (err) {
      console.error('[Worker] Unexpected error in polling loop:', err);
    }

    // Sleep for the poll interval
    await new Promise((resolve) => setTimeout(resolve, config.pollIntervalMs));
  }

  console.log('[Worker] Worker loop stopped.');
}

async function main(): Promise<void> {
  // Start HTTP health-check server (Render, Railway, Fly.io require this)
  const server = startHealthServer();

  const shutdown = async (signal: string) => {
    if (isShuttingDown) return;
    console.log(`\n[Worker] Received ${signal}. Shutting down gracefully...`);
    isShuttingDown = true;
    setWorkerHealth(false);

    server.close(() => {
      console.log('[Worker] Health server closed.');
      process.exit(0);
    });

    // Force exit after 10s if tasks are hanging
    setTimeout(() => {
      console.warn('[Worker] Forced shutdown timeout.');
      process.exit(1);
    }, 10000).unref();
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await runWorkerLoop();
}

void main().catch((err) => {
  console.error('[Worker] Fatal startup error:', err);
  process.exit(1);
});

