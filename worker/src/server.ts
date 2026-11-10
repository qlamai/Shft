import http from 'http';
import { config } from './config';

let isWorkerHealthy = true;
let lastProcessedTime: string | null = null;
let jobsProcessedCount = 0;

export function recordJobProcessed(): void {
  jobsProcessedCount++;
  lastProcessedTime = new Date().toISOString();
}

export function setWorkerHealth(healthy: boolean): void {
  isWorkerHealthy = healthy;
}

export function startHealthServer(): http.Server {
  const server = http.createServer((req, res) => {
    const url = req.url?.split('?')[0] || '/';

    if (url === '/' || url === '/health' || url === '/healthz') {
      const statusCode = isWorkerHealthy ? 200 : 503;
      const responsePayload = JSON.stringify({
        status: isWorkerHealthy ? 'ok' : 'unhealthy',
        uptime: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
        lastJobProcessedAt: lastProcessedTime,
        jobsProcessed: jobsProcessedCount,
      });

      res.writeHead(statusCode, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache, no-store',
      });
      res.end(responsePayload);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not Found');
  });

  server.listen(config.port, () => {
    console.log(`[Health Server] Listening on http://0.0.0.0:${config.port}/health`);
  });

  return server;
}

