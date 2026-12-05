import type { ComponentType } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { DOC_LABELS, PAYMENT_MODE_LABELS } from '@billing/shared';
import { api } from '@/lib/api';
import type { Paged } from '@/lib/list';
import { fmt } from '@/lib/money';
import { fmtDate } from '@/lib/utils';
import type { Client, PaymentRecord } from '@/lib/types';
import { Card, EmptyState } from '@/components/ui/card';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { StatusChips } from '@/components/StatusChips';
import type { DocRow } from './DocumentsPage';
import { StatementTab } from './client-statement';

export type ClientTab = 'overview' | 'projects' | 'rates' | 'documents' | 'payments' | 'statement';

function DocumentsTab({ client }: { client: Client }) {
  const { data } = useQuery({
    queryKey: ['documents', 'client', client.id],
    queryFn: () => api.get<Paged<DocRow>>(`/api/documents?tab=all&clientId=${client.id}&pageSize=200`),
  });
  return (
    <Card>
      <Table>
        <THead>
          <tr>
            <TH>Document</TH>
            <TH>Date</TH>
            <TH className="text-right">Total</TH>
            <TH className="text-right">Outstanding</TH>
            <TH>Status</TH>
          </tr>
        </THead>
        <TBody>
          {data?.items.map((d) => (
            <TR key={d.id}>
              <TD>
                <Link to={`/documents/${d.id}`} className="font-medium hover:underline">
                  {d.number ?? `Draft ${DOC_LABELS[d.docType].toLowerCase()}`}
                </Link>
                <span className="ml-2 text-xs text-slate-500">{DOC_LABELS[d.docType]}</span>
              </TD>
              <TD>{fmtDate(d.issueDate)}</TD>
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
            </TR>
          ))}
        </TBody>
      </Table>
      {data?.items.length === 0 && <EmptyState>No documents for this client yet.</EmptyState>}
    </Card>
  );
}

function PaymentsTab({ client }: { client: Client }) {
  const { data } = useQuery({
    queryKey: ['payments', 'client', client.id],
    queryFn: () => api.get<Paged<PaymentRecord>>(`/api/payments?clientId=${client.id}&pageSize=200`),
  });
  return (
    <Card>
      <Table>
        <THead>
          <tr>
            <TH>Receipt</TH>
            <TH>Date</TH>
            <TH>Mode</TH>
            <TH className="text-right">Amount</TH>
            <TH>Reference</TH>
          </tr>
        </THead>
        <TBody>
          {data?.items.map((p) => (
            <TR key={p.id}>
              <TD>
                <Link to={`/payments/${p.id}`} className="font-medium hover:underline">
                  {p.receiptNumber}
                </Link>
              </TD>
              <TD>{fmtDate(p.receivedDate)}</TD>
              <TD>{PAYMENT_MODE_LABELS[p.mode]}</TD>
              <TD className="text-right tabular-nums">{fmt(p.amountMinor, p.currency)}</TD>
              <TD className="text-slate-500">{p.reference ?? p.fircRef}</TD>
            </TR>
          ))}
        </TBody>
      </Table>
      {data?.items.length === 0 && <EmptyState>No payments from this client yet.</EmptyState>}
    </Card>
  );
}

export const clientTabs: Array<{
  value: ClientTab;
  label: string;
  Component: ComponentType<{ client: Client }>;
}> = [
  { value: 'documents', label: 'Documents', Component: DocumentsTab },
  { value: 'payments', label: 'Payments', Component: PaymentsTab },
  { value: 'statement', label: 'Statement', Component: StatementTab },
];
