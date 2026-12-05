import { Link, useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Copy, Download, Mail, MoreHorizontal, Plus } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { toast } from 'sonner';
import { DOC_LABELS, minorToDecimalString, parseMoney } from '@billing/shared';
import { api } from '@/lib/api';
import { downloadCsv, useListState, type Paged } from '@/lib/list';
import { fmt } from '@/lib/money';
import { errorText } from '@/lib/form';
import { useCurrencies } from '@/lib/queries';
import { fmtDate } from '@/lib/utils';
import { Card, EmptyState, PageHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Checkbox, Input, Select } from '@/components/ui/input';
import { Pagination, SortTH, Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { TabBar } from '@/components/ui/tabs';
import { ListToolbar } from '@/components/ListToolbar';
import { StatusChips } from '@/components/StatusChips';
import { downloadPdf } from './editor/IssuedActions';
import { EmailDialog } from '@/components/EmailDialog';

export type DocRow = {
  id: string;
  docType: 'invoice' | 'quotation' | 'proforma' | 'credit_note';
  number: string | null;
  status: 'draft' | 'issued' | 'cancelled';
  paymentStatus: string;
  issueDate: string | null;
  dueDate: string | null;
  currency: string;
  totalMinor: number;
  totalInrMinor: number;
  clientName: string | null;
  projectName: string | null;
  overdue: boolean;
  outstandingMinor: number | null;
  recurringScheduleId: string | null;
};

type ListResponse = Paged<DocRow> & { counts: Record<string, number> };
type Tab = 'invoice' | 'quotation' | 'proforma' | 'credit_note' | 'drafts';

export default function DocumentsPage() {
  const list = useListState({ tab: 'invoice' });
  const navigate = useNavigate();
  const qc = useQueryClient();
  const currencies = useCurrencies();
  const clients = useQuery({
    queryKey: ['clients', 'lookup'],
    queryFn: () => api.get<Array<{ id: string; displayName: string }>>('/api/clients/lookup'),
  });
  const { data } = useQuery({
    queryKey: ['documents', list.query],
    queryFn: () => api.get<ListResponse>(`/api/documents${list.query}`),
  });
  const tab = (list.params.tab ?? 'invoice') as Tab;
  const p = list.params;
  const [emailFor, setEmailFor] = useState<string | null>(null);

  const duplicate = async (id: string) => {
    try {
      const r = await api.post<{ id: string }>(`/api/documents/${id}/duplicate`);
      await qc.invalidateQueries({ queryKey: ['documents'] });
      navigate(`/documents/${r.id}`);
    } catch (err) {
      toast.error(errorText(err));
    }
  };
  const newType = tab === 'drafts' ? 'invoice' : tab;

  return (
    <>
      <PageHeader
        title="Bills"
        description="Every document ever made, newest first."
        actions={
          <Button asChild>
            <Link to={`/documents/new?type=${newType}`}>
              <Plus /> New {DOC_LABELS[newType].toLowerCase()}
            </Link>
          </Button>
        }
      />
      <TabBar
        className="mb-3"
        value={tab}
        onChange={(t) => list.set({ tab: t })}
        tabs={[
          { value: 'invoice', label: 'Invoices', count: data?.counts.invoice },
          { value: 'quotation', label: 'Quotations', count: data?.counts.quotation },
          { value: 'proforma', label: 'Proformas', count: data?.counts.proforma },
          { value: 'credit_note', label: 'Credit notes', count: data?.counts.credit_note },
          { value: 'drafts', label: 'Drafts', count: data?.counts.drafts },
        ]}
      />
      <Card>
        <ListToolbar
          q={p.q}
          onSearch={(q) => list.set({ q })}
          placeholder="Number, client, PO…"
          onExport={() => downloadCsv('/api/documents', p, 'bills.csv')}
        >
          <Select
            className="w-40"
            value={p.clientId ?? ''}
            onChange={(e) => list.set({ clientId: e.target.value })}
            aria-label="Client"
          >
            <option value="">All clients</option>
            {clients.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.displayName}
              </option>
            ))}
          </Select>
          {tab !== 'drafts' && (
            <Select
              className="w-32"
              value={p.status ?? ''}
              onChange={(e) => list.set({ status: e.target.value })}
              aria-label="Status"
            >
              <option value="">Any status</option>
              <option value="issued">Issued</option>
              <option value="cancelled">Cancelled</option>
            </Select>
          )}
          {tab === 'invoice' && (
            <Select
              className="w-36"
              value={p.paymentStatus ?? ''}
              onChange={(e) => list.set({ paymentStatus: e.target.value })}
              aria-label="Payment status"
            >
              <option value="">Any payment</option>
              <option value="unpaid">Unpaid</option>
              <option value="partial">Partial</option>
              <option value="paid">Paid</option>
            </Select>
          )}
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
          <Input
            className="w-24"
            inputMode="decimal"
            placeholder="Min"
            defaultValue={p.min ? minorToDecimalString(Number(p.min)) : ''}
            onBlur={(e) => list.set({ min: String(parseMoney(e.target.value) ?? '') })}
            aria-label="Minimum amount"
          />
          <Input
            className="w-24"
            inputMode="decimal"
            placeholder="Max"
            defaultValue={p.max ? minorToDecimalString(Number(p.max)) : ''}
            onBlur={(e) => list.set({ max: String(parseMoney(e.target.value) ?? '') })}
            aria-label="Maximum amount"
          />
          {tab === 'invoice' && (
            <Checkbox
              checked={p.overdue === 'true'}
              onChange={(e) => list.set({ overdue: e.target.checked ? 'true' : '' })}
              label="Overdue only"
            />
          )}
        </ListToolbar>
        <Table>
          <THead>
            <tr>
              <SortTH label="Number" field="number" {...list} />
              <SortTH label="Date" field="date" {...list} />
              <SortTH label="Client" field="client" {...list} />
              <TH>Project</TH>
              <SortTH label="¤" field="currency" {...list} />
              <SortTH label="Total" field="total" {...list} className="text-right" />
              <TH className="text-right">Outstanding</TH>
              <TH>Status</TH>
              <TH />
            </tr>
          </THead>
          <TBody>
            {data?.items.map((d) => (
              <TR key={d.id} className="cursor-pointer" onClick={() => navigate(`/documents/${d.id}`)}>
                <TD className="font-medium whitespace-nowrap">
                  <Link
                    to={`/documents/${d.id}`}
                    onClick={(e) => e.stopPropagation()}
                    className="hover:underline"
                  >
                    {d.number ?? (
                      <span className="text-slate-400">Draft {DOC_LABELS[d.docType].toLowerCase()}</span>
                    )}
                  </Link>
                </TD>
                <TD className="whitespace-nowrap">{fmtDate(d.issueDate)}</TD>
                <TD>{d.clientName ?? <span className="text-slate-400">—</span>}</TD>
                <TD className="text-slate-500">{d.projectName}</TD>
                <TD>{d.currency}</TD>
                <TD className="text-right tabular-nums">{fmt(d.totalMinor, d.currency)}</TD>
                <TD className="text-right tabular-nums">
                  {d.outstandingMinor !== null ? fmt(d.outstandingMinor, d.currency) : ''}
                </TD>
                <TD>
                  <StatusChips
                    status={d.status}
                    paymentStatus={d.paymentStatus}
                    overdue={d.overdue}
                    docType={d.docType}
                  />
                </TD>
                <TD className="text-right" onClick={(e) => e.stopPropagation()}>
                  <DropdownMenu.Root>
                    <DropdownMenu.Trigger asChild>
                      <Button size="icon" variant="ghost" aria-label="Row actions">
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Portal>
                      <DropdownMenu.Content
                        align="end"
                        className="z-50 min-w-40 rounded-md border border-slate-200 bg-white p-1 text-sm shadow-lg"
                      >
                        <DropdownMenu.Item
                          className="cursor-pointer rounded px-2 py-1.5 outline-none data-highlighted:bg-slate-100"
                          onSelect={() => navigate(`/documents/${d.id}`)}
                        >
                          Open
                        </DropdownMenu.Item>
                        <DropdownMenu.Item
                          className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 outline-none data-highlighted:bg-slate-100"
                          onSelect={() => void downloadPdf(d.id).catch((err) => toast.error(errorText(err)))}
                        >
                          <Download className="size-3.5" /> Download PDF
                        </DropdownMenu.Item>
                        {d.status === 'issued' && (
                          <DropdownMenu.Item
                            className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 outline-none data-highlighted:bg-slate-100"
                            onSelect={() => setEmailFor(d.id)}
                          >
                            <Mail className="size-3.5" /> Email
                          </DropdownMenu.Item>
                        )}
                        <DropdownMenu.Item
                          className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 outline-none data-highlighted:bg-slate-100"
                          onSelect={() => void duplicate(d.id)}
                        >
                          <Copy className="size-3.5" /> Duplicate
                        </DropdownMenu.Item>
                      </DropdownMenu.Content>
                    </DropdownMenu.Portal>
                  </DropdownMenu.Root>
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
        {data && data.items.length === 0 && <EmptyState>Nothing here yet.</EmptyState>}
        {data && (
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={list.onPage} />
        )}
      </Card>
      {emailFor && (
        <EmailDialog
          documentId={emailFor}
          kind="document"
          open
          onOpenChange={(o) => !o && setEmailFor(null)}
        />
      )}
    </>
  );
}
