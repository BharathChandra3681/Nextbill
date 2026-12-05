import type { FastifyInstance } from 'fastify';
import { and, asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { milestoneSchema, projectSchema, uuid } from '@billing/shared';
import { db } from '../db/client';
import { clients, milestones, projects } from '../db/schema';
import { conflict, notFound, parse } from '../lib/errors';
import { countAll, dec, orderBy, parseList, searchAny, sendCsv, toCsv } from '../lib/list';
import { diffObjects, logActivity } from '../services/activity';

const idParam = z.object({ id: uuid });

export async function projectRoutes(app: FastifyInstance) {
  app.get('/api/projects', async (req, reply) => {
    const p = parseList(req.query);
    const where = and(
      searchAny(p.q, [projects.name, projects.code, projects.poNumber, clients.displayName]),
      p.clientId ? eq(projects.clientId, p.clientId) : undefined,
      p.status === 'active' || p.status === 'closed' ? eq(projects.status, p.status) : undefined,
    );
    const order = orderBy(
      p.sort,
      p.dir,
      {
        name: projects.name,
        client: clients.displayName,
        status: projects.status,
        start: projects.startDate,
        currency: projects.currency,
      },
      [desc(projects.createdAt)],
    );
    const q = db
      .select({ project: projects, clientName: clients.displayName, total: countAll })
      .from(projects)
      .innerJoin(clients, eq(clients.id, projects.clientId))
      .where(where)
      .orderBy(...order);
    if (p.csv) {
      const rows = await q;
      return sendCsv(
        reply,
        'projects.csv',
        toCsv(rows, [
          { label: 'Project', value: (r) => r.project.name },
          { label: 'Code', value: (r) => r.project.code },
          { label: 'Client', value: (r) => r.clientName },
          { label: 'PO number', value: (r) => r.project.poNumber },
          { label: 'Status', value: (r) => r.project.status },
          { label: 'Currency', value: (r) => r.project.currency },
          { label: 'Contract value', value: (r) => dec(r.project.contractValueMinor) },
          { label: 'Start', value: (r) => r.project.startDate },
          { label: 'End', value: (r) => r.project.endDate },
        ]),
      );
    }
    const rows = await q.limit(p.pageSize).offset((p.page - 1) * p.pageSize);
    return {
      items: rows.map((r) => ({ ...r.project, clientName: r.clientName })),
      total: rows[0]?.total ?? 0,
      page: p.page,
      pageSize: p.pageSize,
    };
  });

  app.get('/api/projects/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    const [row] = await db
      .select({ project: projects, client: clients })
      .from(projects)
      .innerJoin(clients, eq(clients.id, projects.clientId))
      .where(eq(projects.id, id));
    if (!row) throw notFound('Project not found');
    const ms = await db
      .select()
      .from(milestones)
      .where(eq(milestones.projectId, id))
      .orderBy(asc(milestones.sortOrder), asc(milestones.createdAt));
    return { project: row.project, client: row.client, milestones: ms };
  });

  app.post('/api/projects', async (req) => {
    const input = parse(projectSchema, req.body);
    const [row] = await db.insert(projects).values(input).returning();
    await logActivity(db, {
      entityType: 'project',
      entityId: row!.id,
      action: 'create',
      summary: `Project "${row!.name}" added`,
    });
    return row;
  });

  app.put('/api/projects/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    const input = parse(projectSchema, req.body);
    const [before] = await db.select().from(projects).where(eq(projects.id, id));
    if (!before) throw notFound('Project not found');
    const [row] = await db.update(projects).set(input).where(eq(projects.id, id)).returning();
    await logActivity(db, {
      entityType: 'project',
      entityId: id,
      action: 'update',
      summary: `Project "${row!.name}" updated`,
      diff: diffObjects(before, row!),
    });
    return row;
  });

  // ── Milestones ──
  app.post('/api/projects/:id/milestones', async (req) => {
    const { id } = parse(idParam, req.params);
    const input = parse(milestoneSchema, req.body);
    const [project] = await db.select().from(projects).where(eq(projects.id, id));
    if (!project) throw notFound('Project not found');
    const [row] = await db
      .insert(milestones)
      .values({ ...input, projectId: id, currency: project.currency })
      .returning();
    await logActivity(db, {
      entityType: 'project',
      entityId: id,
      action: 'milestone_add',
      summary: `Milestone "${row!.name}" added to "${project.name}"`,
    });
    return row;
  });

  app.put('/api/milestones/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    const input = parse(milestoneSchema, req.body);
    const [before] = await db.select().from(milestones).where(eq(milestones.id, id));
    if (!before) throw notFound('Milestone not found');
    if (before.status === 'invoiced')
      throw conflict('This milestone has been invoiced and cannot be changed');
    const [row] = await db.update(milestones).set(input).where(eq(milestones.id, id)).returning();
    return row;
  });

  app.delete('/api/milestones/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    const [before] = await db.select().from(milestones).where(eq(milestones.id, id));
    if (!before) throw notFound('Milestone not found');
    if (before.status === 'invoiced')
      throw conflict('This milestone has been invoiced and cannot be deleted');
    await db.delete(milestones).where(eq(milestones.id, id));
    return { ok: true };
  });
}
