import { PgBoss } from 'pg-boss';
import type { FastifyBaseLogger } from 'fastify';
import { env } from '../env';
import { deliver, setRetryQueue } from '../services/email/send';
import { runReminders } from '../services/reminders';
import { jobRegistry } from './registry';

let boss: PgBoss | null = null;

export const QUEUES = { emailRetry: 'email-retry', reminders: 'reminders' } as const;

/** Background jobs live in Postgres (pg-boss): email retries, daily reminders, recurring drafts, backups. */
export async function startJobs(log: FastifyBaseLogger) {
  boss = new PgBoss({ connectionString: env.DATABASE_URL, schema: 'pgboss' });
  boss.on('error', (err) => log.error({ err }, 'pg-boss error'));
  await boss.start();

  await boss.createQueue(QUEUES.emailRetry);
  await boss.work<{ logId: string; attachTimesheet: boolean }>(QUEUES.emailRetry, async (jobs) => {
    for (const job of jobs) await deliver(job.data.logId, job.data.attachTimesheet);
  });
  setRetryQueue(async (logId, attachTimesheet) => {
    // Exponential backoff: 1, 2, 4 minutes.
    const { attempts } = await import('../services/email/attempts').then((m) => m.attemptsOf(logId));
    await boss!.sendAfter(
      QUEUES.emailRetry,
      { logId, attachTimesheet },
      null,
      60 * 2 ** Math.max(0, attempts - 1),
    );
  });

  await boss.createQueue(QUEUES.reminders);
  await boss.work(QUEUES.reminders, async () => {
    const r = await runReminders();
    log.info(r, 'payment reminders');
  });
  await boss.schedule(QUEUES.reminders, '0 10 * * *', null, { tz: 'Asia/Kolkata' });

  for (const j of jobRegistry) {
    await boss.createQueue(j.name);
    await boss.work(j.name, async () => {
      await j.run(log);
    });
    await boss.schedule(j.name, j.cron, null, { tz: j.tz });
  }
  log.info('Background jobs started');
}

export async function stopJobs() {
  setRetryQueue(null);
  await boss?.stop({ graceful: true, timeout: 10_000 }).catch(() => {});
  boss = null;
}
