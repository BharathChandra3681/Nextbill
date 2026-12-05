import type { FastifyInstance } from 'fastify';
import { and, desc, eq, gte, lte } from 'drizzle-orm';
import { z } from 'zod';
import {
  applyAdvanceSchema,
  PAYMENT_MODE_LABELS,
  paymentSchema,
  uuid,
  writeOffSchema,
  numberToFileName,
} from '@billing/shared';
import { db } from '../db/client';
import { clients, paymentAllocations, payments } from '../db/schema';
import { HttpError, parse } from '../lib/errors';
import { countAll, dec, orderBy, parseList, searchAny, sendCsv, toCsv } from '../lib/list';
import {
  applyAdvance,
  createPayment,
  deletePayment,
  paymentDetail,
  storeReceiptPdf,
  updatePayment,
  writeOff,
} from '../services/payments';
import { consumePrintToken, createPrintToken } from '../services/print-token';
import { readStored } from '../services/pdf';
import { getCompany } from '../services/settings';
import { companySnapshot } from '../services/documents';
import { readStorageDataUrl } from './files';
import { viewWithOutstanding } from './documents';

const idParam = z.object({ id: uuid });

export async function paymentRoutes(app: FastifyInstance) {
  app.get('/api/payments', async (req, reply) => {
    const p = parseList(req.query);
    const where = and(
      searchAny(p.q, [payments.receiptNumber, payments.reference, payments.fircRef, clients.displayName]),
      p.clientId ? eq(payments.clientId, p.clientId) : undefined,
      p.currency ? eq(payments.currency, p.currency) : undefined,
      p.mode ? eq(payments.mode, p.mode as 'upi') : undefined,
      p.from ? gte(payments.receivedDate, p.from) : undefined,
      p.to ? lte(payments.receivedDate, p.to) : undefined,
      p.advance === 'true' ? eq(payments.isAdvance, true) : undefined,
    );
    const order = orderBy(
      p.sort,
      p.dir,
      {
        date: payments.receivedDate,
        number: payments.receiptNumber,
        client: clients.displayName,
        amount: payments.amountMinor,
      },
      [desc(payments.receivedDate), desc(payments.createdAt)],
    );
    const q = db
      .select({ p: payments, clientName: clients.displayName, total: countAll })
      .from(payments)
      .innerJoin(clients, eq(clients.id, payments.clientId))
      .where(where)
      .orderBy(...order);
    const rows = p.csv ? await q : await q.limit(p.pageSize).offset((p.page - 1) * p.pageSize);
    const items = rows.map((r) => ({ ...r.p, clientName: r.clientName }));
    if (p.csv)
      return sendCsv(
        reply,
        'payments.csv',
        toCsv(items, [
          { label: 'Receipt', value: (x) => x.receiptNumber },
          { label: 'Date', value: (x) => x.receivedDate },
          { label: 'Client', value: (x) => x.clientName },
          { label: 'Mode', value: (x) => PAYMENT_MODE_LABELS[x.mode] },
          { label: 'Currency', value: (x) => x.currency },
          { label: 'Amount', value: (x) => dec(x.amountMinor) },
          { label: 'Bank charges', value: (x) => dec(x.bankChargesMinor) },
          { label: 'INR credited', value: (x) => dec(x.inrCreditedMinor) },
          { label: 'Reference', value: (x) => x.reference },
          { label: 'FIRC / e-BRC', value: (x) => x.fircRef },
          { label: 'Advance', value: (x) => (x.isAdvance ? 'yes' : '') },
        ]),
      );
    return { items, total: rows[0]?.total ?? 0, page: p.page, pageSize: p.pageSize };
  });

  app.get('/api/payments/:id', async (req) => paymentDetail(parse(idParam, req.params).id));

  app.post('/api/payments', async (req) => {
    const input = parse(paymentSchema, req.body);
    const id = await createPayment(input);
    return paymentDetail(id);
  });

  app.put('/api/payments/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    await updatePayment(id, parse(paymentSchema, req.body));
    return paymentDetail(id);
  });

  app.delete('/api/payments/:id', async (req) => {
    await deletePayment(parse(idParam, req.params).id);
    return { ok: true };
  });

  app.post('/api/payments/:id/apply', async (req) => {
    const { id } = parse(idParam, req.params);
    const { documentId, amountMinor } = parse(applyAdvanceSchema, req.body);
    await applyAdvance(id, documentId, amountMinor);
    return paymentDetail(id);
  });

  /** Advances of a client that still have an unapplied balance. */
  app.get('/api/payments/advances', async (req) => {
    const { clientId } = parse(z.object({ clientId: uuid }), req.query);
    const list = await db
      .select({ id: payments.id })
      .from(payments)
      .where(and(eq(payments.clientId, clientId), eq(payments.isAdvance, true)));
    const out = [];
    for (const { id } of list) {
      const d = await paymentDetail(id);
      if (d.unappliedMinor > 0) out.push(d);
    }
    return out;
  });

  app.get('/api/payments/:id/pdf', async (req, reply) => {
    const { id } = parse(idParam, req.params);
    const [p] = await db.select().from(payments).where(eq(payments.id, id));
    if (!p) throw new HttpError(404, 'Payment not found');
    const buf = (p.pdfPath ? await readStored(p.pdfPath) : null) ?? (await storeReceiptPdf(id));
    if (!buf) throw new HttpError(500, 'Could not create the receipt PDF');
    return reply
      .header('content-type', 'application/pdf')
      .header('content-disposition', `attachment; filename="${numberToFileName(p.receiptNumber ?? id)}.pdf"`)
      .send(buf);
  });

  app.post('/api/payments/:id/print-token', async (req) => ({
    token: createPrintToken('receipts', parse(idParam, req.params).id),
  }));

  /** Payments allocated to one document (shown on the document page). */
  app.get('/api/documents/:id/payments', async (req) => {
    const { id } = parse(idParam, req.params);
    return db
      .select({
        a: paymentAllocations,
        receiptNumber: payments.receiptNumber,
        receivedDate: payments.receivedDate,
        mode: payments.mode,
        paymentId: payments.id,
      })
      .from(paymentAllocations)
      .innerJoin(payments, eq(payments.id, paymentAllocations.paymentId))
      .where(eq(paymentAllocations.documentId, id))
      .orderBy(payments.receivedDate)
      .then((rows) =>
        rows.map((r) => ({
          ...r.a,
          receiptNumber: r.receiptNumber,
          receivedDate: r.receivedDate,
          mode: r.mode,
          paymentId: r.paymentId,
        })),
      );
  });

  app.post('/api/documents/:id/write-off', async (req) => {
    const { id } = parse(idParam, req.params);
    const { reason } = parse(writeOffSchema, req.body ?? {});
    await writeOff(id, reason ?? null);
    return viewWithOutstanding(id);
  });

  // ── Print data for the receipt PDF ──
  app.get('/api/print/receipts/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    const { token } = parse(z.object({ token: z.string().min(10) }), req.query);
    if (!consumePrintToken(token, 'receipts', id)) throw new HttpError(403, 'This print link has expired');
    const detail = await paymentDetail(id);
    const company = await getCompany();
    const [client] = await db.select().from(clients).where(eq(clients.id, detail.payment.clientId));
    return {
      ...detail,
      company: company ? companySnapshot(company) : null,
      client,
      logoDataUrl: await readStorageDataUrl(company?.logoPath),
      signatureDataUrl: await readStorageDataUrl(company?.signaturePath),
      documents: detail.allocations.map((a) => a.documentId),
    };
  });
}
