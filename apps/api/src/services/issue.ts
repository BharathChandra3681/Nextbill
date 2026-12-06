import fs from 'node:fs/promises';
import path from 'node:path';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import {
  DOC_LABELS,
  formatDocNumber,
  fyForDate,
  isValidGstDocNumber,
  issueProblems,
  numberToFileName,
  type DocType,
  type DocumentDraft,
} from '@billing/shared';
import { db, type DbOrTx } from '../db/client';
import {
  bankAccounts,
  clients,
  documentLines,
  documents,
  milestones,
  numberSequences,
  timesheetEntries,
  type DocumentRow,
} from '../db/schema';
import { env } from '../env';
import { HttpError, conflict } from '../lib/errors';
import { sha256Hex } from '../lib/crypto';
import { logActivity } from './activity';
import { bankSnapshot, clientSnapshot, companySnapshot, loadDocument, saveDraft } from './documents';
import { numberFormatsOf, requireCompany } from './settings';
import { refreshPaymentStatus } from './outstanding';
import { readStored, renderPdf, sha256, storePdf } from './pdf';

/** Rebuilds the editable draft from what is stored (used to recompute right before issuing). */
export async function draftFromDb(id: string, dbx: DbOrTx = db): Promise<DocumentDraft> {
  const d = await loadDocument(id, dbx);
  const lines = await dbx
    .select()
    .from(documentLines)
    .where(eq(documentLines.documentId, id))
    .orderBy(asc(documentLines.position));
  const ts = lines.length
    ? await dbx
        .select()
        .from(timesheetEntries)
        .where(
          inArray(
            timesheetEntries.documentLineId,
            lines.map((l) => l.id),
          ),
        )
        .orderBy(asc(timesheetEntries.workDate))
    : [];
  return {
    docType: d.docType,
    clientId: d.clientId,
    projectId: d.projectId,
    billingType: d.billingType,
    issueDate: d.issueDate,
    dueDate: d.dueDate,
    periodStart: d.periodStart,
    periodEnd: d.periodEnd,
    currency: d.currency,
    exchangeRate: d.exchangeRate,
    exchangeRateNote: d.exchangeRateNote,
    poNumber: d.poNumber,
    reference: d.reference,
    notes: d.notes,
    terms: d.terms,
    bankAccountId: d.bankAccountId,
    discountMinor: d.discountMinor,
    relatedDocumentId: d.relatedDocumentId,
    lines: lines.map((l) => ({
      lineKind: l.lineKind,
      serviceId: l.serviceId,
      rateCardId: l.rateCardId,
      milestoneId: l.milestoneId,
      title: l.title,
      details: l.details,
      sacCode: l.sacCode,
      resourceName: l.resourceName,
      roleName: l.roleName,
      periodStart: l.periodStart,
      periodEnd: l.periodEnd,
      quantity: l.quantity,
      unit: l.unit,
      rateMinor: l.rateMinor,
      otQuantity: l.otQuantity,
      otRateMinor: l.otRateMinor,
      deductionQuantity: l.deductionQuantity,
      deductionNote: l.deductionNote,
      discountMinor: l.discountMinor,
      isTaxable: l.isTaxable,
      gstRate: l.gstRate,
      timesheetRef: l.timesheetRef,
      timesheet: ts
        .filter((t) => t.documentLineId === l.id)
        .map((t) => ({ workDate: t.workDate, hours: t.hours, note: t.note })),
    })),
  };
}

/** Copies a settings image into content-addressed storage so old documents keep the image they were issued with. */
async function freezeImage(rel: string | null): Promise<string | null> {
  if (!rel) return null;
  const buf = await fs.readFile(path.join(env.STORAGE_DIR, rel)).catch(() => null);
  if (!buf) return null;
  const frozen = `snapshots/${sha256Hex(buf).slice(0, 32)}.png`;
  await storePdf(frozen, buf);
  return frozen;
}

/**
 * Assigns the next number for (doc type, FY) inside the caller's transaction.
 * The sequence row is locked with SELECT … FOR UPDATE, so concurrent issues never share or skip a number.
 */
export async function nextNumber(
  tx: DbOrTx,
  docType: DocType | 'receipt',
  fy: string,
  format: string,
): Promise<string> {
  await tx.insert(numberSequences).values({ docType, fy, format, nextValue: 1 }).onConflictDoNothing();
  const [seq] = await tx
    .select()
    .from(numberSequences)
    .where(and(eq(numberSequences.docType, docType), eq(numberSequences.fy, fy)))
    .for('update');
  const number = formatDocNumber(format, fy, seq!.nextValue);
  if (!isValidGstDocNumber(number))
    throw new HttpError(
      400,
      `The number ${number} breaks the GST rule (max 16 characters: letters, digits, / and -). Change the format in Settings → Numbering.`,
    );
  await tx
    .update(numberSequences)
    .set({ nextValue: seq!.nextValue + 1, format })
    .where(and(eq(numberSequences.docType, docType), eq(numberSequences.fy, fy)));
  return number;
}

export async function issueDocument(id: string): Promise<DocumentRow> {
  const issued = await db.transaction(async (tx) => {
    const [locked] = await tx.select().from(documents).where(eq(documents.id, id)).for('update');
    if (!locked) throw new HttpError(404, 'Document not found');
    if (locked.status !== 'draft') throw conflict('This document has already been issued');

    // Recompute with today's settings, then validate on the server (the editor's checklist is advisory).
    await saveDraft(tx, id, await draftFromDb(id, tx));
    const doc = await loadDocument(id, tx);
    const company = await requireCompany(tx);
    const [client] = doc.clientId ? await tx.select().from(clients).where(eq(clients.id, doc.clientId)) : [];
    const [bank] = doc.bankAccountId
      ? await tx.select().from(bankAccounts).where(eq(bankAccounts.id, doc.bankAccountId))
      : [];
    const lines = await tx
      .select()
      .from(documentLines)
      .where(eq(documentLines.documentId, id))
      .orderBy(asc(documentLines.position));
    const sheets = lines.length
      ? await tx
          .select()
          .from(timesheetEntries)
          .where(
            inArray(
              timesheetEntries.documentLineId,
              lines.map((l) => l.id),
            ),
          )
      : [];
    const { problems } = issueProblems({
      clientId: client?.id ?? null,
      clientKind: client?.kind ?? null,
      clientGstin: client?.gstin ?? null,
      currency: doc.currency,
      exchangeRate: doc.exchangeRate,
      bankAccountId: bank?.id ?? null,
      issueDate: doc.issueDate,
      total: doc.totalMinor,
      lines: lines.map((l) => ({
        title: l.title,
        sacCode: l.sacCode,
        isTaxable: l.isTaxable,
        lineKind: l.lineKind,
        unit: l.unit,
        periodStart: l.periodStart,
        periodEnd: l.periodEnd,
        quantity: l.quantity,
        timesheetHours: sheets.filter((t) => t.documentLineId === l.id).map((t) => t.hours),
      })),
    });
    if (doc.docType === 'credit_note' && !doc.relatedDocumentId)
      problems.push({ field: 'related', message: 'A credit note must be linked to an invoice' });
    if (problems.length)
      throw new HttpError(
        400,
        problems.map((p) => p.message).join('; '),
        Object.fromEntries(problems.map((p) => [p.field, p.message])),
      );

    const fy = fyForDate(doc.issueDate!, company.fyStartMonth);
    const number = await nextNumber(tx, doc.docType, fy, numberFormatsOf(company)[doc.docType]!);
    const files = {
      logoPath: await freezeImage(company.logoPath),
      signaturePath: await freezeImage(company.signaturePath),
    };

    const [row] = await tx
      .update(documents)
      .set({
        status: 'issued',
        number,
        fy,
        issuedAt: new Date(),
        paymentStatus: doc.docType === 'invoice' ? 'unpaid' : 'na',
        clientSnapshot: clientSnapshot(client!),
        companySnapshot: companySnapshot(company, files),
        bankSnapshot: bank ? bankSnapshot(bank) : null,
      })
      .where(eq(documents.id, id))
      .returning();

    const milestoneIds = lines
      .filter((l) => l.lineKind === 'milestone' && l.milestoneId)
      .map((l) => l.milestoneId!);
    if (milestoneIds.length && doc.docType === 'invoice') {
      await tx
        .update(milestones)
        .set({ status: 'invoiced', invoicedDocumentId: id })
        .where(inArray(milestones.id, milestoneIds));
    }
    if (doc.docType === 'credit_note' && doc.relatedDocumentId)
      await refreshPaymentStatus([doc.relatedDocumentId], tx);
    await logActivity(tx, {
      entityType: 'document',
      entityId: id,
      action: 'issue',
      summary: `${DOC_LABELS[doc.docType]} ${number} issued to ${client!.displayName} for ${doc.currency} ${(doc.totalMinor / 100).toFixed(2)}`,
    });
    return row!;
  });

  // The PDF is produced after commit; if it fails it is regenerated on the next download.
  if (!env.isTest)
    await generateAndStorePdf(issued).catch((err) => console.error('PDF generation failed', err));
  return loadDocument(id);
}

export function pdfFileName(doc: Pick<DocumentRow, 'number' | 'id' | 'status' | 'docType'>): string {
  return doc.number
    ? `${numberToFileName(doc.number)}.pdf`
    : `DRAFT-${doc.docType}-${doc.id.slice(0, 8)}.pdf`;
}

/** Renders the PDF of an issued/cancelled document and stores it with its SHA-256. */
export async function generateAndStorePdf(doc: DocumentRow): Promise<Buffer> {
  const buf = await renderPdf('documents', doc.id);
  const suffix = doc.status === 'cancelled' ? '-CANCELLED' : '';
  const rel = `pdfs/${doc.fy ?? 'draft'}/${pdfFileName(doc).replace(/\.pdf$/, '')}${suffix}.pdf`;
  await storePdf(rel, buf);
  await db
    .update(documents)
    .set({ pdfPath: rel, pdfSha256: sha256(buf) })
    .where(eq(documents.id, doc.id));
  return buf;
}

/** The stored PDF (checked against its hash), regenerating it if missing. Drafts are rendered on the fly. */
export async function getPdf(id: string): Promise<{ buf: Buffer; name: string }> {
  const doc = await loadDocument(id);
  if (doc.status === 'draft') return { buf: await renderPdf('documents', id), name: pdfFileName(doc) };
  if (doc.pdfPath) {
    const buf = await readStored(doc.pdfPath);
    if (buf && (!doc.pdfSha256 || sha256(buf) === doc.pdfSha256)) return { buf, name: pdfFileName(doc) };
  }
  return { buf: await generateAndStorePdf(doc), name: pdfFileName(doc) };
}

export async function cancelDocument(id: string, reason: string): Promise<DocumentRow> {
  const row = await db.transaction(async (tx) => {
    const [doc] = await tx.select().from(documents).where(eq(documents.id, id)).for('update');
    if (!doc) throw new HttpError(404, 'Document not found');
    if (doc.status !== 'issued') throw conflict('Only issued documents can be cancelled');
    const [{ n }] = (
      await tx.execute<{ n: number }>(
        sql`select count(*)::int as n from payment_allocations where document_id = ${id}`,
      )
    ).rows as [{ n: number }];
    if (n > 0)
      throw conflict('This invoice has payments allocated. Remove them or issue a credit note instead.');
    const [cn] = (
      await tx.execute<{ n: number }>(
        sql`select count(*)::int as n from documents where related_document_id = ${id} and doc_type = 'credit_note' and status = 'issued'`,
      )
    ).rows as [{ n: number }];
    if (cn!.n > 0) throw conflict('This invoice has an issued credit note and cannot be cancelled');
    const [updated] = await tx
      .update(documents)
      .set({ status: 'cancelled', cancelledAt: new Date(), cancelReason: reason, paymentStatus: 'na' })
      .where(eq(documents.id, id))
      .returning();
    if (doc.docType === 'invoice')
      await tx
        .update(milestones)
        .set({ status: 'pending', invoicedDocumentId: null })
        .where(eq(milestones.invoicedDocumentId, id));
    if (doc.docType === 'credit_note' && doc.relatedDocumentId)
      await refreshPaymentStatus([doc.relatedDocumentId], tx);
    await logActivity(tx, {
      entityType: 'document',
      entityId: id,
      action: 'cancel',
      summary: `${DOC_LABELS[doc.docType]} ${doc.number} cancelled: ${reason}`,
    });
    return updated!;
  });
  if (!env.isTest) await generateAndStorePdf(row).catch((err) => console.error('PDF generation failed', err));
  return loadDocument(id);
}
