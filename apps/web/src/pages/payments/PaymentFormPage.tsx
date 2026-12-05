import { useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Decimal,
  formatMoney,
  KNOWN_CURRENCIES,
  PAYMENT_MODE_LABELS,
  roundMinor,
  type PaymentMode,
} from '@billing/shared';
import { api, ApiError } from '@/lib/api';
import { errorText } from '@/lib/form';
import { useBankAccounts, useCurrencies } from '@/lib/queries';
import { fmtDate, todayIso } from '@/lib/utils';
import type { PaymentDetail } from '@/lib/types';
import { Card, CardContent, CardHeader, CardTitle, EmptyState, PageHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/input';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { MoneyInput } from '@/components/MoneyInput';

type OpenInvoice = {
  id: string;
  number: string | null;
  issueDate: string | null;
  dueDate: string | null;
  currency: string;
  totalMinor: number;
  exchangeRate: string | null;
  outstandingMinor: number;
};
type Alloc = { amountMinor: number; tdsMinor: number };

export default function PaymentFormPage() {
  const { id } = useParams();
  const existing = useQuery({
    queryKey: ['payment', id],
    queryFn: () => api.get<PaymentDetail>(`/api/payments/${id}`),
    enabled: Boolean(id),
  });
  if (id && !existing.data) return null;
  return <PaymentForm key={id ?? 'new'} existing={existing.data ?? null} />;
}

function PaymentForm({ existing }: { existing: PaymentDetail | null }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [sp] = useSearchParams();
  const currencies = useCurrencies();
  const banks = useBankAccounts();
  const clients = useQuery({
    queryKey: ['clients', 'lookup'],
    queryFn: () =>
      api.get<Array<{ id: string; displayName: string; defaultCurrency: string }>>('/api/clients/lookup'),
  });
  const ep = existing?.payment;
  const presetDoc = sp.get('documentId');

  const [clientId, setClientId] = useState(ep?.clientId ?? sp.get('clientId') ?? '');
  const [currency, setCurrency] = useState(ep?.currency ?? '');
  const [receivedDate, setReceivedDate] = useState(ep?.receivedDate ?? todayIso());
  const [mode, setMode] = useState<PaymentMode>(ep?.mode ?? 'bank_transfer');
  const [amount, setAmount] = useState<number | null>(ep?.amountMinor ?? null);
  const [bankCharges, setBankCharges] = useState<number | null>(ep?.bankChargesMinor ?? 0);
  const [inrCredited, setInrCredited] = useState<number | null>(ep?.inrCreditedMinor ?? null);
  const [reference, setReference] = useState(ep?.reference ?? '');
  const [fircRef, setFircRef] = useState(ep?.fircRef ?? '');
  const [bankAccountId, setBankAccountId] = useState(ep?.bankAccountId ?? '');
  const [isAdvance, setIsAdvance] = useState(ep?.isAdvance ?? false);
  const [notes, setNotes] = useState(ep?.notes ?? '');
  const [allocs, setAllocs] = useState<Record<string, Alloc>>(() =>
    Object.fromEntries(
      (existing?.allocations ?? [])
        .filter((a) => !a.isAdvanceApplication)
        .map((a) => [a.documentId, { amountMinor: a.amountMinor, tdsMinor: a.tdsMinor }]),
    ),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const open = useQuery({
    queryKey: ['open-invoices', clientId],
    queryFn: () => api.get<OpenInvoice[]>(`/api/documents/open?clientId=${clientId}`),
    enabled: Boolean(clientId),
  });

  // Effective currency: chosen, else the preset invoice's, else the client's default.
  const client = clients.data?.find((c) => c.id === clientId);
  const presetInvoice = open.data?.find((d) => d.id === presetDoc);
  const cur = currency || presetInvoice?.currency || client?.defaultCurrency || 'INR';
  const curInfo = KNOWN_CURRENCIES[cur] ?? { code: cur, symbol: cur + ' ', minorDigits: 2 };
  const isInr = cur === 'INR';

  // Invoices that can take this payment: open ones plus those already allocated by this payment.
  const rows: OpenInvoice[] = useMemo(() => {
    const list = (open.data ?? []).filter((d) => d.currency === cur).map((d) => ({ ...d }));
    for (const a of existing?.allocations ?? []) {
      if (a.isAdvanceApplication) continue;
      const found = list.find((d) => d.id === a.documentId);
      if (found) found.outstandingMinor += a.amountMinor + a.tdsMinor;
      else
        list.push({
          id: a.documentId,
          number: a.number,
          issueDate: a.issueDate,
          dueDate: null,
          currency: cur,
          totalMinor: a.totalMinor,
          exchangeRate: a.exchangeRate,
          outstandingMinor: a.amountMinor + a.tdsMinor,
        });
    }
    return list;
  }, [open.data, existing, cur]);

  // Preselect the invoice we came from (Record payment on an invoice) once its data arrives.
  const [presetApplied, setPresetApplied] = useState(false);
  if (!presetApplied && presetInvoice && !existing) {
    setPresetApplied(true);
    setAllocs({ [presetInvoice.id]: { amountMinor: presetInvoice.outstandingMinor, tdsMinor: 0 } });
    setAmount(presetInvoice.outstandingMinor);
  }

  const allocated = Object.values(allocs).reduce((s, a) => s + a.amountMinor, 0);
  const tds = Object.values(allocs).reduce((s, a) => s + a.tdsMinor, 0);
  const unallocated = (amount ?? 0) - allocated;
  const net = (amount ?? 0) - (bankCharges ?? 0);
  const realised = !isInr && inrCredited && net > 0 ? new Decimal(inrCredited).div(net) : null;
  const fxFor = (inv: OpenInvoice) => {
    const a = allocs[inv.id];
    if (!realised || !a || !inv.exchangeRate) return null;
    return roundMinor(new Decimal(a.amountMinor).mul(realised.minus(inv.exchangeRate)));
  };

  const autoAllocate = () => {
    let left = amount ?? 0;
    const next: Record<string, Alloc> = {};
    for (const inv of [...rows].sort((a, b) => (a.issueDate ?? '').localeCompare(b.issueDate ?? ''))) {
      const tdsHere = allocs[inv.id]?.tdsMinor ?? 0;
      const take = Math.max(0, Math.min(left, inv.outstandingMinor - tdsHere));
      if (take > 0 || tdsHere > 0) next[inv.id] = { amountMinor: take, tdsMinor: tdsHere };
      left -= take;
    }
    setAllocs(next);
  };

  const setAlloc = (docId: string, patch: Partial<Alloc>) =>
    setAllocs((prev) => {
      const nextA = { ...(prev[docId] ?? { amountMinor: 0, tdsMinor: 0 }), ...patch };
      return { ...prev, [docId]: nextA };
    });

  const save = async () => {
    setSaving(true);
    setErrors({});
    const body = {
      clientId,
      receivedDate,
      currency: cur,
      amountMinor: amount ?? 0,
      bankChargesMinor: isInr ? 0 : (bankCharges ?? 0),
      inrCreditedMinor: isInr ? null : inrCredited,
      mode,
      reference,
      fircRef: isInr ? '' : fircRef,
      bankAccountId: bankAccountId || null,
      isAdvance,
      notes,
      allocations: Object.entries(allocs)
        .filter(([, a]) => a.amountMinor > 0 || a.tdsMinor > 0)
        .map(([documentId, a]) => ({ documentId, ...a })),
    };
    try {
      const r = existing
        ? await api.put<PaymentDetail>(`/api/payments/${existing.payment.id}`, body)
        : await api.post<PaymentDetail>('/api/payments', body);
      await qc.invalidateQueries({ queryKey: ['payments'] });
      await qc.invalidateQueries({ queryKey: ['documents'] });
      await qc.invalidateQueries({ queryKey: ['document'] });
      await qc.invalidateQueries({ queryKey: ['payment', r.payment.id] });
      toast.success(`Saved ${r.payment.receiptNumber}`);
      navigate(`/payments/${r.payment.id}`);
    } catch (err) {
      if (err instanceof ApiError && err.fields) setErrors(err.fields);
      toast.error(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const m = (v: number) => formatMoney(v, curInfo);

  return (
    <>
      <PageHeader title={existing ? `Edit ${existing.payment.receiptNumber}` : 'Record payment'} />
      <div className="grid gap-4 xl:grid-cols-[22rem_1fr]">
        <Card>
          <CardContent className="space-y-3">
            <Field label="Client" error={errors.clientId}>
              <Select
                value={clientId}
                onChange={(e) => {
                  setClientId(e.target.value);
                  setAllocs({});
                  setCurrency('');
                }}
                disabled={Boolean(existing)}
              >
                <option value="">Choose a client…</option>
                {clients.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.displayName}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Received on" error={errors.receivedDate}>
                <Input type="date" value={receivedDate} onChange={(e) => setReceivedDate(e.target.value)} />
              </Field>
              <Field label="Currency">
                <Select
                  value={cur}
                  onChange={(e) => {
                    setCurrency(e.target.value);
                    setAllocs({});
                  }}
                >
                  {currencies.data?.map((c) => (
                    <option key={c.code}>{c.code}</option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field
              label={isInr ? 'Amount received' : `Amount received (${cur}, before bank charges)`}
              error={errors.amountMinor}
            >
              <MoneyInput
                value={amount}
                onChange={setAmount}
                symbol={curInfo.symbol}
                aria-label="Amount received"
              />
            </Field>
            {!isInr && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={`Bank charges (${cur})`} error={errors.bankChargesMinor}>
                    <MoneyInput
                      value={bankCharges}
                      onChange={setBankCharges}
                      symbol={curInfo.symbol}
                      aria-label="Bank charges"
                    />
                  </Field>
                  <Field label="INR credited" error={errors.inrCreditedMinor}>
                    <MoneyInput
                      value={inrCredited}
                      onChange={setInrCredited}
                      symbol="₹"
                      aria-label="INR credited"
                    />
                  </Field>
                </div>
                {realised && (
                  <p className="text-xs text-slate-600">
                    Realised rate: <b>₹{realised.toDecimalPlaces(4).toString()}</b> per {cur} (INR credited ÷
                    (amount − charges))
                  </p>
                )}
                <Field label="FIRC / e-BRC reference">
                  <Input value={fircRef} onChange={(e) => setFircRef(e.target.value)} />
                </Field>
              </>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Mode">
                <Select value={mode} onChange={(e) => setMode(e.target.value as PaymentMode)}>
                  {Object.entries(PAYMENT_MODE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Reference (UTR, cheque no.)">
                <Input value={reference} onChange={(e) => setReference(e.target.value)} />
              </Field>
            </div>
            <Field label="Into bank account">
              <Select value={bankAccountId} onChange={(e) => setBankAccountId(e.target.value)}>
                <option value="">—</option>
                {banks.data
                  ?.filter((b) => b.isActive)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label}
                    </option>
                  ))}
              </Select>
            </Field>
            <Checkbox
              checked={isAdvance}
              onChange={(e) => setIsAdvance(e.target.checked)}
              label="Advance (keep the unallocated part to apply later)"
            />
            <Field label="Notes">
              <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Allocate to open invoices</CardTitle>
            <Button
              size="sm"
              variant="outline"
              onClick={autoAllocate}
              disabled={!amount || rows.length === 0}
            >
              Auto-allocate (oldest first)
            </Button>
          </CardHeader>
          {!clientId ? (
            <EmptyState>Choose a client to see their open invoices.</EmptyState>
          ) : rows.length === 0 ? (
            <EmptyState>No open {cur} invoices. You can still record this as an advance.</EmptyState>
          ) : (
            <Table>
              <THead>
                <tr>
                  <TH>Invoice</TH>
                  <TH>Date</TH>
                  <TH className="text-right">Total</TH>
                  <TH className="text-right">Outstanding</TH>
                  <TH className="w-36 text-right">Amount</TH>
                  {isInr && <TH className="w-32 text-right">TDS</TH>}
                  {!isInr && <TH className="text-right">FX gain/loss</TH>}
                </tr>
              </THead>
              <TBody>
                {rows.map((inv) => {
                  const fx = fxFor(inv);
                  return (
                    <TR key={inv.id}>
                      <TD className="font-medium">{inv.number}</TD>
                      <TD>{fmtDate(inv.issueDate)}</TD>
                      <TD className="text-right tabular-nums">{m(inv.totalMinor)}</TD>
                      <TD className="text-right tabular-nums">{m(inv.outstandingMinor)}</TD>
                      <TD>
                        <MoneyInput
                          value={allocs[inv.id]?.amountMinor ?? null}
                          onChange={(v) => setAlloc(inv.id, { amountMinor: v ?? 0 })}
                          aria-label={`Allocate to ${inv.number}`}
                          className="h-8"
                        />
                      </TD>
                      {isInr && (
                        <TD>
                          <MoneyInput
                            value={allocs[inv.id]?.tdsMinor ?? null}
                            onChange={(v) => setAlloc(inv.id, { tdsMinor: v ?? 0 })}
                            aria-label={`TDS on ${inv.number}`}
                            className="h-8"
                          />
                        </TD>
                      )}
                      {!isInr && (
                        <TD
                          className={`text-right tabular-nums ${fx && fx < 0 ? 'text-red-600' : 'text-emerald-700'}`}
                        >
                          {fx !== null ? formatMoney(fx, KNOWN_CURRENCIES.INR!) : ''}
                        </TD>
                      )}
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          )}
          <div className="flex flex-wrap items-center justify-end gap-x-6 gap-y-1 border-t border-slate-100 px-5 py-3 text-sm">
            <span>
              Allocated <b className="tabular-nums">{m(allocated)}</b>
            </span>
            {tds > 0 && (
              <span>
                TDS <b className="tabular-nums">{m(tds)}</b>
              </span>
            )}
            <span
              className={
                unallocated < 0 ? 'text-red-600' : unallocated > 0 && !isAdvance ? 'text-amber-700' : ''
              }
            >
              Unallocated <b className="tabular-nums">{m(unallocated)}</b>
            </span>
          </div>
          {errors.allocations && <p className="px-5 pb-2 text-sm text-red-600">{errors.allocations}</p>}
          {unallocated > 0 && !isAdvance && (
            <p className="px-5 pb-2 text-xs text-amber-700">
              Allocate the rest, or tick "Advance" to keep it for later invoices.
            </p>
          )}
          <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3">
            <Button variant="outline" onClick={() => navigate(-1)}>
              Cancel
            </Button>
            <Button onClick={save} disabled={saving || !clientId}>
              {saving ? 'Saving…' : existing ? 'Save changes' : 'Record payment'}
            </Button>
          </div>
        </Card>
      </div>
    </>
  );
}
