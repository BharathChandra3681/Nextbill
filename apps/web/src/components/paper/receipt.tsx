import { formatMoney, PAYMENT_MODE_LABELS, type CurrencyInfo, type PaymentMode } from '@billing/shared';
import { fmtDate } from '@/lib/utils';
import { countryName } from '@billing/shared';
import type { ClientSnap } from './types';

export type ReceiptData = {
  number: string;
  date: string;
  mode: PaymentMode;
  reference: string | null;
  fircRef: string | null;
  currency: CurrencyInfo;
  amountMinor: number;
  bankChargesMinor: number;
  inrCreditedMinor: number | null;
  realisedRate: string | null;
  isAdvance: boolean;
  unappliedMinor: number;
  notes: string | null;
  client: ClientSnap;
  words: string;
  allocations: Array<{
    id: string;
    number: string | null;
    issueDate: string | null;
    totalMinor: number;
    amountMinor: number;
    tdsMinor: number;
  }>;
};

export function ReceiptParties({ r }: { r: ReceiptData }) {
  const c = r.client;
  return (
    <div className="paper-parties">
      <div>
        <div className="paper-label">Received from</div>
        <div className="paper-billto-name">{c.displayName}</div>
        {c.addressLine1 && <div>{c.addressLine1}</div>}
        {(c.city || c.postalCode) && <div>{[c.city, c.postalCode].filter(Boolean).join(' – ')}</div>}
        <div>{c.kind === 'domestic' ? (c.stateName ?? '') : countryName(c.countryCode)}</div>
        {c.gstin && (
          <div>
            GSTIN: <b>{c.gstin}</b>
          </div>
        )}
      </div>
      <div>
        <div className="paper-label">Details</div>
        <dl className="paper-details">
          <dt>Receipt No.</dt>
          <dd>{r.number}</dd>
          <dt>Date</dt>
          <dd>{fmtDate(r.date)}</dd>
          <dt>Mode</dt>
          <dd>{PAYMENT_MODE_LABELS[r.mode]}</dd>
          {r.reference && (
            <>
              <dt>Reference</dt>
              <dd>{r.reference}</dd>
            </>
          )}
          {r.fircRef && (
            <>
              <dt>FIRC / e-BRC</dt>
              <dd>{r.fircRef}</dd>
            </>
          )}
          <dt>Currency</dt>
          <dd>{r.currency.code}</dd>
        </dl>
      </div>
    </div>
  );
}

export function ReceiptHead({ showTds }: { showTds: boolean }) {
  return (
    <div
      className="paper-row paper-thead"
      style={{ gridTemplateColumns: showTds ? '6mm 1fr 26mm 30mm 26mm 30mm' : '6mm 1fr 26mm 30mm 30mm' }}
    >
      <div className="paper-num">#</div>
      <div>Invoice</div>
      <div>Date</div>
      <div className="paper-num">Invoice total</div>
      {showTds && <div className="paper-num">TDS</div>}
      <div className="paper-num">Amount applied</div>
    </div>
  );
}

export function ReceiptRow({
  r,
  i,
  showTds,
  measureRef,
}: {
  r: ReceiptData;
  i: number;
  showTds: boolean;
  measureRef: (el: HTMLElement | null) => void;
}) {
  const a = r.allocations[i]!;
  const m = (v: number) => formatMoney(v, r.currency);
  return (
    <div
      ref={measureRef}
      className="paper-row"
      style={{ gridTemplateColumns: showTds ? '6mm 1fr 26mm 30mm 26mm 30mm' : '6mm 1fr 26mm 30mm 30mm' }}
    >
      <div className="paper-num muted">{i + 1}</div>
      <div className="paper-line-title">{a.number}</div>
      <div>{fmtDate(a.issueDate)}</div>
      <div className="paper-num">{m(a.totalMinor)}</div>
      {showTds && <div className="paper-num">{a.tdsMinor ? m(a.tdsMinor) : ''}</div>}
      <div className="paper-num">{m(a.amountMinor)}</div>
    </div>
  );
}

export function ReceiptSummary({ r }: { r: ReceiptData }) {
  const m = (v: number) => formatMoney(v, r.currency);
  const inr = { code: 'INR', symbol: '₹', minorDigits: 2 };
  const applied = r.allocations.reduce((s, a) => s + a.amountMinor, 0);
  const tds = r.allocations.reduce((s, a) => s + a.tdsMinor, 0);
  return (
    <div className="paper-summary">
      <div className="paper-notes">
        {r.isAdvance && r.unappliedMinor > 0 && (
          <div>Advance received; {m(r.unappliedMinor)} will be adjusted against future invoices.</div>
        )}
        {r.notes}
      </div>
      <dl className="paper-totals">
        <dt>Applied to invoices</dt>
        <dd>{m(applied)}</dd>
        {tds > 0 && (
          <>
            <dt>TDS deducted by client</dt>
            <dd>{m(tds)}</dd>
          </>
        )}
        {r.unappliedMinor > 0 && (
          <>
            <dt>Advance (unapplied)</dt>
            <dd>{m(r.unappliedMinor)}</dd>
          </>
        )}
        {r.bankChargesMinor > 0 && (
          <>
            <dt>Bank charges</dt>
            <dd>{m(r.bankChargesMinor)}</dd>
          </>
        )}
        <dt className="grand">Amount received</dt>
        <dd className="grand">{m(r.amountMinor)}</dd>
        {r.currency.code !== 'INR' && r.inrCreditedMinor !== null && (
          <>
            <dt className="inr">
              INR credited{r.realisedRate ? ` @ ${Number(r.realisedRate).toFixed(4)}` : ''}
            </dt>
            <dd className="inr">{formatMoney(r.inrCreditedMinor, inr)}</dd>
          </>
        )}
      </dl>
    </div>
  );
}
