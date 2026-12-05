import type { FastifyBaseLogger } from 'fastify';
import { runRecurring } from '../services/recurring';

export type ScheduledJob = {
  name: string;
  cron: string;
  tz: string;
  run: (log: FastifyBaseLogger) => Promise<void>;
};

/** Scheduled jobs (pg-boss cron). Email retries and reminders are set up in jobs/index.ts. */
export const jobRegistry: ScheduledJob[] = [
  {
    // Creates review-only drafts for schedules due today (early, before the 10:00 reminders).
    name: 'recurring-drafts',
    cron: '0 6 * * *',
    tz: 'Asia/Kolkata',
    run: async (log) => {
      const created = await runRecurring();
      if (created.length) log.info({ created }, 'recurring drafts created');
    },
  },
];
