import { DOC_TYPES, type DocType } from '@billing/shared';
import { blankLine } from '@/components/paper/convert';
import type { PaperDoc } from '@/components/paper/types';
import { todayIso } from '@/lib/utils';
import type { EditorContextResponse } from './types';

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** First and last day of the month before `iso`. */
export function previousMonth(iso: string): { start: string; end: string } {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const py = m === 1 ? y - 1 : y;
  const pm = m === 1 ? 12 : m - 1;
  const last = new Date(Date.UTC(py, pm, 0)).getUTCDate();
  const mm = String(pm).padStart(2, '0');
  return { start: `${py}-${mm}-01`, end: `${py}-${mm}-${String(last).padStart(2, '0')}` };
}

/**
 * Due date after picking a client. Invoices and proformas get one only when the client has its
 * own payment terms; otherwise whatever is on the document stays (usually none).
 * Quotations keep "Valid until"; credit notes have no due date.
 */
export function dueDateForClient(
  d: Pick<PaperDoc, 'docType' | 'issueDate' | 'dueDate'>,
  clientTermsDays: number | null | undefined,
): string | null {
  if (d.docType === 'quotation' || d.docType === 'credit_note') return d.dueDate;
  if (clientTermsDays == null || !d.issueDate) return d.dueDate;
  return addDays(d.issueDate, clientTermsDays);
}

export function newPaperDoc(ctx: EditorContextResponse, typeParam: string | null): PaperDoc {
  const docType: DocType = (DOC_TYPES as readonly string[]).includes(typeParam ?? '')
    ? (typeParam as DocType)
    : 'invoice';
  const today = todayIso();
  const c = ctx.company;
  return {
    id: null,
    docType,
    status: 'draft',
    number: null,
    paymentStatus: 'na',
    clientId: null,
    projectId: null,
    issueDate: today,
    // Due dates are optional: only quotations get one by default ("Valid until", 30 days).
    // Invoices get one when the chosen client has its own payment terms.
    dueDate: docType === 'quotation' ? addDays(today, 30) : null,
    periodStart: null,
    periodEnd: null,
    currency: 'INR',
    exchangeRate: '',
    exchangeRateNote: '',
    poNumber: '',
    reference: '',
    notes: c?.defaultNotes ?? '',
    terms: c?.defaultTerms ?? '',
    // Bank details are optional and off by default; choose an account on the paper to print one.
    bankAccountId: null,
    discountMinor: 0,
    relatedDocumentId: null,
    cancelReason: null,
    lines: [blankLine(c?.defaultGstRate ?? '18.00')],
  };
}
