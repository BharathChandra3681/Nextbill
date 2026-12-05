import type { FastifyInstance, FastifyReply } from 'fastify';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { isoDate, uuid } from '@billing/shared';
import { db } from '../db/client';
import { documents, emailLog } from '../db/schema';
import { HttpError, parse } from '../lib/errors';
import { dec, sendCsv, toCsv } from '../lib/list';
import { reportToXlsx, sheetsToXlsx } from '../lib/xlsx';
import { clientStatement, gstr1, REPORTS, revenue, statementReport, type Report } from '../services/reports';
import { consumePrintToken } from '../services/print-token';
import { renderPdf } from '../services/pdf';
import { getCompany } from '../services/settings';
import { companySnapshot } from '../services/documents';
import { overdueSql } from '../services/outstanding';
import { readStorageDataUrl } from './files';

const rangeSchema = z.object({
  from: isoDate,
  to: isoDate,
  format: z.enum(['json', 'csv', 'xlsx']).default('json'),
  by: z.enum(['month', 'client', 'project', 'service']).optional(),
});

async function send(reply: FastifyReply, report: Report, format: 'json' | 'csv' | 'xlsx', name: string) {
  if (format === 'csv') {
    const cols = report.columns.map((c) => ({
      label: c.label,
      value: (r: Record<string, unknown>) =>
        c.type === 'money' || c.type === 'inr' ? dec(r[c.key] as number | null) : (r[c.key] as string),
    }));
    return sendCsv(
      reply,
      `${name}.csv`,
      toCsv(report.totals ? [...report.rows, report.totals] : report.rows, cols),
    );
  }
  if (format === 'xlsx')
    return reply
      .header('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('content-disposition', `attachment; filename="${name}.xlsx"`)
      .send(await reportToXlsx([report]));
  return report;
}

export async function reportRoutes(app: FastifyInstance) {
  app.get('/api/reports/:key', async (req, reply) => {
    const { key } = parse(z.object({ key: z.string() }), req.params);
    const q = parse(rangeSchema, req.query);
    const r = { from: q.from, to: q.to };
    if (key === 'gstr1') {
      const data = await gstr1(r);
      if (q.format === 'xlsx')
        return reply
          .header('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
          .header('content-disposition', `attachment; filename="GSTR1_${q.from}_${q.to}.xlsx"`)
          .send(await sheetsToXlsx(data.sheets));
      return data;
    }
    if (key === 'revenue')
      return send(
        reply,
        await revenue(r, q.by ?? 'month'),
        q.format,
        `revenue-${q.by ?? 'month'}_${q.from}_${q.to}`,
      );
    const def = REPORTS[key as keyof typeof REPORTS];
    if (!def) throw new HttpError(404, 'Unknown report');
    return send(reply, await def.run(r), q.format, `${key}_${q.from}_${q.to}`);
  });

  // ── Client statement ──
  app.get('/api/clients/:id/statement', async (req, reply) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    const q = parse(
      rangeSchema.extend({ format: z.enum(['json', 'csv', 'xlsx', 'pdf']).default('json') }),
      req.query,
    );
    const s = await clientStatement(id, { from: q.from, to: q.to });
    if (q.format === 'pdf') {
      const buf = await renderPdf('statements', id, JSON.stringify({ from: q.from, to: q.to }));
      const safe = s.client.displayName.replace(/[^\w-]+/g, '_');
      return reply
        .header('content-type', 'application/pdf')
        .header('content-disposition', `attachment; filename="Statement_${safe}_${q.from}_${q.to}.pdf"`)
        .send(buf);
    }
    if (q.format === 'json') return s;
    return send(reply, statementReport(s), q.format, `statement_${q.from}_${q.to}`);
  });

  app.get('/api/print/statements/:id', async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    const { token } = parse(z.object({ token: z.string().min(10) }), req.query);
    const t = consumePrintToken(token, 'statements', id);
    if (!t) throw new HttpError(403, 'This print link has expired');
    const range = JSON.parse(t.extra) as { from: string; to: string };
    const company = await getCompany();
    return {
      statement: await clientStatement(id, range),
      company: company ? companySnapshot(company) : null,
      logoDataUrl: await readStorageDataUrl(company?.logoPath),
    };
  });

  // ── Dashboard ──
  app.get('/api/dashboard', async () => {
    const monthStart = sql`date_trunc('month', current_date)::date`;
    const [outstanding, overdue, billed, received, overdueList, drafts, recent, failures, backup] =
      await Promise.all([
        db.execute<{ currency: string; amount: number }>(sql`
        select currency, sum(o)::bigint as amount from (
          select d.currency, d.total_minor
            - coalesce((select sum(a.amount_minor + a.tds_minor) from payment_allocations a where a.document_id = d.id), 0)
            - coalesce((select sum(cn.total_minor) from documents cn where cn.related_document_id = d.id and cn.doc_type = 'credit_note' and cn.status = 'issued'), 0)
            - d.written_off_minor as o
          from documents d where d.doc_type = 'invoice' and d.status = 'issued' and d.payment_status in ('unpaid','partial')) x
        where o > 0 group by currency order by currency`),
        db.execute<{ n: number; amount_inr: number }>(sql`
        select count(*)::int as n, coalesce(sum(round((documents.total_minor
            - coalesce((select sum(a.amount_minor + a.tds_minor) from payment_allocations a where a.document_id = documents.id), 0)
            - coalesce((select sum(cn.total_minor) from documents cn where cn.related_document_id = documents.id and cn.doc_type = 'credit_note' and cn.status = 'issued'), 0)
            - documents.written_off_minor)::numeric * documents.total_inr_minor / nullif(documents.total_minor, 0))), 0)::bigint as amount_inr
        from documents where ${overdueSql}`),
        db.execute<{ amount: number }>(sql`
        select coalesce(sum(case when doc_type = 'credit_note' then -total_inr_minor else total_inr_minor end), 0)::bigint as amount
        from documents where status = 'issued' and doc_type in ('invoice','credit_note') and issue_date >= ${monthStart}`),
        db.execute<{ amount: number }>(sql`
        select coalesce(sum(case when currency = 'INR' then amount_minor else coalesce(inr_credited_minor, 0) end), 0)::bigint as amount
        from payments where received_date >= ${monthStart}`),
        db
          .select({
            id: documents.id,
            number: documents.number,
            dueDate: documents.dueDate,
            currency: documents.currency,
            totalMinor: documents.totalMinor,
            client: sql<string>`${documents.clientSnapshot}->>'displayName'`,
          })
          .from(documents)
          .where(overdueSql)
          .orderBy(documents.dueDate)
          .limit(20),
        db
          .select({
            id: documents.id,
            docType: documents.docType,
            issueDate: documents.issueDate,
            currency: documents.currency,
            totalMinor: documents.totalMinor,
            recurring: sql<boolean>`${documents.recurringScheduleId} is not null`,
            client: sql<string>`(select display_name from clients c where c.id = ${documents.clientId})`,
            updatedAt: documents.updatedAt,
          })
          .from(documents)
          .where(eq(documents.status, 'draft'))
          .orderBy(desc(documents.updatedAt))
          .limit(20),
        db
          .select({
            id: documents.id,
            docType: documents.docType,
            number: documents.number,
            issueDate: documents.issueDate,
            currency: documents.currency,
            totalMinor: documents.totalMinor,
            paymentStatus: documents.paymentStatus,
            status: documents.status,
            client: sql<string>`${documents.clientSnapshot}->>'displayName'`,
          })
          .from(documents)
          .where(sql`${documents.status} <> 'draft'`)
          .orderBy(desc(documents.issuedAt))
          .limit(10),
        db
          .select({
            id: emailLog.id,
            subject: emailLog.subject,
            error: emailLog.error,
            documentId: emailLog.documentId,
          })
          .from(emailLog)
          .where(and(eq(emailLog.status, 'failed'), eq(emailLog.dismissed, false))),
        getCompany(),
      ]);
    return {
      outstandingByCurrency: outstanding.rows,
      overdue: overdue.rows[0] ?? { n: 0, amount_inr: 0 },
      billedThisMonthInr: billed.rows[0]?.amount ?? 0,
      receivedThisMonthInr: received.rows[0]?.amount ?? 0,
      overdueList,
      drafts,
      recent,
      emailFailures: failures,
      lastBackupAt: backup?.lastBackupAt ?? null,
      backupStale: !backup?.lastBackupAt || Date.now() - backup.lastBackupAt.getTime() > 48 * 3600 * 1000,
    };
  });
}
