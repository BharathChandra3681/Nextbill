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

export function defaultBankFor(ctx: EditorContextResponse, currency: string): string | null {
  const active = ctx.banks.filter((b) => b.isActive);
  return (
    active.find((b) => b.currency === currency && b.isDefaultForCurrency)?.id ??
    active.find((b) => b.currency === currency)?.id ??
    active.find((b) => b.currency === 'ANY')?.id ??
    null
  );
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
    dueDate:
      docType === 'credit_note'
        ? null
        : addDays(today, docType === 'quotation' ? 30 : (c?.defaultPaymentTermsDays ?? 15)),
    periodStart: null,
    periodEnd: null,
    currency: 'INR',
    exchangeRate: '',
    exchangeRateNote: '',
    poNumber: '',
    reference: '',
    notes: c?.defaultNotes ?? '',
    terms: c?.defaultTerms ?? '',
    bankAccountId: defaultBankFor(ctx, 'INR'),
    discountMinor: 0,
    relatedDocumentId: null,
    cancelReason: null,
    lines: [blankLine(c?.defaultGstRate ?? '18.00')],
  };
}
