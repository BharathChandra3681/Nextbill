import { buildApp } from './app';
import { env } from './env';
import { startJobs, stopJobs } from './jobs';
import { closeBrowser } from './services/pdf';

const app = await buildApp();
await app.listen({ host: env.HOST, port: env.PORT });
app.log.info(`Billing API on http://${env.HOST}:${env.PORT} (EMAIL_MODE=${env.EMAIL_MODE})`);
if (env.JOBS_ENABLED) await startJobs(app.log);

const shutdown = async () => {
  await stopJobs();
  await closeBrowser();
  await app.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
