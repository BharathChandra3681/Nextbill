import type { FastifyInstance } from 'fastify';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  clientSchema,
  quickClientSchema,
  stateName,
  uuid,
  countryName,
  validateGstin,
  type ClientInput,
  currencyForCountry,
} from '@billing/shared';
import { db } from '../db/client';
import { clients, projects, rateCards, services } from '../db/schema';
import { notFound, parse } from '../lib/errors';
import { countAll, orderBy, parseList, searchAny, sendCsv, toCsv } from '../lib/list';
import { diffObjects, logActivity } from '../services/activity';

const idParam = z.object({ id: uuid });

export function normalizeClient(input: ClientInput) {
  if (input.kind === 'domestic') {
    return { ...input, countryCode: 'IN', stateName: stateName(input.stateCode), taxId: input.taxId ?? null };
  }
  return { ...input, gstin: null, stateCode: null };
}

export async function clientRoutes(app: FastifyInstance) {
  app.get('/api/clients', async (req, reply) => {
    const p = parseList(req.query);
    const where = and(
      searchAny(p.q, [
        clients.displayName,
        clients.legalName,
        clients.gstin,
        clients.contactName,
        clients.city,
      ]),
      p.kind ? eq(clients.kind, p.kind as 'domestic' | 'foreign') : undefined,
      p.currency ? eq(clients.defaultCurrency, p.currency) : undefined,
      p.status === 'archived'
        ? eq(clients.isActive, false)
        : p.status === 'all'
          ? undefined
          : eq(clients.isActive, true),
    );
    const order = orderBy(
      p.sort,
      p.dir,
      {
        name: clients.displayName,
        kind: clients.kind,
        currency: clients.defaultCurrency,
        city: clients.city,
        created: clients.createdAt,
      },
      [asc(clients.displayName)],
    );
    const q = db
      .select({ client: clients, total: countAll })
      .from(clients)
      .where(where)
      .orderBy(...order);
    if (p.csv) {
      const rows = (await q).map((r) => r.client);
      return sendCsv(
        reply,
        'clients.csv',
        toCsv(rows, [
          { label: 'Name', value: (c) => c.displayName },
          { label: 'Legal name', value: (c) => c.legalName },
          { label: 'Type', value: (c) => c.kind },
          { label: 'GSTIN', value: (c) => c.gstin },
          { label: 'Tax ID', value: (c) => c.taxId },
          { label: 'City', value: (c) => c.city },
          { label: 'State', value: (c) => c.stateName },
          { label: 'Country', value: (c) => countryName(c.countryCode) },
          { label: 'Currency', value: (c) => c.defaultCurrency },
          { label: 'Contact', value: (c) => c.contactName },
          { label: 'Email', value: (c) => c.emailTo.join('; ') },
          { label: 'Phone', value: (c) => c.phone },
          { label: 'Payment terms (days)', value: (c) => c.paymentTermsDays },
          { label: 'Active', value: (c) => (c.isActive ? 'yes' : 'no') },
        ]),
      );
    }
    const rows = await q.limit(p.pageSize).offset((p.page - 1) * p.pageSize);
    return {
      items: rows.map((r) => r.client),
      total: rows[0]?.total ?? 0,
      page: p.page,
      pageSize: p.pageSize,
    };
  });

  /** Light list for autocompletes. */
  app.get('/api/clients/lookup', async () =>
    db
      .select({
        id: clients.id,
        displayName: clients.displayName,
        kind: clients.kind,
        gstin: clients.gstin,
        city: clients.city,
        countryCode: clients.countryCode,
        defaultCurrency: clients.defaultCurrency,
      })
      .from(clients)
      .where(eq(clients.isActive, true))
      .orderBy(asc(clients.displayName)),
  );

  app.get('/api/clients/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    const [client] = await db.select().from(clients).where(eq(clients.id, id));
    if (!client) throw notFound('Client not found');
    const [projectList, rateCardList] = await Promise.all([
      db.select().from(projects).where(eq(projects.clientId, id)).orderBy(asc(projects.name)),
      db
        .select({ rc: rateCards, serviceName: services.name, projectName: projects.name })
        .from(rateCards)
        .leftJoin(services, eq(services.id, rateCards.serviceId))
        .leftJoin(projects, eq(projects.id, rateCards.projectId))
        .where(eq(rateCards.clientId, id))
        .orderBy(asc(rateCards.roleName)),
    ]);
    return {
      client,
      projects: projectList,
      rateCards: rateCardList.map((r) => ({
        ...r.rc,
        serviceName: r.serviceName,
        projectName: r.projectName,
      })),
    };
  });

  app.post('/api/clients', async (req) => {
    const input = normalizeClient(parse(clientSchema, req.body));
    const [row] = await db.insert(clients).values(input).returning();
    await logActivity(db, {
      entityType: 'client',
      entityId: row!.id,
      action: 'create',
      summary: `Client "${row!.displayName}" added`,
    });
    return row;
  });

  /** "+ Add as new client" from inside the editor. */
  app.post('/api/clients/quick', async (req) => {
    const q = parse(quickClientSchema, req.body);
    let stateCode = q.stateCode ?? null;
    if (q.kind === 'domestic' && q.gstin) {
      const g = validateGstin(q.gstin);
      if (g.valid) stateCode = g.stateCode;
    }
    const input = normalizeClient(
      parse(clientSchema, {
        displayName: q.displayName,
        kind: q.kind,
        gstin: q.kind === 'domestic' ? (q.gstin ?? '') : '',
        taxId: q.taxId ?? '',
        stateCode: q.kind === 'domestic' ? stateCode : '',
        countryCode: q.kind === 'domestic' ? 'IN' : q.countryCode,
        defaultCurrency:
          q.defaultCurrency ?? (q.kind === 'domestic' ? 'INR' : currencyForCountry(q.countryCode)),
        emailTo: q.email ? [q.email] : [],
        emailCc: [],
      }),
    );
    const [row] = await db.insert(clients).values(input).returning();
    await logActivity(db, {
      entityType: 'client',
      entityId: row!.id,
      action: 'create',
      summary: `Client "${row!.displayName}" added from the editor`,
    });
    return row;
  });

  app.put('/api/clients/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    const input = normalizeClient(parse(clientSchema, req.body));
    const [before] = await db.select().from(clients).where(eq(clients.id, id));
    if (!before) throw notFound('Client not found');
    const [row] = await db.update(clients).set(input).where(eq(clients.id, id)).returning();
    await logActivity(db, {
      entityType: 'client',
      entityId: id,
      action: 'update',
      summary: `Client "${row!.displayName}" updated`,
      diff: diffObjects(before, row!),
    });
    return row;
  });

  app.post('/api/clients/:id/archive', async (req) => {
    const { id } = parse(idParam, req.params);
    const { active } = parse(z.object({ active: z.boolean() }), req.body);
    const [row] = await db.update(clients).set({ isActive: active }).where(eq(clients.id, id)).returning();
    if (!row) throw notFound('Client not found');
    await logActivity(db, {
      entityType: 'client',
      entityId: id,
      action: active ? 'restore' : 'archive',
      summary: `Client "${row.displayName}" ${active ? 'restored' : 'archived'}`,
    });
    return row;
  });
}
