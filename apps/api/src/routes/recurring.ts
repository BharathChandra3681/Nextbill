import type { FastifyInstance } from 'fastify';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { isoDate, uuid } from '@billing/shared';
import { db } from '../db/client';
import { clients, documents, recurringSchedules } from '../db/schema';
import { HttpError, parse } from '../lib/errors';
import { logActivity } from '../services/activity';
import { createSchedule, nextOccurrence, runRecurring } from '../services/recurring';
import { indiaToday } from '../services/reminders';

const idParam = z.object({ id: uuid });

export async function recurringRoutes(app: FastifyInstance) {
  app.get('/api/recurring', async () =>
    db
      .select({ s: recurringSchedules, clientName: clients.displayName, templateNumber: documents.number })
      .from(recurringSchedules)
      .innerJoin(clients, eq(clients.id, recurringSchedules.clientId))
      .innerJoin(documents, eq(documents.id, recurringSchedules.templateDocumentId))
      .orderBy(desc(recurringSchedules.createdAt))
      .then((rows) =>
        rows.map((r) => ({ ...r.s, clientName: r.clientName, templateNumber: r.templateNumber })),
      ),
  );

  app.get('/api/documents/:id/recurring', async (req) => {
    const { id } = parse(idParam, req.params);
    const [s] = await db
      .select()
      .from(recurringSchedules)
      .where(eq(recurringSchedules.templateDocumentId, id))
      .orderBy(desc(recurringSchedules.createdAt))
      .limit(1);
    return s ?? null;
  });

  app.post('/api/documents/:id/recurring', async (req) => {
    const { id } = parse(idParam, req.params);
    const { dayOfMonth } = parse(
      z.object({ dayOfMonth: z.number().int().min(1).max(31).default(1) }),
      req.body ?? {},
    );
    return createSchedule(id, dayOfMonth);
  });

  app.put('/api/recurring/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    const input = parse(
      z.object({ isActive: z.boolean(), dayOfMonth: z.number().int().min(1).max(31) }),
      req.body,
    );
    const [before] = await db.select().from(recurringSchedules).where(eq(recurringSchedules.id, id));
    if (!before) throw new HttpError(404, 'Schedule not found');
    const [row] = await db
      .update(recurringSchedules)
      .set({
        ...input,
        nextRunDate:
          input.dayOfMonth !== before.dayOfMonth || (input.isActive && !before.isActive)
            ? nextOccurrence(indiaToday(), input.dayOfMonth, true)
            : before.nextRunDate,
      })
      .where(eq(recurringSchedules.id, id))
      .returning();
    await logActivity(db, {
      entityType: 'document',
      entityId: before.templateDocumentId,
      action: 'recurring_update',
      summary: `Recurring schedule ${input.isActive ? 'active' : 'paused'}, day ${input.dayOfMonth}`,
    });
    return row;
  });

  app.delete('/api/recurring/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    const [row] = await db
      .delete(recurringSchedules)
      .where(eq(recurringSchedules.id, id))
      .returning()
      .catch(async () => {
        // Drafts created from it reference the schedule: keep the row, just stop it.
        return db
          .update(recurringSchedules)
          .set({ isActive: false })
          .where(eq(recurringSchedules.id, id))
          .returning();
      });
    if (row)
      await logActivity(db, {
        entityType: 'document',
        entityId: row.templateDocumentId,
        action: 'recurring_stop',
        summary: 'Recurring schedule stopped',
      });
    return { ok: true };
  });

  /** Runs the recurring pass now (same as the daily job); optional date for testing. */
  app.post('/api/recurring/run', async (req) => {
    const { today } = parse(z.object({ today: isoDate.optional() }), req.body ?? {});
    return { created: await runRecurring(today) };
  });

  app.get('/api/recurring/waiting', async () => {
    const [r] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(documents)
      .where(and(eq(documents.status, 'draft'), sql`${documents.recurringScheduleId} is not null`));
    return { count: r?.n ?? 0 };
  });
}
