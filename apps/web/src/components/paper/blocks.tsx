import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import QRCode from 'qrcode';
import {
  countryGroups,
  currencyForCountry,
  countryName,
  DOC_TITLES,
  formatMoney,
  GST_STATES,
  isExport,
  minorToDecimalString,
  validateGstin,
  type CurrencyInfo,
} from '@billing/shared';
import { fmtDate } from '@/lib/utils';
import { Autocomplete } from './Autocomplete';
import { useEditApi, type QuickClientInput } from './edit-api';
import { PArea, PDate, PMoney, PSelect, PText, useEditable } from './fields';
import { formatPeriod, placeOfSupplyLabel, rateLabel, trimRate } from './format';
import type { PaperContext, PaperDoc } from './types';

const NUMBER_LABEL: Record<string, string> = {
  invoice: 'Invoice No.',
  proforma: 'Proforma No.',
  quotation: 'Quotation No.',
  credit_note: 'Credit Note No.',
};

export function Letterhead({ ctx }: { ctx: PaperContext }) {
  const editable = useEditable();
  const c = ctx.company;
  const address = [
    c.addressLine1,
    c.addressLine2,
    [c.city, c.pincode].filter(Boolean).join(' – '),
    c.stateName ? `${c.stateName}, India` : 'India',
  ]
    .filter(Boolean)
    .join(', ');
  const ids = [c.cin && `CIN: ${c.cin}`, c.gstin && `GSTIN: ${c.gstin}`, c.pan && `PAN: ${c.pan}`]
    .filter(Boolean)
    .join('   ·   ');
  const contact = [c.email, c.phone, c.website].filter(Boolean).join('   ·   ');
  return (
    <div className="paper-letterhead group relative">
      {ctx.logoUrl && <img src={ctx.logoUrl} alt="" className={`paper-logo-${c.logoSize}`} />}
      <div style={{ flex: 1 }}>
        <div className="paper-company-name">{c.tradeName || c.legalName}</div>
        {c.tradeName && c.tradeName !== c.legalName && (
          <div className="paper-company-lines">{c.legalName}</div>
        )}
        <div className="paper-company-lines">{address}</div>
        {ids && <div className="paper-company-lines">{ids}</div>}
        {contact && <div className="paper-company-lines">{contact}</div>}
      </div>
      {editable && (
        <Link
          to="/settings/company"
          className="absolute top-0 right-0 hidden rounded bg-white px-1.5 py-0.5 text-[7pt] text-indigo-700 shadow group-hover:block"
          tabIndex={-1}
        >
          Edit in Settings
        </Link>
      )}
    </div>
  );
}

export function Title({ doc, ctx }: { doc: PaperDoc; ctx: PaperContext }) {
  return (
    <div className="paper-title">
      <h1>{DOC_TITLES[doc.docType]}</h1>
      {isExport(ctx.taxMode) && <div className="subtitle">Export of Services</div>}
    </div>
  );
}

function ClientAddress({ ctx }: { ctx: PaperContext }) {
  const c = ctx.client;
  if (!c) return null;
  const region =
    c.kind === 'domestic'
      ? c.stateName
        ? `${c.stateName} (${c.stateCode})`
        : ''
      : [c.stateName, countryName(c.countryCode)].filter(Boolean).join(', ');
  return (
    <>
      {c.legalName && c.legalName !== c.displayName && <div>{c.legalName}</div>}
      {c.addressLine1 && <div>{c.addressLine1}</div>}
      {c.addressLine2 && <div>{c.addressLine2}</div>}
      {(c.city || c.postalCode) && <div>{[c.city, c.postalCode].filter(Boolean).join(' – ')}</div>}
      {region && <div>{region}</div>}
      {c.kind === 'domestic' ? (
        c.gstin ? (
          <div>
            GSTIN: <b>{c.gstin}</b>
          </div>
        ) : (
          <div className="muted">Unregistered (B2C)</div>
        )
      ) : (
        c.taxId && <div>Tax ID: {c.taxId}</div>
      )}
    </>
  );
}

export function NewClientPopover({ name, onClose }: { name: string; onClose: () => void }) {
  const api = useEditApi()!;
  const [v, setV] = useState<QuickClientInput>({
    displayName: name,
    kind: 'domestic',
    stateCode: '',
    countryCode: '',
    gstin: '',
    taxId: '',
    email: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const gstState = v.gstin ? validateGstin(v.gstin) : null;
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.createClient({
        ...v,
        stateCode: gstState?.valid ? gstState.stateCode : v.stateCode,
        defaultCurrency: v.kind === 'foreign' ? currencyForCountry(v.countryCode) : 'INR',
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add the client');
    } finally {
      setBusy(false);
    }
  };
  const input = 'h-7 w-full rounded border border-slate-300 px-2 text-[9pt]';
  return (
    <div
      className="absolute top-full left-0 z-40 mt-1 w-[90mm] space-y-2 rounded-lg border border-slate-200 bg-white p-3 text-[9pt] shadow-xl"
      role="dialog"
      aria-label="Add new client"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
        if (e.key === 'Enter') {
          e.preventDefault();
          void save();
        }
      }}
    >
      <div className="font-semibold">Add new client</div>
      <input
        className={input}
        value={v.displayName}
        onChange={(e) => setV({ ...v, displayName: e.target.value })}
        aria-label="New client name"
        autoFocus
      />
      <div className="flex gap-3">
        <label className="flex items-center gap-1">
          <input
            type="radio"
            checked={v.kind === 'domestic'}
            onChange={() => setV({ ...v, kind: 'domestic' })}
          />{' '}
          Indian
        </label>
        <label className="flex items-center gap-1">
          <input
            type="radio"
            checked={v.kind === 'foreign'}
            onChange={() => setV({ ...v, kind: 'foreign' })}
          />{' '}
          Foreign
        </label>
      </div>
      {v.kind === 'domestic' ? (
        <>
          <input
            className={input}
            placeholder="GSTIN (optional)"
            value={v.gstin}
            onChange={(e) => setV({ ...v, gstin: e.target.value.toUpperCase() })}
            aria-label="New client GSTIN"
          />
          <select
            className={input}
            value={gstState?.valid ? gstState.stateCode : v.stateCode}
            onChange={(e) => setV({ ...v, stateCode: e.target.value })}
            aria-label="New client state"
            disabled={Boolean(gstState?.valid)}
          >
            <option value="">State…</option>
            {GST_STATES.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name}
              </option>
            ))}
          </select>
        </>
      ) : (
        <>
          <select
            className={input}
            value={v.countryCode}
            onChange={(e) => setV({ ...v, countryCode: e.target.value })}
            aria-label="New client country"
          >
            <option value="">Choose a country…</option>
            {countryGroups().map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.countries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <input
            className={input}
            placeholder="VAT number / Tax ID (optional)"
            value={v.taxId}
            onChange={(e) => setV({ ...v, taxId: e.target.value })}
            aria-label="New client tax ID"
          />
        </>
      )}
      <input
        className={input}
        type="email"
        placeholder="Billing email (optional)"
        value={v.email}
        onChange={(e) => setV({ ...v, email: e.target.value })}
        aria-label="New client email"
      />
      {error && <div className="text-red-600">{error}</div>}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          className="rounded px-2 py-1 text-slate-600 hover:bg-slate-100"
          onClick={onClose}
        >
          Cancel
        </button>
        <button
          type="button"
          className="rounded bg-indigo-600 px-2.5 py-1 font-medium text-white hover:bg-indigo-700"
          onClick={save}
          disabled={busy}
        >
          {busy ? 'Adding…' : 'Add client'}
        </button>
      </div>
    </div>
  );
}

function BillTo({ ctx }: { ctx: PaperContext }) {
  const editable = useEditable();
  const api = useEditApi();
  const [adding, setAdding] = useState<string | null>(null);
  return (
    <div>
      <div className="paper-label">Bill To</div>
      {editable && api ? (
        <div className="relative">
          <Autocomplete
            value={api.clientQuery}
            onChange={api.setClientQuery}
            options={api.clientOptions}
            onPick={(o) => api.pickClient(o.id)}
            placeholder="Client name"
            className="paper-billto-name"
            problem="client"
            ariaLabel="Client name"
            dataField="client"
            autoFocus={!api.clientQuery}
            footer={(close) => (
              <button
                type="button"
                className="block w-full px-2.5 py-1.5 text-left font-medium text-indigo-700 hover:bg-indigo-50"
                onClick={() => {
                  setAdding(api.clientQuery.trim());
                  close();
                }}
              >
                + Add "{api.clientQuery.trim()}" as new client
              </button>
            )}
          />
          {adding !== null && <NewClientPopover name={adding} onClose={() => setAdding(null)} />}
        </div>
      ) : (
        <div className="paper-billto-name">{ctx.client?.displayName}</div>
      )}
      <ClientAddress ctx={ctx} />
    </div>
  );
}

function Details({ doc, ctx }: { doc: PaperDoc; ctx: PaperContext }) {
  const editable = useEditable();
  const api = useEditApi();
  const canEdit = editable && Boolean(api);
  const set = canEdit ? api!.set : undefined;
  const showRow = (v: unknown) => canEdit || Boolean(v);
  const isInr = doc.currency === 'INR';
  return (
    <div>
      <div className="paper-label">Details</div>
      <dl className="paper-details">
        <dt>{NUMBER_LABEL[doc.docType]}</dt>
        <dd>
          {doc.number ?? <span className="muted">{doc.status === 'draft' ? 'Assigned on issue' : ''}</span>}
        </dd>
        <dt>Date</dt>
        <dd>
          <PDate
            value={doc.issueDate}
            onChange={set && ((v) => set('issueDate', v))}
            aria-label="Date"
            problem="issueDate"
            dataField="issueDate"
            tabIndex={-1}
          />
        </dd>
        {doc.docType !== 'credit_note' && showRow(doc.dueDate) && (
          <>
            <dt>{doc.docType === 'quotation' ? 'Valid until' : 'Due date'}</dt>
            <dd>
              <PDate
                value={doc.dueDate}
                onChange={set && ((v) => set('dueDate', v))}
                aria-label={doc.docType === 'quotation' ? 'Valid until' : 'Due date'}
                tabIndex={-1}
              />
            </dd>
          </>
        )}
        {doc.docType === 'credit_note' && (ctx.related || canEdit) && (
          <>
            <dt>Against</dt>
            <dd>
              {ctx.related ? (
                `${ctx.related.number ?? 'draft'}${ctx.related.issueDate ? ` dated ${fmtDate(ctx.related.issueDate)}` : ''}`
              ) : (
                <span className="muted">Create from an invoice</span>
              )}
            </dd>
          </>
        )}
        {doc.docType === 'invoice' && ctx.related && ctx.related.docType !== 'invoice' && (
          <>
            <dt>Ref.</dt>
            <dd>{ctx.related.number}</dd>
          </>
        )}
        {showRow(doc.poNumber) && (
          <>
            <dt>PO number</dt>
            <dd>
              <PText
                value={doc.poNumber}
                onChange={set && ((v) => set('poNumber', v))}
                placeholder="—"
                tabIndex={-1}
                aria-label="PO number"
              />
            </dd>
          </>
        )}
        {(canEdit ? api!.projects.length > 0 || doc.projectId : ctx.project) && (
          <>
            <dt>Project</dt>
            <dd>
              {canEdit ? (
                <PSelect
                  value={doc.projectId ?? ''}
                  onChange={(v) => api!.setProject(v || null)}
                  options={api!.projects.map((p) => ({ value: p.id, label: p.name }))}
                  placeholder="—"
                  tabIndex={-1}
                  aria-label="Project"
                />
              ) : (
                <span className="pf">{ctx.project?.name}</span>
              )}
            </dd>
          </>
        )}
        {showRow(doc.periodStart || doc.periodEnd) && (
          <>
            <dt>Period</dt>
            <dd>
              {canEdit ? (
                <span style={{ display: 'flex', gap: '1mm' }}>
                  <PDate
                    value={doc.periodStart}
                    onChange={(v) => set!('periodStart', v)}
                    aria-label="Invoice period start"
                    tabIndex={-1}
                  />
                  –
                  <PDate
                    value={doc.periodEnd}
                    onChange={(v) => set!('periodEnd', v)}
                    aria-label="Invoice period end"
                    tabIndex={-1}
                  />
                </span>
              ) : (
                <span className="pf">{formatPeriod(doc.periodStart, doc.periodEnd)}</span>
              )}
            </dd>
          </>
        )}
        {ctx.placeOfSupply && (
          <>
            <dt>Place of supply</dt>
            <dd>{placeOfSupplyLabel(ctx.placeOfSupply)}</dd>
          </>
        )}
        <dt>Currency</dt>
        <dd>
          <PSelect
            value={doc.currency}
            onChange={canEdit ? api!.setCurrency : undefined}
            options={(canEdit ? api!.currencies : [{ code: doc.currency }]).map((c) => ({
              value: c.code,
              label: c.code,
            }))}
            tabIndex={-1}
            aria-label="Currency"
          />
        </dd>
        {!isInr && (
          <>
            <dt>Exchange rate</dt>
            <dd>
              {canEdit ? (
                <span style={{ display: 'flex', gap: '1mm', alignItems: 'baseline' }}>
                  1 {doc.currency} = ₹
                  <PText
                    value={doc.exchangeRate}
                    onChange={(v) => set!('exchangeRate', v.replace(/[^\d.]/g, ''))}
                    placeholder="84.00"
                    problem="exchangeRate"
                    aria-label="Exchange rate"
                    className="inline"
                    style={{ width: '18mm' }}
                    dataField="exchangeRate"
                  />
                </span>
              ) : (
                <span className="pf">
                  1 {doc.currency} = ₹{trimRate(doc.exchangeRate)}
                </span>
              )}
            </dd>
            {showRow(doc.exchangeRateNote) && (
              <>
                <dt />
                <dd>
                  <PText
                    value={doc.exchangeRateNote}
                    onChange={set && ((v) => set('exchangeRateNote', v))}
                    placeholder="Rate source, e.g. RBI reference rate"
                    className="paper-line-sub"
                    tabIndex={-1}
                    aria-label="Exchange rate note"
                  />
                </dd>
              </>
            )}
          </>
        )}
        {showRow(doc.reference) && (
          <>
            <dt>Reference</dt>
            <dd>
              <PText
                value={doc.reference}
                onChange={set && ((v) => set('reference', v))}
                placeholder="—"
                tabIndex={-1}
                aria-label="Reference"
              />
            </dd>
          </>
        )}
      </dl>
    </div>
  );
}

export function Parties({ doc, ctx }: { doc: PaperDoc; ctx: PaperContext }) {
  return (
    <div className="paper-parties">
      <BillTo ctx={ctx} />
      <Details doc={doc} ctx={ctx} />
    </div>
  );
}

export function Summary({
  doc,
  ctx,
  currency,
}: {
  doc: PaperDoc;
  ctx: PaperContext;
  currency: CurrencyInfo;
}) {
  const editable = useEditable();
  const api = useEditApi();
  const t = ctx.totals;
  const mode = ctx.taxMode;
  const rates = t.taxSummary.map((r) => r.gstRate);
  const halfRates = rates.map((r) => String(Number(r) / 2));
  const m = (v: number) => formatMoney(v, currency);
  const showTaxSummary = mode !== 'export_none' && t.taxSummary.length > 0;
  const inr = { code: 'INR', symbol: '₹', minorDigits: 2 };
  return (
    <div className="paper-summary">
      <div>
        {showTaxSummary && (
          <table className="paper-taxsum">
            <thead>
              <tr>
                <th>SAC</th>
                <th>Taxable value</th>
                {mode === 'intra' ? (
                  <>
                    <th>CGST</th>
                    <th>SGST</th>
                  </>
                ) : (
                  <th>IGST</th>
                )}
                <th>Total tax</th>
              </tr>
            </thead>
            <tbody>
              {t.taxSummary.map((r) => (
                <tr key={`${r.sacCode}|${r.gstRate}`}>
                  <td>{r.sacCode || '—'}</td>
                  <td>{m(r.taxable)}</td>
                  {mode === 'intra' ? (
                    <>
                      <td>
                        {Number(r.gstRate) / 2}% · {m(r.cgst)}
                      </td>
                      <td>
                        {Number(r.gstRate) / 2}% · {m(r.sgst)}
                      </td>
                    </>
                  ) : (
                    <td>
                      {Number(r.gstRate)}% · {m(r.igst)}
                    </td>
                  )}
                  <td>{m(r.cgst + r.sgst + r.igst)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <dl className="paper-totals">
        <dt>Subtotal</dt>
        <dd>{m(t.subtotal)}</dd>
        {(t.discount > 0 || (editable && api)) && (
          <>
            <dt>Discount</dt>
            <dd>
              {editable && api ? (
                <PMoney
                  value={doc.discountMinor}
                  onChange={(v) => api.set('discountMinor', v ?? 0)}
                  currency={currency}
                  placeholder="0.00"
                  tabIndex={-1}
                  aria-label="Discount"
                />
              ) : (
                `-${m(t.discount)}`
              )}
            </dd>
          </>
        )}
        <dt>Taxable value</dt>
        <dd>{m(t.taxable)}</dd>
        {mode === 'intra' && (
          <>
            <dt>CGST{rateLabel(halfRates)}</dt>
            <dd>{m(t.cgst)}</dd>
            <dt>SGST{rateLabel(halfRates)}</dt>
            <dd>{m(t.sgst)}</dd>
          </>
        )}
        {(mode === 'inter' || mode === 'export_igst') && (
          <>
            <dt>IGST{rateLabel(rates)}</dt>
            <dd>{m(t.igst)}</dd>
          </>
        )}
        {mode === 'export_none' && (
          <>
            <dt>Export of services — no GST</dt>
            <dd>{m(0)}</dd>
          </>
        )}
        {t.nonTaxable !== 0 && (
          <>
            <dt>Reimbursements (no GST)</dt>
            <dd>{m(t.nonTaxable)}</dd>
          </>
        )}
        {t.roundOff !== 0 && (
          <>
            <dt>Round off</dt>
            <dd>
              {t.roundOff > 0 ? '+' : '-'}
              {minorToDecimalString(Math.abs(t.roundOff), currency.minorDigits)}
            </dd>
          </>
        )}
        <dt className="grand">Total</dt>
        <dd className="grand">{m(t.total)}</dd>
        {doc.currency !== 'INR' && (
          <>
            {mode === 'export_igst' && (
              <>
                <dt className="inr">Taxable value in INR</dt>
                <dd className="inr">{formatMoney(t.taxableInr, inr)}</dd>
                <dt className="inr">IGST in INR</dt>
                <dd className="inr">{formatMoney(t.igstInr, inr)}</dd>
              </>
            )}
            <dt className="inr">Equivalent in INR @ {trimRate(doc.exchangeRate) || '—'}</dt>
            <dd className="inr">{doc.exchangeRate ? formatMoney(t.totalInr, inr) : '—'}</dd>
          </>
        )}
      </dl>
    </div>
  );
}

export function Words({ ctx }: { ctx: PaperContext }) {
  return (
    <div className="paper-words">
      <b>Amount in words:</b> {ctx.words}
    </div>
  );
}

/** Synchronous SVG QR (no async rendering, so the print route is deterministic). */
export function QrSvg({ text }: { text: string }) {
  const path = useMemo(() => {
    const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
    const size = qr.modules.size;
    let d = '';
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) if (qr.modules.get(x, y)) d += `M${x + 2} ${y + 2}h1v1h-1z`;
    return { d, size: size + 4 };
  }, [text]);
  return (
    <svg
      viewBox={`0 0 ${path.size} ${path.size}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label="UPI QR code"
    >
      <rect width="100%" height="100%" fill="white" />
      <path d={path.d} fill="black" />
    </svg>
  );
}

export function upiLink(upiId: string, payee: string, amountMinor: number, note: string) {
  const am = minorToDecimalString(amountMinor, 2);
  return `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(payee)}&am=${am}&cu=INR&tn=${encodeURIComponent(note)}`;
}

export function BankBlock({ doc, ctx }: { doc: PaperDoc; ctx: PaperContext }) {
  const editable = useEditable();
  const api = useEditApi();
  const b = ctx.bank;
  const showUpi = doc.currency === 'INR' && b?.upiId && ctx.totals.total > 0 && doc.docType !== 'credit_note';
  const canChoose = Boolean(editable && api && api.banks.length > 0);
  // Bank details are optional: nothing is printed unless an account is chosen for this document.
  if (!b && !canChoose) return <div />;
  return (
    <div className="paper-bank">
      <div>
        {(b || canChoose) && (
          <div className="paper-label">{b ? 'Bank details' : 'Bank details (optional — not printed)'}</div>
        )}
        {canChoose && api && (
          <PSelect
            value={doc.bankAccountId ?? ''}
            onChange={(v) => api.set('bankAccountId', v || null)}
            options={[...api.banks]
              .sort((a, z) => Number(z.currency === doc.currency) - Number(a.currency === doc.currency))
              .map((x) => ({
                value: x.id,
                label: `${x.label}${x.currency !== doc.currency && x.currency !== 'ANY' ? ` (${x.currency})` : ''}`,
              }))}
            placeholder="None — don't print bank details"
            aria-label="Bank account"
            tabIndex={-1}
            dataField="bankAccount"
            className="paper-line-sub"
          />
        )}
        {b && (
          <dl className="paper-bank-grid">
            <dt>Account name</dt>
            <dd>{b.accountName}</dd>
            <dt>Bank</dt>
            <dd>{[b.bankName, b.branch].filter(Boolean).join(', ')}</dd>
            <dt>Account no.</dt>
            <dd>{b.accountNumber}</dd>
            {b.ifsc && (
              <>
                <dt>IFSC</dt>
                <dd>{b.ifsc}</dd>
              </>
            )}
            {b.swift && (
              <>
                <dt>SWIFT / BIC</dt>
                <dd>{b.swift}</dd>
              </>
            )}
            {b.iban && (
              <>
                <dt>IBAN</dt>
                <dd>{b.iban}</dd>
              </>
            )}
          </dl>
        )}
      </div>
      <div>
        {showUpi && (
          <div className="paper-upi">
            <QrSvg
              text={upiLink(
                b!.upiId!,
                ctx.company.tradeName || ctx.company.legalName,
                ctx.totals.total,
                doc.number ?? 'Invoice',
              )}
            />
            <div>
              <div className="paper-label">Pay by UPI</div>
              <div>Scan to pay {formatMoney(ctx.totals.total, ctx.currency)}</div>
              <div className="paper-line-sub">{b!.upiId}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function NotesBlock({ doc }: { doc: PaperDoc }) {
  const editable = useEditable();
  const api = useEditApi();
  const set = editable && api ? api.set : undefined;
  if (!set && !doc.notes && !doc.terms) return <div />;
  return (
    <div className="paper-bank">
      <div>
        {(set || doc.notes) && <div className="paper-label">Notes</div>}
        <PArea
          value={doc.notes}
          onChange={set && ((v) => set('notes', v))}
          placeholder="Notes for the client…"
          className="paper-notes"
          tabIndex={-1}
          aria-label="Notes"
        />
      </div>
      <div>
        {(set || doc.terms) && <div className="paper-label">Terms</div>}
        <PArea
          value={doc.terms}
          onChange={set && ((v) => set('terms', v))}
          placeholder="Payment terms…"
          className="paper-notes"
          tabIndex={-1}
          aria-label="Terms"
        />
      </div>
    </div>
  );
}

export function SignBlock({ ctx }: { ctx: PaperContext }) {
  return (
    <div className="paper-sign">
      <div>
        <div>For {ctx.company.tradeName || ctx.company.legalName}</div>
        {ctx.signatureUrl ? <img src={ctx.signatureUrl} alt="" /> : <div className="space" />}
        <div style={{ borderTop: '0.2mm solid var(--line)', paddingTop: '1mm' }}>Authorised Signatory</div>
      </div>
    </div>
  );
}

export function Footer({ page, pages }: { page: number; pages: number }) {
  return (
    <div className="paper-footer">
      <span>This is a computer-generated document.</span>
      <span>
        Page {page} of {pages}
      </span>
    </div>
  );
}
