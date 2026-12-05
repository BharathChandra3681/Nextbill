import type { FastifyBaseLogger } from 'fastify';

/** Background jobs (pg-boss). Filled in by later phases. */
export async function startJobs(_log: FastifyBaseLogger) {}
export async function stopJobs() {}
