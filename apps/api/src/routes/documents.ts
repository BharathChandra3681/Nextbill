import type { FastifyInstance } from 'fastify';
import { and, desc, eq, gte, inArray, lte, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { cancelDocumentSchema, documentDraftSchema, DOC_LABELS, uuid } from '@billing/shared';
import { db } from '../db/client';
import { clients, documents, projects } from '../db/schema';
import { HttpError, parse } from '../lib/errors';
import { countAll, dec, orderBy, parseList, searchAny, sendCsv, toCsv } from '../lib/list';
import { logActivity } from '../services/activity';
import { deleteDraft, documentView, saveDraft } from '../services/documents';
import { cancelDocument, getPdf, issueDocument } from '../services/issue';
import { copyDocument } from '../services/copy';
import { outstandingFor, outstandingOf, overdueSql } from '../services/outstanding';
import { createPrintToken } from '../services/print-token';
import { readStored } from '../services/pdf';

const idParam = z.object({ id: uuid });

export async function viewWithOutstanding(id: string) {
  const v = await documentView(id);
  return {
    ...v,
    outstandingMinor:
      v.document.status === 'issued' && v.document.docType === 'invoice' ? await outstandingOf(id) : null,
  };
}

export async function documentRoutes(app: FastifyInstance) {
  // ── History list ──
  app.get('/api/documents', async (req, reply) => {
    const p = parseList(req.query);
    const tab = p.tab ?? 'invoice';
    const conds: Array<SQL | undefined> = [
      tab === 'drafts'
        ? eq(documents.status, 'draft')
        : tab === 'all'
          ? undefined
          : and(eq(documents.docType, tab as 'invoice'), sql`${documents.status} <> 'draft'`),
      searchAny(p.q, [
        documents.number,
        clients.displayName,
        documents.poNumber,
        documents.reference,
        projects.name,
      ]),
      p.clientId ? eq(documents.clientId, p.clientId) : undefined,
      p.projectId ? eq(documents.projectId, p.projectId) : undefined,
      p.status ? eq(documents.status, p.status as 'issued') : undefined,
      p.paymentStatus ? eq(documents.paymentStatus, p.paymentStatus as 'paid') : undefined,
      p.currency ? eq(documents.currency, p.currency) : undefined,
      p.from ? gte(documents.issueDate, p.from) : undefined,
      p.to ? lte(documents.issueDate, p.to) : undefined,
      p.min ? gte(documents.totalMinor, Number(p.min)) : undefined,
      p.max ? lte(documents.totalMinor, Number(p.max)) : undefined,
      p.overdue === 'true' ? overdueSql : undefined,
      p.recurring === 'true' ? sql`${documents.recurringScheduleId} is not null` : undefined,
    ];
    const order = orderBy(
      p.sort,
      p.dir,
      {
        number: documents.number,
        date: documents.issueDate,
        client: clients.displayName,
        total: documents.totalMinor,
        currency: documents.currency,
        due: documents.dueDate,
      },
      [desc(sql`coalesce(${documents.issueDate}, ${documents.createdAt}::date)`), desc(documents.createdAt)],
    );
    const q = db
      .select({
        doc: {
          id: documents.id,
          docType: documents.docType,
          number: documents.number,
          status: documents.status,
          paymentStatus: documents.paymentStatus,
          issueDate: documents.issueDate,
          dueDate: documents.dueDate,
          currency: documents.currency,
          totalMinor: documents.totalMinor,
          totalInrMinor: documents.totalInrMinor,
          billingType: documents.billingType,
          recurringScheduleId: documents.recurringScheduleId,
          updatedAt: documents.updatedAt,
        },
        clientName: clients.displayName,
        projectName: projects.name,
        overdue: sql<boolean>`${overdueSql}`,
        total: countAll,
      })
      .from(documents)
      .leftJoin(clients, eq(clients.id, documents.clientId))
      .leftJoin(projects, eq(projects.id, documents.projectId))
      .where(and(...conds))
      .orderBy(...order);
    const rows = p.csv ? await q : await q.limit(p.pageSize).offset((p.page - 1) * p.pageSize);
    const outs = await outstandingFor(
      rows.filter((r) => r.doc.docType === 'invoice' && r.doc.status === 'issued').map((r) => r.doc.id),
    );
    const items = rows.map((r) => ({
      ...r.doc,
      clientName: r.clientName,
      projectName: r.projectName,
      overdue: r.overdue,
      outstandingMinor: outs.get(r.doc.id) ?? null,
    }));
    if (p.csv) {
      return sendCsv(
        reply,
        'bills.csv',
        toCsv(items, [
          { label: 'Type', value: (d) => DOC_LABELS[d.docType] },
          { label: 'Number', value: (d) => d.number ?? 'DRAFT' },
          { label: 'Date', value: (d) => d.issueDate },
          { label: 'Due', value: (d) => d.dueDate },
          { label: 'Client', value: (d) => d.clientName },
          { label: 'Project', value: (d) => d.projectName },
          { label: 'Currency', value: (d) => d.currency },
          { label: 'Total', value: (d) => dec(d.totalMinor) },
          { label: 'Total (INR)', value: (d) => dec(d.totalInrMinor) },
          { label: 'Outstanding', value: (d) => dec(d.outstandingMinor) },
          { label: 'Status', value: (d) => d.status },
          { label: 'Payment', value: (d) => (d.overdue ? 'overdue' : d.paymentStatus) },
        ]),
      );
    }
    const [counts] = (
      await db.execute<Record<string, number>>(sql`select
        count(*) filter (where doc_type = 'invoice' and status <> 'draft')::int as invoice,
        count(*) filter (where doc_type = 'quotation' and status <> 'draft')::int as quotation,
        count(*) filter (where doc_type = 'proforma' and status <> 'draft')::int as proforma,
        count(*) filter (where doc_type = 'credit_note' and status <> 'draft')::int as credit_note,
        count(*) filter (where status = 'draft')::int as drafts
        from documents`)
    ).rows;
    return { items, total: rows[0]?.total ?? 0, page: p.page, pageSize: p.pageSize, counts };
  });

  app.post('/api/documents', async (req) => {
    const draft = parse(documentDraftSchema, req.body);
    const id = await db.transaction(async (tx) => {
      const newId = await saveDraft(tx, null, draft);
      await logActivity(tx, {
        entityType: 'document',
        entityId: newId,
        action: 'create',
        summary: `${DOC_LABELS[draft.docType]} draft created`,
      });
      return newId;
    });
    return viewWithOutstanding(id);
  });

  app.get('/api/documents/:id', async (req) => viewWithOutstanding(parse(idParam, req.params).id));

  app.put('/api/documents/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    const draft = parse(documentDraftSchema, req.body);
    await db.transaction((tx) => saveDraft(tx, id, draft));
    return viewWithOutstanding(id);
  });

  app.delete('/api/documents/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    await db.transaction(async (tx) => {
      const d = await deleteDraft(id, tx);
      await logActivity(tx, {
        entityType: 'document',
        entityId: id,
        action: 'delete',
        summary: `${DOC_LABELS[d.docType]} draft deleted`,
      });
    });
    return { ok: true };
  });

  // ── Lifecycle ──
  app.post('/api/documents/:id/issue', async (req) => {
    const { id } = parse(idParam, req.params);
    await issueDocument(id);
    return viewWithOutstanding(id);
  });

  app.post('/api/documents/:id/cancel', async (req) => {
    const { id } = parse(idParam, req.params);
    const { reason } = parse(cancelDocumentSchema, req.body);
    await cancelDocument(id, reason);
    return viewWithOutstanding(id);
  });

  for (const mode of ['duplicate', 'convert', 'credit-note'] as const) {
    app.post(`/api/documents/:id/${mode}`, async (req) => {
      const { id } = parse(idParam, req.params);
      const newId = await copyDocument(id, mode === 'credit-note' ? 'credit_note' : mode);
      return { id: newId };
    });
  }

  // ── PDF ──
  app.get('/api/documents/:id/pdf', async (req, reply) => {
    const { id } = parse(idParam, req.params);
    const { buf, name } = await getPdf(id);
    const disposition = (req.query as { inline?: string }).inline ? 'inline' : 'attachment';
    return reply
      .header('content-type', 'application/pdf')
      .header('content-disposition', `${disposition}; filename="${name}"`)
      .send(buf);
  });

  /** A one-time print token (used by tests and by "Print" previews). */
  app.post('/api/documents/:id/print-token', async (req) => {
    const { id } = parse(idParam, req.params);
    return { token: createPrintToken('documents', id) };
  });

  /** Logo/signature exactly as frozen in an issued document's snapshot. */
  app.get('/api/documents/:id/asset/:kind', async (req, reply) => {
    const { id, kind } = parse(z.object({ id: uuid, kind: z.enum(['logo', 'signature']) }), req.params);
    const [d] = await db
      .select({ snap: documents.companySnapshot })
      .from(documents)
      .where(eq(documents.id, id));
    const snap = d?.snap as { logoPath?: string | null; signaturePath?: string | null } | null;
    const rel = kind === 'logo' ? snap?.logoPath : snap?.signaturePath;
    const buf = rel ? await readStored(rel) : null;
    if (!buf) throw new HttpError(404, 'No image');
    return reply.type('image/png').header('cache-control', 'private, max-age=86400').send(buf);
  });

  /** Invoices of a client that can take a credit note / payment (used by pickers). */
  app.get('/api/documents/open', async (req) => {
    const { clientId } = parse(z.object({ clientId: uuid }), req.query);
    const rows = await db
      .select({
        id: documents.id,
        number: documents.number,
        issueDate: documents.issueDate,
        dueDate: documents.dueDate,
        currency: documents.currency,
        totalMinor: documents.totalMinor,
        exchangeRate: documents.exchangeRate,
        paymentStatus: documents.paymentStatus,
      })
      .from(documents)
      .where(
        and(
          eq(documents.clientId, clientId),
          eq(documents.docType, 'invoice'),
          eq(documents.status, 'issued'),
          inArray(documents.paymentStatus, ['unpaid', 'partial']),
        ),
      )
      .orderBy(documents.issueDate);
    const outs = await outstandingFor(rows.map((r) => r.id));
    return rows
      .map((r) => ({ ...r, outstandingMinor: outs.get(r.id) ?? r.totalMinor }))
      .filter((r) => r.outstandingMinor > 0);
  });
}
