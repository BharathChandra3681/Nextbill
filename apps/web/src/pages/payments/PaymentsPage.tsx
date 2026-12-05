import { Link, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { PAYMENT_MODE_LABELS } from '@billing/shared';
import { api } from '@/lib/api';
import { downloadCsv, useListState, type Paged } from '@/lib/list';
import { fmt } from '@/lib/money';
import { useCurrencies } from '@/lib/queries';
import { fmtDate } from '@/lib/utils';
import type { PaymentRecord } from '@/lib/types';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Pagination, SortTH, Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { ListToolbar } from '@/components/ListToolbar';

export default function PaymentsPage() {
  const list = useListState();
  const navigate = useNavigate();
  const currencies = useCurrencies();
  const { data } = useQuery({
    queryKey: ['payments', list.query],
    queryFn: () => api.get<Paged<PaymentRecord>>(`/api/payments${list.query}`),
  });
  const p = list.params;
  return (
    <>
      <PageHeader
        title="Payments"
        description="Receipts, allocations, TDS and foreign remittances."
        actions={
          <Button asChild>
            <Link to="/payments/new">
              <Plus /> Record payment
            </Link>
          </Button>
        }
      />
      <Card>
        <ListToolbar
          q={p.q}
          onSearch={(q) => list.set({ q })}
          placeholder="Receipt, reference, client…"
          onExport={() => downloadCsv('/api/payments', p, 'payments.csv')}
        >
          <Select
            className="w-24"
            value={p.currency ?? ''}
            onChange={(e) => list.set({ currency: e.target.value })}
            aria-label="Currency"
          >
            <option value="">Any ¤</option>
            {currencies.data?.map((c) => (
              <option key={c.code}>{c.code}</option>
            ))}
          </Select>
          <Select
            className="w-36"
            value={p.mode ?? ''}
            onChange={(e) => list.set({ mode: e.target.value })}
            aria-label="Mode"
          >
            <option value="">Any mode</option>
            {Object.entries(PAYMENT_MODE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
          <Input
            type="date"
            className="w-36"
            value={p.from ?? ''}
            onChange={(e) => list.set({ from: e.target.value })}
            aria-label="From date"
          />
          <Input
            type="date"
            className="w-36"
            value={p.to ?? ''}
            onChange={(e) => list.set({ to: e.target.value })}
            aria-label="To date"
          />
        </ListToolbar>
        <Table>
          <THead>
            <tr>
              <SortTH label="Receipt" field="number" {...list} />
              <SortTH label="Date" field="date" {...list} />
              <SortTH label="Client" field="client" {...list} />
              <TH>Mode</TH>
              <SortTH label="Amount" field="amount" {...list} className="text-right" />
              <TH className="text-right">INR credited</TH>
              <TH>Reference</TH>
            </tr>
          </THead>
          <TBody>
            {data?.items.map((x) => (
              <TR key={x.id} className="cursor-pointer" onClick={() => navigate(`/payments/${x.id}`)}>
                <TD className="font-medium">
                  <Link
                    to={`/payments/${x.id}`}
                    onClick={(e) => e.stopPropagation()}
                    className="hover:underline"
                  >
                    {x.receiptNumber}
                  </Link>
                  {x.isAdvance && (
                    <Badge tone="violet" className="ml-2">
                      advance
                    </Badge>
                  )}
                </TD>
                <TD>{fmtDate(x.receivedDate)}</TD>
                <TD>{x.clientName}</TD>
                <TD>{PAYMENT_MODE_LABELS[x.mode]}</TD>
                <TD className="text-right tabular-nums">{fmt(x.amountMinor, x.currency)}</TD>
                <TD className="text-right tabular-nums">
                  {x.currency === 'INR' ? '' : fmt(x.inrCreditedMinor, 'INR')}
                </TD>
                <TD className="text-slate-500">{x.reference ?? x.fircRef}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
        {data && data.items.length === 0 && <EmptyState>No payments recorded yet.</EmptyState>}
        {data && (
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={list.onPage} />
        )}
      </Card>
    </>
  );
}
