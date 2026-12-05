import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, FilePlus2, FileText, MailWarning, Plus, Repeat, Wallet } from 'lucide-react';
import { DOC_LABELS, formatMoney, KNOWN_CURRENCIES } from '@billing/shared';
import { api } from '@/lib/api';
import { fmt } from '@/lib/money';
import { fmtDate, fmtDateTime } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle, EmptyState, PageHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { StatusChips } from '@/components/StatusChips';

type Dashboard = {
  outstandingByCurrency: Array<{ currency: string; amount: number }>;
  overdue: { n: number; amount_inr: number };
  billedThisMonthInr: number;
  receivedThisMonthInr: number;
  overdueList: Array<{
    id: string;
    number: string;
    dueDate: string;
    currency: string;
    totalMinor: number;
    client: string;
  }>;
  drafts: Array<{
    id: string;
    docType: keyof typeof DOC_LABELS;
    issueDate: string | null;
    currency: string;
    totalMinor: number;
    recurring: boolean;
    client: string | null;
    updatedAt: string;
  }>;
  recent: Array<{
    id: string;
    docType: keyof typeof DOC_LABELS;
    number: string;
    issueDate: string;
    currency: string;
    totalMinor: number;
    paymentStatus: string;
    status: string;
    client: string;
  }>;
  emailFailures: Array<{ id: string; subject: string; error: string | null; documentId: string | null }>;
  lastBackupAt: string | null;
  backupStale: boolean;
};

const inr = (v: number) => formatMoney(v, KNOWN_CURRENCIES.INR!);

function Stat({ label, children, tone }: { label: string; children: React.ReactNode; tone?: 'red' }) {
  return (
    <Card>
      <CardContent>
        <div className="text-xs font-medium text-slate-500">{label}</div>
        <div
          className={`mt-1 text-xl font-semibold tabular-nums ${tone === 'red' ? 'text-red-600' : 'text-slate-900'}`}
        >
          {children}
        </div>
      </CardContent>
    </Card>
  );
}

export default function DashboardPage() {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.get<Dashboard>('/api/dashboard'),
    refetchOnWindowFocus: true,
  });
  if (!data) return <PageHeader title="Dashboard" />;
  const recurringWaiting = data.drafts.filter((d) => d.recurring).length;
  const backupStale = data.backupStale;

  const dismiss = async (id: string) => {
    await api.post(`/api/email/failures/${id}/dismiss`);
    await qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Your billing at a glance."
        actions={
          <>
            <Button asChild>
              <Link to="/documents/new?type=invoice">
                <Plus /> New invoice
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/documents/new?type=quotation">
                <FilePlus2 /> New quotation
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/payments/new">
                <Wallet /> Record payment
              </Link>
            </Button>
          </>
        }
      />

      <div className="mb-4 space-y-2">
        {data.emailFailures.length > 0 && (
          <Card className="border-red-200 bg-red-50">
            <CardContent className="space-y-1 text-sm text-red-800">
              <div className="flex items-center gap-2 font-medium">
                <MailWarning className="size-4" />
                <span className="rounded-full bg-red-600 px-2 text-xs text-white">
                  {data.emailFailures.length}
                </span>{' '}
                email
                {data.emailFailures.length > 1 ? 's' : ''} could not be sent
              </div>
              {data.emailFailures.map((f) => (
                <div key={f.id} className="flex flex-wrap items-center gap-2 text-xs">
                  {f.documentId ? (
                    <Link className="underline" to={`/documents/${f.documentId}`}>
                      {f.subject}
                    </Link>
                  ) : (
                    f.subject
                  )}
                  <span className="text-red-700">— {f.error}</span>
                  <button className="text-red-600 underline" onClick={() => void dismiss(f.id)}>
                    dismiss
                  </button>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
        {backupStale && (
          <Card className="border-amber-200 bg-amber-50">
            <CardContent className="flex items-center gap-2 text-sm text-amber-900">
              <AlertTriangle className="size-4" />
              {data.lastBackupAt
                ? `No successful backup since ${fmtDateTime(data.lastBackupAt)}.`
                : 'No backup has been made yet.'}
              <Link className="font-medium underline" to="/settings/backup">
                Back up now
              </Link>
            </CardContent>
          </Card>
        )}
        {recurringWaiting > 0 && (
          <Card className="border-violet-200 bg-violet-50">
            <CardContent className="flex items-center gap-2 text-sm text-violet-900">
              <Repeat className="size-4" />
              <Link to="/documents?tab=drafts&recurring=true" className="font-medium hover:underline">
                {recurringWaiting} recurring draft{recurringWaiting > 1 ? 's' : ''} waiting for review
              </Link>
            </CardContent>
          </Card>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Outstanding">
          {data.outstandingByCurrency.length === 0 ? (
            '—'
          ) : (
            <div className="space-y-0.5">
              {data.outstandingByCurrency.map((o) => (
                <div key={o.currency}>{fmt(o.amount, o.currency)}</div>
              ))}
            </div>
          )}
        </Stat>
        <Stat
          label={`Overdue (${data.overdue.n} invoice${data.overdue.n === 1 ? '' : 's'})`}
          tone={data.overdue.n ? 'red' : undefined}
        >
          {inr(data.overdue.amount_inr)}
        </Stat>
        <Stat label="Billed this month (INR equivalent)">{inr(data.billedThisMonthInr)}</Stat>
        <Stat label="Received this month (INR)">{inr(data.receivedThisMonthInr)}</Stat>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Overdue invoices</CardTitle>
          </CardHeader>
          {data.overdueList.length === 0 ? (
            <EmptyState>Nothing overdue.</EmptyState>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {data.overdueList.map((d) => (
                <li key={d.id} className="flex items-center justify-between px-5 py-2">
                  <div>
                    <Link to={`/documents/${d.id}`} className="font-medium hover:underline">
                      {d.number}
                    </Link>
                    <div className="text-xs text-slate-500">
                      {d.client} · due {fmtDate(d.dueDate)}
                    </div>
                  </div>
                  <span className="tabular-nums">{fmt(d.totalMinor, d.currency)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Drafts waiting</CardTitle>
          </CardHeader>
          {data.drafts.length === 0 ? (
            <EmptyState>No drafts.</EmptyState>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {data.drafts.map((d) => (
                <li key={d.id} className="flex items-center justify-between px-5 py-2">
                  <div>
                    <Link to={`/documents/${d.id}`} className="font-medium hover:underline">
                      {DOC_LABELS[d.docType]}{' '}
                      {d.recurring && <Repeat className="inline size-3 text-violet-600" />}
                    </Link>
                    <div className="text-xs text-slate-500">
                      {d.client ?? 'No client yet'} · edited {fmtDateTime(d.updatedAt)}
                    </div>
                  </div>
                  <span className="tabular-nums">{fmt(d.totalMinor, d.currency)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Last 10 issued</CardTitle>
            <Link to="/documents" className="text-xs text-brand-700 hover:underline">
              All bills
            </Link>
          </CardHeader>
          {data.recent.length === 0 ? (
            <EmptyState>
              <FileText className="mx-auto mb-2 size-6 text-slate-300" />
              Nothing issued yet.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {data.recent.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-2 px-5 py-2">
                  <div>
                    <Link to={`/documents/${d.id}`} className="font-medium hover:underline">
                      {d.number}
                    </Link>
                    <div className="text-xs text-slate-500">
                      {d.client} · {fmtDate(d.issueDate)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="tabular-nums">{fmt(d.totalMinor, d.currency)}</div>
                    <StatusChips status={d.status} paymentStatus={d.paymentStatus} docType={d.docType} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
