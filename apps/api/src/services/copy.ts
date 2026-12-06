import { DOC_LABELS, type DocType } from '@billing/shared';
import { eq } from 'drizzle-orm';
import { db } from '../db/client';
import { clients } from '../db/schema';
import { HttpError, conflict } from '../lib/errors';
import { logActivity } from './activity';
import { loadDocument, saveDraft } from './documents';
import { draftFromDb } from './issue';

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Due dates are optional. Quotations are valid for 30 days; invoices and proformas get a due date
 * only when the client has its own payment terms; credit notes never have one.
 */
export function dueDateFor(
  docType: DocType,
  issueDate: string,
  clientTermsDays: number | null,
): string | null {
  const days = docType === 'quotation' ? 30 : docType === 'credit_note' ? null : clientTermsDays;
  if (days == null) return null;
  return new Date(Date.parse(`${issueDate}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
}

/**
 * Copies a document's lines into a new draft.
 * - duplicate: same type, today's date
 * - convert: quotation/proforma → invoice, linked via related_document_id
 * - credit_note: from an issued invoice, linked to it
 */
export async function copyDocument(
  sourceId: string,
  mode: 'duplicate' | 'convert' | 'credit_note',
): Promise<string> {
  const src = await loadDocument(sourceId);
  if (mode === 'convert' && !['quotation', 'proforma'].includes(src.docType))
    throw conflict('Only quotations and proformas convert to invoices');
  if (mode === 'credit_note' && (src.docType !== 'invoice' || src.status !== 'issued'))
    throw conflict('Credit notes are created from issued invoices');
  const draft = await draftFromDb(sourceId);
  const issueDate = today();
  const docType: DocType =
    mode === 'duplicate' ? src.docType : mode === 'convert' ? 'invoice' : 'credit_note';
  const [client] = draft.clientId
    ? await db.select({ terms: clients.paymentTermsDays }).from(clients).where(eq(clients.id, draft.clientId))
    : [];
  const due = dueDateFor(docType, issueDate, client?.terms ?? null);
  return db.transaction(async (tx) => {
    const id = await saveDraft(tx, null, {
      ...draft,
      docType,
      issueDate,
      dueDate: due,
      relatedDocumentId:
        mode === 'duplicate' ? (src.docType === 'credit_note' ? src.relatedDocumentId : null) : sourceId,
      reference: mode === 'credit_note' ? `Against ${src.number}` : draft.reference,
      notes: mode === 'credit_note' ? `Credit note against invoice ${src.number}.` : draft.notes,
      lines: draft.lines.map((l) => ({
        ...l,
        milestoneId: mode === 'duplicate' ? null : l.milestoneId,
        lineKind: mode === 'duplicate' && l.lineKind === 'milestone' ? 'service' : l.lineKind,
      })),
    });
    const verb =
      mode === 'duplicate'
        ? 'Duplicated from'
        : mode === 'convert'
          ? 'Converted from'
          : 'Credit note draft against';
    await logActivity(tx, {
      entityType: 'document',
      entityId: id,
      action: mode,
      summary: `${verb} ${DOC_LABELS[src.docType]} ${src.number ?? '(draft)'}`,
    });
    return id;
  });
}

export function assertExists<T>(v: T | undefined | null, what: string): T {
  if (v === undefined || v === null) throw new HttpError(404, `${what} not found`);
  return v;
}
