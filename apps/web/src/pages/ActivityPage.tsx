import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { downloadCsv, useListState, type Paged } from '@/lib/list';
import { fmtDateTime } from '@/lib/utils';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Pagination, Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { ListToolbar } from '@/components/ListToolbar';

type Entry = {
  id: string;
  at: string;
  entityType: string;
  entityId: string | null;
  action: string;
  summary: string;
  diff: unknown;
};
type Resp = Paged<Entry> & { facets: Array<{ entity_type: string; action: string }> };

const tone = (a: string) =>
  /fail|cancel|delete|lock/.test(a) ? 'red' : /issue|login$|create|backup$/.test(a) ? 'green' : 'slate';

function link(e: Entry) {
  if (!e.entityId) return null;
  if (e.entityType === 'document') return `/documents/${e.entityId}`;
  if (e.entityType === 'client') return `/clients/${e.entityId}`;
  if (e.entityType === 'payment') return `/payments/${e.entityId}`;
  if (e.entityType === 'project') return `/projects/${e.entityId}`;
  return null;
}

/** Read-only, append-only activity log. */
export default function ActivityPage() {
  const list = useListState();
  const p = list.params;
  const [open, setOpen] = useState<string | null>(null);
  const { data } = useQuery({
    queryKey: ['activity', list.query],
    queryFn: () => api.get<Resp>(`/api/activity${list.query}`),
  });
  const entityTypes = [...new Set(data?.facets.map((f) => f.entity_type) ?? [])];
  const actions = [
    ...new Set(
      data?.facets.filter((f) => !p.entityType || f.entity_type === p.entityType).map((f) => f.action) ?? [],
    ),
  ];
  return (
    <>
      <PageHeader
        title="Activity"
        description="Everything that happened, newest first. Entries can't be edited or deleted."
      />
      <Card>
        <ListToolbar
          q={p.q}
          onSearch={(q) => list.set({ q })}
          placeholder="Search…"
          onExport={() => downloadCsv('/api/activity', p, 'activity.csv')}
        >
          <Select
            className="w-36"
            value={p.entityType ?? ''}
            onChange={(e) => list.set({ entityType: e.target.value, action: '' })}
            aria-label="Entity"
          >
            <option value="">Everything</option>
            {entityTypes.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </Select>
          <Select
            className="w-40"
            value={p.action ?? ''}
            onChange={(e) => list.set({ action: e.target.value })}
            aria-label="Action"
          >
            <option value="">Any action</option>
            {actions.map((a) => (
              <option key={a}>{a}</option>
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
              <TH>When</TH>
              <TH>What</TH>
              <TH>Action</TH>
              <TH>Summary</TH>
            </tr>
          </THead>
          <TBody>
            {data?.items.map((e) => {
              const href = link(e);
              const hasDiff = Boolean(
                e.diff && typeof e.diff === 'object' && Object.keys(e.diff as object).length > 0,
              );
              return (
                <TR key={e.id}>
                  <TD className="whitespace-nowrap text-slate-500">{fmtDateTime(e.at)}</TD>
                  <TD>{e.entityType}</TD>
                  <TD>
                    <Badge tone={tone(e.action)}>{e.action}</Badge>
                  </TD>
                  <TD>
                    {href ? (
                      <Link to={href} className="hover:underline">
                        {e.summary}
                      </Link>
                    ) : (
                      e.summary
                    )}
                    {hasDiff && (
                      <button
                        className="ml-2 text-xs text-brand-700 underline"
                        onClick={() => setOpen(open === e.id ? null : e.id)}
                      >
                        {open === e.id ? 'hide changes' : 'changes'}
                      </button>
                    )}
                    {open === e.id && (
                      <pre className="mt-1 max-w-3xl overflow-x-auto rounded bg-slate-50 p-2 text-xs">
                        {JSON.stringify(e.diff, null, 2)}
                      </pre>
                    )}
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
        {data?.items.length === 0 && <EmptyState>No activity matches.</EmptyState>}
        {data && (
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={list.onPage} />
        )}
      </Card>
    </>
  );
}
