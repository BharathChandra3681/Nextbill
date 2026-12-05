import { asc, eq, inArray, sql } from 'drizzle-orm';
import { Decimal, fyForDate, roundMinor, type PaymentInput } from '@billing/shared';
import { db, type DbOrTx } from '../db/client';
import { clients, documents, paymentAllocations, payments, type PaymentRow } from '../db/schema';
import { env } from '../env';
import { HttpError, conflict, notFound } from '../lib/errors';
import { logActivity } from './activity';
import { nextNumber } from './issue';
import { outstandingFor, refreshPaymentStatus } from './outstanding';
import { numberFormatsOf, requireCompany } from './settings';
import { renderPdf, storePdf } from './pdf';
import { numberToFileName } from '@billing/shared';

type ParsedPayment = Omit<PaymentInput, 'allocations' | 'bankChargesMinor' | 'isAdvance'> & {
  allocations: Array<{ documentId: string; amountMinor: number; tdsMinor: number }>;
  bankChargesMinor: number;
  isAdvance: boolean;
};

/**
 * Foreign receipts: realised rate = INR credited ÷ (amount − bank charges);
 * FX gain/loss (INR) = allocated amount × (realised rate − invoice rate).
 */
export function realisedRate(
  amountMinor: number,
  bankChargesMinor: number,
  inrCreditedMinor: number | null | undefined,
): Decimal | null {
  const net = amountMinor - bankChargesMinor;
  if (!inrCreditedMinor || net <= 0) return null;
  return new Decimal(inrCreditedMinor).div(net);
}

export function fxGainLossInr(
  allocatedMinor: number,
  realised: Decimal | null,
  invoiceRate: string | null,
): number {
  if (!realised || !invoiceRate) return 0;
  return roundMinor(new Decimal(allocatedMinor).mul(realised.minus(invoiceRate)));
}

async function validateAllocations(tx: DbOrTx, input: ParsedPayment, paymentId: string | null) {
  if (input.allocations.length === 0) return new Map<string, typeof documents.$inferSelect>();
  const ids = input.allocations.map((a) => a.documentId);
  if (new Set(ids).size !== ids.length) throw new HttpError(400, 'Each invoice can appear only once');
  const docs = await tx.select().from(documents).where(inArray(documents.id, ids)).for('update');
  const byId = new Map(docs.map((d) => [d.id, d]));
  const outs = await outstandingFor(ids, tx);
  // When editing, this payment's own previous allocations are about to be removed.
  const own = paymentId
    ? await tx.select().from(paymentAllocations).where(eq(paymentAllocations.paymentId, paymentId))
    : [];
  for (const a of input.allocations) {
    const d = byId.get(a.documentId);
    if (!d || d.docType !== 'invoice' || d.status !== 'issued')
      throw new HttpError(400, 'Allocations must be to issued invoices');
    if (d.clientId !== input.clientId)
      throw new HttpError(400, `Invoice ${d.number} belongs to another client`);
    if (d.currency !== input.currency)
      throw new HttpError(
        400,
        `Invoice ${d.number} is in ${d.currency}; record ${d.currency} payments separately`,
      );
    const previous = own
      .filter((o) => o.documentId === a.documentId)
      .reduce((s, o) => s + o.amountMinor + o.tdsMinor, 0);
    const available = (outs.get(d.id) ?? 0) + previous;
    if (a.amountMinor + a.tdsMinor > available)
      throw new HttpError(400, `Allocation to ${d.number} is more than its outstanding amount`, {
        [`allocations`]: `Too much for ${d.number}`,
      });
    if (a.tdsMinor > 0 && input.currency !== 'INR')
      throw new HttpError(400, 'TDS applies to INR invoices only');
  }
  return byId;
}

async function writeAllocations(
  tx: DbOrTx,
  paymentId: string,
  input: ParsedPayment,
  docs: Map<string, typeof documents.$inferSelect>,
) {
  const realised =
    input.currency === 'INR'
      ? null
      : realisedRate(input.amountMinor, input.bankChargesMinor, input.inrCreditedMinor);
  for (const a of input.allocations) {
    if (a.amountMinor === 0 && a.tdsMinor === 0) continue;
    const d = docs.get(a.documentId)!;
    await tx.insert(paymentAllocations).values({
      paymentId,
      documentId: a.documentId,
      amountMinor: a.amountMinor,
      tdsMinor: a.tdsMinor,
      fxGainLossInrMinor:
        input.currency === 'INR' ? 0 : fxGainLossInr(a.amountMinor, realised, d.exchangeRate),
    });
  }
}

export async function createPayment(input: ParsedPayment): Promise<string> {
  const id = await db.transaction(async (tx) => {
    const [client] = await tx.select().from(clients).where(eq(clients.id, input.clientId));
    if (!client) throw notFound('Client not found');
    if (input.allocations.length === 0 && !input.isAdvance)
      throw new HttpError(400, 'Allocate the payment to at least one invoice, or mark it as an advance', {
        allocations: 'Allocate to an invoice or mark as advance',
      });
    const docs = await validateAllocations(tx, input, null);
    const company = await requireCompany(tx);
    const fy = fyForDate(input.receivedDate, company.fyStartMonth);
    const receiptNumber = await nextNumber(tx, 'receipt', fy, numberFormatsOf(company).receipt!);
    const { allocations: _a, ...values } = input;
    const [row] = await tx
      .insert(payments)
      .values({ ...values, receiptNumber, fy })
      .returning();
    await writeAllocations(tx, row!.id, input, docs);
    await refreshPaymentStatus([...docs.keys()], tx);
    await logActivity(tx, {
      entityType: 'payment',
      entityId: row!.id,
      action: 'create',
      summary: `Payment ${receiptNumber} of ${input.currency} ${(input.amountMinor / 100).toFixed(2)} from ${client.displayName}${input.isAdvance && input.allocations.length === 0 ? ' (advance)' : ''}`,
      diff: { allocations: input.allocations },
    });
    return row!.id;
  });
  await storeReceiptPdf(id).catch((err) => console.error('Receipt PDF failed', err));
  return id;
}

export async function updatePayment(id: string, input: ParsedPayment) {
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(payments).where(eq(payments.id, id)).for('update');
    if (!before) throw notFound('Payment not found');
    if (before.clientId !== input.clientId)
      throw conflict('The client of a payment cannot change; delete it and record a new one');
    const old = await tx.select().from(paymentAllocations).where(eq(paymentAllocations.paymentId, id));
    if (old.some((o) => o.isAdvanceApplication))
      throw conflict('This advance has been applied to invoices; remove those applications first');
    const docs = await validateAllocations(tx, input, id);
    await tx.delete(paymentAllocations).where(eq(paymentAllocations.paymentId, id));
    const { allocations: _a, ...values } = input;
    const [after] = await tx
      .update(payments)
      .set({ ...values, fy: fyForDate(input.receivedDate) })
      .where(eq(payments.id, id))
      .returning();
    await writeAllocations(tx, id, input, docs);
    await refreshPaymentStatus([...new Set([...docs.keys(), ...old.map((o) => o.documentId)])], tx);
    await logActivity(tx, {
      entityType: 'payment',
      entityId: id,
      action: 'update',
      summary: `Payment ${before.receiptNumber} edited`,
      diff: { before: { ...before, allocations: old }, after: { ...after, allocations: input.allocations } },
    });
  });
  await storeReceiptPdf(id).catch((err) => console.error('Receipt PDF failed', err));
}

export async function deletePayment(id: string) {
  await db.transaction(async (tx) => {
    const [p] = await tx.select().from(payments).where(eq(payments.id, id)).for('update');
    if (!p) throw notFound('Payment not found');
    const allocs = await tx.select().from(paymentAllocations).where(eq(paymentAllocations.paymentId, id));
    for (const a of allocs.filter((x) => x.isAdvanceApplication)) {
      await tx
        .update(documents)
        .set({ advanceAppliedMinor: sql`${documents.advanceAppliedMinor} - ${a.amountMinor}` })
        .where(eq(documents.id, a.documentId));
    }
    await tx.delete(payments).where(eq(payments.id, id));
    await refreshPaymentStatus(
      allocs.map((a) => a.documentId),
      tx,
    );
    await logActivity(tx, {
      entityType: 'payment',
      entityId: id,
      action: 'delete',
      summary: `Payment ${p.receiptNumber} deleted`,
      diff: { payment: p, allocations: allocs },
    });
  });
}

/** Unallocated balance of a payment (an advance waiting to be applied). */
export async function unappliedOf(id: string, dbx: DbOrTx = db): Promise<number> {
  const [r] = (
    await dbx.execute<{ v: string }>(
      sql`select p.amount_minor - coalesce((select sum(a.amount_minor) from payment_allocations a where a.payment_id = p.id), 0) as v from payments p where p.id = ${id}`,
    )
  ).rows;
  return Number(r?.v ?? 0);
}

/** Applies part of an advance to an invoice: creates an allocation and fills advance_applied_minor. */
export async function applyAdvance(paymentId: string, documentId: string, amountMinor: number) {
  await db.transaction(async (tx) => {
    const [p] = await tx.select().from(payments).where(eq(payments.id, paymentId)).for('update');
    if (!p) throw notFound('Payment not found');
    if (amountMinor > (await unappliedOf(paymentId, tx)))
      throw new HttpError(400, 'That is more than the unapplied advance');
    const input: ParsedPayment = {
      ...p,
      allocations: [{ documentId, amountMinor, tdsMinor: 0 }],
    } as unknown as ParsedPayment;
    const docs = await validateAllocations(tx, input, null);
    const d = docs.get(documentId)!;
    const realised =
      p.currency === 'INR' ? null : realisedRate(p.amountMinor, p.bankChargesMinor, p.inrCreditedMinor);
    await tx.insert(paymentAllocations).values({
      paymentId,
      documentId,
      amountMinor,
      tdsMinor: 0,
      isAdvanceApplication: true,
      fxGainLossInrMinor: p.currency === 'INR' ? 0 : fxGainLossInr(amountMinor, realised, d.exchangeRate),
    });
    await tx
      .update(documents)
      .set({ advanceAppliedMinor: sql`${documents.advanceAppliedMinor} + ${amountMinor}` })
      .where(eq(documents.id, documentId));
    await refreshPaymentStatus([documentId], tx);
    await logActivity(tx, {
      entityType: 'payment',
      entityId: paymentId,
      action: 'apply_advance',
      summary: `Advance ${p.receiptNumber}: ${p.currency} ${(amountMinor / 100).toFixed(2)} applied to ${d.number}`,
    });
  });
}

/** Default write-off limit: 1 % of the invoice, or ₹500 / $10 / €10, whichever is larger. */
export function writeOffLimit(totalMinor: number, currency: string): number {
  const fixed: Record<string, number> = { INR: 50000, USD: 1000, EUR: 1000 };
  return Math.max(Math.floor(totalMinor / 100), fixed[currency] ?? 1000);
}

export async function writeOff(documentId: string, reason: string | null) {
  await db.transaction(async (tx) => {
    const [d] = await tx.select().from(documents).where(eq(documents.id, documentId)).for('update');
    if (!d || d.docType !== 'invoice' || d.status !== 'issued')
      throw new HttpError(400, 'Only issued invoices can be written off');
    const out = (await outstandingFor([documentId], tx)).get(documentId) ?? 0;
    if (out <= 0) throw conflict('Nothing is outstanding');
    const limit = writeOffLimit(d.totalMinor, d.currency);
    if (out > limit)
      throw conflict(
        `The remainder is above the write-off limit (${d.currency} ${(limit / 100).toFixed(2)})`,
      );
    await tx
      .update(documents)
      .set({ writtenOffMinor: d.writtenOffMinor + out })
      .where(eq(documents.id, documentId));
    await refreshPaymentStatus([documentId], tx);
    await logActivity(tx, {
      entityType: 'document',
      entityId: documentId,
      action: 'write_off',
      summary: `Wrote off ${d.currency} ${(out / 100).toFixed(2)} on ${d.number}${reason ? `: ${reason}` : ''}`,
      diff: { amountMinor: out, currency: d.currency, clientId: d.clientId },
    });
  });
}

export async function paymentDetail(id: string, dbx: DbOrTx = db) {
  const [row] = await dbx
    .select({ p: payments, clientName: clients.displayName })
    .from(payments)
    .innerJoin(clients, eq(clients.id, payments.clientId))
    .where(eq(payments.id, id));
  if (!row) throw notFound('Payment not found');
  const allocs = await dbx
    .select({
      a: paymentAllocations,
      number: documents.number,
      issueDate: documents.issueDate,
      totalMinor: documents.totalMinor,
      exchangeRate: documents.exchangeRate,
    })
    .from(paymentAllocations)
    .innerJoin(documents, eq(documents.id, paymentAllocations.documentId))
    .where(eq(paymentAllocations.paymentId, id))
    .orderBy(asc(documents.issueDate));
  const realised =
    row.p.currency === 'INR'
      ? null
      : realisedRate(row.p.amountMinor, row.p.bankChargesMinor, row.p.inrCreditedMinor);
  return {
    payment: row.p,
    clientName: row.clientName,
    realisedRate: realised ? realised.toDecimalPlaces(6).toString() : null,
    unappliedMinor: await unappliedOf(id, dbx),
    allocations: allocs.map((x) => ({
      ...x.a,
      number: x.number,
      issueDate: x.issueDate,
      totalMinor: x.totalMinor,
      exchangeRate: x.exchangeRate,
    })),
  };
}

export async function storeReceiptPdf(id: string): Promise<Buffer | null> {
  if (env.isTest) return null;
  const [p] = await db.select().from(payments).where(eq(payments.id, id));
  if (!p) return null;
  const buf = await renderPdf('receipts', id);
  const rel = `pdfs/${p.fy ?? 'receipts'}/${numberToFileName(p.receiptNumber ?? id)}.pdf`;
  await storePdf(rel, buf);
  await db.update(payments).set({ pdfPath: rel }).where(eq(payments.id, id));
  return buf;
}

export type { PaymentRow };
