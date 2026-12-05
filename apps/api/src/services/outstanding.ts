import { and, eq, inArray, sql } from 'drizzle-orm';
import { db, type DbOrTx } from '../db/client';
import { documents } from '../db/schema';

/**
 * outstanding = total − allocations − TDS − issued credit notes − written off.
 * Returns a map document id → outstanding (minor units, in the document currency).
 */
export async function outstandingFor(ids: string[], dbx: DbOrTx = db): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (ids.length === 0) return out;
  const r = await dbx.execute<{ id: string; outstanding: string }>(sql`
    select d.id,
      d.total_minor
        - coalesce((select sum(a.amount_minor + a.tds_minor) from payment_allocations a where a.document_id = d.id), 0)
        - coalesce((select sum(cn.total_minor) from documents cn
                     where cn.related_document_id = d.id and cn.doc_type = 'credit_note' and cn.status = 'issued'), 0)
        - d.written_off_minor as outstanding
    from documents d
    where d.id in (${sql.join(
      ids.map((i) => sql`${i}`),
      sql`, `,
    )})`);
  for (const row of r.rows) out.set(row.id, Number(row.outstanding));
  return out;
}

export async function outstandingOf(id: string, dbx: DbOrTx = db): Promise<number> {
  return (await outstandingFor([id], dbx)).get(id) ?? 0;
}

/** paid when outstanding ≤ 0, partial when something was settled, otherwise unpaid. */
export async function refreshPaymentStatus(ids: string[], dbx: DbOrTx = db) {
  if (ids.length === 0) return;
  const rows = await dbx
    .select({
      id: documents.id,
      total: documents.totalMinor,
      status: documents.status,
      docType: documents.docType,
      paymentStatus: documents.paymentStatus,
    })
    .from(documents)
    .where(and(inArray(documents.id, ids), eq(documents.docType, 'invoice'), eq(documents.status, 'issued')));
  const outs = await outstandingFor(
    rows.map((r) => r.id),
    dbx,
  );
  for (const r of rows) {
    const o = outs.get(r.id) ?? r.total;
    const next = o <= 0 ? 'paid' : o < r.total ? 'partial' : 'unpaid';
    if (next !== r.paymentStatus)
      await dbx.update(documents).set({ paymentStatus: next }).where(eq(documents.id, r.id));
  }
}

/** SQL fragment: computed "overdue" (never stored). */
export const overdueSql = sql`(${documents.status} = 'issued' and ${documents.docType} = 'invoice' and ${documents.paymentStatus} in ('unpaid','partial') and ${documents.dueDate} < current_date)`;
