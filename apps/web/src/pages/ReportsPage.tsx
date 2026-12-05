import { useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download, FileSpreadsheet } from 'lucide-react';
import { toast } from 'sonner';
import { formatMoney, KNOWN_CURRENCIES } from '@billing/shared';
import { api, qs } from '@/lib/api';
import { errorText } from '@/lib/form';
import { downloadBlob, fmtDate } from '@/lib/utils';
import { Card, CardContent, PageHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { TabBar } from '@/components/ui/tabs';
import { DateRange, presetRange } from '@/components/DateRange';

type Column = { key: string; label: string; type?: 'text' | 'date' | 'money' | 'inr' | 'number' };
type Report = {
  key: string;
  title: string;
  columns: Column[];
  rows: Array<Record<string, unknown>>;
  totals?: Record<string, unknown> | null;
  note?: string;
  chart?: { data: Array<{ label: string; value: number }> } | null;
};
type Gstr1 = { sheets: Array<{ name: string; columns: string[]; rows: Array<Array<string | number>> }> };

const REPORTS = [
  { key: 'sales-register', label: 'Sales register', use: 'Monthly review, CA' },
  { key: 'gst-summary', label: 'GST summary', use: 'GSTR-1 / GSTR-3B preparation' },
  { key: 'gstr1', label: 'GSTR-1 export', use: 'Handing to the CA or uploading' },
  { key: 'ageing', label: 'Outstanding & ageing', use: 'Following up payments' },
  { key: 'payments', label: 'Payments received', use: 'Bank reconciliation' },
  { key: 'tds', label: 'TDS receivable', use: 'Matching with Form 26AS' },
  { key: 'foreign', label: 'Foreign receivables', use: 'Tracking export payments' },
  { key: 'revenue', label: 'Revenue analysis', use: 'Business overview' },
] as const;

function cell(c: Column, row: Record<string, unknown>) {
  const v = row[c.key];
  if (v === null || v === undefined || v === '') return '';
  if (c.type === 'money')
    return formatMoney(Number(v), KNOWN_CURRENCIES[String(row.currency)] ?? KNOWN_CURRENCIES.INR!, {
      symbol: Boolean(row.currency),
    });
  if (c.type === 'inr') return formatMoney(Number(v), KNOWN_CURRENCIES.INR!);
  if (c.type === 'date') return fmtDate(String(v));
  return String(v);
}

export default function ReportsPage() {
  const [sp, setSp] = useSearchParams();
  const def = presetRange('this-month');
  const key = sp.get('report') ?? 'sales-register';
  const from = sp.get('from') ?? def.from;
  const to = sp.get('to') ?? def.to;
  const by = sp.get('by') ?? 'month';
  const set = (patch: Record<string, string>) =>
    setSp(
      (p) => {
        const n = new URLSearchParams(p);
        for (const [k, v] of Object.entries(patch)) n.set(k, v);
        return n;
      },
      { replace: true },
    );
  const query = qs({ from, to, by: key === 'revenue' ? by : undefined });
  const data = useQuery({
    queryKey: ['report', key, query],
    queryFn: () => api.get<Report | Gstr1>(`/api/reports/${key}${query}`),
  });
  const meta = REPORTS.find((r) => r.key === key)!;

  const download = async (format: 'csv' | 'xlsx') => {
    try {
      const blob = await api.blob(
        `/api/reports/${key}${qs({ from, to, by: key === 'revenue' ? by : undefined, format })}`,
      );
      downloadBlob(blob, key === 'gstr1' ? `GSTR1_${from}_${to}.xlsx` : `${key}_${from}_${to}.${format}`);
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  return (
    <>
      <PageHeader
        title="Reports"
        description="GST filing, collections and revenue. All INR figures use each document's stored INR value."
      />
      <TabBar
        className="mb-3"
        value={key}
        onChange={(k) => set({ report: k })}
        tabs={REPORTS.map((r) => ({ value: r.key, label: r.label }))}
      />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-3">
          <DateRange from={from} to={to} onChange={(r) => set(r)} />
          {key === 'revenue' && (
            <Select
              className="h-8 w-36"
              value={by}
              onChange={(e) => set({ by: e.target.value })}
              aria-label="Group by"
            >
              <option value="month">By month</option>
              <option value="client">By client</option>
              <option value="project">By project</option>
              <option value="service">By service</option>
            </Select>
          )}
          <div className="flex-1" />
          {key !== 'gstr1' && (
            <Button size="sm" variant="outline" onClick={() => download('csv')}>
              <Download /> CSV
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => download('xlsx')}>
            <FileSpreadsheet /> Excel
          </Button>
        </div>
        <CardContent className="space-y-3">
          <p className="text-xs text-slate-500">Used for: {meta.use}</p>
          {data.error && <p className="text-sm text-red-600">{data.error.message}</p>}
          {data.data && key === 'gstr1' && <Gstr1View data={data.data as Gstr1} />}
          {data.data && key !== 'gstr1' && <ReportView report={data.data as Report} />}
        </CardContent>
      </Card>
    </>
  );
}

function ReportView({ report }: { report: Report }) {
  return (
    <>
      {report.chart && report.chart.data.length > 0 && (
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={report.chart.data.map((d) => ({ ...d, rupees: d.value / 100 }))}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} />
              <YAxis
                tick={{ fontSize: 11 }}
                tickFormatter={(v: number) =>
                  v >= 100000
                    ? `${(v / 100000).toFixed(1)}L`
                    : v >= 1000
                      ? `${Math.round(v / 1000)}k`
                      : String(v)
                }
              />
              <Tooltip formatter={(v) => formatMoney(Math.round(Number(v) * 100), KNOWN_CURRENCIES.INR!)} />
              <Bar dataKey="rupees" name="Billed (INR)" fill="#4f46e5" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      <Table>
        <THead>
          <tr>
            {report.columns.map((c) => (
              <TH
                key={c.key}
                className={c.type === 'money' || c.type === 'inr' || c.type === 'number' ? 'text-right' : ''}
              >
                {c.label}
              </TH>
            ))}
          </tr>
        </THead>
        <TBody>
          {report.rows.map((row, i) => (
            <TR key={i}>
              {report.columns.map((c) => (
                <TD
                  key={c.key}
                  className={
                    c.type === 'money' || c.type === 'inr' || c.type === 'number'
                      ? 'text-right tabular-nums whitespace-nowrap'
                      : ''
                  }
                >
                  {cell(c, row)}
                </TD>
              ))}
            </TR>
          ))}
          {report.totals && (
            <TR className="bg-slate-50 font-semibold">
              {report.columns.map((c) => (
                <TD
                  key={c.key}
                  className={
                    c.type === 'money' || c.type === 'inr' || c.type === 'number'
                      ? 'text-right tabular-nums whitespace-nowrap'
                      : ''
                  }
                >
                  {c.type === 'money' ? '' : cell(c, report.totals!)}
                </TD>
              ))}
            </TR>
          )}
        </TBody>
      </Table>
      {report.rows.length === 0 && (
        <p className="py-6 text-center text-sm text-slate-500">Nothing in this period.</p>
      )}
      {report.note && <p className="text-xs text-slate-500">{report.note}</p>}
    </>
  );
}

function Gstr1View({ data }: { data: Gstr1 }) {
  return (
    <div className="space-y-4">
      <p className="rounded-md bg-amber-50 p-3 text-xs text-amber-800">
        Laid out like the GST offline tool's Excel template (sheets b2b, b2cl, b2cs, cdnr, cdnur, exp, hsn,
        docs). Check the column layout against the current template with your CA before relying on it. Amounts
        are in INR.
      </p>
      {data.sheets.map((s) => (
        <div key={s.name}>
          <h4 className="mb-1 text-sm font-semibold">
            {s.name} <span className="font-normal text-slate-500">({s.rows.length} rows)</span>
          </h4>
          {s.rows.length > 0 && (
            <Table className="text-xs">
              <THead>
                <tr>
                  {s.columns.map((c) => (
                    <TH key={c}>{c}</TH>
                  ))}
                </tr>
              </THead>
              <TBody>
                {s.rows.map((r, i) => (
                  <TR key={i}>
                    {r.map((v, j) => (
                      <TD key={j} className="whitespace-nowrap">
                        {String(v)}
                      </TD>
                    ))}
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </div>
      ))}
    </div>
  );
}
