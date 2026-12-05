import { amountInWords, computeTotals, KNOWN_CURRENCIES } from '@billing/shared';
import { InvoicePaper } from '@/components/paper/InvoicePaper';
import type { ReceiptData } from '@/components/paper/receipt';
import type { ClientSnap, CompanySnap, PaperDoc } from '@/components/paper/types';
import type { PaymentDetail } from '@/lib/types';

export type ReceiptPrintData = PaymentDetail & {
  company: CompanySnap;
  client: ClientSnap;
  logoDataUrl: string | null;
  signatureDataUrl: string | null;
};

/** Builds the receipt variant of InvoicePaper from the payment detail. */
export function receiptPaper(data: ReceiptPrintData) {
  const p = data.payment;
  const currency = KNOWN_CURRENCIES[p.currency] ?? {
    code: p.currency,
    symbol: p.currency + ' ',
    minorDigits: 2,
    wordsMajor: p.currency,
    wordsMinor: '',
  };
  const receipt: ReceiptData = {
    number: p.receiptNumber ?? '',
    date: p.receivedDate,
    mode: p.mode,
    reference: p.reference,
    fircRef: p.fircRef,
    currency,
    amountMinor: p.amountMinor,
    bankChargesMinor: p.bankChargesMinor,
    inrCreditedMinor: p.inrCreditedMinor,
    realisedRate: data.realisedRate,
    isAdvance: p.isAdvance,
    unappliedMinor: data.unappliedMinor,
    notes: p.notes,
    client: data.client,
    words: amountInWords(p.amountMinor, currency),
    allocations: data.allocations.map((a) => ({
      id: a.id,
      number: a.number,
      issueDate: a.issueDate,
      totalMinor: a.totalMinor,
      amountMinor: a.amountMinor,
      tdsMinor: a.tdsMinor,
    })),
  };
  const doc: PaperDoc = {
    id: p.id,
    docType: 'invoice',
    status: 'issued',
    number: p.receiptNumber,
    paymentStatus: 'na',
    clientId: p.clientId,
    projectId: null,
    issueDate: p.receivedDate,
    dueDate: null,
    periodStart: null,
    periodEnd: null,
    currency: p.currency,
    exchangeRate: '',
    exchangeRateNote: '',
    poNumber: '',
    reference: '',
    notes: '',
    terms: '',
    bankAccountId: null,
    discountMinor: 0,
    relatedDocumentId: null,
    cancelReason: null,
    lines: [],
  };
  const totals = computeTotals({ lines: [], taxMode: 'intra', currency: p.currency, roundOffEnabled: false });
  return { receipt, doc, totals, currency };
}

export function ReceiptPrint({
  data,
  mode = 'print',
  onReady,
}: {
  data: ReceiptPrintData;
  mode?: 'print' | 'edit';
  onReady?: () => void;
}) {
  const { receipt, doc, totals, currency } = receiptPaper(data);
  return (
    <InvoicePaper
      mode={mode}
      doc={doc}
      receipt={receipt}
      ctx={{
        company: data.company,
        client: data.client,
        bank: null,
        project: null,
        related: null,
        currency,
        logoUrl: data.logoDataUrl,
        signatureUrl: data.signatureDataUrl,
        totals,
        taxMode: 'intra',
        placeOfSupply: null,
        words: receipt.words,
      }}
      lineResult={() => totals.lines[0]!}
      onReady={onReady}
    />
  );
}
