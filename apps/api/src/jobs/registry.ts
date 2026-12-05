import type { FastifyBaseLogger } from 'fastify';

/** Scheduled jobs added by later phases (recurring drafts, backups). */
export const jobRegistry: Array<{
  name: string;
  cron: string;
  tz: string;
  run: (log: FastifyBaseLogger) => Promise<void>;
}> = [];
