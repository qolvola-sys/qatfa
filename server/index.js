import { createApp } from './app.js';
import { HOST, PORT, VERSION } from './paths.js';
import { enforceGlobalLimit, hydrateAll, sweepAll } from './library.js';
import { shutdownJobs } from './jobs.js';

hydrateAll();
sweepAll();

const app = createApp();
const server = app.listen(PORT, HOST, () => {
  console.log(`[qatfa] ${VERSION} listening on http://${HOST}:${PORT}`);
});

// Finished files expire quickly on a public deployment; keep the disk tidy.
const sweeper = setInterval(() => {
  try {
    sweepAll();
    enforceGlobalLimit();
  } catch (error) {
    console.error('[qatfa] sweep failed:', error instanceof Error ? error.message : error);
  }
}, 10 * 60 * 1000);
sweeper.unref?.();

async function shutdown(signal) {
  console.log(`[qatfa] ${signal} received, shutting down`);
  clearInterval(sweeper);
  server.close(() => process.exit(0));
  await shutdownJobs();
  setTimeout(() => process.exit(0), 8000).unref();
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
