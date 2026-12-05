import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { formatMoney, KNOWN_CURRENCIES, PAYMENT_MODE_LABELS } from '@billing/shared';
import { api } from '@/lib/api';
import { errorText } from '@/lib/form';
import { downloadBlob, fmtDate } from '@/lib/utils';
import type { PaymentDetail } from '@/lib/types';
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  PageHeader,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Field, Select } from '@/components/ui/input';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { MoneyInput } from '@/components/MoneyInput';

type OpenInvoice = { id: string; number: string | null; currency: string; outstandingMinor: number };

export default function PaymentDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ['payment', id],
    queryFn: () => api.get<PaymentDetail>(`/api/payments/${id}`),
  });
  const p = data?.payment;
  const open = useQuery({
    queryKey: ['open-invoices', p?.clientId],
    queryFn: () => api.get<OpenInvoice[]>(`/api/documents/open?clientId=${p!.clientId}`),
    enabled: Boolean(p && data!.unappliedMinor > 0),
  });
  const [applyTo, setApplyTo] = useState('');
  const [applyAmount, setApplyAmount] = useState<number | null>(null);
  if (!data || !p) return null;
  const cur = KNOWN_CURRENCIES[p.currency] ?? { code: p.currency, symbol: p.currency + ' ', minorDigits: 2 };
  const m = (v: number) => formatMoney(v, cur);
  const inr = (v: number) => formatMoney(v, KNOWN_CURRENCIES.INR!);

  const download = async () => {
    try {
      downloadBlob(
        await api.blob(`/api/payments/${id}/pdf`),
        `${(p.receiptNumber ?? 'receipt').replace(/\//g, '-')}.pdf`,
      );
    } catch (err) {
      toast.error(errorText(err));
    }
  };
  const remove = async () => {
    if (!confirm(`Delete payment ${p.receiptNumber}? Invoice statuses will be recalculated.`)) return;
    try {
      await api.del(`/api/payments/${id}`);
      await qc.invalidateQueries({ queryKey: ['payments'] });
      await qc.invalidateQueries({ queryKey: ['documents'] });
      navigate('/payments');
    } catch (err) {
      toast.error(errorText(err));
    }
  };
  const apply = async () => {
    try {
      await api.post(`/api/payments/${id}/apply`, { documentId: applyTo, amountMinor: applyAmount ?? 0 });
      await qc.invalidateQueries({ queryKey: ['payment', id] });
      await qc.invalidateQueries({ queryKey: ['open-invoices'] });
      await qc.invalidateQueries({ queryKey: ['documents'] });
      setApplyTo('');
      setApplyAmount(null);
      toast.success('Advance applied');
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            {p.receiptNumber} {p.isAdvance && <Badge tone="violet">advance</Badge>}
          </span>
        }
        description={
          <>
            <Link to={`/clients/${p.clientId}`} className="hover:underline">
              {data.clientName}
            </Link>{' '}
            · {fmtDate(p.receivedDate)} · {PAYMENT_MODE_LABELS[p.mode]}
          </>
        }
        actions={
          <>
            <Button variant="outline" onClick={download}>
              <Download /> Receipt PDF
            </Button>
            <Button variant="outline" asChild>
              <Link to={`/payments/${id}/edit`}>
                <Pencil /> Edit
              </Link>
            </Button>
            <Button variant="ghost" className="text-red-600" onClick={remove}>
              <Trash2 /> Delete
            </Button>
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Receipt</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[9rem_1fr] gap-y-2 text-sm">
              <dt className="text-slate-500">Amount</dt>
              <dd className="font-semibold tabular-nums">{m(p.amountMinor)}</dd>
              {p.currency !== 'INR' && (
                <>
                  <dt className="text-slate-500">Bank charges</dt>
                  <dd className="tabular-nums">{m(p.bankChargesMinor)}</dd>
                  <dt className="text-slate-500">INR credited</dt>
                  <dd className="tabular-nums">
                    {p.inrCreditedMinor !== null ? inr(p.inrCreditedMinor) : '—'}
                  </dd>
                  <dt className="text-slate-500">Realised rate</dt>
                  <dd className="tabular-nums">
                    {data.realisedRate ? `₹${Number(data.realisedRate).toFixed(4)}` : '—'}
                  </dd>
                  <dt className="text-slate-500">FIRC / e-BRC</dt>
                  <dd>{p.fircRef}</dd>
                </>
              )}
              <dt className="text-slate-500">Reference</dt>
              <dd>{p.reference}</dd>
              <dt className="text-slate-500">Unapplied</dt>
              <dd className="tabular-nums">{m(data.unappliedMinor)}</dd>
              <dt className="text-slate-500">Notes</dt>
              <dd className="whitespace-pre-line">{p.notes}</dd>
            </dl>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Allocations</CardTitle>
          </CardHeader>
          <Table>
            <THead>
              <tr>
                <TH>Invoice</TH>
                <TH>Date</TH>
                <TH className="text-right">Amount</TH>
                <TH className="text-right">TDS</TH>
                {p.currency !== 'INR' && <TH className="text-right">FX gain/loss (₹)</TH>}
              </tr>
            </THead>
            <TBody>
              {data.allocations.map((a) => (
                <TR key={a.id}>
                  <TD>
                    <Link className="font-medium hover:underline" to={`/documents/${a.documentId}`}>
                      {a.number}
                    </Link>
                    {a.isAdvanceApplication && (
                      <Badge tone="violet" className="ml-2">
                        advance applied
                      </Badge>
                    )}
                  </TD>
                  <TD>{fmtDate(a.issueDate)}</TD>
                  <TD className="text-right tabular-nums">{m(a.amountMinor)}</TD>
                  <TD className="text-right tabular-nums">{a.tdsMinor ? m(a.tdsMinor) : ''}</TD>
                  {p.currency !== 'INR' && (
                    <TD
                      className={`text-right tabular-nums ${a.fxGainLossInrMinor < 0 ? 'text-red-600' : 'text-emerald-700'}`}
                    >
                      {inr(a.fxGainLossInrMinor)}
                    </TD>
                  )}
                </TR>
              ))}
            </TBody>
          </Table>
          {data.allocations.length === 0 && <EmptyState>Not allocated yet.</EmptyState>}
          {data.unappliedMinor > 0 && (
            <div className="flex flex-wrap items-end gap-2 border-t border-slate-100 px-5 py-3">
              <Field label="Apply advance to" className="w-56">
                <Select value={applyTo} onChange={(e) => setApplyTo(e.target.value)}>
                  <option value="">Choose an invoice…</option>
                  {open.data
                    ?.filter((d) => d.currency === p.currency)
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.number} · {m(d.outstandingMinor)} due
                      </option>
                    ))}
                </Select>
              </Field>
              <Field label="Amount" className="w-40">
                <MoneyInput
                  value={applyAmount}
                  onChange={setApplyAmount}
                  symbol={cur.symbol}
                  aria-label="Amount to apply"
                />
              </Field>
              <Button onClick={apply} disabled={!applyTo || !applyAmount}>
                Apply
              </Button>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
