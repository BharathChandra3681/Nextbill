import type { FastifyInstance } from 'fastify';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { rateCardSchema, serviceSchema, uuid } from '@billing/shared';
import { db } from '../db/client';
import { projects, rateCards, services } from '../db/schema';
import { notFound, parse } from '../lib/errors';
import { dec, parseList, searchAny, sendCsv, toCsv } from '../lib/list';
import { diffObjects, logActivity } from '../services/activity';

const idParam = z.object({ id: uuid });

export async function serviceRoutes(app: FastifyInstance) {
  app.get('/api/services', async (req, reply) => {
    const p = parseList(req.query);
    const rows = await db
      .select()
      .from(services)
      .where(
        and(
          searchAny(p.q, [services.name, services.sacCode, services.category]),
          p.status === 'all'
            ? undefined
            : p.status === 'archived'
              ? eq(services.isActive, false)
              : eq(services.isActive, true),
        ),
      )
      .orderBy(asc(services.sortOrder), asc(services.name));
    if (p.csv) {
      return sendCsv(
        reply,
        'services.csv',
        toCsv(rows, [
          { label: 'Service', value: (s) => s.name },
          { label: 'SAC', value: (s) => s.sacCode },
          { label: 'GST %', value: (s) => s.gstRate },
          { label: 'Unit', value: (s) => s.defaultUnit },
          { label: 'Default rate', value: (s) => dec(s.defaultRateMinor) },
          { label: 'Currency', value: (s) => s.defaultCurrency },
          { label: 'Category', value: (s) => s.category },
          { label: 'Active', value: (s) => (s.isActive ? 'yes' : 'no') },
        ]),
      );
    }
    return { items: rows, total: rows.length, page: 1, pageSize: rows.length };
  });

  app.post('/api/services', async (req) => {
    const input = parse(serviceSchema, req.body);
    const [row] = await db.insert(services).values(input).returning();
    await logActivity(db, {
      entityType: 'service',
      entityId: row!.id,
      action: 'create',
      summary: `Service "${row!.name}" added`,
    });
    return row;
  });

  app.put('/api/services/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    const input = parse(serviceSchema, req.body);
    const [before] = await db.select().from(services).where(eq(services.id, id));
    if (!before) throw notFound('Service not found');
    const [row] = await db.update(services).set(input).where(eq(services.id, id)).returning();
    await logActivity(db, {
      entityType: 'service',
      entityId: id,
      action: 'update',
      summary: `Service "${row!.name}" updated`,
      diff: diffObjects(before, row!),
    });
    return row;
  });

  // ── Rate cards ──
  app.get('/api/rate-cards', async (req) => {
    const { clientId } = parse(z.object({ clientId: uuid.optional() }), req.query);
    const rows = await db
      .select({
        rc: rateCards,
        serviceName: services.name,
        sacCode: services.sacCode,
        gstRate: services.gstRate,
        projectName: projects.name,
      })
      .from(rateCards)
      .leftJoin(services, eq(services.id, rateCards.serviceId))
      .leftJoin(projects, eq(projects.id, rateCards.projectId))
      .where(clientId ? eq(rateCards.clientId, clientId) : undefined)
      .orderBy(asc(rateCards.roleName));
    return rows.map((r) => ({
      ...r.rc,
      serviceName: r.serviceName,
      sacCode: r.sacCode,
      gstRate: r.gstRate,
      projectName: r.projectName,
    }));
  });

  app.post('/api/rate-cards', async (req) => {
    const input = parse(rateCardSchema, req.body);
    const [row] = await db.insert(rateCards).values(input).returning();
    await logActivity(db, {
      entityType: 'client',
      entityId: input.clientId,
      action: 'rate_card_add',
      summary: `Rate card "${row!.roleName}" added`,
    });
    return row;
  });

  app.put('/api/rate-cards/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    const input = parse(rateCardSchema, req.body);
    const [before] = await db.select().from(rateCards).where(eq(rateCards.id, id));
    if (!before) throw notFound('Rate card not found');
    const [row] = await db.update(rateCards).set(input).where(eq(rateCards.id, id)).returning();
    await logActivity(db, {
      entityType: 'client',
      entityId: input.clientId,
      action: 'rate_card_update',
      summary: `Rate card "${row!.roleName}" updated`,
      diff: diffObjects(before, row!),
    });
    return row;
  });

  app.delete('/api/rate-cards/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    const [row] = await db.delete(rateCards).where(eq(rateCards.id, id)).returning();
    if (!row) throw notFound('Rate card not found');
    await logActivity(db, {
      entityType: 'client',
      entityId: row.clientId,
      action: 'rate_card_delete',
      summary: `Rate card "${row.roleName}" deleted`,
    });
    return { ok: true };
  });
}
