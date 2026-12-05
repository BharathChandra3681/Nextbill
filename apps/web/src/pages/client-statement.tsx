import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { formatMoney, KNOWN_CURRENCIES } from '@billing/shared';
import { api, qs } from '@/lib/api';
import { errorText } from '@/lib/form';
import { downloadBlob, fmtDate } from '@/lib/utils';
import type { Client } from '@/lib/types';
import { Card, CardContent, EmptyState } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { DateRange, presetRange } from '@/components/DateRange';
import type { StatementData } from '@/print/StatementPrint';

export function StatementTab({ client }: { client: Client }) {
  const [range, setRange] = useState(presetRange('this-fy'));
  const q = qs(range);
  const { data } = useQuery({
    queryKey: ['statement', client.id, q],
    queryFn: () => api.get<StatementData['statement']>(`/api/clients/${client.id}/statement${q}`),
  });
  const download = async (format: 'pdf' | 'csv' | 'xlsx') => {
    try {
      const blob = await api.blob(`/api/clients/${client.id}/statement${qs({ ...range, format })}`);
      downloadBlob(
        blob,
        `Statement_${client.displayName.replace(/[^\w-]+/g, '_')}_${range.from}_${range.to}.${format}`,
      );
    } catch (err) {
      toast.error(errorText(err));
    }
  };
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        <DateRange from={range.from} to={range.to} onChange={setRange} />
        <div className="flex-1" />
        <Button size="sm" onClick={() => download('pdf')}>
          <FileText /> PDF
        </Button>
        <Button size="sm" variant="outline" onClick={() => download('csv')}>
          <Download /> CSV
        </Button>
        <Button size="sm" variant="outline" onClick={() => download('xlsx')}>
          <FileSpreadsheet /> Excel
        </Button>
      </div>
      {data?.currencies.length === 0 && <EmptyState>No transactions for this client.</EmptyState>}
      {data?.currencies.map((c) => {
        const cur = KNOWN_CURRENCIES[c.currency] ?? {
          code: c.currency,
          symbol: c.currency + ' ',
          minorDigits: 2,
        };
        const m = (v: number) => formatMoney(v, cur);
        return (
          <CardContent key={c.currency} className="space-y-2">
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <div>
                <div className="text-xs text-slate-500">Opening ({c.currency})</div>
                <div className="font-semibold tabular-nums">{m(c.opening)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Billed</div>
                <div className="font-semibold tabular-nums">{m(c.billed)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Received</div>
                <div className="font-semibold tabular-nums">{m(c.received)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Closing</div>
                <div className="font-semibold text-brand-700 tabular-nums">{m(c.closing)}</div>
              </div>
            </div>
            <Table>
              <THead>
                <tr>
                  <TH>Date</TH>
                  <TH>Entry</TH>
                  <TH>Reference</TH>
                  <TH className="text-right">Billed</TH>
                  <TH className="text-right">Received</TH>
                  <TH className="text-right">Balance</TH>
                </tr>
              </THead>
              <TBody>
                {c.entries.map((e, i) => (
                  <TR key={i}>
                    <TD>{fmtDate(e.date)}</TD>
                    <TD>{e.kind}</TD>
                    <TD>{e.reference}</TD>
                    <TD className="text-right tabular-nums">{e.debit ? m(e.debit) : ''}</TD>
                    <TD className="text-right tabular-nums">{e.credit ? m(e.credit) : ''}</TD>
                    <TD className="text-right tabular-nums">{m(e.balance)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </CardContent>
        );
      })}
    </Card>
  );
}
